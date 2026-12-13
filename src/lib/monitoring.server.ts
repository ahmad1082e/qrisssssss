import { readFile } from "node:fs/promises";

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  parseStatusHistory,
  summarizeStatusHistory,
  type StatusHistorySummary,
} from "@/lib/status-history";
import { deriveHealthIndicator, type HealthIndicator } from "@/lib/analytics-shared";

export type { HealthIndicator };

export type { StatusHistorySummary };

export type MonitoredServiceId =
  "website" | "api" | "database" | "webhook" | "telegram" | "forwarder" | "workers";

export type ServiceStatus =
  | "OPERATIONAL"
  | "DEGRADED"
  | "PARTIAL_OUTAGE"
  | "MAJOR_OUTAGE"
  | "MAINTENANCE"
  /** Komponen tidak dicek pada probe ini; bukan berarti sehat. */
  | "UNKNOWN"
  /** Probe gagal dijalankan, jadi keadaan komponen tidak diketahui. */
  | "ERROR";

export type IncidentSeverity = "MINOR" | "MAJOR" | "CRITICAL";

export type IncidentStatus = "INVESTIGATING" | "IDENTIFIED" | "MONITORING" | "RESOLVED";

export type MaintenanceStatus = "SCHEDULED" | "IN_PROGRESS" | "COMPLETED";

export type IncidentUpdate = {
  id: string;
  status: IncidentStatus;
  message: string;
  timestamp: string;
};

export type SystemIncident = {
  id: string;
  title: string;
  serviceId: MonitoredServiceId;
  serviceName: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  createdAt: string;
  resolvedAt?: string | null;
  updates: IncidentUpdate[];
};

export type ScheduledMaintenance = {
  id: string;
  title: string;
  serviceId: MonitoredServiceId;
  serviceName: string;
  description: string;
  scheduledStart: string;
  scheduledEnd: string;
  status: MaintenanceStatus;
  createdAt: string;
};

export type ServiceHealthInfo = {
  id: MonitoredServiceId;
  name: string;
  description: string;
  status: ServiceStatus;
  /** Indikator ringkas dari pemeriksaan nyata saja. */
  indicator: HealthIndicator;
  /** Dasar penilaian status, ditampilkan apa adanya di UI. */
  checkNote: string;
  /** Measured probe time, or null when this component is not timed. */
  responseLatencyMs: number | null;
  lastCheckedAt: string;
};

export type OutboxHealth =
  | {
      available: true;
      pending: number;
      processing: number;
      failed: number;
      dead: number;
      oldestPendingAt: string | null;
    }
  | {
      available: false;
      /** Alasan jujur kenapa kesehatan antrean belum bisa dibaca. */
      note: string;
    };

export type SystemStatusOverview = {
  overallStatus: ServiceStatus;
  statusHeadline: string;
  statusDescription: string;
  timestamp: string;
  services: ServiceHealthInfo[];
  activeIncidents: SystemIncident[];
  scheduledMaintenances: ScheduledMaintenance[];
  resolvedIncidents: SystemIncident[];
  systemMetrics: {
    /** Average of the probes that were actually timed, or null if none were. */
    averageLatencyMs: number | null;
  };
  /**
   * Ringkasan riwayat probe berkala yang benar-benar tercatat di server
   * (cron 5 menit). Null bila belum ada data tercatat sama sekali.
   */
  history: StatusHistorySummary | null;
  /** Kesehatan antrean webhook keluar; degrade jujur bila tabel belum ada. */
  outbox: OutboxHealth;
};

const SERVICE_METADATA: Record<MonitoredServiceId, { name: string; description: string }> = {
  website: {
    name: "Website & Dashboard",
    description: "Antarmuka merchant, checkout gateway dinamis, dan SSR routing.",
  },
  api: {
    name: "Public REST API",
    description: "Endpoint pembuatan invoice, verifikasi license key, dan app API.",
  },
  database: {
    name: "Database PostgreSQL",
    description: "Penyimpanan data tagihan, mutasi transaksi, dan enkripsi license.",
  },
  webhook: {
    name: "Webhook Delivery Engine",
    description: "Pengiriman callback ke server merchant, dengan antrean kirim ulang bila gagal.",
  },
  telegram: {
    name: "Telegram Bot Integration",
    description: "Pengiriman notifikasi transaksi langsung ke chat merchant.",
  },
  forwarder: {
    name: "Android FALYZX Forwarder",
    description: "Konektivitas daemon notifikasi mutasi dari perangkat merchant.",
  },
  workers: {
    name: "Background Workers & Cron",
    description: "Pemrosesan otomatis pembatalan invoice kedaluwarsa & retry queue.",
  },
};

// Insiden/maintenance persisten di tabel system_incidents (migration
// 20261214000000); banner maintenance memakai system_maintenance
// (ops.server) dan digabung saat dibaca supaya satu sumber kebenaran.
// Store proses hanya fallback selama tabel belum ada.
let incidentsStore: SystemIncident[] = [];
let maintenanceStore: ScheduledMaintenance[] = [];

type IncidentRow = {
  id: string;
  kind: string;
  title: string;
  service_id: string;
  severity: string | null;
  status: string;
  description: string | null;
  scheduled_start: string | null;
  scheduled_end: string | null;
  updates: IncidentUpdate[] | null;
  resolved_at: string | null;
  created_at: string;
};

async function loadPersistedIncidents(): Promise<{
  incidents: SystemIncident[];
  maintenances: ScheduledMaintenance[];
} | null> {
  try {
    const { untypedTable } = await import("@/lib/untyped-db.server");
    const { data, error } = await untypedTable<IncidentRow>("system_incidents")
      .select(
        "id, kind, title, service_id, severity, status, description, scheduled_start, scheduled_end, updates, resolved_at, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) return null;
    const incidents: SystemIncident[] = [];
    const maintenances: ScheduledMaintenance[] = [];
    for (const row of data ?? []) {
      const serviceId = row.service_id as MonitoredServiceId;
      if (row.kind === "maintenance") {
        maintenances.push({
          id: row.id,
          title: row.title,
          serviceId,
          serviceName: SERVICE_METADATA[serviceId]?.name || row.service_id,
          description: row.description ?? "",
          scheduledStart: row.scheduled_start ?? row.created_at,
          scheduledEnd: row.scheduled_end ?? row.created_at,
          status: row.status as MaintenanceStatus,
          createdAt: row.created_at,
        });
      } else {
        incidents.push({
          id: row.id,
          title: row.title,
          serviceId,
          serviceName: SERVICE_METADATA[serviceId]?.name || row.service_id,
          severity: (row.severity ?? "MINOR") as IncidentSeverity,
          status: row.status as IncidentStatus,
          createdAt: row.created_at,
          resolvedAt: row.resolved_at,
          updates: row.updates ?? [],
        });
      }
    }
    return { incidents, maintenances };
  } catch {
    return null;
  }
}

async function persistIncidentRow(row: Record<string, unknown>): Promise<string | null> {
  try {
    const { untypedTable } = await import("@/lib/untyped-db.server");
    const { data, error } = await untypedTable<IncidentRow>("system_incidents")
      .insert(row)
      .select("id")
      .single();
    if (error || !data) return null;
    return data.id;
  } catch {
    return null;
  }
}

export type ProbeResult = {
  latencies: Record<MonitoredServiceId, number | null>;
  statuses: Record<MonitoredServiceId, ServiceStatus>;
  indicators: Record<MonitoredServiceId, HealthIndicator>;
  checkNotes: Record<MonitoredServiceId, string>;
  outbox: OutboxHealth;
};

/**
 * Kesehatan antrean webhook keluar dari tabel webhook_outbox. Tabel hanya
 * ada setelah migration 20261213000000 dijalankan; sebelum itu hasilnya
 * available:false dengan alasan jujur, bukan angka nol palsu.
 */
export async function readOutboxHealth(): Promise<OutboxHealth> {
  try {
    const countByStatus = async (status: string) => {
      const { count, error } = await supabaseAdmin
        .from("webhook_outbox")
        .select("id", { count: "exact", head: true })
        .eq("status", status);
      if (error) throw error;
      return count ?? 0;
    };
    const [pending, processing, failed, dead, oldest] = await Promise.all([
      countByStatus("PENDING"),
      countByStatus("PROCESSING"),
      countByStatus("FAILED"),
      countByStatus("DEAD"),
      supabaseAdmin
        .from("webhook_outbox")
        .select("created_at")
        .eq("status", "PENDING")
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle(),
    ]);
    if (oldest.error) throw oldest.error;
    return {
      available: true,
      pending,
      processing,
      failed,
      dead,
      oldestPendingAt: oldest.data?.created_at ?? null,
    };
  } catch {
    return {
      available: false,
      note: "Tabel antrean webhook belum bisa dibaca. Bila migration antrean webhook belum dijalankan di Supabase, kesehatan antrean belum terukur.",
    };
  }
}

/**
 * Probe kesehatan nyata. Komponen yang tidak dicek pada probe ini
 * berstatus UNKNOWN (bukan OPERATIONAL), probe yang gagal berstatus
 * ERROR, dan latensi hanya untuk query yang benar-benar diukur.
 * Riwayat probe berkala (cron) tetap jadi sumber angka masa lalu.
 */
export async function probeSystemHealth(
  history: StatusHistorySummary | null = null,
): Promise<ProbeResult> {
  const latencies: Record<MonitoredServiceId, number | null> = {
    website: null,
    api: null,
    database: null,
    webhook: null,
    telegram: null,
    forwarder: null,
    workers: null,
  };
  const statuses: Record<MonitoredServiceId, ServiceStatus> = {
    // Server ini menjawab permintaan status: website merespons saat ini.
    website: "OPERATIONAL",
    api: "UNKNOWN",
    database: "UNKNOWN",
    webhook: "UNKNOWN",
    telegram: "UNKNOWN",
    forwarder: "UNKNOWN",
    workers: "UNKNOWN",
  };
  const checkNotes: Record<MonitoredServiceId, string> = {
    website: "Server menjawab permintaan halaman status ini.",
    api: "Tidak dicek dari dalam server; pengecekan berkala di riwayat yang mengukurnya.",
    database: "Belum dicek.",
    webhook: "Belum dicek.",
    telegram: "Tidak dicek dari dalam server; pengecekan berkala di riwayat yang mengukurnya.",
    forwarder: "Status HP forwarder per toko ada di dashboard masing-masing.",
    workers: "Belum ada riwayat pengecekan berkala yang tercatat.",
  };

  // 1. Database: query ringan yang diukur waktunya.
  const dbStart = performance.now();
  try {
    const { error } = await supabaseAdmin.from("invoices").select("id").limit(1);
    const elapsed = Math.round(performance.now() - dbStart);
    latencies.database = elapsed;
    if (error) {
      statuses.database = "ERROR";
      checkNotes.database = "Query pengecekan database gagal dijalankan.";
    } else if (elapsed > 1200) {
      statuses.database = "DEGRADED";
      checkNotes.database = `Query pengecekan merespons lambat (${elapsed} ms).`;
    } else {
      statuses.database = "OPERATIONAL";
      checkNotes.database = `Query pengecekan merespons dalam ${elapsed} ms.`;
    }
  } catch {
    statuses.database = "ERROR";
    checkNotes.database = "Query pengecekan database gagal dijalankan.";
  }

  // 2. Webhook: kegagalan pengiriman terakhir + kesehatan antrean keluar.
  const outbox = await readOutboxHealth();
  const webhookStart = performance.now();
  try {
    const { data: deliveries, error } = await supabaseAdmin
      .from("webhook_deliveries")
      .select("succeeded, created_at")
      .order("created_at", { ascending: false })
      .limit(30);
    latencies.webhook = Math.round(performance.now() - webhookStart);
    if (error) {
      statuses.webhook = "ERROR";
      checkNotes.webhook = "Riwayat pengiriman webhook gagal dibaca.";
    } else {
      const rows = deliveries ?? [];
      const failed = rows.filter((d) => !d.succeeded).length;
      const failureRate = rows.length > 0 ? (failed / rows.length) * 100 : 0;
      const oldestPendingAgeMs =
        outbox.available && outbox.oldestPendingAt
          ? Date.now() - new Date(outbox.oldestPendingAt).getTime()
          : 0;
      if (rows.length > 5 && failureRate > 40) {
        statuses.webhook = "DEGRADED";
        checkNotes.webhook = `${failed} dari ${rows.length} pengiriman terakhir gagal.`;
      } else if (outbox.available && outbox.dead > 0) {
        statuses.webhook = "DEGRADED";
        checkNotes.webhook = `${outbox.dead} pengiriman di antrean berhenti setelah percobaan ulang habis.`;
      } else if (outbox.available && oldestPendingAgeMs > 3_600_000) {
        statuses.webhook = "DEGRADED";
        checkNotes.webhook = "Ada pengiriman webhook menunggu di antrean lebih dari 1 jam.";
      } else if (rows.length === 0 && !outbox.available) {
        statuses.webhook = "UNKNOWN";
        checkNotes.webhook = "Belum ada pengiriman webhook tercatat dan antrean belum bisa dibaca.";
      } else {
        statuses.webhook = "OPERATIONAL";
        checkNotes.webhook = outbox.available
          ? `Pengiriman terakhir tercatat; antrean menunggu ${outbox.pending}, gagal ${outbox.failed}.`
          : "Pengiriman terakhir tercatat; antrean belum bisa dibaca.";
      }
    }
  } catch {
    statuses.webhook = "ERROR";
    checkNotes.webhook = "Riwayat pengiriman webhook gagal dibaca.";
  }

  // 3. Forwarder: hanya sinyal aktivitas ingest terakhir secara umum.
  // Sepi bukan berarti mati (bisa memang tidak ada pembayaran), jadi
  // tanpa aktivitas baru statusnya UNKNOWN, bukan gangguan.
  const forwarderStart = performance.now();
  try {
    const { data: recentEvents, error } = await supabaseAdmin
      .from("notification_events")
      .select("created_at")
      .order("created_at", { ascending: false })
      .limit(1);
    latencies.forwarder = Math.round(performance.now() - forwarderStart);
    if (error) {
      statuses.forwarder = "ERROR";
      checkNotes.forwarder = "Aktivitas notifikasi terakhir gagal dibaca.";
    } else if (recentEvents && recentEvents.length > 0) {
      const ageMs = Date.now() - new Date(recentEvents[0]!.created_at).getTime();
      if (ageMs <= 15 * 60_000) {
        statuses.forwarder = "OPERATIONAL";
        checkNotes.forwarder = "Ada notifikasi forwarder masuk dalam 15 menit terakhir.";
      } else {
        statuses.forwarder = "UNKNOWN";
        checkNotes.forwarder =
          "Tidak ada notifikasi masuk dalam 15 menit terakhir; itu bisa berarti memang belum ada pembayaran. Status HP per toko ada di dashboard.";
      }
    }
  } catch {
    statuses.forwarder = "ERROR";
    checkNotes.forwarder = "Aktivitas notifikasi terakhir gagal dibaca.";
  }

  // 4. Workers/cron: kesegaran riwayat probe berkala yang tercatat.
  if (history) {
    const ageMs = Date.now() - new Date(history.until).getTime();
    if (ageMs <= 15 * 60_000) {
      statuses.workers = "OPERATIONAL";
      checkNotes.workers = "Pengecekan berkala terakhir tercatat dalam 15 menit terakhir.";
    } else {
      statuses.workers = "DEGRADED";
      checkNotes.workers = "Pengecekan berkala terakhir tercatat lebih dari 15 menit lalu.";
    }
  }

  // Insiden/pemeliharaan tercatat menimpa hasil probe.
  const activeIncidents = incidentsStore.filter((inc) => inc.status !== "RESOLVED");
  for (const inc of activeIncidents) {
    if (inc.severity === "CRITICAL") {
      statuses[inc.serviceId] = "MAJOR_OUTAGE";
    } else if (inc.severity === "MAJOR") {
      statuses[inc.serviceId] = "PARTIAL_OUTAGE";
    } else {
      statuses[inc.serviceId] = "DEGRADED";
    }
    checkNotes[inc.serviceId] = `Insiden tercatat: ${inc.title}`;
  }
  const nowIso = new Date().toISOString();
  const activeMaint = maintenanceStore.filter(
    (m) => m.status === "IN_PROGRESS" || (m.scheduledStart <= nowIso && m.scheduledEnd >= nowIso),
  );
  for (const m of activeMaint) {
    statuses[m.serviceId] = "MAINTENANCE";
    checkNotes[m.serviceId] = `Pemeliharaan tercatat: ${m.title}`;
  }

  const indicators = Object.fromEntries(
    (Object.keys(statuses) as MonitoredServiceId[]).map((id) => {
      const status = statuses[id];
      const indicator = deriveHealthIndicator({
        responding:
          status === "UNKNOWN" ? null : status !== "MAJOR_OUTAGE" && status !== "PARTIAL_OUTAGE",
        probeError: status === "ERROR",
        degradedSignal: status === "DEGRADED" || status === "MAINTENANCE",
      });
      return [id, indicator];
    }),
  ) as Record<MonitoredServiceId, HealthIndicator>;

  return { latencies, statuses, indicators, checkNotes, outbox };
}

/**
 * Baca riwayat probe berkala dari file tahan-restart di server
 * (STATUS_HISTORY_FILE, default /var/lib/falyzx/status-history.jsonl,
 * ditulis cron scripts/falyzx-status-probe.mjs tiap 5 menit).
 * File belum ada / tidak terbaca = belum ada riwayat, bukan error.
 */
export async function readStatusHistorySummary(): Promise<StatusHistorySummary | null> {
  const historyFile =
    process.env["STATUS_HISTORY_FILE"]?.trim() || "/var/lib/falyzx/status-history.jsonl";
  try {
    const text = await readFile(historyFile, "utf8");
    // Only the tail matters; 90 days at 5-minute intervals is ~26k lines.
    const tail = text.length > 4_000_000 ? text.slice(-4_000_000) : text;
    return summarizeStatusHistory(parseStatusHistory(tail));
  } catch {
    return null;
  }
}

/**
 * Public System Monitoring Data Provider
 * Safe for anonymous public viewing: NO database credentials, internal IPs, or secrets.
 */
let publicStatusCache: { at: number; data: SystemStatusOverview } | null = null;
let publicStatusInFlight: Promise<SystemStatusOverview> | null = null;

/** Status publik di-cache 20 detik (single-flight) supaya polling
 * pengunjung tidak menguras query Supabase/file riwayat. */
export async function getPublicMonitoringData(): Promise<SystemStatusOverview> {
  if (publicStatusCache && Date.now() - publicStatusCache.at < 20_000) {
    return publicStatusCache.data;
  }
  if (publicStatusInFlight) return publicStatusInFlight;
  publicStatusInFlight = buildPublicMonitoringData()
    .then((data) => {
      publicStatusCache = { at: Date.now(), data };
      return data;
    })
    .finally(() => {
      publicStatusInFlight = null;
    });
  return publicStatusInFlight;
}

async function buildPublicMonitoringData(): Promise<SystemStatusOverview> {
  const history = await readStatusHistorySummary();
  const { latencies, statuses, indicators, checkNotes, outbox } = await probeSystemHealth(history);

  const services: ServiceHealthInfo[] = (Object.keys(SERVICE_METADATA) as MonitoredServiceId[]).map(
    (id) => {
      const meta = SERVICE_METADATA[id];
      return {
        id,
        name: meta.name,
        description: meta.description,
        status: statuses[id] || "UNKNOWN",
        indicator: indicators[id],
        checkNote: checkNotes[id],
        responseLatencyMs: latencies[id],
        lastCheckedAt: new Date().toISOString(),
      };
    },
  );

  // Calculate overall status
  const anyMajor = services.some((s) => s.status === "MAJOR_OUTAGE");
  const anyPartial = services.some((s) => s.status === "PARTIAL_OUTAGE");
  const anyDegraded = services.some((s) => s.status === "DEGRADED");
  const anyMaint = services.some((s) => s.status === "MAINTENANCE");
  const anyError = services.some((s) => s.status === "ERROR");
  const anyUnknown = services.some((s) => s.status === "UNKNOWN");

  let overallStatus: ServiceStatus = "OPERATIONAL";
  let statusHeadline = "Komponen yang dicek merespons";
  let statusDescription = history
    ? "Hasil pengecekan saat halaman ini dibuka. Riwayat pengecekan berkala ada di bagian Riwayat di bawah."
    : "Hasil pengecekan saat halaman ini dibuka. Belum ada data riwayat, jadi tidak ada angka uptime yang ditampilkan.";

  if (anyMajor) {
    overallStatus = "MAJOR_OUTAGE";
    statusHeadline = "Gangguan Sistem Mayor Terdeteksi";
    statusDescription =
      "Beberapa komponen utama mengalami gangguan operasional. Tim teknis sedang melakukan penanganan darurat.";
  } else if (anyPartial) {
    overallStatus = "PARTIAL_OUTAGE";
    statusHeadline = "Gangguan Layanan Parsial";
    statusDescription =
      "Sebagian layanan mengalami kendala. Pemrosesan tagihan tetap berjalan dengan mitigasi otomatis.";
  } else if (anyDegraded) {
    overallStatus = "DEGRADED";
    statusHeadline = "Penurunan Performa Terdeteksi";
    statusDescription =
      "Layanan tetap dapat digunakan namun mungkin mengalami peningkatan latensi respons.";
  } else if (anyMaint) {
    overallStatus = "MAINTENANCE";
    statusHeadline = "Pemeliharaan Sistem Terjadwal Sedang Berlangsung";
    statusDescription =
      "Sistem sedang menjalankan pembaruan rutin. Layanan esensial tetap dijaga ketersediaannya.";
  } else if (anyError) {
    overallStatus = "ERROR";
    statusHeadline = "Sebagian pengecekan gagal dijalankan";
    statusDescription =
      "Komponen yang dicek dan merespons ditandai apa adanya di bawah. Komponen yang pengecekannya gagal tidak dianggap sehat.";
  } else if (anyUnknown) {
    overallStatus = "UNKNOWN";
    statusHeadline = "Komponen yang dicek merespons, sebagian belum dicek";
    statusDescription =
      "Status di bawah hanya dari pemeriksaan nyata saat halaman ini dibuka. Komponen bertanda belum dicek tidak dianggap sehat; riwayat pengecekan berkala ada di bagian Riwayat.";
  }

  const persisted = await loadPersistedIncidents();
  const allIncidents = persisted ? persisted.incidents : incidentsStore;
  let allMaintenances = persisted ? persisted.maintenances : maintenanceStore;
  // Satukan dengan banner maintenance (system_maintenance): pengumuman
  // yang sama tampil juga sebagai jadwal di halaman status.
  try {
    const { getMaintenanceState } = await import("@/lib/ops.server");
    const banner = await getMaintenanceState();
    if (banner.record && (banner.phase === "scheduled" || banner.phase === "active")) {
      const record = banner.record;
      const exists = allMaintenances.some(
        (m) => m.title === record.title && m.scheduledStart === (record.startsAt ?? m.scheduledStart),
      );
      if (!exists) {
        allMaintenances = [
          {
            id: record.id,
            title: record.title,
            serviceId: "website",
            serviceName: record.services || "Website & Dashboard",
            description: record.message,
            scheduledStart: record.startsAt ?? record.updatedAt,
            scheduledEnd: record.endsAt ?? record.updatedAt,
            status: banner.phase === "active" ? "IN_PROGRESS" : "SCHEDULED",
            createdAt: record.updatedAt,
          },
          ...allMaintenances,
        ];
      }
    }
  } catch {
    // Banner tidak terbaca: daftar insiden tetap tampil.
  }
  const activeIncidents = allIncidents.filter((i) => i.status !== "RESOLVED");
  const resolvedIncidents = allIncidents.filter((i) => i.status === "RESOLVED").slice(0, 10);

  const measuredLatencies = services
    .map((service) => service.responseLatencyMs)
    .filter((value): value is number => value !== null);
  const avgLatency =
    measuredLatencies.length > 0
      ? Math.round(
          measuredLatencies.reduce((acc, value) => acc + value, 0) / measuredLatencies.length,
        )
      : null;

  return {
    overallStatus,
    statusHeadline,
    statusDescription,
    timestamp: new Date().toISOString(),
    services,
    activeIncidents,
    scheduledMaintenances: allMaintenances,
    resolvedIncidents,
    systemMetrics: {
      averageLatencyMs: avgLatency,
    },
    history,
    outbox,
  };
}

/**
 * Admin Incident & Maintenance Management
 */
export async function createIncident(data: {
  title: string;
  serviceId: MonitoredServiceId;
  severity: IncidentSeverity;
  status: IncidentStatus;
  initialMessage: string;
}): Promise<SystemIncident> {
  const newIncident: SystemIncident = {
    id: `inc_${Date.now()}`,
    title: data.title.trim(),
    serviceId: data.serviceId,
    serviceName: SERVICE_METADATA[data.serviceId]?.name || data.serviceId,
    severity: data.severity,
    status: data.status,
    createdAt: new Date().toISOString(),
    resolvedAt: data.status === "RESOLVED" ? new Date().toISOString() : null,
    updates: [
      {
        id: `upd_${Date.now()}`,
        status: data.status,
        message: data.initialMessage.trim(),
        timestamp: new Date().toISOString(),
      },
    ],
  };

  const persistedId = await persistIncidentRow({
    kind: "incident",
    title: newIncident.title,
    service_id: newIncident.serviceId,
    severity: newIncident.severity,
    status: newIncident.status,
    updates: newIncident.updates,
    resolved_at: newIncident.resolvedAt,
  });
  if (persistedId) newIncident.id = persistedId;
  incidentsStore = [newIncident, ...incidentsStore];
  publicStatusCache = null;
  return newIncident;
}

export async function updateIncident(data: {
  incidentId: string;
  newStatus: IncidentStatus;
  message: string;
}): Promise<SystemIncident> {
  let inc = incidentsStore.find((i) => i.id === data.incidentId);
  if (!inc) {
    const persisted = await loadPersistedIncidents();
    inc = persisted?.incidents.find((i) => i.id === data.incidentId);
    if (inc) incidentsStore = [inc, ...incidentsStore];
  }
  if (!inc) throw new Error("Insiden tidak ditemukan.");

  inc.status = data.newStatus;
  if (data.newStatus === "RESOLVED" && !inc.resolvedAt) {
    inc.resolvedAt = new Date().toISOString();
  }

  inc.updates = [
    {
      id: `upd_${Date.now()}`,
      status: data.newStatus,
      message: data.message.trim(),
      timestamp: new Date().toISOString(),
    },
    ...inc.updates,
  ];

  try {
    const { untypedTable } = await import("@/lib/untyped-db.server");
    await untypedTable<IncidentRow>("system_incidents")
      .update({
        status: inc.status,
        updates: inc.updates,
        resolved_at: inc.resolvedAt,
        updated_at: new Date().toISOString(),
      })
      .eq("id", inc.id);
  } catch {
    // Tabel belum ada: store proses saja.
  }
  publicStatusCache = null;
  return inc;
}

export async function scheduleMaintenance(data: {
  title: string;
  serviceId: MonitoredServiceId;
  description: string;
  scheduledStart: string;
  scheduledEnd: string;
}): Promise<ScheduledMaintenance> {
  const newMaint: ScheduledMaintenance = {
    id: `maint_${Date.now()}`,
    title: data.title.trim(),
    serviceId: data.serviceId,
    serviceName: SERVICE_METADATA[data.serviceId]?.name || data.serviceId,
    description: data.description.trim(),
    scheduledStart: data.scheduledStart,
    scheduledEnd: data.scheduledEnd,
    status: "SCHEDULED",
    createdAt: new Date().toISOString(),
  };

  const persistedId = await persistIncidentRow({
    kind: "maintenance",
    title: newMaint.title,
    service_id: newMaint.serviceId,
    status: newMaint.status,
    description: newMaint.description,
    scheduled_start: newMaint.scheduledStart,
    scheduled_end: newMaint.scheduledEnd,
  });
  if (persistedId) newMaint.id = persistedId;
  maintenanceStore = [newMaint, ...maintenanceStore];
  publicStatusCache = null;
  return newMaint;
}
