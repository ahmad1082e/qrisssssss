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
      { title: "Bot Telegram — FALYZX GATEWAY" },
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
  const [section, setSection] = useState<"koneksi" | "notifikasi" | "riwayat">("koneksi");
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
      toast.success("Kode verifikasi 6-digit berhasil dikirimkan ke Telegram kamu!");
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
      toast.success(`Notifikasi uji coba terkirim (${res.latencyMs} ms)! Periksa Telegram kamu.`);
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
      <div className="space-y-6 max-w-5xl" role="status" aria-label="Memuat bot Telegram">
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-44 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  if (workspace.isError || telegram.isError || !workspace.data || !telegram.data) {
    return (
      <div className="max-w-5xl rounded-lg border border-destructive/30 bg-destructive/10 p-6 text-center" role="alert">
        <p className="text-sm font-semibold">Bot Telegram gagal dimuat</p>
        <p className="mt-1 text-xs text-muted-foreground">Coba lagi sebentar lagi.</p>
        <Button
          size="sm"
          variant="outline"
          className="mt-3"
          onClick={() => {
            void workspace.refetch();
            void telegram.refetch();
          }}
        >
          Coba lagi
        </Button>
      </div>
    );
  }

  const { merchant } = workspace.data;
  const { isConnected, chatId, linkToken, botUsername, hasCustomToken, canManage } = telegram.data;
  const deliveryList = logs.data ?? [];

  const telegramDeepLink = `https://t.me/${botUsername}?start=${linkToken}`;

  if (!canManage) {
    return (
      <div className="space-y-4 max-w-5xl">
        <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">Bot Telegram</h1>
        <p className="text-sm text-muted-foreground">
          Status: {isConnected ? "terhubung" : "belum terhubung"}. Token pairing dan pengaturan
          Telegram hanya bisa dilihat dan diubah pemilik atau admin toko.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border  pb-5">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground ">
              Bot Telegram
            </h1>
            <Badge
              variant="outline"
              className={cn(
                "text-[10px] font-semibold",
                isConnected
                  ? "border-success/30 text-success  bg-success/5"
                  : "border-warning/30 text-warning  bg-warning/5",
              )}
            >
              {isConnected ? "Terhubung" : "Belum Terhubung"}
            </Badge>
          </div>
          <p className="mt-0.5 text-xs sm:text-sm text-muted-foreground ">
            Notifikasi tagihan baru, pembayaran lunas, dan rekap harian ke Telegram kamu.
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
                <Play className="size-3 text-success" />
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
              <Activity className="size-3 text-muted-foreground " />
              <span>Kirim Rekap Harian</span>
            </Button>
          </div>
        )}
      </div>


      {/* Bagian: dibuka satu-satu */}
      <div className="flex gap-1 overflow-x-auto scrollbar-none rounded-lg bg-muted p-1" role="tablist" aria-label="Bagian bot Telegram">
        {(
          [
            { key: "koneksi", label: "Koneksi" },
            { key: "notifikasi", label: "Notifikasi" },
            { key: "riwayat", label: "Riwayat kiriman" },
          ] as const
        ).map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={section === t.key}
            onClick={() => setSection(t.key)}
            className={cn(
              "whitespace-nowrap rounded-md px-3 py-2 text-xs font-semibold transition-colors",
              section === t.key
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {section === "koneksi" && (
      <>
      {/* CARD 1: CONNECTION STATUS & PAIRING */}
      <Card className="border-border  bg-card  shadow-xs">
        <CardHeader className="border-b border-border  pb-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Send className="size-4.5 text-primary-strong " />
              <CardTitle className="text-base font-semibold">Status Koneksi Bot Telegram</CardTitle>
            </div>
            {isConnected && (
              <Badge
                variant="outline"
                className="font-mono text-[10px] text-success border-success/30 bg-success/5"
              >
                Chat ID: {chatId}
              </Badge>
            )}
          </div>
          <CardDescription className="text-xs text-muted-foreground">
            Hubungkan akun Telegram pribadi atau grup toko untuk penerimaan notifikasi otomatis.
          </CardDescription>
        </CardHeader>

        <CardContent className="pt-5 space-y-5 text-xs">
          {isConnected ? (
            /* Connected View */
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-success/10  border border-success/30  flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-lg bg-success/10  text-success  shrink-0">
                    <CheckCircle2 className="size-5" />
                  </div>
                  <div>
                    <p className="font-semibold text-foreground  text-sm">
                      Bot Telegram Aktif & Terverifikasi
                    </p>
                    <p className="text-xs text-muted-foreground  mt-0.5">
                      Notifikasi transaksi toko <strong>{merchant.storeName}</strong> dikirimkan ke
                      Chat ID: <code className="font-mono">{chatId}</code>
                    </p>
                    {hasCustomToken && (
                      <p className="text-[11px] text-success  mt-1">
                        Mode: Menggunakan Custom Bot Token Merchant
                      </p>
                    )}
                  </div>
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsDisconnectOpen(true)}
                  className="text-xs h-8 text-destructive hover:text-destructive border-destructive/30 hover:bg-destructive/10  shrink-0"
                >
                  <Trash2 className="size-3.5 mr-1" />
                  <span>Putuskan Bot</span>
                </Button>
              </div>

              <div className="p-3.5 rounded-lg bg-muted  border border-border  text-muted-foreground  text-[11px] leading-relaxed">
                Tip: kamu dapat menambahkan bot ke grup Telegram staf atau bagian keuangan kamu,
                kemudian masukkan Chat ID grup (biasanya diawali tanda minus seperti{" "}
                <code>-100...</code>) agar seluruh tim dapat memantau pembayaran masuk secara
                bersamaan.
              </div>
            </div>
          ) : (
            /* Disconnected / Pairing View */
            <div className="space-y-6">
              {/* Method A: Deep link 1-Click Pairing */}
              <div className="p-4 rounded-xl border border-border  bg-muted/70  space-y-3">
                <div className="flex items-center justify-between">
                  <p className="font-semibold text-foreground  flex items-center gap-2">
                    <Zap className="size-4 text-primary-strong" />
                    <span>Metode 1: Hubungkan Otomatis via Tautan Telegram</span>
                  </p>
                  <Badge variant="outline" className="text-[10px] text-success">
                    Direkomendasikan
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Buka bot resmi di Telegram melalui tautan pairing di bawah. Bot akan otomatis
                  mendeteksi token kamu dan mengaktifkan notifikasi.
                </p>

                <div className="flex flex-col sm:flex-row items-center gap-2 pt-1">
                  <Button
                    asChild
                    size="sm"
                    className="bg-primary hover:bg-primary/90 text-primary-foreground text-xs h-9 gap-1.5 w-full sm:w-auto font-medium"
                  >
                    <a href={telegramDeepLink} target="_blank" rel="noopener noreferrer">
                      <span>Buka @{botUsername} di Telegram</span>
                      <ExternalLink className="size-3.5" />
                    </a>
                  </Button>

                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-mono">
                    <span>Token Pairing:</span>
                    <code className="bg-card  px-2 py-1 rounded border border-border ">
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
                      className="p-1 hover:text-foreground"
                    >
                      {copiedToken ? (
                        <Check className="size-3.5 text-success" />
                      ) : (
                        <Copy className="size-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* Method B: Manual Chat ID & 6-Digit Code Verification */}
              <div className="p-4 rounded-xl border border-border  bg-card  space-y-3">
                <p className="font-semibold text-foreground  flex items-center gap-2">
                  <ShieldCheck className="size-4 text-muted-foreground " />
                  <span>Metode 2: Verifikasi Kepemilikan Chat Manual (Kode 6-Digit)</span>
                </p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Masukkan ID Chat pengguna atau ID grup Telegram kamu. Server akan mengirimkan kode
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
                    <p className="text-[10px] text-muted-foreground">
                      Dapatkan ID chat kamu lewat bot <code>@userinfobot</code> di Telegram.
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
                      placeholder="Kosongkan jika memakai bot sistem FALYZX"
                      className="h-9 font-mono text-xs"
                    />
                    <p className="text-[10px] text-muted-foreground">
                      Jika ingin memakai bot brand toko kamu sendiri dari <code>@BotFather</code>.
                    </p>
                  </div>

                  {!isVerifying ? (
                    <div className="flex gap-2 pt-1">
                      <Button
                        size="sm"
                        onClick={() => requestVerificationMutation.mutate()}
                        disabled={requestVerificationMutation.isPending || !inputChatId.trim()}
                        className="bg-primary hover:bg-primary/90 text-primary-foreground text-xs h-8.5 gap-1.5"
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
                    <div className="p-3 rounded-lg bg-success/10  border border-success/30  space-y-2">
                      <Label
                        htmlFor="code"
                        className="text-xs font-semibold text-success "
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
                          className="h-9 font-mono font-bold tracking-widest text-center text-sm w-32 bg-card "
                        />
                        <Button
                          size="sm"
                          onClick={() => verifyCodeMutation.mutate()}
                          disabled={verifyCodeMutation.isPending || verificationCode.length !== 6}
                          className="bg-primary hover:bg-primary/90 text-primary-foreground text-xs h-9 px-4"
                        >
                          {verifyCodeMutation.isPending
                            ? "Memverifikasi..."
                            : "Verifikasi & Simpan"}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setIsVerifying(false)}
                          className="text-xs h-9 text-muted-foreground"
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

      </>
      )}

      {section === "notifikasi" && (
      <div className="space-y-6">
      {/* CARD 2: NOTIFICATION PREFERENCES */}
      <Card className="border-border  bg-card  shadow-xs">
        <CardHeader className="border-b border-border  pb-4">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-sm font-semibold text-foreground  flex items-center gap-2">
                <Bell className="size-4 text-primary-strong " />
                <span>Preferensi Notifikasi Event</span>
              </CardTitle>
              <CardDescription className="text-xs text-muted-foreground">
                Tentukan event mana saja yang memicu pengiriman pesan ke Telegram toko.
              </CardDescription>
            </div>

            <Button
              size="sm"
              onClick={() => updatePrefsMutation.mutate()}
              disabled={updatePrefsMutation.isPending}
              className="bg-primary hover:bg-primary/90 text-primary-foreground text-xs h-8 px-3"
            >
              {updatePrefsMutation.isPending ? "Menyimpan..." : "Simpan Preferensi"}
            </Button>
          </div>
        </CardHeader>

        <CardContent className="pt-4 divide-y divide-border  text-xs">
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
              desc: "Peringatan darurat saat server toko kamu gagal merespons webhook (bukan 200 OK).",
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
                  <p className="font-semibold text-foreground ">{item.label}</p>
                  <Badge variant="outline" className="text-[9px] text-muted-foreground font-normal">
                    {item.badge}
                  </Badge>
                </div>
                <p className="text-[11px] text-muted-foreground">{item.desc}</p>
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
      <Card className="border-border  bg-card  shadow-xs">
        <CardHeader className="border-b border-border  pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle className="text-sm font-semibold text-foreground  flex items-center gap-2">
                <MessageSquare className="size-4 text-primary-strong " />
                <span>Pratinjau Format Pesan Telegram</span>
              </CardTitle>
              <CardDescription className="text-xs text-muted-foreground">
                Format pesan bersih dengan standar fintech profesional tanpa karakter emoji.
              </CardDescription>
            </div>

            {/* Template Selector Pills */}
            <div className="flex items-center gap-1 bg-muted  p-0.5 rounded-lg text-[10px] overflow-x-auto scrollbar-none">
              {(
                [
                  { key: "paid", label: "Berhasil" },
                  { key: "created", label: "Baru" },
                  { key: "expired", label: "Kedaluwarsa" },
                  { key: "webhook", label: "Webhook Gagal" },
                  { key: "offline", label: "Perangkat Offline" },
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
                      ? "bg-card  text-foreground  shadow-xs font-semibold"
                      : "text-muted-foreground  hover:text-foreground",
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
          <div className="max-w-md mx-auto p-4 rounded-lg bg-muted text-foreground border border-border text-xs font-mono space-y-2">
            <div className="flex items-center justify-between text-[10px] text-muted-foreground border-b border-border pb-1.5">
              <span>{botUsername}</span>
              <span>Hari ini, 14:02 WIB</span>
            </div>

            {templatePreviewTab === "paid" && (
              <div className="space-y-1">
                <p className="font-bold text-success">
                  FALYZX GATEWAY — PEMBAYARAN LUNAS TERVERIFIKASI
                </p>
                <p>
                  Toko: <strong>{merchant.storeName}</strong>
                </p>
                <p>
                  Invoice ID: <span className="text-warning">INV20261108001</span>
                </p>
                <p>
                  Total Dana Masuk: <strong className="text-success">Rp 50.284</strong>
                </p>
                <p>
                  Kanal Pembayaran: <strong>QRIS BCA (Dinamis)</strong>
                </p>
                <p>Waktu Lunas: 08 Nov 2026, 14:02 WIB</p>
                <p>
                  Status: <strong className="text-success">LUNAS (MUTASI DIVERIFIKASI)</strong>
                </p>
              </div>
            )}

            {templatePreviewTab === "created" && (
              <div className="space-y-1">
                <p className="font-bold text-primary-strong">FALYZX GATEWAY — TAGIHAN BARU TERBIT</p>
                <p>
                  Toko: <strong>{merchant.storeName}</strong>
                </p>
                <p>
                  Invoice ID: <span className="text-warning">INV20261108002</span>
                </p>
                <p>
                  Nominal Tagihan: <strong>Rp 100.125</strong>
                </p>
                <p>Kode Unik: Rp 125</p>
                <p>Pelanggan: Budi Santoso</p>
                <p>Batas Pembayaran: 08 Nov 2026, 14:17 WIB</p>
                <p>
                  Status: <span className="text-warning">Menunggu Pembayaran</span>
                </p>
              </div>
            )}

            {templatePreviewTab === "expired" && (
              <div className="space-y-1">
                <p className="font-bold text-muted-foreground">FALYZX GATEWAY — TAGIHAN KEDALUWARSA</p>
                <p>
                  Toko: <strong>{merchant.storeName}</strong>
                </p>
                <p>
                  Invoice ID: <span className="text-warning">INV20261108003</span>
                </p>
                <p>Nominal: Rp 75.000</p>
                <p className="text-muted-foreground">
                  Keterangan: Waktu pembayaran telah habis dan invoice otomatis dibatalkan.
                </p>
                <p>
                  Status: <strong>KEDALUWARSA</strong>
                </p>
              </div>
            )}

            {templatePreviewTab === "webhook" && (
              <div className="space-y-1">
                <p className="font-bold text-destructive">
                  FALYZX GATEWAY — PERINGATAN KEGAGALAN WEBHOOK
                </p>
                <p>
                  Toko: <strong>{merchant.storeName}</strong>
                </p>
                <p>
                  Invoice Ref: <span className="text-warning">INV20261108004</span>
                </p>
                <p>Target: https://toko-anda.com/webhook</p>
                <p>Percobaan: Ke-3 dari 3</p>
                <p className="text-destructive">Respon Error: 504 Gateway Timeout</p>
              </div>
            )}

            {templatePreviewTab === "offline" && (
              <div className="space-y-1">
                <p className="font-bold text-warning">
                  FALYZX GATEWAY — FORWARDER ANDROID OFFLINE
                </p>
                <p>
                  Toko: <strong>{merchant.storeName}</strong>
                </p>
                <p>
                  Perangkat: <strong>HP Forwarder Gudang</strong>
                </p>
                <p>Status: Tidak ada sinyal detak jantung selama 18 menit.</p>
                <p className="text-warning text-[11px]">
                  Peringatan: Verifikasi mutasi otomatis terhambat jika perangkat forwarder mati.
                </p>
              </div>
            )}

            {templatePreviewTab === "daily" && (
              <div className="space-y-1">
                <p className="font-bold text-success">
                  FALYZX GATEWAY — REKAPITULASI TRANSAKSI HARIAN
                </p>
                <p>
                  Toko: <strong>{merchant.storeName}</strong>
                </p>
                <p>
                  Periode: <strong>08 November 2026</strong>
                </p>
                <p>
                  Omset Terverifikasi: <strong className="text-success">Rp 1.450.000</strong>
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

      </div>
      )}

      {section === "riwayat" && (
      <>
      {/* CARD 4: TELEGRAM DELIVERY LOGS */}
      <Card className="border-border  bg-card  shadow-xs">
        <CardHeader className="flex flex-row items-center justify-between border-b border-border  pb-4">
          <div>
            <CardTitle className="text-sm font-semibold text-foreground  flex items-center gap-2">
              <History className="size-4 text-primary-strong " />
              <span>Riwayat kiriman</span>
            </CardTitle>
            <CardDescription className="text-xs text-muted-foreground">
              Pesan yang sudah dikirim bot ke Telegram kamu.
            </CardDescription>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void logs.refetch()}
            className="h-8 text-xs text-muted-foreground hover:text-foreground gap-1"
          >
            <RefreshCw className="size-3" />
            <span>Segarkan</span>
          </Button>
        </CardHeader>

        <CardContent className="p-0">
          {logs.isPending ? (
            <div className="space-y-2 p-4" role="status" aria-label="Memuat riwayat kiriman">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          ) : logs.isError ? (
            <div className="p-8 text-center" role="alert">
              <p className="text-sm font-semibold">Riwayat kiriman gagal dimuat</p>
              <Button size="sm" variant="outline" className="mt-3" onClick={() => void logs.refetch()}>
                Coba lagi
              </Button>
            </div>
          ) : deliveryList.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground">
              Belum ada kiriman. Hubungkan bot, lalu kirim notifikasi uji.
            </div>
          ) : (
            <>
            <ul className="divide-y divide-border md:hidden">
              {deliveryList.map((log) => (
                <li key={log.id} className="px-4 py-3 text-xs">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-medium">{log.source || "Telegram"}</span>
                    <span className="text-muted-foreground">{formatDateTime(log.createdAt)}</span>
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground">{log.message.replace(/<[^>]*>?/gm, "").slice(0, 90)}</p>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto md:block">
              <Table>
                <TableHeader className="bg-muted/70 ">
                  <TableRow className="border-b border-border ">
                    <TableHead className="text-xs font-semibold">Status</TableHead>
                    <TableHead className="text-xs font-semibold">Saluran</TableHead>
                    <TableHead className="text-xs font-semibold">Waktu Kirim</TableHead>
                    <TableHead className="text-xs font-semibold">Cuplikan Pesan</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-y divide-border  text-xs">
                  {deliveryList.map((log) => (
                    <TableRow
                      key={log.id}
                      className="hover:bg-muted/50 "
                    >
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[10px] font-mono",
                            log.status === "DELIVERED"
                              ? "border-success/30 text-success bg-success/10"
                              : "border-destructive/30 text-destructive bg-destructive/10",
                          )}
                        >
                          {log.status === "DELIVERED" ? "Terkirim" : "Gagal"}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-muted-foreground ">
                        {log.source}
                      </TableCell>
                      <TableCell className="text-muted-foreground whitespace-nowrap">
                        {formatDateTime(log.createdAt)}
                      </TableCell>
                      <TableCell className="font-mono text-muted-foreground  max-w-sm truncate text-[11px]">
                        {log.message.replace(/<[^>]*>?/gm, "").slice(0, 90)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            </>
          )}
        </CardContent>
      </Card>

      </>
      )}

      {/* Modal: Confirm Disconnect Bot */}
      <Dialog open={isDisconnectOpen} onOpenChange={setIsDisconnectOpen}>
        <DialogContent className="rounded-xl border border-border  bg-card  sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold text-destructive">
              Putuskan Bot Telegram?
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground mt-1">
              kamu tidak akan menerima notifikasi transaksi lunas atau peringatan otomatis di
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
              className="bg-destructive hover:bg-destructive/10 text-destructive-foreground text-xs font-medium"
            >
              {disconnectMutation.isPending ? "Memutuskan..." : "Ya, Putuskan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
