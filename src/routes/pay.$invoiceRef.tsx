import { useEffect, useState, useRef } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertCircle,
  ArrowDownToLine,
  Ban,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Printer,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Store,
  Wallet,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { QrisImage } from "@/components/QrisImage";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { countdown, formatDateTime, formatIDR, statusLabel } from "@/lib/format";
import { cancelPublicInvoice, getPublicInvoice } from "@/lib/pay.functions";

export const Route = createFileRoute("/pay/$invoiceRef")({
  head: ({ params }) => ({
    meta: [
      { title: `Pembayaran ${params.invoiceRef} — Factqris Gateway` },
      {
        name: "description",
        content:
          "Selesaikan pembayaran QRIS dengan nominal yang sudah terkunci. Status pembayaran diperbarui otomatis seketika.",
      },
      { property: "og:title", content: `Bayar ${params.invoiceRef} — Factqris Gateway` },
      {
        property: "og:description",
        content: "Scan QRIS via BCA, Mandiri, BRI, DANA, GoPay, OVO, ShopeePay. Terverifikasi otomatis.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PayPage,
});

const SUPPORTED_CHANNELS = [
  { name: "BCA", type: "Bank" },
  { name: "Mandiri", type: "Bank" },
  { name: "BRI", type: "Bank" },
  { name: "BNI", type: "Bank" },
  { name: "BSI", type: "Bank" },
  { name: "DANA", type: "E-Wallet" },
  { name: "GoPay", type: "E-Wallet" },
  { name: "OVO", type: "E-Wallet" },
  { name: "ShopeePay", type: "E-Wallet" },
  { name: "LinkAja", type: "E-Wallet" },
];

import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";

function PayPage() {
  const { invoiceRef } = Route.useParams();
  const fetchInvoice = useServerFn(getPublicInvoice);
  const [now, setNow] = useState(() => Date.now());
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [isCheckingManual, setIsCheckingManual] = useState(false);
  const audioPlayedRef = useRef(false);

  const { data, isPending, refetch } = useQuery({
    queryKey: ["public-invoice", invoiceRef],
    queryFn: () => fetchInvoice({ data: { ref: invoiceRef } }),
    refetchInterval: (query) =>
      query.state.data && query.state.data.status === "PENDING" ? 800 : false,
    refetchOnWindowFocus: true,
  });

  // Supabase Realtime for instant sub-second status change detection
  useEffect(() => {
    if (!invoiceRef || data?.status !== "PENDING") return;
    const channel = supabase
      .channel(`invoice-status-${invoiceRef}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "invoices",
          filter: `invoice_ref=eq.${invoiceRef}`,
        },
        () => {
          void refetch();
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [invoiceRef, data?.status, refetch]);

  async function handleManualCheck() {
    setIsCheckingManual(true);
    const res = await refetch();
    setIsCheckingManual(false);
    if (res.data?.status === "PAID") {
      toast.success("Pembayaran berhasil diverifikasi!");
    } else {
      toast.info("Pembayaran belum terdeteksi. Silakan transfer sesuai nominal yang tertera.");
    }
  }

  const cancelInvoiceFn = useServerFn(cancelPublicInvoice);
  const [isCancelling, setIsCancelling] = useState(false);

  async function handleCancelInvoice() {
    if (!window.confirm("Apakah Anda yakin ingin membatalkan transaksi pembayaran ini? QRIS akan dinonaktifkan.")) {
      return;
    }
    setIsCancelling(true);
    try {
      await cancelInvoiceFn({ data: { ref: invoiceRef } });
      toast.success("Transaksi QRIS berhasil dibatalkan.");
      void refetch();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal membatalkan transaksi.");
    } finally {
      setIsCancelling(false);
    }
  }

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Audio chime feedback when paid
  useEffect(() => {
    if (data?.status === "PAID" && !audioPlayedRef.current) {
      audioPlayedRef.current = true;
      try {
        const audioCtx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.type = "sine";
        osc.frequency.setValueAtTime(587.33, audioCtx.currentTime); // D5
        osc.frequency.setValueAtTime(880, audioCtx.currentTime + 0.12); // A5
        gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.4);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.4);
      } catch {
        // AudioContext not allowed or unsupported
      }
    }
  }, [data?.status]);

  function handleDownloadQr() {
    if (!qrDataUrl) {
      toast.error("Kode QRIS sedang disiapkan, tunggu sebentar.");
      return;
    }
    const link = document.createElement("a");
    link.href = qrDataUrl;
    link.download = `QRIS-${data?.invoiceRef || "pembayaran"}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success("Kode QRIS berhasil diunduh!", {
      description: "Buka m-Banking / E-wallet kamu, lalu pilih 'Scan dari Galeri'.",
    });
  }

  function handleCopy(text: string, label: string) {
    void navigator.clipboard.writeText(text);
    toast.success(`${label} berhasil disalin!`);
  }

  if (isPending) {
    return (
      <main className="grid min-h-screen place-items-center px-4 bg-slate-50 dark:bg-slate-950">
        <div className="w-full max-w-md space-y-4">
          <Skeleton className="h-14 w-full rounded-2xl" />
          <Skeleton className="h-[520px] w-full rounded-3xl" />
        </div>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="grid min-h-screen place-items-center px-4 text-center bg-slate-50 dark:bg-slate-950">
        <div className="space-y-4 neo-card p-8 rounded-3xl max-w-md bg-card border-3 border-slate-950 shadow-[6px_6px_0px_0px_#000]">
          <XCircle className="mx-auto size-12 text-rose-500" />
          <h1 className="font-display text-2xl font-black text-slate-950 dark:text-white">Invoice Tidak Ditemukan</h1>
          <p className="text-sm font-semibold text-slate-600 dark:text-slate-400">
            Tautan pembayaran tidak valid atau sudah kadaluwarsa. Silakan hubungi merchant Anda.
          </p>
          <Button asChild className="neo-btn-emerald w-full">
            <Link to="/">Kembali ke Beranda</Link>
          </Button>
        </div>
      </main>
    );
  }

  const isPaid = data.status === "PAID";
  const isPendingStatus = data.status === "PENDING";
  const isExpired = data.status === "EXPIRED";

  return (
    <main className="min-h-screen bg-slate-100/70 dark:bg-slate-950 text-foreground px-4 py-8 md:py-12 relative flex flex-col items-center justify-center">
      {/* Background Ambience */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 size-[600px] rounded-full bg-emerald-500/10 blur-[150px]" />
      </div>

      <div className="relative z-10 w-full max-w-lg space-y-4">
        {/* Gateway Brand Header */}
        <div className="flex items-center justify-between px-2">
          <Link to="/" className="flex items-center gap-2.5 font-display text-lg font-black text-slate-950 dark:text-white">
            <span className="grid size-8 place-items-center rounded-xl bg-emerald-400 text-slate-950 border-2 border-slate-950 shadow-[2px_2px_0px_0px_#000]">
              <QrCode className="size-4.5 stroke-[2.5]" />
            </span>
            <span>
              Factqris<span className="text-emerald-600 dark:text-emerald-400">Gateway</span>
            </span>
          </Link>
          <div className="flex items-center gap-1.5 rounded-full border-2 border-slate-950 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1 shadow-[2px_2px_0px_0px_#000] text-[11px] font-black text-slate-800 dark:text-slate-200">
            <ShieldCheck className="size-3.5 text-emerald-600 stroke-[3]" /> Standar QRIS Nasional
          </div>
        </div>

        {/* Main Payment Container */}
        <Card className="neo-card border-4 border-slate-950 dark:border-emerald-500 shadow-[8px_8px_0px_0px_#000000] dark:shadow-[8px_8px_0px_0px_#10b981] relative overflow-hidden bg-card">
          {/* Header Strip */}
          <div className="border-b-3 border-slate-950 dark:border-slate-800 bg-emerald-400 px-6 py-4 text-slate-950">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <Store className="size-4 stroke-[2.5]" />
                  <span className="text-[10px] font-black uppercase tracking-wider">Merchant Terverifikasi</span>
                </div>
                <h1 className="truncate font-display text-xl font-black text-slate-950 mt-0.5">
                  {data.storeName}
                </h1>
              </div>
              <Badge
                className={
                  isPaid
                    ? "bg-slate-950 text-emerald-400 font-black border-2 border-slate-950 text-xs px-3 py-1"
                    : isPendingStatus
                      ? "bg-amber-300 text-slate-950 font-black border-2 border-slate-950 text-xs px-3 py-1 animate-pulse"
                      : "bg-rose-500 text-white font-black border-2 border-slate-950 text-xs px-3 py-1"
                }
              >
                {statusLabel(data.status)}
              </Badge>
            </div>
            {data.description && (
              <p className="text-xs font-bold text-slate-900 mt-1 line-clamp-1">
                Keterangan: {data.description}
              </p>
            )}
          </div>

          <CardContent className="space-y-6 p-6">
            {/* LUNAS (PAID) - OFFICIAL DIGITAL RECEIPT ALA MIDTRANS / TRIPAY */}
            {isPaid ? (
              <div className="space-y-5">
                <div className="rounded-2xl border-3 border-slate-950 bg-emerald-400 p-6 text-center text-slate-950 shadow-[4px_4px_0px_0px_#000]">
                  <div className="grid size-16 place-items-center mx-auto rounded-full bg-slate-950 text-emerald-400 border-2 border-slate-950 shadow-[3px_3px_0px_0px_#000] mb-3">
                    <CheckCircle2 className="size-10 stroke-[3]" />
                  </div>
                  <p className="text-[11px] font-black uppercase tracking-widest text-slate-900">
                    STATUS TRANSAKSI
                  </p>
                  <h2 className="font-display text-2xl md:text-3xl font-black uppercase tracking-tight">
                    Pembayaran Lunas!
                  </h2>
                  <p className="text-xs font-extrabold mt-1 text-slate-900">
                    Dana sebesar <span className="font-black underline">{formatIDR(data.amountFinal)}</span> telah berhasil diverifikasi secara otomatis.
                  </p>
                </div>

                {/* Struk Digital Resmi */}
                <div className="rounded-2xl border-3 border-slate-950 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 p-5 space-y-3.5 shadow-[4px_4px_0px_0px_#000]">
                  <div className="flex items-center justify-between border-b-2 border-dashed border-slate-400 dark:border-slate-700 pb-3">
                    <span className="font-display text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-400">
                      Struk Bukti Pembayaran
                    </span>
                    <Badge className="bg-emerald-500 text-white font-black text-[10px]">
                      TERVERIFIKASI
                    </Badge>
                  </div>

                  <div className="space-y-2 text-xs font-bold">
                    <div className="flex justify-between">
                      <span className="text-slate-600 dark:text-slate-400">No. Referensi:</span>
                      <span className="font-mono font-black text-slate-950 dark:text-white">{data.invoiceRef}</span>
                    </div>
                    {data.paidAt && (
                      <div className="flex justify-between">
                        <span className="text-slate-600 dark:text-slate-400">Waktu Lunas:</span>
                        <span className="font-medium text-slate-950 dark:text-white">{formatDateTime(data.paidAt)}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-slate-600 dark:text-slate-400">Metode Bayar:</span>
                      <span className="font-black text-slate-950 dark:text-white">{data.paidVia || "QRIS Standar (BCA/DANA/E-Wallet)"}</span>
                    </div>
                    {data.customerName && (
                      <div className="flex justify-between">
                        <span className="text-slate-600 dark:text-slate-400">Nama Pembeli:</span>
                        <span className="font-bold text-slate-950 dark:text-white">{data.customerName}</span>
                      </div>
                    )}
                    <Separator className="my-2 bg-slate-300 dark:bg-slate-700" />
                    <div className="flex justify-between">
                      <span className="text-slate-600 dark:text-slate-400">Nominal Dasar:</span>
                      <span className="text-slate-950 dark:text-white">{formatIDR(data.amountBase)}</span>
                    </div>
                    {data.uniqueCode > 0 && (
                      <div className="flex justify-between">
                        <span className="text-slate-600 dark:text-slate-400">Biaya Layanan / Kode Unik:</span>
                        <span className="text-emerald-600 dark:text-emerald-400 font-mono">+{formatIDR(data.uniqueCode)}</span>
                      </div>
                    )}
                    <div className="flex justify-between pt-2 border-t-2 border-slate-950 dark:border-slate-700 text-sm">
                      <span className="font-black text-slate-950 dark:text-white uppercase">Total Dibayar:</span>
                      <span className="font-display font-black text-emerald-600 dark:text-emerald-400 text-lg">
                        {formatIDR(data.amountFinal)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex gap-2">
                  <Button
                    onClick={() => window.print()}
                    className="flex-1 neo-btn-emerald py-5 font-black text-xs"
                  >
                    <Printer className="size-4 mr-1.5 stroke-[2.5]" /> Cetak / Simpan Bukti
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => handleCopy(data.invoiceRef, "Nomor Referensi")}
                    className="neo-btn py-5 font-black text-xs"
                  >
                    <Copy className="size-4 mr-1.5 stroke-[2.5]" /> Salin Ref
                  </Button>
                </div>
              </div>
            ) : isPendingStatus ? (
              /* MENUNGGU BAYAR (PENDING) - SNAP QRIS CHECKOUT */
              <div className="space-y-6">
                {/* Countdown & Live Indicator */}
                <div className="flex items-center justify-between rounded-xl border-2 border-slate-950 dark:border-slate-800 bg-amber-300 px-4 py-2.5 shadow-[3px_3px_0px_0px_#000] text-slate-950">
                  <div className="flex items-center gap-2 text-xs font-black">
                    <span className="relative flex size-2.5">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-slate-950 opacity-75" />
                      <span className="relative inline-flex rounded-full size-2.5 bg-slate-950" />
                    </span>
                    <span>Menunggu Pembayaran</span>
                  </div>
                  <div className="flex items-center gap-1.5 font-mono text-xs font-black">
                    <Clock className="size-3.5 stroke-[3]" />
                    <span>{countdown(data.expiresAt, now)}</span>
                  </div>
                </div>

                {/* Indonesian Standard QRIS Visual Card */}
                <div className="relative mx-auto w-full max-w-[340px] rounded-3xl border-4 border-slate-950 dark:border-emerald-500 bg-white p-5 shadow-[6px_6px_0px_0px_#000] text-slate-950">
                  {/* Top National QRIS Bar */}
                  <div className="flex items-center justify-between border-b-2 border-slate-900 pb-3 mb-3">
                    <div className="flex items-center gap-1.5 font-black tracking-tighter text-sm">
                      <span className="bg-rose-600 text-white px-1.5 py-0.5 rounded text-[11px] font-black uppercase">
                        QRIS
                      </span>
                      <span className="text-[10px] text-slate-700 font-bold uppercase">
                        Standar Nasional
                      </span>
                    </div>
                    <div className="text-[9px] font-black uppercase tracking-wider bg-slate-950 text-white px-2 py-0.5 rounded">
                      GPN
                    </div>
                  </div>

                  {/* QR Image */}
                  <div className="flex justify-center my-1">
                    <QrisImage
                      payload={data.qrPayload}
                      size={250}
                      onImageReady={(url) => setQrDataUrl(url)}
                    />
                  </div>

                  {/* Footer Card Info */}
                  <div className="border-t-2 border-slate-900 pt-2.5 mt-2 text-center">
                    <p className="font-black text-xs text-slate-950 uppercase truncate">
                      {data.storeName}
                    </p>
                    <p className="text-[10px] font-mono text-slate-500">
                      NMID: ID1020021992019 · ASPI
                    </p>
                  </div>
                </div>

                {/* Action Buttons: Unduh QRIS & Salin Nominal Pas */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <Button
                    onClick={handleDownloadQr}
                    className="neo-btn bg-white hover:bg-slate-50 text-slate-950 border-3 border-slate-950 font-black text-xs py-5.5 shadow-[3px_3px_0px_0px_#000]"
                  >
                    <Download className="size-4 mr-2 stroke-[2.5]" />
                    Unduh Gambar QRIS
                  </Button>

                  <Button
                    onClick={() => handleCopy(String(data.amountFinal), "Nominal Transfer")}
                    className="neo-btn-emerald font-black text-xs py-5.5"
                  >
                    <Copy className="size-4 mr-2 stroke-[2.5]" />
                    Salin Nominal Pas
                  </Button>
                </div>

                {/* Instant Manual Check Button */}
                <Button
                  onClick={handleManualCheck}
                  disabled={isCheckingManual || isCancelling}
                  variant="outline"
                  className="w-full neo-btn py-5.5 font-black text-xs bg-emerald-50 hover:bg-emerald-100 text-emerald-950 border-3 border-slate-950 shadow-[3px_3px_0px_0px_#000]"
                >
                  <RefreshCw className={cn("size-4 mr-2 stroke-[2.5]", isCheckingManual && "animate-spin text-emerald-600")} />
                  {isCheckingManual ? "Sedang Memeriksa Mutasi..." : "Sudah Bayar? Cek Status Sekarang"}
                </Button>

                {/* Cancel QRIS Button */}
                <div className="pt-0.5 text-center">
                  <Button
                    type="button"
                    onClick={handleCancelInvoice}
                    disabled={isCancelling || isCheckingManual}
                    variant="ghost"
                    className="w-full text-xs font-black text-rose-600 dark:text-rose-400 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 py-2.5 h-auto transition-colors"
                  >
                    <Ban className="size-3.5 mr-1.5 stroke-[2.5]" />
                    {isCancelling ? "Membatalkan Transaksi..." : "Batalkan Pembayaran (Batal QRIS)"}
                  </Button>
                </div>

                {/* Important Notice Callout */}
                <div className="flex items-start gap-3 rounded-xl border-2 border-slate-950 bg-amber-100 dark:bg-amber-950/40 p-3.5 shadow-[3px_3px_0px_0px_#000] text-slate-950 dark:text-amber-200 text-xs font-bold leading-relaxed">
                  <ShieldCheck className="size-5 shrink-0 text-amber-600 dark:text-amber-400 stroke-[2.5] mt-0.5" />
                  <div>
                    Transfer <strong>pas persis {formatIDR(data.amountFinal)}</strong> tanpa dibulatkan. Sistem gateway mencocokkan pembayaran via kode unik secara instan tanpa perlu unggah bukti transfer.
                  </div>
                </div>

                {/* Order Summary Table */}
                <div className="rounded-2xl border-3 border-slate-950 dark:border-slate-800 bg-background p-4 space-y-2.5 shadow-[3px_3px_0px_0px_#000] text-xs font-extrabold">
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>Nominal Dasar</span>
                    <span className="text-slate-950 dark:text-white font-mono">{formatIDR(data.amountBase)}</span>
                  </div>
                  {data.uniqueCode > 0 && (
                    <div className="flex justify-between text-slate-600 dark:text-slate-400">
                      <span>Biaya Layanan / Kode Unik</span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-mono">+{formatIDR(data.uniqueCode)}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between pt-2.5 border-t-3 border-slate-950 dark:border-slate-800">
                    <span className="font-black text-slate-950 dark:text-white uppercase tracking-wider text-xs">
                      Total Harus Bayar
                    </span>
                    <span className="font-display font-black text-2xl text-emerald-600 dark:text-emerald-400">
                      {formatIDR(data.amountFinal)}
                    </span>
                  </div>
                  <div className="flex justify-between pt-1 text-[11px] text-slate-500">
                    <span>No. Referensi Pesanan</span>
                    <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{data.invoiceRef}</span>
                  </div>
                </div>

                {/* Supported Payment Channels Grid */}
                <div className="space-y-2">
                  <p className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-400 text-center">
                    Mendukung Semua Bank &amp; E-Wallet Indonesia
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-1.5">
                    {SUPPORTED_CHANNELS.map((channel) => (
                      <span
                        key={channel.name}
                        className="rounded-lg border-2 border-slate-950 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-black text-slate-900 dark:text-white shadow-[2px_2px_0px_0px_#000]"
                      >
                        {channel.name}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Interactive Payment Guides Accordion */}
                <div className="space-y-2 pt-2">
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <Wallet className="size-4" /> Petunjuk Cara Pembayaran
                  </h3>

                  <Accordion type="single" collapsible className="w-full space-y-2">
                    <AccordionItem value="bca" className="border-2 border-slate-950 dark:border-slate-800 rounded-xl px-4 bg-background shadow-[2px_2px_0px_0px_#000]">
                      <AccordionTrigger className="font-black text-xs py-3 hover:no-underline text-slate-950 dark:text-white">
                        Cara Bayar via BCA Mobile / myBCA
                      </AccordionTrigger>
                      <AccordionContent className="text-xs font-bold text-slate-700 dark:text-slate-300 space-y-1.5">
                        <ol className="list-decimal pl-4 space-y-1">
                          <li>Buka aplikasi <b>BCA Mobile</b> atau <b>myBCA</b>.</li>
                          <li>Pilih menu <b>QRIS</b> di layar utama.</li>
                          <li>Scan kode QR di layar atau klik ikon <b>Galeri</b> untuk memilih gambar QRIS yang sudah diunduh.</li>
                          <li>Periksa nama penerima ({data.storeName}) dan pastikan nominal tepat <b>{formatIDR(data.amountFinal)}</b>.</li>
                          <li>Masukkan <b>PIN BCA</b> Anda.</li>
                          <li>Pembayaran selesai, status halaman ini akan terverifikasi otomatis.</li>
                        </ol>
                      </AccordionContent>
                    </AccordionItem>

                    <AccordionItem value="livin" className="border-2 border-slate-950 dark:border-slate-800 rounded-xl px-4 bg-background shadow-[2px_2px_0px_0px_#000]">
                      <AccordionTrigger className="font-black text-xs py-3 hover:no-underline text-slate-950 dark:text-white">
                        Cara Bayar via Livin' by Mandiri
                      </AccordionTrigger>
                      <AccordionContent className="text-xs font-bold text-slate-700 dark:text-slate-300 space-y-1.5">
                        <ol className="list-decimal pl-4 space-y-1">
                          <li>Buka aplikasi <b>Livin' by Mandiri</b>.</li>
                          <li>Tap tombol <b>QR Bayar</b> di tengah bawah.</li>
                          <li>Arahkan kamera ke kode QR atau tap <b>Pilih dari Galeri</b>.</li>
                          <li>Konfirmasi nominal transfer <b>{formatIDR(data.amountFinal)}</b>.</li>
                          <li>Masukkan <b>MPIN Mandiri</b> Anda.</li>
                          <li>Selesai! Transaksi lunas seketika.</li>
                        </ol>
                      </AccordionContent>
                    </AccordionItem>

                    <AccordionItem value="brimo" className="border-2 border-slate-950 dark:border-slate-800 rounded-xl px-4 bg-background shadow-[2px_2px_0px_0px_#000]">
                      <AccordionTrigger className="font-black text-xs py-3 hover:no-underline text-slate-950 dark:text-white">
                        Cara Bayar via BRImo
                      </AccordionTrigger>
                      <AccordionContent className="text-xs font-bold text-slate-700 dark:text-slate-300 space-y-1.5">
                        <ol className="list-decimal pl-4 space-y-1">
                          <li>Buka aplikasi <b>BRImo</b> lalu login.</li>
                          <li>Pilih menu <b>QRIS</b> di tengah navigasi.</li>
                          <li>Scan kode QR atau pilih file dari galeri ponsel.</li>
                          <li>Pastikan total tagihan sesuai <b>{formatIDR(data.amountFinal)}</b>.</li>
                          <li>Masukkan <b>PIN BRImo</b> Anda.</li>
                        </ol>
                      </AccordionContent>
                    </AccordionItem>

                    <AccordionItem value="dana" className="border-2 border-slate-950 dark:border-slate-800 rounded-xl px-4 bg-background shadow-[2px_2px_0px_0px_#000]">
                      <AccordionTrigger className="font-black text-xs py-3 hover:no-underline text-slate-950 dark:text-white">
                        Cara Bayar via DANA E-Wallet
                      </AccordionTrigger>
                      <AccordionContent className="text-xs font-bold text-slate-700 dark:text-slate-300 space-y-1.5">
                        <ol className="list-decimal pl-4 space-y-1">
                          <li>Buka aplikasi <b>DANA</b>.</li>
                          <li>Tap menu <b>Pay / Bayar</b> di bagian bawah.</li>
                          <li>Scan QRIS langsung atau tap ikon galeri di pojok kanan atas.</li>
                          <li>Periksa rincian pembayaran, lalu tap <b>Bayar</b>.</li>
                          <li>Masukkan <b>PIN DANA</b> Anda.</li>
                        </ol>
                      </AccordionContent>
                    </AccordionItem>

                    <AccordionItem value="gopay" className="border-2 border-slate-950 dark:border-slate-800 rounded-xl px-4 bg-background shadow-[2px_2px_0px_0px_#000]">
                      <AccordionTrigger className="font-black text-xs py-3 hover:no-underline text-slate-950 dark:text-white">
                        Cara Bayar via GoPay / Gojek
                      </AccordionTrigger>
                      <AccordionContent className="text-xs font-bold text-slate-700 dark:text-slate-300 space-y-1.5">
                        <ol className="list-decimal pl-4 space-y-1">
                          <li>Buka aplikasi <b>Gojek</b> atau <b>GoPay</b>.</li>
                          <li>Klik tombol <b>Bayar</b> pada saldo GoPay.</li>
                          <li>Arahkan kamera ke kode QR atau tap galeri foto.</li>
                          <li>Konfirmasi jumlah pembayaran <b>{formatIDR(data.amountFinal)}</b>.</li>
                          <li>Masukkan <b>PIN GoPay</b> Anda.</li>
                        </ol>
                      </AccordionContent>
                    </AccordionItem>

                    <AccordionItem value="shopee" className="border-2 border-slate-950 dark:border-slate-800 rounded-xl px-4 bg-background shadow-[2px_2px_0px_0px_#000]">
                      <AccordionTrigger className="font-black text-xs py-3 hover:no-underline text-slate-950 dark:text-white">
                        Cara Bayar via ShopeePay / OVO
                      </AccordionTrigger>
                      <AccordionContent className="text-xs font-bold text-slate-700 dark:text-slate-300 space-y-1.5">
                        <ol className="list-decimal pl-4 space-y-1">
                          <li>Buka aplikasi <b>Shopee</b> atau <b>OVO</b>.</li>
                          <li>Pilih menu scan <b>QRIS / Bayar</b>.</li>
                          <li>Scan QR atau upload gambar QR dari memori HP.</li>
                          <li>Periksa nama toko ({data.storeName}) dan masukkan PIN transaksi.</li>
                        </ol>
                      </AccordionContent>
                    </AccordionItem>
                  </Accordion>
                </div>
              </div>
            ) : (
              /* KADALUWARSA / GAGAL / DIBATALKAN */
              <div className="space-y-4 rounded-2xl border-3 border-slate-950 bg-rose-400 p-6 text-center text-slate-950 shadow-[4px_4px_0px_0px_#000]">
                {data.status === "CANCELLED" ? (
                  <Ban className="mx-auto size-12 stroke-[3]" />
                ) : (
                  <XCircle className="mx-auto size-12 stroke-[3]" />
                )}
                <h2 className="font-display text-2xl font-black uppercase">
                  {statusLabel(data.status)}
                </h2>
                <p className="text-xs font-bold">
                  {data.status === "CANCELLED"
                    ? "Transaksi pembayaran QRIS ini telah dibatalkan. Tagihan tidak lagi aktif dan tidak dapat dibayar."
                    : "Batas waktu pembayaran untuk invoice ini telah berakhir. Silakan minta tautan pembayaran baru dari merchant Anda."}
                </p>
                <Button asChild className="neo-btn bg-white text-slate-950 font-black text-xs mt-2">
                  <Link to="/">Kembali ke Beranda</Link>
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Footer Security Badge */}
        <p className="text-center text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1.5">
          <ShieldCheck className="size-3.5 text-emerald-500" /> Didukung oleh Factqris Automatic Ingest Gateway
        </p>
      </div>
    </main>
  );
}
