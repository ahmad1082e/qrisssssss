import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  History,
  KeyRound,
  MessageSquare,
  Play,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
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
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  connectTelegramDirect,
  disconnectTelegram,
  getTelegramSettings,
  getWorkspace,
  listTelegramDeliveryLogs,
  requestTelegramVerificationCode,
  sendDailySummaryNotification,
  sendTelegramTestNotification,
  updateTelegramPreferences,
  verifyTelegramCode,
} from "@/lib/dashboard.functions";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard/telegram")({
  head: () => ({
    meta: [
      { title: "Integrasi Bot Telegram — Factqris Gateway" },
      {
        name: "description",
        content:
          "Notifikasi instan pembayaran lunas, tagihan baru, kegagalan webhook, dan ringkasan harian via Telegram Bot.",
      },
    ],
  }),
  component: TelegramIntegrationPage,
});

function TelegramIntegrationPage() {
  const queryClient = useQueryClient();
  const fetchWorkspace = useServerFn(getWorkspace);
  const fetchTelegramSettings = useServerFn(getTelegramSettings);
  const fetchLogs = useServerFn(listTelegramDeliveryLogs);
  const updatePrefsFn = useServerFn(updateTelegramPreferences);
  const requestVerificationFn = useServerFn(requestTelegramVerificationCode);
  const verifyCodeFn = useServerFn(verifyTelegramCode);
  const connectDirectFn = useServerFn(connectTelegramDirect);
  const disconnectBotFn = useServerFn(disconnectTelegram);
  const sendTestFn = useServerFn(sendTelegramTestNotification);
  const sendDailyFn = useServerFn(sendDailySummaryNotification);

  // Form states
  const [inputChatId, setInputChatId] = useState("");
  const [inputCustomToken, setInputCustomToken] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [isVerifying, setIsVerifying] = useState(false);
  const [isDisconnectOpen, setIsDisconnectOpen] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);

  // Preference state
  const [prefs, setPrefs] = useState({
    notify_invoice_created: true,
    notify_payment_verified: true,
    notify_invoice_expired: true,
    notify_webhook_failed: true,
    notify_device_offline: true,
    notify_api_error: true,
    notify_daily_summary: true,
  });

  // Template preview tab
  const [templatePreviewTab, setTemplatePreviewTab] = useState<
    "created" | "paid" | "expired" | "webhook" | "offline" | "daily"
  >("paid");

  const workspace = useQuery({
    queryKey: ["workspace"],
    queryFn: () => fetchWorkspace({}),
  });

  const telegram = useQuery({
    queryKey: ["telegram-settings"],
    queryFn: () => fetchTelegramSettings({}),
    refetchInterval: 8_000,
  });

  const logs = useQuery({
    queryKey: ["telegram-logs"],
    queryFn: () => fetchLogs({}),
    refetchInterval: 8_000,
  });

  useEffect(() => {
    if (telegram.data?.preferences) {
      setPrefs(telegram.data.preferences);
    }
  }, [telegram.data?.preferences]);

  // Mutations
  const updatePrefsMutation = useMutation({
    mutationFn: () => updatePrefsFn({ data: prefs }),
    onSuccess: () => {
      toast.success("Preferensi notifikasi Telegram berhasil disimpan.");
      void queryClient.invalidateQueries({ queryKey: ["telegram-settings"] });
    },
    onError: (err) =>
      toast.error(err instanceof Error ? err.message : "Gagal menyimpan preferensi."),
  });

  const requestVerificationMutation = useMutation({
    mutationFn: () =>
      requestVerificationFn({
        data: {
          chatId: inputChatId,
          ...(inputCustomToken.trim() ? { customBotToken: inputCustomToken.trim() } : {}),
        },
      }),
    onSuccess: () => {
      setIsVerifying(true);
      toast.success("Kode verifikasi 6-digit berhasil dikirimkan ke Telegram Anda!");
    },
    onError: (err) =>
      toast.error(err instanceof Error ? err.message : "Gagal mengirimkan kode verifikasi."),
  });

  const verifyCodeMutation = useMutation({
    mutationFn: () => verifyCodeFn({ data: { code: verificationCode } }),
    onSuccess: () => {
      setIsVerifying(false);
      setVerificationCode("");
      setInputChatId("");
      setInputCustomToken("");
      toast.success("Telegram Bot berhasil diverifikasi dan terhubung!");
      void queryClient.invalidateQueries({ queryKey: ["telegram-settings"] });
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Kode verifikasi salah."),
  });

  const connectDirectMutation = useMutation({
    mutationFn: () =>
      connectDirectFn({
        data: {
          chatId: inputChatId,
          ...(inputCustomToken.trim() ? { customBotToken: inputCustomToken.trim() } : {}),
        },
      }),
    onSuccess: () => {
      setInputChatId("");
      setInputCustomToken("");
      toast.success("Chat Telegram berhasil dihubungkan!");
      void queryClient.invalidateQueries({ queryKey: ["telegram-settings"] });
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
    },
    onError: (err) =>
      toast.error(err instanceof Error ? err.message : "Gagal menghubungkan Telegram."),
  });

  const disconnectMutation = useMutation({
    mutationFn: () => disconnectBotFn({}),
    onSuccess: () => {
      setIsDisconnectOpen(false);
      toast.success("Telegram Bot berhasil diputuskan.");
      void queryClient.invalidateQueries({ queryKey: ["telegram-settings"] });
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Gagal memutuskan koneksi."),
  });

  const sendTestMutation = useMutation({
    mutationFn: () => sendTestFn({}),
    onSuccess: (res) => {
      toast.success(`Notifikasi uji coba terkirim (${res.latencyMs} ms)! Periksa Telegram Anda.`);
      void queryClient.invalidateQueries({ queryKey: ["telegram-logs"] });
    },
    onError: (err) =>
      toast.error(err instanceof Error ? err.message : "Gagal mengirimkan notifikasi uji coba."),
  });

  const sendDailyMutation = useMutation({
    mutationFn: () => sendDailyFn({}),
    onSuccess: (res) => {
      toast.success(`Ringkasan harian berhasil dikirim (${res.latencyMs} ms)!`);
      void queryClient.invalidateQueries({ queryKey: ["telegram-logs"] });
    },
    onError: (err) =>
      toast.error(err instanceof Error ? err.message : "Gagal mengirimkan ringkasan harian."),
  });

  if (workspace.isPending || telegram.isPending) {
    return (
      <div className="space-y-6 max-w-5xl">
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-44 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  const { merchant } = workspace.data!;
  const { isConnected, chatId, linkToken, botUsername, hasCustomToken } = telegram.data!;
  const deliveryList = logs.data ?? [];

  const telegramDeepLink = `https://t.me/${botUsername}?start=${linkToken}`;

  return (
    <div className="space-y-8 max-w-5xl">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200/80 dark:border-slate-800 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Integrasi Bot Telegram
            </h1>
            <Badge
              variant="outline"
              className={cn(
                "text-[10px] font-semibold",
                isConnected
                  ? "border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/5"
                  : "border-amber-500/30 text-amber-600 dark:text-amber-400 bg-amber-500/5",
              )}
            >
              {isConnected ? "Terhubung" : "Belum Terhubung"}
            </Badge>
          </div>
          <p className="mt-0.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Terima notifikasi real-time untuk invoice baru, pembayaran lunas, kegagalan webhook, dan
            rekap harian toko Anda.
          </p>
        </div>

        {isConnected && (
          <div className="flex items-center gap-2 self-start sm:self-auto">
            <Button
              variant="outline"
              size="sm"
              onClick={() => sendTestMutation.mutate()}
              disabled={sendTestMutation.isPending}
              className="text-xs h-8.5 gap-1.5"
            >
              {sendTestMutation.isPending ? (
                <RefreshCw className="size-3 animate-spin" />
              ) : (
                <Play className="size-3 text-emerald-600" />
              )}
              <span>Uji Notifikasi</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => sendDailyMutation.mutate()}
              disabled={sendDailyMutation.isPending}
              className="text-xs h-8.5 gap-1.5"
            >
              <Activity className="size-3 text-slate-600 dark:text-slate-400" />
              <span>Kirim Rekap Harian</span>
            </Button>
          </div>
        )}
      </div>

      {/* CARD 1: CONNECTION STATUS & PAIRING */}
      <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
        <CardHeader className="border-b border-slate-100 dark:border-slate-800/80 pb-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Send className="size-4.5 text-emerald-600 dark:text-emerald-400" />
              <CardTitle className="text-base font-semibold">Status Koneksi Bot Telegram</CardTitle>
            </div>
            {isConnected && (
              <Badge
                variant="outline"
                className="font-mono text-[10px] text-emerald-600 border-emerald-500/30 bg-emerald-500/5"
              >
                Chat ID: {chatId}
              </Badge>
            )}
          </div>
          <CardDescription className="text-xs text-slate-500">
            Hubungkan akun Telegram pribadi atau grup toko untuk penerimaan notifikasi otomatis.
          </CardDescription>
        </CardHeader>

        <CardContent className="pt-5 space-y-5 text-xs">
          {isConnected ? (
            /* Connected View */
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200/80 dark:border-emerald-800/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-lg bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 shrink-0">
                    <CheckCircle2 className="size-5" />
                  </div>
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white text-sm">
                      Bot Telegram Aktif & Terverifikasi
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      Notifikasi transaksi toko <strong>{merchant.storeName}</strong> dikirimkan ke
                      Chat ID: <code className="font-mono">{chatId}</code>
                    </p>
                    {hasCustomToken && (
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-1">
                        Mode: Menggunakan Custom Bot Token Merchant
                      </p>
                    )}
                  </div>
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsDisconnectOpen(true)}
                  className="text-xs h-8 text-rose-600 hover:text-rose-700 border-rose-200 hover:bg-rose-50 dark:hover:bg-rose-950/20 shrink-0"
                >
                  <Trash2 className="size-3.5 mr-1" />
                  <span>Putuskan Bot</span>
                </Button>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 text-slate-600 dark:text-slate-400 text-[11px] leading-relaxed">
                Tip: Anda dapat menambahkan bot ke grup Telegram staf atau bagian keuangan Anda,
                kemudian masukkan Chat ID grup (biasanya diawali tanda minus seperti{" "}
                <code>-100...</code>) agar seluruh tim dapat memantau pembayaran masuk secara
                bersamaan.
              </div>
            </div>
          ) : (
            /* Disconnected / Pairing View */
            <div className="space-y-6">
              {/* Method A: Deep link 1-Click Pairing */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    <Zap className="size-4 text-emerald-600" />
                    <span>Metode 1: Hubungkan Otomatis via Tautan Telegram</span>
                  </p>
                  <Badge variant="outline" className="text-[10px] text-emerald-600">
                    Direkomendasikan
                  </Badge>
                </div>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Buka bot resmi di Telegram melalui tautan pairing di bawah. Bot akan otomatis
                  mendeteksi token Anda dan mengaktifkan notifikasi.
                </p>

                <div className="flex flex-col sm:flex-row items-center gap-2 pt-1">
                  <Button
                    asChild
                    size="sm"
                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs h-9 gap-1.5 w-full sm:w-auto font-medium"
                  >
                    <a href={telegramDeepLink} target="_blank" rel="noopener noreferrer">
                      <span>Buka @{botUsername} di Telegram</span>
                      <ExternalLink className="size-3.5" />
                    </a>
                  </Button>

                  <div className="flex items-center gap-1.5 text-xs text-slate-500 font-mono">
                    <span>Token Pairing:</span>
                    <code className="bg-white dark:bg-slate-900 px-2 py-1 rounded border border-slate-200 dark:border-slate-700">
                      {linkToken}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(linkToken);
                        setCopiedToken(true);
                        toast.success("Token disalin ke clipboard!");
                        setTimeout(() => setCopiedToken(false), 2000);
                      }}
                      className="p-1 hover:text-slate-900"
                    >
                      {copiedToken ? (
                        <Check className="size-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="size-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* Method B: Manual Chat ID & 6-Digit Code Verification */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
                <p className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <ShieldCheck className="size-4 text-slate-600 dark:text-slate-400" />
                  <span>Metode 2: Verifikasi Kepemilikan Chat Manual (Kode 6-Digit)</span>
                </p>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Masukkan ID Chat pengguna atau ID grup Telegram Anda. Server akan mengirimkan kode
                  rahasia 6-digit ke chat tersebut untuk memverifikasi kepemilikan.
                </p>

                <div className="space-y-3 pt-1 max-w-lg">
                  <div className="space-y-1">
                    <Label htmlFor="chatId" className="text-xs font-medium">
                      Telegram Chat ID (Personal atau Grup)
                    </Label>
                    <Input
                      id="chatId"
                      value={inputChatId}
                      onChange={(e) => setInputChatId(e.target.value)}
                      placeholder="Contoh: 123456789 atau -100123456789"
                      className="h-9 font-mono text-xs"
                    />
                    <p className="text-[10px] text-slate-400">
                      Dapatkan ID chat Anda lewat bot <code>@userinfobot</code> di Telegram.
                    </p>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="customBotToken" className="text-xs font-medium">
                      Custom Bot Token (Opsional)
                    </Label>
                    <Input
                      id="customBotToken"
                      type="password"
                      value={inputCustomToken}
                      onChange={(e) => setInputCustomToken(e.target.value)}
                      placeholder="Kosongkan jika memakai bot sistem Factqris"
                      className="h-9 font-mono text-xs"
                    />
                    <p className="text-[10px] text-slate-400">
                      Jika ingin memakai bot brand toko Anda sendiri dari <code>@BotFather</code>.
                    </p>
                  </div>

                  {!isVerifying ? (
                    <div className="flex gap-2 pt-1">
                      <Button
                        size="sm"
                        onClick={() => requestVerificationMutation.mutate()}
                        disabled={requestVerificationMutation.isPending || !inputChatId.trim()}
                        className="bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 text-white text-xs h-8.5 gap-1.5"
                      >
                        {requestVerificationMutation.isPending ? (
                          <RefreshCw className="size-3 animate-spin" />
                        ) : (
                          <Send className="size-3" />
                        )}
                        <span>Kirim Kode Verifikasi</span>
                      </Button>

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => connectDirectMutation.mutate()}
                        disabled={connectDirectMutation.isPending || !inputChatId.trim()}
                        className="text-xs h-8.5 gap-1"
                      >
                        <span>Hubungkan Langsung</span>
                      </Button>
                    </div>
                  ) : (
                    /* Enter 6-digit code */
                    <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800 space-y-2">
                      <Label
                        htmlFor="code"
                        className="text-xs font-semibold text-emerald-800 dark:text-emerald-300"
                      >
                        Masukkan 6-Digit Kode dari Telegram:
                      </Label>
                      <div className="flex items-center gap-2">
                        <Input
                          id="code"
                          maxLength={6}
                          value={verificationCode}
                          onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, ""))}
                          placeholder="123456"
                          className="h-9 font-mono font-bold tracking-widest text-center text-sm w-32 bg-white dark:bg-slate-950"
                        />
                        <Button
                          size="sm"
                          onClick={() => verifyCodeMutation.mutate()}
                          disabled={verifyCodeMutation.isPending || verificationCode.length !== 6}
                          className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs h-9 px-4"
                        >
                          {verifyCodeMutation.isPending
                            ? "Memverifikasi..."
                            : "Verifikasi & Simpan"}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setIsVerifying(false)}
                          className="text-xs h-9 text-slate-500"
                        >
                          Batal
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* CARD 2: NOTIFICATION PREFERENCES */}
      <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
        <CardHeader className="border-b border-slate-100 dark:border-slate-800/80 pb-4">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Bell className="size-4 text-emerald-600 dark:text-emerald-400" />
                <span>Preferensi Notifikasi Event</span>
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Tentukan event mana saja yang memicu pengiriman pesan ke Telegram toko.
              </CardDescription>
            </div>

            <Button
              size="sm"
              onClick={() => updatePrefsMutation.mutate()}
              disabled={updatePrefsMutation.isPending}
              className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs h-8 px-3"
            >
              {updatePrefsMutation.isPending ? "Menyimpan..." : "Simpan Preferensi"}
            </Button>
          </div>
        </CardHeader>

        <CardContent className="pt-4 divide-y divide-slate-100 dark:divide-slate-800/60 text-xs">
          {/* Preference Items */}
          {[
            {
              key: "notify_payment_verified",
              label: "Pembayaran Lunas Terverifikasi",
              desc: "Peringatan instan saat mutasi uang masuk terkonfirmasi valid.",
              badge: "Kritis",
            },
            {
              key: "notify_invoice_created",
              label: "Tagihan Baru Dibuat",
              desc: "Notifikasi saat ada invoice QRIS baru diterbitkan oleh sistem atau pembeli.",
              badge: "Info",
            },
            {
              key: "notify_invoice_expired",
              label: "Tagihan Kedaluwarsa",
              desc: "Pemberitahuan saat invoice melewati batas waktu tanpa dibayar.",
              badge: "Info",
            },
            {
              key: "notify_webhook_failed",
              label: "Kegagalan Webhook Callback",
              desc: "Peringatan darurat saat server toko Anda gagal merespons webhook (bukan 200 OK).",
              badge: "Penting",
            },
            {
              key: "notify_device_offline",
              label: "Forwarder Android Offline",
              desc: "Peringatan jika HP forwarder mati atau tidak mengirim detak jantung > 15 menit.",
              badge: "Penting",
            },
            {
              key: "notify_api_error",
              label: "Error Sistem API Publik",
              desc: "Notifikasi saat terjadi kegagalan pemanggilan endpoint API publik.",
              badge: "Developer",
            },
            {
              key: "notify_daily_summary",
              label: "Rekapitulasi Harian Toko",
              desc: "Ringkasan total omset uang masuk dan transaksi lunas setiap malam.",
              badge: "Laporan",
            },
          ].map((item) => (
            <div
              key={item.key}
              className="py-3.5 flex items-center justify-between gap-4 first:pt-1 last:pb-1"
            >
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <p className="font-semibold text-slate-900 dark:text-white">{item.label}</p>
                  <Badge variant="outline" className="text-[9px] text-slate-500 font-normal">
                    {item.badge}
                  </Badge>
                </div>
                <p className="text-[11px] text-slate-500">{item.desc}</p>
              </div>

              <Switch
                checked={prefs[item.key as keyof typeof prefs]}
                onCheckedChange={(checked) =>
                  setPrefs((prev) => ({ ...prev, [item.key]: checked }))
                }
              />
            </div>
          ))}
        </CardContent>
      </Card>

      {/* CARD 3: NOTIFICATION TEMPLATES PREVIEW */}
      <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
        <CardHeader className="border-b border-slate-100 dark:border-slate-800/80 pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <MessageSquare className="size-4 text-emerald-600 dark:text-emerald-400" />
                <span>Pratinjau Format Pesan Telegram</span>
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Format pesan bersih dengan standar fintech profesional tanpa karakter emoji.
              </CardDescription>
            </div>

            {/* Template Selector Pills */}
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg text-[10px] overflow-x-auto scrollbar-none">
              {(
                [
                  { key: "paid", label: "Lunas" },
                  { key: "created", label: "Baru" },
                  { key: "expired", label: "Expired" },
                  { key: "webhook", label: "Webhook Gagal" },
                  { key: "offline", label: "Device Offline" },
                  { key: "daily", label: "Rekap Harian" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setTemplatePreviewTab(tab.key)}
                  className={cn(
                    "px-2 py-1 rounded transition-colors whitespace-nowrap font-medium",
                    templatePreviewTab === tab.key
                      ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs font-semibold"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900",
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </CardHeader>

        <CardContent className="pt-4">
          {/* Simulated Telegram Chat Bubble */}
          <div className="max-w-md mx-auto p-4 rounded-2xl bg-slate-900 text-slate-100 shadow-lg border border-slate-800 text-xs font-mono space-y-2">
            <div className="flex items-center justify-between text-[10px] text-slate-400 border-b border-slate-800 pb-1.5">
              <span>{botUsername}</span>
              <span>Hari ini, 14:02 WIB</span>
            </div>

            {templatePreviewTab === "paid" && (
              <div className="space-y-1">
                <p className="font-bold text-emerald-400">
                  FACTQRIS GATEWAY — PEMBAYARAN LUNAS TERVERIFIKASI
                </p>
                <p>
                  Toko: <strong>{merchant.storeName}</strong>
                </p>
                <p>
                  Invoice ID: <span className="text-amber-300">INV20261108001</span>
                </p>
                <p>
                  Total Dana Masuk: <strong className="text-emerald-300">Rp 50.284</strong>
                </p>
                <p>
                  Kanal Pembayaran: <strong>QRIS BCA (Dinamis)</strong>
                </p>
                <p>Waktu Lunas: 08 Nov 2026, 14:02 WIB</p>
                <p>
                  Status: <strong className="text-emerald-400">LUNAS (MUTASI DIVERIFIKASI)</strong>
                </p>
              </div>
            )}

            {templatePreviewTab === "created" && (
              <div className="space-y-1">
                <p className="font-bold text-blue-400">FACTQRIS GATEWAY — TAGIHAN BARU TERBIT</p>
                <p>
                  Toko: <strong>{merchant.storeName}</strong>
                </p>
                <p>
                  Invoice ID: <span className="text-amber-300">INV20261108002</span>
                </p>
                <p>
                  Nominal Tagihan: <strong>Rp 100.125</strong>
                </p>
                <p>Kode Unik: Rp 125</p>
                <p>Pelanggan: Budi Santoso</p>
                <p>Batas Pembayaran: 08 Nov 2026, 14:17 WIB</p>
                <p>
                  Status: <span className="text-amber-400">Menunggu Pembayaran</span>
                </p>
              </div>
            )}

            {templatePreviewTab === "expired" && (
              <div className="space-y-1">
                <p className="font-bold text-slate-400">FACTQRIS GATEWAY — TAGIHAN KEDALUWARSA</p>
                <p>
                  Toko: <strong>{merchant.storeName}</strong>
                </p>
                <p>
                  Invoice ID: <span className="text-amber-300">INV20261108003</span>
                </p>
                <p>Nominal: Rp 75.000</p>
                <p className="text-slate-400">
                  Keterangan: Waktu pembayaran telah habis dan invoice otomatis dibatalkan.
                </p>
                <p>
                  Status: <strong>KEDALUWARSA</strong>
                </p>
              </div>
            )}

            {templatePreviewTab === "webhook" && (
              <div className="space-y-1">
                <p className="font-bold text-rose-400">
                  FACTQRIS GATEWAY — PERINGATAN KEGAGALAN WEBHOOK
                </p>
                <p>
                  Toko: <strong>{merchant.storeName}</strong>
                </p>
                <p>
                  Invoice Ref: <span className="text-amber-300">INV20261108004</span>
                </p>
                <p>Target: https://toko-anda.com/webhook</p>
                <p>Percobaan: Ke-3 dari 3</p>
                <p className="text-rose-300">Respon Error: 504 Gateway Timeout</p>
              </div>
            )}

            {templatePreviewTab === "offline" && (
              <div className="space-y-1">
                <p className="font-bold text-amber-400">
                  FACTQRIS GATEWAY — FORWARDER ANDROID OFFLINE
                </p>
                <p>
                  Toko: <strong>{merchant.storeName}</strong>
                </p>
                <p>
                  Perangkat: <strong>HP Forwarder Gudang</strong>
                </p>
                <p>Status: Tidak ada sinyal detak jantung selama 18 menit.</p>
                <p className="text-amber-300/80 text-[11px]">
                  Peringatan: Verifikasi mutasi otomatis terhambat jika perangkat forwarder mati.
                </p>
              </div>
            )}

            {templatePreviewTab === "daily" && (
              <div className="space-y-1">
                <p className="font-bold text-emerald-400">
                  FACTQRIS GATEWAY — REKAPITULASI TRANSAKSI HARIAN
                </p>
                <p>
                  Toko: <strong>{merchant.storeName}</strong>
                </p>
                <p>
                  Periode: <strong>08 November 2026</strong>
                </p>
                <p>
                  Omset Terverifikasi: <strong className="text-emerald-300">Rp 1.450.000</strong>
                </p>
                <p>
                  Total Transaksi Lunas: <strong>24 transaksi</strong>
                </p>
                <p>Tagihan Menunggu: 2</p>
                <p>
                  Tingkat Keberhasilan: <strong>92%</strong>
                </p>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* CARD 4: TELEGRAM DELIVERY LOGS */}
      <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
        <CardHeader className="flex flex-row items-center justify-between border-b border-slate-100 dark:border-slate-800/80 pb-4">
          <div>
            <CardTitle className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <History className="size-4 text-emerald-600 dark:text-emerald-400" />
              <span>Log Pengiriman Notifikasi Telegram</span>
            </CardTitle>
            <CardDescription className="text-xs text-slate-500">
              Riwayat pesan yang ditembakkan bot ke chat Telegram toko Anda.
            </CardDescription>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void logs.refetch()}
            className="h-8 text-xs text-slate-500 hover:text-slate-900 gap-1"
          >
            <RefreshCw className="size-3" />
            <span>Segarkan</span>
          </Button>
        </CardHeader>

        <CardContent className="p-0">
          {deliveryList.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Belum ada riwayat pengiriman notifikasi Telegram. Hubungkan bot dan kirim notifikasi
              uji untuk melihat log.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-slate-50/70 dark:bg-slate-800/40">
                  <TableRow className="border-b border-slate-200/80 dark:border-slate-800">
                    <TableHead className="text-xs font-semibold">Status</TableHead>
                    <TableHead className="text-xs font-semibold">Saluran</TableHead>
                    <TableHead className="text-xs font-semibold">Waktu Kirim</TableHead>
                    <TableHead className="text-xs font-semibold">Cuplikan Pesan</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-xs">
                  {deliveryList.map((log) => (
                    <TableRow
                      key={log.id}
                      className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30"
                    >
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[10px] font-mono",
                            log.status === "DELIVERED"
                              ? "border-emerald-500/30 text-emerald-600 bg-emerald-500/10"
                              : "border-rose-500/30 text-rose-600 bg-rose-500/10",
                          )}
                        >
                          {log.status === "DELIVERED" ? "Terkirim" : "Gagal"}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-slate-600 dark:text-slate-400">
                        {log.source}
                      </TableCell>
                      <TableCell className="text-slate-500 whitespace-nowrap">
                        {formatDateTime(log.createdAt)}
                      </TableCell>
                      <TableCell className="font-mono text-slate-600 dark:text-slate-300 max-w-sm truncate text-[11px]">
                        {log.message.replace(/<[^>]*>?/gm, "").slice(0, 90)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Modal: Confirm Disconnect Bot */}
      <Dialog open={isDisconnectOpen} onOpenChange={setIsDisconnectOpen}>
        <DialogContent className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold text-rose-600">
              Putuskan Bot Telegram?
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 mt-1">
              Anda tidak akan menerima notifikasi transaksi lunas atau peringatan otomatis di
              Telegram lagi sampai menghubungkan kembali.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="pt-3 flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsDisconnectOpen(false)}
              className="text-xs"
            >
              Batal
            </Button>
            <Button
              size="sm"
              onClick={() => disconnectMutation.mutate()}
              disabled={disconnectMutation.isPending}
              className="bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium"
            >
              {disconnectMutation.isPending ? "Memutuskan..." : "Ya, Putuskan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
