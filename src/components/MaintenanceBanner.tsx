import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Megaphone, Wrench } from "lucide-react";

import { formatDateTime } from "@/lib/format";
import { getMaintenanceBanner } from "@/lib/ops.functions";
import { cn } from "@/lib/utils";

/**
 * Banner pengumuman/pemeliharaan global. Hanya tampil bila admin global
 * memasang pengumuman terjadwal/aktif di tabel system_maintenance;
 * tabel belum ada = tidak ada banner. Mode pemeliharaan memberi tahu
 * dengan jelas, tidak memutus pembayaran yang sedang berjalan.
 */
export function MaintenanceBanner() {
  const fetchBanner = useServerFn(getMaintenanceBanner);
  const banner = useQuery({
    queryKey: ["maintenance-banner"],
    queryFn: () => fetchBanner({}),
    refetchInterval: 60_000,
    staleTime: 30_000,
  });

  const record = banner.data?.record;
  if (!record) return null;
  const phase = banner.data?.phase;
  const isMaintenance = record.mode === "maintenance";
  const Icon = isMaintenance ? Wrench : Megaphone;

  return (
    <div
      role="status"
      className={cn(
        "border-b px-4 py-3",
        isMaintenance ? "border-warning/40 bg-warning/10" : "border-primary/30 bg-primary/10",
      )}
    >
      <div className="mx-auto flex max-w-7xl items-start gap-3">
        <Icon
          className={cn(
            "mt-0.5 size-4 shrink-0",
            isMaintenance ? "text-warning" : "text-primary-strong",
          )}
        />
        <div className="min-w-0 text-sm">
          <p className="font-semibold">
            {phase === "scheduled" ? "Terjadwal: " : ""}
            {record.title}
          </p>
          <p className="mt-0.5 text-muted-foreground">{record.message}</p>
          <p className="mt-1 text-xs text-muted-foreground tabular-nums">
            {record.services && <>Layanan terdampak: {record.services}. </>}
            {record.startsAt && <>Mulai {formatDateTime(record.startsAt)}. </>}
            {record.endsAt && <>Selesai {formatDateTime(record.endsAt)}. </>}
            {isMaintenance &&
              "Pembayaran yang sudah berjalan tetap diproses; pemberitahuan ini tidak memutus pembayaran sepihak."}
          </p>
        </div>
      </div>
    </div>
  );
}
