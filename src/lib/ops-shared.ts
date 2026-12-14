/**
 * Logika murni Batch C (operasional): simulator API, backup, update,
 * observability, maintenance, dan ringkasan merchant. Dipakai server,
 * UI, dan tes. Angka yang belum terukur selalu null supaya UI menulis
 * "Belum diukur", bukan angka karangan.
 */

/* ---------- Versi ---------- */

/** Bandingkan versi "2.3.6" vs "2.3.10". Null bila format tidak dikenal. */
export function compareVersions(a: string, b: string): number | null {
  const parse = (v: string): number[] | null => {
    const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(v.trim());
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
  };
  const pa = parse(a);
  const pb = parse(b);
  if (!pa || !pb) return null;
  for (let i = 0; i < 3; i++) {
    if (pa[i]! !== pb[i]!) return pa[i]! < pb[i]! ? -1 : 1;
  }
  return 0;
}

export type DeviceUpdateState = "current" | "outdated" | "unknown";

export function deviceUpdateState(
  installedVersion: string | null | undefined,
  latestVersion: string,
): DeviceUpdateState {
  if (!installedVersion) return "unknown";
  const cmp = compareVersions(installedVersion, latestVersion);
  if (cmp === null) return "unknown";
  return cmp < 0 ? "outdated" : "current";
}

/** Riwayat rilis nyata dari git/APK (bukan karangan). Terbaru dulu. */
export const RELEASE_NOTES: Array<{
  version: string;
  versionCode: number | null;
  date: string;
  notes: string[];
}> = [
  {
    version: "2.3.8",
    versionCode: 22,
    date: "2026-12-14",
    notes: [
      "Navigasi APK disederhanakan jadi Beranda, Pilih Aplikasi, Aktivitas, dan Pengaturan.",
      "Beranda menampilkan status pemantauan, koneksi server, izin notifikasi, dan tombol tes koneksi.",
      "Pilihan aplikasi dipantau disimpan dengan tombol Simpan pilihan dan bisa dihapus semua; tetap manual, tidak ada yang terpilih otomatis.",
      "Aktivitas menampilkan status sinkronisasi dengan bahasa yang mudah dipahami.",
    ],
  },
  {
    version: "2.3.7",
    versionCode: 21,
    date: "2026-12-13",
    notes: [
      "Tombol uji transaksi dummy dihapus agar tidak bisa menandai invoice lunas.",
      "Status belum cocok tidak lagi tampil sebagai lunas; total hari ini hanya pembayaran lunas.",
      "Antrean offline terikat toko pemiliknya dan tidak terkirim memakai API key toko lain.",
      "Transaksi gagal permanen terlihat di antrean dan bisa dicoba lagi atau dihapus manual.",
      "Keluar akun menghentikan penangkapan notifikasi; cabut perangkat melaporkan hasil server apa adanya.",
    ],
  },
  {
    version: "2.3.6",
    versionCode: 20,
    date: "2026-12-13",
    notes: [
      "APK mengirim heartbeat perangkat: versi, izin notifikasi, jumlah aplikasi dipantau, dan antrean tertunda.",
      "Status sinkronisasi perangkat tampil di dashboard Perangkat.",
    ],
  },
  {
    version: "2.3.5",
    versionCode: null,
    date: "2026-12-13",
    notes: [
      "Aplikasi yang dipantau dipilih manual oleh kamu; tidak ada aplikasi yang dicentang otomatis.",
    ],
  },
  {
    version: "2.3.4",
    versionCode: 18,
    date: "2026-12-12",
    notes: [
      "Tampilan APK disamakan dengan identitas web: status siap/perlu diperbaiki dan satu tombol perbaikan.",
      "Istilah teknis pindah ke Diagnostik; riwayat tampil per baris.",
    ],
  },
  {
    version: "2.3.3",
    versionCode: 17,
    date: "2026-12-12",
    notes: [
      "Antrean offline dan database pindah dari thread tampilan; dedupe notifikasi tersimpan persisten.",
      "Enkripsi tanpa fallback teks biasa; snippet notifikasi terenkripsi.",
      "APK rilis ditandatangani kunci rilis dan ukurannya diperkecil (R8).",
    ],
  },
  {
    version: "2.3.2",
    versionCode: null,
    date: "2026-12-12",
    notes: ["Perbaikan hasil audit batch 1 untuk web dan APK."],
  },
];

/* ---------- Maintenance ---------- */

export const MAINTENANCE_MODES = ["announcement", "maintenance"] as const;
export type MaintenanceMode = (typeof MAINTENANCE_MODES)[number];

export const MAINTENANCE_MODE_LABELS: Record<MaintenanceMode, string> = {
  announcement: "Pengumuman saja",
  maintenance: "Mode pemeliharaan",
};

export type MaintenanceRecord = {
  id: string;
  mode: MaintenanceMode;
  title: string;
  message: string;
  /** Layanan terdampak, teks bebas singkat dari admin. */
  services: string;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
  updatedAt: string;
};

export type MaintenancePhase = "inactive" | "scheduled" | "active" | "ended";

/**
 * Fase pengumuman/pemeliharaan (murni, dites). Banner hanya tampil saat
 * scheduled/active. Mode pemeliharaan tidak memutus pembayaran berjalan;
 * ia hanya memberi tahu dengan jelas (batas desain yang dinyatakan di UI).
 */
export function maintenancePhase(record: MaintenanceRecord | null, now: Date): MaintenancePhase {
  if (!record || !record.isActive) return "inactive";
  const t = now.getTime();
  const start = record.startsAt ? Date.parse(record.startsAt) : null;
  const end = record.endsAt ? Date.parse(record.endsAt) : null;
  if (end !== null && !Number.isNaN(end) && t > end) return "ended";
  if (start !== null && !Number.isNaN(start) && t < start) return "scheduled";
  return "active";
}

export function validateMaintenanceWindow(
  startsAt: string | null,
  endsAt: string | null,
): string | null {
  const start = startsAt ? Date.parse(startsAt) : null;
  const end = endsAt ? Date.parse(endsAt) : null;
  if (startsAt && (start === null || Number.isNaN(start))) return "Waktu mulai tidak valid.";
  if (endsAt && (end === null || Number.isNaN(end))) return "Waktu selesai tidak valid.";
  if (start !== null && end !== null && end <= start) {
    return "Waktu selesai harus setelah waktu mulai.";
  }
  return null;
}

/* ---------- Observability ---------- */

export type LatencySummary = {
  samples: number;
  averageMs: number | null;
  p95Ms: number | null;
  /** Persen respons status >= 400; null bila belum ada sampel. */
  errorRatePercent: number | null;
};

/** Ringkasan latensi/error dari sampel nyata; kosong = semua null. */
export function summarizeLatency(
  rows: Array<{ latencyMs: number | null; status: number }>,
): LatencySummary {
  const latencies = rows
    .map((r) => r.latencyMs)
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0)
    .sort((a, b) => a - b);
  const errors = rows.filter((r) => r.status >= 400).length;
  return {
    samples: rows.length,
    averageMs:
      latencies.length > 0
        ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
        : null,
    p95Ms:
      latencies.length > 0
        ? latencies[Math.min(latencies.length - 1, Math.ceil(latencies.length * 0.95) - 1)]!
        : null,
    errorRatePercent: rows.length > 0 ? Math.round((errors / rows.length) * 1000) / 10 : null,
  };
}

/** Perangkat dianggap tersambung bila heartbeat dalam 15 menit terakhir. */
export const DEVICE_ONLINE_WINDOW_MS = 15 * 60_000;

export function deviceConnectivity(
  lastSeenAt: string | null,
  revokedAt: string | null,
  now: Date,
): "online" | "offline" | "revoked" | "unknown" {
  if (revokedAt) return "revoked";
  if (!lastSeenAt) return "unknown";
  const t = Date.parse(lastSeenAt);
  if (Number.isNaN(t)) return "unknown";
  return now.getTime() - t <= DEVICE_ONLINE_WINDOW_MS ? "online" : "offline";
}

/* ---------- Backup ---------- */

export type BackupRun = {
  /** Waktu backup selesai dibuat (ISO). */
  exportedAt: string;
  /** Nama file saja, tanpa path server. */
  fileName: string | null;
  sizeBytes: number | null;
  /** Jumlah baris per tabel dari verifikasi nyata. */
  tableCounts: Record<string, number>;
  skippedTables: string[];
  /** Hasil verifikasi integritas saat backup dibuat; null = belum diverifikasi. */
  verified: boolean | null;
  source: "database" | "index-file";
};

/**
 * Parse indeks backup (JSONL yang ditulis script backup di server).
 * Baris rusak dilewati. Isi backup tidak pernah ada di indeks: hanya
 * nama file, ukuran, jumlah baris, dan hasil verifikasi.
 */
export function parseBackupIndex(text: string): BackupRun[] {
  const runs: BackupRun[] = [];
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      const exportedAt = typeof parsed["exported_at"] === "string" ? parsed["exported_at"] : null;
      if (!exportedAt || Number.isNaN(Date.parse(exportedAt))) continue;
      const countsRaw = parsed["counts"];
      const tableCounts: Record<string, number> = {};
      if (countsRaw && typeof countsRaw === "object" && !Array.isArray(countsRaw)) {
        for (const [table, count] of Object.entries(countsRaw as Record<string, unknown>)) {
          if (typeof count === "number" && Number.isInteger(count) && count >= 0) {
            tableCounts[table] = count;
          }
        }
      }
      const fileRaw = typeof parsed["file"] === "string" ? parsed["file"] : null;
      runs.push({
        exportedAt,
        // Nama file saja; path server tidak ditampilkan ke web.
        fileName: fileRaw ? (fileRaw.split(/[\\/]/).pop() ?? null) : null,
        sizeBytes:
          typeof parsed["size_bytes"] === "number" && parsed["size_bytes"] >= 0
            ? parsed["size_bytes"]
            : null,
        tableCounts,
        skippedTables: Array.isArray(parsed["skipped_tables"])
          ? parsed["skipped_tables"].filter((v): v is string => typeof v === "string")
          : [],
        verified: typeof parsed["verified"] === "boolean" ? parsed["verified"] : null,
        source: "index-file",
      });
    } catch {
      // Baris indeks rusak dilewati, bukan menggagalkan halaman.
    }
  }
  runs.sort((a, b) => Date.parse(b.exportedAt) - Date.parse(a.exportedAt));
  return runs;
}

/** Gabung riwayat dari database + indeks file, dedupe per waktu ekspor. */
export function mergeBackupRuns(a: BackupRun[], b: BackupRun[]): BackupRun[] {
  const byKey = new Map<string, BackupRun>();
  for (const run of [...a, ...b]) {
    const key = run.fileName ?? run.exportedAt;
    const existing = byKey.get(key);
    if (!existing || (existing.verified === null && run.verified !== null)) {
      byKey.set(key, run);
    }
  }
  return [...byKey.values()].sort((x, y) => Date.parse(y.exportedAt) - Date.parse(x.exportedAt));
}

/** Konfigurasi backup yang benar-benar berjalan di server (cron). */
export const BACKUP_CONFIG = {
  scheduleLabel: "Setiap hari pukul 02:17 waktu server",
  retentionDays: 14,
  formatLabel: "Ekspor logis JSON terkompresi per tabel (bukan salinan database penuh)",
  tables: [
    "merchants",
    "api_keys",
    "invoices",
    "notification_events",
    "webhook_deliveries",
    "profiles",
    "user_roles",
    "webhook_outbox (bila tabel sudah ada)",
    "devices, merchant_members, merchant_subscriptions (bila sudah ada)",
    "support_tickets, support_messages, audit_logs (bila sudah ada)",
    "invoice_status_history, system_maintenance, system_incidents (bila sudah ada)",
    "joy_analyses, merchant_telegram_settings, subscription_requests (bila sudah ada)",
  ],
} as const;

/* ---------- Simulator ---------- */

const SECRET_KEY_PATTERN = /(api[_-]?key|secret|token|password|authorization|license)/i;

/**
 * Bersihkan body request sebelum disimpan ke riwayat persisten: field
 * yang tampak seperti secret dibuang, ukuran dibatasi. Mengembalikan
 * objek JSON aman atau null.
 */
export type SanitizedBody = Record<string, string | number | boolean | null>;

export function sanitizePlaygroundBody(body: unknown): SanitizedBody | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const clean: SanitizedBody = {};
  for (const [key, value] of Object.entries(body as Record<string, unknown>)) {
    if (SECRET_KEY_PATTERN.test(key)) continue;
    if (
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean" ||
      value === null
    ) {
      clean[key] = typeof value === "string" ? value.slice(0, 300) : value;
    }
  }
  const text = JSON.stringify(clean);
  return text.length > 4000 ? { catatan: "Body terlalu besar untuk riwayat." } : clean;
}

/** Endpoint playground yang boleh dicatat/dijalankan (sandbox saja). */
export const PLAYGROUND_ENDPOINTS = ["/api/public/invoices", "/api/sandbox/simulate"] as const;

export function isPlaygroundEndpoint(endpoint: string): boolean {
  return (PLAYGROUND_ENDPOINTS as readonly string[]).includes(endpoint);
}
