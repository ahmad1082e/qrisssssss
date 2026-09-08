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
        <h1 className="font-display text-2xl font-bold">QRIS & nominal unik</h1>
        <p className="text-sm text-muted-foreground">
          Tempel payload QRIS statis kamu, sistem akan membuat QR dinamis per invoice.
        </p>
      </div>

      {merchant?.hasQris && (
        <Alert>
          <CheckCircle2 className="size-4" />
          <AlertTitle>QRIS aktif</AlertTitle>
          <AlertDescription>
            Merchant terdaftar: <strong>{merchant.qrisMerchantName ?? "-"}</strong>
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="border-border/70">
          <CardHeader>
            <CardTitle className="font-display text-lg">Payload QRIS statis</CardTitle>
            <CardDescription>
              Scan QR cetak kamu dengan aplikasi pembaca QR, lalu salin teksnya (mulai dengan
              000201…).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Textarea
              rows={6}
              value={payload}
              onChange={(event) => setPayload(event.target.value)}
              placeholder="00020101021126650016COM.NOBUBANK.WWW..."
              className="font-mono text-xs"
            />
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={handlePreview}
                disabled={payload.trim().length < 30}
              >
                Pratinjau
              </Button>
              <Button
                onClick={() => payloadMutation.mutate(payload.trim())}
                disabled={payloadMutation.isPending || payload.trim().length < 30}
              >
                {payloadMutation.isPending ? "Menyimpan…" : "Simpan QRIS"}
              </Button>
            </div>
            <Alert>
              <Info className="size-4" />
              <AlertDescription className="text-xs">
                Payload disimpan terenkripsi di database dan hanya dipakai untuk membuat QR dinamis
                milik toko kamu sendiri.
              </AlertDescription>
            </Alert>
            {preview && (
              <div className="flex flex-col items-center gap-2 rounded-2xl border border-border/70 p-4">
                <QrisImage payload={preview} size={200} />
                <p className="text-xs text-muted-foreground">
                  Contoh QR dinamis untuk Rp 150.317
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="border-border/70">
          <CardHeader>
            <CardTitle className="font-display text-lg">Pengaturan toko</CardTitle>
            <CardDescription>Nama toko, biaya admin, dan masa berlaku invoice.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="storeName">Nama toko</Label>
              <Input
                id="storeName"
                value={storeName}
                onChange={(event) => setStoreName(event.target.value)}
              />
            </div>
            <div className="flex items-start justify-between gap-4 rounded-xl border border-border/70 p-4">
              <div>
                <p className="font-medium">Biaya admin nominal</p>
                <p className="text-xs text-muted-foreground">
                  Menambahkan biaya admin 3 digit acak agar pembayaran tidak tertukar.
                </p>
              </div>
              <Switch checked={uniqueCode} onCheckedChange={setUniqueCode} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ttl">Masa berlaku invoice (menit)</Label>
              <Input
                id="ttl"
                inputMode="numeric"
                value={ttl}
                onChange={(event) => setTtl(Number(event.target.value.replace(/[^\d]/g, "")) || 0)}
              />
            </div>
            <Button
              onClick={() => settingsMutation.mutate()}
              disabled={settingsMutation.isPending || storeName.trim().length < 2 || ttl < 3}
            >
              {settingsMutation.isPending ? "Menyimpan…" : "Simpan pengaturan"}
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
