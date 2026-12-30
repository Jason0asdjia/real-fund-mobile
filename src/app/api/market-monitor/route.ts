import { unstable_cache } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { type IndexCode, type IndexDay, type PbPoint, upsertDates } from "@/lib/index-valuation";
import { formatMarketDate, indexUpdateDay, nowInMarket, shiftMarketDay, todayInMarket } from "@/lib/time";

export const dynamic = "force-dynamic";

const numberOrNull = (value: unknown) => {
  if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) return null;
  return Number.isFinite(Number(value)) ? Number(value) : null;
};

async function requestRows<T>(url: string, parse: (data: unknown) => T[]) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(url, {
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
        headers: { "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36" },
      });
      if (response.ok) {
        const rows = parse((await response.json()).data);
        if (rows.length) return rows;
      }
    } catch {
      // 上游超时或返回非 JSON 时重试一次。
    }
  }
  throw new Error("指数数据暂不可用");
}

function getPrices(code: IndexCode, start: string, end: string) {
  const params = new URLSearchParams({
    indexCode: code, startDate: start.replaceAll("-", ""), endDate: end.replaceAll("-", ""),
  });
  return requestRows<IndexDay>(`https://www.csindex.com.cn/csindex-home/perf/index-perf?${params}`, (data) => {
    if (!Array.isArray(data)) return [];
    const result: IndexDay[] = [];
    for (const row of data) {
      const close = numberOrNull(row?.close);
      const raw = String(row?.tradeDate);
      if (!close || close <= 0 || row.indexCode !== code || !/^\d{8}$/.test(raw)) continue;
      const date = raw.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");
      if (date < start || date > end) continue;
      const pe = numberOrNull(row.peg);
      result.push({
        date, close, pe: pe && pe > 0 && (code !== "000510" || date >= "2024-09-03") ? pe : null,
        change: numberOrNull(row.changePct), turnover: numberOrNull(row.tradingValue),
      });
    }
    return upsertDates([], result);
  });
}

function getPb() {
  return requestRows<PbPoint>("https://danjuanfunds.com/djapi/index_eva/pb_history/SH000300?day=all", (data) => {
    const rows = (data as { index_eva_pb_growths?: unknown })?.index_eva_pb_growths;
    if (!Array.isArray(rows)) return [];
    const result: PbPoint[] = [];
    for (const row of rows) {
      const pb = numberOrNull(row?.pb);
      const ts = numberOrNull(row?.ts);
      if (pb && pb > 0 && ts && ts > 0 && ts <= Date.now()) result.push({ date: formatMarketDate(ts), pb });
    }
    return upsertDates([], result);
  });
}

// 定时任务和页面共享最近两周的增量。历史数据按需加载，手动刷新直连上游。
const recent = unstable_cache(
  (code: IndexCode, start: string, end: string, _period: string) => getPrices(code, start, end),
  ["index-quotes-v1"], { revalidate: 43200 },
);
const fullHistory = unstable_cache(
  (code: IndexCode, end: string) => getPrices(code, "2011-01-01", end),
  ["index-history-v1"], { revalidate: 86400 },
);
const weekly = unstable_cache((_period: string) => getPb(), ["index-pb-v1"], { revalidate: 43200 });

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  const since = params.get("since");
  const today = todayInMarket();
  const start = shiftMarketDay(today, -14).format("YYYY-MM-DD");
  const hour = nowInMarket().hour();
  const period = indexUpdateDay() + (hour >= 7 && hour < 19 ? "-am" : "-pm");
  const manual = params.get("manual") === "1";
  if (!code) {
    const results = await Promise.allSettled([
      recent("000300", start, today, period), recent("000510", start, today, period), weekly(period),
    ]);
    const ok = results.every((result) => result.status === "fulfilled");
    return NextResponse.json({ ok }, { status: ok ? 200 : 502 });
  }
  if ((code !== "000300" && code !== "000510" && code !== "pb") ||
      (since && (!/^\d{4}-\d{2}-\d{2}$/.test(since) || since < "2011-01-01" || since > today))) {
    return NextResponse.json({ error: "参数无效" }, { status: 400 });
  }
  try {
    if (code === "pb") return NextResponse.json(await (manual ? getPb() : weekly(period)));
    const from = since ? shiftMarketDay(since, -14).format("YYYY-MM-DD") : "2011-01-01";
    const history = !since && !manual
      ? fullHistory(code, today)
      : !since || since < start ? getPrices(code, from, today) : [];
    const [past, latest] = await Promise.all([
      history,
      manual ? getPrices(code, start, today) : recent(code, start, today, period),
    ]);
    return NextResponse.json(upsertDates(past, latest));
  } catch {
    return NextResponse.json({ error: "数据源暂不可用" }, { status: 502 });
  }
}
