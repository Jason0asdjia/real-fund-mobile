import { shiftMarketDay, toMarketDay } from "@/lib/time";

export const indexNames = { "000300": "沪深300", "000510": "中证A500" } as const;
export type IndexCode = keyof typeof indexNames;
export type SeriesKey = IndexCode | "pb";
export type IndexDay = {
  date: string;
  close: number;
  pe: number | null;
  change: number | null;
  turnover: number | null;
};
export type PbPoint = { date: string; pb: number };
export type Series = { "000300": IndexDay[]; "000510": IndexDay[]; pb: PbPoint[] };
export const windows = [1, 3, 5, 10, 0] as const;
export type WindowYears = (typeof windows)[number];

export function upsertDates<T extends { date: string }>(prior: T[], incoming: T[]) {
  const byDate = new Map(prior.map((row) => [row.date, row]));
  for (const row of incoming) byDate.set(row.date, row);
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function windowStart(end: string, years: WindowYears) {
  return years ? shiftMarketDay(end, -years, "year").format("YYYY-MM-DD") : "2011-01-01";
}

export function summarizeIndex(series: IndexDay[], start: string) {
  const rows = series.filter((row) => row.date >= start);
  const latest = rows.at(-1);
  if (!latest) return null;
  const peRows = rows.filter((row) => row.pe != null && row.pe > 0);
  const values = peRows.map((row) => row.pe!).sort((a, b) => a - b);
  const n = values.length;
  const median = n ? (values[Math.floor((n - 1) / 2)] + values[Math.floor(n / 2)]) / 2 : null;
  const firstPe = peRows[0]?.date;
  const coverage = firstPe ? toMarketDay(peRows.at(-1)!.date).diff(toMarketDay(firstPe), "year", true) : 0;
  const current = latest.pe;
  const percentile = n && current != null && current > 0
    ? values.filter((pe) => pe <= current).length / n * 100
    : null;
  const band: "低估" | "中性" | "高估" | null = percentile == null ? null : percentile < 30 ? "低估" : percentile > 70 ? "高估" : "中性";

  let peak = rows[0].close;
  let drawdown = 0;
  let mean = 0;
  let sumSquares = 0;
  for (let i = 1; i < rows.length; i++) {
    const close = rows[i].close;
    peak = Math.max(peak, close);
    drawdown = Math.min(drawdown, close / peak - 1);
    const dailyReturn = close / rows[i - 1].close - 1;
    const delta = dailyReturn - mean;
    mean += delta / i;
    sumSquares += delta * (dailyReturn - mean);
  }
  return {
    rows, latest, firstPe, coverage, median, percentile, band,
    min: values[0] ?? null, max: values.at(-1) ?? null,
    earningsYield: current && current > 0 ? 100 / current : null,
    change: rows.length > 1 ? (latest.close / rows[0].close - 1) * 100 : null,
    drawdown: rows.length > 1 ? drawdown * 100 : null,
    volatility: rows.length > 2 ? Math.sqrt(252 * sumSquares / (rows.length - 2)) * 100 : null,
  };
}

export type IndexStats = NonNullable<ReturnType<typeof summarizeIndex>>;
export const horizons = { 126: "半年", 252: "1年", 756: "3年" } as const;
const limits = [10, 11, 12, 13, 14, 15, 17, 20, Infinity];

export function winRates(series: IndexDay[], horizon: keyof typeof horizons) {
  const buckets = limits.map((upper, i) => ({
    label: i === 0 ? "<10" : upper === Infinity ? "≥20" : `${limits[i - 1]}–${upper}`,
    count: 0, wins: 0, total: 0,
  }));
  const bin = (pe: number) => limits.findIndex((limit) => pe < limit);
  // 持有期按完整价格序列计数，买入日缺 PE 才跳过该样本。
  for (let i = 0; i + horizon < series.length; i++) {
    const { pe, close } = series[i];
    if (pe == null || pe <= 0) continue;
    const bucket = buckets[bin(pe)];
    const change = (series[i + horizon].close / close - 1) * 100;
    bucket.count++;
    if (change > 0) bucket.wins++;
    bucket.total += change;
  }
  const pe = series.at(-1)?.pe;
  return buckets.map(({ label, count, wins, total }, i) => ({
    label, count, current: pe != null && pe > 0 && bin(pe) === i,
    rate: count ? wins / count * 100 : null,
    average: count ? total / count : null,
  }));
}
