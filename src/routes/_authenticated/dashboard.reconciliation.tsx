import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  FileCheck2,
  Filter,
  HelpCircle,
  History,
  Layers,
  Link2,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  User,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  batchVerifyMatchedCandidatesAction,
  dismissReconciliationItemAction,
  exportReconciliationReportCsvAction,
  getReconciliationAuditLogsAction,
  getSmartReconciliationData,
  linkInvoiceToEventAction,
  listInvoices,
  verifyReconciliationItemAction,
} from "@/lib/dashboard.functions";
import { formatDateTime, formatIDR } from "@/lib/format";
import type {
  ReconciliationAuditLog,
  ReconciliationItem,
  ReconciliationStatus,
} from "@/lib/reconciliation.server";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard/reconciliation")({
  head: () => ({
    meta: [
      { title: "Rekonsiliasi — FALYZX GATEWAY" },
      {
        name: "description",
        content:
          "Rekonsiliasi mutasi pembayaran QRIS dengan deteksi kandidat cocok, duplikasi, dan pencatatan audit log legal.",
      },
    ],
  }),
  component: SmartReconciliationPage,
});

type FilterStatus = "ALL" | ReconciliationStatus;

function SmartReconciliationPage() {
  const queryClient = useQueryClient();
  const fetchData = useServerFn(getSmartReconciliationData);
  const fetchAuditLogs = useServerFn(getReconciliationAuditLogsAction);
  const fetchPendingInvoices = useServerFn(listInvoices);
  const verifyItem = useServerFn(verifyReconciliationItemAction);
  const batchVerify = useServerFn(batchVerifyMatchedCandidatesAction);
  const linkInvoice = useServerFn(linkInvoiceToEventAction);
  const dismissItem = useServerFn(dismissReconciliationItemAction);
  const exportCsv = useServerFn(exportReconciliationReportCsvAction);

  // View state
  const [activeTab, setActiveTab] = useState<"ITEMS" | "AUDIT">("ITEMS");
  const [statusFilter, setStatusFilter] = useState<FilterStatus>("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  // Modals state
  const [reviewItem, setReviewItem] = useState<ReconciliationItem | null>(null);
  const [verifyTarget, setVerifyTarget] = useState<{
    item: ReconciliationItem;
    invoiceId: string;
    invoiceRef: string;
  } | null>(null);
  const [verifyNote, setVerifyNote] = useState("");
  const [selectedInvoiceForLink, setSelectedInvoiceForLink] = useState<string>("");
  const [rawTextModal, setRawTextModal] = useState<{
    title: string;
    text: string;
    source: string;
    date: string;
  } | null>(null);
  const [batchModalOpen, setBatchModalOpen] = useState(false);

  // Queries
  const {
    data: reconData,
    isLoading,
    isError,
    error,
    isRefetching,
    refetch,
  } = useQuery({
    queryKey: ["smart-reconciliation", statusFilter, searchQuery],
    queryFn: () =>
      fetchData({
        data: {
          ...(statusFilter !== "ALL" ? { status: statusFilter } : {}),
          ...(searchQuery.trim() ? { search: searchQuery.trim() } : {}),
        },
      }),
    staleTime: 15_000,
  });

  const { data: auditLogs, isLoading: isAuditLoading, isError: isAuditError, refetch: refetchAudit } = useQuery({
    queryKey: ["reconciliation-audit-logs"],
    queryFn: () => fetchAuditLogs(),
    enabled: activeTab === "AUDIT",
  });

  const { data: pendingInvoices } = useQuery({
    queryKey: ["reconciliation-pending-invoices"],
    queryFn: () => fetchPendingInvoices(),
    enabled: Boolean(reviewItem),
  });

  // Verification Mutation
  const verifyMutation = useMutation({
    mutationFn: (variables: { eventId: string; invoiceId: string; note?: string }) =>
      verifyItem({ data: variables }),
    onSuccess: (res) => {
      toast.success(`Pembayaran ${res.invoiceRef} berhasil diverifikasi dan ditandai lunas.`);
      setVerifyTarget(null);
      setReviewItem(null);
      setVerifyNote("");
      void queryClient.invalidateQueries({ queryKey: ["smart-reconciliation"] });
      void queryClient.invalidateQueries({ queryKey: ["reconciliation-audit-logs"] });
    },
    onError: (err: Error) => {
      toast.error(err.message || "Gagal memverifikasi pembayaran.");
    },
  });

  // Batch Verify Mutation
  const batchVerifyMutation = useMutation({
    mutationFn: () => batchVerify(),
    onSuccess: (res) => {
      toast.success(
        `Berhasil memverifikasi ${res.verifiedCount} transaksi cocok senilai ${formatIDR(res.totalAmount)}.`,
      );
      setBatchModalOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["smart-reconciliation"] });
      void queryClient.invalidateQueries({ queryKey: ["reconciliation-audit-logs"] });
    },
    onError: (err: Error) => {
      toast.error(err.message || "Gagal memproses verifikasi batch.");
    },
  });

  // Link Invoice Mutation
  const linkInvoiceMutation = useMutation({
    mutationFn: (variables: { eventId: string; invoiceId: string }) =>
      linkInvoice({ data: variables }),
    onSuccess: () => {
      toast.success("Mutasi berhasil ditautkan ke invoice.");
      setReviewItem(null);
      setSelectedInvoiceForLink("");
      void queryClient.invalidateQueries({ queryKey: ["smart-reconciliation"] });
    },
    onError: (err: Error) => {
      toast.error(err.message || "Gagal menautkan invoice.");
    },
  });

  // Dismiss Mutation
  const dismissMutation = useMutation({
    mutationFn: (variables: { eventId: string; reason: string }) =>
      dismissItem({ data: variables }),
    onSuccess: () => {
      toast.success("Mutasi berhasil diabaikan.");
      setReviewItem(null);
      void queryClient.invalidateQueries({ queryKey: ["smart-reconciliation"] });
    },
    onError: (err: Error) => {
      toast.error(err.message || "Gagal mengabaikan mutasi.");
    },
  });

  // Export CSV Handler
  const handleExportCsv = async () => {
    try {
      toast.loading("Menyiapkan berkas laporan CSV...", { id: "export-csv" });
      const res = await exportCsv();
      const blob = new Blob([res.csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute(
        "download",
        `laporan-rekonsiliasi-${new Date().toISOString().slice(0, 10)}.csv`,
      );
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      toast.success("Laporan rekonsiliasi berhasil diunduh.", { id: "export-csv" });
    } catch {
      toast.error("Gagal mengunduh laporan rekonsiliasi.", { id: "export-csv" });
    }
  };

  const summary = reconData?.summary;
  const items = reconData?.items ?? [];

  // Filter pending invoices for review modal
  const activePendingList = (pendingInvoices ?? []).filter((inv) => inv.status === "PENDING");

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header Section */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-border  pb-5">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <div className="size-8 rounded-lg bg-primary/10 border border-primary/30 flex items-center justify-center text-primary-strong ">
              <FileCheck2 className="size-4.5" />
            </div>
            <h1 className="text-xl md:text-2xl font-bold tracking-tight text-foreground ">
              Rekonsiliasi
            </h1>
            <Badge
              variant="outline"
              className="border-success/30 text-success  bg-success/5 font-semibold text-[11px] px-2 py-0.5"
            >
            </Badge>
          </div>
          <p className="text-xs md:text-sm text-muted-foreground ">
            Cocokkan mutasi masuk dengan tagihan QRIS toko kamu. Yang cocok tetap kamu
            verifikasi dulu sebelum jadi lunas.
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {summary && summary.matchedCount > 0 && (
            <Button
              onClick={() => setBatchModalOpen(true)}
              className="h-8.5 px-3 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-xs gap-1.5 shadow-xs"
            >
              <Zap className="size-3.5" />
              Verifikasi Batch ({summary.matchedCount})
            </Button>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            className="h-8.5 text-xs font-medium border-border  gap-1.5"
          >
            <Download className="size-3.5" />
            Export CSV
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isRefetching || isLoading}
            className="h-8.5 text-xs font-medium border-border  gap-1.5"
          >
            <RefreshCw className={cn("size-3.5", (isRefetching || isLoading) && "animate-spin")} />
            Perbarui
          </Button>
        </div>
      </div>

      {/* Security Rule Alert */}
      <Alert className="border-warning/30  bg-warning/10  text-warning ">
        <ShieldAlert className="size-4 text-warning " />
        <AlertTitle className="text-xs font-semibold">
          Prinsip Rekonsiliasi & Audit Finansial
        </AlertTitle>
        <AlertDescription className="text-xs opacity-90 leading-relaxed">
          Pencocokan berdasarkan nominal dan waktu hanya menghasilkan{" "}
          <strong>kandidat pencocokan (MATCHED)</strong>. Sistem tidak mengubah invoice menjadi{" "}
          <strong>PAID (Lunas)</strong> secara sembarangan dari teks notifikasi. Status lunas harus
          berasal dari verifikasi sah merchant dan dicatat permanen dalam audit log sistem.
        </AlertDescription>
      </Alert>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {/* Total Mutasi */}
        <div className="p-3.5 rounded-xl border border-border  bg-card  shadow-xs">
          <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
            <span>Total Mutasi</span>
            <Layers className="size-3.5" />
          </div>
          <div className="text-lg md:text-xl font-bold text-foreground nums">
            {isLoading ? <Skeleton className="h-6 w-12" /> : (summary?.totalCount ?? 0)}
          </div>
          <span className="text-[11px] text-muted-foreground">Semua event mutasi masuk</span>
        </div>

        {/* VERIFIED */}
        <div className="p-3.5 rounded-xl border border-success/30  bg-success/10  shadow-xs">
          <div className="flex items-center justify-between text-xs text-success  mb-1 font-medium">
            <span>Terverifikasi Sah</span>
            <CheckCircle2 className="size-3.5" />
          </div>
          <div className="text-lg md:text-xl font-bold text-success nums">
            {isLoading ? <Skeleton className="h-6 w-12" /> : (summary?.verifiedCount ?? 0)}
          </div>
          <span className="text-[11px] text-success  truncate block">
            {formatIDR(summary?.verifiedVolume ?? 0)}
          </span>
        </div>

        {/* MATCHED */}
        <div className="p-3.5 rounded-xl border border-primary/30  bg-primary/40  shadow-xs">
          <div className="flex items-center justify-between text-xs text-primary-strong  mb-1 font-medium">
            <span>Kandidat Cocok</span>
            <CheckCircle2 className="size-3.5" />
          </div>
          <div className="text-lg md:text-xl font-bold text-primary-strong ">
            {isLoading ? <Skeleton className="h-6 w-12" /> : (summary?.matchedCount ?? 0)}
          </div>
          <span className="text-[11px] text-primary-strong  truncate block">
            {formatIDR(summary?.matchedVolume ?? 0)}
          </span>
        </div>

        {/* NEEDS_REVIEW */}
        <div className="p-3.5 rounded-xl border border-warning/30  bg-warning/10  shadow-xs">
          <div className="flex items-center justify-between text-xs text-warning  mb-1 font-medium">
            <span>Perlu Review</span>
            <AlertTriangle className="size-3.5" />
          </div>
          <div className="text-lg md:text-xl font-bold text-warning nums">
            {isLoading ? <Skeleton className="h-6 w-12" /> : (summary?.needsReviewCount ?? 0)}
          </div>
          <span className="text-[11px] text-warning  truncate block">
            {formatIDR(summary?.needsReviewVolume ?? 0)}
          </span>
        </div>

        {/* UNMATCHED */}
        <div className="p-3.5 rounded-xl border border-border  bg-card  shadow-xs col-span-2 md:col-span-1">
          <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
            <span>Tidak Cocok / Duplikat</span>
            <XCircle className="size-3.5" />
          </div>
          <div className="text-lg md:text-xl font-bold text-foreground nums">
            {isLoading ? (
              <Skeleton className="h-6 w-12" />
            ) : (
              (summary?.unmatchedCount ?? 0) + (summary?.duplicateCount ?? 0)
            )}
          </div>
          <span className="text-[11px] text-muted-foreground truncate block">
            {summary?.duplicateCount ?? 0} duplikat, {summary?.unmatchedCount ?? 0} unmatched
          </span>
        </div>
      </div>

      {/* Main Tabs Navigation */}
      <div className="flex items-center gap-2 border-b border-border  pb-2">
        <button
          type="button"
          onClick={() => setActiveTab("ITEMS")}
          className={cn(
            "flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors",
            activeTab === "ITEMS"
              ? "bg-primary text-primary-foreground "
              : "text-muted-foreground hover:text-foreground ",
          )}
        >
          <FileCheck2 className="size-3.5" />
          Daftar Rekonsiliasi Mutasi ({items.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("AUDIT")}
          className={cn(
            "flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors",
            activeTab === "AUDIT"
              ? "bg-primary text-primary-foreground "
              : "text-muted-foreground hover:text-foreground ",
          )}
        >
          <History className="size-3.5" />
          Riwayat & Audit Log
        </button>
      </div>

      {/* TAB 1: RECONCILIATION ITEMS TABLE */}
      {activeTab === "ITEMS" && (
        <div className="space-y-4">
          {/* Filters & Search Row */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            {/* Status Pills */}
            <div className="inline-flex items-center p-1 rounded-xl bg-muted  border border-border  overflow-x-auto">
              {(
                [
                  { key: "ALL", label: "Semua" },
                  { key: "MATCHED", label: "Kandidat Cocok" },
                  { key: "NEEDS_REVIEW", label: "Perlu Review" },
                  { key: "VERIFIED", label: "Terverifikasi" },
                  { key: "DUPLICATE_CANDIDATE", label: "Duplikat" },
                  { key: "UNMATCHED", label: "Tidak Cocok" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
                  className={cn(
                    "px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-all",
                    statusFilter === tab.key
                      ? "bg-card  text-foreground  shadow-xs font-semibold"
                      : "text-muted-foreground  hover:text-foreground ",
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Search Input */}
            <div className="relative w-full sm:w-72">
              <Search className="size-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari invoice ref, nominal, sumber..."
                className="pl-8 text-xs h-9 bg-card  border-border  rounded-xl"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-muted-foreground"
                >
                  <X className="size-3" />
                </button>
              )}
            </div>
          </div>

          {/* Table Container */}
          {isError ? (
            <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-6 text-center" role="alert">
              <p className="text-sm font-semibold">Data rekonsiliasi gagal dimuat</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {error instanceof Error ? error.message : "Coba lagi sebentar lagi."}
              </p>
              <Button size="sm" variant="outline" className="mt-3" onClick={() => void refetch()}>
                Coba lagi
              </Button>
            </div>
          ) : (
          <Card className="border border-border shadow-xs overflow-hidden">
            {isLoading ? (
              <div className="space-y-3 p-4" role="status" aria-label="Memuat rekonsiliasi">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-10 w-full" />
                ))}
              </div>
            ) : items.length === 0 ? (
              <p className="p-8 text-center text-xs text-muted-foreground">
                Belum ada mutasi untuk filter ini. Mutasi masuk dari HP forwarder akan muncul di sini.
              </p>
            ) : (
              <ul className="divide-y divide-border md:hidden">
                {items.map((item) => (
                  <li key={item.id} className="px-4 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold nums">
                          {item.parsedAmount ? formatIDR(item.parsedAmount) : "Nominal tidak terbaca"}
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {item.source} · {formatDateTime(item.createdAt)}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                          {item.matchedInvoice
                            ? `Kandidat: ${item.matchedInvoice.invoiceRef}`
                            : "Belum tertaut tagihan"}
                        </p>
                      </div>
                      <StatusBadge status={item.status} />
                    </div>
                    <div className="mt-2 flex gap-2">
                      {item.status === "MATCHED" && item.matchedInvoice && (
                        <Button
                          size="sm"
                          onClick={() =>
                            setVerifyTarget({
                              item,
                              invoiceId: item.matchedInvoice!.id,
                              invoiceRef: item.matchedInvoice!.invoiceRef,
                            })
                          }
                          className="h-8 px-3 bg-primary hover:bg-primary/90 text-primary-foreground text-[11px] font-semibold gap-1"
                        >
                          <CheckCircle2 className="size-3" />
                          Verifikasi
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setReviewItem(item);
                          setSelectedInvoiceForLink(item.matchedInvoiceId ?? "");
                        }}
                        className="h-8 px-3 text-[11px] font-medium"
                      >
                        Review
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label="Lihat teks asli mutasi"
                        onClick={() =>
                          setRawTextModal({
                            title: `Notifikasi Mutasi (${item.source})`,
                            text: item.rawText,
                            source: item.source,
                            date: formatDateTime(item.createdAt),
                          })
                        }
                        className="h-8 px-2 text-[11px]"
                      >
                        <Eye className="size-3.5" />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted  border-b border-border  text-muted-foreground uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Tanggal & Waktu</th>
                    <th className="py-3 px-4 font-semibold">Sumber</th>
                    <th className="py-3 px-4 font-semibold">Nominal Mutasi</th>
                    <th className="py-3 px-4 font-semibold">Status Rekonsiliasi</th>
                    <th className="py-3 px-4 font-semibold">Kandidat Invoice</th>
                    <th className="py-3 px-4 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-border  text-foreground ">
                  {isLoading ? (
                    Array.from({ length: 5 }).map((_, i) => (
                      <tr key={i}>
                        <td className="py-3.5 px-4">
                          <Skeleton className="h-4 w-28" />
                        </td>
                        <td className="py-3.5 px-4">
                          <Skeleton className="h-4 w-16" />
                        </td>
                        <td className="py-3.5 px-4">
                          <Skeleton className="h-4 w-24" />
                        </td>
                        <td className="py-3.5 px-4">
                          <Skeleton className="h-5 w-24 rounded-full" />
                        </td>
                        <td className="py-3.5 px-4">
                          <Skeleton className="h-4 w-32" />
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <Skeleton className="h-7 w-20 ml-auto rounded-lg" />
                        </td>
                      </tr>
                    ))
                  ) : items.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-muted-foreground text-xs">
                        Belum ada mutasi untuk filter ini. Mutasi masuk dari HP forwarder akan muncul di sini.
                      </td>
                    </tr>
                  ) : (
                    items.map((item) => (
                      <tr
                        key={item.id}
                        className="hover:bg-muted/70  transition-colors"
                      >
                        {/* 1. Date & Time */}
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-medium text-foreground ">
                            {formatDateTime(item.createdAt)}
                          </div>
                          <span className="text-[10px] text-muted-foreground font-mono">
                            ID: {item.id.slice(0, 8)}
                          </span>
                        </td>

                        {/* 2. Source & Raw Text Modal Trigger */}
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <Badge
                              variant="outline"
                              className="font-medium text-[11px] px-2 py-0.5 border-border "
                            >
                              {item.source}
                            </Badge>
                            <button
                              type="button"
                              onClick={() =>
                                setRawTextModal({
                                  title: `Notifikasi Mutasi (${item.source})`,
                                  text: item.rawText,
                                  source: item.source,
                                  date: formatDateTime(item.createdAt),
                                })
                              }
                              className="text-muted-foreground hover:text-muted-foreground "
                              title="Lihat teks asli mutasi"
                            >
                              <Eye className="size-3.5" />
                            </button>
                          </div>
                        </td>

                        {/* 3. Parsed Amount */}
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="font-semibold text-foreground ">
                            {item.parsedAmount ? formatIDR(item.parsedAmount) : "-"}
                          </span>
                        </td>

                        {/* 4. Reconciliation Status Badge */}
                        <td className="py-3 px-4 whitespace-nowrap">
                          <StatusBadge status={item.status} />
                        </td>

                        {/* 5. Matched Invoice Candidate */}
                        <td className="py-3 px-4">
                          {item.matchedInvoice ? (
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono font-semibold text-foreground ">
                                  {item.matchedInvoice.invoiceRef}
                                </span>
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    "text-[9px] px-1 py-0 uppercase font-semibold",
                                    item.matchedInvoice.status === "PAID"
                                      ? "border-success/30 text-success bg-success/5"
                                      : "border-border  text-muted-foreground",
                                  )}
                                >
                                  {item.matchedInvoice.status}
                                </Badge>
                              </div>

                              <div className="text-[11px] text-muted-foreground flex items-center gap-2">
                                <span>Tagihan: {formatIDR(item.matchedInvoice.amountFinal)}</span>
                                {item.amountDifference !== 0 && (
                                  <span
                                    className={cn(
                                      "font-medium",
                                      item.amountDifference > 0
                                        ? "text-success"
                                        : "text-destructive",
                                    )}
                                  >
                                    (Selisih: {item.amountDifference > 0 ? "+" : ""}
                                    {formatIDR(item.amountDifference)})
                                  </span>
                                )}
                              </div>
                            </div>
                          ) : (
                            <span className="text-muted-foreground italic text-[11px]">
                              Belum tertaut invoice
                            </span>
                          )}
                        </td>

                        {/* 6. Actions */}
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            {/* Verifikasi button for MATCHED candidate */}
                            {item.status === "MATCHED" && item.matchedInvoice && (
                              <Button
                                size="sm"
                                onClick={() =>
                                  setVerifyTarget({
                                    item,
                                    invoiceId: item.matchedInvoice!.id,
                                    invoiceRef: item.matchedInvoice!.invoiceRef,
                                  })
                                }
                                className="h-7 px-2.5 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground text-[11px] font-semibold gap-1"
                              >
                                <CheckCircle2 className="size-3" />
                                Verifikasi
                              </Button>
                            )}

                            {/* Review button */}
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setReviewItem(item);
                                setSelectedInvoiceForLink(item.matchedInvoiceId ?? "");
                              }}
                              className="h-7 px-2.5 rounded-lg text-[11px] font-medium border-border  hover:bg-muted "
                            >
                              Review
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
          )}
        </div>
      )}

      {/* TAB 2: AUDIT LOG TRAIL */}
      {activeTab === "AUDIT" && (
        <div className="space-y-4">
          <Card className="border border-border  shadow-xs overflow-hidden">
            <CardHeader className="border-b border-border  pb-3">
              <CardTitle className="text-base font-semibold text-foreground  flex items-center gap-2">
                <ShieldCheck className="size-4 text-success " />
                Catatan audit
              </CardTitle>
              <CardDescription className="text-xs text-muted-foreground ">
                Jejak audit permanen setiap aksi verifikasi, pencocokan manual, dan operator
                penanggung jawab.
              </CardDescription>
            </CardHeader>

            {isAuditError ? (
              <div className="p-8 text-center" role="alert">
                <p className="text-sm font-semibold">Catatan audit gagal dimuat</p>
                <Button size="sm" variant="outline" className="mt-3" onClick={() => void refetchAudit()}>
                  Coba lagi
                </Button>
              </div>
            ) : isAuditLoading ? (
              <div className="space-y-3 p-4" role="status" aria-label="Memuat catatan audit">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-10 w-full" />
                ))}
              </div>
            ) : (auditLogs ?? []).length === 0 ? (
              <p className="p-8 text-center text-xs text-muted-foreground">
                Belum ada catatan audit. Catatan muncul setelah kamu memverifikasi mutasi.
              </p>
            ) : (
              <ul className="divide-y divide-border md:hidden">
                {(auditLogs ?? []).map((log) => (
                  <li key={log.id} className="px-4 py-3 text-xs">
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-mono font-medium">{log.invoiceRef}</span>
                      <span className="font-semibold nums">{formatIDR(log.amount)}</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {log.action} · {formatDateTime(log.createdAt)} · {log.operator}
                    </p>
                    {log.notes && <p className="mt-0.5 text-[11px] text-muted-foreground">{log.notes}</p>}
                  </li>
                ))}
              </ul>
            )}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted  border-b border-border  text-muted-foreground uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Waktu Audit</th>
                    <th className="py-3 px-4 font-semibold">Aksi</th>
                    <th className="py-3 px-4 font-semibold">Ref Invoice</th>
                    <th className="py-3 px-4 font-semibold">Nominal</th>
                    <th className="py-3 px-4 font-semibold">Operator</th>
                    <th className="py-3 px-4 font-semibold">Catatan Verifikasi</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-border  text-foreground ">
                  {isAuditLoading ? (
                    Array.from({ length: 4 }).map((_, i) => (
                      <tr key={i}>
                        <td className="py-3 px-4">
                          <Skeleton className="h-4 w-28" />
                        </td>
                        <td className="py-3 px-4">
                          <Skeleton className="h-4 w-20" />
                        </td>
                        <td className="py-3 px-4">
                          <Skeleton className="h-4 w-24" />
                        </td>
                        <td className="py-3 px-4">
                          <Skeleton className="h-4 w-20" />
                        </td>
                        <td className="py-3 px-4">
                          <Skeleton className="h-4 w-24" />
                        </td>
                        <td className="py-3 px-4">
                          <Skeleton className="h-4 w-40" />
                        </td>
                      </tr>
                    ))
                  ) : (auditLogs ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-muted-foreground text-xs">
                        Belum ada catatan audit. Catatan muncul setelah kamu memverifikasi mutasi.
                      </td>
                    </tr>
                  ) : (
                    (auditLogs ?? []).map((log) => (
                      <tr key={log.id} className="hover:bg-muted/50 ">
                        <td className="py-3 px-4 font-mono text-[11px] whitespace-nowrap">
                          {formatDateTime(log.createdAt)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <Badge
                            variant="outline"
                            className="font-semibold text-[10px] px-2 py-0 border-success/30 text-success bg-success/5"
                          >
                            {log.action}
                          </Badge>
                        </td>
                        <td className="py-3 px-4 font-mono font-medium">{log.invoiceRef}</td>
                        <td className="py-3 px-4 font-semibold">{formatIDR(log.amount)}</td>
                        <td className="py-3 px-4 text-muted-foreground text-[11px]">{log.operator}</td>
                        <td className="py-3 px-4 text-muted-foreground ">
                          {log.notes}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* MODAL 1: VERIFY CONFIRMATION DIALOG */}
      <Dialog open={Boolean(verifyTarget)} onOpenChange={(open) => !open && setVerifyTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold text-foreground ">
              <ShieldCheck className="size-5 text-success" />
              Konfirmasi Verifikasi Pembayaran Sah
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Tindakan ini akan menandai invoice sebagai LUNAS (PAID), memicu pengiriman webhook
              callback, dan mencatat transaksi ke audit log resmi.
            </DialogDescription>
          </DialogHeader>

          {verifyTarget && (
            <div className="space-y-4 py-2 text-xs">
              <div className="p-3 rounded-xl bg-muted  border border-border  space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Nomor Invoice:</span>
                  <span className="font-mono font-bold text-foreground ">
                    {verifyTarget.invoiceRef}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Nominal Mutasi Masuk:</span>
                  <span className="font-bold text-success ">
                    {formatIDR(verifyTarget.item.parsedAmount ?? 0)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Sumber Channel:</span>
                  <span className="font-medium text-foreground ">
                    {verifyTarget.item.source}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="verify-note" className="text-xs">
                  Catatan Verifikator (Opsional)
                </Label>
                <Input
                  id="verify-note"
                  value={verifyNote}
                  onChange={(e) => setVerifyNote(e.target.value)}
                  placeholder="Contoh: Cocok mutasi QRIS BCA 19.34 WIB"
                  className="text-xs h-9"
                />
              </div>
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setVerifyTarget(null)}
              disabled={verifyMutation.isPending}
              className="text-xs"
            >
              Batal
            </Button>
            <Button
              size="sm"
              onClick={() => {
                if (!verifyTarget) return;
                verifyMutation.mutate({
                  eventId: verifyTarget.item.id,
                  invoiceId: verifyTarget.invoiceId,
                  ...(verifyNote.trim() ? { note: verifyNote.trim() } : {}),
                });
              }}
              disabled={verifyMutation.isPending}
              className="bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold gap-1.5"
            >
              {verifyMutation.isPending ? "Memproses..." : "Konfirmasi & Tandai Lunas"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 2: DETAIL & MANUAL REVIEW DIALOG */}
      <Dialog open={Boolean(reviewItem)} onOpenChange={(open) => !open && setReviewItem(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold text-foreground ">
              <FileCheck2 className="size-5 text-success" />
              Detail & Review Manual Rekonsiliasi
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Evaluasi teks notifikasi mutasi dan tautkan ke invoice aktif yang sesuai.
            </DialogDescription>
          </DialogHeader>

          {reviewItem && (
            <div className="space-y-4 py-2 text-xs">
              {/* Event Metadata */}
              <div className="p-3 rounded-xl bg-muted  border border-border  space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">ID Mutasi:</span>
                  <span className="font-mono text-[11px] text-foreground ">
                    {reviewItem.id}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Status Saat Ini:</span>
                  <StatusBadge status={reviewItem.status} />
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Sumber Channel:</span>
                  <span className="font-semibold text-foreground ">
                    {reviewItem.source}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Nominal Terbaca:</span>
                  <span className="font-bold text-foreground ">
                    {reviewItem.parsedAmount ? formatIDR(reviewItem.parsedAmount) : "Tidak terbaca"}
                  </span>
                </div>
              </div>

              {/* Raw Notification Text */}
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Teks Mutasi Asli:</Label>
                <div className="p-2.5 rounded-lg bg-muted  font-mono text-[11px] text-foreground  break-words leading-relaxed max-h-24 overflow-y-auto">
                  {reviewItem.rawText}
                </div>
              </div>

              {/* Candidate Selection for Linking */}
              <div className="space-y-1.5 pt-1">
                <Label className="text-xs font-semibold text-foreground ">
                  Tautkan ke Invoice Tagihan:
                </Label>
                <select
                  value={selectedInvoiceForLink}
                  onChange={(e) => setSelectedInvoiceForLink(e.target.value)}
                  className="w-full text-xs h-9 rounded-xl bg-card  border border-border  px-3 text-foreground  focus:outline-hidden"
                >
                  <option value="">-- Pilih Invoice Pending --</option>
                  {activePendingList.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.invoiceRef} — {formatIDR(inv.amountFinal)}{" "}
                      {inv.customerName ? `(${inv.customerName})` : ""}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-muted-foreground">
                  Memilih invoice yang nominalnya cocok tepat akan mengubah status menjadi{" "}
                  <strong>MATCHED</strong>.
                </p>
              </div>
            </div>
          )}

          <DialogFooter className="flex-col sm:flex-row gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (!reviewItem) return;
                dismissMutation.mutate({
                  eventId: reviewItem.id,
                  reason: "Diabaikan oleh merchant melalui review manual",
                });
              }}
              disabled={dismissMutation.isPending}
              className="text-xs text-destructive hover:text-destructive hover:bg-destructive/10 "
            >
              Abaikan Mutasi
            </Button>

            <div className="flex items-center gap-2 ml-auto">
              {selectedInvoiceForLink &&
                selectedInvoiceForLink !== reviewItem?.matchedInvoiceId && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      if (!reviewItem || !selectedInvoiceForLink) return;
                      linkInvoiceMutation.mutate({
                        eventId: reviewItem.id,
                        invoiceId: selectedInvoiceForLink,
                      });
                    }}
                    disabled={linkInvoiceMutation.isPending}
                    className="text-xs"
                  >
                    Tautkan Saja
                  </Button>
                )}

              {selectedInvoiceForLink && (
                <Button
                  size="sm"
                  onClick={() => {
                    if (!reviewItem || !selectedInvoiceForLink) return;
                    verifyMutation.mutate({
                      eventId: reviewItem.id,
                      invoiceId: selectedInvoiceForLink,
                      note: "Verifikasi melalui dialog review manual",
                    });
                  }}
                  disabled={verifyMutation.isPending}
                  className="bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold gap-1.5"
                >
                  Verifikasi Sah Sekarang
                </Button>
              )}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 3: BATCH VERIFY CONFIRMATION */}
      <Dialog open={batchModalOpen} onOpenChange={setBatchModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold text-foreground ">
              <Zap className="size-5 text-success" />
              Verifikasi Batch Semua Kandidat Cocok
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Konfirmasi penyelesaian serentak untuk seluruh transaksi dengan status kandidat
              MATCHED.
            </DialogDescription>
          </DialogHeader>

          <div className="p-4 rounded-xl bg-muted  border border-border  space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Jumlah Transaksi Cocok:</span>
              <span className="font-bold text-foreground ">
                {summary?.matchedCount ?? 0} transaksi
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Total Nominal Lunas:</span>
              <span className="font-bold text-success ">
                {formatIDR(summary?.matchedVolume ?? 0)}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground pt-1 border-t border-border ">
              Setiap verifikasi akan dicatat tersendiri dalam audit log dan webhook notifikasi
              otomatis terkirim.
            </p>
          </div>

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setBatchModalOpen(false)}
              disabled={batchVerifyMutation.isPending}
              className="text-xs"
            >
              Batal
            </Button>
            <Button
              size="sm"
              onClick={() => batchVerifyMutation.mutate()}
              disabled={batchVerifyMutation.isPending}
              className="bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold gap-1.5"
            >
              {batchVerifyMutation.isPending ? "Memproses Batch..." : "Ya, Verifikasi Semua"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 4: RAW NOTIFICATION TEXT VIEWER */}
      <Dialog open={Boolean(rawTextModal)} onOpenChange={(open) => !open && setRawTextModal(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-foreground ">
              {rawTextModal?.title}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Diterima pada {rawTextModal?.date}
            </DialogDescription>
          </DialogHeader>

          <div className="p-3 rounded-xl bg-muted  font-mono text-xs text-foreground  break-words leading-relaxed">
            {rawTextModal?.text}
          </div>

          <DialogFooter>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setRawTextModal(null)}
              className="text-xs"
            >
              Tutup
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/**
 * Standard Status Badges for Reconciliation
 */
function StatusBadge({ status }: { status: ReconciliationStatus }) {
  switch (status) {
    case "VERIFIED":
      return (
        <Badge
          variant="outline"
          className="border-success/30 text-success  bg-success/10 font-semibold text-[10px] px-2 py-0.5 gap-1"
        >
          <CheckCircle2 className="size-3" />
          Terverifikasi
        </Badge>
      );
    case "MATCHED":
      return (
        <Badge
          variant="outline"
          className="border-primary/30 text-primary-strong  bg-primary/10 font-semibold text-[10px] px-2 py-0.5 gap-1"
        >
          <CheckCircle2 className="size-3" />
          Kandidat Cocok
        </Badge>
      );
    case "NEEDS_REVIEW":
      return (
        <Badge
          variant="outline"
          className="border-warning/30 text-warning  bg-warning/10 font-semibold text-[10px] px-2 py-0.5 gap-1"
        >
          <AlertTriangle className="size-3" />
          Perlu Review
        </Badge>
      );
    case "DUPLICATE_CANDIDATE":
      return (
        <Badge
          variant="outline"
          className="border-primary/30 text-primary-strong  bg-primary/10 font-semibold text-[10px] px-2 py-0.5 gap-1"
        >
          <Layers className="size-3" />
          Kandidat Duplikat
        </Badge>
      );
    case "UNMATCHED":
    default:
      return (
        <Badge
          variant="outline"
          className="border-border  text-muted-foreground font-medium text-[10px] px-2 py-0.5 gap-1"
        >
          <XCircle className="size-3" />
          Tidak Cocok
        </Badge>
      );
  }
}
