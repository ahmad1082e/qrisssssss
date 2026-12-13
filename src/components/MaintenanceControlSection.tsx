import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Megaphone } from "lucide-react";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTime } from "@/lib/format";
import {
  clearMaintenanceAction,
  getMaintenanceAdminAction,
  saveMaintenanceAction,
} from "@/lib/ops.functions";
import { MAINTENANCE_MODE_LABELS, type MaintenanceMode } from "@/lib/ops-shared";

/**
 * Kontrol pengumuman/pemeliharaan global. Hanya admin global
 * (user_roles) yang melihat form ini dan server menolak selain admin.
 * Banner tampil di web/dashboard saat terjadwal/aktif; mode
 * pemeliharaan tidak memutus pembayaran berjalan.
 */
const selectClass =
  "h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground";

function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function MaintenanceControlSection() {
  const queryClient = useQueryClient();
  const fetchAdmin = useServerFn(getMaintenanceAdminAction);
  const runSave = useServerFn(saveMaintenanceAction);
  const runClear = useServerFn(clearMaintenanceAction);

  const admin = useQuery({
    queryKey: ["maintenance-admin"],
    queryFn: () => fetchAdmin({}),
  });

  const [mode, setMode] = useState<MaintenanceMode>("announcement");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [services, setServices] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");

  const record = admin.data?.state?.record ?? null;
  useEffect(() => {
    if (!record) return;
    setMode(record.mode);
    setTitle(record.title);
    setMessage(record.message);
    setServices(record.services);
    setStartsAt(toLocalInput(record.startsAt));
    setEndsAt(toLocalInput(record.endsAt));
    // Hanya isi form saat baris terakhir berubah.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [record?.id]);

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: ["maintenance-admin"] });
    void queryClient.invalidateQueries({ queryKey: ["maintenance-banner"] });
  }

  const saveMutation = useMutation({
    mutationFn: () =>
      runSave({
        data: {
          mode,
          title: title.trim(),
          message: message.trim(),
          services: services.trim(),
          startsAt: startsAt ? new Date(startsAt).toISOString() : null,
          endsAt: endsAt ? new Date(endsAt).toISOString() : null,
        },
      }),
    onSuccess: () => {
      toast.success("Pengumuman tersimpan dan banner diperbarui.");
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message || "Pengumuman gagal disimpan."),
  });

  const clearMutation = useMutation({
    mutationFn: () => runClear({}),
    onSuccess: () => {
      toast.success("Pengumuman dinonaktifkan. Banner tidak tampil lagi.");
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message || "Pengumuman gagal dinonaktifkan."),
  });

  if (admin.isPending) {
    return (
      <Card className="border-border bg-card shadow-xs">
        <CardContent
          className="space-y-2 p-4 sm:p-5"
          role="status"
          aria-label="Memuat kontrol pengumuman"
        >
          <Skeleton className="h-6 w-56" />
          <Skeleton className="h-24 w-full" />
        </CardContent>
      </Card>
    );
  }

  // Bukan admin global: bagian ini tidak ditampilkan sama sekali.
  if (!admin.data?.isAdmin) return null;

  const state = admin.data.state;

  return (
    <Card className="border-border bg-card shadow-xs">
      <CardHeader className="border-b border-border p-4 sm:p-5">
        <CardTitle className="flex items-center gap-2 text-base font-semibold">
          <Megaphone className="size-4 text-primary-strong" />
          Pengumuman dan pemeliharaan global
        </CardTitle>
        <CardDescription className="text-xs">
          Khusus admin global. Banner tampil di web dan dashboard saat terjadwal atau aktif. Mode
          pemeliharaan memberi tahu dengan jelas, tetapi tidak memutus pembayaran yang sedang
          berjalan dan tidak mengubah status tagihan.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 p-4 sm:p-5">
        {state && !state.available ? (
          <Alert>
            <AlertTitle>Tabel pengumuman belum ada</AlertTitle>
            <AlertDescription>
              Jalankan migration 20261213090000_ops_batch_c.sql di Supabase dulu. Selama tabel belum
              ada, tidak ada banner yang tampil dan form ini akan ditolak server.
            </AlertDescription>
          </Alert>
        ) : record ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge variant="outline">{MAINTENANCE_MODE_LABELS[record.mode]}</Badge>
            <Badge variant="outline" className="text-muted-foreground">
              {state?.phase === "active"
                ? "Aktif sekarang"
                : state?.phase === "scheduled"
                  ? "Terjadwal"
                  : state?.phase === "ended"
                    ? "Sudah selesai"
                    : "Tidak aktif"}
            </Badge>
            <span className="text-xs text-muted-foreground tabular-nums">
              Terakhir diubah {formatDateTime(record.updatedAt)}
            </span>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Belum ada pengumuman tercatat. Isi form di bawah untuk memasang banner.
          </p>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="maint-mode">Mode</Label>
            <select
              id="maint-mode"
              className={selectClass}
              value={mode}
              onChange={(e) => setMode(e.target.value as MaintenanceMode)}
            >
              <option value="announcement">Pengumuman saja</option>
              <option value="maintenance">Mode pemeliharaan</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="maint-services">Layanan terdampak</Label>
            <Input
              id="maint-services"
              value={services}
              onChange={(e) => setServices(e.target.value)}
              placeholder="Contoh: Dashboard, webhook"
              maxLength={300}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="maint-title">Judul</Label>
            <Input
              id="maint-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Pemeliharaan terjadwal malam ini"
              maxLength={160}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="maint-message">Isi pengumuman</Label>
            <Textarea
              id="maint-message"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Tulis apa yang berubah, kapan, dan apa yang perlu dilakukan merchant."
              maxLength={1000}
              rows={3}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="maint-start">Mulai (kosong = sekarang)</Label>
            <Input
              id="maint-start"
              type="datetime-local"
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="maint-end">Selesai (kosong = sampai dimatikan)</Label>
            <Input
              id="maint-end"
              type="datetime-local"
              value={endsAt}
              onChange={(e) => setEndsAt(e.target.value)}
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            disabled={
              saveMutation.isPending || title.trim().length < 3 || message.trim().length < 3
            }
            onClick={() => saveMutation.mutate()}
          >
            {saveMutation.isPending ? "Menyimpan..." : "Simpan dan tampilkan banner"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={clearMutation.isPending || !record?.isActive}
            onClick={() => clearMutation.mutate()}
          >
            {clearMutation.isPending ? "Menonaktifkan..." : "Nonaktifkan banner"}
          </Button>
        </div>
        <p className="text-[11px] text-muted-foreground">
          Setiap perubahan dicatat di audit log. Batas desain: banner ini pemberitahuan saja;
          pembuatan tagihan dan pembayaran berjalan tidak diblokir dari sini.
        </p>
      </CardContent>
    </Card>
  );
}
