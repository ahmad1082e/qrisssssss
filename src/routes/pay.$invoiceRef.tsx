import { useCallback, useEffect, useState, useRef } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertCircle,
  ArrowDownToLine,
  Ban,
  CheckCircle2,
  Clock,
  Clock3,
  Copy,
  Download,
  ExternalLink,
  Info,
  QrCode,
  RefreshCw,
  Share2,
  ShieldCheck,
  ShoppingCart,
  Store,
  Wallet,
  XCircle,
  Building2,
  CheckCheck,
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
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { countdown, formatDateTime, formatIDR, statusLabel } from "@/lib/format";
import { cancelPublicInvoice, getPublicInvoice, type PublicInvoice } from "@/lib/pay.functions";
import { extractNmid } from "@/lib/qris";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/pay/$invoiceRef")({
  head: ({ params }) => ({
    meta: [
      { title: `Pembayaran ${params.invoiceRef} — FALYZX GATEWAY` },
      {
        name: "description",
        content:
          "Selesaikan pembayaran QRIS dengan nominal yang sudah terkunci. Status pembayaran diperbarui otomatis seketika.",
      },
      { property: "og:title", content: `Bayar ${params.invoiceRef} — FALYZX GATEWAY` },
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
  { name: "BCA Mobile / myBCA", type: "Bank" },
  { name: "Livin' by Mandiri", type: "Bank" },
  { name: "BRImo", type: "Bank" },
  { name: "BNI Mobile", type: "Bank" },
  { name: "BSI Mobile", type: "Bank" },
  { name: "DANA", type: "E-Wallet" },
  { name: "GoPay", type: "E-Wallet" },
  { name: "OVO", type: "E-Wallet" },
  { name: "ShopeePay", type: "E-Wallet" },
  { name: "LinkAja", type: "E-Wallet" },
];

type PaidBranding = {
  logoUrl?: string;
  brandColor?: string;
  footerText?: string;
  supportContact?: string;
} | null | undefined;

function parseHexColor(value: string | undefined): [number, number, number] | null {
  if (!value) return null;
  const match = /^#([0-9a-f]{6})$/i.exec(value.trim());
  if (!match) return null;
  const hex = match[1] ?? "";
  return [
    parseInt(hex.slice(0, 2), 16),
    parseInt(hex.slice(2, 4), 16),
    parseInt(hex.slice(4, 6), 16),
  ];
}

function mixColor(rgb: [number, number, number], target: [number, number, number], amount: number) {
  const mixed = rgb.map((channel, index) =>
    Math.round(channel + ((target[index] ?? channel) - channel) * amount),
  );
  return `rgb(${mixed[0]}, ${mixed[1]}, ${mixed[2]})`;
}

function relativeLuminance([r, g, b]: [number, number, number]) {
  const channel = (value: number) => {
    const srgb = value / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function PaidReceipt({
  data,
  branding,
  onCopy,
  copiedField,
}: {
  data: PublicInvoice;
  branding: PaidBranding;
  onCopy: (text: string, label: string, fieldKey: string) => void;
  copiedField: string | null;
}) {
  const [finished, setFinished] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);

  const brandRgb = parseHexColor(branding?.brandColor) ?? [0, 123, 255];
  const brandColor = `rgb(${brandRgb[0]}, ${brandRgb[1]}, ${brandRgb[2]})`;
  const luminance = relativeLuminance(brandRgb);
  // Teks putih di atas warna merchant; warna terang diganti teks gelap supaya terbaca.
  const onBrand = luminance > 0.4 ? "#17202A" : "#FFFFFF";
  const curveColor =
    luminance > 0.9
      ? mixColor(brandRgb, [0, 0, 0], 0.05)
      : mixColor(brandRgb, [255, 255, 255], onBrand === "#FFFFFF" ? 0.14 : 0.35);
  const doneButton =
    luminance < 0.03
      ? { backgroundColor: "#FFFFFF", color: "#17202A" }
      : { backgroundColor: "#101828", color: "#FFFFFF" };

  const storeName = data.storeName || "Toko";
  const initial = storeName.trim().charAt(0).toUpperCase() || "T";
  const details = [
    { label: "Toko", value: storeName },
    { label: "Metode", value: data.paidVia },
    { label: "Nama pembeli", value: data.customerName },
    { label: "Keterangan", value: data.description },
  ].filter((row) => row.value && row.value.trim() !== "");

  async function handleShare() {
    const shareData = {
      title: `Pembayaran ${data.invoiceRef}`,
      text: `Pembayaran ke ${storeName} sebesar ${formatIDR(data.amountFinal)} sudah berhasil.`,
      url: window.location.href,
    };
    if (navigator.share) {
      try {
        await navigator.share(shareData);
      } catch {
        // Pengguna membatalkan bagikan; tidak perlu pesan apa pun.
      }
      return;
    }
    onCopy(window.location.href, "Tautan struk", "shareLink");
  }

  return (
    <main
      className="paid-screen relative min-h-dvh overflow-hidden"
      style={{ backgroundColor: brandColor, color: onBrand }}
    >
      {/* Dua lengkungan besar yang sedikit lebih terang di bagian atas */}
      <div aria-hidden className="paid-no-print pointer-events-none absolute inset-x-0 top-0">
        <div
          className="absolute -top-56 -left-32 size-[420px] rounded-full"
          style={{ backgroundColor: curveColor }}
        />
        <div
          className="absolute -top-64 right-[-140px] size-[380px] rounded-full"
          style={{ backgroundColor: curveColor }}
        />
      </div>

      <div className="relative mx-auto flex min-h-dvh w-full max-w-[420px] flex-col px-5 pt-4 pb-8">
        <div className="paid-no-print flex justify-end">
          <button
            type="button"
            onClick={handleShare}
            aria-label="Bagikan struk"
            className="grid size-9 place-items-center rounded-full transition-opacity hover:opacity-80"
            style={{ backgroundColor: curveColor, color: onBrand }}
          >
            <Share2 className="size-4" />
          </button>
        </div>

        {/* Bagian atas */}
        <div className="paid-no-print pt-4 text-center">
          <div className="mx-auto grid size-16 place-items-center rounded-full bg-white shadow-sm">
            <svg viewBox="0 0 24 24" className="size-9" fill="none" aria-hidden>
              <path
                d="M4.5 12.5 L9.5 17.5 L19.5 6.5"
                stroke="#16A34A"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="paid-check-path"
              />
            </svg>
          </div>
          <h1 className="mt-4 text-2xl font-bold">Pembayaran berhasil</h1>
          <p className="mt-1.5 text-sm opacity-90">
            {storeName} sudah menerima pembayaranmu.
          </p>
        </div>

        {finished ? (
          <p className="paid-no-print px-2 py-14 text-center text-lg font-semibold">
            Kamu bisa tutup halaman ini.
          </p>
        ) : (
          <>
            {/* Struk */}
            <section className="paid-receipt-card paid-receipt-rise relative mt-6 rounded-b-2xl bg-white text-slate-900 shadow-lg">
              {/* Tepi atas bergerigi halus seperti sobekan struk */}
              <div
                aria-hidden
                className="absolute inset-x-0 -top-[8px] h-[8px]"
                style={{
                  backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8'%3E%3Cpath d='M0 8L6 1L12 8Z' fill='white'/%3E%3C/svg%3E")`,
                  backgroundSize: "12px 8px",
                  backgroundRepeat: "repeat-x",
                }}
              />
              <div className="px-5 pt-5 pb-5">
                {/* Hanya muncul di hasil cetak, karena judul di latar ikut disembunyikan */}
                <p className="mb-4 hidden text-center text-lg font-bold print:block">
                  Pembayaran berhasil
                </p>
                <div className="flex items-start justify-between gap-3">
                  {branding?.logoUrl && !logoFailed ? (
                    <img
                      src={branding.logoUrl}
                      alt={`Logo ${storeName}`}
                      className="size-10 shrink-0 rounded-lg border border-slate-200 object-contain"
                      onError={() => setLogoFailed(true)}
                    />
                  ) : (
                    <div
                      aria-hidden
                      className="grid size-10 shrink-0 place-items-center rounded-lg text-base font-bold"
                      style={{ backgroundColor: brandColor, color: onBrand }}
                    >
                      {initial}
                    </div>
                  )}
                  <div className="min-w-0 text-right">
                    {data.paidAt && (
                      <p className="text-xs text-slate-500 tabular-nums">
                        {formatDateTime(data.paidAt)}
                      </p>
                    )}
                    <div className="mt-0.5 flex items-center justify-end gap-1.5">
                      <span className="font-mono text-xs font-semibold break-all tabular-nums">
                        {data.invoiceRef}
                      </span>
                      <button
                        type="button"
                        onClick={() => onCopy(data.invoiceRef, "Nomor referensi", "paidRef")}
                        aria-label="Salin nomor referensi"
                        className="paid-no-print shrink-0 text-slate-400 transition-colors hover:text-slate-700"
                      >
                        {copiedField === "paidRef" ? (
                          <CheckCheck className="size-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="size-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="my-4 border-t border-slate-200" />

                <p className="text-xs text-slate-500">Total dibayar</p>
                <p className="mt-0.5 text-4xl font-extrabold tracking-tight tabular-nums">
                  {formatIDR(data.amountFinal)}
                </p>

                <dl className="mt-5 space-y-3">
                  {details.map((row) => (
                    <div key={row.label}>
                      <dt className="text-[11px] text-slate-500">{row.label}</dt>
                      <dd className="mt-0.5 text-sm font-medium break-words">{row.value}</dd>
                    </div>
                  ))}
                </dl>

                <div className="my-5 border-t border-dashed border-slate-300" />

                <div className="space-y-1.5 text-sm tabular-nums">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-slate-500">Nominal tagihan</span>
                    <span className="font-medium">{formatIDR(data.amountBase)}</span>
                  </div>
                  {data.uniqueCode > 0 && (
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-slate-500">Kode unik</span>
                      <span className="font-medium">+{formatIDR(data.uniqueCode)}</span>
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* Tombol bawah */}
            <div className="paid-no-print mt-5 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => window.print()}
                className="rounded-xl bg-white px-4 py-3 text-sm font-semibold text-slate-900 shadow-sm transition-opacity hover:opacity-90"
              >
                Simpan struk
              </button>
              <button
                type="button"
                onClick={() => setFinished(true)}
                className="rounded-xl px-4 py-3 text-sm font-semibold shadow-sm transition-opacity hover:opacity-90"
                style={doneButton}
              >
                Selesai
              </button>
            </div>
          </>
        )}

        {(branding?.footerText || branding?.supportContact) && (
          <footer className="paid-no-print mt-auto space-y-1 pt-6 text-center text-xs opacity-85">
            {branding?.footerText && <p>{branding.footerText}</p>}
            {branding?.supportContact && <p>{branding.supportContact}</p>}
          </footer>
        )}
      </div>
    </main>
  );
}

function PayPage() {
  const { invoiceRef } = Route.useParams();
  const fetchInvoice = useServerFn(getPublicInvoice);
  const [now, setNow] = useState(() => Date.now());
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const handleQrImageReady = useCallback((url: string) => {
    setQrDataUrl(url);
  }, []);
  const [isCheckingManual, setIsCheckingManual] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const audioPlayedRef = useRef(false);

  // Custom checkout branding state
  const [branding, setBranding] = useState<{
    logoUrl?: string;
    brandColor?: string;
    checkoutHeadline?: string;
    paymentDescription?: string;
    footerText?: string;
    supportContact?: string;
  } | null>(null);

  const { data, isPending, refetch } = useQuery({
    queryKey: ["public-invoice", invoiceRef],
    queryFn: () => fetchInvoice({ data: { ref: invoiceRef } }),
    refetchInterval: (query) =>
      query.state.data && query.state.data.status === "PENDING" ? 3500 : false,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    if (data?.branding) {
      setBranding(data.branding);
    }
  }, [data?.branding]);

  // Note: Anonymous table subscriptions on invoices are intentionally closed via RLS to prevent public data scraping;
  // getPublicInvoice serverFn polling every 3500ms updates checkout status automatically and securely.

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
      await cancelInvoiceFn({
        data: {
          ref: invoiceRef,
          ...(data?.cancelToken ? { cancelToken: data.cancelToken } : {}),
        },
      });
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

  function handleCopy(text: string, label: string, fieldKey: string) {
    void navigator.clipboard.writeText(text);
    setCopiedField(fieldKey);
    toast.success(`${label} berhasil disalin!`);
    setTimeout(() => {
      setCopiedField(null);
    }, 2000);
  }

  if (isPending) {
    return (
      <main className="grid min-h-screen place-items-center px-4 bg-background">
        <div className="w-full max-w-4xl space-y-4">
          <Skeleton className="h-12 w-full rounded-2xl" />
          <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
            <Skeleton className="h-[460px] md:col-span-2 rounded-2xl" />
            <Skeleton className="h-[460px] md:col-span-3 rounded-2xl" />
          </div>
        </div>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="grid min-h-screen place-items-center px-4 text-center bg-background">
        <div className="space-y-4 p-8 rounded-3xl max-w-md bg-card border border-border shadow-sm">
          <XCircle className="mx-auto size-12 text-rose-500" />
          <h1 className="font-display text-2xl font-bold text-foreground">Invoice Tidak Ditemukan</h1>
          <p className="text-sm text-muted-foreground leading-relaxed">
            Tautan pembayaran tidak valid atau sudah kadaluwarsa. Silakan hubungi merchant Anda.
          </p>
          <Button asChild className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold">
            <Link to="/">Kembali ke Beranda</Link>
          </Button>
        </div>
      </main>
    );
  }

  const isPaid = data.status === "PAID";
  const isPendingStatus = data.status === "PENDING";
  const isExpired = data.status === "EXPIRED";
  const isCancelled = data.status === "CANCELLED";
  const nmid = extractNmid(data.qrPayload);

  if (isPaid) {
    return (
      <PaidReceipt
        data={data}
        branding={branding ?? data.branding}
        onCopy={handleCopy}
        copiedField={copiedField}
      />
    );
  }

  return (
    <main className="min-h-screen bg-slate-50/60 dark:bg-slate-950 text-foreground py-6 px-4 sm:px-6 relative flex flex-col justify-between">
      {/* Ambient background glow */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 size-[600px] rounded-full bg-emerald-500/5 blur-[160px]" />
      </div>

      <div className="relative z-10 mx-auto w-full max-w-4xl space-y-5">
        {/* Top Navbar / Brand Bar */}
        <header className="flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800 pb-4">
          <Link to="/" className="flex items-center gap-2.5 group">
            {branding?.logoUrl ? (
              <img
                src={branding.logoUrl}
                alt="Logo Merchant"
                className="size-9 rounded-xl object-contain bg-white border border-slate-200 dark:border-slate-800 shadow-xs"
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                }}
              />
            ) : (
              <div
                className="grid size-9 place-items-center rounded-xl bg-[#101828] dark:bg-emerald-500 text-white dark:text-slate-950 shadow-xs transition-transform group-hover:scale-105"
                style={branding?.brandColor ? { backgroundColor: branding.brandColor } : undefined}
              >
                <QrCode className="size-5 stroke-[2.2]" />
              </div>
            )}
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-base text-slate-900 dark:text-white">
                  {data.storeName || "FALYZX GATEWAY"}
                </span>
                <Badge
                  variant="outline"
                  className="px-1.5 py-0 text-[10px] font-medium border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/5"
                >
                  Terverifikasi
                </Badge>
              </div>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">Checkout Resmi</p>
            </div>
          </Link>

          <div className="flex items-center gap-2">
            <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground shadow-2xs">
              <ShieldCheck className="size-3.5 text-emerald-600 dark:text-emerald-400" />
              Standar QRIS Nasional &amp; ASPI
            </span>
            <Badge
              className={cn(
                "font-semibold text-xs px-3 py-1 rounded-full border",
                isPaid && "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
                isPendingStatus && "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30 animate-pulse",
                (isExpired || isCancelled) && "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30",
              )}
            >
              {statusLabel(data.status)}
            </Badge>
          </div>
        </header>

        {/* ── DEALTECH CHEKOUTV1 STYLE NOTICE BAR ── */}
        <div
          role="note"
          className={cn(
            "flex flex-wrap items-center justify-between gap-2.5 rounded-xl border px-4 py-2.5 text-xs transition-colors",
            isPendingStatus && "bg-amber-500/10 border-amber-500/25 text-amber-900 dark:text-amber-200",
            isPaid && "bg-emerald-500/10 border-emerald-500/25 text-emerald-900 dark:text-emerald-200",
            (isExpired || isCancelled) && "bg-rose-500/10 border-rose-500/25 text-rose-900 dark:text-rose-200",
          )}
        >
          <div className="flex items-center gap-2 font-medium">
            {isPaid ? (
              <CheckCircle2 className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : isPendingStatus ? (
              <Clock3 className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
            ) : (
              <Ban className="size-4 shrink-0 text-rose-600 dark:text-rose-400" />
            )}
            <span>
              {isPaid
                ? "Pembayaran telah terverifikasi lunas oleh sistem."
                : isPendingStatus
                  ? branding?.checkoutHeadline || "Selesaikan pembayaran sebelum batas waktu berakhir."
                  : isCancelled
                    ? "Transaksi pembayaran ini telah dibatalkan."
                    : "Waktu pembayaran telah habis (Invoice Expired)."}
            </span>
          </div>

          {isPendingStatus && (
            <div className="flex items-center gap-1.5 font-mono font-bold text-amber-700 dark:text-amber-300">
              <Clock className="size-3.5" />
              <span>{countdown(data.expiresAt, now)}</span>
            </div>
          )}
        </div>

        {isPendingStatus ? (

          /* ── PENDING STATE: 2-COLUMN DEALTECH CHEKOUTV1 GRID ── */
          <div className="grid grid-cols-1 md:grid-cols-5 gap-5 items-start">
            {/* ── LEFT COLUMN (2 Cols): ORDER SUMMARY ── */}
            <div className="md:col-span-2 space-y-4">
              {/* Merchant & Order Details Card */}
              <div className="rounded-2xl border border-border bg-card p-5 space-y-4 shadow-2xs">
                <div className="flex items-center gap-3">
                  <span className="flex size-11 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 shrink-0">
                    <Store className="size-5" />
                  </span>
                  <div className="min-w-0">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground block">
                      Merchant Penerima
                    </span>
                    <h3 className="font-display font-bold text-base text-foreground truncate">
                      {data.storeName}
                    </h3>
                  </div>
                </div>

                {/* Instructions / Order Notes */}
                <div className="rounded-xl bg-muted/50 p-3 text-xs text-muted-foreground space-y-1">
                  <span className="font-semibold text-foreground block mb-0.5">Petunjuk Pembayaran:</span>
                  <p className="leading-relaxed">
                    {branding?.paymentDescription || data.description || "Transfer tepat sesuai total nominal yang tertera agar pembayaran terverifikasi otomatis."}
                  </p>
                  {data.description && branding?.paymentDescription && (
                    <p className="text-[11px] text-muted-foreground pt-1 border-t border-border/50">
                      Pesanan: {data.description}
                    </p>
                  )}
                </div>

                {/* Breakdown List (DealTech Summary Style) */}
                <div className="space-y-2 text-xs pt-1">
                  <div className="flex justify-between py-1.5 border-b border-dashed border-border/80 text-muted-foreground">
                    <span>Nominal Dasar</span>
                    <span className="font-mono font-semibold text-foreground">{formatIDR(data.amountBase)}</span>
                  </div>

                  {data.uniqueCode > 0 && (
                    <div className="flex justify-between py-1.5 border-b border-dashed border-border/80 text-muted-foreground">
                      <span>Kode Unik Verifikasi</span>
                      <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">+{formatIDR(data.uniqueCode)}</span>
                    </div>
                  )}

                  <div className="flex justify-between py-1.5 border-b border-dashed border-border/80 text-muted-foreground">
                    <span>No. Referensi</span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-bold text-foreground">{data.invoiceRef}</span>
                      <button
                        type="button"
                        onClick={() => handleCopy(data.invoiceRef, "Nomor Referensi", "invoiceRef")}
                        className="text-muted-foreground hover:text-foreground transition-colors"
                        title="Salin Referensi"
                      >
                        {copiedField === "invoiceRef" ? (
                          <CheckCheck className="size-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="size-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {data.customerName && (
                    <div className="flex justify-between py-1.5 border-b border-dashed border-border/80 text-muted-foreground">
                      <span>Nama Pembeli</span>
                      <span className="font-semibold text-foreground">{data.customerName}</span>
                    </div>
                  )}

                  {/* Total Tagihan Pas */}
                  <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-3.5 mt-2 space-y-1">
                    <div className="flex justify-between items-center text-[11px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                      <span>Total Harus Ditransfer</span>
                      <button
                        type="button"
                        onClick={() => handleCopy(String(data.amountFinal), "Nominal Transfer", "totalAmount")}
                        className="inline-flex items-center gap-1 rounded bg-background/80 hover:bg-background px-2 py-0.5 text-[10px] text-foreground font-mono transition-all shadow-2xs"
                      >
                        {copiedField === "totalAmount" ? (
                          <>
                            <CheckCheck className="size-3 text-emerald-600" />
                            <span>Tersalin</span>
                          </>
                        ) : (
                          <>
                            <Copy className="size-3" />
                            <span>Salin</span>
                          </>
                        )}
                      </button>
                    </div>
                    <p
                      className="font-display text-2xl font-black"
                      style={branding?.brandColor ? { color: branding.brandColor } : undefined}
                    >
                      {formatIDR(data.amountFinal)}
                    </p>
                    <p className="text-[10px] text-muted-foreground leading-tight">
                      *Transfer <strong>pas tepat {formatIDR(data.amountFinal)}</strong> tanpa dibulatkan agar terbaca otomatis.
                    </p>
                  </div>
                </div>

                {/* Cancel Invoice Link */}
                <div className="pt-1 text-center">
                  <button
                    type="button"
                    onClick={handleCancelInvoice}
                    disabled={isCancelling || isCheckingManual}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:text-rose-700 transition-colors py-1 disabled:opacity-50"
                  >
                    <Ban className="size-3.5" />
                    <span>{isCancelling ? "Membatalkan..." : "Batalkan Transaksi (Batal QRIS)"}</span>
                  </button>
                </div>
              </div>

              {/* Supported Payment Channels Grid */}
              <div className="rounded-2xl border border-border bg-card p-4 space-y-2.5 shadow-2xs">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block text-center">
                  Bisa Dibayar Melalui
                </span>
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  {SUPPORTED_CHANNELS.map((channel) => (
                    <span
                      key={channel.name}
                      className="rounded-lg border border-border bg-muted/40 px-2 py-0.5 text-[10px] font-medium text-foreground"
                    >
                      {channel.name}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* ── RIGHT COLUMN (3 Cols): QRIS DISPLAY & ACTIONS ── */}
            <div className="md:col-span-3 space-y-4">
              <div className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-5 shadow-2xs">
                {/* Method Header (DealTech style) */}
                <div className="flex items-center justify-between border-b border-dashed border-border pb-3.5">
                  <div className="flex items-center gap-2.5">
                    <span className="flex size-8 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                      <QrCode className="size-4" />
                    </span>
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
                        Metode Terpilih
                      </span>
                      <strong className="text-sm font-bold text-foreground">
                        QRIS Dinamis Otomatis
                      </strong>
                    </div>
                  </div>
                  <span className="rounded-md bg-emerald-500/15 border border-emerald-500/25 px-2 py-0.5 text-[10px] font-mono font-bold text-emerald-600 dark:text-emerald-400">
                    REALTIME 24/7
                  </span>
                </div>

                {/* Indonesian Standard QRIS Frame */}
                <div className="mx-auto w-full max-w-[320px] rounded-2xl border border-border bg-white p-4 shadow-sm text-slate-950">
                  {/* Top National QRIS Header */}
                  <div className="flex items-center justify-between border-b border-slate-200 pb-2 mb-2">
                    <div className="flex items-center gap-1.5 font-bold text-xs">
                      <span className="bg-rose-600 text-white px-1.5 py-0.5 rounded text-[10px] font-extrabold uppercase">
                        QRIS
                      </span>
                      <span className="text-[9px] text-slate-600 font-semibold uppercase">
                        Pembayaran Nasional
                      </span>
                    </div>
                    <span className="text-[8px] font-black uppercase tracking-wider bg-slate-900 text-white px-1.5 py-0.5 rounded">
                      GPN
                    </span>
                  </div>

                  {/* QR Image Render with Clean High-Contrast Frame */}
                  <div className="relative flex justify-center py-2 overflow-hidden rounded-xl bg-white">
                    <QrisImage
                      payload={data.qrPayload}
                      size={240}
                      onImageReady={handleQrImageReady}
                    />
                  </div>

                  {/* Footer Card Info */}
                  <div className="border-t border-slate-200 pt-2 text-center space-y-0.5">
                    <p className="font-bold text-xs text-slate-900 uppercase truncate">
                      {data.storeName}
                    </p>
                    {nmid && (
                      <p className="text-[9px] font-mono text-slate-500">
                        NMID: {nmid} · ASPI
                      </p>
                    )}
                  </div>
                </div>

                {/* Primary Action Buttons */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <Button
                    onClick={handleDownloadQr}
                    variant="outline"
                    className="rounded-xl border-border hover:bg-accent font-semibold text-xs py-5"
                  >
                    <Download className="size-4 mr-2 text-emerald-600 dark:text-emerald-400" />
                    Unduh Gambar QRIS
                  </Button>

                  <Button
                    onClick={() => handleCopy(String(data.amountFinal), "Nominal Transfer", "nominalBtn")}
                    className="rounded-xl text-white font-semibold text-xs py-5 transition-opacity hover:opacity-90"
                    style={{ backgroundColor: branding?.brandColor || "#10B981" }}
                  >
                    <Copy className="size-4 mr-2" />
                    Salin Nominal Pas
                  </Button>
                </div>

                {/* Instant Status Verification Ping */}
                <div className="rounded-xl border border-border bg-muted/40 p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="relative flex size-2">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                        <span className="relative inline-flex rounded-full size-2 bg-emerald-500" />
                      </span>
                      <span className="text-muted-foreground text-[11px] font-medium">
                        Pemantau mutasi aktif otomatis (<span className="font-mono text-emerald-600 dark:text-emerald-400">anti-delay</span>)
                      </span>
                    </div>
                  </div>

                  <Button
                    onClick={handleManualCheck}
                    disabled={isCheckingManual || isCancelling}
                    variant="outline"
                    className="w-full rounded-lg border-border/80 bg-background hover:bg-accent text-xs font-semibold py-4"
                  >
                    <RefreshCw className={cn("size-3.5 mr-2", isCheckingManual && "animate-spin text-emerald-600")} />
                    {isCheckingManual ? "Sedang Memeriksa Mutasi..." : "Sudah Transfer? Periksa Status Sekarang"}
                  </Button>
                </div>

                {/* Payment Instructions Accordion */}
                <div className="space-y-2 pt-1">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                    <Wallet className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Petunjuk Cara Pembayaran</span>
                  </div>

                  <Accordion type="single" collapsible className="w-full space-y-1.5 text-xs">
                    <AccordionItem value="bca" className="border border-border rounded-xl px-3 bg-muted/20">
                      <AccordionTrigger className="font-semibold text-xs py-2.5 hover:no-underline">
                        BCA Mobile / myBCA
                      </AccordionTrigger>
                      <AccordionContent className="text-muted-foreground space-y-1 pb-3 leading-relaxed">
                        <ol className="list-decimal pl-4 space-y-0.5">
                          <li>Buka aplikasi <strong>BCA Mobile</strong> atau <strong>myBCA</strong>.</li>
                          <li>Pilih menu <strong>QRIS</strong> di layar utama.</li>
                          <li>Arahkan kamera ke kode QR atau klik ikon <strong>Galeri</strong> untuk memilih gambar yang telah diunduh.</li>
                          <li>Pastikan nominal transfer pas <strong>{formatIDR(data.amountFinal)}</strong>.</li>
                          <li>Masukkan PIN BCA Anda. Transaksi lunas otomatis.</li>
                        </ol>
                      </AccordionContent>
                    </AccordionItem>

                    <AccordionItem value="livin" className="border border-border rounded-xl px-3 bg-muted/20">
                      <AccordionTrigger className="font-semibold text-xs py-2.5 hover:no-underline">
                        Livin' by Mandiri
                      </AccordionTrigger>
                      <AccordionContent className="text-muted-foreground space-y-1 pb-3 leading-relaxed">
                        <ol className="list-decimal pl-4 space-y-0.5">
                          <li>Buka aplikasi <strong>Livin' by Mandiri</strong>.</li>
                          <li>Tap tombol <strong>QR Bayar</strong> di navigasi bawah.</li>
                          <li>Scan QR atau pilih gambar dari galeri HP.</li>
                          <li>Konfirmasi nominal <strong>{formatIDR(data.amountFinal)}</strong> dan selesaikan dengan PIN.</li>
                        </ol>
                      </AccordionContent>
                    </AccordionItem>

                    <AccordionItem value="dana" className="border border-border rounded-xl px-3 bg-muted/20">
                      <AccordionTrigger className="font-semibold text-xs py-2.5 hover:no-underline">
                        DANA / GoPay / ShopeePay / OVO
                      </AccordionTrigger>
                      <AccordionContent className="text-muted-foreground space-y-1 pb-3 leading-relaxed">
                        <ol className="list-decimal pl-4 space-y-0.5">
                          <li>Buka aplikasi e-wallet pilihan Anda.</li>
                          <li>Pilih menu <strong>Bayar / Pay / Scan QRIS</strong>.</li>
                          <li>Scan QRIS langsung atau unggah tangkapan layar dari galeri.</li>
                          <li>Pastikan nominal transfer sesuai <strong>{formatIDR(data.amountFinal)}</strong>.</li>
                          <li>Masukkan PIN transaksi Anda. Selesai!</li>
                        </ol>
                      </AccordionContent>
                    </AccordionItem>
                  </Accordion>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* ── EXPIRED OR CANCELLED STATE ── */
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-8 text-center text-foreground space-y-4">
            <Ban className="mx-auto size-14 text-rose-500 stroke-[2]" />
            <h2 className="font-display text-2xl font-bold">
              {statusLabel(data.status)}
            </h2>
            <p className="text-sm text-muted-foreground max-w-md mx-auto leading-relaxed">
              {isCancelled
                ? "Transaksi pembayaran QRIS ini telah dibatalkan. Tagihan tidak lagi aktif dan tidak dapat dibayar."
                : "Batas waktu pembayaran untuk invoice ini telah berakhir. Silakan hubungi merchant untuk meminta tautan pembayaran baru."}
            </p>
            <Button asChild className="rounded-xl bg-background hover:bg-muted text-foreground border border-border font-semibold text-xs py-5">
              <Link to="/">Kembali ke Beranda</Link>
            </Button>
          </div>
        )}

        {/* Footer Security Note & Support Contact */}
        <footer className="text-center text-[11px] text-slate-500 dark:text-slate-400 space-y-1 pt-4">
          {branding?.supportContact && (
            <p className="font-medium text-slate-600 dark:text-slate-300">
              {branding.supportContact}
            </p>
          )}
          <div className="flex items-center justify-center gap-1.5">
            <ShieldCheck className="size-3.5 text-emerald-500" />
            <span>{branding?.footerText || "Infrastruktur pembayaran diproses aman oleh FALYZX GATEWAY"}</span>
          </div>
        </footer>
      </div>
    </main>
  );
}
