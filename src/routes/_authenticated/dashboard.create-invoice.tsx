import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  PlusCircle,
  Share2,
} from "lucide-react";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { QrisImage } from "@/components/QrisImage";
import {
  createInvoiceFromDashboard,
  getTransactionDetail,
  getWorkspace,
} from "@/lib/dashboard.functions";
import { countdown, formatDateTime, formatIDR, statusLabel } from "@/lib/format";
import { guidedError } from "@/lib/user-error";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard/create-invoice")({
  head: () => ({
    meta: [
      { title: "Buat Tagihan — FALYZX GATEWAY" },
      {
        name: "description",
        content: "Buat tagihan QRIS dinamis untuk pembeli kamu dan bagikan tautan bayarnya.",
      },
    ],
  }),
  component: CreateInvoicePage,
});

const QUICK_AMOUNTS = [10_000, 20_000, 50_000, 100_000, 200_000, 500_000];
const MIN_AMOUNT = 100;
const MAX_AMOUNT = 500_000_000;

type CreatedInvoice = {
  invoiceId: string;
  invoiceRef: string;
  amountBase: number;
  uniqueCode: number;
  amountFinal: number;
  qrPayload: string;
  status: string;
  expiresAt: string;
};

/*
 * Halaman Buat Tagihan: satu tugas, tanpa menu teknis. Memakai server
 * function buat invoice yang sudah ada; kontrak API dan logika
 * pembayaran tidak berubah. Hasil menampilkan QR, nominal unik yang
 * harus dibayar persis, tautan bayar, dan status yang diperbarui
 * berkala sampai pembayaran terverifikasi atau tagihan kedaluwarsa.
 */
function CreateInvoicePage() {
  const queryClient = useQueryClient();
  const fetchWorkspace = useServerFn(getWorkspace);
  const createInvoice = useServerFn(createInvoiceFromDashboard);
  const fetchDetail = useServerFn(getTransactionDetail);

  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [created, setCreated] = useState<CreatedInvoice | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const workspace = useQuery({
    queryKey: ["workspace-create-invoice"],
    queryFn: () => fetchWorkspace({}),
    staleTime: 30_000,
    retry: false,
  });
  const hasQris = workspace.data?.merchant.hasQris;

  // Hitung mundur batas waktu tagihan yang baru dibuat.
  useEffect(() => {
    if (!created) return;
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, [created]);

  // Pantau status tagihan ini saja (ter-scope merchant di server)
  // sampai selesai, supaya status Berhasil tampil tanpa muat ulang.
  const detailQuery = useQuery({
    queryKey: ["create-invoice-status", created?.invoiceId],
    queryFn: () => fetchDetail({ data: { invoiceId: created?.invoiceId ?? "" } }),
    enabled: Boolean(created),
    refetchInterval: (query) => (query.state.data?.invoice.status === "PENDING" ? 5_000 : false),
    retry: false,
  });
  const liveStatus = detailQuery.data?.invoice.status ?? created?.status ?? "PENDING";
  const expiredByClock =
    created !== null && liveStatus === "PENDING" && new Date(created.expiresAt).getTime() <= now;
  const shownStatus = expiredByClock ? "EXPIRED" : liveStatus;

  const amountNumber = Number(amount || 0);
  const amountValid = amountNumber >= MIN_AMOUNT && amountNumber <= MAX_AMOUNT;

  const mutation = useMutation({
    mutationFn: () =>
      createInvoice({
        data: {
          amount: amountNumber,
          ...(description.trim() ? { description: description.trim() } : {}),
          ...(customerName.trim() ? { customerName: customerName.trim() } : {}),
        },
      }),
    onSuccess: (result) => {
      setCreated(result);
      setNow(Date.now());
      toast.success(`Tagihan ${result.invoiceRef} dibuat (${formatIDR(result.amountFinal)})`);
      void queryClient.invalidateQueries({ queryKey: ["advanced-analytics"] });
      void queryClient.invalidateQueries({ queryKey: ["today-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["overview-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
      void queryClient.invalidateQueries({ queryKey: ["transactions"] });
    },
  });

  const payUrl = created ? `${window.location.origin}/pay/${created.invoiceRef}` : "";
  const error = mutation.isError ? guidedError(mutation.error, "Tagihan gagal dibuat") : null;

  function resetForm() {
    setCreated(null);
    setAmount("");
    setDescription("");
    setCustomerName("");
    mutation.reset();
  }

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight sm:text-2xl">Buat Tagihan</h1>
        <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
          Isi nominal, lalu bagikan QR atau tautan bayar ke pembeli kamu.
        </p>
      </div>

      {hasQris === false ? (
        <Alert>
          <AlertTitle>QRIS toko belum kamu simpan</AlertTitle>
          <AlertDescription className="space-y-3">
            <p>
              Tagihan belum bisa dibuat sebelum QRIS statis toko kamu tersimpan. Simpan dulu,
              setelah itu kembali ke halaman ini.
            </p>
            <Button asChild size="sm">
              <Link to="/dashboard/qris">
                Simpan QRIS toko
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {created ? (
        <section
          aria-label="Hasil tagihan"
          className="rounded-lg border border-border bg-card p-4 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Tagihan kamu siap dibagikan</h2>
            <span
              role="status"
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-semibold",
                shownStatus === "PAID"
                  ? "border-success/40 bg-success/10 text-success"
                  : shownStatus === "PENDING"
                    ? "border-warning/40 bg-warning/10 text-warning"
                    : "border-border bg-muted text-muted-foreground",
              )}
            >
              {shownStatus === "PAID" ? (
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
              ) : (
                <Clock className="size-3.5" aria-hidden="true" />
              )}
              {statusLabel(shownStatus)}
            </span>
          </div>

          <div className="mt-4 grid gap-6 sm:grid-cols-[auto_1fr] sm:items-start">
            <div className="mx-auto">
              <QrisImage payload={created.qrPayload} size={220} />
              <p className="mt-2 text-center text-[11px] text-muted-foreground">
                Pembeli memindai QR ini dengan aplikasi pembayaran yang mendukung QRIS.
              </p>
            </div>
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-xs font-medium text-muted-foreground">
                  Nominal yang harus dibayar persis
                </dt>
                <dd className="mt-0.5 text-2xl font-bold tracking-tight nums">
                  {formatIDR(created.amountFinal)}
                </dd>
                <dd className="mt-0.5 text-xs text-muted-foreground">
                  Nominal pokok {formatIDR(created.amountBase)}
                  {created.uniqueCode > 0
                    ? ` ditambah kode unik ${formatIDR(created.uniqueCode)} supaya pembayaranmu tidak tertukar.`
                    : " tanpa kode unik."}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-muted-foreground">Referensi tagihan</dt>
                <dd className="mt-0.5 font-mono text-xs font-semibold">{created.invoiceRef}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-muted-foreground">Batas waktu bayar</dt>
                <dd className="mt-0.5 text-xs">
                  {formatDateTime(created.expiresAt)}
                  {shownStatus === "PENDING" ? (
                    <>
                      {" "}
                      · sisa waktu{" "}
                      <span className="font-semibold nums">
                        {countdown(created.expiresAt, now)}
                      </span>
                    </>
                  ) : null}
                </dd>
              </div>
              {shownStatus === "PAID" ? (
                <p className="rounded-md border border-success/40 bg-success/10 px-3 py-2 text-xs font-medium text-success">
                  Pembayaran sudah terverifikasi. Kamu bisa melihatnya di daftar transaksi.
                </p>
              ) : shownStatus === "EXPIRED" ? (
                <p className="rounded-md border border-border bg-muted px-3 py-2 text-xs text-muted-foreground">
                  Tagihan ini sudah kedaluwarsa dan tidak bisa dibayar lagi. Buat tagihan baru bila
                  pembeli masih mau membayar.
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Status di halaman ini diperbarui otomatis. Jangan ubah nominal saat membayar,
                  supaya pembayaran terverifikasi dengan benar.
                </p>
              )}
            </dl>
          </div>

          <div className="mt-6 space-y-1.5">
            <Label htmlFor="pay-link" className="text-xs font-medium">
              Tautan bayar untuk pembeli
            </Label>
            <div className="flex items-center gap-2">
              <Input id="pay-link" readOnly value={payUrl} className="h-10 font-mono text-xs" />
              <Button
                type="button"
                variant="outline"
                className="h-10 shrink-0 gap-1.5"
                onClick={() => {
                  void navigator.clipboard.writeText(payUrl);
                  toast.success("Tautan bayar disalin.");
                }}
              >
                <Copy className="size-3.5" aria-hidden="true" />
                Salin
              </Button>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-2">
            <Button type="button" onClick={resetForm} className="h-11 gap-1.5 px-4 font-semibold">
              <PlusCircle className="size-4" aria-hidden="true" />
              Buat tagihan lain
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11 gap-1.5 px-4"
              onClick={() => {
                const shareData = {
                  title: "Tagihan pembayaran QRIS",
                  text: `Bayar ${formatIDR(created.amountFinal)} lewat tautan ini sebelum batas waktunya habis.`,
                  url: payUrl,
                };
                if (typeof navigator.share === "function") {
                  void navigator.share(shareData).catch(() => undefined);
                } else {
                  void navigator.clipboard.writeText(payUrl);
                  toast.success("Tautan bayar disalin, tempel ke aplikasi chat kamu.");
                }
              }}
            >
              <Share2 className="size-3.5" aria-hidden="true" />
              Bagikan
            </Button>
            <Button asChild variant="outline" className="h-11 gap-1.5 px-4">
              <a href={payUrl} target="_blank" rel="noopener noreferrer">
                Buka halaman bayar
                <ExternalLink className="size-3.5" aria-hidden="true" />
              </a>
            </Button>
            <Button asChild variant="ghost" className="h-11 px-4">
              <Link to="/dashboard/transactions">Lihat transaksi</Link>
            </Button>
          </div>
        </section>
      ) : (
        <form
          className="rounded-lg border border-border bg-card p-4 sm:p-6"
          onSubmit={(event) => {
            event.preventDefault();
            if (amountValid && !mutation.isPending) mutation.mutate();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="amount" className="text-sm font-medium">
              Nominal tagihan (Rp)
            </Label>
            <Input
              id="amount"
              inputMode="numeric"
              autoComplete="off"
              value={amount ? Number(amount).toLocaleString("id-ID") : ""}
              onChange={(event) => setAmount(event.target.value.replace(/[^\d]/g, "").slice(0, 9))}
              placeholder="Contoh: 50.000"
              aria-describedby="amount-help"
              className="h-12 text-lg font-semibold nums"
            />
            <p id="amount-help" className="text-xs text-muted-foreground">
              Minimal {formatIDR(MIN_AMOUNT)}. Bila kode unik aktif di pengaturan toko, nominal
              akhir ditambah kode kecil supaya pembayaran tidak tertukar.
              {amountNumber > MAX_AMOUNT
                ? ` Nominal terbesar yang bisa dibuat ${formatIDR(MAX_AMOUNT)}.`
                : null}
            </p>
            <div className="flex flex-wrap gap-2 pt-1" aria-label="Pilihan nominal cepat">
              {QUICK_AMOUNTS.map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setAmount(String(value))}
                  aria-pressed={amountNumber === value}
                  className={cn(
                    "rounded-md border px-3 py-2 text-xs font-medium nums transition-colors",
                    amountNumber === value
                      ? "border-primary bg-primary/10 text-primary-strong"
                      : "border-border text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  {formatIDR(value)}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6 space-y-2">
            <Label htmlFor="description" className="text-sm font-medium">
              Keterangan <span className="font-normal text-muted-foreground">(opsional)</span>
            </Label>
            <Input
              id="description"
              value={description}
              maxLength={160}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Contoh: Paket 1 bulan"
              className="h-11 text-sm"
            />
          </div>

          <div className="mt-4 space-y-2">
            <Label htmlFor="customer" className="text-sm font-medium">
              Nama pembeli <span className="font-normal text-muted-foreground">(opsional)</span>
            </Label>
            <Input
              id="customer"
              value={customerName}
              maxLength={80}
              onChange={(event) => setCustomerName(event.target.value)}
              placeholder="Contoh: Budi"
              className="h-11 text-sm"
            />
          </div>

          {error ? (
            <Alert variant="destructive" className="mt-6">
              <AlertTitle>{error.title}</AlertTitle>
              <AlertDescription>{error.detail}</AlertDescription>
            </Alert>
          ) : null}

          <Button
            type="submit"
            disabled={!amountValid || mutation.isPending || hasQris === false}
            className="mt-6 h-12 w-full gap-2 text-sm font-semibold sm:w-auto sm:px-6"
          >
            <PlusCircle className="size-4" aria-hidden="true" />
            {mutation.isPending ? "Membuat tagihan…" : "Buat tagihan"}
          </Button>
          {!amountValid && amount ? (
            <p className="mt-2 text-xs text-destructive">
              Nominal harus antara {formatIDR(MIN_AMOUNT)} dan {formatIDR(MAX_AMOUNT)}.
            </p>
          ) : null}
        </form>
      )}
    </div>
  );
}
