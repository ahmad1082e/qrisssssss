import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  ExternalLink,
  KeyRound,
  Lock,
  Play,
  Plus,
  QrCode,
  Radio,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Terminal,
  Trash2,
  Webhook,
  XCircle,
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  createApiKey,
  getWorkspace,
  listApiKeys,
  listWebhookDeliveries,
  revokeApiKey,
  saveWebhookUrl,
  testWebhook,
} from "@/lib/dashboard.functions";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard/integrations")({
  head: () => ({
    meta: [
      { title: "Developer & API — Factqris Gateway" },
      { name: "description", content: "Kelola API key, konfigurasi webhook callback, dan log pengiriman event." },
    ],
  }),
  component: DeveloperPage,
});

function DeveloperPage() {
  const queryClient = useQueryClient();
  const fetchWorkspace = useServerFn(getWorkspace);
  const fetchApiKeys = useServerFn(listApiKeys);
  const fetchDeliveries = useServerFn(listWebhookDeliveries);
  const createKeyFn = useServerFn(createApiKey);
  const revokeKeyFn = useServerFn(revokeApiKey);
  const saveWebhook = useServerFn(saveWebhookUrl);
  const pingWebhookFn = useServerFn(testWebhook);

  const [origin, setOrigin] = useState("");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [newKeyLabel, setNewKeyLabel] = useState("");
  const [isCreateKeyOpen, setIsCreateKeyOpen] = useState(false);
  const [createdSecretKey, setCreatedSecretKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [keyToRevoke, setKeyToRevoke] = useState<string | null>(null);
  const [activeCodeTab, setActiveCodeTab] = useState<"curl" | "node" | "php" | "python">("curl");
  const [pairingQrUrl, setPairingQrUrl] = useState<string | null>(null);

  const [pingResult, setPingResult] = useState<{
    ok: boolean;
    latencyMs: number;
    webhookUrl?: string;
    error?: string;
  } | null>(null);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const workspace = useQuery({
    queryKey: ["workspace"],
    queryFn: () => fetchWorkspace({}),
  });

  const apiKeys = useQuery({
    queryKey: ["api-keys"],
    queryFn: () => fetchApiKeys({}),
    refetchInterval: 8_000,
  });

  const deliveries = useQuery({
    queryKey: ["webhook-deliveries"],
    queryFn: () => fetchDeliveries({}),
    refetchInterval: 6_000,
  });

  useEffect(() => {
    if (workspace.data?.apiKey?.webhookUrl) {
      setWebhookUrl(workspace.data.apiKey.webhookUrl);
    }
  }, [workspace.data?.apiKey?.webhookUrl]);

  // Generate pairing QR code for Android forwarder
  useEffect(() => {
    if (!origin || !workspace.data?.apiKey?.prefix) return;
    const payload = JSON.stringify({
      url: origin,
      key: workspace.data.apiKey.prefix,
    });
    void (async () => {
      try {
        const QRCode = (await import("qrcode")).default;
        const dataUrl = await QRCode.toDataURL(payload, {
          width: 240,
          margin: 1,
          color: { dark: "#0f172a", light: "#ffffff" },
        });
        setPairingQrUrl(dataUrl);
      } catch {
        // ignore
      }
    })();
  }, [origin, workspace.data?.apiKey?.prefix]);

  const createKeyMutation = useMutation({
    mutationFn: (label: string) => createKeyFn({ data: { label } }),
    onSuccess: (result) => {
      setCreatedSecretKey(result.key);
      setIsCreateKeyOpen(false);
      setNewKeyLabel("");
      toast.success("API key baru berhasil dibuat");
      void queryClient.invalidateQueries({ queryKey: ["api-keys"] });
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Gagal membuat key."),
  });

  const revokeKeyMutation = useMutation({
    mutationFn: (apiKeyId: string) => revokeKeyFn({ data: { apiKeyId } }),
    onSuccess: () => {
      toast.success("API key dinonaktifkan");
      setKeyToRevoke(null);
      void queryClient.invalidateQueries({ queryKey: ["api-keys"] });
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Gagal mencabut key."),
  });

  const saveWebhookMutation = useMutation({
    mutationFn: () => saveWebhook({ data: { url: webhookUrl } }),
    onSuccess: () => {
      toast.success("URL webhook berhasil disimpan");
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "URL tidak valid."),
  });

  const pingWebhookMutation = useMutation({
    mutationFn: () => pingWebhookFn({}),
    onSuccess: (res) => {
      setPingResult(res);
      if (res.ok) {
        toast.success(`Webhook merespons OK (${res.latencyMs} ms)`);
      } else {
        toast.error(`Webhook gagal: ${res.error || "HTTP Error"}`);
      }
      void queryClient.invalidateQueries({ queryKey: ["webhook-deliveries"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Gagal ping."),
  });

  if (workspace.isPending) {
    return (
      <div className="space-y-6 max-w-5xl">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-44 w-full rounded-xl" />
        <Skeleton className="h-44 w-full rounded-xl" />
      </div>
    );
  }

  const { apiKey, webhookSecret } = workspace.data!;
  const keysList = apiKeys.data ?? [];
  const activeKeyDisplay = apiKey?.prefix ? `${apiKey.prefix}••••••••••••••••••••` : "Belum ada kunci aktif";

  // Code snippets generator
  const currentBaseUrl = origin || "https://qristest.foxcloud.my.id";
  const snippetKey = apiKey?.prefix ? `${apiKey.prefix}...` : "csk_YOUR_API_KEY";

  const codeSnippets = {
    curl: `# 1. Buat tagihan invoice QRIS
curl -X POST '${currentBaseUrl}/api/public/invoices' \\
  -H 'Content-Type: application/json' \\
  -H 'X-License-Key: ${snippetKey}' \\
  -d '{
    "amount": 50000,
    "description": "Pembayaran Order #1001",
    "customer_name": "Budi Santoso",
    "external_id": "ORDER-1001"
  }'

# 2. Cek status invoice
curl -X GET '${currentBaseUrl}/api/public/invoices?invoice_id=INV_REF' \\
  -H 'X-License-Key: ${snippetKey}'`,
    node: `// Node.js (fetch / axios)
const res = await fetch('${currentBaseUrl}/api/public/invoices', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'X-License-Key': '${snippetKey}'
  },
  body: JSON.stringify({
    amount: 50000,
    description: 'Order #1001',
    customer_name: 'Budi Santoso'
  })
});
const data = await res.json();
console.log('Invoice Ref:', data.invoice_ref);
console.log('Link Pembayaran:', data.pay_url);`,
    php: `<?php
// PHP cURL
$ch = curl_init('${currentBaseUrl}/api/public/invoices');
curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => [
        'Content-Type: application/json',
        'X-License-Key: ${snippetKey}'
    ],
    CURLOPT_POSTFIELDS => json_encode([
        'amount' => 50000,
        'description' => 'Order #1001',
        'customer_name' => 'Budi Santoso'
    ])
]);
$res = curl_exec($ch);
curl_close($ch);
$invoice = json_decode($res, true);`,
    python: `# Python (requests)
import requests

res = requests.post(
    '${currentBaseUrl}/api/public/invoices',
    headers={'X-License-Key': '${snippetKey}'},
    json={
        'amount': 50000,
        'description': 'Order #1001',
        'customer_name': 'Budi Santoso'
    }
)
data = res.json()
print("Invoice URL:", data['pay_url'])`,
  };

  return (
    <div className="space-y-8 max-w-5xl">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Developer & API
        </h1>
        <p className="mt-0.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          Kredensial API, webhook callback berkecepatan tinggi, dan log integrasi developer.
        </p>
      </div>

      {/* API Key Management Section */}
      <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800/80 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <KeyRound className="size-4.5 text-emerald-600 dark:text-emerald-400" />
              <CardTitle className="text-base font-semibold">API Keys (Kunci Rahasia)</CardTitle>
            </div>
            <CardDescription className="text-xs text-slate-500 mt-0.5">
              Kunci autentikasi server-to-server untuk membuat invoice dan memverifikasi mutasi.
            </CardDescription>
          </div>

          <Button
            size="sm"
            onClick={() => setIsCreateKeyOpen(true)}
            className="bg-slate-900 dark:bg-emerald-600 text-white hover:bg-slate-800 dark:hover:bg-emerald-700 text-xs h-8.5 gap-1.5 self-start sm:self-auto"
          >
            <Plus className="size-3.5" />
            <span>Buat API Key Baru</span>
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          {apiKeys.isPending ? (
            <div className="p-4 space-y-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : keysList.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Belum ada API key aktif. Klik tombol di atas untuk membuat.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/60">
              {keysList.map((k) => (
                <div
                  key={k.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs hover:bg-slate-50/50 dark:hover:bg-slate-800/30"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900 dark:text-white">{k.label}</span>
                      <Badge variant="outline" className="text-[10px] border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/5">
                        Aktif
                      </Badge>
                    </div>
                    <div className="flex items-center gap-2 font-mono text-slate-600 dark:text-slate-300">
                      <span>{k.prefix}••••••••••••••••••••</span>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Dibuat: {formatDateTime(k.createdAt)} · Terakhir dipakai:{" "}
                      {k.lastUsedAt ? formatDateTime(k.lastUsedAt) : "Belum pernah"}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-auto">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setKeyToRevoke(k.id)}
                      className="text-xs h-8 text-rose-600 hover:text-rose-700 border-rose-200 dark:border-rose-900/40 hover:bg-rose-50"
                    >
                      <Trash2 className="size-3.5 mr-1" />
                      <span>Cabut</span>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Webhook Configuration Section */}
      <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
        <CardHeader className="border-b border-slate-100 dark:border-slate-800/80 pb-4">
          <div className="flex items-center gap-2">
            <Webhook className="size-4.5 text-emerald-600 dark:text-emerald-400" />
            <CardTitle className="text-base font-semibold">Konfigurasi Webhook Callback</CardTitle>
          </div>
          <CardDescription className="text-xs text-slate-500">
            Setiap ada pembayaran QRIS lunas, server kami langsung mengirimkan payload HTTP POST ke URL toko Anda.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5 pt-5 text-xs">
          {/* Target URL Input */}
          <div className="space-y-1.5">
            <Label htmlFor="webhookUrl" className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Webhook Target URL (Wajib HTTPS)
            </Label>
            <div className="flex flex-col sm:flex-row gap-2 max-w-2xl">
              <Input
                id="webhookUrl"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://toko-anda.com/api/payment/factqris-webhook"
                className="text-xs font-mono h-9"
              />
              <Button
                onClick={() => saveWebhookMutation.mutate()}
                disabled={saveWebhookMutation.isPending || !webhookUrl.trim()}
                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs h-9 shrink-0"
              >
                {saveWebhookMutation.isPending ? "Menyimpan..." : "Simpan URL"}
              </Button>
              <Button
                variant="outline"
                onClick={() => pingWebhookMutation.mutate()}
                disabled={pingWebhookMutation.isPending || !webhookUrl.trim()}
                className="text-xs h-9 shrink-0 gap-1"
              >
                <Play className="size-3" />
                <span>Uji Ping</span>
              </Button>
            </div>
            <p className="text-[11px] text-slate-500">
              Server toko Anda harus merespons HTTP status 200 OK dalam 5 detik saat menerima webhook.
            </p>
          </div>

          {/* Webhook Secret Signature */}
          {webhookSecret && (
            <div className="space-y-1.5 pt-3 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between max-w-2xl">
                <Label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Webhook Signature Secret (HMAC-SHA256)
                </Label>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(webhookSecret);
                    setCopiedSecret(true);
                    toast.success("Secret signature disalin");
                    setTimeout(() => setCopiedSecret(false), 2000);
                  }}
                  className="text-[11px] text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1"
                >
                  {copiedSecret ? <Check className="size-3" /> : <Copy className="size-3" />}
                  <span>{copiedSecret ? "Tersalin" : "Salin Secret"}</span>
                </button>
              </div>
              <Input
                readOnly
                value={webhookSecret}
                className="text-xs font-mono h-9 max-w-2xl bg-slate-50 dark:bg-slate-950"
              />
              <p className="text-[11px] text-slate-500 max-w-2xl">
                Gunakan secret ini untuk memverifikasi header <code className="font-mono text-slate-700 dark:text-slate-300">X-Signature</code> pada permintaan webhook masuk guna memastikan payload asli dari Factqris.
              </p>
            </div>
          )}

          {/* Ping Result Feedback */}
          {pingResult && (
            <div
              className={cn(
                "p-3 rounded-lg border text-xs space-y-1",
                pingResult.ok
                  ? "bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300"
                  : "bg-rose-50 dark:bg-rose-950/20 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300",
              )}
            >
              <div className="flex items-center justify-between font-semibold">
                <span className="flex items-center gap-1.5">
                  {pingResult.ok ? <CheckCircle2 className="size-4 text-emerald-600" /> : <XCircle className="size-4 text-rose-600" />}
                  <span>{pingResult.ok ? "Ping Webhook Berhasil (200 OK)" : "Ping Webhook Gagal"}</span>
                </span>
                <span className="font-mono">{pingResult.latencyMs} ms</span>
              </div>
              {pingResult.error && <p className="text-[11px] font-mono break-all">{pingResult.error}</p>}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Webhook Delivery Logs Table */}
      <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
        <CardHeader className="flex flex-row items-center justify-between border-b border-slate-100 dark:border-slate-800/80 pb-4">
          <div>
            <CardTitle className="text-sm font-semibold text-slate-900 dark:text-white">
              Log Pengiriman Webhook Terakhir
            </CardTitle>
            <CardDescription className="text-xs text-slate-500">
              Riwayat HTTP callback yang ditembakkan server saat order terverifikasi lunas.
            </CardDescription>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void deliveries.refetch()}
            className="h-8 text-xs text-slate-500 hover:text-slate-900 gap-1"
          >
            <RefreshCw className="size-3" />
            <span>Segarkan</span>
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          {deliveries.isPending ? (
            <div className="p-4 space-y-2">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          ) : (deliveries.data ?? []).length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Belum ada riwayat pengiriman webhook. Lakukan transaksi lunas untuk melihat log.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-slate-50/70 dark:bg-slate-800/40">
                  <TableRow className="border-b border-slate-200/80 dark:border-slate-800">
                    <TableHead className="text-xs font-semibold">Status HTTP</TableHead>
                    <TableHead className="text-xs font-semibold">Target URL</TableHead>
                    <TableHead className="text-xs font-semibold">Percobaan</TableHead>
                    <TableHead className="text-xs font-semibold">Waktu Kirim</TableHead>
                    <TableHead className="text-xs font-semibold">Respon Server</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-xs">
                  {(deliveries.data ?? []).map((d) => (
                    <TableRow key={d.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[10px] font-mono",
                            d.succeeded
                              ? "border-emerald-500/30 text-emerald-600 bg-emerald-500/10"
                              : "border-rose-500/30 text-rose-600 bg-rose-500/10",
                          )}
                        >
                          {d.responseStatus ? `${d.responseStatus}` : d.succeeded ? "200 OK" : "FAILED"}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-slate-700 dark:text-slate-300 max-w-xs truncate">
                        {d.targetUrl}
                      </TableCell>
                      <TableCell className="text-slate-500 font-mono">Ke-{d.attempt}</TableCell>
                      <TableCell className="text-slate-500 whitespace-nowrap">
                        {formatDateTime(d.createdAt)}
                      </TableCell>
                      <TableCell className="font-mono text-slate-400 max-w-xs truncate text-[11px]">
                        {d.responseBody ? d.responseBody.slice(0, 60) : "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Code Quickstart Examples */}
      <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
        <CardHeader className="border-b border-slate-100 dark:border-slate-800/80 pb-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-sm font-semibold text-slate-900 dark:text-white">
                Contoh Integrasi API
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Panggil endpoint REST JSON untuk otomatisasi pembuatan tagihan dan cek status order.
              </CardDescription>
            </div>
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg self-start sm:self-auto">
              {(["curl", "node", "php", "python"] as const).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setActiveCodeTab(lang)}
                  className={cn(
                    "px-2.5 py-1 text-[11px] font-mono font-medium rounded-md transition-colors",
                    activeCodeTab === lang
                      ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs font-semibold"
                      : "text-slate-500 hover:text-slate-900 dark:hover:text-slate-200",
                  )}
                >
                  {lang.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(codeSnippets[activeCodeTab]);
                toast.success("Kode disalin ke clipboard!");
              }}
              className="absolute right-3 top-3 p-1.5 rounded-md bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700 text-xs flex items-center gap-1"
            >
              <Copy className="size-3.5" />
              <span>Salin</span>
            </button>
            <pre className="p-4 bg-slate-950 text-slate-200 text-xs font-mono overflow-x-auto leading-relaxed rounded-b-xl">
              {codeSnippets[activeCodeTab]}
            </pre>
          </div>
          <div className="p-3 bg-slate-50 dark:bg-slate-800/40 border-t border-slate-100 dark:border-slate-800 text-right">
            <Button asChild variant="ghost" size="sm" className="text-xs gap-1 text-slate-600 dark:text-slate-400">
              <Link to="/docs">
                <span>Buka Dokumentasi API Lengkap</span>
                <ArrowRight className="size-3" />
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Modal: Create API Key */}
      <Dialog open={isCreateKeyOpen} onOpenChange={setIsCreateKeyOpen}>
        <DialogContent className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">Buat Kunci API Baru</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Berikan label untuk membedakan penggunaan kunci (misal: Website, Bot Telegram, POS).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <div className="space-y-1.5">
              <Label htmlFor="keyLabel" className="text-xs font-medium">Label Kunci</Label>
              <Input
                id="keyLabel"
                value={newKeyLabel}
                onChange={(e) => setNewKeyLabel(e.target.value)}
                placeholder="Contoh: Website WooCommerce"
                className="h-9 text-xs"
              />
            </div>
          </div>
          <DialogFooter className="pt-2">
            <Button variant="outline" size="sm" onClick={() => setIsCreateKeyOpen(false)} className="text-xs">
              Batal
            </Button>
            <Button
              size="sm"
              onClick={() => createKeyMutation.mutate(newKeyLabel)}
              disabled={createKeyMutation.isPending}
              className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
            >
              {createKeyMutation.isPending ? "Membuat..." : "Buat Kunci"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Show Secret Key ONCE (Requirement #5) */}
      <Dialog open={Boolean(createdSecretKey)} onOpenChange={() => setCreatedSecretKey(null)}>
        {createdSecretKey && (
          <DialogContent className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sm:max-w-md">
            <DialogHeader>
              <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
                <AlertTriangle className="size-5" />
                <DialogTitle className="text-base font-semibold text-slate-900 dark:text-white">
                  Simpan Kunci Rahasia Anda
                </DialogTitle>
              </div>
              <DialogDescription className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                Kunci ini <strong className="text-rose-600 dark:text-rose-400 font-semibold">HANYA AKAN DITAMPILKAN SATU KALI INI</strong>. Simpan segera di file environment (<code className="font-mono">.env</code>) Anda secara aman.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 py-3 text-xs">
              <div className="p-3 bg-slate-950 text-emerald-400 font-mono text-xs rounded-lg break-all flex items-center justify-between gap-2 border border-slate-800">
                <span>{createdSecretKey}</span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    void navigator.clipboard.writeText(createdSecretKey);
                    setCopiedKey(true);
                    toast.success("Kunci disalin ke clipboard!");
                    setTimeout(() => setCopiedKey(false), 2000);
                  }}
                  className="text-white hover:bg-slate-800 h-7 px-2 shrink-0"
                >
                  {copiedKey ? <Check className="size-3.5 text-emerald-400" /> : <Copy className="size-3.5" />}
                </Button>
              </div>
            </div>

            <DialogFooter className="pt-2">
              <Button
                size="sm"
                onClick={() => setCreatedSecretKey(null)}
                className="w-full bg-slate-900 dark:bg-emerald-600 text-white text-xs h-9"
              >
                Saya Sudah Menyimpan Kunci Ini
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      {/* Modal: Confirm Revoke Key */}
      <Dialog open={Boolean(keyToRevoke)} onOpenChange={() => setKeyToRevoke(null)}>
        {keyToRevoke && (
          <DialogContent className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sm:max-w-sm">
            <DialogHeader>
              <DialogTitle className="text-base font-semibold text-rose-600">
                Cabut API Key?
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500 mt-1">
                Aplikasi atau bot yang menggunakan kunci ini tidak akan bisa membuat invoice atau memverifikasi transaksi lagi.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="pt-3 flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setKeyToRevoke(null)} className="text-xs">
                Batal
              </Button>
              <Button
                size="sm"
                onClick={() => revokeKeyMutation.mutate(keyToRevoke)}
                disabled={revokeKeyMutation.isPending}
                className="bg-rose-600 hover:bg-rose-700 text-white text-xs"
              >
                {revokeKeyMutation.isPending ? "Mencabut..." : "Ya, Cabut Kunci"}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
