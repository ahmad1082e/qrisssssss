import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Clock, Copy, QrCode, ShieldCheck, XCircle } from "lucide-react";
import { toast } from "sonner";

import { QrisImage } from "@/components/QrisImage";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { countdown, formatIDR, statusLabel } from "@/lib/format";
import { getPublicInvoice } from "@/lib/pay.functions";

export const Route = createFileRoute("/pay/$invoiceRef")({
  head: ({ params }) => ({
    meta: [
      { title: `Bayar ${params.invoiceRef} — Factqris Gateway` },
      {
        name: "description",
        content:
          "Selesaikan pembayaran QRIS dengan nominal yang sudah terkunci. Status pembayaran diperbarui otomatis.",
      },
      { property: "og:title", content: `Bayar ${params.invoiceRef} — Factqris Gateway` },
      {
        property: "og:description",
        content: "Scan QRIS, bayar sesuai nominal, status akan terkonfirmasi otomatis.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PayPage,
});

function PayPage() {
  const { invoiceRef } = Route.useParams();
  const fetchInvoice = useServerFn(getPublicInvoice);
  const [now, setNow] = useState(() => Date.now());

  const { data, isPending } = useQuery({
    queryKey: ["public-invoice", invoiceRef],
    queryFn: () => fetchInvoice({ data: { ref: invoiceRef } }),
    refetchInterval: (query) =>
      query.state.data && query.state.data.status === "PENDING" ? 3000 : false,
  });

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  if (isPending) {
    return (
      <main className="grid min-h-screen place-items-center px-4 bg-background bg-grid-pattern">
        <Skeleton className="h-[480px] w-full max-w-md rounded-3xl" />
      </main>
    );
  }

  if (!data) {
    return (
      <main className="grid min-h-screen place-items-center px-4 text-center bg-background bg-grid-pattern">
        <div className="space-y-4 glass-panel p-8 rounded-3xl border-border/80 max-w-md">
          <XCircle className="mx-auto size-12 text-destructive" />
          <h1 className="font-display text-2xl font-bold">Invoice Tidak Ditemukan</h1>
          <p className="text-sm text-muted-foreground">Periksa kembali tautan pembayaran atau hubungi merchant Anda.</p>
          <Button asChild variant="outline" className="border-border">
            <Link to="/">Ke Halaman Utama</Link>
          </Button>
        </div>
      </main>
    );
  }

  const isPaid = data.status === "PAID";
  const isPending2 = data.status === "PENDING";

  return (
    <main className="min-h-screen bg-background text-foreground px-4 py-10 relative bg-grid-pattern flex flex-col items-center justify-center">
      {/* Glow effect */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 size-[500px] rounded-full bg-emerald-500/10 blur-[140px] glow-pulse" />
      </div>

      <div className="relative z-10 w-full max-w-md space-y-5">
        <Link to="/" className="flex items-center justify-center gap-2.5 font-display text-lg font-bold">
          <span className="grid size-8 place-items-center rounded-xl brand-gradient text-emerald-950 shadow-md">
            <QrCode className="size-4 stroke-[2.5]" />
          </span>
          <span className="bg-gradient-to-r from-foreground to-muted-foreground bg-clip-text text-transparent">
            Factqris<span className="text-emerald-400 font-extrabold">Gateway</span>
          </span>
        </Link>

        <Card className={`glass-panel border-glow relative overflow-hidden transition-all ${isPaid ? "border-emerald-400/80 shadow-[0_0_50px_rgba(16,185,129,0.3)]" : ""}`}>
          <CardContent className="space-y-5 p-6 md:p-7">
            <div className="flex items-start justify-between gap-3 border-b border-border/50 pb-4">
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Merchant</p>
                <p className="font-display text-xl font-extrabold text-foreground mt-0.5">{data.storeName}</p>
                {data.description && (
                  <p className="text-xs text-muted-foreground mt-0.5">{data.description}</p>
                )}
              </div>
              <Badge
                className={
                  isPaid
                    ? "bg-emerald-500 text-emerald-950 font-bold px-3 py-1 animate-pulse"
                    : isPending2
                      ? "bg-amber-500/20 text-amber-300 border border-amber-500/40 px-3 py-1 font-semibold"
                      : "bg-destructive/20 text-destructive-foreground border border-destructive/30 px-3 py-1 font-semibold"
                }
              >
                {statusLabel(data.status)}
              </Badge>
            </div>

            {isPaid ? (
              <div className="space-y-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-6 text-center animate-fade-in">
                <div className="grid size-14 place-items-center mx-auto rounded-full bg-emerald-400 text-emerald-950 shadow-xl shadow-emerald-400/40">
                  <CheckCircle2 className="size-8 stroke-[2.5]" />
                </div>
                <p className="font-display text-2xl font-extrabold text-emerald-300">Pembayaran Lunas!</p>
                <p className="text-xs text-emerald-400/90 font-medium">
                  {formatIDR(data.amountFinal)} telah diverifikasi secara otomatis. Terima kasih!
                </p>
              </div>
            ) : isPending2 ? (
              <div className="flex flex-col items-center gap-4">
                <div className="p-3 rounded-2xl border border-emerald-500/30 bg-muted/20 shadow-inner">
                  <QrisImage payload={data.qrPayload} />
                </div>
                <div className="flex items-center gap-2 text-xs font-medium text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1.5 rounded-full">
                  <Clock className="size-3.5" /> Sisa Waktu Bayar:{" "}
                  <span className="font-mono font-bold text-emerald-300">
                    {countdown(data.expiresAt, now)}
                  </span>
                </div>
              </div>
            ) : (
              <div className="space-y-2 rounded-2xl border border-destructive/40 bg-destructive/10 p-6 text-center">
                <XCircle className="mx-auto size-10 text-destructive" />
                <p className="font-display text-lg font-bold">{statusLabel(data.status)}</p>
                <p className="text-xs text-muted-foreground">
                  Silakan minta link pembayaran baru dari merchant Anda.
                </p>
              </div>
            )}

            <Separator className="bg-border/60" />

            <div className="space-y-2.5 text-xs">
              <Row label="Nominal Dasar" value={formatIDR(data.amountBase)} />
              <Row label="Biaya Admin" value={`+ ${data.uniqueCode}`} highlight />
              <div className="flex items-center justify-between pt-2 border-t border-border/40">
                <span className="text-muted-foreground font-semibold uppercase tracking-wider">Total Harus Transfer</span>
                <span className="font-display text-2xl font-extrabold text-emerald-400">
                  {formatIDR(data.amountFinal)}
                </span>
              </div>
              <Row label="Nomor Ref Invoice" value={data.invoiceRef} mono />
            </div>

            {isPending2 && (
              <div className="space-y-3 pt-2">
                <Button
                  className="w-full brand-gradient font-bold text-emerald-950 py-5 shadow-lg shadow-emerald-500/25"
                  onClick={() => {
                    void navigator.clipboard.writeText(String(data.amountFinal));
                    toast.success("Nominal tepat disalin!", {
                      description: `Salin ${formatIDR(data.amountFinal)} ke aplikasi m-Banking/E-wallet kamu.`,
                    });
                  }}
                >
                  <Copy className="size-4 mr-2 stroke-[2.5]" /> Salin Nominal Pas ({formatIDR(data.amountFinal)})
                </Button>
                <div className="flex items-center gap-2 rounded-xl bg-card/60 p-3 border border-border/50 text-[11px] text-muted-foreground leading-snug">
                  <ShieldCheck className="size-4 shrink-0 text-emerald-400" />
                  <span>Transfer <strong>pas persis</strong> sampai digit terakhir agar verifikasi otomatis bekerja seketika.</span>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}

function Row({ label, value, mono, highlight }: { label: string; value: string; mono?: boolean; highlight?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className={`${mono ? "font-mono" : ""} ${highlight ? "text-emerald-400 font-mono font-bold" : "text-foreground font-medium"}`}>
        {value}
      </span>
    </div>
  );
}

