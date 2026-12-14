import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  ExternalLink,
  FileCode2,
  History,
  KeyRound,
  Lock,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Server,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trash2,
  Webhook,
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  createApiKey,
  executePlaygroundRequest,
  getApiUsageStats,
  getWorkspace,
  listApiKeys,
  listAuditLogs,
  listWebhookDeliveries,
  resendWebhookDelivery,
  revokeApiKey,
  rotateWebhookSecret,
  saveWebhookUrl,
  testWebhook,
  type ApiKeyItem,
  type PlaygroundResponseOutput,
} from "@/lib/dashboard.functions";
import { auditActionLabel, stripSecretsFromBodyText } from "@/lib/developer-shared";
import { getPlaygroundHistory } from "@/lib/ops.functions";
import { formatDateTime } from "@/lib/format";
import { guidedError } from "@/lib/user-error";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard/integrations")({
  head: () => ({
    meta: [
      { title: "Developer & API — FALYZX GATEWAY" },
      {
        name: "description",
        content:
          "Portal developer profesional FALYZX GATEWAY: kelola API key, API Playground interaktif, webhook callback, dan statistik rate limit.",
      },
    ],
  }),
  component: DeveloperPortalPage,
});

type PortalTab = "keys" | "playground" | "webhooks" | "stats" | "docs";

type PlaygroundHistoryItem = {
  id: string;
  timestamp: string;
  method: "GET" | "POST";
  endpoint: string;
  environment: "live" | "test";
  status: number;
  latencyMs: number;
  bodyText?: string | undefined;
  responsePreview: any;
};

const PRESET_TEMPLATES = [
  {
    name: "Tagihan Normal Rp 50.000",
    endpoint: "/api/public/invoices",
    method: "POST" as const,
    environment: "test" as const,
    body: JSON.stringify(
      {
        amount: 50000,
        description: "Pembayaran Order #1001",
        customer_name: "Budi Santoso",
        external_id: "ORDER-1001",
      },
      null,
      2,
    ),
  },
  {
    name: "Tagihan Deposit Rp 100.000",
    endpoint: "/api/public/invoices",
    method: "POST" as const,
    environment: "test" as const,
    body: JSON.stringify(
      {
        amount: 100000,
        description: "Deposit Saldo Akun Member",
        customer_name: "Ahmad Developer",
        external_id: "DEP-9921",
      },
      null,
      2,
    ),
  },
  {
    name: "Simulasi Bayar Lunas Sandbox",
    endpoint: "/api/sandbox/simulate",
    method: "POST" as const,
    environment: "test" as const,
    body: JSON.stringify(
      {
        invoice_ref: "INV...",
        channel: "QRIS BCA Sandbox",
      },
      null,
      2,
    ),
  },
];

function DeveloperPortalPage() {
  const queryClient = useQueryClient();
  const fetchWorkspace = useServerFn(getWorkspace);
  const fetchApiKeys = useServerFn(listApiKeys);
  const fetchDeliveries = useServerFn(listWebhookDeliveries);
  const fetchUsageStats = useServerFn(getApiUsageStats);
  const createKeyFn = useServerFn(createApiKey);
  const revokeKeyFn = useServerFn(revokeApiKey);
  const saveWebhook = useServerFn(saveWebhookUrl);
  const resendDeliveryFn = useServerFn(resendWebhookDelivery);
  const fetchAuditLogs = useServerFn(listAuditLogs);
  const rotateWhSecretFn = useServerFn(rotateWebhookSecret);
  const pingWebhookFn = useServerFn(testWebhook);
  const runPlayground = useServerFn(executePlaygroundRequest);
  const fetchPlaygroundHistory = useServerFn(getPlaygroundHistory);

  const [activeTab, setActiveTab] = useState<PortalTab>("keys");
  const [origin, setOrigin] = useState("");

  // API Key States
  const [keyFilter, setKeyFilter] = useState<"ALL" | "live" | "test">("ALL");
  const [isCreateKeyOpen, setIsCreateKeyOpen] = useState(false);
  const [newKeyLabel, setNewKeyLabel] = useState("");
  const [newKeyEnv, setNewKeyEnv] = useState<"live" | "test">("live");
  const [createdSecretKey, setCreatedSecretKey] = useState<string | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [keyToRevoke, setKeyToRevoke] = useState<string | null>(null);

  // Webhook States
  const [webhookUrl, setWebhookUrl] = useState("");
  const [revealedWebhookSecret, setRevealedWebhookSecret] = useState<string | null>(null);
  const [copiedSignatureSecret, setCopiedSignatureSecret] = useState(false);
  const [webhookTestEvent, setWebhookTestEvent] = useState<
    "invoice.paid" | "invoice.pending" | "invoice.expired"
  >("invoice.paid");
  const [pingResult, setPingResult] = useState<{
    ok: boolean;
    latencyMs: number;
    webhookUrl?: string;
    eventType?: string;
    error?: string;
  } | null>(null);

  // Playground States
  const playgroundEnv = "test" as const;
  const [deliveryPage, setDeliveryPage] = useState(1);
  const [deliveryStatus, setDeliveryStatus] = useState<"ALL" | "SUCCEEDED" | "FAILED">("ALL");
  const [playgroundEndpoint, setPlaygroundEndpoint] = useState("/api/public/invoices");
  const [playgroundMethod, setPlaygroundMethod] = useState<"GET" | "POST">("POST");
  const [playgroundRefInput, setPlaygroundRefInput] = useState("");
  const [playgroundBodyText, setPlaygroundBodyText] = useState(
    JSON.stringify(
      {
        amount: 50000,
        description: "Uji Coba API Playground",
        customer_name: "Tester Sandbox",
        external_id: "TEST-001",
      },
      null,
      2,
    ),
  );
  const [playgroundResponse, setPlaygroundResponse] =
    useState<PlaygroundResponseOutput | null>(null);
  const [playgroundActiveSubTab, setPlaygroundActiveSubTab] = useState<"body" | "headers">("body");
  const [playgroundHistory, setPlaygroundHistory] = useState<PlaygroundHistoryItem[]>(() => {
    if (typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem("falyzx_playground_history") || localStorage.getItem("factqris_playground_history");
        if (stored) return JSON.parse(stored) as PlaygroundHistoryItem[];
      } catch {}
    }
    return [];
  });

  // Docs Quickstart state
  const [activeCodeSnippet, setActiveCodeSnippet] = useState<
    "curl" | "node" | "python" | "php" | "go"
  >("curl");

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
    refetchInterval: 30_000,
  });

  const deliveries = useQuery({
    queryKey: ["webhook-deliveries", deliveryPage, deliveryStatus],
    queryFn: () =>
      fetchDeliveries({ data: { page: deliveryPage, pageSize: 15, status: deliveryStatus } }),
    refetchInterval: 30_000,
  });

  const auditLogs = useQuery({
    queryKey: ["audit-logs"],
    queryFn: () => fetchAuditLogs({}),
    enabled: activeTab === "stats",
  });

  const usageStats = useQuery({
    queryKey: ["api-usage-stats"],
    queryFn: () => fetchUsageStats({}),
    refetchInterval: 30_000,
  });

  useEffect(() => {
    if (workspace.data?.apiKey?.webhookUrl) {
      setWebhookUrl(workspace.data.apiKey.webhookUrl);
    }
  }, [workspace.data?.apiKey?.webhookUrl]);

  // Save history to localStorage
  const serverHistory = useQuery({
    queryKey: ["playground-history"],
    queryFn: () => fetchPlaygroundHistory({}),
    enabled: activeTab === "playground",
  });

  function saveToHistory(item: PlaygroundHistoryItem) {
    const safeItem = { ...item, bodyText: stripSecretsFromBodyText(item.bodyText) };
    const updated = [safeItem, ...playgroundHistory.slice(0, 14)];
    setPlaygroundHistory(updated);
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("falyzx_playground_history", JSON.stringify(updated));
      } catch {}
    }
  }

  // API Key Mutations
  const createKeyMutation = useMutation({
    mutationFn: (input: { label: string; environment: "live" | "test" }) =>
      createKeyFn({ data: input }),
    onSuccess: (result) => {
      setCreatedSecretKey(result.key);
      setIsCreateKeyOpen(false);
      setNewKeyLabel("");
      toast.success(
        `Kunci API ${result.environment === "test" ? "Sandbox" : "Live"} berhasil dibuat.`,
      );
      void queryClient.invalidateQueries({ queryKey: ["api-keys"] });
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
      void queryClient.invalidateQueries({ queryKey: ["api-usage-stats"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Gagal membuat key."),
  });

  const revokeKeyMutation = useMutation({
    mutationFn: (apiKeyId: string) => revokeKeyFn({ data: { apiKeyId } }),
    onSuccess: () => {
      toast.success("API key dinonaktifkan.");
      setKeyToRevoke(null);
      void queryClient.invalidateQueries({ queryKey: ["api-keys"] });
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
      void queryClient.invalidateQueries({ queryKey: ["api-usage-stats"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Gagal mencabut key."),
  });

  // Webhook Mutations
  const saveWebhookMutation = useMutation({
    mutationFn: () => saveWebhook({ data: { url: webhookUrl } }),
    onSuccess: () => {
      toast.success("URL webhook berhasil disimpan.");
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "URL tidak valid."),
  });

  const pingWebhookMutation = useMutation({
    mutationFn: () => pingWebhookFn({ data: { eventType: webhookTestEvent } }),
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

  const resendMutation = useMutation({
    mutationFn: (deliveryId: string) => resendDeliveryFn({ data: { deliveryId } }),
    onSuccess: (res) => {
      if (res.ok) toast.success("Webhook berhasil terkirim ulang.");
      else toast.error("Webhook masih gagal terkirim. Cek log pengiriman.");
      void queryClient.invalidateQueries({ queryKey: ["webhook-deliveries"] });
    },
    onError: (err) =>
      toast.error(err instanceof Error ? err.message : "Gagal mengirim ulang webhook."),
  });

  // Playground Mutation
  const playgroundMutation = useMutation({
    mutationFn: async () => {
      let parsedBody: Record<string, any> | undefined;
      if (playgroundMethod === "POST") {
        try {
          parsedBody = JSON.parse(playgroundBodyText);
        } catch {
          throw new Error("Format JSON request body tidak valid.");
        }
      }

      const queryParams: Record<string, string> = {};
      if (playgroundMethod === "GET" && playgroundRefInput.trim()) {
        queryParams["invoice_ref"] = playgroundRefInput.trim();
      }

      return runPlayground({
        data: {
          endpoint: playgroundEndpoint,
          method: playgroundMethod,
          environment: playgroundEnv,
          ...(Object.keys(queryParams).length > 0 ? { queryParams } : {}),
          ...(parsedBody ? { body: parsedBody } : {}),
        },
      });
    },
    onSuccess: (result) => {
      setPlaygroundResponse(result);
      saveToHistory({
        id: `req_${Date.now()}`,
        timestamp: new Date().toISOString(),
        method: playgroundMethod,
        endpoint: playgroundEndpoint,
        environment: playgroundEnv,
        status: result.status,
        latencyMs: result.latencyMs,
        ...(playgroundMethod === "POST" ? { bodyText: playgroundBodyText } : {}),
        responsePreview: result.data,
      });
      toast.success(`Request selesai: HTTP ${result.status} (${result.latencyMs} ms)`);
      void queryClient.invalidateQueries({ queryKey: ["api-usage-stats"] });
      void queryClient.invalidateQueries({ queryKey: ["playground-history"] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Gagal mengeksekusi request playground.");
    },
  });

  if (workspace.isPending) {
    return (
      <div className="space-y-6 max-w-6xl" role="status" aria-label="Memuat integrasi">
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-44 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  if (workspace.isError || !workspace.data) {
    return (
      <div className="max-w-6xl rounded-lg border border-destructive/30 bg-destructive/10 p-6 text-center" role="alert">
        <p className="text-sm font-semibold">Integrasi gagal dimuat</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {guidedError(workspace.error, "Integrasi gagal dimuat").detail} API key dan webhook
          kamu tidak berubah.
        </p>
        <Button size="sm" variant="outline" className="mt-3" onClick={() => void workspace.refetch()}>
          Coba lagi
        </Button>
      </div>
    );
  }

  const { apiKey, webhookSecretMasked, hasWebhookSecret } = workspace.data;
  const allKeys = apiKeys.data ?? [];
  const filteredKeys = allKeys.filter((k) => {
    if (keyFilter === "ALL") return true;
    return k.environment === keyFilter;
  });

  const currentBaseUrl = origin || "https://qristest.foxcloud.my.id";
  const snippetKey = apiKey?.prefix ? `${apiKey.prefix}...` : "csk_YOUR_API_KEY";

  // Code snippets generator
  const codeSnippets = {
    curl: `# 1. Buat tagihan invoice QRIS dinamis (POST)
curl -X POST '${currentBaseUrl}/api/public/invoices' \\
  -H 'Content-Type: application/json' \\
  -H 'X-License-Key: ${snippetKey}' \\
  -d '{
    "amount": 50000,
    "description": "Pembayaran Order #1001",
    "customer_name": "Budi Santoso",
    "external_id": "ORDER-1001"
  }'

# 2. Cek status invoice real-time (GET)
curl -X GET '${currentBaseUrl}/api/public/invoices?invoice_ref=INV_REF' \\
  -H 'X-License-Key: ${snippetKey}'`,

    node: `// Node.js (Fetch API / Axios)
const response = await fetch('${currentBaseUrl}/api/public/invoices', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'X-License-Key': '${snippetKey}'
  },
  body: JSON.stringify({
    amount: 50000,
    description: 'Order #1001',
    customer_name: 'Budi Santoso',
    external_id: 'ORDER-1001'
  })
});

const invoice = await response.json();
console.log('Status HTTP:', response.status);
console.log('Link Pembayaran:', invoice.pay_url);
console.log('Batas Bayar:', invoice.expires_at);`,

    python: `# Python (requests)
import requests

url = "${currentBaseUrl}/api/public/invoices"
headers = {
    "Content-Type": "application/json",
    "X-License-Key": "${snippetKey}"
}
payload = {
    "amount": 50000,
    "description": "Order #1001",
    "customer_name": "Budi Santoso",
    "external_id": "ORDER-1001"
}

response = requests.post(url, json=payload, headers=headers)
invoice = response.json()
print("Invoice Ref:", invoice.get("invoice_ref"))
print("Pay URL:", invoice.get("pay_url"))`,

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
        'customer_name' => 'Budi Santoso',
        'external_id' => 'ORDER-1001'
    ])
]);

$result = curl_exec($ch);
$httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);

$invoice = json_decode($result, true);
echo "Status: " . $invoice['status'] . "\\n";
echo "Pay URL: " . $invoice['pay_url'] . "\\n";`,

    go: `package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
)

func main() {
	url := "${currentBaseUrl}/api/public/invoices"
	payload := map[string]interface{}{
		"amount": 50000,
		"description": "Order #1001",
		"customer_name": "Budi Santoso",
	}
	body, _ := json.Marshal(payload)

	req, _ := http.NewRequest("POST", url, bytes.NewBuffer(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-License-Key", "${snippetKey}")

	client := &http.Client{}
	resp, err := client.Do(req)
	if err != nil {
		panic(err)
	}
	defer resp.Body.Close()
	fmt.Println("Status:", resp.Status)
}`,
  };

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Developer Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border  pb-5">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground ">
              Integrasi API
            </h1>
            <Badge
              variant="outline"
              className="text-[10px] font-semibold border-success/30 text-success  bg-success/5"
            >
              API v2.1
            </Badge>
          </div>
          <p className="mt-0.5 text-xs sm:text-sm text-muted-foreground ">
            Pusat developer toko kamu: API key, webhook, playground sandbox, log, dan dokumentasi. Buka satu bagian di bawah.
            Bot Telegram ada di{" "}
            <Link to="/dashboard/telegram" className="font-semibold text-primary-strong underline">
              menu Bot Telegram
            </Link>
            .
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <Badge
            variant="outline"
            className="px-2.5 py-1 text-xs border-border  bg-muted "
          >
            <Server className="size-3 text-success mr-1.5" />
            <span className="font-mono text-foreground ">
              {apiKey?.prefix ? `${apiKey.prefix}••••` : "Belum ada kunci"}
            </span>
          </Badge>
          <Button
            size="sm"
            onClick={() => setIsCreateKeyOpen(true)}
            className="bg-primary hover:bg-primary/90 text-primary-foreground font-medium text-xs h-8.5 gap-1.5 shadow-xs"
          >
            <Plus className="size-3.5" />
            <span>Buat API Key</span>
          </Button>
        </div>
      </div>

      {/* Stripe-Grade Navigation Tabs */}
      <div className="border-b border-border ">
        <nav aria-label="Bagian integrasi API" className="flex gap-2 sm:gap-4 overflow-x-auto pb-px scrollbar-none">
          {(
            [
              { key: "keys", label: "API Key", icon: KeyRound },
              { key: "webhooks", label: "Webhook", icon: Webhook },
              { key: "playground", label: "Playground & Sandbox", icon: Terminal },
              { key: "stats", label: "Log & Statistik", icon: Activity },
              { key: "docs", label: "Dokumentasi API", icon: FileCode2 },
            ] as const
          ).map((t) => {
            const active = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                aria-pressed={active}
                onClick={() => setActiveTab(t.key)}
                className={cn(
                  "flex items-center gap-2 py-3 px-1 text-xs font-medium whitespace-nowrap transition-colors border-b-2 -mb-px",
                  active
                    ? "text-primary-strong border-primary font-semibold"
                    : "border-transparent text-muted-foreground  hover:text-foreground ",
                )}
              >
                <t.icon className="size-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* TAB 1: API KEYS MANAGEMENT */}
      {activeTab === "keys" && (
        <div className="space-y-6">
          <Card className="border-border  bg-card  shadow-xs">
            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border  pb-4">
              <div>
                <CardTitle className="text-sm font-semibold text-foreground  flex items-center gap-2">
                  <KeyRound className="size-4 text-success " />
                  <span>Kunci API (API Keys)</span>
                </CardTitle>
                <CardDescription className="text-xs text-muted-foreground mt-0.5">
                  Kredensial server-to-server untuk pembuatan tagihan QRIS dan rekonsiliasi otomatis.
                </CardDescription>
              </div>

              {/* Environment Filter Pills */}
              <div className="flex items-center gap-1 bg-muted  p-0.5 rounded-lg text-xs self-start sm:self-auto">
                {(
                  [
                    { key: "ALL", label: "Semua Kunci" },
                    { key: "live", label: "Production" },
                    { key: "test", label: "Sandbox" },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setKeyFilter(f.key)}
                    className={cn(
                      "px-2.5 py-1 rounded-md transition-colors text-[11px] font-medium",
                      keyFilter === f.key
                        ? "bg-card  text-foreground  shadow-xs font-semibold"
                        : "text-muted-foreground  hover:text-foreground",
                    )}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </CardHeader>

            <CardContent className="p-0">
              {filteredKeys.length === 0 ? (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  Belum ada kunci API pada filter ini. Klik &quot;Buat API Key&quot; di atas untuk
                  membuat.
                </div>
              ) : (
                <div className="divide-y divide-border ">
                  {filteredKeys.map((k) => (
                    <div
                      key={k.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-muted/50  transition-colors text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-foreground ">
                            {k.label}
                          </span>
                          <Badge
                            variant="outline"
                            className={cn(
                              "text-[10px] font-medium",
                              k.environment === "test"
                                ? "border-warning/30 text-warning  bg-warning/5"
                                : "border-success/30 text-success  bg-success/5",
                            )}
                          >
                            {k.environment === "test" ? "Sandbox Testnet" : "Production Live"}
                          </Badge>
                          <Badge
                            variant="outline"
                            className="text-[10px] border-border  text-muted-foreground"
                          >
                            Aktif
                          </Badge>
                        </div>
                        <div className="flex items-center gap-2 font-mono text-muted-foreground ">
                          <span>{k.prefix}••••••••••••••••••••</span>
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          Dibuat: {formatDateTime(k.createdAt)} · Terakhir dipakai:{" "}
                          {k.lastUsedAt ? formatDateTime(k.lastUsedAt) : "Belum pernah"}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 self-end sm:self-auto">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setKeyToRevoke(k.id)}
                          className="text-xs h-8 text-destructive hover:text-destructive border-destructive/30  hover:bg-destructive/10 "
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

          {/* Security Best Practices Card */}
          <div className="grid gap-4 md:grid-cols-2 text-xs">
            <Card className="border-border  bg-card  p-4 space-y-2 shadow-xs">
              <div className="flex items-center gap-2 font-semibold text-foreground ">
                <ShieldCheck className="size-4 text-success " />
                <span>Penyimpanan Hash SHA-256</span>
              </div>
              <p className="text-muted-foreground  leading-relaxed text-[11px]">
                Server FALYZX Gateway hanya menyimpan nilai hash satu arah (SHA-256) dari kunci API kamu.
                Kunci rahasia plaintext tidak pernah disimpan di database production, sehingga aman
                dari kebocoran kredensial.
              </p>
            </Card>

            <Card className="border-border  bg-card  p-4 space-y-2 shadow-xs">
              <div className="flex items-center gap-2 font-semibold text-foreground ">
                <Lock className="size-4 text-warning " />
                <span>Isolasi Penuh Sandbox vs Live</span>
              </div>
              <p className="text-muted-foreground  leading-relaxed text-[11px]">
                Kunci berawalan <code className="font-mono text-foreground">csk_test_</code> berjalan
                di lingkungan Sandbox terisolasi. Mutasi uang riil bank tidak akan pernah mencocokkan
                invoice sandbox guna mencegah kerugian finansial saat pengembangan.
              </p>
            </Card>
          </div>
        </div>
      )}

      {/* TAB 2: API PLAYGROUND & REQUEST BUILDER */}
      {activeTab === "playground" && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Left: Request Builder */}
            <Card className="border-border  bg-card  shadow-xs flex flex-col justify-between">
              <CardHeader className="border-b border-border  pb-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Terminal className="size-4 text-success " />
                    <CardTitle className="text-sm font-semibold">Request Builder</CardTitle>
                  </div>

                  <Badge variant="outline" className="text-[11px] border-warning/30 text-warning">
                    Sandbox saja
                  </Badge>
                </div>
              </CardHeader>

              <CardContent className="pt-4 space-y-4 text-xs">
                {/* Preset Templates */}
                <div className="space-y-1.5">
                  <Label className="text-[11px] text-muted-foreground">Pilih Template Cepat:</Label>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {PRESET_TEMPLATES.map((tmpl) => (
                      <button
                        key={tmpl.name}
                        type="button"
                        onClick={() => {
                          setPlaygroundEndpoint(tmpl.endpoint);
                          setPlaygroundMethod(tmpl.method);
                          setPlaygroundBodyText(tmpl.body);
                        }}
                        className="px-2 py-1 rounded bg-muted  hover:bg-muted  text-[10px] text-foreground  font-medium transition-colors"
                      >
                        {tmpl.name}
                      </button>
                    ))}
                  </div>
                </div>

                {/* HTTP Method & Endpoint Selector */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-foreground ">
                    Endpoint API
                  </Label>
                  <div className="flex items-center gap-2">
                    <select
                      value={playgroundMethod}
                      onChange={(e) => setPlaygroundMethod(e.target.value as "GET" | "POST")}
                      className="h-9 px-2.5 rounded-lg border border-border  bg-card  font-mono text-xs font-bold text-foreground "
                    >
                      <option value="POST">POST</option>
                      <option value="GET">GET</option>
                    </select>

                    <select
                      value={playgroundEndpoint}
                      onChange={(e) => {
                        const ep = e.target.value;
                        setPlaygroundEndpoint(ep);
                        if (ep === "/api/public/invoices" && playgroundMethod === "GET") {
                          setPlaygroundRefInput("INV...");
                        }
                      }}
                      className="h-9 flex-1 px-3 rounded-lg border border-border  bg-card  font-mono text-xs text-foreground "
                    >
                      <option value="/api/public/invoices">
                        /api/public/invoices (Buat / Cek Invoice)
                      </option>
                      <option value="/api/public/invoices?action=balance">
                        /api/public/invoices?action=balance (Cek Saldo)
                      </option>
                      <option value="/api/sandbox/simulate">
                        /api/sandbox/simulate (Simulasi Lunas Sandbox)
                      </option>
                    </select>
                  </div>
                </div>

                {/* Conditional Parameter for GET */}
                {playgroundMethod === "GET" &&
                  playgroundEndpoint === "/api/public/invoices" && (
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium">Query Parameter: invoice_ref</Label>
                      <Input
                        value={playgroundRefInput}
                        onChange={(e) => setPlaygroundRefInput(e.target.value)}
                        placeholder="Contoh: INV9ABC123"
                        className="h-8 font-mono text-xs"
                      />
                    </div>
                  )}

                {/* Request Headers Preview */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>Headers Terkirim Otomatis:</span>
                    <span className="font-mono text-success ">
                      Auth Server-side
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-muted  font-mono text-[11px] text-muted-foreground  border border-border  space-y-0.5">
                    <p>
                      Content-Type:{" "}
                      <span className="text-foreground ">application/json</span>
                    </p>
                    <p>
                      X-License-Key:{" "}
                      <span className="text-foreground ">
                        {apiKey?.prefix || "csk_test"}••••••••••••••••••••
                      </span>
                    </p>
                    <p>
                      X-Environment:{" "}
                      <span className="text-foreground ">{playgroundEnv}</span>
                    </p>
                  </div>
                </div>

                {/* JSON Body Editor (for POST) */}
                {playgroundMethod === "POST" && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-medium">Request Body (JSON)</Label>
                      <button
                        type="button"
                        onClick={() => {
                          try {
                            const formatted = JSON.stringify(JSON.parse(playgroundBodyText), null, 2);
                            setPlaygroundBodyText(formatted);
                            toast.success("JSON diformat rapi.");
                          } catch {
                            toast.error("Format JSON tidak valid.");
                          }
                        }}
                        className="text-[10px] text-success hover:underline"
                      >
                        Format JSON
                      </button>
                    </div>
                    <textarea
                      rows={7}
                      value={playgroundBodyText}
                      onChange={(e) => setPlaygroundBodyText(e.target.value)}
                      aria-label="Request body JSON"
                      className="w-full rounded-lg border border-border  bg-muted p-3 font-mono text-xs text-foreground focus:outline-hidden focus:ring-1 focus:ring-success/30"
                    />
                    {(() => {
                      try {
                        JSON.parse(playgroundBodyText);
                        return <p className="text-[11px] text-success">JSON valid.</p>;
                      } catch {
                        return (
                          <p className="text-[11px] text-destructive" role="alert">
                            JSON belum valid. Perbaiki dulu sebelum mengirim.
                          </p>
                        );
                      }
                    })()}
                  </div>
                )}
              </CardContent>

              <div className="p-4 pt-0">
                <Button
                  onClick={() => playgroundMutation.mutate()}
                  disabled={playgroundMutation.isPending}
                  className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-medium text-xs h-9 gap-1.5"
                >
                  {playgroundMutation.isPending ? (
                    <RefreshCw className="size-3.5 animate-spin" />
                  ) : (
                    <Send className="size-3.5" />
                  )}
                  <span>
                    {playgroundMutation.isPending ? "Mengirim Request..." : "Kirim Request (Execute)"}
                  </span>
                </Button>
              </div>
            </Card>

            {/* Right: JSON Response Viewer */}
            <Card className="border-border  bg-card  shadow-xs flex flex-col justify-between">
              <CardHeader className="border-b border-border  pb-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CardTitle className="text-sm font-semibold">Response Viewer</CardTitle>
                    {playgroundResponse && (
                      <Badge
                        variant="outline"
                        className={cn(
                          "font-mono text-[10px] font-bold",
                          playgroundResponse.status >= 200 && playgroundResponse.status < 300
                            ? "border-success/30 text-success bg-success/10"
                            : "border-destructive/30 text-destructive bg-destructive/10",
                        )}
                      >
                        {playgroundResponse.status} {playgroundResponse.statusText}
                      </Badge>
                    )}
                  </div>

                  {playgroundResponse && (
                    <div className="flex items-center gap-2 text-xs">
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] text-muted-foreground">
                        <Zap className="size-3 text-warning" />
                        <span>{playgroundResponse.latencyMs} ms</span>
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          void navigator.clipboard.writeText(
                            JSON.stringify(playgroundResponse.data, null, 2),
                          );
                          toast.success("Response JSON disalin ke clipboard!");
                        }}
                        className="h-7 px-2 text-[11px] gap-1"
                      >
                        <Copy className="size-3" />
                        <span>Salin</span>
                      </Button>
                    </div>
                  )}
                </div>
              </CardHeader>

              <CardContent className="pt-4 flex-1 flex flex-col">
                {!playgroundResponse ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-muted-foreground">
                    <Terminal className="size-10 stroke-[1.5] mb-2 text-muted-foreground " />
                    <p className="text-xs font-medium text-muted-foreground ">
                      Belum ada permintaan dikirimkan
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5 max-w-xs">
                      Pilih endpoint dan klik &quot;Kirim Request&quot; untuk memeriksa status HTTP,
                      latensi, dan payload response.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3 flex-1 flex flex-col">
                    <div className="flex items-center gap-2 border-b border-border  pb-2">
                      <button
                        type="button"
                        onClick={() => setPlaygroundActiveSubTab("body")}
                        className={cn(
                          "text-xs font-medium px-2 py-1 rounded transition-colors",
                          playgroundActiveSubTab === "body"
                            ? "bg-muted  text-foreground  font-semibold"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        Response Body
                      </button>
                      <button
                        type="button"
                        onClick={() => setPlaygroundActiveSubTab("headers")}
                        className={cn(
                          "text-xs font-medium px-2 py-1 rounded transition-colors",
                          playgroundActiveSubTab === "headers"
                            ? "bg-muted  text-foreground  font-semibold"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        Headers ({Object.keys(playgroundResponse.headers).length})
                      </button>
                    </div>

                    {playgroundActiveSubTab === "body" ? (
                      <pre className="flex-1 p-3.5 rounded-lg bg-muted text-foreground font-mono text-xs overflow-auto max-h-80 leading-relaxed border border-border">
                        {JSON.stringify(playgroundResponse.data, null, 2)}
                      </pre>
                    ) : (
                      <div className="flex-1 p-3 rounded-lg bg-muted  font-mono text-[11px] text-muted-foreground  border border-border  space-y-1 overflow-auto max-h-80">
                        {Object.entries(playgroundResponse.headers).map(([k, v]) => (
                          <div key={k} className="flex gap-2">
                            <span className="text-muted-foreground font-semibold">{k}:</span>
                            <span className="text-foreground ">{v}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Riwayat persisten server (sandbox) */}
          <Card className="border-border  bg-card  shadow-xs">
            <CardHeader className="border-b border-border  pb-3">
              <CardTitle className="text-sm font-semibold">
                Riwayat tersimpan di server
              </CardTitle>
              <p className="text-[11px] text-muted-foreground">
                Request sandbox toko kamu, dengan status HTTP dan latensi terukur. Field yang
                tampak seperti secret tidak disimpan.
              </p>
            </CardHeader>
            <CardContent className="p-0">
              {serverHistory.isPending ? (
                <div className="space-y-2 p-4" role="status" aria-label="Memuat riwayat server">
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                </div>
              ) : serverHistory.isError ? (
                <div className="p-4 text-xs text-muted-foreground" role="alert">
                  Riwayat server gagal dimuat.{" "}
                  <button
                    type="button"
                    className="font-medium text-primary-strong underline"
                    onClick={() => void serverHistory.refetch()}
                  >
                    Coba lagi
                  </button>
                </div>
              ) : !serverHistory.data?.available ? (
                <p className="p-4 text-xs text-muted-foreground">
                  Riwayat persisten belum aktif: migration 20261213090000_ops_batch_c.sql belum
                  dijalankan di Supabase. Sementara ini riwayat sesi di browser di bawah yang
                  tampil; request sandbox tetap jalan.
                </p>
              ) : serverHistory.data.items.length === 0 ? (
                <p className="p-4 text-xs text-muted-foreground">
                  Belum ada request sandbox tercatat di server untuk toko kamu.
                </p>
              ) : (
                <div className="divide-y divide-border">
                  {serverHistory.data.items.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 px-4 py-3 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2.5 font-mono">
                        <Badge variant="outline" className="text-[10px] font-bold">
                          {item.method}
                        </Badge>
                        <span className="truncate font-semibold">{item.endpoint}</span>
                        <span className="hidden text-[11px] text-muted-foreground sm:inline">
                          {formatDateTime(item.createdAt)}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        <Badge
                          variant="outline"
                          className={cn(
                            "font-mono text-[10px]",
                            item.status >= 200 && item.status < 300
                              ? "text-success border-success/30"
                              : "text-destructive border-destructive/30",
                          )}
                        >
                          {item.status}
                        </Badge>
                        <span className="hidden font-mono text-[11px] text-muted-foreground sm:inline">
                          {item.latencyMs === null ? "Belum diukur" : `${item.latencyMs} ms`}
                        </span>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-[10px] gap-1"
                          onClick={() => {
                            setPlaygroundEndpoint(item.endpoint);
                            setPlaygroundMethod(item.method === "GET" ? "GET" : "POST");
                            if (item.body) {
                              setPlaygroundBodyText(JSON.stringify(item.body, null, 2));
                            }
                            toast.success("Request dimuat ke Request Builder.");
                          }}
                        >
                          <RotateCcw className="size-3" />
                          <span>Muat</span>
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Playground Request History */}
          <Card className="border-border  bg-card  shadow-xs">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border  pb-3">
              <div className="flex items-center gap-2">
                <History className="size-4 text-success " />
                <CardTitle className="text-sm font-semibold">Riwayat sesi di browser ini</CardTitle>
              </div>
              {playgroundHistory.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setPlaygroundHistory([]);
                    try {
                      localStorage.removeItem("falyzx_playground_history");
                      localStorage.removeItem("factqris_playground_history");
                    } catch {}
                    toast.success("Riwayat playground dibersihkan.");
                  }}
                  className="h-7 text-[11px] text-muted-foreground hover:text-destructive"
                >
                  Bersihkan Riwayat
                </Button>
              )}
            </CardHeader>

            <CardContent className="p-0">
              {playgroundHistory.length === 0 ? (
                <div className="p-6 text-center text-xs text-muted-foreground">
                  Belum ada riwayat eksekusi pada sesi ini.
                </div>
              ) : (
                <div className="divide-y divide-border ">
                  {playgroundHistory.map((item) => (
                    <div
                      key={item.id}
                      className="p-3 px-4 flex items-center justify-between gap-4 hover:bg-muted/60  text-xs transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 font-mono">
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[10px] font-bold px-1.5",
                            item.method === "POST"
                              ? "text-primary-strong border-primary/30 bg-primary/5"
                              : "text-success border-success/30 bg-success/5",
                          )}
                        >
                          {item.method}
                        </Badge>
                        <span className="font-semibold text-foreground  truncate">
                          {item.endpoint}
                        </span>
                        <Badge
                          variant="outline"
                          className="text-[9px] text-muted-foreground hidden sm:inline"
                        >
                          {item.environment}
                        </Badge>
                      </div>

                      <div className="flex items-center gap-3 shrink-0 text-xs">
                        <Badge
                          variant="outline"
                          className={cn(
                            "font-mono text-[10px]",
                            item.status >= 200 && item.status < 300
                              ? "text-success border-success/30"
                              : "text-destructive border-destructive/30",
                          )}
                        >
                          {item.status}
                        </Badge>
                        <span className="font-mono text-muted-foreground text-[11px] hidden sm:inline">
                          {item.latencyMs} ms
                        </span>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setPlaygroundEndpoint(item.endpoint);
                            setPlaygroundMethod(item.method);
                            if (item.bodyText) setPlaygroundBodyText(item.bodyText);
                            toast.success("Request dimuat ke Request Builder.");
                          }}
                          className="h-7 px-2 text-[10px] gap-1"
                        >
                          <RotateCcw className="size-3" />
                          <span>Muat</span>
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 3: WEBHOOK MANAGEMENT & TESTING */}
      {activeTab === "webhooks" && (
        <div className="space-y-6">
          <Card className="border-border  bg-card  shadow-xs">
            <CardHeader className="border-b border-border  pb-4">
              <div className="flex items-center gap-2">
                <Webhook className="size-4.5 text-success " />
                <CardTitle className="text-base font-semibold">
                  Konfigurasi Webhook Callback
                </CardTitle>
              </div>
              <CardDescription className="text-xs text-muted-foreground">
                Server FALYZX Gateway akan memicu HTTP POST ke endpoint toko kamu begitu pembayaran lunas
                terverifikasi.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-5 pt-5 text-xs">
              <div className="space-y-1.5">
                <Label
                  htmlFor="webhookUrl"
                  className="text-xs font-medium text-foreground "
                >
                  Webhook Target URL (Wajib HTTPS)
                </Label>
                <div className="flex flex-col sm:flex-row gap-2 max-w-2xl">
                  <Input
                    id="webhookUrl"
                    value={webhookUrl}
                    onChange={(e) => setWebhookUrl(e.target.value)}
                    placeholder="https://toko-anda.com/api/payment/falyzx-webhook"
                    className="text-xs font-mono h-9"
                  />
                  <Button
                    onClick={() => saveWebhookMutation.mutate()}
                    disabled={saveWebhookMutation.isPending || !webhookUrl.trim()}
                    className="bg-primary hover:bg-primary/90 text-primary-foreground text-xs h-9 shrink-0"
                  >
                    {saveWebhookMutation.isPending ? "Menyimpan..." : "Simpan URL"}
                  </Button>
                </div>
              </div>

              {/* Webhook Signature Secret (Dimuat secara eksplisit, tidak diekspos pada polling latar belakang) */}
              {hasWebhookSecret && (
                <div className="space-y-2 pt-3 border-t border-border ">
                  <div className="flex flex-wrap items-center justify-between gap-2 max-w-2xl">
                    <Label className="text-xs font-medium text-foreground ">
                      Webhook Signature Secret (HMAC-SHA256)
                    </Label>
                    <div className="flex items-center gap-3">
                      {revealedWebhookSecret && (
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard.writeText(revealedWebhookSecret);
                            setCopiedSignatureSecret(true);
                            toast.success("Secret signature disalin!");
                            setTimeout(() => setCopiedSignatureSecret(false), 2000);
                          }}
                          className="text-[11px] text-success hover:underline flex items-center gap-1"
                        >
                          {copiedSignatureSecret ? (
                            <Check className="size-3" />
                          ) : (
                            <Copy className="size-3" />
                          )}
                          <span>{copiedSignatureSecret ? "Tersalin" : "Salin Secret Baru"}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          if (
                            !window.confirm(
                              "Putar webhook secret baru? Sistem toko kamu harus segera diperbarui dengan secret baru.",
                            )
                          ) {
                            return;
                          }
                          try {
                            const rotated = await rotateWhSecretFn({});
                            setRevealedWebhookSecret(rotated.webhookSecret);
                            void queryClient.invalidateQueries({ queryKey: ["workspace"] });
                            toast.success("Webhook signature secret baru telah diterbitkan.");
                          } catch (err) {
                            toast.error(err instanceof Error ? err.message : "Gagal memutar secret.");
                          }
                        }}
                        className="text-[11px] text-warning hover:underline"
                      >
                        Putar Secret
                      </button>
                    </div>
                  </div>
                  <Input
                    readOnly
                    value={revealedWebhookSecret || webhookSecretMasked || "••••••••••••••••"}
                    className="text-xs font-mono h-9 max-w-2xl bg-muted "
                  />
                  <p className="text-[11px] text-muted-foreground max-w-2xl">
                    Gunakan secret ini untuk memverifikasi keabsahan header{" "}
                    <code className="font-mono text-foreground ">X-Signature</code>{" "}
                    pada setiap webhook yang diterima. Secret penuh hanya tampil sekali,
                    tepat setelah kamu memutarnya. Kalau hilang, putar secret baru.
                  </p>
                </div>
              )}

              {/* Webhook Event Dispatch Tester */}
              <div className="pt-4 border-t border-border  space-y-3">
                <Label className="text-xs font-semibold text-foreground ">
                  Uji Coba Pengiriman Event (Webhook Ping)
                </Label>
                <div className="flex flex-col sm:flex-row items-center gap-2.5 max-w-2xl">
                  <select
                    value={webhookTestEvent}
                    onChange={(e) => setWebhookTestEvent(e.target.value as any)}
                    className="h-9 px-3 rounded-lg border border-border  bg-card  text-xs font-mono w-full sm:w-60"
                  >
                    <option value="invoice.paid">invoice.paid (Berhasil)</option>
                    <option value="invoice.pending">invoice.pending (Tagihan Baru)</option>
                    <option value="invoice.expired">invoice.expired (Kedaluwarsa)</option>
                  </select>

                  <Button
                    variant="outline"
                    onClick={() => pingWebhookMutation.mutate()}
                    disabled={pingWebhookMutation.isPending || !webhookUrl.trim()}
                    className="h-9 text-xs gap-1.5 w-full sm:w-auto"
                  >
                    {pingWebhookMutation.isPending ? (
                      <RefreshCw className="size-3.5 animate-spin" />
                    ) : (
                      <Play className="size-3.5 text-success" />
                    )}
                    <span>Tembak Webhook Uji</span>
                  </Button>
                </div>

                {pingResult && (
                  <div
                    className={cn(
                      "p-3 rounded-lg border text-xs space-y-1 max-w-2xl",
                      pingResult.ok
                        ? "bg-success/10  border-success/30  text-success "
                        : "bg-destructive/10  border-destructive/30  text-destructive ",
                    )}
                  >
                    <div className="flex items-center justify-between font-semibold">
                      <span className="flex items-center gap-1.5">
                        {pingResult.ok ? (
                          <CheckCircle2 className="size-4 text-success" />
                        ) : (
                          <XCircle className="size-4 text-destructive" />
                        )}
                        <span>
                          {pingResult.ok
                            ? `Pengiriman ${pingResult.eventType} Berhasil (200 OK)`
                            : "Pengiriman Webhook Gagal"}
                        </span>
                      </span>
                      <span className="font-mono">{pingResult.latencyMs} ms</span>
                    </div>
                    {pingResult.error && (
                      <p className="text-[11px] font-mono break-all">{pingResult.error}</p>
                    )}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Webhook Deliveries Table */}
          <Card className="border-border  bg-card  shadow-xs">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border  pb-4">
              <div>
                <CardTitle className="text-sm font-semibold text-foreground ">
                  Log Pengiriman Webhook Terakhir
                </CardTitle>
                <CardDescription className="text-xs text-muted-foreground">
                  Riwayat kiriman webhook ke server toko kamu.
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={deliveryStatus}
                  onChange={(e) => {
                    setDeliveryStatus(e.target.value as "ALL" | "SUCCEEDED" | "FAILED");
                    setDeliveryPage(1);
                  }}
                  className="h-8 rounded-lg border border-border bg-card px-2 text-xs"
                  aria-label="Filter status pengiriman webhook"
                >
                  <option value="ALL">Semua status</option>
                  <option value="SUCCEEDED">Berhasil</option>
                  <option value="FAILED">Gagal</option>
                </select>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void deliveries.refetch()}
                  className="h-8 text-xs text-muted-foreground hover:text-foreground gap-1"
                >
                  <RefreshCw className="size-3" />
                  <span>Segarkan</span>
                </Button>
              </div>
            </CardHeader>

            <CardContent className="p-0">
              {deliveries.isPending ? (
                <div className="p-4 space-y-2" role="status" aria-label="Memuat log webhook">
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                </div>
              ) : deliveries.isError ? (
                <div className="p-8 text-center" role="alert">
                  <p className="text-sm font-semibold">Log webhook gagal dimuat</p>
                  <Button size="sm" variant="outline" className="mt-3" onClick={() => void deliveries.refetch()}>
                    Coba lagi
                  </Button>
                </div>
              ) : (deliveries.data?.items ?? []).length === 0 ? (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  Belum ada kiriman webhook. Log muncul setelah ada transaksi lunas.
                </div>
              ) : (
                <>
                <ul className="divide-y divide-border md:hidden">
                  {(deliveries.data?.items ?? []).map((d) => (
                    <li key={d.id} className="px-4 py-3 text-xs">
                      <div className="flex items-center justify-between gap-3">
                        <span className={cn("rounded-md border px-1.5 py-0.5 text-[10px] font-medium nums", d.succeeded ? "border-success/30 text-success bg-success/10" : "border-destructive/30 text-destructive bg-destructive/10")}>
                          {d.responseStatus ? `${d.responseStatus}` : d.succeeded ? "200 OK" : "Gagal"}
                        </span>
                        <span className="text-muted-foreground">{formatDateTime(d.createdAt)}</span>
                      </div>
                      <p className="mt-1 truncate font-mono text-[11px]">{d.targetUrl}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        Percobaan ke-<span className="nums">{d.attempt}</span>
                        {d.responseBody ? ` · ${d.responseBody.slice(0, 60)}` : ""}
                      </p>
                      {!d.succeeded && d.invoiceId && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="mt-2 h-7 text-[11px]"
                          disabled={resendMutation.isPending}
                          onClick={() => resendMutation.mutate(d.id)}
                        >
                          Kirim ulang
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
                <div className="hidden overflow-x-auto md:block">
                  <Table>
                    <TableHeader className="bg-muted/70 ">
                      <TableRow className="border-b border-border ">
                        <TableHead className="text-xs font-semibold">Status HTTP</TableHead>
                        <TableHead className="text-xs font-semibold">Target URL</TableHead>
                        <TableHead className="text-xs font-semibold">Percobaan</TableHead>
                        <TableHead className="text-xs font-semibold">Waktu Kirim</TableHead>
                        <TableHead className="text-xs font-semibold">Respon Server</TableHead>
                        <TableHead className="text-xs font-semibold">Aksi</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody className="divide-y divide-border  text-xs">
                      {(deliveries.data?.items ?? []).map((d) => (
                        <TableRow
                          key={d.id}
                          className="hover:bg-muted/50 "
                        >
                          <TableCell>
                            <Badge
                              variant="outline"
                              className={cn(
                                "text-[10px] font-mono",
                                d.succeeded
                                  ? "border-success/30 text-success bg-success/10"
                                  : "border-destructive/30 text-destructive bg-destructive/10",
                              )}
                            >
                              {d.responseStatus
                                ? `${d.responseStatus}`
                                : d.succeeded
                                ? "200 OK"
                                : "FAILED"}
                            </Badge>
                          </TableCell>
                          <TableCell className="font-mono text-foreground  max-w-xs truncate">
                            {d.targetUrl}
                          </TableCell>
                          <TableCell className="text-muted-foreground font-mono">Ke-{d.attempt}</TableCell>
                          <TableCell className="text-muted-foreground whitespace-nowrap">
                            {formatDateTime(d.createdAt)}
                          </TableCell>
                          <TableCell className="font-mono text-muted-foreground max-w-xs truncate text-[11px]">
                            {d.responseBody ? d.responseBody.slice(0, 60) : "—"}
                          </TableCell>
                          <TableCell>
                            {!d.succeeded && d.invoiceId ? (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-[11px]"
                                disabled={resendMutation.isPending}
                                onClick={() => resendMutation.mutate(d.id)}
                              >
                                Kirim ulang
                              </Button>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                {deliveries.data && deliveries.data.totalPages > 1 && (
                  <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs">
                    <span className="text-muted-foreground nums">
                      Halaman {deliveries.data.page} dari {deliveries.data.totalPages} ·{" "}
                      {deliveries.data.total} pengiriman
                    </span>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px]"
                        disabled={deliveryPage <= 1}
                        onClick={() => setDeliveryPage((v) => Math.max(1, v - 1))}
                      >
                        Sebelumnya
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px]"
                        disabled={deliveryPage >= deliveries.data.totalPages}
                        onClick={() => setDeliveryPage((v) => v + 1)}
                      >
                        Berikutnya
                      </Button>
                    </div>
                  </div>
                )}
                </>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 4: API USAGE STATISTICS & RATE LIMITS */}
      {activeTab === "stats" && (
        <div className="space-y-6">
          {usageStats.isPending ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-28 rounded-xl" />
              ))}
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Card className="p-4 space-y-1 border-border  bg-card  shadow-xs">
                <p className="text-xs text-muted-foreground font-medium">Tagihan Dibuat Hari Ini</p>
                <p className="text-2xl font-bold font-mono text-foreground ">
                  {usageStats.data?.invoicesCreatedToday ?? 0}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Termasuk sandbox. Panggilan API yang gagal tidak tercatat.
                </p>
              </Card>

              <Card className="p-4 space-y-1 border-border  bg-card  shadow-xs">
                <p className="text-xs text-muted-foreground font-medium">Tagihan Dibuat 30 Hari</p>
                <p className="text-2xl font-bold font-mono text-foreground ">
                  {usageStats.data?.invoicesCreatedMonth ?? 0}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Webhook terkirim 30 hari: {usageStats.data?.webhookDeliveriesMonth ?? 0} percobaan
                </p>
              </Card>

              <Card className="p-4 space-y-1 border-border  bg-card  shadow-xs">
                <p className="text-xs text-muted-foreground font-medium">
                  Webhook Berhasil (30 Hari)
                </p>
                <p className="text-2xl font-bold font-mono text-success ">
                  {usageStats.data?.webhookSuccessRatePercent == null
                    ? "Belum ada data"
                    : `${usageStats.data.webhookSuccessRatePercent}%`}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Dari percobaan pengiriman webhook yang tercatat
                </p>
              </Card>

              <Card className="p-4 space-y-1 border-border  bg-card  shadow-xs">
                <p className="text-xs text-muted-foreground font-medium">Rata-rata Latensi</p>
                <p className="text-2xl font-bold font-mono text-foreground ">
                  {usageStats.data?.averageLatencyMs == null
                    ? "Belum diukur"
                    : `${usageStats.data.averageLatencyMs} ms`}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Latensi API belum dicatat, jadi tidak ada angka yang ditampilkan.
                </p>
              </Card>
            </div>
          )}

          {/* Rate Limiting Policy Cards */}
          <div className="grid gap-6 md:grid-cols-2">
            <Card className="border-border  bg-card  shadow-xs p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-border  pb-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="size-4.5 text-success " />
                  <CardTitle className="text-sm font-semibold">
                    Kebijakan Rate Limit Production
                  </CardTitle>
                </div>
                <Badge
                  variant="outline"
                  className="font-mono text-[10px] text-success border-success/30"
                >
                  60 req / min
                </Badge>
              </div>

              <div className="space-y-2 text-xs text-muted-foreground ">
                <p>
                  Setiap kunci API Live memiliki batas kuota pemanggilan sebanyak{" "}
                  <strong>60 permintaan per menit</strong> dengan mekanisme token bucket.
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Jika melampaui batas, server mengembalikan status <code>429 Too Many Requests</code>{" "}
                  dengan header <code>Retry-After</code>.
                </p>
              </div>
            </Card>

            <Card className="border-border  bg-card  shadow-xs p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-border  pb-3">
                <div className="flex items-center gap-2">
                  <Activity className="size-4.5 text-warning" />
                  <CardTitle className="text-sm font-semibold">
                    Kebijakan Rate Limit Sandbox
                  </CardTitle>
                </div>
                <Badge
                  variant="outline"
                  className="font-mono text-[10px] text-warning border-warning/30"
                >
                  120 req / min
                </Badge>
              </div>

              <div className="space-y-2 text-xs text-muted-foreground ">
                <p>
                  Lingkungan Sandbox (kunci <code>csk_test_</code>) diberikan batas kuota dua kali
                  lipat yaitu <strong>120 permintaan per menit</strong> untuk mendukung testing beban
                  dan integrasi bot.
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Data yang dibuat di sandbox tidak mempengaruhi omset ataupun mutasi rekening
                  production.
                </p>
              </div>
            </Card>
          </div>

          <Card className="border-border bg-card shadow-xs">
            <CardHeader className="border-b border-border pb-3">
              <CardTitle className="text-sm font-semibold">
                Riwayat Tindakan Sensitif
              </CardTitle>
              <CardDescription className="text-xs text-muted-foreground">
                Buat/cabut API key, rotasi secret, tandai lunas manual, dan tindakan
                sejenis yang tercatat dari dashboard kamu.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {auditLogs.isPending ? (
                <div className="p-4">
                  <Skeleton className="h-8 w-full" />
                </div>
              ) : !auditLogs.data?.available ? (
                <p className="p-4 text-xs text-muted-foreground">
                  Audit log belum aktif di database. Riwayat muncul setelah migration
                  audit dijalankan.
                </p>
              ) : auditLogs.data.items.length === 0 ? (
                <p className="p-4 text-xs text-muted-foreground">
                  Belum ada tindakan sensitif yang tercatat.
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {auditLogs.data.items.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                    >
                      <span className="font-medium text-foreground">
                        {auditActionLabel(item.action)}
                        {item.targetId ? (
                          <span className="ml-2 font-mono text-[11px] text-muted-foreground">
                            {item.targetId}
                          </span>
                        ) : null}
                      </span>
                      <span className="shrink-0 text-muted-foreground">
                        {formatDateTime(item.createdAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 5: QUICKSTART & DOCUMENTATION */}
      {activeTab === "docs" && (
        <div className="space-y-6">
          <Card className="border-border  bg-card  shadow-xs">
            <CardHeader className="border-b border-border  pb-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-sm font-semibold text-foreground ">
                    Contoh Integrasi API Multi-Bahasa
                  </CardTitle>
                  <CardDescription className="text-xs text-muted-foreground">
                    Panggil endpoint REST JSON untuk otomatisasi pembuatan tagihan dan cek status
                    order.
                  </CardDescription>
                </div>
                <div className="flex items-center gap-1 bg-muted  p-0.5 rounded-lg self-start sm:self-auto font-mono text-[11px]">
                  {(["curl", "node", "python", "php", "go"] as const).map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => setActiveCodeSnippet(lang)}
                      className={cn(
                        "px-2.5 py-1 rounded-md transition-colors",
                        activeCodeSnippet === lang
                          ? "bg-card  text-foreground  shadow-xs font-semibold"
                          : "text-muted-foreground hover:text-foreground ",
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
                    void navigator.clipboard.writeText(codeSnippets[activeCodeSnippet]);
                    toast.success("Kode disalin ke clipboard!");
                  }}
                  className="absolute right-3 top-3 p-1.5 rounded-md bg-card text-muted-foreground hover:text-foreground hover:bg-muted text-xs flex items-center gap-1"
                >
                  <Copy className="size-3.5" />
                  <span>Salin</span>
                </button>
                <pre className="p-4 bg-muted text-foreground text-xs font-mono overflow-x-auto leading-relaxed rounded-b-xl">
                  {codeSnippets[activeCodeSnippet]}
                </pre>
              </div>

              <div className="p-3.5 bg-muted  border-t border-border  flex items-center justify-between text-xs">
                <span className="text-muted-foreground">
                  Lihat panduan endpoint saldo, pembatalan, dan webhook signature.
                </span>
                <Button
                  asChild
                  variant="ghost"
                  size="sm"
                  className="text-xs gap-1 text-foreground  hover:text-foreground"
                >
                  <Link to="/docs">
                    <span>Buka Dokumentasi Lengkap</span>
                    <ArrowRight className="size-3" />
                  </Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Modal: Create API Key */}
      <Dialog open={isCreateKeyOpen} onOpenChange={setIsCreateKeyOpen}>
        <DialogContent className="rounded-xl border border-border  bg-card  sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">Buat Kunci API Baru</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Pilih tipe lingkungan dan berikan label untuk identifikasi kunci.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            {/* Environment Selector */}
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Tipe Lingkungan (Environment)</Label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setNewKeyEnv("live")}
                  className={cn(
                    "p-3 rounded-lg border text-left transition-all",
                    newKeyEnv === "live"
                      ? "border-success/30 bg-success/10  text-foreground "
                      : "border-border  text-muted-foreground hover:border-border",
                  )}
                >
                  <p className="font-semibold text-xs flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-success" />
                    <span>Production (Live)</span>
                  </p>
                  <p className="text-[10px] text-muted-foreground mt-1">
                    Transaksi riil dengan mutasi uang perbankan sah.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setNewKeyEnv("test")}
                  className={cn(
                    "p-3 rounded-lg border text-left transition-all",
                    newKeyEnv === "test"
                      ? "border-warning/30 bg-warning/10  text-foreground "
                      : "border-border  text-muted-foreground hover:border-border",
                  )}
                >
                  <p className="font-semibold text-xs flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-warning" />
                    <span>Sandbox (Testnet)</span>
                  </p>
                  <p className="text-[10px] text-muted-foreground mt-1">
                    Uji coba terisolasi, aman tanpa mutasi bank sungguhan.
                  </p>
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="keyLabel" className="text-xs font-medium">
                Label Kunci
              </Label>
              <Input
                id="keyLabel"
                value={newKeyLabel}
                onChange={(e) => setNewKeyLabel(e.target.value)}
                placeholder={
                  newKeyEnv === "live" ? "Contoh: Website Toko Online" : "Contoh: Bot Staging Testing"
                }
                className="h-9 text-xs"
              />
            </div>
          </div>

          <DialogFooter className="pt-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsCreateKeyOpen(false)}
              className="text-xs"
            >
              Batal
            </Button>
            <Button
              size="sm"
              onClick={() =>
                createKeyMutation.mutate({
                  label: newKeyLabel,
                  environment: newKeyEnv,
                })
              }
              disabled={createKeyMutation.isPending}
              className="bg-primary hover:bg-primary/90 text-primary-foreground text-xs"
            >
              {createKeyMutation.isPending ? "Membuat..." : "Buat Kunci"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Show Secret Key ONCE */}
      <Dialog open={Boolean(createdSecretKey)} onOpenChange={() => setCreatedSecretKey(null)}>
        {createdSecretKey && (
          <DialogContent className="rounded-xl border border-border  bg-card  sm:max-w-md">
            <DialogHeader>
              <div className="flex items-center gap-2 text-warning ">
                <AlertTriangle className="size-5" />
                <DialogTitle className="text-base font-semibold text-foreground ">
                  Simpan Kunci Rahasia kamu
                </DialogTitle>
              </div>
              <DialogDescription className="text-xs text-muted-foreground  mt-1 leading-relaxed">
                Kunci ini{" "}
                <strong className="text-destructive  font-semibold">
                  HANYA AKAN DITAMPILKAN SATU KALI INI
                </strong>
                . Simpan segera di file environment (<code>.env</code>) kamu secara aman.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 py-3 text-xs">
              <div className="p-3 bg-muted text-foreground font-mono text-xs rounded-lg break-all flex items-center justify-between gap-2 border border-border">
                <span>{createdSecretKey}</span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    void navigator.clipboard.writeText(createdSecretKey);
                    setCopiedSecret(true);
                    toast.success("Kunci disalin ke clipboard!");
                    setTimeout(() => setCopiedSecret(false), 2000);
                  }}
                  className="text-primary-foreground hover:bg-primary/90 h-7 px-2 shrink-0"
                >
                  {copiedSecret ? (
                    <Check className="size-3.5 text-success" />
                  ) : (
                    <Copy className="size-3.5" />
                  )}
                </Button>
              </div>
            </div>

            <DialogFooter className="pt-2">
              <Button
                size="sm"
                onClick={() => setCreatedSecretKey(null)}
                className="w-full bg-primary text-primary-foreground text-xs h-9 font-medium"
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
          <DialogContent className="rounded-xl border border-border  bg-card  sm:max-w-sm">
            <DialogHeader>
              <DialogTitle className="text-base font-semibold text-destructive">
                Cabut API Key?
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground mt-1">
                Aplikasi, bot, atau sistem yang menggunakan kunci ini tidak akan bisa membuat
                invoice lagi secara instan.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="pt-3 flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setKeyToRevoke(null)}
                className="text-xs"
              >
                Batal
              </Button>
              <Button
                size="sm"
                onClick={() => revokeKeyMutation.mutate(keyToRevoke)}
                disabled={revokeKeyMutation.isPending}
                className="bg-destructive hover:bg-destructive/10 text-destructive-foreground text-xs"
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
