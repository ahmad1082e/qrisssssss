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
        <h1 className="font-display text-3xl font-black text-slate-950 dark:text-white tracking-tight">
          QRIS & nominal unik
        </h1>
        <p className="text-sm font-bold text-slate-600 dark:text-slate-400">
          Tempel payload QRIS statis kamu, sistem akan membuat QR dinamis per invoice.
        </p>
      </div>

      {merchant?.hasQris && (
        <Alert className="border-3 border-slate-950 bg-emerald-400 text-slate-950 shadow-[4px_4px_0px_0px_#000]">
          <CheckCircle2 className="size-5 stroke-[3]" />
          <AlertTitle className="font-black uppercase">QRIS aktif</AlertTitle>
          <AlertDescription className="font-bold">
            Merchant terdaftar: <strong className="font-black">{merchant.qrisMerchantName ?? "-"}</strong>
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="neo-card border-3 border-slate-950 dark:border-emerald-500 shadow-[6px_6px_0px_0px_#000000] dark:shadow-[6px_6px_0px_0px_#10b981] bg-card">
          <CardHeader className="border-b-3 border-slate-950 dark:border-slate-800 pb-4">
            <CardTitle className="font-display text-xl font-black text-slate-950 dark:text-white">Payload QRIS statis</CardTitle>
            <CardDescription className="font-bold text-slate-600 dark:text-slate-400">
              Scan QR cetak kamu dengan aplikasi pembaca QR, lalu salin teksnya (mulai dengan
              000201…).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 pt-5">
            <Textarea
              rows={6}
              value={payload}
              onChange={(event) => setPayload(event.target.value)}
              placeholder="00020101021126650016COM.NOBUBANK.WWW..."
              className="neo-input font-mono text-xs font-semibold"
            />
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={handlePreview}
                disabled={payload.trim().length < 30}
                className="neo-btn"
              >
                Pratinjau
              </Button>
              <Button
                onClick={() => payloadMutation.mutate(payload.trim())}
                disabled={payloadMutation.isPending || payload.trim().length < 30}
                className="neo-btn-emerald"
              >
                {payloadMutation.isPending ? "Menyimpan…" : "Simpan QRIS"}
              </Button>
            </div>
            <Alert className="border-2 border-slate-950 bg-cyan-300 dark:bg-cyan-950 dark:text-cyan-200 text-slate-950 shadow-[3px_3px_0px_0px_#000]">
              <Info className="size-4 stroke-[3]" />
              <AlertDescription className="text-xs font-bold">
                Payload disimpan terenkripsi di database dan hanya dipakai untuk membuat QR dinamis
                milik toko kamu sendiri.
              </AlertDescription>
            </Alert>
            {preview && (
              <div className="flex flex-col items-center gap-3 rounded-2xl border-3 border-slate-950 dark:border-emerald-500 bg-background p-5 shadow-[4px_4px_0px_0px_#000]">
                <QrisImage payload={preview} size={200} />
                <p className="text-xs font-black uppercase text-slate-700 dark:text-slate-300">
                  Contoh QR dinamis untuk Rp 150.317
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="neo-card border-3 border-slate-950 dark:border-emerald-500 shadow-[6px_6px_0px_0px_#000000] dark:shadow-[6px_6px_0px_0px_#10b981] bg-card">
          <CardHeader className="border-b-3 border-slate-950 dark:border-slate-800 pb-4">
            <CardTitle className="font-display text-xl font-black text-slate-950 dark:text-white">Pengaturan toko</CardTitle>
            <CardDescription className="font-bold text-slate-600 dark:text-slate-400">Nama toko, biaya admin, dan masa berlaku invoice.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5 pt-5">
            <div className="space-y-2">
              <Label htmlFor="storeName" className="font-black text-xs uppercase text-slate-950 dark:text-slate-200">Nama toko</Label>
              <Input
                id="storeName"
                value={storeName}
                onChange={(event) => setStoreName(event.target.value)}
                className="neo-input font-bold"
              />
            </div>
            <div className="flex items-start justify-between gap-4 rounded-xl border-3 border-slate-950 dark:border-slate-800 bg-background p-4 shadow-[3px_3px_0px_0px_#000]">
              <div>
                <p className="font-black text-slate-950 dark:text-white text-sm">Biaya admin nominal</p>
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 mt-0.5">
                  Menambahkan biaya admin 3 digit acak agar pembayaran tidak tertukar.
                </p>
              </div>
              <Switch checked={uniqueCode} onCheckedChange={setUniqueCode} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ttl" className="font-black text-xs uppercase text-slate-950 dark:text-slate-200">Masa berlaku invoice (menit)</Label>
              <Input
                id="ttl"
                inputMode="numeric"
                value={ttl}
                onChange={(event) => setTtl(Number(event.target.value.replace(/[^\d]/g, "")) || 0)}
                className="neo-input font-mono font-bold"
              />
            </div>
            <Button
              onClick={() => settingsMutation.mutate()}
              disabled={settingsMutation.isPending || storeName.trim().length < 2 || ttl < 3}
              className="neo-btn-emerald w-full"
            >
              {settingsMutation.isPending ? "Menyimpan…" : "Simpan pengaturan"}
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
