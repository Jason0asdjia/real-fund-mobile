import assert from "node:assert/strict";
import test from "node:test";

import { buildCloudPayloadFromState, hydrateAppStateFromCloudPayload } from "@/lib/cloud-user-data";
import { readSearchNav } from "@/lib/fund-api";
import { orderFunds } from "@/lib/portfolio";
import { computeAppStateContentHash, defaultAppState, normalizeAppState } from "@/lib/storage";

const funds = ["100001", "100002", "100003"].map((code) => ({ code, name: "基金" + code, dwjz: "1.20" }));

test("排序只改变顺序，持仓、报价和基金配置保持不变，本地与同步数据均可恢复顺序", () => {
  const original = { ...defaultAppState, funds };
  const codes = ["100003", "100001", "100002"];
  const next = { ...original, funds: orderFunds(funds, codes) };
  assert.notEqual(computeAppStateContentHash(next), computeAppStateContentHash(original));
  assert.equal(next.funds[0], funds[2]);
  assert.deepEqual(normalizeAppState(next).funds.map((fund) => fund.code), codes);
  const cloud = buildCloudPayloadFromState(next);
  assert.deepEqual(hydrateAppStateFromCloudPayload(cloud).funds.map((fund) => fund.code), codes);
});

test("排序期间新增基金保留位置，已删除的基金和重复代码不写回", () => {
  const draft = ["100003", "100003", "100004", "100001"];
  assert.deepEqual(orderFunds(funds, draft), [funds[2], funds[1], funds[0]]);
  assert.deepEqual(orderFunds(funds, []), funds);
});

test("搜索快照只展示匹配基金代码、有日期且为正数的单位净值", () => {
  const info = { FCODE: "100001", FSRQ: "20251230", DWJZ: 1.2345 };
  assert.deepEqual(readSearchNav("100001", info), { date: "2025-12-30", value: "1.2345" });
  assert.equal(readSearchNav("100002", info), undefined);
  assert.equal(readSearchNav("100001", { ...info, FSRQ: "" }), undefined);
  for (const DWJZ of [null, "", 0, -1, "无", Infinity]) {
    assert.equal(readSearchNav("100001", { ...info, DWJZ }), undefined);
  }
});
