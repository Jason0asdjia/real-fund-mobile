import assert from "node:assert/strict";
import test from "node:test";

import { shiftMarketDay } from "@/lib/time";
import { recordValuations, VALUATION_TIMESERIES_KEY } from "@/lib/valuation-timeseries";

test("多基金估值按批写入，跳过重复值，同分钟修正并保留最近 240 点", (t) => {
  let stored: string | null = null;
  let writes = 0;
  const localStorage = {
    getItem: () => stored,
    setItem(key: string, value: string) {
      assert.equal(key, VALUATION_TIMESERIES_KEY);
      writes++;
      stored = value;
    },
  };
  Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage } });
  t.after(() => { Reflect.deleteProperty(globalThis, "window"); });

  const quotes = Array.from({ length: 241 }, (_, i) => ({
    code: "001001", gsz: i + 1, gztime: shiftMarketDay("2025-01-01", i).format("YYYY-MM-DD") + " 14:50",
  }));
  const latest = quotes[240];
  const batch = [latest, { ...latest, code: "001002" }];
  const initial = recordValuations([...quotes, ...batch]);
  assert.equal(writes, 1);
  assert.equal(initial["001001"].length, 240);
  assert.equal(initial["001001"][0].value, 2);
  assert.equal(initial["001002"].length, 1);
  recordValuations(batch);
  assert.equal(writes, 1);
  const revised = recordValuations([{ ...latest, gsz: 1.23 }]);
  assert.equal(writes, 2);
  assert.equal(revised["001001"].at(-1)?.value, 1.23);
  assert.equal(revised["001001"].at(-2)?.value, 240);
});
