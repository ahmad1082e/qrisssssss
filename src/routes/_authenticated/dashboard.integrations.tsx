import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, KeyRound, RefreshCw, Smartphone, Webhook } from "lucide-react";
import { toast } from "sonner";

import { APP_VERSION } from "@/lib/appVersion";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { getWorkspace, rotateLicenseKey, saveWebhookUrl } from "@/lib/dashboard.functions";

export const Route = createFileRoute("/_authenticated/dashboard/integrations")({
  component: IntegrationsPage,
});

function IntegrationsPage() {
  const queryClient = useQueryClient();
  const fetchWorkspace = useServerFn(getWorkspace);
  const rotateKey = useServerFn(rotateLicenseKey);
  const saveWebhook = useServerFn(saveWebhookUrl);

  const workspace = useQuery({ queryKey: ["workspace"], queryFn: () => fetchWorkspace({}) });
  const [freshKey, setFreshKey] = useState<string | null>(null);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [origin, setOrigin] = useState("");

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
      <div>
        <h1 className="font-display text-3xl font-black text-slate-950 dark:text-white tracking-tight">Integrasi</h1>
        <p className="text-sm font-bold text-slate-600 dark:text-slate-400">
          License key, webhook, dan penerus notifikasi dari aplikasi HP.
        </p>
      </div>

      <Card className="neo-card border-3 border-slate-950 bg-emerald-400 text-slate-950 shadow-[6px_6px_0px_0px_#000000]">
        <CardHeader className="border-b-3 border-slate-950 pb-4">
          <CardTitle className="flex items-center gap-2 font-display text-xl font-black">
            <Smartphone className="size-5 stroke-[3]" /> Cara termudah: Aplikasi Factqris Forwarder
          </CardTitle>
          <CardDescription className="font-bold text-slate-900">
            Install APK di HP yang menerima notifikasi DANA/GoPay/bank, lalu login pakai akun website ini.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 pt-5 text-sm">
          <ol className="list-decimal space-y-1.5 pl-5 font-extrabold text-slate-950">
            <li>Buka app Factqris Forwarder → pastikan <b>Server URL</b> sama dengan alamat di bawah.</li>
            <li>Isi <b>email &amp; password</b> akun website ini → tap <b>Login</b>. License key device dibuat otomatis.</li>
            <li>Tap <b>Simpan Pengaturan</b> kalau kamu mengubah daftar aplikasi yang dipantau.</li>
            <li>Aktifkan izin akses notifikasi → tap <b>Kirim Tes ke Server</b> (harus 200).</li>
          </ol>
          <div className="flex flex-wrap items-center gap-2">
            <code className="break-all rounded-xl bg-slate-950 px-3.5 py-2 font-mono text-xs font-bold text-emerald-400 border-2 border-slate-950 shadow-[2px_2px_0px_0px_#000]">{origin}</code>
            <Button size="sm" variant="outline" className="neo-btn bg-white text-slate-950" onClick={() => copy(origin, "Server URL")}>
              <Copy className="size-4 stroke-[2.5]" /> Salin
            </Button>
            <Button size="sm" variant="secondary" className="neo-btn bg-amber-300 text-slate-950 hover:bg-amber-400" asChild>
              <Link to="/android">Panduan & download APK</Link>
            </Button>
          </div>
          <p className="text-xs font-bold text-slate-950">
            Versi APK yang cocok dengan website ini: <b className="font-mono bg-slate-950 text-amber-300 px-1.5 py-0.5 rounded">v{APP_VERSION}</b>. Di app,
            baris <span className="font-mono">Versi APK</span> harus menunjukkan versi yang sama — kalau beda,
            build ulang APK dulu supaya license key kamu bekerja.
          </p>
        </CardContent>
      </Card>

      <Card className="neo-card border-3 border-slate-950 dark:border-emerald-500 shadow-[6px_6px_0px_0px_#000000] dark:shadow-[6px_6px_0px_0px_#10b981] bg-card">
        <CardHeader className="border-b-3 border-slate-950 dark:border-slate-800 pb-4">
          <CardTitle className="flex items-center gap-2 font-display text-xl font-black text-slate-950 dark:text-white">
            <KeyRound className="size-5 stroke-[2.5]" /> License key
          </CardTitle>
          <CardDescription className="font-bold text-slate-600 dark:text-slate-400">
            Dipakai sebagai <code>Authorization: Bearer &lt;key&gt;</code> saat memanggil API.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 pt-5">
          <div className="flex flex-wrap items-center gap-3">
            <code className="rounded-xl border-2 border-slate-950 dark:border-slate-700 bg-background px-4 py-2.5 font-mono text-sm font-black shadow-[3px_3px_0px_0px_#000]">
              {data.apiKey ? `${data.apiKey.prefix}••••••••` : "Belum ada key"}
            </code>
            <Button
              variant="outline"
              size="sm"
              className="neo-btn"
              onClick={() => rotateMutation.mutate()}
              disabled={rotateMutation.isPending}
            >
              <RefreshCw className="size-4 stroke-[2.5]" />
              {data.apiKey ? "Buat key baru" : "Buat key"}
            </Button>
          </div>
          {freshKey && (
            <Alert className="border-3 border-slate-950 bg-amber-300 text-slate-950 shadow-[4px_4px_0px_0px_#000]">
              <AlertTitle className="font-black uppercase">Key baru (hanya tampil sekali)</AlertTitle>
              <AlertDescription className="space-y-2 pt-1 font-bold">
                <code className="block break-all font-mono text-xs bg-slate-950 text-emerald-400 p-3 rounded-xl border-2 border-slate-950">{freshKey}</code>
                <Button size="sm" variant="outline" className="neo-btn bg-white text-slate-950" onClick={() => copy(freshKey, "License key")}>
                  <Copy className="size-4 stroke-[2.5]" /> Salin
                </Button>
              </AlertDescription>
            </Alert>
          )}
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 leading-relaxed">
            Key ini bisa kamu <b>pasang manual</b> di aplikasi Factqris Forwarder: buka app → kolom{" "}
            <b>License key</b> → tempel key → <b>Simpan License Key</b>. Kalau kamu buat key baru di
            sini, key lama otomatis mati — tempel key barunya di app (atau tap <b>Hapus License Key</b>{" "}
            dulu) supaya HP kembali aktif.
          </p>
        </CardContent>
      </Card>

      <Card className="neo-card border-3 border-slate-950 dark:border-emerald-500 shadow-[6px_6px_0px_0px_#000000] dark:shadow-[6px_6px_0px_0px_#10b981] bg-card">
        <CardHeader className="border-b-3 border-slate-950 dark:border-slate-800 pb-4">
          <CardTitle className="flex items-center gap-2 font-display text-xl font-black text-slate-950 dark:text-white">
            <Webhook className="size-5 stroke-[2.5]" /> Webhook ke website kamu
          </CardTitle>
          <CardDescription className="font-bold text-slate-600 dark:text-slate-400">
            Kami kirim POST JSON saat invoice lunas/kedaluwarsa, dengan header{" "}
            <code>X-Factqris-Signature</code> (HMAC SHA-256).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 pt-5">
          <div className="space-y-2">
            <Label htmlFor="webhook" className="font-black text-xs uppercase text-slate-950 dark:text-slate-200">URL webhook (https)</Label>
            <Input
              id="webhook"
              value={webhookUrl}
              onChange={(event) => setWebhookUrl(event.target.value)}
              placeholder="https://tokosaya.com/api/factqris-callback"
              className="neo-input font-bold"
            />
          </div>
          <Button onClick={() => webhookMutation.mutate()} disabled={webhookMutation.isPending} className="neo-btn-emerald">
            Simpan webhook
          </Button>
          {data.webhookSecret && (
            <div className="space-y-2 rounded-xl border-3 border-slate-950 dark:border-slate-800 bg-background p-4 shadow-[3px_3px_0px_0px_#000]">
              <p className="text-xs font-black uppercase text-slate-700 dark:text-slate-300">Webhook secret</p>
              <code className="block break-all font-mono text-xs font-bold text-emerald-500 dark:text-emerald-400">{data.webhookSecret}</code>
              <Button
                size="sm"
                variant="outline"
                className="neo-btn"
                onClick={() => copy(data.webhookSecret!, "Webhook secret")}
              >
                <Copy className="size-3.5 stroke-[2.5]" /> Salin
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="neo-card border-3 border-slate-950 dark:border-emerald-500 shadow-[6px_6px_0px_0px_#000000] dark:shadow-[6px_6px_0px_0px_#10b981] bg-card">
        <CardHeader className="border-b-3 border-slate-950 dark:border-slate-800 pb-4">
          <CardTitle className="font-display text-xl font-black text-slate-950 dark:text-white">Penerus notifikasi HP</CardTitle>
          <CardDescription className="font-bold text-slate-600 dark:text-slate-400">
            Pakai MacroDroid / Tasker / AutoResponder: setiap notifikasi mutasi masuk, kirim POST ke
            endpoint ini.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 pt-5">
          <div className="flex flex-wrap items-center gap-2">
            <code className="break-all rounded-xl border-2 border-slate-950 bg-background px-3.5 py-2 font-mono text-xs font-bold shadow-[2px_2px_0px_0px_#000]">
              POST {ingestUrl}
            </code>
            <Button size="sm" variant="outline" className="neo-btn" onClick={() => copy(ingestUrl, "URL ingest")}>
              <Copy className="size-4 stroke-[2.5]" /> Salin
            </Button>
          </div>
          <pre className="overflow-x-auto rounded-xl border-3 border-slate-950 bg-slate-950 p-4 font-mono text-xs font-bold leading-relaxed text-emerald-400 shadow-[4px_4px_0px_0px_#000]">
{`Headers:
  Authorization: Bearer <license key>
  Content-Type: application/json

Body:
  { "text": "{notification_text}", "source": "BCA Mobile" }`}
          </pre>
          <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
            MacroDroid gratis (aksi <b>Webhook (URL)</b>) tidak bisa kirim header/body. Pakai versi
            GET ini — tempel apa adanya, lalu ganti <code>KEY</code> dan sisipkan magic text
            <code>{" {notification_text} "}</code> lewat tombol <code>{"{ }"}</code>:
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="break-all rounded-xl border-2 border-slate-950 bg-background px-3.5 py-2 font-mono text-xs font-bold shadow-[2px_2px_0px_0px_#000]">
              {getIngestUrl}
            </code>
            <Button size="sm" variant="outline" className="neo-btn" onClick={() => copy(getIngestUrl, "URL webhook")}>
              <Copy className="size-4 stroke-[2.5]" /> Salin
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card className="neo-card border-3 border-slate-950 bg-slate-950 text-white shadow-[6px_6px_0px_0px_#10b981]">
        <CardHeader className="border-b-2 border-slate-800 pb-4">
          <CardTitle className="flex items-center gap-2 font-display text-xl font-black text-emerald-400">
            🤖 Panduan Integrasi Bot WhatsApp (Node.js / Baileys / Express)
          </CardTitle>
          <CardDescription className="font-bold text-slate-300">
            Panduan praktis menghubungkan Factqris Gateway dengan Bot WhatsApp untuk jual produk atau otomatisasi topup.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 pt-5 text-sm">
          <div className="space-y-2">
            <h3 className="font-black text-amber-300 text-base">Langkah 1: Membuat Invoice QRIS saat User order di WA</h3>
            <pre className="overflow-x-auto rounded-xl border-2 border-slate-800 bg-black p-4 font-mono text-xs font-bold leading-relaxed text-emerald-400 shadow-[3px_3px_0px_0px_#10b981]">
{`// 1. Panggil API Factqris dari kode Bot WhatsApp kamu
const response = await fetch("${origin}/api/public/invoices", {
  method: "POST",
  headers: {
    "Authorization": "Bearer QRSK-key-kamu-disini",
    "Content-Type": "application/json"
  },
  body: JSON.stringify({
    amount: 50000, // Nominal dasar
    description: "Order Topup #WA-9912",
    customerName: "Pembeli WA"
  })
});

const data = await response.json();
// Send pesan QRIS ke User WA:
// data.pay_url -> Link bayar
// data.amount_final -> Nominal pas (misal Rp 50.482)
await sock.sendMessage(userJid, {
  image: { url: \`https://api.qrserver.com/v1/create-qr-code/?data=\${encodeURIComponent(data.qr_payload)}&size=300x300\` },
  caption: \`*INVOICE PEMBAYARAN QRIS*\\n\\nSilakan bayar pas: *Rp \${data.amount_final.toLocaleString("id-ID")}*\\n\\nLink: \${data.pay_url}\\nStatus otomatis Lunas begitu bayar!\`
});`}
            </pre>
          </div>

          <div className="space-y-2">
            <h3 className="font-black text-amber-300 text-base">Langkah 2: Menerima Webhook Callback (Server WA Bot)</h3>
            <pre className="overflow-x-auto rounded-xl border-2 border-slate-800 bg-black p-4 font-mono text-xs font-bold leading-relaxed text-emerald-400 shadow-[3px_3px_0px_0px_#10b981]">
{`// 2. Buat endpoint Webhook di server Express/Bot WA kamu (misal http://domain-bot-kamu.com/webhook)
app.post("/webhook/factqris", async (req, res) => {
  const { event, invoice_ref, amount_final, status } = req.body;

  if (event === "payment.success" && status === "PAID") {
    console.log(\`Invoice \${invoice_ref} LUNAS sejumlah Rp \${amount_final}\`);

    // Kirim pesan otomatis ke WA Pembeli bahwa produk/saldo sudah dikirim:
    await sock.sendMessage(userJid, {
      text: \`✅ *PEMBAYARAN DITERIMA!*\\n\\nInvoice \${invoice_ref} sejumlah *Rp \${amount_final.toLocaleString("id-ID")}* telah LUNAS.\\nProduk Anda telah diproses!\`
    });
  }

  res.json({ status: "ok" });
});`}
            </pre>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
