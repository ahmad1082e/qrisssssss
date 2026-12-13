/**
 * Joy Intelligence AI — sisi server.
 *
 * Kunci Gemini hanya dari env server GEMINI_API_KEY, tidak pernah masuk
 * kode/repo/frontend. Bila env belum ada, fitur berkeadaan jujur
 * "belum aktif" dan ringkasan deterministik tetap jalan.
 * AI hanya membaca agregat anonim dan menyarankan; tidak ada jalur dari
 * sini yang mengubah data keuangan atau status transaksi.
 */
import {
  buildJoyAggregate,
  buildJoyPrompt,
  JOY_MODELS,
  parseGeminiText,
  shouldRotateJoyModel,
  type JoyMode,
} from "@/lib/joy-ai";
import { computeSalesReport, type SalesReportTimeframe } from "@/lib/intelligence.server";
import { untypedTable } from "@/lib/untyped-db.server";

export type JoyStatus = {
  active: boolean;
  models: readonly string[];
  dailyLimitPerMerchant: number;
  usedToday: number;
  remainingToday: number;
};

export type JoyAnswer = {
  active: boolean;
  source: "ai" | "deterministic";
  mode: JoyMode;
  text: string;
  model: string | null;
  generatedAt: string;
  cached: boolean;
  notice: string | null;
};

/** Hemat kuota gratis: maksimal panggilan AI per merchant per hari. */
const DAILY_LIMIT = 10;
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const TIMEOUT_MS = 20_000;

const usageStore = new Map<string, { date: string; used: number }>();
const cacheStore = new Map<string, { at: number; answer: JoyAnswer }>();

function wibDate(): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jakarta" }).format(new Date());
}

function usedToday(merchantId: string): number {
  const entry = usageStore.get(merchantId);
  return entry && entry.date === wibDate() ? entry.used : 0;
}

export function getJoyStatus(merchantId: string): JoyStatus {
  const used = usedToday(merchantId);
  return {
    active: Boolean(process.env["GEMINI_API_KEY"]?.trim()),
    models: JOY_MODELS,
    dailyLimitPerMerchant: DAILY_LIMIT,
    usedToday: used,
    remainingToday: Math.max(0, DAILY_LIMIT - used),
  };
}

async function callGemini(prompt: string): Promise<{ text: string; model: string }> {
  const apiKey = process.env["GEMINI_API_KEY"]?.trim();
  if (!apiKey) throw new Error("GEMINI_API_KEY belum ada");
  let lastError = "Semua model gratis sedang tidak tersedia.";
  for (const model of JOY_MODELS) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.2, maxOutputTokens: 700 },
          }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        },
      );
      if (!res.ok) {
        lastError =
          res.status === 429
            ? "Kuota model gratis hari ini habis di semua model yang dicoba."
            : `Model ${model} menjawab ${res.status}.`;
        if (shouldRotateJoyModel(res.status)) continue;
        break;
      }
      const text = parseGeminiText(await res.json());
      if (text) return { text, model };
      lastError = `Model ${model} menjawab tanpa teks.`;
    } catch (err) {
      // Timeout/jaringan: coba model berikutnya, jangan mengarang hasil.
      lastError =
        err instanceof Error && err.name === "TimeoutError"
          ? `Model ${model} tidak menjawab dalam ${TIMEOUT_MS / 1000} detik.`
          : `Model ${model} gagal dihubungi.`;
    }
  }
  throw new Error(lastError);
}

async function recordAnalysis(
  merchantId: string,
  mode: JoyMode,
  model: string,
  text: string,
): Promise<void> {
  try {
    await untypedTable("joy_analyses").insert({
      merchant_id: merchantId,
      mode,
      model,
      result_text: text.slice(0, 4000),
    });
  } catch {
    // Tabel belum ada (migration belum jalan): hasil tetap dikembalikan.
  }
}

export async function askJoy(
  merchantId: string,
  mode: JoyMode,
  timeframe: SalesReportTimeframe,
  question?: string,
): Promise<JoyAnswer> {
  const overview = await computeSalesReport(merchantId, timeframe);
  const deterministic = overview.autoSummary.filter(Boolean).join("\n");
  const status = getJoyStatus(merchantId);

  if (!status.active) {
    return {
      active: false,
      source: "deterministic",
      mode,
      text: deterministic,
      model: null,
      generatedAt: new Date().toISOString(),
      cached: false,
      notice:
        "Joy AI belum aktif di server ini. Yang tampil ringkasan otomatis dari aturan tetap, bukan jawaban AI.",
    };
  }

  const cacheKey = `${merchantId}:${mode}:${timeframe}:${wibDate()}:${mode === "QUESTION" ? (question ?? "").slice(0, 80) : ""}`;
  const cached = cacheStore.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return { ...cached.answer, cached: true };
  }

  if (status.remainingToday <= 0) {
    return {
      active: true,
      source: "deterministic",
      mode,
      text: deterministic,
      model: null,
      generatedAt: new Date().toISOString(),
      cached: false,
      notice: `Batas ${DAILY_LIMIT} analisis AI per hari untuk toko kamu sudah tercapai. Yang tampil ringkasan otomatis.`,
    };
  }

  const aggregate = buildJoyAggregate({
    periodLabel: overview.periodLabel,
    comparisonLabel: overview.comparisonLabel,
    metrics: overview.metrics,
    trendPoints: overview.revenueTrendAnalysis.trendPoints,
    peakHourWindow: overview.transactionPatternAnalysis.peakHourWindow,
    peakHourSharePct: overview.transactionPatternAnalysis.peakHourSharePct,
    busiestDayName: overview.transactionPatternAnalysis.busiestDayName,
    ticketSizes: overview.transactionPatternAnalysis.ticketSizeDistribution,
    statusDistribution: overview.statusDistribution,
    topChannels: overview.topChannels,
    notificationSources: overview.notificationSources,
    findings: overview.findings,
    systemPerformance: overview.systemPerformance,
  });

  usageStore.set(merchantId, { date: wibDate(), used: usedToday(merchantId) + 1 });
  const { text, model } = await callGemini(buildJoyPrompt(mode, aggregate, question));
  const answer: JoyAnswer = {
    active: true,
    source: "ai",
    mode,
    text,
    model,
    generatedAt: new Date().toISOString(),
    cached: false,
    notice: null,
  };
  cacheStore.set(cacheKey, { at: Date.now(), answer });
  await recordAnalysis(merchantId, mode, model, text);
  return answer;
}
