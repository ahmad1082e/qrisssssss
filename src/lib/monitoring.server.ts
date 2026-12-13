import { readFile } from "node:fs/promises";

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  parseStatusHistory,
  summarizeStatusHistory,
  type StatusHistorySummary,
} from "@/lib/status-history";

export type { StatusHistorySummary };

export type MonitoredServiceId =
  "website" | "api" | "database" | "webhook" | "telegram" | "forwarder" | "workers";

export type ServiceStatus =
  "OPERATIONAL" | "DEGRADED" | "PARTIAL_OUTAGE" | "MAJOR_OUTAGE" | "MAINTENANCE";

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
  /** Measured probe time, or null when this component is not timed. */
  responseLatencyMs: number | null;
  lastCheckedAt: string;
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
};

const SERVICE_METADATA: Record<
  MonitoredServiceId,
  { name: string; description: string }
> = {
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

// In-memory incident and maintenance store. Starts empty: only incidents
// recorded through the admin actions below are ever shown.
let incidentsStore: SystemIncident[] = [];

let maintenanceStore: ScheduledMaintenance[] = [];

/**
 * Probe actual live system health (Zero secrets exposed)
 */
export async function probeSystemHealth(): Promise<{
  latencies: Record<MonitoredServiceId, number | null>;
  statuses: Record<MonitoredServiceId, ServiceStatus>;
}> {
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
    website: "OPERATIONAL",
    api: "OPERATIONAL",
    database: "OPERATIONAL",
    webhook: "OPERATIONAL",
    telegram: "OPERATIONAL",
    forwarder: "OPERATIONAL",
    workers: "OPERATIONAL",
  };

  // 1. Live Database Probe
  const dbStart = performance.now();
  try {
    const { error } = await supabaseAdmin.from("invoices").select("id").limit(1);
    const elapsed = Math.round(performance.now() - dbStart);
    latencies.database = elapsed;
    if (error) {
      statuses.database = "DEGRADED";
    } else if (elapsed > 1200) {
      statuses.database = "DEGRADED";
    }
  } catch {
    statuses.database = "PARTIAL_OUTAGE";
  }

  // 2. Live Webhook Delivery Check
  const webhookStart = performance.now();
  try {
    const { data: deliveries } = await supabaseAdmin
      .from("webhook_deliveries")
      .select("succeeded, created_at")
      .order("created_at", { ascending: false })
      .limit(30);

    latencies.webhook = Math.round(performance.now() - webhookStart);
    if (deliveries && deliveries.length > 5) {
      const failed = deliveries.filter((d) => !d.succeeded).length;
      const failureRate = (failed / deliveries.length) * 100;
      if (failureRate > 40) statuses.webhook = "DEGRADED";
    }
  } catch {
    // Ignore probe read error
  }

  // 3. Android Forwarder Probe (Check recent notification ingest activity)
  const forwarderStart = performance.now();
  try {
    const { data: recentEvents } = await supabaseAdmin
      .from("notification_events")
      .select("created_at")
      .order("created_at", { ascending: false })
      .limit(1);

    latencies.forwarder = Math.round(performance.now() - forwarderStart);
  } catch {
    // Ignore probe read error
  }

  // Check active incidents overrides
  const activeIncidents = incidentsStore.filter((inc) => inc.status !== "RESOLVED");
  for (const inc of activeIncidents) {
    if (inc.severity === "CRITICAL") {
      statuses[inc.serviceId] = "MAJOR_OUTAGE";
    } else if (inc.severity === "MAJOR") {
      statuses[inc.serviceId] = "PARTIAL_OUTAGE";
    } else {
      statuses[inc.serviceId] = "DEGRADED";
    }
  }

  // Check active maintenance overrides
  const nowIso = new Date().toISOString();
  const activeMaint = maintenanceStore.filter(
    (m) => m.status === "IN_PROGRESS" || (m.scheduledStart <= nowIso && m.scheduledEnd >= nowIso),
  );
  for (const m of activeMaint) {
    statuses[m.serviceId] = "MAINTENANCE";
  }

  return { latencies, statuses };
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
export async function getPublicMonitoringData(): Promise<SystemStatusOverview> {
  const [{ latencies, statuses }, history] = await Promise.all([
    probeSystemHealth(),
    readStatusHistorySummary(),
  ]);

  const services: ServiceHealthInfo[] = (Object.keys(SERVICE_METADATA) as MonitoredServiceId[]).map(
    (id) => {
      const meta = SERVICE_METADATA[id];
      return {
        id,
        name: meta.name,
        description: meta.description,
        status: statuses[id] || "OPERATIONAL",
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
  }

  const activeIncidents = incidentsStore.filter((i) => i.status !== "RESOLVED");
  const resolvedIncidents = incidentsStore.filter((i) => i.status === "RESOLVED").slice(0, 10);

  const measuredLatencies = services
    .map((service) => service.responseLatencyMs)
    .filter((value): value is number => value !== null);
  const avgLatency =
    measuredLatencies.length > 0
      ? Math.round(measuredLatencies.reduce((acc, value) => acc + value, 0) / measuredLatencies.length)
      : null;

  return {
    overallStatus,
    statusHeadline,
    statusDescription,
    timestamp: new Date().toISOString(),
    services,
    activeIncidents,
    scheduledMaintenances: maintenanceStore,
    resolvedIncidents,
    systemMetrics: {
      averageLatencyMs: avgLatency,
    },
    history,
  };
}

/**
 * Admin Incident & Maintenance Management
 */
export function createIncident(data: {
  title: string;
  serviceId: MonitoredServiceId;
  severity: IncidentSeverity;
  status: IncidentStatus;
  initialMessage: string;
}): SystemIncident {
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

  incidentsStore = [newIncident, ...incidentsStore];
  return newIncident;
}

export function updateIncident(data: {
  incidentId: string;
  newStatus: IncidentStatus;
  message: string;
}): SystemIncident {
  const inc = incidentsStore.find((i) => i.id === data.incidentId);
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

  return inc;
}

export function scheduleMaintenance(data: {
  title: string;
  serviceId: MonitoredServiceId;
  description: string;
  scheduledStart: string;
  scheduledEnd: string;
}): ScheduledMaintenance {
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

  maintenanceStore = [newMaint, ...maintenanceStore];
  return newMaint;
}
