import { useEffect, useRef, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertCircle,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Hash,
  Image as ImageIcon,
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
  Trash2,
  UploadCloud,
  User,
  Webhook,
  Wifi,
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
import { MerchantOverviewSection } from "@/components/MerchantOverviewSection";
import { SecurityCenter } from "@/components/SecurityCenter";
import { supabase } from "@/integrations/supabase/client";
import {
  getMerchantBrandingAction,
  getWorkspace,
  saveMerchantBrandingAction,
  updateMerchantSettings,
  uploadLogoAction,
} from "@/lib/dashboard.functions";
import { cn } from "@/lib/utils";
import { guidedErrorText } from "@/lib/user-error";

export const Route = createFileRoute("/_authenticated/dashboard/settings")({
  head: () => ({
    meta: [
      { title: "Pengaturan & Branding — FALYZX GATEWAY" },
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
  brandColor: "#007BFF",
  checkoutHeadline: "Selesaikan Pembayaran Anda",
  paymentDescription: "Transfer nominal tepat sesuai total tagihan agar pembayaran terverifikasi otomatis.",
  footerText: "Infrastruktur pembayaran diproses aman oleh FALYZX GATEWAY",
  supportContact: "Butuh bantuan? Hubungi WhatsApp Layanan Pelanggan Toko",
};

const PRESET_COLORS = [
  { name: "Emerald", hex: "#10B981" },
  { name: "Navy", hex: "#0A0F1D" },
  { name: "Royal Blue", hex: "#2563EB" },
  { name: "Indigo", hex: "#4F46E5" },
  { name: "Violet", hex: "#7C3AED" },
  { name: "Rose", hex: "#E11D48" },
  { name: "Amber", hex: "#D97706" },
  { name: "Slate", hex: "#334155" },
];

function SettingsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const fetchWorkspace = useServerFn(getWorkspace);
  const saveSettings = useServerFn(updateMerchantSettings);
  const fetchBranding = useServerFn(getMerchantBrandingAction);
  const saveBranding = useServerFn(saveMerchantBrandingAction);
  const uploadLogoFn = useServerFn(uploadLogoAction);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const workspace = useQuery({
    queryKey: ["workspace"],
    queryFn: () => fetchWorkspace({}),
  });

  const brandingQuery = useQuery({
    queryKey: ["merchant-branding"],
    queryFn: () => fetchBranding({}),
  });

  const [activeTab, setActiveTab] = useState<"ringkasan" | "toko" | "transaksi" | "keamanan" | "branding">("ringkasan");

  // General Settings State
  const [storeName, setStoreName] = useState("");
  const [uniqueCode, setUniqueCode] = useState(true);
  const [ttl, setTtl] = useState(15);
  const [copiedId, setCopiedId] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [isResettingPassword, setIsResettingPassword] = useState(false);

  // Custom Checkout Branding State
  const [branding, setBranding] = useState<CheckoutBranding>(DEFAULT_BRANDING);
  const [customColorInput, setCustomColorInput] = useState("#007BFF");
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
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

  // Load branding from Supabase backend
  useEffect(() => {
    if (brandingQuery.data?.branding) {
      setBranding(brandingQuery.data.branding);
      setCustomColorInput(brandingQuery.data.branding.brandColor);
    }
  }, [brandingQuery.data]);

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
      toast.error(guidedErrorText(error, "Pengaturan gagal disimpan")),
  });

  const saveBrandingMutation = useMutation({
    mutationFn: (newBranding: CheckoutBranding) =>
      saveBranding({
        data: {
          storeName: storeName.trim(),
          logoUrl: newBranding.logoUrl,
          brandColor: newBranding.brandColor,
          checkoutHeadline: newBranding.checkoutHeadline,
          paymentDescription: newBranding.paymentDescription,
          footerText: newBranding.footerText,
          supportContact: newBranding.supportContact,
        },
      }),
    onSuccess: (result) => {
      setBranding(result.branding);
      // Also cache locally for instant offline preview
      try {
        localStorage.setItem("falyzx_checkout_branding", JSON.stringify(result.branding));
      } catch {
        // ignore
      }
      toast.success("Branding checkout berhasil disimpan ke Supabase!", {
        description: "Halaman checkout pelanggan kamu sekarang menggunakan tema kustom ini.",
      });
      void queryClient.invalidateQueries({ queryKey: ["merchant-branding"] });
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
    },
    onError: (error) =>
      toast.error(guidedErrorText(error, "Branding gagal disimpan")),
  });

  async function handleLogoUpload(file: File) {
    // Validate file size (max 2MB)
    if (file.size > 2 * 1024 * 1024) {
      toast.error("Ukuran file terlalu besar. Maksimal 2 MB.");
      return;
    }

    // Validate MIME format
    const allowed = ["image/png", "image/jpeg", "image/svg+xml", "image/webp"];
    if (!allowed.includes(file.type)) {
      toast.error("Format gambar tidak didukung. Gunakan PNG, JPG/JPEG, SVG, atau WebP.");
      return;
    }

    setIsUploadingLogo(true);
    try {
      const reader = new FileReader();
      reader.onload = async (e) => {
        try {
          const base64 = e.target?.result as string;
          const res = await uploadLogoFn({
            data: {
              base64Data: base64,
              mimeType: file.type as "image/png" | "image/jpeg" | "image/svg+xml" | "image/webp",
            },
          });
          setBranding((prev) => ({ ...prev, logoUrl: res.publicUrl }));
          toast.success("Logo toko berhasil diunggah ke Supabase Storage!");
        } catch (uploadErr) {
          toast.error(
            uploadErr instanceof Error ? uploadErr.message : "Gagal mengunggah logo ke server.",
          );
        } finally {
          setIsUploadingLogo(false);
        }
      };
      reader.onerror = () => {
        toast.error("Gagal membaca file gambar.");
        setIsUploadingLogo(false);
      };
      reader.readAsDataURL(file);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal memproses file.");
      setIsUploadingLogo(false);
    }
  }

  function handleSaveBranding() {
    if (!storeName.trim()) {
      toast.error("Nama toko tidak boleh kosong.");
      return;
    }
    saveBrandingMutation.mutate(branding);
  }

  function handleResetBranding() {
    setBranding(DEFAULT_BRANDING);
    setCustomColorInput(DEFAULT_BRANDING.brandColor);
    saveBrandingMutation.mutate(DEFAULT_BRANDING);
    try {
      localStorage.removeItem("falyzx_checkout_branding");
    } catch {
      // ignore
    }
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
      toast.success("Tautan instruksi reset password telah dikirim ke email kamu.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal mengirim permintaan reset password.");
    } finally {
      setIsResettingPassword(false);
    }
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    queryClient.clear();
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
      <div className="space-y-6 max-w-4xl" role="status" aria-label="Memuat pengaturan">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-48 w-full rounded-xl" />
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>
    );
  }

  if (workspace.isError) {
    return (
      <div className="max-w-4xl rounded-lg border border-destructive/30 bg-destructive/10 p-6 text-center" role="alert">
        <p className="text-sm font-semibold">Pengaturan gagal dimuat</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {workspace.error instanceof Error ? workspace.error.message : "Coba lagi sebentar lagi."}
        </p>
        <Button size="sm" variant="outline" className="mt-3" onClick={() => void workspace.refetch()}>
          Coba lagi
        </Button>
      </div>
    );
  }

  const merchant = workspace.data?.merchant;

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground ">
          Pengaturan
        </h1>
        <p className="mt-1 text-xs sm:text-sm text-muted-foreground ">
          Atur toko kamu per bagian. Buka satu bagian, ubah, lalu simpan.
        </p>
      </div>

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as typeof activeTab)} className="w-full">
        <TabsList className="flex w-full justify-start overflow-x-auto scrollbar-none bg-muted p-1 rounded-lg sm:w-auto">
          <TabsTrigger value="ringkasan" className="text-xs font-semibold px-3 py-2 gap-1.5">
            <Store className="size-3.5" />
            <span>Ringkasan toko</span>
          </TabsTrigger>
          <TabsTrigger value="toko" className="text-xs font-semibold px-3 py-2 gap-1.5">
            <Store className="size-3.5" />
            <span>Toko</span>
          </TabsTrigger>
          <TabsTrigger value="transaksi" className="text-xs font-semibold px-3 py-2 gap-1.5">
            <Hash className="size-3.5" />
            <span>Transaksi</span>
          </TabsTrigger>
          <TabsTrigger value="keamanan" className="text-xs font-semibold px-3 py-2 gap-1.5">
            <ShieldCheck className="size-3.5" />
            <span>Keamanan</span>
          </TabsTrigger>
          <TabsTrigger value="branding" className="text-xs font-semibold px-3 py-2 gap-1.5">
            <Palette className="size-3.5" />
            <span>Tampilan bayar</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="ringkasan" className="mt-4">
          <MerchantOverviewSection />
        </TabsContent>

        <TabsContent value="toko" className="mt-4">
            {/* Identitas Bisnis */}
            <Card className="border-border  bg-card  shadow-xs">
              <CardHeader className="pb-4 border-b border-border ">
                <div className="flex items-center gap-2">
                  <Store className="size-4.5 text-primary-strong " />
                  <CardTitle className="text-base font-semibold">Identitas & Profil Toko</CardTitle>
                </div>
                <CardDescription className="text-xs">
                  Nama bisnis yang ditampilkan pada invoice pembayaran dan integrasi webhook.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 pt-5">
                <div className="grid gap-2">
                  <Label htmlFor="storeName" className="text-xs font-medium text-foreground ">
                    Nama Toko / Merchant
                  </Label>
                  <Input
                    id="storeName"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    placeholder="Misal: Toko Digital Mandiri"
                    className="max-w-md text-sm"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Nama ini muncul sebagai identitas penerima tagihan pada halaman pembayaran pelanggan.
                  </p>
                </div>

                <div>
                  <Button
                    onClick={() => settingsMutation.mutate()}
                    disabled={settingsMutation.isPending || !storeName.trim()}
                    className="bg-primary hover:bg-primary/90 text-primary-foreground font-medium text-xs h-9 gap-1.5"
                  >
                    <Save className="size-3.5" />
                    <span>{settingsMutation.isPending ? "Menyimpan..." : "Simpan perubahan"}</span>
                  </Button>
                </div>

                {merchant && (
                  <div className="pt-2 border-t border-border  flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div>
                      <span className="text-muted-foreground">Merchant ID (UUID):</span>
                      <p className="font-mono text-foreground  mt-0.5">{merchant.id}</p>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleCopyMerchantId(merchant.id)}
                      className="h-8 gap-1.5 text-xs self-start sm:self-auto"
                    >
                      {copiedId ? <Check className="size-3 text-success" /> : <Copy className="size-3" />}
                      <span>{copiedId ? "Tersalin" : "Salin ID"}</span>
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>

        </TabsContent>

        <TabsContent value="transaksi" className="mt-4">
            {/* Preferensi QRIS & Verifikasi */}
            <Card className="border-border  bg-card  shadow-xs">
              <CardHeader className="pb-4 border-b border-border ">
                <div className="flex items-center gap-2">
                  <Hash className="size-4.5 text-primary-strong " />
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
                      <Label htmlFor="uniqueCodeToggle" className="text-sm font-medium text-foreground  cursor-pointer">
                        Kode Unik Otomatis (3 Digit)
                      </Label>
                      <Badge variant="outline" className="text-[10px] font-medium border-success/30 text-success  bg-success/5">
                        Rekomendasi
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed max-w-xl">
                      Menambahkan nominal acak 1–999 perak pada tagihan (contoh: Rp 50.000 menjadi Rp 50.412) agar sistem mencocokkan pembayaran uang masuk secara instan tanpa tertukar dengan pelanggan lain.
                    </p>
                  </div>
                  <Switch
                    id="uniqueCodeToggle"
                    checked={uniqueCode}
                    onCheckedChange={setUniqueCode}
                  />
                </div>

                <div className="pt-4 border-t border-border  space-y-2">
                  <Label htmlFor="ttlSelect" className="text-xs font-medium text-foreground ">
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
                        className={ttl === mins ? "bg-primary text-primary-foreground" : ""}
                      >
                        {mins} Menit
                      </Button>
                    ))}
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Invoice yang melewati batas waktu ini akan otomatis diubah statusnya menjadi Kedaluwarsa (EXPIRED).
                  </p>
                </div>

                <div className="pt-2">
                  <Button
                    onClick={() => settingsMutation.mutate()}
                    disabled={settingsMutation.isPending || !storeName.trim()}
                    className="bg-primary hover:bg-primary/90 text-primary-foreground font-medium text-xs h-9 gap-1.5"
                  >
                    <Save className="size-3.5" />
                    <span>{settingsMutation.isPending ? "Menyimpan..." : "Simpan perubahan"}</span>
                  </Button>
                </div>
              </CardContent>
            </Card>

        </TabsContent>

        <TabsContent value="keamanan" className="mt-4">
            {/* Keamanan & Sesi Akun */}
            <Card className="border-border  bg-card  shadow-xs">
              <CardHeader className="pb-4 border-b border-border ">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="size-4.5 text-primary-strong " />
                  <CardTitle className="text-base font-semibold">Keamanan & Sesi Autentikasi</CardTitle>
                </div>
                <CardDescription className="text-xs">
                  Informasi akun masuk, pengelolaan sandi, dan kontrol sesi merchant.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 pt-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs bg-muted  p-3 rounded-lg border border-border ">
                  <div className="space-y-0.5">
                    <span className="text-muted-foreground">Email Akun Terdaftar:</span>
                    <p className="font-semibold text-foreground ">{userEmail || "Memuat email..."}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="border-success/30 text-success  bg-success/5">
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
                    className="text-xs h-8.5 gap-1.5 text-destructive  hover:bg-destructive/10 "
                  >
                    <LogOut className="size-3.5" />
                    <span>Keluar dari Semua Sesi</span>
                  </Button>
                </div>
              </CardContent>
            </Card>
          <div className="mt-4">
            <SecurityCenter />
          </div>
        </TabsContent>

        <TabsContent value="branding" className="space-y-6 mt-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Form Settings (7 cols) */}
            <div className="lg:col-span-7 space-y-6">
              <Card className="border-border  bg-card  shadow-xs">
                <CardHeader className="pb-4 border-b border-border ">
                  <div className="flex items-center gap-2">
                    <Palette className="size-4.5 text-primary-strong " />
                    <CardTitle className="text-base font-semibold">Tampilan Halaman Bayar (Checkout)</CardTitle>
                  </div>
                  <CardDescription className="text-xs">
                    Kustomisasi tampilan checkout pelanggan. Data tersimpan aman di Supabase Storage &amp; Database.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-5 pt-5 text-xs">
                  {/* Nama Bisnis */}
                  <div className="space-y-1.5">
                    <Label htmlFor="brandStoreName" className="text-xs font-medium text-foreground ">
                      Nama Bisnis / Toko
                    </Label>
                    <Input
                      id="brandStoreName"
                      value={storeName}
                      onChange={(e) => setStoreName(e.target.value)}
                      placeholder="Misal: FALYZX Digital Store"
                      className="h-9 text-xs"
                      maxLength={80}
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Nama ini ditampilkan pada header pembayaran dan invoice resmi pembeli.
                    </p>
                  </div>

                  {/* Logo Upload & URL */}
                  <div className="space-y-2">
                    <Label className="text-xs font-medium text-foreground ">
                      Logo Bisnis (Supabase Storage Bucket)
                    </Label>

                    {/* Hidden Native File Input */}
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/svg+xml,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleLogoUpload(file);
                        e.target.value = "";
                      }}
                    />

                    {branding.logoUrl ? (
                      <div className="p-3 rounded-xl border border-border  bg-muted/70  flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={branding.logoUrl}
                            alt="Logo Toko"
                            className="size-12 rounded-lg object-contain bg-card border border-border  shadow-2xs shrink-0"
                            onError={(e) => {
                              e.currentTarget.style.display = "none";
                            }}
                          />
                          <div className="min-w-0">
                            <span className="font-semibold text-foreground  truncate block text-xs">
                              Logo Toko Terpasang
                            </span>
                            <p className="text-[10px] text-muted-foreground truncate max-w-xs font-mono">
                              {branding.logoUrl}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => fileInputRef.current?.click()}
                            disabled={isUploadingLogo}
                            className="h-8 text-xs px-2.5"
                          >
                            Ganti
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setBranding((prev) => ({ ...prev, logoUrl: "" }))}
                            className="h-8 text-xs px-2 text-destructive hover:bg-destructive/10 "
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div
                        onClick={() => fileInputRef.current?.click()}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          const file = e.dataTransfer.files?.[0];
                          if (file) void handleLogoUpload(file);
                        }}
                        className="cursor-pointer border-2 border-dashed border-border  hover:border-success/30 rounded-xl p-5 flex flex-col items-center justify-center text-center transition-colors bg-muted/50 "
                      >
                        <UploadCloud className="size-7 text-muted-foreground mb-1.5" />
                        <span className="text-xs font-semibold text-foreground ">
                          {isUploadingLogo ? "Mengunggah Logo ke Supabase..." : "Klik untuk Unggah Logo"}
                        </span>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          Format PNG, JPG, SVG, atau WebP (Maksimal 2 MB).
                        </p>
                      </div>
                    )}

                    {/* Fallback input URL */}
                    <div className="pt-1 flex items-center gap-2">
                      <Input
                        type="url"
                        value={branding.logoUrl}
                        onChange={(e) => setBranding((prev) => ({ ...prev, logoUrl: e.target.value.trim() }))}
                        placeholder="Atau tempel URL gambar logo langsung..."
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                  </div>

                  {/* Brand Color Selection */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-medium text-foreground ">
                        Warna Utama Brand (Fintech Color)
                      </Label>
                      <span className="text-[11px] font-mono font-semibold text-muted-foreground ">
                        {branding.brandColor.toUpperCase()}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {PRESET_COLORS.map((color) => {
                        const isSelected = branding.brandColor.toLowerCase() === color.hex.toLowerCase();
                        return (
                          <button
                            key={color.hex}
                            type="button"
                            onClick={() => {
                              setBranding((prev) => ({ ...prev, brandColor: color.hex }));
                              setCustomColorInput(color.hex);
                            }}
                            className={cn(
                              "flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-all",
                              isSelected
                                ? "border-border  ring-2 ring-border  shadow-xs font-semibold"
                                : "border-border  hover:border-border",
                            )}
                          >
                            <span
                              className="size-3.5 rounded-full border border-border shrink-0"
                              style={{ backgroundColor: color.hex }}
                            />
                            <span>{color.name}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Custom Color Input with Native Picker */}
                    <div className="flex items-center gap-2 pt-1">
                      <div className="relative size-8 rounded-lg overflow-hidden border border-border  shrink-0 cursor-pointer">
                        <input
                          type="color"
                          value={customColorInput}
                          onChange={(e) => {
                            setCustomColorInput(e.target.value);
                            setBranding((prev) => ({ ...prev, brandColor: e.target.value }));
                          }}
                          className="absolute inset-0 size-full opacity-0 cursor-pointer"
                        />
                        <div className="size-full" style={{ backgroundColor: customColorInput }} />
                      </div>
                      <Input
                        value={customColorInput}
                        onChange={(e) => {
                          const val = e.target.value;
                          setCustomColorInput(val);
                          if (/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(val)) {
                            setBranding((prev) => ({ ...prev, brandColor: val }));
                          }
                        }}
                        placeholder="#007BFF"
                        maxLength={7}
                        className="h-8 text-xs font-mono w-28 uppercase"
                      />
                      <span className="text-[11px] text-muted-foreground">
                        Hex kustom untuk tombol &amp; aksen halaman bayar.
                      </span>
                    </div>
                  </div>

                  {/* Headline */}
                  <div className="space-y-1.5">
                    <Label htmlFor="headline" className="text-xs font-medium text-foreground ">
                      Judul Pembayaran (Headline)
                    </Label>
                    <Input
                      id="headline"
                      value={branding.checkoutHeadline}
                      onChange={(e) => setBranding((prev) => ({ ...prev, checkoutHeadline: e.target.value }))}
                      placeholder="Selesaikan Pembayaran Anda"
                      className="h-9 text-xs"
                      maxLength={120}
                    />
                  </div>

                  {/* Payment Description */}
                  <div className="space-y-1.5">
                    <Label htmlFor="desc" className="text-xs font-medium text-foreground ">
                      Petunjuk Pembayaran Pelanggan
                    </Label>
                    <Input
                      id="desc"
                      value={branding.paymentDescription}
                      onChange={(e) => setBranding((prev) => ({ ...prev, paymentDescription: e.target.value }))}
                      placeholder="Transfer nominal tepat sesuai total tagihan agar pembayaran terverifikasi otomatis."
                      className="h-9 text-xs"
                      maxLength={250}
                    />
                  </div>

                  {/* Support Contact */}
                  <div className="space-y-1.5">
                    <Label htmlFor="contact" className="text-xs font-medium text-foreground ">
                      Informasi Kontak Bantuan
                    </Label>
                    <Input
                      id="contact"
                      value={branding.supportContact}
                      onChange={(e) => setBranding((prev) => ({ ...prev, supportContact: e.target.value }))}
                      placeholder="WhatsApp: 0812-3456-7890 · Email: cs@toko.com"
                      className="h-9 text-xs"
                      maxLength={150}
                    />
                  </div>

                  {/* Footer Text */}
                  <div className="space-y-1.5">
                    <Label htmlFor="footerText" className="text-xs font-medium text-foreground ">
                      Catatan Footer
                    </Label>
                    <Input
                      id="footerText"
                      value={branding.footerText}
                      onChange={(e) => setBranding((prev) => ({ ...prev, footerText: e.target.value }))}
                      placeholder="Infrastruktur pembayaran diproses aman oleh FALYZX GATEWAY"
                      className="h-9 text-xs"
                      maxLength={200}
                    />
                  </div>

                  {/* Action Buttons */}
                  <div className="pt-4 border-t border-border  flex items-center justify-between gap-3">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleResetBranding}
                      disabled={saveBrandingMutation.isPending}
                      className="h-9 text-xs gap-1.5 border-border "
                    >
                      <RotateCcw className="size-3.5" />
                      <span>Reset Tema</span>
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      onClick={handleSaveBranding}
                      disabled={saveBrandingMutation.isPending || isUploadingLogo}
                      className="h-9 text-xs gap-1.5 font-medium text-white shadow-xs"
                      style={{ backgroundColor: branding.brandColor }}
                    >
                      <Save className="size-3.5" />
                      <span>
                        {saveBrandingMutation.isPending ? "Menyimpan ke Supabase..." : "Simpan Branding"}
                      </span>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Live Preview Pane (5 cols) */}
            <div className="lg:col-span-5 space-y-3 sticky top-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-foreground  flex items-center gap-1.5">
                  <Sparkles className="size-3.5 text-success " />
                  <span>Live Preview Checkout</span>
                </span>
                <div className="flex items-center gap-1 bg-muted  p-0.5 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setPreviewDevice("desktop")}
                    className={cn(
                      "p-1.5 rounded-md text-xs transition-colors",
                      previewDevice === "desktop"
                        ? "bg-card  text-foreground  shadow-2xs font-semibold"
                        : "text-muted-foreground hover:text-foreground",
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
                        ? "bg-card  text-foreground  shadow-2xs font-semibold"
                        : "text-muted-foreground hover:text-foreground",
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
                  "border border-border  rounded-2xl bg-card  shadow-sm transition-all overflow-hidden",
                  previewDevice === "mobile"
                    ? "max-w-[320px] mx-auto border-4 border-border  rounded-3xl"
                    : "w-full",
                )}
              >
                {/* Mobile Status Bar (Visible in Mobile Preview) */}
                {previewDevice === "mobile" && (
                  <div className="bg-navy text-white px-4 py-1.5 flex items-center justify-between text-[10px] font-mono">
                    <span>09:41</span>
                    <div className="size-3 rounded-full bg-navy mx-auto" />
                    <div className="flex items-center gap-1">
                      <Wifi className="size-3" />
                      <span>100%</span>
                    </div>
                  </div>
                )}

                <div className="p-4 space-y-4">
                  {/* Simulated Header */}
                  <div className="border-b border-border  pb-3 flex items-center justify-between">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {branding.logoUrl ? (
                        <img
                          src={branding.logoUrl}
                          alt="Logo"
                          className="size-8 rounded-lg object-contain bg-card border border-border shadow-2xs shrink-0"
                          onError={(e) => {
                            e.currentTarget.style.display = "none";
                          }}
                        />
                      ) : (
                        <div
                          className="size-8 rounded-lg grid place-items-center text-white text-xs font-bold shadow-2xs shrink-0"
                          style={{ backgroundColor: branding.brandColor }}
                        >
                          <QrCode className="size-4" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="font-bold text-xs text-foreground  truncate">
                            {storeName || "Toko Anda"}
                          </p>
                          <Badge
                            variant="outline"
                            className="px-1 py-0 text-[9px] border-success/30 text-success  bg-success/5 shrink-0"
                          >
                            Resmi
                          </Badge>
                        </div>
                        <span className="text-[10px] text-muted-foreground">QRIS Standar Nasional</span>
                      </div>
                    </div>
                    <span
                      className="text-[9px] font-semibold px-2 py-0.5 rounded-full text-white shrink-0"
                      style={{ backgroundColor: branding.brandColor }}
                    >
                      Menunggu Bayar
                    </span>
                  </div>

                  {/* Simulated Content */}
                  <div className="space-y-3">
                    <div className="text-center space-y-1">
                      <p className="font-semibold text-xs text-foreground ">
                        {branding.checkoutHeadline || "Selesaikan Pembayaran Anda"}
                      </p>
                      <p className="text-[10px] text-muted-foreground line-clamp-2 px-1">
                        {branding.paymentDescription}
                      </p>
                    </div>

                    {/* Simulated Amount Card */}
                    <div className="rounded-xl border border-border  bg-muted/70  p-3 text-center space-y-1 shadow-2xs">
                      <span className="text-[9px] text-muted-foreground font-medium uppercase tracking-wider block">
                        Total Tagihan Pas
                      </span>
                      <p
                        className="font-mono text-xl font-black tracking-tight"
                        style={{ color: branding.brandColor }}
                      >
                        Rp 50.412
                      </p>
                      <span className="inline-block text-[9px] text-muted-foreground bg-card  border border-border  px-2 py-0.5 rounded font-mono">
                        Pokok Rp 50.000 + Kode Unik Rp 412
                      </span>
                    </div>

                    {/* Simulated QR Box */}
                    <div className="bg-card border border-border rounded-xl p-3 text-center max-w-[190px] mx-auto shadow-2xs space-y-1.5">
                      <div className="flex items-center justify-between text-[8px] font-bold text-muted-foreground border-b border-border pb-1">
                        <span className="bg-destructive text-destructive-foreground px-1 rounded">QRIS</span>
                        <span>ASPI · GPN</span>
                      </div>
                      <div className="size-28 mx-auto bg-muted rounded-lg grid place-items-center text-muted-foreground border border-dashed border-border">
                        <QrCode className="size-16 text-foreground" />
                      </div>
                      <p className="text-[9px] font-mono text-muted-foreground font-semibold truncate">
                        {storeName || "Toko Anda"}
                      </p>
                    </div>

                    {/* Simulated Action Button */}
                    <button
                      type="button"
                      className="w-full py-2 rounded-xl text-white font-medium text-xs shadow-xs transition-opacity hover:opacity-90"
                      style={{ backgroundColor: branding.brandColor }}
                    >
                      Salin Nominal Pas (Rp 50.412)
                    </button>

                    {/* Simulated Footer */}
                    <div className="pt-2 text-center text-[9px] text-muted-foreground space-y-0.5 border-t border-border ">
                      {branding.supportContact && (
                        <p className="font-medium text-foreground ">
                          {branding.supportContact}
                        </p>
                      )}
                      <p className="text-[8px] text-muted-foreground">{branding.footerText}</p>
                    </div>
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
