import { dbError } from "@/lib/db-error";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  buildReportCsv,
  buildReportPdf,
  buildReportSpreadsheetMl,
  REPORT_EXPORT_LIMIT,
  resolveReportRange,
  summarizeReport,
  type ReportPeriodKind,
  type ReportRow,
  type ReportSummary,
} from "@/lib/report-center";

export type ReportQueryInput = {
  kind: ReportPeriodKind;
  customStart?: string | undefined;
  customEnd?: string | undefined;
  source?: string | undefined;
};

export type ReportDownloadItem = {
  id: string;
  format: "CSV" | "PDF" | "XLS";
  periodKind: ReportPeriodKind;
  periodLabel: string | null;
  rangeStart: string | null;
  rangeEnd: string | null;
  sourceFilter: string | null;
  rowCount: number;
  totalRows: number;
  truncated: boolean;
  createdAt: string;
};

type DbError = { message: string; code?: string } | null;

type ReportDownloadDbRow = {
  id: string;
  format: "CSV" | "PDF" | "XLS";
  period_kind: ReportPeriodKind;
  period_label: string | null;
  range_start: string | null;
  range_end: string | null;
  source_filter: string | null;
  row_count: number;
  total_rows: number;
  truncated: boolean;
  created_at: string;
};

/**
 * Tabel report_downloads belum tentu ada di tipe Supabase yang ter-generate
 * (migration dijalankan manual oleh user), jadi aksesnya lewat cast sempit
 * ini. Semua query tetap terfilter merchant_id di pemanggil.
 */
function reportDownloadsTable() {
  const from = supabaseAdmin.from.bind(supabaseAdmin) as unknown as (table: string) => {
    select: (cols: string) => {
      eq: (
        col: string,
        val: string,
      ) => {
        order: (
          col: string,
          opts: { ascending: boolean },
        ) => {
          limit: (
            n: number,
          ) => PromiseLike<{ data: ReportDownloadDbRow[] | null; error: DbError }>;
        };
      };
    };
    insert: (row: Record<string, unknown>) => PromiseLike<{ error: DbError }>;
  };
  return from("report_downloads");
}

function isTableMissing(error: DbError): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    /relation .*report_downloads.* does not exist|could not find the table/i.test(error.message)
  );
}

/**
 * Laporan merchant untuk rentang + filter sumber aplikasi.
 * Semua query terfilter merchant_id. Transaksi sandbox tidak diikutkan
 * (disaring di database, sama seperti ringkasan dashboard/intelligence),
 * jadi total dan ringkasan tidak tercampur data simulasi.
 * Ringkasan dihitung dari baris terambil (maks REPORT_EXPORT_LIMIT);
 * bila truncated, UI menampilkan pemberitahuan jumlah sebenarnya.
 */
export async function getReportForMerchant(
  merchantId: string,
  input: ReportQueryInput,
): Promise<{
  range: ReturnType<typeof resolveReportRange>;
  summary: ReportSummary;
  rows: ReportRow[];
  total: number;
  truncated: boolean;
  sources: string[];
}> {
  const range = resolveReportRange(input.kind, input.customStart, input.customEnd);

  const { data: sourceRows, error: sourceErr } = await supabaseAdmin
    .from("notification_events")
    .select("source")
    .eq("merchant_id", merchantId)
    .not("source", "is", null)
    .order("created_at", { ascending: false })
    .limit(1000);
  if (sourceErr) console.error("Error querying notification sources for report:", sourceErr);
  const sources = [
    ...new Set(
      (sourceRows ?? []).map((r) => r.source?.trim()).filter((v): v is string => Boolean(v)),
    ),
  ].sort((a, b) => a.localeCompare(b, "id-ID"));

  const invoiceColumns =
    "id, invoice_ref, external_id, customer_name, description, amount_base, unique_code, amount_final, status, paid_via, created_at, paid_at, expires_at";
  const buildQuery = () =>
    supabaseAdmin
      .from("invoices")
      .select(invoiceColumns, { count: "exact" })
      .eq("merchant_id", merchantId)
      .gte("created_at", range.startIso)
      .lt("created_at", range.endIso)
      .or("description.is.null,description.not.ilike.%[SANDBOX]%")
      .or("external_id.is.null,external_id.not.ilike.SANDBOX-%");

  type InvoiceRow = {
    id: string;
    invoice_ref: string;
    external_id: string | null;
    customer_name: string | null;
    description: string | null;
    amount_base: number;
    unique_code: number | null;
    amount_final: number;
    status: string;
    paid_via: string | null;
    created_at: string;
    paid_at: string | null;
    expires_at: string;
  };
  const fetched: InvoiceRow[] = [];
  let totalInDb = 0;
  for (let from = 0; from <= REPORT_EXPORT_LIMIT; ) {
    const { data, count, error } = await buildQuery()
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, Math.min(from + 999, REPORT_EXPORT_LIMIT));
    if (error) throw dbError(error);
    totalInDb = count ?? totalInDb;
    const page = (data ?? []) as InvoiceRow[];
    if (page.length === 0) break;
    fetched.push(...page);
    from += page.length;
    if (fetched.length >= totalInDb) break;
  }
  const dbTruncated = totalInDb > REPORT_EXPORT_LIMIT;
  const usable = fetched.slice(0, REPORT_EXPORT_LIMIT);

  const sourceByInvoice = new Map<string, string>();
  const ids = usable.map((inv) => inv.id);
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500);
    const { data: matched, error: matchedErr } = await supabaseAdmin
      .from("notification_events")
      .select("source, matched_invoice_id, created_at")
      .eq("merchant_id", merchantId)
      .in("matched_invoice_id", chunk)
      .not("source", "is", null)
      .order("created_at", { ascending: true })
      .limit(5000);
    if (matchedErr) {
      console.error("Error querying matched notifications for report:", matchedErr);
      break;
    }
    for (const n of matched ?? []) {
      const src = n.source?.trim();
      if (src && n.matched_invoice_id && !sourceByInvoice.has(n.matched_invoice_id)) {
        sourceByInvoice.set(n.matched_invoice_id, src);
      }
    }
  }

  let rows: ReportRow[] = usable.map((inv) => ({
    invoiceRef: inv.invoice_ref,
    externalId: inv.external_id,
    customerName: inv.customer_name,
    description: inv.description,
    amountBase: inv.amount_base,
    uniqueCode: inv.unique_code,
    amountFinal: inv.amount_final,
    status: inv.status,
    paidVia: inv.paid_via,
    sourceApp: sourceByInvoice.get(inv.id) ?? null,
    createdAt: inv.created_at,
    paidAt: inv.paid_at,
    expiresAt: inv.expires_at,
  }));

  const sourceFilter = input.source?.trim().toLowerCase();
  if (sourceFilter) {
    rows = rows.filter((r) => r.sourceApp?.trim().toLowerCase() === sourceFilter);
  }

  const total = sourceFilter ? rows.length : totalInDb;
  const truncated = dbTruncated || total > rows.length;
  const summary = summarizeReport(rows, range, input.kind);
  return { range, summary, rows, total, truncated, sources };
}

export type ExportReportInput = ReportQueryInput & { format: "CSV" | "PDF" | "XLS" };

export type ExportReportResult = {
  filename: string;
  format: "CSV" | "PDF" | "XLS";
  contentType: string;
  content: string;
  encoding: "utf8" | "base64";
  rowCount: number;
  total: number;
  truncated: boolean;
  recorded: boolean;
};

export async function exportReportForMerchant(
  merchantId: string,
  input: ExportReportInput,
): Promise<ExportReportResult> {
  const report = await getReportForMerchant(merchantId, input);
  const filename =
    `laporan-falyzx-${report.range.startDate.replace(/-/g, "")}` +
    `-${report.range.endDate.replace(/-/g, "")}.${input.format.toLowerCase()}`;

  let content = "";
  let contentType = "text/plain; charset=utf-8";
  let encoding: "utf8" | "base64" = "utf8";

  if (input.format === "CSV") {
    content = buildReportCsv(report.rows);
    contentType = "text/csv; charset=utf-8";
  } else if (input.format === "XLS") {
    content = buildReportSpreadsheetMl(
      report.rows,
      `Laporan Transaksi FALYZX (${report.range.label})`,
    );
    contentType = "application/vnd.ms-excel; charset=utf-8";
  } else {
    const nowWib = new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date());
    const pdf = buildReportPdf({
      title: "Laporan Transaksi FALYZX",
      subtitleLines: [
        `Periode: ${report.range.label} (${report.range.startDate} s.d. ${report.range.endDate})`,
        input.source ? `Filter sumber aplikasi: ${input.source}` : "Semua sumber aplikasi",
        `Dibuat ${nowWib} WIB`,
        "Transaksi sandbox tidak diikutkan.",
      ],
      summaryLines: [
        `Total tagihan: ${report.summary.total} (lunas ${report.summary.paidCount}, menunggu ${report.summary.pendingCount}, kedaluwarsa ${report.summary.expiredCount}, dibatalkan ${report.summary.cancelledCount})`,
        `Pendapatan lunas: Rp${report.summary.paidRevenue.toLocaleString("id-ID")}`,
        `Rasio keberhasilan: ${report.summary.successRate}% | Rata-rata nilai lunas: Rp${report.summary.averageOrderValue.toLocaleString("id-ID")}`,
      ],
      rows: report.rows,
      ...(report.truncated
        ? {
            truncatedNote: `Catatan: laporan dibatasi ${REPORT_EXPORT_LIMIT.toLocaleString("id-ID")} baris dari total ${report.total.toLocaleString("id-ID")} tagihan. Persempit rentang untuk hasil utuh.`,
          }
        : {}),
    });
    content = Buffer.from(pdf).toString("base64");
    contentType = "application/pdf";
    encoding = "base64";
  }

  let recorded = true;
  const { error: insertErr } = await reportDownloadsTable().insert({
    merchant_id: merchantId,
    format: input.format,
    period_kind: input.kind,
    period_label: report.range.label,
    range_start: report.range.startDate,
    range_end: report.range.endDate,
    source_filter: input.source?.trim() || null,
    row_count: report.rows.length,
    total_rows: report.total,
    truncated: report.truncated,
  });
  if (insertErr) {
    if (!isTableMissing(insertErr)) {
      console.error("Error recording report download:", insertErr);
    }
    recorded = false;
  }

  return {
    filename,
    format: input.format,
    contentType,
    content,
    encoding,
    rowCount: report.rows.length,
    total: report.total,
    truncated: report.truncated,
    recorded,
  };
}

export async function listReportDownloads(
  merchantId: string,
): Promise<{ available: boolean; items: ReportDownloadItem[] }> {
  const { data, error } = await reportDownloadsTable()
    .select(
      "id, format, period_kind, period_label, range_start, range_end, source_filter, row_count, total_rows, truncated, created_at",
    )
    .eq("merchant_id", merchantId)
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) {
    if (isTableMissing(error)) return { available: false, items: [] };
    throw dbError(error);
  }

  return {
    available: true,
    items: (data ?? []).map((row) => ({
      id: row.id,
      format: row.format,
      periodKind: row.period_kind,
      periodLabel: row.period_label,
      rangeStart: row.range_start,
      rangeEnd: row.range_end,
      sourceFilter: row.source_filter,
      rowCount: row.row_count,
      totalRows: row.total_rows,
      truncated: row.truncated,
      createdAt: row.created_at,
    })),
  };
}
