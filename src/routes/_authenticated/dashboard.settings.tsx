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
  Lock,
  LogOut,
  Save,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Store,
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
import { supabase } from "@/integrations/supabase/client";
import { getWorkspace, updateMerchantSettings } from "@/lib/dashboard.functions";

export const Route = createFileRoute("/_authenticated/dashboard/settings")({
  head: () => ({
    meta: [
      { title: "Pengaturan Merchant — Factqris Gateway" },
      { name: "description", content: "Kelola profil bisnis, preferensi QRIS, dan keamanan akun." },
    ],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const fetchWorkspace = useServerFn(getWorkspace);
  const saveSettings = useServerFn(updateMerchantSettings);

  const workspace = useQuery({
    queryKey: ["workspace"],
    queryFn: () => fetchWorkspace({}),
  });

  const [storeName, setStoreName] = useState("");
  const [uniqueCode, setUniqueCode] = useState(true);
  const [ttl, setTtl] = useState(15);
  const [copiedId, setCopiedId] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [isResettingPassword, setIsResettingPassword] = useState(false);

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
    <div className="space-y-8 max-w-4xl">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Pengaturan Merchant
        </h1>
        <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          Konfigurasi identitas bisnis, parameter invoice QRIS, dan keamanan akun gateway Anda.
        </p>
      </div>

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
    </div>
  );
}
