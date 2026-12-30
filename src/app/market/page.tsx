"use client";

import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { memo, useMemo, useState } from "react";
import { useAppState } from "@/components/app-provider";
import { useIndexMonitor } from "@/components/use-index-monitor";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { MobilePage, PageHeader } from "@/components/ui/mobile-page";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SeriesChart } from "@/components/ui/series-chart";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  horizons, indexNames, summarizeIndex, windowStart, windows, winRates,
  type IndexCode, type IndexDay, type IndexStats, type PbPoint, type WindowYears,
} from "@/lib/index-valuation";
import { isIndexSnapshotCurrent, marketDateOrdinal, toMarketDay, todayInMarket } from "@/lib/time";
import "./monitor.css";

const codes: IndexCode[] = ["000300", "000510"];
const colors = { "000300": "var(--csi300)", "000510": "var(--a500)" };
const signals = { 低估: "定投", 中性: "按计划", 高估: "暂停" };
const periodOptions = windows.map((key) => ({ key, label: key ? `近${key}年` : "全部" }));
const holdOptions = ([126, 252, 756] as const).map((key) => ({ key, label: horizons[key] }));
const fixed = (v?: number | null, decimals = 2) => v == null ? "—" : v.toFixed(decimals);
const percent = (v?: number | null, signed = false) => v == null ? "—" : `${signed && v > 0 ? "+" : ""}${fixed(v)}%`;
const tone = (v: number | null) => !v ? "" : v > 0 ? "positive" : "negative";
type Summary = { code: IndexCode; stats: IndexStats };

function QuoteCard({ code, stats, unavailable }: Summary & { unavailable: boolean }) {
  const { latest, band, percentile, median, earningsYield, change } = stats;
  const current = !unavailable && isIndexSnapshotCurrent(latest.date);
  return (
    <Card className="quote-card min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h2 style={{ color: colors[code] }}>{indexNames[code]}</h2>
        {band && <span className="band" data-band={band}>{band}</span>}
      </div>
      <div className="note">{latest.date}</div>
      <div className="mt-2 flex flex-wrap items-baseline justify-between gap-1">
        <b>{fixed(latest.close)}</b><span className={tone(latest.change)}>{percent(latest.change, true)}</span>
      </div>
      <div className="note mt-3">PE (TTM)</div>
      <div className="text-2xl font-bold">{fixed(latest.pe)}</div>
      <div className="meter">{percentile != null && <i style={{ left: `${percentile}%` }} />}</div>
      <dl>
        <div><dt>PE 分位</dt><dd>{percent(percentile)}</dd></div>
        <div className="signal"><dt>定投参考</dt><dd data-band={band}>{current && band ? signals[band] : "待更新"}</dd></div>
        <div><dt>盈利收益率</dt><dd>{percent(earningsYield)}</dd></div>
        <div><dt>PE 中位数</dt><dd>{fixed(median)}</dd></div>
        <div><dt>区间涨跌</dt><dd className={tone(change)}>{percent(change, true)}</dd></div>
      </dl>
    </Card>
  );
}

const Comparison = memo(function Comparison({ summaries, pe }: { summaries: Summary[]; pe?: boolean }) {
  const days = new Map<string, Record<string, number | string | null> & { date: string }>();
  const lines = summaries.map(({ code, stats }) => {
    const key = "i" + code;
    for (const row of stats.rows) {
      const item = days.get(row.date) ?? { date: row.date };
      item[key] = pe ? row.pe : row.close / stats.rows[0].close * 100;
      days.set(row.date, item);
    }
    return { key, name: indexNames[code], color: colors[code], reference: pe ? stats.median : null };
  });
  const data = Array.from(days.values()).sort((a, b) => a.date.localeCompare(b.date));
  return (
    <Card className="panel">
      <h2>{pe ? "市盈率走势" : "归一化点位"}</h2>
      <div className="note">{pe ? "PE (TTM) · 虚线为各自窗口中位数" : "各指数窗口起点为 100"}</div>
      <SeriesChart lines={lines} data={data} tooltip={!pe} />
      <div className="flex flex-wrap justify-center gap-x-5 gap-y-1 text-xs font-semibold">
        {lines.map((line) => <span key={line.key} style={{ color: line.color }}>
          ● {line.name} {pe ? fixed(line.reference) : ""}
        </span>)}
      </div>
    </Card>
  );
});

function WindowTable({ summaries }: { summaries: Summary[] }) {
  return (
    <Card className="panel">
      <h2>窗口统计</h2>
      <div className="note">向左滑动查看全部指标 · 成交额单位为亿元</div>
      <div className="overflow-x-auto">
        <Table className="min-w-[700px] table-fixed">
          <TableHeader><TableRow>
            {["指数", "PE 区间", "PE 中位数", "区间涨跌", "最大回撤", "年化波动率", "最新成交额"].map((label) =>
              <TableHead key={label} className={label === "PE 区间" ? "w-32" : ""}>{label}</TableHead>)}
          </TableRow></TableHeader>
          <TableBody>{summaries.map(({ code, stats }) => (
            <TableRow key={code}>
              <TableCell>{indexNames[code]}</TableCell>
              <TableCell>{stats.median == null ? "—" : `${fixed(stats.min)}–${fixed(stats.max)}`}</TableCell>
              <TableCell>{fixed(stats.median)}</TableCell>
              <TableCell>{percent(stats.change, true)}</TableCell>
              <TableCell>{percent(stats.drawdown)}</TableCell>
              <TableCell>{percent(stats.volatility)}</TableCell>
              <TableCell>{fixed(stats.latest.turnover)}</TableCell>
            </TableRow>
          ))}</TableBody>
        </Table>
      </div>
    </Card>
  );
}

const WinRateTable = memo(function WinRateTable({ series }: { series: IndexDay[] }) {
  const [hold, setHold] = useState<keyof typeof horizons>(252);
  const results = winRates(series, hold);
  const current = results.find((row) => row.current);
  return (
    <Card className="panel">
      <h2>沪深300 · PE 分档胜率</h2>
      <div className="note mb-3">全部历史 · 持有 {hold} 个交易日 · 不受上方窗口影响</div>
      <SegmentedControl label="持有期" value={hold} options={holdOptions} onChange={setHold} />
      <Table>
        <TableHeader><TableRow>
          {["买入 PE", "胜率", "平均收益", "样本数"].map((label) => <TableHead key={label}>{label}</TableHead>)}
        </TableRow></TableHeader>
        <TableBody>{results.map((row) => (
          <TableRow key={row.label} aria-current={row.current}>
            <TableCell>{row.label}{row.current && <span className="current">当前</span>}</TableCell>
            <TableCell>{percent(row.rate)}</TableCell>
            <TableCell className={tone(row.average)}>{percent(row.average, true)}</TableCell>
            <TableCell>{row.count}</TableCell>
          </TableRow>
        ))}</TableBody>
      </Table>
      <div className="my-2 text-[13px] font-semibold">
        {current ? `当前 PE ${fixed(series.at(-1)?.pe)} 位于 ${current.label} 档，历史持有${horizons[hold]}${current.rate == null ? "暂无到期样本" : "胜率为 " + percent(current.rate)}。` : "最新交易日暂无有效 PE。"}
      </div>
      <div className="note">价格指数不含股息。每个买入日为一个样本，持有期重叠，历史表现不代表未来。中证A500 的 PE 历史过短，暂不统计胜率。</div>
    </Card>
  );
});

const PbChart = memo(function PbChart({ rows, start }: { rows: PbPoint[]; start: string }) {
  const data = [];
  let prior: string | undefined;
  let lastDay = 0;
  for (const row of rows) {
    if (row.date < start) continue;
    const day = marketDateOrdinal(row.date);
    if (prior && day - lastDay > 11) {
      data.push({ date: toMarketDay(prior).add(7, "day").format("YYYY-MM-DD"), pb: null });
    }
    data.push(row);
    prior = row.date;
    lastDay = day;
  }
  return (
    <Card className="panel">
      <h2>沪深300 · 市净率</h2>
      <div className="note">蛋卷基金 · 周频 PB · {prior ?? "暂无数据"}　{fixed(data.at(-1)?.pb, 3)}</div>
      <SeriesChart data={data} lines={[{ name: "PB", key: "pb", color: colors["000300"] }]} height={150} precision={3} />
      <div className="note">仅展示沪深300，暂无中证A500 的公开 PB 历史。</div>
    </Card>
  );
});

export default function MarketPage() {
  const { state } = useAppState();
  const { cache, errors, pending, refresh, storageError } = useIndexMonitor(state.refreshMs);
  const loading = pending.length > 0;
  const [years, setYears] = useState<WindowYears>(5);
  const end = codes.map((code) => cache[code]?.rows.at(-1)?.date ?? "").sort().at(-1) || todayInMarket();
  const start = useMemo(() => windowStart(end, years), [end, years]);
  const { "000300": hs300, "000510": csi500 } = cache;
  const summaries = useMemo(() => codes.flatMap((code) => {
    const snapshot = code === "000300" ? hs300 : csi500;
    const stats = summarizeIndex(snapshot?.rows ?? [], start);
    return stats ? [{ code, stats }] : [];
  }), [hs300, csi500, start]);
  const a500 = summaries.find((row) => row.code === "000510")?.stats;

  return (
    <MobilePage className="index-monitor">
      <PageHeader title="指数估值">
        <Link href="/market/quotes" className="text-sm font-semibold">行情</Link>
        <Button variant="outline" className="gap-1" disabled={loading} onClick={() => void refresh(true)}>
          <RefreshCw size={15} className={loading ? "animate-spin" : ""} />刷新
        </Button>
      </PageHeader>
      <div className="shrink-0 px-3 pb-3">
        <SegmentedControl label="估值窗口" value={years} options={periodOptions} onChange={setYears} />
      </div>
      <main className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 pb-5">
        {errors.length > 0 && <div role="alert" className="text-sm text-amber-700">
          {errors.map((key) => key === "pb" ? "沪深300 PB" : indexNames[key]).join("、")} 更新失败，已有缓存将保留。
        </div>}
        {storageError && <div className="note">无法写入本地缓存，当前数据仅本次可用。</div>}
        <div className="grid grid-cols-2 gap-2.5">
          {codes.map((code) => {
            const summary = summaries.find((row) => row.code === code);
            return summary ? <QuoteCard key={code} {...summary} unavailable={pending.includes(code) || errors.includes(code)} /> : (
              <Card key={code} className="quote-card">
                <h2>{indexNames[code]}</h2>
                <div className="note mt-3" role="status">{pending.includes(code) ? "正在读取历史数据…" : "暂无数据，请刷新"}</div>
              </Card>
            );
          })}
        </div>
        <div className="note px-1">
          分位低于 30% 定投，30%–70% 按计划，高于 70% 暂停。仅供参考，不会自动交易。
          {a500?.firstPe && <div>中证A500 的 PE 数据自 2024-09-03 起，当前窗口覆盖 {fixed(a500.coverage, 1)} 年。</div>}
        </div>
        {summaries.length > 0 && <>
          <Comparison summaries={summaries} pe />
          <Comparison summaries={summaries} />
          <WindowTable summaries={summaries} />
        </>}
        {cache["000300"] && <WinRateTable series={cache["000300"].rows} />}
        {cache.pb && <PbChart rows={cache.pb.rows} start={start} />}
        <div className="note px-1">
          中证指数官网提供收盘点位、PE (TTM)、涨跌幅和成交额。分位为窗口内不高于当前 PE 的有效样本占比。年化波动率按 252 个交易日折算。
          北京时间 19 点后更新，休市或数据滞后时以标注日期为准。估值分档不构成投资建议。
        </div>
      </main>
    </MobilePage>
  );
}
