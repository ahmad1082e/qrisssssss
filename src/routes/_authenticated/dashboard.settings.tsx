import { useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Hash,
  KeyRound,
  Laptop,
  Lock,
  LogOut,
  Palette,
  QrCode,
  RotateCcw,
  Save,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Store,
  UploadCloud,
  User,
  Webhook,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { getWorkspace, updateMerchantSettings } from "@/lib/dashboard.functions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard/settings")({
  head: () => ({
    meta: [
      { title: "Pengaturan & Branding — QRIS Joy Gateway" },
      { name: "description", content: "Kelola profil bisnis, preferensi QRIS, custom checkout branding, dan keamanan akun." },
    ],
  }),
  component: SettingsPage,
});

export type CheckoutBranding = {
  logoUrl: string;
  brandColor: string;
  checkoutHeadline: string;
  paymentDescription: string;
  footerText: string;
  supportContact: string;
};

const DEFAULT_BRANDING: CheckoutBranding = {
  logoUrl: "",
  brandColor: "#10B981",
  checkoutHeadline: "Selesaikan Pembayaran Anda",
  paymentDescription: "Transfer nominal tepat sesuai total tagihan agar pembayaran terverifikasi otomatis.",
  footerText: "Infrastruktur pembayaran diproses aman oleh QRIS Joy Gateway",
  supportContact: "Butuh bantuan? Hubungi WhatsApp Layanan Pelanggan Toko",
};

const PRESET_COLORS = [
  { name: "Emerald", hex: "#10B981" },
  { name: "Navy", hex: "#101828" },
  { name: "Royal Blue", hex: "#2563EB" },
  { name: "Indigo", hex: "#4F46E5" },
  { name: "Violet", hex: "#7C3AED" },
  { name: "Rose", hex: "#E11D48" },
  { name: "Amber", hex: "#D97706" },
];

function SettingsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const fetchWorkspace = useServerFn(getWorkspace);
  const saveSettings = useServerFn(updateMerchantSettings);

  const workspace = useQuery({
    queryKey: ["workspace"],
    queryFn: () => fetchWorkspace({}),
  });

  const [activeTab, setActiveTab] = useState<"general" | "branding">("general");

  // General Settings State
  const [storeName, setStoreName] = useState("");
  const [uniqueCode, setUniqueCode] = useState(true);
  const [ttl, setTtl] = useState(15);
  const [copiedId, setCopiedId] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [isResettingPassword, setIsResettingPassword] = useState(false);

  // Custom Checkout Branding State
  const [branding, setBranding] = useState<CheckoutBranding>(() => {
    if (typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem("qris_joy_checkout_branding");
        if (stored) return { ...DEFAULT_BRANDING, ...JSON.parse(stored) };
      } catch {
        // Fallback to default
      }
    }
    return DEFAULT_BRANDING;
  });

  const [previewDevice, setPreviewDevice] = useState<"desktop" | "mobile">("desktop");

  useEffect(() => {
    void supabase.auth.getUser().then(({ data }) => {
      setUserEmail(data.user?.email ?? null);
    });
  }, []);

  useEffect(() => {
    const merchant = workspace.data?.merchant;
    if (!merchant) return;
    setStoreName(merchant.storeName);
    setUniqueCode(merchant.uniqueCodeEnabled);
    setTtl(merchant.qrTtlMinutes);
  }, [workspace.data?.merchant]);

  const settingsMutation = useMutation({
    mutationFn: () =>
      saveSettings({
        data: {
          storeName: storeName.trim(),
          uniqueCodeEnabled: uniqueCode,
          ttlMinutes: ttl,
        },
      }),
    onSuccess: () => {
      toast.success("Pengaturan toko berhasil diperbarui");
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Gagal menyimpan pengaturan."),
  });

  function handleSaveBranding() {
    try {
      localStorage.setItem("qris_joy_checkout_branding", JSON.stringify(branding));
      toast.success("Konfigurasi checkout branding berhasil disimpan!", {
        description: "Halaman checkout pelanggan Anda sekarang menggunakan tema kustom ini.",
      });
    } catch {
      toast.error("Gagal menyimpan preferensi branding.");
    }
  }

  function handleResetBranding() {
    setBranding(DEFAULT_BRANDING);
    localStorage.removeItem("qris_joy_checkout_branding");
    toast.info("Tema checkout dikembalikan ke pengaturan default.");
  }

  async function handleResetPassword() {
    if (!userEmail) return;
    setIsResettingPassword(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(userEmail, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) throw error;
      toast.success("Tautan instruksi reset password telah dikirim ke email Anda.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal mengirim permintaan reset password.");
    } finally {
      setIsResettingPassword(false);
    }
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    void navigate({ to: "/auth" });
  }

  function handleCopyMerchantId(id: string) {
    void navigator.clipboard.writeText(id);
    setCopiedId(true);
    toast.success("Merchant ID disalin");
    setTimeout(() => setCopiedId(false), 2000);
  }

  if (workspace.isPending) {
    return (
      <div className="space-y-6 max-w-4xl">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-48 w-full rounded-xl" />
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>
    );
  }

  const merchant = workspace.data?.merchant;

  return (
    <div className="space-y-8 max-w-5xl">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Pengaturan &amp; Kustomisasi
        </h1>
        <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          Kelola profil usaha, parameter transaksi QRIS, tampilan checkout pelanggan, dan keamanan gateway.
        </p>
      </div>

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "general" | "branding")} className="w-full">
        <TabsList className="bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
          <TabsTrigger value="general" className="text-xs font-semibold px-4 py-2 gap-2">
            <Store className="size-3.5" />
            <span>Pengaturan Umum</span>
          </TabsTrigger>
          <TabsTrigger value="branding" className="text-xs font-semibold px-4 py-2 gap-2">
            <Palette className="size-3.5" />
            <span>Checkout Branding</span>
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: GENERAL SETTINGS */}
        <TabsContent value="general" className="space-y-6 mt-6">
          <div className="grid gap-6">
            {/* Identitas Bisnis */}
            <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
              <CardHeader className="pb-4 border-b border-slate-100 dark:border-slate-800/80">
                <div className="flex items-center gap-2">
                  <Store className="size-4.5 text-emerald-600 dark:text-emerald-400" />
                  <CardTitle className="text-base font-semibold">Identitas & Profil Toko</CardTitle>
                </div>
                <CardDescription className="text-xs">
                  Nama bisnis yang ditampilkan pada invoice pembayaran dan integrasi webhook.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 pt-5">
                <div className="grid gap-2">
                  <Label htmlFor="storeName" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Nama Toko / Merchant
                  </Label>
                  <Input
                    id="storeName"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    placeholder="Misal: Toko Digital Mandiri"
                    className="max-w-md text-sm"
                  />
                  <p className="text-[11px] text-slate-500">
                    Nama ini muncul sebagai identitas penerima tagihan pada halaman pembayaran pelanggan.
                  </p>
                </div>

                {merchant && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div>
                      <span className="text-slate-500">Merchant ID (UUID):</span>
                      <p className="font-mono text-slate-900 dark:text-slate-200 mt-0.5">{merchant.id}</p>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleCopyMerchantId(merchant.id)}
                      className="h-8 gap-1.5 text-xs self-start sm:self-auto"
                    >
                      {copiedId ? <Check className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                      <span>{copiedId ? "Tersalin" : "Salin ID"}</span>
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Preferensi QRIS & Verifikasi */}
            <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
              <CardHeader className="pb-4 border-b border-slate-100 dark:border-slate-800/80">
                <div className="flex items-center gap-2">
                  <Hash className="size-4.5 text-emerald-600 dark:text-emerald-400" />
                  <CardTitle className="text-base font-semibold">Parameter Transaksi QRIS</CardTitle>
                </div>
                <CardDescription className="text-xs">
                  Mekanisme pencocokan otomatis dan batas kedaluwarsa tagihan invoice.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6 pt-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Label htmlFor="uniqueCodeToggle" className="text-sm font-medium text-slate-900 dark:text-white cursor-pointer">
                        Kode Unik Otomatis (3 Digit)
                      </Label>
                      <Badge variant="outline" className="text-[10px] font-medium border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/5">
                        Rekomendasi
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-500 leading-relaxed max-w-xl">
                      Menambahkan nominal acak 1–999 perak pada tagihan (contoh: Rp 50.000 menjadi Rp 50.412) agar sistem mencocokkan pembayaran uang masuk secara instan tanpa tertukar dengan pelanggan lain.
                    </p>
                  </div>
                  <Switch
                    id="uniqueCodeToggle"
                    checked={uniqueCode}
                    onCheckedChange={setUniqueCode}
                  />
                </div>

                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2">
                  <Label htmlFor="ttlSelect" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Masa Berlaku Invoice (Batas Waktu Bayar)
                  </Label>
                  <div className="flex flex-wrap items-center gap-2 max-w-md">
                    {[5, 10, 15, 30, 60].map((mins) => (
                      <Button
                        key={mins}
                        type="button"
                        variant={ttl === mins ? "default" : "outline"}
                        size="sm"
                        onClick={() => setTtl(mins)}
                        className={ttl === mins ? "bg-slate-900 dark:bg-emerald-600 text-white" : ""}
                      >
                        {mins} Menit
                      </Button>
                    ))}
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Invoice yang melewati batas waktu ini akan otomatis diubah statusnya menjadi Kedaluwarsa (EXPIRED).
                  </p>
                </div>

                <div className="pt-2">
                  <Button
                    onClick={() => settingsMutation.mutate()}
                    disabled={settingsMutation.isPending || !storeName.trim()}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs h-9 gap-1.5"
                  >
                    <Save className="size-3.5" />
                    <span>{settingsMutation.isPending ? "Menyimpan..." : "Simpan Perubahan"}</span>
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* Keamanan & Sesi Akun */}
            <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
              <CardHeader className="pb-4 border-b border-slate-100 dark:border-slate-800/80">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="size-4.5 text-emerald-600 dark:text-emerald-400" />
                  <CardTitle className="text-base font-semibold">Keamanan & Sesi Autentikasi</CardTitle>
                </div>
                <CardDescription className="text-xs">
                  Informasi akun masuk, pengelolaan sandi, dan kontrol sesi merchant.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 pt-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs bg-slate-50 dark:bg-slate-800/50 p-3 rounded-lg border border-slate-200/70 dark:border-slate-800">
                  <div className="space-y-0.5">
                    <span className="text-slate-500">Email Akun Terdaftar:</span>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">{userEmail || "Memuat email..."}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/5">
                      Terautentikasi
                    </Badge>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleResetPassword}
                    disabled={isResettingPassword || !userEmail}
                    className="text-xs h-8.5 gap-1.5"
                  >
                    <Lock className="size-3.5" />
                    <span>{isResettingPassword ? "Mengirim..." : "Kirim Tautan Reset Password"}</span>
                  </Button>

                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleSignOut}
                    className="text-xs h-8.5 gap-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                  >
                    <LogOut className="size-3.5" />
                    <span>Keluar dari Semua Sesi</span>
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* TAB 2: CUSTOM CHECKOUT BRANDING */}
        <TabsContent value="branding" className="space-y-6 mt-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Form Settings (7 cols) */}
            <div className="lg:col-span-7 space-y-6">
              <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
                <CardHeader className="pb-4 border-b border-slate-100 dark:border-slate-800/80">
                  <div className="flex items-center gap-2">
                    <Palette className="size-4.5 text-emerald-600 dark:text-emerald-400" />
                    <CardTitle className="text-base font-semibold">Tampilan Halaman Bayar (Checkout)</CardTitle>
                  </div>
                  <CardDescription className="text-xs">
                    Sesuaikan warna tema, logo toko, teks instruksi, dan kontak bantuan untuk pelanggan Anda.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-5 pt-5 text-xs">
                  {/* Brand Color Selection */}
                  <div className="space-y-2">
                    <Label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Warna Utama Brand (Accent Color)
                    </Label>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {PRESET_COLORS.map((color) => {
                        const isSelected = branding.brandColor.toLowerCase() === color.hex.toLowerCase();
                        return (
                          <button
                            key={color.hex}
                            type="button"
                            onClick={() => setBranding((prev) => ({ ...prev, brandColor: color.hex }))}
                            className={cn(
                              "flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-all",
                              isSelected
                                ? "border-slate-900 dark:border-white ring-2 ring-slate-900/10 dark:ring-white/20 shadow-xs"
                                : "border-slate-200 dark:border-slate-700 hover:border-slate-300",
                            )}
                          >
                            <span
                              className="size-3.5 rounded-full border border-black/10 shrink-0"
                              style={{ backgroundColor: color.hex }}
                            />
                            <span>{color.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Logo URL */}
                  <div className="space-y-1.5">
                    <Label htmlFor="logoUrl" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      URL Logo Bisnis (Opsional)
                    </Label>
                    <Input
                      id="logoUrl"
                      type="url"
                      value={branding.logoUrl}
                      onChange={(e) => setBranding((prev) => ({ ...prev, logoUrl: e.target.value.trim() }))}
                      placeholder="https://toko-anda.com/logo.png"
                      className="h-9 text-xs font-mono"
                    />
                    <p className="text-[11px] text-slate-500">
                      Gunakan format PNG/SVG transparan dengan rasio aspek persegi atau horizontal.
                    </p>
                  </div>

                  {/* Headline */}
                  <div className="space-y-1.5">
                    <Label htmlFor="headline" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Judul Pembayaran (Headline)
                    </Label>
                    <Input
                      id="headline"
                      value={branding.checkoutHeadline}
                      onChange={(e) => setBranding((prev) => ({ ...prev, checkoutHeadline: e.target.value }))}
                      placeholder="Selesaikan Pembayaran Anda"
                      className="h-9 text-xs"
                    />
                  </div>

                  {/* Payment Description */}
                  <div className="space-y-1.5">
                    <Label htmlFor="desc" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Petunjuk Pembayaran Pelanggan
                    </Label>
                    <Input
                      id="desc"
                      value={branding.paymentDescription}
                      onChange={(e) => setBranding((prev) => ({ ...prev, paymentDescription: e.target.value }))}
                      placeholder="Transfer nominal tepat sesuai total tagihan agar pembayaran terverifikasi otomatis."
                      className="h-9 text-xs"
                    />
                  </div>

                  {/* Support Contact */}
                  <div className="space-y-1.5">
                    <Label htmlFor="contact" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Kontak Bantuan Toko
                    </Label>
                    <Input
                      id="contact"
                      value={branding.supportContact}
                      onChange={(e) => setBranding((prev) => ({ ...prev, supportContact: e.target.value }))}
                      placeholder="WhatsApp: 0812-3456-7890 · Email: cs@toko.com"
                      className="h-9 text-xs"
                    />
                  </div>

                  {/* Action Buttons */}
                  <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleResetBranding}
                      className="h-9 text-xs gap-1.5 border-slate-200 dark:border-slate-700"
                    >
                      <RotateCcw className="size-3.5" />
                      <span>Reset Tema</span>
                    </Button>

                    <Button
                      size="sm"
                      onClick={handleSaveBranding}
                      className="h-9 text-xs gap-1.5 font-medium text-white shadow-xs"
                      style={{ backgroundColor: branding.brandColor }}
                    >
                      <Save className="size-3.5" />
                      <span>Simpan Branding</span>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Live Preview Pane (5 cols) */}
            <div className="lg:col-span-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Sparkles className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Live Preview Checkout</span>
                </span>
                <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setPreviewDevice("desktop")}
                    className={cn(
                      "p-1.5 rounded-md text-xs transition-colors",
                      previewDevice === "desktop"
                        ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs font-semibold"
                        : "text-slate-500 hover:text-slate-900",
                    )}
                    title="Pratinjau Desktop"
                  >
                    <Laptop className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewDevice("mobile")}
                    className={cn(
                      "p-1.5 rounded-md text-xs transition-colors",
                      previewDevice === "mobile"
                        ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs font-semibold"
                        : "text-slate-500 hover:text-slate-900",
                    )}
                    title="Pratinjau Mobile"
                  >
                    <Smartphone className="size-3.5" />
                  </button>
                </div>
              </div>

              {/* Mockup Canvas */}
              <div
                className={cn(
                  "border border-slate-200 dark:border-slate-800 rounded-2xl bg-slate-50/60 dark:bg-slate-950 p-4 transition-all overflow-hidden",
                  previewDevice === "mobile" ? "max-w-[320px] mx-auto shadow-md" : "w-full",
                )}
              >
                {/* Simulated Header */}
                <div className="border-b border-slate-200 dark:border-slate-800 pb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    {branding.logoUrl ? (
                      <img
                        src={branding.logoUrl}
                        alt="Logo"
                        className="size-7 rounded-lg object-contain bg-white border border-slate-200"
                        onError={(e) => {
                          e.currentTarget.style.display = "none";
                        }}
                      />
                    ) : (
                      <div
                        className="size-7 rounded-lg grid place-items-center text-white text-xs font-bold shadow-2xs"
                        style={{ backgroundColor: branding.brandColor }}
                      >
                        <QrCode className="size-4" />
                      </div>
                    )}
                    <div>
                      <p className="font-bold text-xs text-slate-900 dark:text-white truncate max-w-[120px]">
                        {storeName || "Toko Anda"}
                      </p>
                      <span className="text-[9px] text-slate-500">QRIS Terverifikasi</span>
                    </div>
                  </div>
                  <span
                    className="text-[9px] font-semibold px-2 py-0.5 rounded-full text-white"
                    style={{ backgroundColor: branding.brandColor }}
                  >
                    Resmi
                  </span>
                </div>

                {/* Simulated Content */}
                <div className="py-4 space-y-3">
                  <div className="text-center space-y-1">
                    <p className="font-semibold text-xs text-slate-900 dark:text-white">
                      {branding.checkoutHeadline || "Selesaikan Pembayaran"}
                    </p>
                    <p className="text-[10px] text-slate-500 line-clamp-2 px-2">
                      {branding.paymentDescription}
                    </p>
                  </div>

                  {/* Simulated Amount */}
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 text-center space-y-1 shadow-2xs">
                    <span className="text-[9px] text-slate-400 font-medium uppercase tracking-wider">
                      Total Tagihan
                    </span>
                    <p
                      className="font-mono text-lg font-black"
                      style={{ color: branding.brandColor }}
                    >
                      Rp 50.412
                    </p>
                    <span className="inline-block text-[9px] text-slate-500 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded">
                      Termasuk kode unik +Rp 412
                    </span>
                  </div>

                  {/* Simulated QR Box */}
                  <div className="bg-white border border-slate-200 rounded-xl p-3 text-center max-w-[180px] mx-auto shadow-2xs">
                    <div className="size-28 mx-auto bg-slate-100 rounded-lg grid place-items-center text-slate-400 border border-dashed border-slate-300">
                      <QrCode className="size-16 text-slate-700" />
                    </div>
                    <p className="text-[9px] font-mono text-slate-600 font-semibold mt-1">
                      NMID: ID1020021992019
                    </p>
                  </div>

                  {/* Simulated Button */}
                  <button
                    type="button"
                    className="w-full py-2 rounded-xl text-white font-medium text-xs shadow-2xs"
                    style={{ backgroundColor: branding.brandColor }}
                  >
                    Salin Nominal Pas
                  </button>

                  {/* Simulated Footer */}
                  <div className="pt-2 text-center text-[9px] text-slate-400 space-y-0.5 border-t border-slate-200/60 dark:border-slate-800">
                    <p>{branding.supportContact}</p>
                    <p className="text-[8px] text-slate-400">{branding.footerText}</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
