/**
 * Riwayat status sungguhan: hasil probe berkala (cron 5 menit di server,
 * scripts/falyzx-status-probe.mjs) dicatat satu baris JSON per pengecekan ke
 * file tahan-restart di luar folder aplikasi. Modul ini hanya berisi logika
 * murni parsing + ringkasan supaya bisa dites; pembacaan file ada di
 * monitoring.server.ts. Tanpa data tercatat, ringkasan null dan halaman
 * /status tetap menampilkan "Belum ada data riwayat".
 */

export type HistoryServiceStatus =
  | "OPERATIONAL"
  | "DEGRADED"
  | "PARTIAL_OUTAGE"
  | "MAJOR_OUTAGE"
  | "MAINTENANCE";

export type StatusHistoryEntry = {
  /** ISO timestamp of the probe run. */
  ts: string;
  overall: HistoryServiceStatus;
  services: Record<string, { status: HistoryServiceStatus; latencyMs: number | null }>;
};

export type StatusHistorySummary = {
  /** First recorded probe (ISO). */
  since: string;
  /** Last recorded probe (ISO). */
  until: string;
  checks: number;
  /** % of recorded checks where every measured component responded. */
  respondingPercent: number;
  perService: Array<{
    id: string;
    checks: number;
    respondingPercent: number;
  }>;
  /** Most recent checks that were not fully operational (newest first). */
  recentProblems: Array<{ ts: string; overall: HistoryServiceStatus }>;
};

const VALID_STATUSES = new Set<string>([
  "OPERATIONAL",
  "DEGRADED",
  "PARTIAL_OUTAGE",
  "MAJOR_OUTAGE",
  "MAINTENANCE",
]);

function isResponding(status: HistoryServiceStatus): boolean {
  // DEGRADED still responded (slow / partial failures); outages did not.
  return status === "OPERATIONAL" || status === "DEGRADED";
}

export function parseStatusHistory(text: string): StatusHistoryEntry[] {
  const entries: StatusHistoryEntry[] = [];
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed) as Partial<StatusHistoryEntry>;
      if (
        typeof parsed.ts !== "string" ||
        Number.isNaN(Date.parse(parsed.ts)) ||
        typeof parsed.overall !== "string" ||
        !VALID_STATUSES.has(parsed.overall) ||
        typeof parsed.services !== "object" ||
        parsed.services === null
      ) {
        continue;
      }
      const services: StatusHistoryEntry["services"] = {};
      for (const [id, value] of Object.entries(parsed.services)) {
        const svc = value as { status?: unknown; latencyMs?: unknown };
        if (typeof svc?.status === "string" && VALID_STATUSES.has(svc.status)) {
          services[id] = {
            status: svc.status as HistoryServiceStatus,
            latencyMs: typeof svc.latencyMs === "number" ? svc.latencyMs : null,
          };
        }
      }
      entries.push({
        ts: parsed.ts,
        overall: parsed.overall as HistoryServiceStatus,
        services,
      });
    } catch {
      // Skip a torn/corrupt line instead of failing the whole history.
    }
  }
  entries.sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
  return entries;
}

export function summarizeStatusHistory(
  entries: StatusHistoryEntry[],
): StatusHistorySummary | null {
  if (entries.length === 0) return null;

  const responding = entries.filter((entry) => isResponding(entry.overall)).length;

  const perServiceMap = new Map<string, { checks: number; responding: number }>();
  for (const entry of entries) {
    for (const [id, svc] of Object.entries(entry.services)) {
      const agg = perServiceMap.get(id) ?? { checks: 0, responding: 0 };
      agg.checks += 1;
      if (isResponding(svc.status)) agg.responding += 1;
      perServiceMap.set(id, agg);
    }
  }

  const percent = (part: number, total: number) =>
    total === 0 ? 100 : Math.round((part / total) * 1000) / 10;

  return {
    since: entries[0]!.ts,
    until: entries[entries.length - 1]!.ts,
    checks: entries.length,
    respondingPercent: percent(responding, entries.length),
    perService: [...perServiceMap.entries()]
      .map(([id, agg]) => ({
        id,
        checks: agg.checks,
        respondingPercent: percent(agg.responding, agg.checks),
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    recentProblems: entries
      .filter((entry) => entry.overall !== "OPERATIONAL")
      .slice(-10)
      .reverse()
      .map((entry) => ({ ts: entry.ts, overall: entry.overall })),
  };
}
