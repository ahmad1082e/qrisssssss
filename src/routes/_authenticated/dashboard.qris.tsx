import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertCircle,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Info,
  MapPin,
  QrCode,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";

import { QrisImage } from "@/components/QrisImage";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { getWorkspace, saveQrisPayload } from "@/lib/dashboard.functions";
import { formatIDR } from "@/lib/format";
import { buildDynamicQris, validateStaticQris } from "@/lib/qris";

export const Route = createFileRoute("/_authenticated/dashboard/qris")({
  head: () => ({
    meta: [
      { title: "QRIS Gateway Engine — FALYZX GATEWAY" },
      { name: "description", content: "Konfigurasi payload QRIS statis dan pengujian generator QR dinamis." },
    ],
  }),
  component: QrisEnginePage,
});

function QrisEnginePage() {
  const queryClient = useQueryClient();
  const fetchWorkspace = useServerFn(getWorkspace);
  const savePayload = useServerFn(saveQrisPayload);

  const workspace = useQuery({
    queryKey: ["workspace"],
    queryFn: () => fetchWorkspace({}),
  });

  const [inputPayload, setInputPayload] = useState("");
  const [testAmount, setTestAmount] = useState("25000");
  const [dynamicPreview, setDynamicPreview] = useState<string | null>(null);
  const [decodedInfo, setDecodedInfo] = useState<{
    merchantName: string | null;
    merchantCity: string | null;
    isStatic: boolean;
    currency: string | null;
  } | null>(null);

  const payloadMutation = useMutation({
    mutationFn: (value: string) => savePayload({ data: { payload: value } }),
    onSuccess: (result) => {
      toast.success(`QRIS tersimpan untuk ${result.merchantName ?? "toko Anda"}`);
      setInputPayload("");
      setDecodedInfo(null);
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Payload QRIS tidak valid."),
  });

  // Test dynamic QRIS generation with test amount
  function handleGenerateTestQr() {
    const raw = inputPayload.trim();
    if (!raw) {
      toast.error("Masukkan string payload QRIS terlebih dahulu.");
      return;
    }
    const num = Number(testAmount);
    if (!num || num < 100) {
      toast.error("Nominal minimal Rp 100.");
      return;
    }
    try {
      const info = validateStaticQris(raw);
      setDecodedInfo(info);
      const dynamic = buildDynamicQris(raw, num);
      setDynamicPreview(dynamic);
      toast.success("QRIS dinamis berhasil di-generate");
    } catch (err) {
      setDynamicPreview(null);
      toast.error(err instanceof Error ? err.message : "Gagal memproses payload QRIS.");
    }
  }

  if (workspace.isPending) {
    return (
      <div className="space-y-6 max-w-4xl">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-44 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  const merchant = workspace.data?.merchant;

  return (
    <div className="space-y-8 max-w-4xl">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          QRIS Gateway Engine
        </h1>
        <p className="mt-0.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          Ubah satu QRIS statis toko menjadi QRIS dinamis ber-nominal otomatis standar EMVCo Bank Indonesia.
        </p>
      </div>

      {/* Active QRIS Status Card */}
      <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
        <CardHeader className="border-b border-slate-100 dark:border-slate-800/80 pb-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <QrCode className="size-4.5 text-emerald-600 dark:text-emerald-400" />
              <CardTitle className="text-base font-semibold">Status QRIS Aktif</CardTitle>
            </div>
            <Badge
              variant="outline"
              className={
                merchant?.hasQris
                  ? "border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/5 text-xs"
                  : "border-amber-500/30 text-amber-600 dark:text-amber-400 bg-amber-500/5 text-xs"
              }
            >
              {merchant?.hasQris ? "Aktif & Siap Menerima Pembayaran" : "Belum Dikonfigurasi"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="pt-5 space-y-4 text-xs">
          {merchant?.hasQris ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
              <div className="space-y-0.5">
                <span className="text-slate-400">Nama Merchant (Tag 59):</span>
                <p className="font-semibold text-slate-900 dark:text-white text-sm">
                  {merchant.qrisMerchantName || "Toko Terverifikasi"}
                </p>
              </div>
              <div className="space-y-0.5">
                <span className="text-slate-400">Standar Protokol:</span>
                <p className="font-semibold text-slate-900 dark:text-white text-sm">
                  EMVCo QRIS / ASPI
                </p>
              </div>
              <div className="space-y-0.5">
                <span className="text-slate-400">Mata Uang:</span>
                <p className="font-semibold text-slate-900 dark:text-white text-sm">
                  IDR (Kode 360)
                </p>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-lg bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300">
              <p className="font-medium">QRIS statis belum tersimpan</p>
              <p className="text-[11px] mt-0.5 text-amber-700 dark:text-amber-400">
                Tempel string hasil scan QRIS toko Anda (BCA, DANA Bisnis, GoPay, OVO, atau ShopeePay) di bawah ini.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Input & Update QRIS Payload */}
      <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
        <CardHeader className="border-b border-slate-100 dark:border-slate-800/80 pb-4">
          <CardTitle className="text-base font-semibold">Konfigurasi Payload QRIS</CardTitle>
          <CardDescription className="text-xs text-slate-500">
            Tempel teks kode mentah EMVCo dari QRIS statis Anda (dimulai dengan angka <code className="font-mono">000201...</code>).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 pt-5 text-xs">
          <div className="space-y-1.5">
            <Label htmlFor="qrisInput" className="text-xs font-medium text-slate-700 dark:text-slate-300">
              String Payload QRIS
            </Label>
            <Textarea
              id="qrisInput"
              rows={4}
              value={inputPayload}
              onChange={(e) => setInputPayload(e.target.value)}
              placeholder="Contoh: 00020101021126570011ID.DANA.WWW011893600915380879125602098087912560303UMI51440014ID.CO.QRIS.WWW..."
              className="font-mono text-xs leading-relaxed"
            />
            <p className="text-[11px] text-slate-500">
              Tips: Anda bisa menggunakan aplikasi pembaca QR di smartphone untuk memindai gambar QRIS toko Anda, lalu salin teks hasilnya ke kolom ini.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            <Button
              onClick={() => payloadMutation.mutate(inputPayload.trim())}
              disabled={payloadMutation.isPending || !inputPayload.trim()}
              className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs h-9 gap-1.5"
            >
              <Save className="size-3.5" />
              <span>{payloadMutation.isPending ? "Memvalidasi..." : "Simpan QRIS Toko"}</span>
            </Button>

            <Button
              variant="outline"
              onClick={handleGenerateTestQr}
              disabled={!inputPayload.trim()}
              className="text-xs h-9 gap-1.5"
            >
              <Sparkles className="size-3.5 text-amber-500" />
              <span>Cek & Uji Coba Dinamis</span>
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Dynamic QRIS Test Simulator */}
      {dynamicPreview && (
        <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
          <CardHeader className="border-b border-slate-100 dark:border-slate-800/80 pb-4">
            <div className="flex items-center gap-2">
              <Sparkles className="size-4.5 text-emerald-600 dark:text-emerald-400" />
              <CardTitle className="text-base font-semibold">Hasil Generator QRIS Dinamis</CardTitle>
            </div>
            <CardDescription className="text-xs text-slate-500">
              Kode QR berikut siap di-scan dengan nominal yang terkunci secara otomatis.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-6">
            <div className="flex flex-col md:flex-row items-center gap-6">
              <div className="p-3 bg-white rounded-xl border border-slate-200 shadow-sm shrink-0">
                <QrisImage payload={dynamicPreview} size={220} />
              </div>

              <div className="space-y-3 flex-1 text-xs">
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Nama Merchant Terbaca:</span>
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {decodedInfo?.merchantName || "—"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Kota Merchant:</span>
                    <span className="text-slate-800 dark:text-slate-200">
                      {decodedInfo?.merchantCity || "—"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Nominal Terkunci:</span>
                    <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      {formatIDR(Number(testAmount))}
                    </span>
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="text-slate-500 text-[11px]">Payload Dinamis Hasil Inject:</span>
                  <div className="p-2.5 bg-slate-950 text-slate-300 font-mono text-[11px] rounded-lg break-all max-h-24 overflow-y-auto">
                    {dynamicPreview}
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      void navigator.clipboard.writeText(dynamicPreview);
                      toast.success("Payload disalin ke clipboard!");
                    }}
                    className="text-xs h-8 gap-1"
                  >
                    <Copy className="size-3" />
                    <span>Salin Payload</span>
                  </Button>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Educational Notice */}
      <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 space-y-1 leading-relaxed">
        <p className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
          <ShieldCheck className="size-4 text-emerald-600" />
          <span>Bagaimana Cara Kerja QRIS Dinamis?</span>
        </p>
        <p>
          Sistem FALYZX GATEWAY membaca tag EMVCo pada QRIS Anda, mengubah tag inisiasi (<code className="font-mono">01</code>) dari statis menjadi dinamis (<code className="font-mono">12</code>), menyisipkan nominal tagihan pada tag <code className="font-mono">54</code>, dan menghitung ulang checksum <code className="font-mono">CRC-16/CCITT</code> pada tag <code className="font-mono">63</code>. Hasilnya adalah QR resmi yang dapat discan oleh seluruh aplikasi m-banking dan e-wallet di Indonesia tanpa pembeli perlu mengetik nominal secara manual.
        </p>
      </div>
    </div>
  );
}
