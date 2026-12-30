"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import { ConfirmModal } from "@/components/ui/confirm-modal";
import { ArrowDownLeft, ArrowUpRight, ChevronDown, ChevronRight } from "lucide-react";

import { MobilePage, PageHeader } from "@/components/ui/mobile-page";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useAppState } from "@/components/app-provider";
import { TwSelect } from "@/components/ui/tw-select";
import { useSwipeReveal } from "@/hooks/use-swipe-reveal";
import { formatCurrency } from "@/lib/portfolio";
import { formatMarketDate, nowInMarket, toMarketDay } from "@/lib/time";
import type { FundTransaction, FundTransactionType } from "@/lib/types";

type TxItem = FundTransaction & {
  code: string;
  fundName: string;
  amount: number;
};

const SWIPE_ACTION_WIDTH = 128;
const SWIPE_LOCK_THRESHOLD = 8;
const SWIPE_AXIS_BIAS = 4;
const SWIPE_EDGE_TRIGGER_WIDTH = 160;

const txOrderToken = (item: TxItem) => {
  const idPrefix = String(item.id || "").split("-")[0];
  const idTs = Number(idPrefix);
  if (Number.isFinite(idTs) && idTs > 0) return idTs;
  return toMarketDay(`${item.date}T00:00:00`).valueOf();
};

const txSortToken = (item: TxItem) => {
  if (/\d{2}:\d{2}/.test(item.date)) {
    return toMarketDay(item.date).valueOf();
  }

  const baseDay = toMarketDay(`${item.date}T00:00:00`).valueOf();
  const idToken = txOrderToken(item);
  const sameDayOffset = Math.max(0, idToken - baseDay);
  return baseDay + sameDayOffset;
};

const txDisplayTime = (item: TxItem) => {
  if (/\d{2}:\d{2}/.test(item.date)) {
    return toMarketDay(item.date).format("YYYY-MM-DD HH:mm");
  }

  const idPrefix = String(item.id || "").split("-")[0];
  const idTs = Number(idPrefix);
  const timeLabel = Number.isFinite(idTs) && idTs > 0
    ? formatMarketDate(idTs, "HH:mm")
    : "00:00";

  return `${toMarketDay(`${item.date}T00:00:00`).format("YYYY-MM-DD")} ${timeLabel}`;
};

const monthLabel = (monthKey: string) => {
  const [year, month] = monthKey.split("-");
  return `${year}年${month}月`;
};


export function HistoryView({ initialFundFilter = "all" }: { initialFundFilter?: string }) {
  const router = useRouter();
  const { state, removeTransaction } = useAppState();
  const [filter, setFilter] = useState<"all" | FundTransactionType>("all");
  const [timeRange, setTimeRange] = useState<"3m" | "6m" | "12m" | "all">("3m");
  const [fundFilter, setFundFilter] = useState<string>(initialFundFilter || "all");
  const [deleteTarget, setDeleteTarget] = useState<TxItem | null>(null);
  const [expandedMonths, setExpandedMonths] = useState<Set<string>>(() => new Set([nowInMarket().format("YYYY-MM")]));
  const swipe = useSwipeReveal({
    actionWidth: SWIPE_ACTION_WIDTH,
    edgeTriggerWidth: SWIPE_EDGE_TRIGGER_WIDTH,
    lockThreshold: SWIPE_LOCK_THRESHOLD,
    axisBias: SWIPE_AXIS_BIAS,
    openRatio: 0.5,
  });

  const fundFilterOptions = useMemo(() => {
    const transactionCodes = new Set(
      Object.entries(state.transactions)
        .filter(([, items]) => Array.isArray(items) && items.length > 0)
        .map(([code]) => code),
    );
    const visibleFunds = state.funds.filter((fund) => {
      const hasHolding = state.holdings[fund.code]?.share && Number(state.holdings[fund.code]?.share) > 0;
      return Boolean(hasHolding || transactionCodes.has(fund.code));
    });
    return [{ value: "all", label: "全部基金" }, ...visibleFunds.map((fund) => ({ value: fund.code, label: fund.name }))];
  }, [state.funds, state.holdings, state.transactions]);

  const normalizedFundFilter = fundFilterOptions.some((item) => item.value === fundFilter) ? fundFilter : "all";

  const transactions = useMemo<TxItem[]>(() => {
    const fundNameMap = new Map(state.funds.map((fund) => [fund.code, fund.name]));
    const list: TxItem[] = [];

    Object.entries(state.transactions).forEach(([code, items]) => {
      const fundName = fundNameMap.get(code) || `基金 ${code}`;
      items.forEach((item) => {
        list.push({
          ...item,
          code,
          fundName,
          amount: Number(item.share) * Number(item.price),
        });
      });
    });

    const now = nowInMarket();
    const rangeStart = timeRange === "3m"
      ? now.subtract(3, "month")
      : timeRange === "6m"
        ? now.subtract(6, "month")
        : timeRange === "12m"
          ? now.subtract(1, "year")
          : now;

    const filteredByTime = list.filter((item) => {
      if (timeRange === "all") return true;
      const txDate = toMarketDay(`${item.date}T00:00:00`);
      return txDate.isSame(rangeStart, "day") || txDate.isAfter(rangeStart, "day");
    });

    return filteredByTime
      .filter((item) => (normalizedFundFilter === "all" ? true : item.code === normalizedFundFilter))
      .filter((item) => (filter === "all" ? true : item.type === filter))
      .sort((a, b) => {
        const timeCmp = txSortToken(b) - txSortToken(a);
        if (timeCmp !== 0) return timeCmp;
        const dateCmp = `${b.date}`.localeCompare(`${a.date}`);
        if (dateCmp !== 0) return dateCmp;
        return txOrderToken(b) - txOrderToken(a);
      });
  }, [state.funds, state.transactions, filter, normalizedFundFilter, timeRange]);

  const grouped = useMemo(() => {
    const bucket = new Map<string, TxItem[]>();
    transactions.forEach((item) => {
      const month = item.date.slice(0, 7);
      const existing = bucket.get(month);
      if (existing) {
        existing.push(item);
      } else {
        bucket.set(month, [item]);
      }
    });
    return Array.from(bucket.entries());
  }, [transactions]);

  const monthlyStats = useMemo(() => {
    const stats = new Map<string, { buyAmount: number; sellAmount: number }>();
    transactions.forEach((item) => {
      const month = item.date.slice(0, 7);
      const entry = stats.get(month) || { buyAmount: 0, sellAmount: 0 };
      if (item.type === "buy") {
        entry.buyAmount += item.amount;
      } else {
        entry.sellAmount += Math.abs(item.amount);
      }
      stats.set(month, entry);
    });
    return stats;
  }, [transactions]);

  // 刷新基金报价会重建 grouped，月份没变时应保留用户的折叠状态。
  const monthList = grouped.map(([month]) => month).join(",");
  useEffect(() => {
    const monthKeys = monthList ? monthList.split(",") : [];
    setExpandedMonths((prev) => {
      const next = new Set(Array.from(prev).filter((month) => monthKeys.includes(month)));
      const currentMonth = nowInMarket().format("YYYY-MM");
      if (monthKeys.includes(currentMonth)) {
        next.add(currentMonth);
      }
      if (next.size > 0) return next;
      if (monthKeys.length > 0) return new Set([monthKeys[0]]);
      return new Set<string>();
    });
  }, [monthList]);

  const periodLabel = timeRange === "3m" ? "近三个月" : timeRange === "6m" ? "近六个月" : timeRange === "12m" ? "近一年" : "全部时间";
  const periodVolume = transactions.reduce((acc, item) => acc + Math.abs(item.amount), 0);

  const handleEdit = (item: TxItem) => {
    swipe.closeSwipe();
    const route = item.type === "buy" ? "buy" : "sell";
    router.push(`/portfolio/${item.code}/${route}?from=history&editTxId=${encodeURIComponent(item.id)}`);
  };

  const handleDeleteConfirm = () => {
    if (!deleteTarget) return;
    removeTransaction(deleteTarget.code, deleteTarget.id);
    swipe.closeSwipe();
    setDeleteTarget(null);
  };

  return (
    <MobilePage
      onClick={swipe.handleContainerClick}
    >
      <PageHeader title="交易历史" />
      <Card className="summary-card mx-3 shrink-0">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div className="min-w-0">
              <p className="mb-1 typo-label text-[#24467c]/70">{periodLabel}成交额</p>
              <p className="typo-value-hero break-all text-[clamp(20px,6vw,26px)] text-[#001b3f]">{formatCurrency(periodVolume)}</p>
            </div>
            <div className="ml-auto shrink-0 text-right">
              <p className="mb-1 typo-label text-[#24467c]/70">交易笔数</p>
              <p className="m-0 text-[20px] font-bold leading-none text-[#24467c] tabular-nums">{transactions.length}</p>
            </div>
          </div>
      </Card>

      <section className="shrink-0 px-3 py-3">
          <div className="flex items-center gap-2 overflow-hidden">
            <label className="sr-only" htmlFor="history-type-filter">交易类型</label>
            <TwSelect
              id="history-type-filter"
              className="w-[23%]"
              value={filter}
              onValueChange={(value) => setFilter(value as "all" | FundTransactionType)}
              options={[
                { value: "all", label: "全部" },
                { value: "buy", label: "买入" },
                { value: "sell", label: "卖出" },
              ]}
            />

            <label className="sr-only" htmlFor="history-time-filter">时间范围</label>
            <TwSelect
              id="history-time-filter"
              className="w-[33%]"
              value={timeRange}
              onValueChange={(value) => setTimeRange(value as "3m" | "6m" | "12m" | "all")}
              options={[
                { value: "3m", label: "近三个月" },
                { value: "6m", label: "近六个月" },
                { value: "12m", label: "近一年" },
                { value: "all", label: "全部时间" },
              ]}
            />

            <TwSelect
              id="history-fund-filter"
              className="min-w-0 flex-1"
              optionsClassName="max-h-56 overflow-y-auto [&_[role='option']]:whitespace-normal [&_[role='option']]:break-all"
              value={normalizedFundFilter}
              onValueChange={setFundFilter}
              options={fundFilterOptions}
            />
          </div>
      </section>

      <main className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain space-y-3 px-3 pb-4" onScroll={swipe.handleContainerScroll}>
          {grouped.length === 0 ? (
            <div className="px-3 py-8 text-center text-sm text-[#747781]">暂无交易记录，先去持仓页录入交易。</div>
          ) : (
            grouped.map(([month, items]) => (
              <Card className="overflow-clip" key={month}>
                <Button variant="outline" style={{ border: 0, background: "#f8faff" }}
                  aria-expanded={expandedMonths.has(month)}
                  aria-controls={expandedMonths.has(month) ? `transactions-${month}` : undefined}
                  className="sticky top-0 z-20 flex min-h-11 w-full items-center justify-between gap-2 rounded-none px-3 py-2 text-left"
                  onClick={(event) => {
                    // 收起吸顶的月份时保留标题位置，避免跳到下一月的中间。
                    const card = event.currentTarget.parentElement;
                    const list = card?.parentElement;
                    if (card && list && expandedMonths.has(month)) {
                      const offset = card.getBoundingClientRect().top - list.getBoundingClientRect().top;
                      if (offset < 0) list.scrollTop += offset;
                    }
                    setExpandedMonths((prev) => {
                      const next = new Set(prev);
                      if (next.has(month)) {
                        next.delete(month);
                      } else {
                        next.add(month);
                      }
                      return next;
                    });
                  }}
                >
                  <span className="shrink-0 text-[13px] font-bold">{monthLabel(month)}</span>
                  <span className="ml-auto flex min-w-0 flex-wrap justify-end gap-x-3 text-[11px] font-medium tabular-nums text-slate-600">
                    <span>买入 {formatCurrency(monthlyStats.get(month)?.buyAmount || 0)}</span>
                    <span>卖出 {formatCurrency(monthlyStats.get(month)?.sellAmount || 0)}</span>
                  </span>
                  {expandedMonths.has(month) ? <ChevronDown size={16} className="shrink-0" /> : <ChevronRight size={16} className="shrink-0" />}
                </Button>
                {expandedMonths.has(month) ? (
                <div id={`transactions-${month}`} className="divide-y divide-[#f2f3ff]">
                  {items.map((item) => {
                    const isBuy = item.type === "buy";
                    const iconClass = isBuy ? "bg-[#d7e2ff] text-[#24467c]" : "bg-[#ffdbd0] text-[#8c4f39]";
                    const amountClass = isBuy ? "text-[#005bc0]" : "text-[#8c4f39]";
                    const typeText = isBuy ? "申购" : "赎回";
                    const confirmed = Boolean(item.settledAt);
                    const currentOffset = swipe.getItemOffset(item.id);
                    return (
                      <div
                        key={item.id}
                        className="relative overflow-hidden bg-white touch-pan-y"
                        onClick={swipe.handleItemClick}
                        onTouchStart={(event) => swipe.handleItemTouchStart(item.id, event)}
                        onTouchMove={swipe.handleItemTouchMove}
                        onTouchEnd={swipe.handleItemTouchEnd}
                        onTouchCancel={swipe.handleItemTouchEnd}
                      >
                        <div className="absolute inset-y-0 right-0 z-[1] flex w-32 items-stretch">
                          <Button
                            variant="primary"
                            data-swipe-action="true"
                            className="h-full flex-1 rounded-none p-0 text-xs"
                            onClick={() => handleEdit(item)}
                          >
                            编辑
                          </Button>
                          <Button
                            variant="destructive"
                            data-swipe-action="true"
                            className="h-full flex-1 rounded-none p-0 text-xs"
                            onClick={() => {
                              swipe.closeSwipe();
                              setDeleteTarget(item);
                            }}
                          >
                            删除
                          </Button>
                        </div>

                        <article className="relative z-10 flex items-center gap-3 bg-white px-3 py-3 transition-transform duration-150" style={{ transform: `translateX(${currentOffset}px)` }}>
                          <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded max-[365px]:hidden ${iconClass}`}>
                            {isBuy ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="mb-0.5 flex items-start justify-between gap-2">
                              <Link href={`/portfolio/${item.code}`} className="truncate text-sm font-bold text-[#131b2e] hover:text-[#24467c]">
                                {item.fundName}
                              </Link>
                              <span className={`shrink-0 text-sm font-bold tabular-nums ${amountClass}`}>{`${isBuy ? "+" : "-"}${formatCurrency(Math.abs(item.amount))}`}</span>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-1">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 whitespace-nowrap">
                                <span className="text-[11px] font-semibold text-[#131b2e]">{typeText}</span>
                                <Link href={`/portfolio/${item.code}`} className="text-[11px] font-semibold tabular-nums text-[#57657a] hover:text-[#24467c]">
                                  {item.code}
                                </Link>
                                <span className="text-[11px] text-[#747781]">{txDisplayTime(item)}</span>
                              </div>
                              <span className={`shrink-0 whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-medium ${confirmed ? "bg-[#f2f3ff] text-[#57657a]" : "bg-[#fff1e6] text-[#a65000]"}`}>
                                {confirmed ? "已确认" : "未确认"}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap gap-x-2 whitespace-nowrap text-[11px] text-[#747781]">
                              <span>净值 {Number(item.price).toFixed(4)}</span>
                              <span>份额 {item.share.toFixed(2)}</span>
                              <span>手续费 {formatCurrency(item.fee || 0)}</span>
                            </div>
                          </div>
                        </article>
                      </div>
                    );
                  })}
                </div>
                ) : null}
              </Card>
            ))
          )}
      </main>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="确认删除交易"
        confirmText="确认删除"
        variant="danger"
        onConfirm={handleDeleteConfirm}
      >
        <p className="m-0 text-sm leading-6 text-[#57657a]">删除后该条交易会从历史记录移除，并同步更新持仓金额与成本。此操作无法撤销。</p>
      </ConfirmModal>
    </MobilePage>
  );
}
