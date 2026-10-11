import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Activity,
  BatteryCharging,
  CheckCircle2,
  Code2,
  Copy,
  FlaskConical,
  KeyRound,
  Play,
  QrCode,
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

  const workspace = useQuery({
    queryKey: ["workspace"],
    queryFn: () => fetchWorkspace({}),
    refetchInterval: 8_000,
  });
  const [freshKey, setFreshKey] = useState<string | null>(null);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [origin, setOrigin] = useState("");
  const [simInvoiceRef, setSimInvoiceRef] = useState("");
  const [simChannel, setSimChannel] = useState("BCA QRIS");
  const [showPairingQr, setShowPairingQr] = useState(false);
  const [pairingQrUrl, setPairingQrUrl] = useState<string | null>(null);
  const [pingResult, setPingResult] = useState<{
    ok: boolean;
    latencyMs: number;
    webhookUrl?: string;
    error?: string;
  } | null>(null);

  useEffect(() => setOrigin(window.location.origin), []);

  useEffect(() => {
    if (!origin || !workspace.data) return;
    const keyToUse = freshKey || workspace.data.apiKey?.prefix || "";
    const payload = JSON.stringify({
      url: origin,
      key: keyToUse,
    });
    void (async () => {
      try {
        const QRCode = (await import("qrcode")).default;
        const dataUrl = await QRCode.toDataURL(payload, {
          width: 280,
          margin: 1,
          color: { dark: "#090d16", light: "#ffffff" },
        });
        setPairingQrUrl(dataUrl);
      } catch {
        // ignore
      }
    })();
  }, [origin, freshKey, workspace.data]);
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
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight">
            Integrasi &amp; Developer API
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Kredensial API, aplikasi penerus notifikasi, dan simulator pengujian.
          </p>
        </div>
        <Button asChild variant="outline" className="rounded-xl border border-border text-xs font-medium shrink-0 h-9" size="sm">
          <Link to="/docs">
            <Code2 className="size-4 mr-1.5" />
            Buka Dokumentasi API
          </Link>
        </Button>
      </div>

      {/* Grid: License Key & Forwarder App */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* License Key Card */}
        <Card className="rounded-2xl border border-border bg-card shadow-xs">
          <CardHeader className="border-b border-border/60 pb-5">
            <CardTitle className="flex items-center gap-2 text-base sm:text-lg font-bold text-foreground">
              <KeyRound className="size-4.5 text-emerald-600 dark:text-emerald-400" /> License Key (API Key)
            </CardTitle>
            <CardDescription className="text-xs sm:text-sm text-muted-foreground mt-1">
              Gunakan sebagai header <code>Authorization: Bearer &lt;key&gt;</code> saat memanggil API.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 pt-5">
            <div className="flex flex-wrap items-center gap-3">
              <code className="rounded-xl border border-border bg-background px-4 py-2 font-mono text-sm font-semibold">
                {data.apiKey ? `${data.apiKey.prefix}••••••••` : "Belum ada key"}
              </code>
              <Button
                variant="outline"
                size="sm"
                className="rounded-xl text-xs font-medium h-9"
                onClick={() => rotateMutation.mutate()}
                disabled={rotateMutation.isPending}
              >
                <RefreshCw className="size-3.5 mr-1" />
                {data.apiKey ? "Buat key baru" : "Buat key"}
              </Button>
            </div>
            {freshKey && (
              <Alert className="rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200">
                <AlertTitle className="font-semibold text-xs">Simpan Key Baru Anda Sekarang</AlertTitle>
                <AlertDescription className="space-y-2 pt-1">
                  <code className="block break-all font-mono text-xs bg-background/80 text-foreground p-2.5 rounded-xl border border-border">
                    {freshKey}
                  </code>
                  <Button size="sm" variant="outline" className="rounded-lg text-xs font-medium h-8 bg-background" onClick={() => copy(freshKey, "License key")}>
                    <Copy className="size-3.5 mr-1" /> Salin Key
                  </Button>
                </AlertDescription>
              </Alert>
            )}
            <p className="text-xs text-muted-foreground leading-relaxed">
              Kunci ini mengautentikasi seluruh request API gateway Anda. Jaga kerahasiaan key ini.
            </p>
          </CardContent>
        </Card>

        {/* Factqris Forwarder Android Card */}
        <Card className="rounded-2xl border border-border bg-card shadow-xs">
          <CardHeader className="border-b border-border/60 pb-5">
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-base sm:text-lg font-bold text-foreground">
                <Smartphone className="size-4.5 text-emerald-600 dark:text-emerald-400" /> Factqris Forwarder APK
              </CardTitle>
              <Badge variant="outline" className="text-xs font-mono rounded-full border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                v{APP_VERSION}
              </Badge>
            </div>
            <CardDescription className="text-xs sm:text-sm text-muted-foreground mt-1">
              Aplikasi Android lokal 24/7 siaga untuk mendeteksi notifikasi mutasi QRIS tanpa delay.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 pt-5">
            {/* Device Live Status Pill */}
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border border-border bg-background/50">
              <div className="flex items-center gap-2">
                <span className="relative flex h-2.5 w-2.5">
                  {data.apiKey?.lastUsedAt && Date.now() - new Date(data.apiKey.lastUsedAt).getTime() < 10 * 60 * 1000 ? (
                    <>
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                      <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
                    </>
                  ) : (
                    <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-muted-foreground/40" />
                  )}
                </span>
                <span className="text-xs font-medium text-foreground">
                  {data.apiKey?.lastUsedAt && Date.now() - new Date(data.apiKey.lastUsedAt).getTime() < 10 * 60 * 1000
                    ? "Perangkat Terhubung & Siaga Online"
                    : "Perangkat Standby / Menunggu Ping"}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono text-muted-foreground">
                  {data.apiKey?.lastUsedAt
                    ? `Aktif ${Math.max(1, Math.round((Date.now() - new Date(data.apiKey.lastUsedAt).getTime()) / 60000))} mnt lalu`
                    : "Belum ada koneksi"}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-6 px-2 text-[10px] text-muted-foreground hover:text-foreground"
                  onClick={() => void workspace.refetch()}
                  disabled={workspace.isFetching}
                >
                  <RefreshCw className={`size-3 mr-1 ${workspace.isFetching ? "animate-spin" : ""}`} />
                  Segarkan
                </Button>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground">URL Server Gateway</Label>
              <div className="flex flex-wrap items-center gap-2">
                <code className="break-all rounded-xl bg-muted/60 px-3.5 py-2 font-mono text-xs text-foreground border border-border flex-1">
                  {origin}
                </code>
                <Button size="sm" variant="outline" className="rounded-xl text-xs font-medium h-9" onClick={() => copy(origin, "Server URL")}>
                  <Copy className="size-3.5 mr-1" /> Salin URL
                </Button>
                <Button size="sm" className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs h-9 transition-colors shadow-xs" asChild>
                  <Link to="/android">Panduan &amp; Unduh APK</Link>
                </Button>
              </div>
            </div>

            {/* Quick Pairing Section */}
            <div className="space-y-2 pt-1 border-t border-border/50">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-foreground flex items-center gap-1.5">
                  <QrCode className="size-3.5 text-emerald-500" /> Pairing Cepat ke APK
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-xs h-7 text-emerald-600 dark:text-emerald-400 hover:text-emerald-500 hover:bg-emerald-500/10"
                  onClick={() => setShowPairingQr(!showPairingQr)}
                >
                  {showPairingQr ? "Sembunyikan QR" : "Tampilkan QR Pairing"}
                </Button>
              </div>

              {showPairingQr && pairingQrUrl && (
                <div className="p-4 rounded-xl border border-emerald-500/20 bg-emerald-500/5 flex flex-col sm:flex-row items-center gap-4 animate-in fade-in duration-200">
                  <img
                    src={pairingQrUrl}
                    alt="QR Pairing Factqris APK"
                    className="size-32 rounded-lg bg-white p-2 shadow-xs shrink-0"
                  />
                  <div className="space-y-1.5 text-center sm:text-left">
                    <p className="text-xs font-semibold text-foreground">Pindai dari Factqris Forwarder</p>
                    <p className="text-[11px] text-muted-foreground leading-relaxed">
                      Buka aplikasi di ponsel, arahkan kamera ke QR ini atau salin Kunci Gateway Anda di atas untuk login instan tanpa mengetik email/password.
                    </p>
                  </div>
                </div>
              )}
            </div>

            <p className="text-xs text-muted-foreground leading-relaxed">
              Login otomatis menggunakan Kunci Gateway atau Email. Pastikan mode baterai diatur ke <b>Tidak Dibatasi (Unrestricted)</b> di HP agar pembayaran terdeteksi instan meski layar mati.
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Simulator Sandbox */}
      <Card className="rounded-2xl border border-border bg-card shadow-xs">
        <CardHeader className="border-b border-border/60 pb-5">
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-2 text-base sm:text-lg font-bold text-foreground">
              <FlaskConical className="size-4.5 text-amber-500" /> Simulator Sandbox Pengujian
            </CardTitle>
            <Badge variant="secondary" className="text-xs rounded-full">
              Developer Sandbox
            </Badge>
          </div>
          <CardDescription className="text-xs sm:text-sm text-muted-foreground mt-1">
            Uji coba alur pelunasan invoice dan simulasi callback webhook tanpa transfer dana sungguhan.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 pt-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1.5">
              <Label htmlFor="sim-ref" className="text-xs font-medium text-foreground">
                Nomor Referensi Invoice (Pending)
              </Label>
              <Input
                id="sim-ref"
                placeholder="Contoh: INVMD7X3... atau INV..."
                value={simInvoiceRef}
                onChange={(e) => setSimInvoiceRef(e.target.value)}
                className="h-10 rounded-xl font-mono text-xs uppercase"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sim-chan" className="text-xs font-medium text-foreground">
                Kanal Notifikasi
              </Label>
              <select
                id="sim-chan"
                value={simChannel}
                onChange={(e) => setSimChannel(e.target.value)}
                className="w-full text-xs bg-background h-10 px-3 rounded-xl border border-input focus:ring-2 focus:ring-emerald-500 focus:outline-none"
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

          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <Button
              onClick={() => simMutation.mutate()}
              disabled={simMutation.isPending || !simInvoiceRef.trim()}
              className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs h-10 transition-colors shadow-xs"
            >
              <Play className="size-3.5 mr-1.5 fill-current" />
              {simMutation.isPending ? "Memproses..." : "Simulasikan Pembayaran Berhasil"}
            </Button>
            <p className="text-xs text-muted-foreground">
              Status invoice akan diperbarui menjadi <b>PAID</b> dan webhook terkirim otomatis.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Webhook Configuration & Tester */}
      <Card className="rounded-2xl border border-border bg-card shadow-xs">
        <CardHeader className="border-b border-border/60 pb-5">
          <CardTitle className="flex items-center gap-2 text-base sm:text-lg font-bold text-foreground">
            <Webhook className="size-4.5 text-emerald-600 dark:text-emerald-400" /> Webhook Callback &amp; Signature
          </CardTitle>
          <CardDescription className="text-xs sm:text-sm text-muted-foreground mt-1">
            Kirimkan notifikasi HTTP POST otomatis ke URL backend toko Anda ketika pembayaran terverifikasi.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 pt-5">
          <div className="space-y-1.5">
            <Label htmlFor="webhook" className="text-xs font-medium text-foreground">
              URL Endpoint Webhook Anda (HTTPS)
            </Label>
            <div className="flex gap-2">
              <Input
                id="webhook"
                value={webhookUrl}
                onChange={(event) => setWebhookUrl(event.target.value)}
                placeholder="https://tokoanda.com/api/payment-callback"
                className="h-10 rounded-xl text-xs font-mono"
              />
              <Button
                onClick={() => webhookMutation.mutate()}
                disabled={webhookMutation.isPending}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs h-10 shrink-0 transition-colors shadow-xs"
              >
                Simpan
              </Button>
            </div>
          </div>

          {data.webhookSecret && (
            <div className="space-y-2.5 rounded-xl border border-border bg-background/50 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">
                  Webhook Secret (Validasi Signature HMAC-SHA256)
                </span>
                <Badge variant="outline" className="text-[11px] font-mono rounded-full border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                  X-Factqris-Signature
                </Badge>
              </div>
              <code className="block break-all font-mono text-xs font-medium text-foreground bg-muted/60 p-2.5 rounded-lg border border-border">
                {data.webhookSecret}
              </code>
              <div className="flex items-center gap-2 pt-1">
                <Button
                  size="sm"
                  variant="outline"
                  className="rounded-lg text-xs font-medium h-8"
                  onClick={() => copy(data.webhookSecret!, "Webhook secret")}
                >
                  <Copy className="size-3.5 mr-1" /> Salin Secret
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="rounded-lg text-xs font-medium h-8"
                  onClick={() => pingMutation.mutate()}
                  disabled={pingMutation.isPending || !data.apiKey?.webhookUrl}
                >
                  <Send className="size-3.5 mr-1" />
                  {pingMutation.isPending ? "Menguji..." : "Kirim Tes Ping Webhook"}
                </Button>
              </div>
            </div>
          )}

          {pingResult && (
            <Alert className={pingResult.ok ? "rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200" : "rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-rose-200"}>
              <AlertTitle className="font-semibold text-xs flex items-center gap-1.5">
                {pingResult.ok ? <CheckCircle2 className="size-4" /> : <Activity className="size-4" />}
                {pingResult.ok ? `Webhook Sukses Diterima (${pingResult.latencyMs}ms)` : "Webhook Gagal Merespon"}
              </AlertTitle>
              <AlertDescription className="text-xs font-normal mt-1">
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
