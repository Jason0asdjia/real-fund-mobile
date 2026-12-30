import assert from "node:assert/strict";
import test from "node:test";

import { type IndexDay, summarizeIndex, upsertDates, windowStart, winRates } from "@/lib/index-valuation";
import { shiftMarketDay } from "@/lib/time";

const start = "2024-09-03";
function day(i: number, pe: number | null, close = 100): IndexDay {
  return { date: shiftMarketDay(start, i).format("YYYY-MM-DD"), pe, close, change: null, turnover: null };
}

test("分位按有效 PE 排名，30% 和 70% 均归入中性", () => {
  for (const [current, band] of [[2, "低估"], [3, "中性"], [7, "中性"], [8, "高估"]] as const) {
    const values = [1,2,3,4,5,6,7,8,9,10].filter((pe) => pe !== current);
    const rows = [null, ...values, current].map((pe, i) => day(i, pe));
    const stats = summarizeIndex(rows, start)!;
    assert.equal(stats.band, band);
    assert.equal(stats.percentile, current * 10);
    assert.equal(stats.earningsYield, 100 / current);
    assert.equal(stats.firstPe, rows[1].date);
    assert.equal(stats.median, 5.5);
  }
});

test("最新 PE 缺失时不沿用旧信号，收盘点位仍计入回撤和年化波动率", () => {
  const rows = [day(0, 10), day(1, 18, 80), day(2, null, 120)];
  const stats = summarizeIndex(rows, start)!;
  assert.equal(stats.band, null);
  assert.equal(stats.percentile, null);
  assert.equal(stats.median, 14);
  assert.ok(Math.abs(stats.change! - 20) < 1e-8);
  assert.ok(Math.abs(stats.drawdown! + 20) < 1e-8);
  assert.ok(Math.abs(stats.volatility! - Math.sqrt(252 * 0.245) * 100) < 1e-8);
  assert.equal(summarizeIndex(rows, rows[1].date)?.median, 18);
  assert.equal(summarizeIndex(rows, "2025-01-01"), null);
});

test("历史增量按日覆盖并排序，窗口起点兼容闰年", () => {
  assert.deepEqual(upsertDates([day(1, 11)], [day(1, 10), day(0, 9)]), [day(0, 9), day(1, 10)]);
  assert.equal(windowStart("2024-02-29", 1), "2023-02-28");
  assert.equal(windowStart("2024-02-29", 0), "2011-01-01");
});

test("九档按买入日划分，持有期包含无 PE 的交易日，持平不计胜", () => {
  const entries = [9, 10, 11, 12, 13, 14, 15, 17, 20, 20];
  for (const horizon of [126, 252, 756] as const) {
    const rows = Array.from({ length: horizon + entries.length }, (_, i) =>
      day(i, entries[i] ?? null, i < horizon ? 100 : 110));
    rows[rows.length - 1] = day(rows.length - 1, 15, 100);
    const buckets = winRates(rows, horizon);
    assert.deepEqual(buckets.map((b) => b.count), [1,1,1,1,1,1,1,1,2]);
    assert.equal(buckets[0].rate, 100);
    assert.equal(buckets[8].rate, 50);
    assert.ok(Math.abs(buckets[8].average! - 5) < 1e-8);
    assert.equal(buckets.find((b) => b.current)?.label, "15–17");
    assert.equal(winRates(rows.slice(0, horizon), horizon)[0].rate, null);
  }
});
