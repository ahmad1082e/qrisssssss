import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Info } from "lucide-react";
import { toast } from "sonner";

import { QrisImage } from "@/components/QrisImage";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { getWorkspace, saveQrisPayload, updateMerchantSettings } from "@/lib/dashboard.functions";
import { buildDynamicQris } from "@/lib/qris";

export const Route = createFileRoute("/_authenticated/dashboard/qris")({
  component: QrisSettingsPage,
});

function QrisSettingsPage() {
  const queryClient = useQueryClient();
  const fetchWorkspace = useServerFn(getWorkspace);
  const savePayload = useServerFn(saveQrisPayload);
  const saveSettings = useServerFn(updateMerchantSettings);

  const workspace = useQuery({ queryKey: ["workspace"], queryFn: () => fetchWorkspace({}) });

  const [payload, setPayload] = useState("");
  const [storeName, setStoreName] = useState("");
  const [uniqueCode, setUniqueCode] = useState(true);
  const [ttl, setTtl] = useState(30);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    const merchant = workspace.data?.merchant;
    if (!merchant) return;
    setStoreName(merchant.storeName);
    setUniqueCode(merchant.uniqueCodeEnabled);
    setTtl(merchant.qrTtlMinutes);
  }, [workspace.data?.merchant]);

  const payloadMutation = useMutation({
    mutationFn: (value: string) => savePayload({ data: { payload: value } }),
    onSuccess: (result) => {
      toast.success(`QRIS tersimpan untuk ${result.merchantName ?? "merchant kamu"}`);
      setPayload("");
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Payload QRIS tidak valid."),
  });

  const settingsMutation = useMutation({
    mutationFn: () =>
      saveSettings({
        data: { storeName, uniqueCodeEnabled: uniqueCode, ttlMinutes: ttl },
      }),
    onSuccess: () => {
      toast.success("Pengaturan disimpan");
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Gagal menyimpan pengaturan."),
  });

  function handlePreview() {
    try {
      setPreview(buildDynamicQris(payload.trim(), 150317));
      toast.success("Payload valid — pratinjau dibuat");
    } catch (error) {
      setPreview(null);
      toast.error(error instanceof Error ? error.message : "Payload tidak bisa dibaca.");
    }
  }

  if (workspace.isPending) return <Skeleton className="h-64 w-full rounded-2xl" />;

  if (workspace.isError || !workspace.data) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Gagal memuat pengaturan QRIS</AlertTitle>
        <AlertDescription className="space-y-3">
          <p>{workspace.error instanceof Error ? workspace.error.message : "Terjadi kesalahan saat memuat data."}</p>
          <Button size="sm" variant="outline" onClick={() => void workspace.refetch()}>
            Coba lagi
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  const merchant = workspace.data.merchant;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight">
          Pengaturan QRIS Toko
        </h1>
        <p className="text-xs sm:text-sm text-muted-foreground mt-1">
          Tempel payload QRIS statis toko Anda untuk pembuatan QR dinamis per tagihan.
        </p>
      </div>

      {merchant?.hasQris && (
        <Alert className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200">
          <CheckCircle2 className="size-4" />
          <AlertTitle className="font-semibold text-sm">QRIS Toko Aktif</AlertTitle>
          <AlertDescription className="text-xs font-normal mt-0.5">
            Nama merchant terdaftar: <strong className="font-semibold">{merchant.qrisMerchantName ?? "-"}</strong>
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="rounded-2xl border border-border bg-card shadow-xs">
          <CardHeader className="border-b border-border/60 pb-5">
            <CardTitle className="text-base sm:text-lg font-bold text-foreground">Payload QRIS statis</CardTitle>
            <CardDescription className="text-xs sm:text-sm text-muted-foreground mt-1">
              Pindai QR cetak toko Anda dengan aplikasi QR scanner, lalu salin teks kodenya (diawali dengan 000201…).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 pt-5">
            <Textarea
              rows={6}
              value={payload}
              onChange={(event) => setPayload(event.target.value)}
              placeholder="00020101021126650016COM.NOBUBANK.WWW..."
              className="font-mono text-xs rounded-xl"
            />
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={handlePreview}
                disabled={payload.trim().length < 30}
                className="rounded-xl text-xs font-medium"
              >
                Pratinjau
              </Button>
              <Button
                onClick={() => payloadMutation.mutate(payload.trim())}
                disabled={payloadMutation.isPending || payload.trim().length < 30}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs shadow-xs transition-colors"
              >
                {payloadMutation.isPending ? "Menyimpan…" : "Simpan QRIS"}
              </Button>
            </div>
            <Alert className="rounded-xl border border-border bg-muted/40 text-muted-foreground">
              <Info className="size-4" />
              <AlertDescription className="text-xs">
                Payload disimpan terenkripsi di database dan hanya dipakai untuk membuat QR dinamis
                milik toko Anda sendiri.
              </AlertDescription>
            </Alert>
            {preview && (
              <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-background/50 p-5 shadow-xs">
                <QrisImage payload={preview} size={200} />
                <p className="text-xs font-mono text-muted-foreground">
                  Contoh QR dinamis untuk Rp 150.317
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-2xl border border-border bg-card shadow-xs">
          <CardHeader className="border-b border-border/60 pb-5">
            <CardTitle className="text-base sm:text-lg font-bold text-foreground">Pengaturan toko</CardTitle>
            <CardDescription className="text-xs sm:text-sm text-muted-foreground mt-1">Nama toko, nominal kode unik, dan masa berlaku invoice.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5 pt-5">
            <div className="space-y-1.5">
              <Label htmlFor="storeName" className="text-xs font-medium text-foreground">Nama toko</Label>
              <Input
                id="storeName"
                value={storeName}
                onChange={(event) => setStoreName(event.target.value)}
                className="h-10 rounded-xl text-sm"
              />
            </div>
            <div className="flex items-start justify-between gap-4 rounded-xl border border-border bg-background/50 p-4">
              <div>
                <p className="font-semibold text-foreground text-sm">Kode unik otomatis</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Menambahkan kode unik 3 digit acak agar pembayaran dapat diverifikasi otomatis.
                </p>
              </div>
              <Switch checked={uniqueCode} onCheckedChange={setUniqueCode} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ttl" className="text-xs font-medium text-foreground">Masa berlaku invoice (menit)</Label>
              <Input
                id="ttl"
                inputMode="numeric"
                value={ttl}
                onChange={(event) => setTtl(Number(event.target.value.replace(/[^\d]/g, "")) || 0)}
                className="h-10 rounded-xl font-mono text-sm"
              />
            </div>
            <Button
              onClick={() => settingsMutation.mutate()}
              disabled={settingsMutation.isPending || storeName.trim().length < 2 || ttl < 3}
              className="w-full h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-sm transition-colors shadow-xs"
            >
              {settingsMutation.isPending ? "Menyimpan…" : "Simpan pengaturan"}
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
