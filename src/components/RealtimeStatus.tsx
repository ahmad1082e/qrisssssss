import type { RealtimeStatus as RealtimeStatusValue } from "@/hooks/use-merchant-realtime";
import { cn } from "@/lib/utils";

/**
 * Indikator koneksi realtime tagihan. Saat putus, teksnya jujur:
 * data tetap diperbarui berkala lewat polling yang sudah ada.
 */
export function RealtimeStatus({ status }: { status: RealtimeStatusValue }) {
  const label =
    status === "connected"
      ? "Sinkronisasi realtime terhubung"
      : status === "connecting"
        ? "Sinkronisasi menyambung…"
        : "Sinkronisasi realtime terputus, data tetap diperbarui berkala";
  return (
    <span
      className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground"
      role="status"
      aria-label={label}
    >
      <span
        aria-hidden="true"
        className={cn(
          "size-2 shrink-0 rounded-full",
          status === "connected"
            ? "bg-success"
            : status === "connecting"
              ? "bg-warning"
              : "bg-destructive",
        )}
      />
      {label}
    </span>
  );
}
