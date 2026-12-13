import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { ReportSummary } from "@/lib/report-center";
import type { ReportDownloadItem } from "@/lib/reports.server";

export type { ReportDownloadItem };

/**
 * Server function Pusat Laporan. Merchant selalu dari sesi login
 * (ensureMerchant), semua query di reports.server terfilter merchant_id.
 * Riwayat unduhan degrade gracefully bila migration
 * 20261213050000_report_downloads belum dijalankan user.
 */
const reportQuerySchema = z.object({
  kind: z.enum(["DAILY", "WEEKLY", "MONTHLY", "CUSTOM"]),
  customStart: z.string().max(10).optional(),
  customEnd: z.string().max(10).optional(),
  source: z.string().max(80).optional(),
});

export type ReportQueryInput = z.infer<typeof reportQuerySchema>;

export type GetReportResult = {
  range: {
    startIso: string;
    endIso: string;
    startDate: string;
    endDate: string;
    label: string;
    dayCount: number;
  };
  summary: ReportSummary;
  total: number;
  truncated: boolean;
  sources: string[];
};

export const getReport = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => reportQuerySchema.parse(input))
  .handler(async ({ data, context }): Promise<GetReportResult> => {
    const { ensureMerchant } = await import("@/lib/merchant.server");
    const { getReportForMerchant } = await import("@/lib/reports.server");
    const merchant = await ensureMerchant(context.userId);
    const { rows: _rows, ...report } = await getReportForMerchant(merchant.id, data);
    return report;
  });

const exportReportSchema = reportQuerySchema.extend({
  format: z.enum(["CSV", "PDF", "XLS"]),
});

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

export const exportReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => exportReportSchema.parse(input))
  .handler(async ({ data, context }): Promise<ExportReportResult> => {
    const { ensureMerchant } = await import("@/lib/merchant.server");
    const { exportReportForMerchant } = await import("@/lib/reports.server");
    const merchant = await ensureMerchant(context.userId);
    return exportReportForMerchant(merchant.id, data);
  });

export const listReportDownloads = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(
    async ({ context }): Promise<{ available: boolean; items: ReportDownloadItem[] }> => {
      const { ensureMerchant } = await import("@/lib/merchant.server");
      const { listReportDownloads: listDownloads } = await import("@/lib/reports.server");
      const merchant = await ensureMerchant(context.userId);
      return listDownloads(merchant.id);
    },
  );
