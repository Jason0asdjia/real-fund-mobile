import type { FundSnapshot, ValuationPoint } from "@/lib/types";

export const VALUATION_TIMESERIES_KEY = "real-fund-mobile:valuation-timeseries";
const MAX_POINTS = 240;

const isPlainObject = (value: unknown): value is Record<string, unknown> => value != null && typeof value === "object" && !Array.isArray(value);

const normalizeValuationPoint = (value: unknown): ValuationPoint | null => {
  if (!isPlainObject(value)) return null;
  const date = typeof value.date === "string" ? value.date : "";
  const time = typeof value.time === "string" ? value.time : "";
  const numeric = Number(value.value);
  if (!date || !time || !Number.isFinite(numeric)) return null;
  return { date, time, value: numeric };
};

export const normalizeValuationSeries = (value: unknown): Record<string, ValuationPoint[]> => {
  if (!isPlainObject(value)) return {};
  const normalized: Record<string, ValuationPoint[]> = {};

  Object.entries(value).forEach(([code, points]) => {
    if (!Array.isArray(points)) return;
    const sanitized = points
      .map((item) => normalizeValuationPoint(item))
      .filter((item): item is ValuationPoint => item != null)
      .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))
      .slice(-MAX_POINTS);

    if (sanitized.length > 0) {
      normalized[code] = sanitized;
    }
  });

  return normalized;
};

const readStore = (): Record<string, ValuationPoint[]> => {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(VALUATION_TIMESERIES_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return normalizeValuationSeries(parsed);
  } catch {
    return {};
  }
};

const writeStore = (data: Record<string, ValuationPoint[]>) => {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(VALUATION_TIMESERIES_KEY, JSON.stringify(data));
};

export const getAllValuationSeries = () => readStore();

export const setAllValuationSeries = (value: unknown) => {
  const normalized = normalizeValuationSeries(value);
  writeStore(normalized);
  return normalized;
};

export const clearValuationSeries = (code: string) => {
  const current = readStore();
  if (!(code in current)) return;
  delete current[code];
  writeStore(current);
};

type Quote = Pick<FundSnapshot, "code" | "gsz" | "gztime">;

export const recordValuations = (quotes: Iterable<Quote>) => {
  const all = readStore();
  let changed = false;
  for (const { code, gsz, gztime } of quotes) {
    if (gsz == null || !Number.isFinite(gsz) || !gztime) continue;
    const date = gztime.slice(0, 10);
    const time = gztime.slice(11, 16);
    const existing = all[code] ?? [];
    const index = existing.findIndex((item) => item.date === date && item.time === time);
    if (index >= 0 && existing[index].value === gsz) continue;
    if (index >= 0) existing.splice(index, 1);
    existing.push({ date, time, value: gsz });
    all[code] = existing
      .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))
      .slice(-MAX_POINTS);
    changed = true;
  }
  if (changed) writeStore(all);
  return all;
};

export const recordValuation = (code: string, payload: Omit<Quote, "code">) =>
  recordValuations([{ code, ...payload }])[code] ?? [];
