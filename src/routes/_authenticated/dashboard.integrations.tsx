import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Activity,
  CheckCircle2,
  Code2,
  Copy,
  FlaskConical,
  KeyRound,
  Play,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  Terminal,
  Webhook,
  Zap,
} from "lucide-react";
import { toast } from "sonner";

import { APP_VERSION } from "@/lib/appVersion";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  getWorkspace,
  rotateLicenseKey,
  saveWebhookUrl,
  simulatePayment,
  testWebhook,
} from "@/lib/dashboard.functions";

export const Route = createFileRoute("/_authenticated/dashboard/integrations")({
  component: IntegrationsPage,
});

function IntegrationsPage() {
  const queryClient = useQueryClient();
  const fetchWorkspace = useServerFn(getWorkspace);
  const rotateKey = useServerFn(rotateLicenseKey);
  const saveWebhook = useServerFn(saveWebhookUrl);
  const triggerSimulation = useServerFn(simulatePayment);
  const pingWebhookFn = useServerFn(testWebhook);

  const workspace = useQuery({ queryKey: ["workspace"], queryFn: () => fetchWorkspace({}) });
  const [freshKey, setFreshKey] = useState<string | null>(null);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [origin, setOrigin] = useState("");
  const [simInvoiceRef, setSimInvoiceRef] = useState("");
  const [simChannel, setSimChannel] = useState("BCA QRIS");
  const [pingResult, setPingResult] = useState<{
    ok: boolean;
    latencyMs: number;
    webhookUrl?: string;
    error?: string;
  } | null>(null);

  useEffect(() => setOrigin(window.location.origin), []);
  useEffect(() => {
    if (workspace.data?.apiKey?.webhookUrl) setWebhookUrl(workspace.data.apiKey.webhookUrl);
  }, [workspace.data?.apiKey?.webhookUrl]);

  const rotateMutation = useMutation({
    mutationFn: () => rotateKey({}),
    onSuccess: (result) => {
      setFreshKey(result?.key ?? null);
      toast.success("License key baru dibuat. Simpan sekarang!");
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Gagal."),
  });

  const webhookMutation = useMutation({
    mutationFn: () => saveWebhook({ data: { url: webhookUrl } }),
    onSuccess: () => {
      toast.success("URL webhook disimpan");
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "URL webhook tidak valid."),
  });

  const pingMutation = useMutation({
    mutationFn: () => pingWebhookFn({}),
    onSuccess: (res) => {
      setPingResult(res);
      if (res.ok) {
        toast.success(`Webhook merespon dalam ${res.latencyMs}ms!`);
      } else {
        toast.error(`Webhook gagal: ${res.error || "Server tidak merespon 2xx"}`);
      }
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Gagal mengirim webhook tes.");
    },
  });

  const simMutation = useMutation({
    mutationFn: () =>
      triggerSimulation({
        data: {
          invoiceRef: simInvoiceRef.trim().toUpperCase(),
          channel: simChannel,
        },
      }),
    onSuccess: (res) => {
      toast.success(`Invoice ${res.invoiceRef} berhasil disimulasikan LUNAS!`, {
        description: "Status diperbarui dan webhook callback telah dikirim.",
      });
      setSimInvoiceRef("");
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["notification-events"] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Simulasi gagal.");
    },
  });

  if (workspace.isPending) return <Skeleton className="h-72 w-full rounded-2xl" />;

  if (workspace.isError || !workspace.data) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Gagal memuat data integrasi</AlertTitle>
        <AlertDescription className="space-y-3">
          <p>{workspace.error instanceof Error ? workspace.error.message : "Terjadi kesalahan saat memuat data dari server."}</p>
          <Button size="sm" variant="outline" onClick={() => void workspace.refetch()}>
            Coba lagi
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  const data = workspace.data;
  const ingestUrl = `${origin}/api/public/ingest/notification`;
  const getIngestUrl = `${ingestUrl}?key=KEY&source=DANA&text={notification_text}`;

  function copy(value: string, label: string) {
    void navigator.clipboard.writeText(value);
    toast.success(`${label} disalin`);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-black text-slate-950 dark:text-white tracking-tight">
            Integrasi &amp; Developer API
          </h1>
          <p className="text-sm font-bold text-slate-600 dark:text-slate-400">
            Standar Gateway Indonesia — License key, Webhook Callback, dan Sandbox Simulator.
          </p>
        </div>
        <Button asChild variant="outline" className="neo-btn shrink-0" size="sm">
          <Link to="/docs">
            <Code2 className="size-4 stroke-[2.5]" />
            Buka Dokumentasi API
          </Link>
        </Button>
      </div>

      {/* Grid: License Key & Forwarder App */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* License Key Card */}
        <Card className="neo-card border-3 border-slate-950 dark:border-emerald-500 shadow-[6px_6px_0px_0px_#000000] dark:shadow-[6px_6px_0px_0px_#10b981] bg-card">
          <CardHeader className="border-b-3 border-slate-950 dark:border-slate-800 pb-4">
            <CardTitle className="flex items-center gap-2 font-display text-lg font-black text-slate-950 dark:text-white">
              <KeyRound className="size-5 stroke-[2.5]" /> License Key (API Key)
            </CardTitle>
            <CardDescription className="font-bold text-slate-600 dark:text-slate-400">
              Gunakan sebagai header <code>Authorization: Bearer &lt;key&gt;</code> saat memanggil API.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 pt-5">
            <div className="flex flex-wrap items-center gap-3">
              <code className="rounded-xl border-2 border-slate-950 dark:border-slate-700 bg-background px-4 py-2 font-mono text-sm font-black shadow-[3px_3px_0px_0px_#000]">
                {data.apiKey ? `${data.apiKey.prefix}••••••••` : "Belum ada key"}
              </code>
              <Button
                variant="outline"
                size="sm"
                className="neo-btn"
                onClick={() => rotateMutation.mutate()}
                disabled={rotateMutation.isPending}
              >
                <RefreshCw className="size-3.5 stroke-[2.5]" />
                {data.apiKey ? "Buat key baru" : "Buat key"}
              </Button>
            </div>
            {freshKey && (
              <Alert className="border-3 border-slate-950 bg-amber-300 text-slate-950 shadow-[4px_4px_0px_0px_#000]">
                <AlertTitle className="font-black uppercase text-xs">Simpan Key Kamu Sekarang!</AlertTitle>
                <AlertDescription className="space-y-2 pt-1 font-bold">
                  <code className="block break-all font-mono text-xs bg-slate-950 text-emerald-400 p-2.5 rounded-xl border-2 border-slate-950">
                    {freshKey}
                  </code>
                  <Button size="sm" variant="outline" className="neo-btn bg-white text-slate-950" onClick={() => copy(freshKey, "License key")}>
                    <Copy className="size-3.5 stroke-[2.5]" /> Salin Key
                  </Button>
                </AlertDescription>
              </Alert>
            )}
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 leading-relaxed">
              Key ini mengautentikasi seluruh request pembuatan invoice maupun ingest notifikasi. Jaga kerahasiaan key ini dari publik.
            </p>
          </CardContent>
        </Card>

        {/* Factqris Forwarder Android Card */}
        <Card className="neo-card border-3 border-slate-950 bg-emerald-400 text-slate-950 shadow-[6px_6px_0px_0px_#000000]">
          <CardHeader className="border-b-3 border-slate-950 pb-4">
            <CardTitle className="flex items-center gap-2 font-display text-lg font-black">
              <Smartphone className="size-5 stroke-[3]" /> Aplikasi HP Forwarder
            </CardTitle>
            <CardDescription className="font-bold text-slate-900">
              Penerus notifikasi mutasi otomatis dari HP Android kamu ke gateway server.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 pt-5 text-xs font-extrabold text-slate-950">
            <div className="flex flex-wrap items-center gap-2">
              <code className="break-all rounded-xl bg-slate-950 px-3 py-1.5 font-mono text-[11px] font-bold text-emerald-400 border-2 border-slate-950 shadow-[2px_2px_0px_0px_#000]">
                {origin}
              </code>
              <Button size="sm" variant="outline" className="neo-btn bg-white text-slate-950 h-8" onClick={() => copy(origin, "Server URL")}>
                <Copy className="size-3.5 stroke-[2.5]" /> Salin URL
              </Button>
              <Button size="sm" variant="secondary" className="neo-btn bg-amber-300 text-slate-950 hover:bg-amber-400 h-8" asChild>
                <Link to="/android">Unduh APK</Link>
              </Button>
            </div>
            <p className="text-slate-900 leading-relaxed font-bold">
              Versi sistem: <b className="font-mono bg-slate-950 text-amber-300 px-1 py-0.5 rounded">v{APP_VERSION}</b>. Login di aplikasi menggunakan email &amp; password yang sama dengan akun ini untuk sinkronisasi otomatis.
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Simulator Sandbox ala Midtrans / Tripay */}
      <Card className="neo-card border-3 border-slate-950 dark:border-amber-400 shadow-[6px_6px_0px_0px_#000000] dark:shadow-[6px_6px_0px_0px_#f59e0b] bg-card">
        <CardHeader className="border-b-3 border-slate-950 dark:border-slate-800 bg-amber-300 dark:bg-amber-400 text-slate-950 pb-4">
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-2 font-display text-lg font-black">
              <FlaskConical className="size-5 stroke-[2.5]" /> Simulator Pembayaran Sandbox (Midtrans/Tripay Style)
            </CardTitle>
            <Badge className="bg-slate-950 text-amber-300 font-black text-[10px] uppercase">
              Developer Sandbox
            </Badge>
          </div>
          <CardDescription className="font-bold text-slate-900">
            Uji coba proses pelunasan invoice dan pengiriman callback webhook tanpa perlu melakukan transfer uang sungguhan.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 pt-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1.5">
              <Label htmlFor="sim-ref" className="font-black text-xs uppercase text-slate-950 dark:text-slate-200">
                Nomor Referensi Invoice (Pending)
              </Label>
              <Input
                id="sim-ref"
                placeholder="Contoh: INVMD7X3... atau INV..."
                value={simInvoiceRef}
                onChange={(e) => setSimInvoiceRef(e.target.value)}
                className="neo-input font-mono font-bold uppercase text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sim-chan" className="font-black text-xs uppercase text-slate-950 dark:text-slate-200">
                Metode Pembayaran
              </Label>
              <select
                id="sim-chan"
                value={simChannel}
                onChange={(e) => setSimChannel(e.target.value)}
                className="w-full neo-input font-bold text-xs bg-background h-10 px-3 rounded-lg border-2 border-slate-950 dark:border-slate-800 shadow-[2px_2px_0px_0px_#000]"
              >
                <option value="BCA QRIS">BCA (QRIS)</option>
                <option value="Mandiri Livin QRIS">Mandiri Livin' (QRIS)</option>
                <option value="BRImo QRIS">BRImo (QRIS)</option>
                <option value="DANA">DANA E-Wallet</option>
                <option value="GoPay">GoPay</option>
                <option value="ShopeePay">ShopeePay</option>
              </select>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Button
              onClick={() => simMutation.mutate()}
              disabled={simMutation.isPending || !simInvoiceRef.trim()}
              className="neo-btn-emerald font-black text-xs"
            >
              <Play className="size-3.5 mr-1.5 fill-current" />
              {simMutation.isPending ? "Memproses..." : "Simulasikan Pembayaran Berhasil"}
            </Button>
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              *Invoice akan otomatis berubah status jadi <b>PAID</b> &amp; webhook dikirim ke sistem kamu.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Webhook Configuration & Tester */}
      <Card className="neo-card border-3 border-slate-950 dark:border-emerald-500 shadow-[6px_6px_0px_0px_#000000] dark:shadow-[6px_6px_0px_0px_#10b981] bg-card">
        <CardHeader className="border-b-3 border-slate-950 dark:border-slate-800 pb-4">
          <CardTitle className="flex items-center gap-2 font-display text-xl font-black text-slate-950 dark:text-white">
            <Webhook className="size-5 stroke-[2.5]" /> Webhook Callback &amp; Verification
          </CardTitle>
          <CardDescription className="font-bold text-slate-600 dark:text-slate-400">
            Kirimkan notifikasi HTTP POST otomatis ke URL sistem / website toko kamu begitu pembayaran terkonfirmasi.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 pt-5">
          <div className="space-y-2">
            <Label htmlFor="webhook" className="font-black text-xs uppercase text-slate-950 dark:text-slate-200">
              URL Endpoint Webhook Kamu (HTTPS)
            </Label>
            <div className="flex gap-2">
              <Input
                id="webhook"
                value={webhookUrl}
                onChange={(event) => setWebhookUrl(event.target.value)}
                placeholder="https://tokoanda.com/api/payment-callback"
                className="neo-input font-bold text-xs"
              />
              <Button
                onClick={() => webhookMutation.mutate()}
                disabled={webhookMutation.isPending}
                className="neo-btn-emerald shrink-0"
              >
                Simpan
              </Button>
            </div>
          </div>

          {data.webhookSecret && (
            <div className="space-y-2 rounded-xl border-3 border-slate-950 dark:border-slate-800 bg-background p-4 shadow-[3px_3px_0px_0px_#000]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black uppercase text-slate-700 dark:text-slate-300">
                  Webhook Secret (Kunci Validasi Signature HMAC SHA-256)
                </span>
                <Badge className="bg-emerald-400 text-slate-950 font-black text-[10px]">
                  X-Factqris-Signature
                </Badge>
              </div>
              <code className="block break-all font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400">
                {data.webhookSecret}
              </code>
              <div className="flex items-center gap-2 pt-1">
                <Button
                  size="sm"
                  variant="outline"
                  className="neo-btn h-8"
                  onClick={() => copy(data.webhookSecret!, "Webhook secret")}
                >
                  <Copy className="size-3.5 stroke-[2.5]" /> Salin Secret
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  className="neo-btn bg-amber-300 text-slate-950 hover:bg-amber-400 h-8"
                  onClick={() => pingMutation.mutate()}
                  disabled={pingMutation.isPending || !data.apiKey?.webhookUrl}
                >
                  <Send className="size-3.5 stroke-[2.5] mr-1" />
                  {pingMutation.isPending ? "Menguji..." : "Kirim Tes Ping Webhook"}
                </Button>
              </div>
            </div>
          )}

          {pingResult && (
            <Alert className={pingResult.ok ? "border-3 border-slate-950 bg-emerald-400 text-slate-950 shadow-[3px_3px_0px_0px_#000]" : "border-3 border-slate-950 bg-rose-400 text-slate-950 shadow-[3px_3px_0px_0px_#000]"}>
              <AlertTitle className="font-black uppercase text-xs flex items-center gap-1.5">
                {pingResult.ok ? <CheckCircle2 className="size-4" /> : <Activity className="size-4" />}
                {pingResult.ok ? `Webhook Sukses Diterima (${pingResult.latencyMs}ms)` : "Webhook Gagal Merespon"}
              </AlertTitle>
              <AlertDescription className="text-xs font-bold mt-1">
                {pingResult.ok
                  ? `Server Anda di ${pingResult.webhookUrl} merespon callback dengan status 200 OK.`
                  : `Error: ${pingResult.error || "Pastikan URL aktif dan menerima request POST JSON."}`}
              </AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>


    </div>
  );
}
