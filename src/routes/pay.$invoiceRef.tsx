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

        <Card className="neo-card border-4 border-slate-950 dark:border-emerald-400 shadow-[8px_8px_0px_0px_#000000] dark:shadow-[8px_8px_0px_0px_#10b981] relative overflow-hidden bg-card">
          <CardContent className="space-y-5 p-6 md:p-7">
            <div className="flex items-start justify-between gap-3 border-b-3 border-slate-950 dark:border-slate-800 pb-4">
              <div>
                <span className="text-[10px] font-black uppercase text-slate-500 tracking-wider">Merchant Verified</span>
                <p className="font-display text-2xl font-black text-slate-950 dark:text-white mt-0.5">{data.storeName}</p>
                {data.description && (
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 mt-0.5">{data.description}</p>
                )}
              </div>
              <span
                className={
                  isPaid
                    ? "neo-badge bg-emerald-400 text-slate-950 animate-bounce"
                    : isPending2
                      ? "neo-badge bg-amber-300 text-slate-950"
                      : "neo-badge bg-rose-400 text-slate-950"
                }
              >
                {statusLabel(data.status)}
              </span>
            </div>

            {isPaid ? (
              <div className="space-y-3 rounded-2xl border-3 border-slate-950 bg-emerald-400 p-6 text-center text-slate-950 shadow-[4px_4px_0px_0px_#000]">
                <div className="grid size-14 place-items-center mx-auto rounded-full bg-slate-950 text-emerald-400 border-2 border-slate-950 shadow-[3px_3px_0px_0px_#000]">
                  <CheckCircle2 className="size-8 stroke-[3]" />
                </div>
                <p className="font-display text-2xl font-black uppercase">Pembayaran Lunas!</p>
                <p className="text-xs font-extrabold">
                  {formatIDR(data.amountFinal)} telah diverifikasi secara otomatis. Terima kasih!
                </p>
              </div>
            ) : isPending2 ? (
              <div className="flex flex-col items-center gap-4">
                <div className="p-4 rounded-2xl border-4 border-slate-950 dark:border-emerald-400 bg-white shadow-[6px_6px_0px_0px_#000] dark:shadow-[6px_6px_0px_0px_#10b981]">
                  <QrisImage payload={data.qrPayload} />
                </div>
                <div className="flex items-center gap-2 text-xs font-black text-slate-950 bg-amber-300 border-2 border-slate-950 px-4 py-1.5 rounded-full shadow-[2px_2px_0px_0px_#000]">
                  <Clock className="size-4 stroke-[3]" /> Sisa Waktu Bayar:{" "}
                  <span className="font-mono font-black">
                    {countdown(data.expiresAt, now)}
                  </span>
                </div>
              </div>
            ) : (
              <div className="space-y-2 rounded-2xl border-3 border-slate-950 bg-rose-400 p-6 text-center text-slate-950 shadow-[4px_4px_0px_0px_#000]">
                <XCircle className="mx-auto size-10 stroke-[3]" />
                <p className="font-display text-xl font-black uppercase">{statusLabel(data.status)}</p>
                <p className="text-xs font-bold">
                  Silakan minta link pembayaran baru dari merchant Anda.
                </p>
              </div>
            )}

            <Separator className="bg-slate-950 dark:bg-slate-800" />

            <div className="space-y-2.5 text-xs font-extrabold">
              <Row label="Nominal Dasar" value={formatIDR(data.amountBase)} />
              <Row label="Biaya Admin" value={`+ ${data.uniqueCode}`} highlight />
              <div className="flex items-center justify-between pt-3 border-t-3 border-slate-950 dark:border-slate-800">
                <span className="text-slate-950 dark:text-white font-black uppercase tracking-wider">Total Harus Transfer</span>
                <span className="font-display text-2xl font-black text-emerald-500 dark:text-emerald-400">
                  {formatIDR(data.amountFinal)}
                </span>
              </div>
              <Row label="Nomor Ref Invoice" value={data.invoiceRef} mono />
            </div>

            {isPending2 && (
              <div className="space-y-3 pt-2">
                <Button
                  className="w-full neo-btn-emerald py-6 text-sm"
                  onClick={() => {
                    void navigator.clipboard.writeText(String(data.amountFinal));
                    toast.success("Nominal tepat disalin!", {
                      description: `Salin ${formatIDR(data.amountFinal)} ke aplikasi m-Banking/E-wallet kamu.`,
                    });
                  }}
                >
                  <Copy className="size-4 mr-2 stroke-[3]" /> Salin Nominal Pas ({formatIDR(data.amountFinal)})
                </Button>
                <div className="flex items-center gap-2.5 rounded-xl bg-amber-300 text-slate-950 p-3.5 border-2 border-slate-950 shadow-[3px_3px_0px_0px_#000] text-xs font-bold leading-snug">
                  <ShieldCheck className="size-5 shrink-0 stroke-[3]" />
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
      <span className="text-slate-700 dark:text-slate-300 font-bold">{label}</span>
      <span className={`${mono ? "font-mono" : ""} ${highlight ? "text-emerald-600 dark:text-emerald-400 font-mono font-black" : "text-slate-950 dark:text-white font-black"}`}>
        {value}
      </span>
    </div>
  );
}

