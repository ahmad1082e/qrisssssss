/**
 * Logika murni pemeriksaan anomali transaksi dan ringkasan otomatis.
 * Tanpa dependensi server, Supabase, env, atau alias path agar dapat diuji
 * langsung dengan Node dan dipakai baik di server maupun klien.
 *
 * Catatan penting: temuan di modul ini bersifat informatif dan TIDAK pernah
 * mengubah status transaksi atau data keuangan.
 */

export type FindingSeverity = "HIGH" | "MEDIUM" | "LOW";

export type FindingKind =
  | "DUPLICATE_EXTERNAL_ID"
  | "DUPLICATE_PAID_AMOUNT"
  | "AMOUNT_INCONSISTENT"
  | "NOTIFICATION_AMOUNT_MISMATCH"
  | "UNSYNCED_NOTIFICATION"
  | "STALE_PENDING"
  | "UNUSUAL_BURST"
  | "UNUSUAL_AMOUNT"
  | "EXPIRED_RATE_HIGH"
  | "PENDING_BACKLOG"
  | "REVENUE_DROP";

export type FindingEvidence = {
  label: string;
  invoiceRef?: string;
  at?: string;
  amount?: number;
};

export type TransactionFinding = {
  id: string;
  kind: FindingKind;
  severity: FindingSeverity;
  title: string;
  reason: string;
  tip: string;
  evidence: FindingEvidence[];
  evidenceTotal: number;
};

export type FindingInvoice = {
  id: string;
  invoiceRef: string;
  externalId: string | null;
  amountBase: number;
  uniqueCode: number | null;
  amountFinal: number;
  status: string;
  paidVia: string | null;
  createdAt: string;
  paidAt: string | null;
  expiresAt: string;
};

export type FindingNotification = {
  id: string;
  source: string | null;
  parsedAmount: number | null;
  matchResult: string;
  matchedInvoiceId: string | null;
  createdAt: string;
};

const MAX_EVIDENCE_ITEMS = 5;
const MAX_TOTAL_FINDINGS = 30;
const TEN_MINUTES_MS = 10 * 60 * 1000;
const UNUSUAL_AMOUNT_MIN_DIFF = 100_000;

const SEVERITY_ORDER: Record<FindingSeverity, number> = {
  HIGH: 0,
  MEDIUM: 1,
  LOW: 2,
};

const KIND_ORDER: Record<FindingKind, number> = {
  DUPLICATE_EXTERNAL_ID: 0,
  DUPLICATE_PAID_AMOUNT: 1,
  AMOUNT_INCONSISTENT: 2,
  NOTIFICATION_AMOUNT_MISMATCH: 3,
  UNSYNCED_NOTIFICATION: 4,
  STALE_PENDING: 5,
  UNUSUAL_BURST: 6,
  UNUSUAL_AMOUNT: 7,
  EXPIRED_RATE_HIGH: 8,
  PENDING_BACKLOG: 9,
  REVENUE_DROP: 10,
};

const UNSYNCED_MATCH_RESULTS = new Set([
  "UNMATCHED",
  "NEEDS_REVIEW",
  "NEEDS_VERIFICATION",
]);

function rp(n: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(n);
}

function formatWibDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const datePart = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(d);
  const timePart = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .format(d)
    .replace(":", ".");
  return `${datePart} ${timePart} WIB`;
}

function wibDateHourInfo(iso: string): { key: string; label: string } | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const dateKey = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
  const rawHour = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    hour12: false,
  }).format(d);
  const hour = rawHour === "24" ? "00" : rawHour.padStart(2, "0");
  const dateLabel = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(d);
  return {
    key: `${dateKey}T${hour}`,
    label: `${dateLabel} ${hour}.00–${hour}.59 WIB`,
  };
}

function isPaidInvoice(inv: FindingInvoice): boolean {
  return inv.status === "PAID" && inv.paidVia !== "CANCELLED";
}

function isExpiredInvoice(inv: FindingInvoice): boolean {
  return inv.status === "EXPIRED" && inv.paidVia !== "CANCELLED";
}

function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid] ?? 0;
  }
  const left = sorted[mid - 1] ?? 0;
  const right = sorted[mid] ?? 0;
  return (left + right) / 2;
}

function makeEvidence(
  label: string,
  opts?: { invoiceRef?: string; at?: string; amount?: number },
): FindingEvidence {
  const item: FindingEvidence = { label };
  if (opts?.invoiceRef !== undefined) item.invoiceRef = opts.invoiceRef;
  if (opts?.at !== undefined) item.at = opts.at;
  if (opts?.amount !== undefined) item.amount = opts.amount;
  return item;
}

function formatNumberId(value: number): string {
  return new Intl.NumberFormat("id-ID", {
    maximumFractionDigits: 1,
  }).format(value);
}

export function detectTransactionFindings(input: {
  invoices: FindingInvoice[];
  notifications: FindingNotification[];
  now: Date;
  currentRevenue?: number;
  previousRevenue?: number;
}): TransactionFinding[] {
  const { invoices, notifications, now, currentRevenue, previousRevenue } = input;
  const nowMs = now.getTime();
  const findings: TransactionFinding[] = [];

  const invoiceById = new Map<string, FindingInvoice>();
  for (const inv of invoices) {
    invoiceById.set(inv.id, inv);
  }

  // 1. DUPLICATE_EXTERNAL_ID
  const byExternalId = new Map<string, FindingInvoice[]>();
  for (const inv of invoices) {
    const ext = inv.externalId?.trim();
    if (!ext) continue;
    const list = byExternalId.get(ext) ?? [];
    list.push(inv);
    byExternalId.set(ext, list);
  }
  const duplicateExtGroups = [...byExternalId.entries()]
    .filter(([, group]) => group.length >= 2)
    .map(([externalId, group]) => {
      const sortedGroup = [...group].sort((a, b) => {
        const ta = Date.parse(a.createdAt) || 0;
        const tb = Date.parse(b.createdAt) || 0;
        return ta !== tb ? ta - tb : a.invoiceRef.localeCompare(b.invoiceRef);
      });
      const paidCount = sortedGroup.filter(isPaidInvoice).length;
      const severity: FindingSeverity = paidCount >= 2 ? "HIGH" : "MEDIUM";
      return { externalId, group: sortedGroup, paidCount, severity };
    })
    .sort((a, b) => {
      const sevDiff = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
      if (sevDiff !== 0) return sevDiff;
      if (b.group.length !== a.group.length) return b.group.length - a.group.length;
      return a.externalId.localeCompare(b.externalId);
    })
    .slice(0, 5);

  for (const item of duplicateExtGroups) {
    const allEvidence = item.group.map((inv) =>
      makeEvidence(
        `${inv.invoiceRef} (${inv.status}, ${formatWibDateTime(inv.paidAt ?? inv.createdAt)})`,
        {
          invoiceRef: inv.invoiceRef,
          at: inv.paidAt ?? inv.createdAt,
          amount: inv.amountFinal,
        },
      ),
    );
    findings.push({
      id: `DUPLICATE_EXTERNAL_ID:${item.externalId}`,
      kind: "DUPLICATE_EXTERNAL_ID",
      severity: item.severity,
      title: `ID eksternal "${item.externalId}" muncul di ${item.group.length} tagihan`,
      reason:
        item.paidCount >= 2
          ? `Terdapat ${item.group.length} tagihan dengan ID eksternal yang sama dan ${item.paidCount} di antaranya berstatus PAID. Kondisi ini berisiko menandakan pesanan atau pembayaran ganda.`
          : `Terdapat ${item.group.length} tagihan memakai ID eksternal "${item.externalId}". Perlu dipastikan apakah tagihan dibuat ulang atau ada duplikasi pengiriman dari sistem tokomu.`,
      tip: "Periksa manual riwayat pesanan dengan ID eksternal tersebut di sistem tokomu sebelum memproses pengiriman atau pengembalian dana.",
      evidence: allEvidence.slice(0, MAX_EVIDENCE_ITEMS),
      evidenceTotal: allEvidence.length,
    });
  }

  // 2. DUPLICATE_PAID_AMOUNT (PAID, paidVia !== CANCELLED, nominal sama, selisih <=10 menit berantai)
  const paidByAmount = new Map<number, Array<{ inv: FindingInvoice; ts: number; atIso: string }>>();
  for (const inv of invoices) {
    if (!isPaidInvoice(inv)) continue;
    const atIso = inv.paidAt ?? inv.createdAt;
    const ts = Date.parse(atIso);
    if (Number.isNaN(ts)) continue;
    const list = paidByAmount.get(inv.amountFinal) ?? [];
    list.push({ inv, ts, atIso });
    paidByAmount.set(inv.amountFinal, list);
  }

  const paidClusters: Array<{
    amount: number;
    items: Array<{ inv: FindingInvoice; ts: number; atIso: string }>;
    severity: FindingSeverity;
  }> = [];

  for (const [amount, items] of paidByAmount.entries()) {
    if (items.length < 2) continue;
    const sorted = [...items].sort((a, b) =>
      a.ts !== b.ts ? a.ts - b.ts : a.inv.invoiceRef.localeCompare(b.inv.invoiceRef),
    );
    let currentCluster: typeof sorted = [];
    for (const entry of sorted) {
      const prev = currentCluster[currentCluster.length - 1];
      if (!prev || entry.ts - prev.ts <= TEN_MINUTES_MS) {
        currentCluster.push(entry);
      } else {
        if (currentCluster.length >= 2) {
          paidClusters.push({
            amount,
            items: currentCluster,
            severity: currentCluster.length >= 3 ? "MEDIUM" : "LOW",
          });
        }
        currentCluster = [entry];
      }
    }
    if (currentCluster.length >= 2) {
      paidClusters.push({
        amount,
        items: currentCluster,
        severity: currentCluster.length >= 3 ? "MEDIUM" : "LOW",
      });
    }
  }

  paidClusters.sort((a, b) => {
    const sevDiff = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
    if (sevDiff !== 0) return sevDiff;
    if (b.items.length !== a.items.length) return b.items.length - a.items.length;
    const ta = a.items[0]?.ts ?? 0;
    const tb = b.items[0]?.ts ?? 0;
    if (ta !== tb) return ta - tb;
    return (a.items[0]?.inv.invoiceRef ?? "").localeCompare(b.items[0]?.inv.invoiceRef ?? "");
  });

  for (const cluster of paidClusters.slice(0, 5)) {
    const firstRef = cluster.items[0]?.inv.invoiceRef ?? "unknown";
    const allEvidence = cluster.items.map((entry) =>
      makeEvidence(`${entry.inv.invoiceRef} pada ${formatWibDateTime(entry.atIso)}`, {
        invoiceRef: entry.inv.invoiceRef,
        at: entry.atIso,
        amount: entry.inv.amountFinal,
      }),
    );
    findings.push({
      id: `DUPLICATE_PAID_AMOUNT:${cluster.amount}:${firstRef}`,
      kind: "DUPLICATE_PAID_AMOUNT",
      severity: cluster.severity,
      title: `${cluster.items.length} pembayaran PAID senilai ${rp(cluster.amount)} dalam 10 menit`,
      reason: `Ada ${cluster.items.length} tagihan PAID dengan nominal akhir sama (${rp(cluster.amount)}) dan waktu berdekatan tidak lebih dari 10 menit. Catatan ini bisa saja berasal dari pembayaran sah pelanggan berbeda yang kebetulan berurutan, jadi periksa referensinya.`,
      tip: "Periksa manual referensi tagihan dan data pelanggan masing-masing untuk memastikan transaksi memang terpisah.",
      evidence: allEvidence.slice(0, MAX_EVIDENCE_ITEMS),
      evidenceTotal: allEvidence.length,
    });
  }

  // 3. AMOUNT_INCONSISTENT
  const inconsistentInvoices = invoices
    .filter((inv) => inv.uniqueCode !== null && inv.amountFinal !== inv.amountBase + inv.uniqueCode)
    .sort((a, b) => a.invoiceRef.localeCompare(b.invoiceRef));

  if (inconsistentInvoices.length > 0) {
    const firstRef = inconsistentInvoices[0]!.invoiceRef;
    const allEvidence = inconsistentInvoices.map((inv) => {
      const expected = inv.amountBase + (inv.uniqueCode ?? 0);
      return makeEvidence(
        `${inv.invoiceRef}: dasar ${rp(inv.amountBase)} + kode ${inv.uniqueCode} = ${rp(expected)}, tercatat ${rp(inv.amountFinal)}`,
        {
          invoiceRef: inv.invoiceRef,
          at: inv.createdAt,
          amount: inv.amountFinal,
        },
      );
    });
    findings.push({
      id: `AMOUNT_INCONSISTENT:${firstRef}`,
      kind: "AMOUNT_INCONSISTENT",
      severity: "MEDIUM",
      title: `${inconsistentInvoices.length} tagihan memiliki selisih nominal akhir`,
      reason: `Ditemukan ${inconsistentInvoices.length} tagihan dengan nominal akhir tidak sama dengan jumlah nominal dasar ditambah kode uniknya.`,
      tip: "Periksa manual detail tagihan tersebut agar pencatatan nominal dasar, kode unik, dan nominal akhir tetap akurat.",
      evidence: allEvidence.slice(0, MAX_EVIDENCE_ITEMS),
      evidenceTotal: allEvidence.length,
    });
  }

  // 4. NOTIFICATION_AMOUNT_MISMATCH
  const mismatchedNotifications = notifications
    .filter((notif) => {
      if (!notif.matchedInvoiceId || notif.parsedAmount === null) return false;
      const inv = invoiceById.get(notif.matchedInvoiceId);
      if (!inv) return false;
      return notif.parsedAmount !== inv.amountFinal;
    })
    .sort((a, b) => {
      const ta = Date.parse(b.createdAt) || 0;
      const tb = Date.parse(a.createdAt) || 0;
      return ta !== tb ? ta - tb : a.id.localeCompare(b.id);
    })
    .slice(0, 5);

  for (const notif of mismatchedNotifications) {
    const inv = invoiceById.get(notif.matchedInvoiceId!)!;
    const sourceLabel = notif.source?.trim() || "Aplikasi tidak tercatat";
    const parsedAmount = notif.parsedAmount!;
    findings.push({
      id: `NOTIFICATION_AMOUNT_MISMATCH:${notif.id}`,
      kind: "NOTIFICATION_AMOUNT_MISMATCH",
      severity: "MEDIUM",
      title: `Nominal notifikasi berbeda dengan tagihan ${inv.invoiceRef}`,
      reason: `Notifikasi dari ${sourceLabel} pada ${formatWibDateTime(notif.createdAt)} terbaca senilai ${rp(parsedAmount)}, sedangkan nominal akhir tagihan ${inv.invoiceRef} adalah ${rp(inv.amountFinal)}.`,
      tip: "Periksa manual mutasi di aplikasi sumber untuk memastikan nominal yang masuk sudah sesuai dengan tagihan.",
      evidence: [
        makeEvidence(
          `Notifikasi ${sourceLabel} (${rp(parsedAmount)}) vs tagihan ${inv.invoiceRef} (${rp(inv.amountFinal)})`,
          {
            invoiceRef: inv.invoiceRef,
            at: notif.createdAt,
            amount: parsedAmount,
          },
        ),
      ],
      evidenceTotal: 1,
    });
  }

  // 5. UNSYNCED_NOTIFICATION
  const pendingByAmount = new Map<number, FindingInvoice[]>();
  for (const inv of invoices) {
    if (inv.status !== "PENDING") continue;
    const list = pendingByAmount.get(inv.amountFinal) ?? [];
    list.push(inv);
    pendingByAmount.set(inv.amountFinal, list);
  }

  const unsyncedMatches = notifications
    .filter((notif) => {
      if (!UNSYNCED_MATCH_RESULTS.has(notif.matchResult)) return false;
      if (notif.parsedAmount === null) return false;
      const pendingList = pendingByAmount.get(notif.parsedAmount);
      return Boolean(pendingList && pendingList.length > 0);
    })
    .sort((a, b) => {
      const ta = Date.parse(b.createdAt) || 0;
      const tb = Date.parse(a.createdAt) || 0;
      return ta !== tb ? ta - tb : a.id.localeCompare(b.id);
    })
    .slice(0, 5);

  for (const notif of unsyncedMatches) {
    const amount = notif.parsedAmount!;
    const sourceLabel = notif.source?.trim() || "Aplikasi tidak tercatat";
    const pendingList = [...(pendingByAmount.get(amount) ?? [])].sort((a, b) =>
      a.invoiceRef.localeCompare(b.invoiceRef),
    );
    const refsPreview = pendingList
      .slice(0, 3)
      .map((i) => i.invoiceRef)
      .join(", ");
    const allEvidence = pendingList.map((inv) =>
      makeEvidence(
        `${sourceLabel} (${formatWibDateTime(notif.createdAt)}) • Tagihan menunggu: ${inv.invoiceRef}`,
        {
          invoiceRef: inv.invoiceRef,
          at: notif.createdAt,
          amount,
        },
      ),
    );

    findings.push({
      id: `UNSYNCED_NOTIFICATION:${notif.id}`,
      kind: "UNSYNCED_NOTIFICATION",
      severity: "MEDIUM",
      title: `Notifikasi ${rp(amount)} belum tersinkronisasi ke tagihan menunggu`,
      reason: `Notifikasi masuk dari ${sourceLabel} pada ${formatWibDateTime(notif.createdAt)} (${notif.matchResult}) memiliki nominal ${rp(amount)} yang cocok dengan ${pendingList.length} tagihan berstatus menunggu (${refsPreview}). Status tagihan TIDAK berubah dari temuan ini.`,
      tip: "Periksa manual di aplikasi sumber dan cocokkan detailnya sebelum menandai apa pun pada tagihan yang masih menunggu.",
      evidence: allEvidence.slice(0, MAX_EVIDENCE_ITEMS),
      evidenceTotal: allEvidence.length,
    });
  }

  // 6. STALE_PENDING & 7. PENDING_BACKLOG (saling eksklusif berdasarkan expiresAt < now)
  const stalePending: FindingInvoice[] = [];
  const activePending: FindingInvoice[] = [];
  for (const inv of invoices) {
    if (inv.status !== "PENDING") continue;
    const expMs = Date.parse(inv.expiresAt);
    if (!Number.isNaN(expMs) && expMs < nowMs) {
      stalePending.push(inv);
    } else {
      activePending.push(inv);
    }
  }

  stalePending.sort((a, b) => {
    const ea = Date.parse(a.expiresAt) || 0;
    const eb = Date.parse(b.expiresAt) || 0;
    return ea !== eb ? ea - eb : a.invoiceRef.localeCompare(b.invoiceRef);
  });

  if (stalePending.length > 0) {
    const firstRef = stalePending[0]!.invoiceRef;
    const severity: FindingSeverity = stalePending.length >= 3 ? "MEDIUM" : "LOW";
    const allEvidence = stalePending.map((inv) =>
      makeEvidence(
        `${inv.invoiceRef} lewat batas ${formatWibDateTime(inv.expiresAt)}`,
        {
          invoiceRef: inv.invoiceRef,
          at: inv.expiresAt,
          amount: inv.amountFinal,
        },
      ),
    );
    findings.push({
      id: `STALE_PENDING:${firstRef}`,
      kind: "STALE_PENDING",
      severity,
      title: `${stalePending.length} tagihan menunggu sudah melewati batas waktu`,
      reason: `Ada ${stalePending.length} tagihan yang masih tercatat berstatus PENDING meskipun waktu kedaluwarsanya sudah lewat dari ${formatWibDateTime(now.toISOString())}.`,
      tip: "Periksa manual apakah ada mutasi masuk di aplikasi sumber sebelum memperbarui atau menutup tagihan yang melewati batas waktu.",
      evidence: allEvidence.slice(0, MAX_EVIDENCE_ITEMS),
      evidenceTotal: allEvidence.length,
    });
  }

  activePending.sort((a, b) => {
    const ca = Date.parse(a.createdAt) || 0;
    const cb = Date.parse(b.createdAt) || 0;
    return ca !== cb ? ca - cb : a.invoiceRef.localeCompare(b.invoiceRef);
  });

  if (activePending.length >= 3) {
    const firstRef = activePending[0]!.invoiceRef;
    const allEvidence = activePending.map((inv) =>
      makeEvidence(
        `${inv.invoiceRef} dibuat ${formatWibDateTime(inv.createdAt)}`,
        {
          invoiceRef: inv.invoiceRef,
          at: inv.createdAt,
          amount: inv.amountFinal,
        },
      ),
    );
    findings.push({
      id: `PENDING_BACKLOG:${firstRef}`,
      kind: "PENDING_BACKLOG",
      severity: "LOW",
      title: `${activePending.length} tagihan aktif masih menunggu pembayaran`,
      reason: `Terdapat ${activePending.length} tagihan belum kedaluwarsa yang masih berstatus menunggu pembayaran. Penumpukan antrean bisa menandakan pembeli batal membayar atau notifikasi belum terbaca.`,
      tip: "Periksa manual notifikasi perangkatmu serta pantau batas kedaluwarsa tagihan yang sedang berjalan.",
      evidence: allEvidence.slice(0, MAX_EVIDENCE_ITEMS),
      evidenceTotal: allEvidence.length,
    });
  }

  // 8. UNUSUAL_BURST
  const hourBuckets = new Map<
    string,
    { key: string; label: string; count: number; firstAt: string }
  >();
  for (const inv of invoices) {
    const info = wibDateHourInfo(inv.createdAt);
    if (!info) continue;
    const existing = hourBuckets.get(info.key);
    if (existing) {
      existing.count += 1;
      if (inv.createdAt < existing.firstAt) existing.firstAt = inv.createdAt;
    } else {
      hourBuckets.set(info.key, {
        key: info.key,
        label: info.label,
        count: 1,
        firstAt: inv.createdAt,
      });
    }
  }

  if (hourBuckets.size >= 4) {
    const counts = [...hourBuckets.values()].map((b) => b.count);
    const medianPerHour = computeMedian(counts);
    const burstBuckets = [...hourBuckets.values()]
      .filter((b) => b.count >= 6 && b.count >= 3 * medianPerHour)
      .sort((a, b) => (b.count !== a.count ? b.count - a.count : a.key.localeCompare(b.key)));

    if (burstBuckets.length > 0) {
      const top = burstBuckets[0]!;
      const medianText = formatNumberId(medianPerHour);
      const allEvidence = burstBuckets.map((b) =>
        makeEvidence(`${b.label}: ${b.count} tagihan (median ${medianText} tagihan/jam)`, {
          at: b.firstAt,
        }),
      );
      findings.push({
        id: `UNUSUAL_BURST:${top.key}`,
        kind: "UNUSUAL_BURST",
        severity: "LOW",
        title: `Lonjakan pembuatan tagihan pada ${top.label}`,
        reason: `Tercatat ${top.count} tagihan dibuat dalam satu jam pada ${top.label}, setidaknya 3 kali lipat dari median ${medianText} tagihan per jam berisi.`,
        tip: "Periksa manual apakah lonjakan ini sesuai dengan promo atau aktivitas tokomu pada jam tersebut.",
        evidence: allEvidence.slice(0, MAX_EVIDENCE_ITEMS),
        evidenceTotal: allEvidence.length,
      });
    }
  }

  // 9. UNUSUAL_AMOUNT
  const paidInvoices = invoices.filter(isPaidInvoice);
  if (paidInvoices.length >= 8) {
    const medianPaid = computeMedian(paidInvoices.map((i) => i.amountFinal));
    const unusualInvoices = paidInvoices
      .filter(
        (inv) =>
          inv.amountFinal >= 5 * medianPaid &&
          inv.amountFinal - medianPaid >= UNUSUAL_AMOUNT_MIN_DIFF,
      )
      .sort((a, b) =>
        b.amountFinal !== a.amountFinal
          ? b.amountFinal - a.amountFinal
          : a.invoiceRef.localeCompare(b.invoiceRef),
      );

    if (unusualInvoices.length > 0) {
      const firstRef = unusualInvoices[0]!.invoiceRef;
      const allEvidence = unusualInvoices.map((inv) =>
        makeEvidence(
          `${inv.invoiceRef}: ${rp(inv.amountFinal)} (median ${rp(medianPaid)})`,
          {
            invoiceRef: inv.invoiceRef,
            at: inv.paidAt ?? inv.createdAt,
            amount: inv.amountFinal,
          },
        ),
      );
      findings.push({
        id: `UNUSUAL_AMOUNT:${firstRef}`,
        kind: "UNUSUAL_AMOUNT",
        severity: "LOW",
        title: `${unusualInvoices.length} transaksi PAID bernominal jauh di atas kebiasaan`,
        reason: `Terdapat ${unusualInvoices.length} transaksi PAID dengan nominal minimal 5 kali median periode ini (${rp(medianPaid)}) dan selisihnya sedikitnya ${rp(UNUSUAL_AMOUNT_MIN_DIFF)}.`,
        tip: "Periksa manual pesanan bernominal besar tersebut untuk memastikan kesesuaian stok atau nilai pesananmu.",
        evidence: allEvidence.slice(0, MAX_EVIDENCE_ITEMS),
        evidenceTotal: allEvidence.length,
      });
    }
  }

  // 10. EXPIRED_RATE_HIGH
  if (invoices.length >= 5) {
    const expiredInvoices = invoices
      .filter(isExpiredInvoice)
      .sort((a, b) => a.invoiceRef.localeCompare(b.invoiceRef));
    const rate = expiredInvoices.length / invoices.length;
    if (rate >= 0.25) {
      const severity: FindingSeverity = rate >= 0.4 ? "HIGH" : "MEDIUM";
      const pctText = `${Math.round(rate * 100)}%`;
      const allEvidence = expiredInvoices.map((inv) =>
        makeEvidence(`${inv.invoiceRef} kedaluwarsa ${formatWibDateTime(inv.expiresAt)}`, {
          invoiceRef: inv.invoiceRef,
          at: inv.expiresAt,
          amount: inv.amountFinal,
        }),
      );
      findings.push({
        id: `EXPIRED_RATE_HIGH:${expiredInvoices.length}-${invoices.length}`,
        kind: "EXPIRED_RATE_HIGH",
        severity,
        title: `Rasio tagihan kedaluwarsa mencapai ${pctText}`,
        reason: `${expiredInvoices.length} dari ${invoices.length} tagihan (${pctText}) berakhir kedaluwarsa tanpa pembayaran.`,
        tip: "Periksa durasi batas waktu tagihan dan pastikan perangkat penerus notifikasi aktif saat jam transaksi ramai.",
        evidence: allEvidence.slice(0, MAX_EVIDENCE_ITEMS),
        evidenceTotal: allEvidence.length,
      });
    }
  }

  // 11. REVENUE_DROP
  if (
    typeof previousRevenue === "number" &&
    typeof currentRevenue === "number" &&
    previousRevenue > 0 &&
    currentRevenue <= 0.8 * previousRevenue
  ) {
    const dropPct = Math.round(((previousRevenue - currentRevenue) / previousRevenue) * 100);
    findings.push({
      id: `REVENUE_DROP:${previousRevenue}-${currentRevenue}`,
      kind: "REVENUE_DROP",
      severity: "MEDIUM",
      title: `Pendapatan turun ${dropPct}% dibanding periode sebelumnya`,
      reason: `Pendapatan periode berjalan (${rp(currentRevenue)}) berada di bawah 80% pendapatan periode pembanding (${rp(previousRevenue)}).`,
      tip: "Bandingkan jumlah transaksi masuk dan rasio kedaluwarsa dengan periode sebelumnya untuk memeriksa penyebab penurunan.",
      evidence: [
        makeEvidence(`Pendapatan periode berjalan: ${rp(currentRevenue)}`, {
          amount: currentRevenue,
        }),
        makeEvidence(`Pendapatan periode sebelumnya: ${rp(previousRevenue)}`, {
          amount: previousRevenue,
        }),
      ],
      evidenceTotal: 2,
    });
  }

  findings.sort((a, b) => {
    const sevDiff = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
    if (sevDiff !== 0) return sevDiff;
    const kindDiff = KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
    if (kindDiff !== 0) return kindDiff;
    return a.id.localeCompare(b.id);
  });

  return findings.slice(0, MAX_TOTAL_FINDINGS);
}

export function buildAutoSummary(input: {
  periodLabel: string;
  currentRevenue: number;
  previousRevenue: number;
  paidCount: number;
  totalInvoices: number;
  pendingCount: number;
  expiredCount: number;
  successRate: number;
  averageOrderValue: number;
  peakHourWindow: string;
  busiestDayName: string;
  findings: TransactionFinding[];
}): string[] {
  const countBySeverity = () => {
    let high = 0;
    let medium = 0;
    let low = 0;
    for (const f of input.findings) {
      if (f.severity === "HIGH") high += 1;
      else if (f.severity === "MEDIUM") medium += 1;
      else low += 1;
    }
    const parts: string[] = [];
    if (high > 0) parts.push(`${high} tinggi`);
    if (medium > 0) parts.push(`${medium} sedang`);
    if (low > 0) parts.push(`${low} rendah`);
    return parts;
  };

  if (input.totalInvoices === 0) {
    const sevParts = countBySeverity();
    if (sevParts.length > 0) {
      return [
        `Belum ada tagihan pada ${input.periodLabel}; tercatat ${input.findings.length} catatan pemeriksaan (${sevParts.join(", ")}).`,
      ];
    }
    return [`Belum ada tagihan pada ${input.periodLabel}.`];
  }

  const lines: string[] = [];
  const rateText = formatNumberId(Number(input.successRate.toFixed(1)));
  lines.push(
    `Pada ${input.periodLabel}, tercatat ${input.totalInvoices} tagihan dengan ${input.paidCount} pembayaran berhasil senilai ${rp(input.currentRevenue)} (tingkat keberhasilan ${rateText}%, rata-rata ${rp(input.averageOrderValue)} per transaksi).`,
  );

  if (input.previousRevenue > 0) {
    const diffPct = Math.abs(
      ((input.currentRevenue - input.previousRevenue) / input.previousRevenue) * 100,
    );
    const diffText = formatNumberId(Number(diffPct.toFixed(1)));
    if (input.currentRevenue > input.previousRevenue) {
      lines.push(
        `Pendapatan kamu naik ${diffText}% dibanding periode sebelumnya (${rp(input.previousRevenue)}).`,
      );
    } else if (input.currentRevenue < input.previousRevenue) {
      lines.push(
        `Pendapatan kamu turun ${diffText}% dibanding periode sebelumnya (${rp(input.previousRevenue)}).`,
      );
    } else {
      lines.push(
        `Pendapatan kamu sama dengan periode sebelumnya (${rp(input.previousRevenue)}).`,
      );
    }
  } else {
    lines.push("Belum ada pendapatan tercatat pada periode pembanding sebelumnya.");
  }

  lines.push(
    `Saat ini terdapat ${input.pendingCount} tagihan menunggu pembayaran dan ${input.expiredCount} tagihan kedaluwarsa.`,
  );

  const hasPeakHour = Boolean(input.peakHourWindow && input.peakHourWindow.trim() !== "-");
  const hasBusiestDay = Boolean(input.busiestDayName && input.busiestDayName.trim() !== "-");
  if (hasPeakHour && hasBusiestDay) {
    lines.push(
      `Aktivitas tagihan paling ramai terjadi pada hari ${input.busiestDayName} pukul ${input.peakHourWindow}.`,
    );
  } else if (hasPeakHour) {
    lines.push(`Jam transaksi paling ramai berada pada pukul ${input.peakHourWindow}.`);
  }

  if (input.findings.length > 0) {
    const sevParts = countBySeverity();
    lines.push(
      `Terdapat ${input.findings.length} catatan pemeriksaan (${sevParts.join(", ")}) yang perlu kamu periksa manual.`,
    );
  }

  return lines.slice(0, 5);
}
