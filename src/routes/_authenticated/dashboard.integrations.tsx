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
  listWebhookDeliveries,
  revealWebhookSecret,
  revokeApiKey,
  rotateWebhookSecret,
  saveWebhookUrl,
  testWebhook,
  type ApiKeyItem,
  type PlaygroundResponseOutput,
} from "@/lib/dashboard.functions";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard/integrations")({
  head: () => ({
    meta: [
      { title: "Developer Portal — FALYZX GATEWAY" },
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
  const revealWhSecretFn = useServerFn(revealWebhookSecret);
  const rotateWhSecretFn = useServerFn(rotateWebhookSecret);
  const pingWebhookFn = useServerFn(testWebhook);
  const runPlayground = useServerFn(executePlaygroundRequest);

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
  const [playgroundEnv, setPlaygroundEnv] = useState<"live" | "test">("test");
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
    queryKey: ["webhook-deliveries"],
    queryFn: () => fetchDeliveries({}),
    refetchInterval: 30_000,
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
  function saveToHistory(item: PlaygroundHistoryItem) {
    const updated = [item, ...playgroundHistory.slice(0, 14)];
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
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Gagal mengeksekusi request playground.");
    },
  });

  if (workspace.isPending) {
    return (
      <div className="space-y-6 max-w-6xl">
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-44 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  const { apiKey, webhookSecretMasked, hasWebhookSecret } = workspace.data!;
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
    <div className="space-y-8 max-w-6xl">
      {/* Developer Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200/80 dark:border-slate-800 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Developer Portal
            </h1>
            <Badge
              variant="outline"
              className="text-[10px] font-semibold border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/5"
            >
              API v2.1 Enterprise
            </Badge>
          </div>
          <p className="mt-0.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Kelola kunci API rahasia, uji request di API Playground, konfigurasikan webhook, dan
            pantau rate limit.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <Badge
            variant="outline"
            className="px-2.5 py-1 text-xs border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
          >
            <Server className="size-3 text-emerald-500 mr-1.5" />
            <span className="font-mono text-slate-700 dark:text-slate-300">
              {apiKey?.prefix ? `${apiKey.prefix}••••` : "Belum ada kunci"}
            </span>
          </Badge>
          <Button
            size="sm"
            onClick={() => setIsCreateKeyOpen(true)}
            className="bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs h-8.5 gap-1.5 shadow-xs"
          >
            <Plus className="size-3.5" />
            <span>Buat API Key</span>
          </Button>
        </div>
      </div>

      {/* Stripe-Grade Navigation Tabs */}
      <div className="border-b border-slate-200 dark:border-slate-800">
        <nav className="flex gap-2 sm:gap-4 overflow-x-auto pb-px scrollbar-none">
          {(
            [
              { key: "keys", label: "API Keys", icon: KeyRound },
              { key: "playground", label: "API Playground", icon: Terminal },
              { key: "webhooks", label: "Webhooks", icon: Webhook },
              { key: "stats", label: "Statistik & Kuota", icon: Activity },
              { key: "docs", label: "Dokumentasi & SDK", icon: FileCode2 },
            ] as const
          ).map((t) => {
            const active = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setActiveTab(t.key)}
                className={cn(
                  "flex items-center gap-2 py-3 px-1 text-xs font-medium whitespace-nowrap transition-colors border-b-2 -mb-px",
                  active
                    ? "text-emerald-600 dark:text-emerald-400 border-emerald-600 dark:border-emerald-400 font-semibold"
                    : "border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200",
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
          <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800/80 pb-4">
              <div>
                <CardTitle className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <KeyRound className="size-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Kunci API (API Keys)</span>
                </CardTitle>
                <CardDescription className="text-xs text-slate-500 mt-0.5">
                  Kredensial server-to-server untuk pembuatan tagihan QRIS dan rekonsiliasi otomatis.
                </CardDescription>
              </div>

              {/* Environment Filter Pills */}
              <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg text-xs self-start sm:self-auto">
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
                        ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs font-semibold"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900",
                    )}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </CardHeader>

            <CardContent className="p-0">
              {filteredKeys.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Belum ada kunci API pada filter ini. Klik &quot;Buat API Key&quot; di atas untuk
                  membuat.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {filteredKeys.map((k) => (
                    <div
                      key={k.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {k.label}
                          </span>
                          <Badge
                            variant="outline"
                            className={cn(
                              "text-[10px] font-medium",
                              k.environment === "test"
                                ? "border-amber-500/30 text-amber-600 dark:text-amber-400 bg-amber-500/5"
                                : "border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/5",
                            )}
                          >
                            {k.environment === "test" ? "Sandbox Testnet" : "Production Live"}
                          </Badge>
                          <Badge
                            variant="outline"
                            className="text-[10px] border-slate-300 dark:border-slate-700 text-slate-500"
                          >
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
                          className="text-xs h-8 text-rose-600 hover:text-rose-700 border-rose-200 dark:border-rose-900/40 hover:bg-rose-50 dark:hover:bg-rose-950/20"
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
            <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2 shadow-xs">
              <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                <ShieldCheck className="size-4 text-emerald-600 dark:text-emerald-400" />
                <span>Penyimpanan Hash SHA-256</span>
              </div>
              <p className="text-slate-500 dark:text-slate-400 leading-relaxed text-[11px]">
                Server FALYZX Gateway hanya menyimpan nilai hash satu arah (SHA-256) dari kunci API Anda.
                Kunci rahasia plaintext tidak pernah disimpan di database production, sehingga aman
                dari kebocoran kredensial.
              </p>
            </Card>

            <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2 shadow-xs">
              <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                <Lock className="size-4 text-amber-600 dark:text-amber-400" />
                <span>Isolasi Penuh Sandbox vs Live</span>
              </div>
              <p className="text-slate-500 dark:text-slate-400 leading-relaxed text-[11px]">
                Kunci berawalan <code className="font-mono text-slate-700">csk_test_</code> berjalan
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
            <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs flex flex-col justify-between">
              <CardHeader className="border-b border-slate-100 dark:border-slate-800/80 pb-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Terminal className="size-4 text-emerald-600 dark:text-emerald-400" />
                    <CardTitle className="text-sm font-semibold">Request Builder</CardTitle>
                  </div>

                  {/* Environment Switcher */}
                  <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg text-[11px]">
                    <button
                      type="button"
                      onClick={() => setPlaygroundEnv("test")}
                      className={cn(
                        "px-2 py-0.5 rounded font-medium transition-colors",
                        playgroundEnv === "test"
                          ? "bg-amber-500 text-white font-semibold shadow-xs"
                          : "text-slate-600 dark:text-slate-400",
                      )}
                    >
                      Sandbox
                    </button>
                    <button
                      type="button"
                      onClick={() => setPlaygroundEnv("live")}
                      className={cn(
                        "px-2 py-0.5 rounded font-medium transition-colors",
                        playgroundEnv === "live"
                          ? "bg-emerald-600 text-white font-semibold shadow-xs"
                          : "text-slate-600 dark:text-slate-400",
                      )}
                    >
                      Production
                    </button>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="pt-4 space-y-4 text-xs">
                {/* Preset Templates */}
                <div className="space-y-1.5">
                  <Label className="text-[11px] text-slate-500">Pilih Template Cepat:</Label>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {PRESET_TEMPLATES.map((tmpl) => (
                      <button
                        key={tmpl.name}
                        type="button"
                        onClick={() => {
                          setPlaygroundEndpoint(tmpl.endpoint);
                          setPlaygroundMethod(tmpl.method);
                          setPlaygroundEnv(tmpl.environment);
                          setPlaygroundBodyText(tmpl.body);
                        }}
                        className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[10px] text-slate-700 dark:text-slate-300 font-medium transition-colors"
                      >
                        {tmpl.name}
                      </button>
                    ))}
                  </div>
                </div>

                {/* HTTP Method & Endpoint Selector */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Endpoint API
                  </Label>
                  <div className="flex items-center gap-2">
                    <select
                      value={playgroundMethod}
                      onChange={(e) => setPlaygroundMethod(e.target.value as "GET" | "POST")}
                      className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 font-mono text-xs font-bold text-slate-800 dark:text-slate-200"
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
                      className="h-9 flex-1 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 font-mono text-xs text-slate-800 dark:text-slate-200"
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
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>Headers Terkirim Otomatis:</span>
                    <span className="font-mono text-emerald-600 dark:text-emerald-400">
                      Auth Server-side
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 font-mono text-[11px] text-slate-600 dark:text-slate-400 border border-slate-100 dark:border-slate-800 space-y-0.5">
                    <p>
                      Content-Type:{" "}
                      <span className="text-slate-900 dark:text-slate-200">application/json</span>
                    </p>
                    <p>
                      X-License-Key:{" "}
                      <span className="text-slate-900 dark:text-slate-200">
                        {apiKey?.prefix || "csk_test"}••••••••••••••••••••
                      </span>
                    </p>
                    <p>
                      X-Environment:{" "}
                      <span className="text-slate-900 dark:text-slate-200">{playgroundEnv}</span>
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
                        className="text-[10px] text-emerald-600 hover:underline"
                      >
                        Format JSON
                      </button>
                    </div>
                    <textarea
                      rows={7}
                      value={playgroundBodyText}
                      onChange={(e) => setPlaygroundBodyText(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950 p-3 font-mono text-xs text-slate-200 focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
                    />
                  </div>
                )}
              </CardContent>

              <div className="p-4 pt-0">
                <Button
                  onClick={() => playgroundMutation.mutate()}
                  disabled={playgroundMutation.isPending}
                  className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs h-9 gap-1.5"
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
            <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs flex flex-col justify-between">
              <CardHeader className="border-b border-slate-100 dark:border-slate-800/80 pb-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CardTitle className="text-sm font-semibold">Response Viewer</CardTitle>
                    {playgroundResponse && (
                      <Badge
                        variant="outline"
                        className={cn(
                          "font-mono text-[10px] font-bold",
                          playgroundResponse.status >= 200 && playgroundResponse.status < 300
                            ? "border-emerald-500/30 text-emerald-600 bg-emerald-500/10"
                            : "border-rose-500/30 text-rose-600 bg-rose-500/10",
                        )}
                      >
                        {playgroundResponse.status} {playgroundResponse.statusText}
                      </Badge>
                    )}
                  </div>

                  {playgroundResponse && (
                    <div className="flex items-center gap-2 text-xs">
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500">
                        <Zap className="size-3 text-amber-500" />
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
                  <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-slate-400">
                    <Terminal className="size-10 stroke-[1.5] mb-2 text-slate-300 dark:text-slate-700" />
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      Belum ada permintaan dikirimkan
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5 max-w-xs">
                      Pilih endpoint dan klik &quot;Kirim Request&quot; untuk memeriksa status HTTP,
                      latensi, dan payload response.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3 flex-1 flex flex-col">
                    <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
                      <button
                        type="button"
                        onClick={() => setPlaygroundActiveSubTab("body")}
                        className={cn(
                          "text-xs font-medium px-2 py-1 rounded transition-colors",
                          playgroundActiveSubTab === "body"
                            ? "bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-semibold"
                            : "text-slate-500 hover:text-slate-900",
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
                            ? "bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-semibold"
                            : "text-slate-500 hover:text-slate-900",
                        )}
                      >
                        Headers ({Object.keys(playgroundResponse.headers).length})
                      </button>
                    </div>

                    {playgroundActiveSubTab === "body" ? (
                      <pre className="flex-1 p-3.5 rounded-lg bg-slate-950 text-emerald-400 font-mono text-xs overflow-auto max-h-80 leading-relaxed border border-slate-800">
                        {JSON.stringify(playgroundResponse.data, null, 2)}
                      </pre>
                    ) : (
                      <div className="flex-1 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 font-mono text-[11px] text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800 space-y-1 overflow-auto max-h-80">
                        {Object.entries(playgroundResponse.headers).map(([k, v]) => (
                          <div key={k} className="flex gap-2">
                            <span className="text-slate-500 font-semibold">{k}:</span>
                            <span className="text-slate-900 dark:text-slate-200">{v}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Playground Request History */}
          <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
            <CardHeader className="flex flex-row items-center justify-between border-b border-slate-100 dark:border-slate-800/80 pb-3">
              <div className="flex items-center gap-2">
                <History className="size-4 text-emerald-600 dark:text-emerald-400" />
                <CardTitle className="text-sm font-semibold">Riwayat Request Playground</CardTitle>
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
                  className="h-7 text-[11px] text-slate-500 hover:text-rose-600"
                >
                  Bersihkan Riwayat
                </Button>
              )}
            </CardHeader>

            <CardContent className="p-0">
              {playgroundHistory.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  Belum ada riwayat eksekusi pada sesi ini.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {playgroundHistory.map((item) => (
                    <div
                      key={item.id}
                      className="p-3 px-4 flex items-center justify-between gap-4 hover:bg-slate-50/60 dark:hover:bg-slate-800/30 text-xs transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 font-mono">
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[10px] font-bold px-1.5",
                            item.method === "POST"
                              ? "text-blue-600 border-blue-500/30 bg-blue-500/5"
                              : "text-emerald-600 border-emerald-500/30 bg-emerald-500/5",
                          )}
                        >
                          {item.method}
                        </Badge>
                        <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {item.endpoint}
                        </span>
                        <Badge
                          variant="outline"
                          className="text-[9px] text-slate-500 hidden sm:inline"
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
                              ? "text-emerald-600 border-emerald-500/30"
                              : "text-rose-600 border-rose-500/30",
                          )}
                        >
                          {item.status}
                        </Badge>
                        <span className="font-mono text-slate-400 text-[11px] hidden sm:inline">
                          {item.latencyMs} ms
                        </span>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setPlaygroundEndpoint(item.endpoint);
                            setPlaygroundMethod(item.method);
                            setPlaygroundEnv(item.environment);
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
          <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
            <CardHeader className="border-b border-slate-100 dark:border-slate-800/80 pb-4">
              <div className="flex items-center gap-2">
                <Webhook className="size-4.5 text-emerald-600 dark:text-emerald-400" />
                <CardTitle className="text-base font-semibold">
                  Konfigurasi Webhook Callback
                </CardTitle>
              </div>
              <CardDescription className="text-xs text-slate-500">
                Server FALYZX Gateway akan memicu HTTP POST ke endpoint toko Anda begitu pembayaran lunas
                terverifikasi.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-5 pt-5 text-xs">
              <div className="space-y-1.5">
                <Label
                  htmlFor="webhookUrl"
                  className="text-xs font-medium text-slate-700 dark:text-slate-300"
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
                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs h-9 shrink-0"
                  >
                    {saveWebhookMutation.isPending ? "Menyimpan..." : "Simpan URL"}
                  </Button>
                </div>
              </div>

              {/* Webhook Signature Secret (Dimuat secara eksplisit, tidak diekspos pada polling latar belakang) */}
              {hasWebhookSecret && (
                <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2 max-w-2xl">
                    <Label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Webhook Signature Secret (HMAC-SHA256)
                    </Label>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={async () => {
                          if (revealedWebhookSecret) {
                            setRevealedWebhookSecret(null);
                            return;
                          }
                          try {
                            const res = await revealWhSecretFn({});
                            setRevealedWebhookSecret(res.webhookSecret);
                          } catch (err) {
                            toast.error(err instanceof Error ? err.message : "Gagal memuat secret.");
                          }
                        }}
                        className="text-[11px] text-slate-600 dark:text-slate-300 hover:underline"
                      >
                        {revealedWebhookSecret ? "Sembunyikan" : "Tampilkan"}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const sec =
                              revealedWebhookSecret || (await revealWhSecretFn({})).webhookSecret;
                            if (!sec) return;
                            setRevealedWebhookSecret(sec);
                            void navigator.clipboard.writeText(sec);
                            setCopiedSignatureSecret(true);
                            toast.success("Secret signature disalin!");
                            setTimeout(() => setCopiedSignatureSecret(false), 2000);
                          } catch (err) {
                            toast.error(err instanceof Error ? err.message : "Gagal menyalin secret.");
                          }
                        }}
                        className="text-[11px] text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1"
                      >
                        {copiedSignatureSecret ? (
                          <Check className="size-3" />
                        ) : (
                          <Copy className="size-3" />
                        )}
                        <span>{copiedSignatureSecret ? "Tersalin" : "Salin Secret"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (
                            !window.confirm(
                              "Putar webhook secret baru? Sistem toko Anda harus segera diperbarui dengan secret baru.",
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
                        className="text-[11px] text-amber-600 dark:text-amber-400 hover:underline"
                      >
                        Putar Secret
                      </button>
                    </div>
                  </div>
                  <Input
                    readOnly
                    value={revealedWebhookSecret || webhookSecretMasked || "••••••••••••••••"}
                    className="text-xs font-mono h-9 max-w-2xl bg-slate-50 dark:bg-slate-950"
                  />
                  <p className="text-[11px] text-slate-500 max-w-2xl">
                    Gunakan secret ini untuk memverifikasi keabsahan header{" "}
                    <code className="font-mono text-slate-700 dark:text-slate-300">X-Signature</code>{" "}
                    pada setiap webhook yang diterima.
                  </p>
                </div>
              )}

              {/* Webhook Event Dispatch Tester */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <Label className="text-xs font-semibold text-slate-900 dark:text-white">
                  Uji Coba Pengiriman Event (Webhook Ping)
                </Label>
                <div className="flex flex-col sm:flex-row items-center gap-2.5 max-w-2xl">
                  <select
                    value={webhookTestEvent}
                    onChange={(e) => setWebhookTestEvent(e.target.value as any)}
                    className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-mono w-full sm:w-60"
                  >
                    <option value="invoice.paid">invoice.paid (Lunas)</option>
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
                      <Play className="size-3.5 text-emerald-600" />
                    )}
                    <span>Tembak Webhook Uji</span>
                  </Button>
                </div>

                {pingResult && (
                  <div
                    className={cn(
                      "p-3 rounded-lg border text-xs space-y-1 max-w-2xl",
                      pingResult.ok
                        ? "bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300"
                        : "bg-rose-50 dark:bg-rose-950/20 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300",
                    )}
                  >
                    <div className="flex items-center justify-between font-semibold">
                      <span className="flex items-center gap-1.5">
                        {pingResult.ok ? (
                          <CheckCircle2 className="size-4 text-emerald-600" />
                        ) : (
                          <XCircle className="size-4 text-rose-600" />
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
          <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
            <CardHeader className="flex flex-row items-center justify-between border-b border-slate-100 dark:border-slate-800/80 pb-4">
              <div>
                <CardTitle className="text-sm font-semibold text-slate-900 dark:text-white">
                  Log Pengiriman Webhook Terakhir
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Riwayat percobaan HTTP callback ke server toko Anda.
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
                  Belum ada log pengiriman webhook. Lakukan transaksi lunas untuk melihat log.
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
                        <TableRow
                          key={d.id}
                          className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30"
                        >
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
                              {d.responseStatus
                                ? `${d.responseStatus}`
                                : d.succeeded
                                ? "200 OK"
                                : "FAILED"}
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
              <Card className="p-4 space-y-1 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
                <p className="text-xs text-slate-500 font-medium">Panggilan Hari Ini</p>
                <p className="text-2xl font-bold font-mono text-slate-900 dark:text-white">
                  {usageStats.data?.totalCallsToday ?? 0}
                </p>
                <p className="text-[11px] text-slate-400">Total API & Webhook events</p>
              </Card>

              <Card className="p-4 space-y-1 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
                <p className="text-xs text-slate-500 font-medium">Panggilan 30 Hari</p>
                <p className="text-2xl font-bold font-mono text-slate-900 dark:text-white">
                  {usageStats.data?.totalCallsMonth ?? 0}
                </p>
                <p className="text-[11px] text-slate-400">Akumulasi sebulan</p>
              </Card>

              <Card className="p-4 space-y-1 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
                <p className="text-xs text-slate-500 font-medium">Tingkat Keberhasilan</p>
                <p className="text-2xl font-bold font-mono text-emerald-600 dark:text-emerald-400">
                  {usageStats.data?.successRatePercent ?? 100}%
                </p>
                <p className="text-[11px] text-slate-400">HTTP 2xx Success Rate</p>
              </Card>

              <Card className="p-4 space-y-1 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
                <p className="text-xs text-slate-500 font-medium">Rata-rata Latensi</p>
                <p className="text-2xl font-bold font-mono text-slate-900 dark:text-white">
                  {usageStats.data?.averageLatencyMs ?? 42} ms
                </p>
                <p className="text-[11px] text-slate-400">Waktu respons server</p>
              </Card>
            </div>
          )}

          {/* Rate Limiting Policy Cards */}
          <div className="grid gap-6 md:grid-cols-2">
            <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="size-4.5 text-emerald-600 dark:text-emerald-400" />
                  <CardTitle className="text-sm font-semibold">
                    Kebijakan Rate Limit Production
                  </CardTitle>
                </div>
                <Badge
                  variant="outline"
                  className="font-mono text-[10px] text-emerald-600 border-emerald-500/30"
                >
                  60 req / min
                </Badge>
              </div>

              <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
                <p>
                  Setiap kunci API Live memiliki batas kuota pemanggilan sebanyak{" "}
                  <strong>60 permintaan per menit</strong> dengan mekanisme token bucket.
                </p>
                <p className="text-[11px] text-slate-400">
                  Jika melampaui batas, server mengembalikan status <code>429 Too Many Requests</code>{" "}
                  dengan header <code>Retry-After</code>.
                </p>
              </div>
            </Card>

            <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <Activity className="size-4.5 text-amber-500" />
                  <CardTitle className="text-sm font-semibold">
                    Kebijakan Rate Limit Sandbox
                  </CardTitle>
                </div>
                <Badge
                  variant="outline"
                  className="font-mono text-[10px] text-amber-600 border-amber-500/30"
                >
                  120 req / min
                </Badge>
              </div>

              <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
                <p>
                  Lingkungan Sandbox (kunci <code>csk_test_</code>) diberikan batas kuota dua kali
                  lipat yaitu <strong>120 permintaan per menit</strong> untuk mendukung testing beban
                  dan integrasi bot.
                </p>
                <p className="text-[11px] text-slate-400">
                  Data yang dibuat di sandbox tidak mempengaruhi omset ataupun mutasi rekening
                  production.
                </p>
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* TAB 5: QUICKSTART & DOCUMENTATION */}
      {activeTab === "docs" && (
        <div className="space-y-6">
          <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
            <CardHeader className="border-b border-slate-100 dark:border-slate-800/80 pb-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-sm font-semibold text-slate-900 dark:text-white">
                    Contoh Integrasi API Multi-Bahasa
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-500">
                    Panggil endpoint REST JSON untuk otomatisasi pembuatan tagihan dan cek status
                    order.
                  </CardDescription>
                </div>
                <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg self-start sm:self-auto font-mono text-[11px]">
                  {(["curl", "node", "python", "php", "go"] as const).map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => setActiveCodeSnippet(lang)}
                      className={cn(
                        "px-2.5 py-1 rounded-md transition-colors",
                        activeCodeSnippet === lang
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
                    void navigator.clipboard.writeText(codeSnippets[activeCodeSnippet]);
                    toast.success("Kode disalin ke clipboard!");
                  }}
                  className="absolute right-3 top-3 p-1.5 rounded-md bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700 text-xs flex items-center gap-1"
                >
                  <Copy className="size-3.5" />
                  <span>Salin</span>
                </button>
                <pre className="p-4 bg-slate-950 text-slate-200 text-xs font-mono overflow-x-auto leading-relaxed rounded-b-xl">
                  {codeSnippets[activeCodeSnippet]}
                </pre>
              </div>

              <div className="p-3.5 bg-slate-50 dark:bg-slate-800/40 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                <span className="text-slate-500">
                  Lihat panduan lengkap endpoint saldo, pembatalan, dan webhook signature.
                </span>
                <Button
                  asChild
                  variant="ghost"
                  size="sm"
                  className="text-xs gap-1 text-slate-700 dark:text-slate-300 hover:text-slate-900"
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
        <DialogContent className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">Buat Kunci API Baru</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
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
                      ? "border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/20 text-slate-900 dark:text-white"
                      : "border-slate-200 dark:border-slate-800 text-slate-500 hover:border-slate-300",
                  )}
                >
                  <p className="font-semibold text-xs flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-emerald-500" />
                    <span>Production (Live)</span>
                  </p>
                  <p className="text-[10px] text-slate-500 mt-1">
                    Transaksi riil dengan mutasi uang perbankan sah.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setNewKeyEnv("test")}
                  className={cn(
                    "p-3 rounded-lg border text-left transition-all",
                    newKeyEnv === "test"
                      ? "border-amber-500 bg-amber-50/50 dark:bg-amber-950/20 text-slate-900 dark:text-white"
                      : "border-slate-200 dark:border-slate-800 text-slate-500 hover:border-slate-300",
                  )}
                >
                  <p className="font-semibold text-xs flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-amber-500" />
                    <span>Sandbox (Testnet)</span>
                  </p>
                  <p className="text-[10px] text-slate-500 mt-1">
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
              className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
            >
              {createKeyMutation.isPending ? "Membuat..." : "Buat Kunci"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Show Secret Key ONCE */}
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
                Kunci ini{" "}
                <strong className="text-rose-600 dark:text-rose-400 font-semibold">
                  HANYA AKAN DITAMPILKAN SATU KALI INI
                </strong>
                . Simpan segera di file environment (<code>.env</code>) Anda secara aman.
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
                    setCopiedSecret(true);
                    toast.success("Kunci disalin ke clipboard!");
                    setTimeout(() => setCopiedSecret(false), 2000);
                  }}
                  className="text-white hover:bg-slate-800 h-7 px-2 shrink-0"
                >
                  {copiedSecret ? (
                    <Check className="size-3.5 text-emerald-400" />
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
                className="w-full bg-slate-900 dark:bg-emerald-600 text-white text-xs h-9 font-medium"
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
