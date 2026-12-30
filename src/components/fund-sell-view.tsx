"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Info, Repeat2 } from "lucide-react";
import { TradeDateFields } from "@/components/trade-date-fields";
import { flushSync } from "react-dom";

import { BackButton, Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useAppState } from "@/components/app-provider";
import { SecondaryBottomNav } from "@/components/ui/secondary-bottom-nav";
import { fetchFundHistoricalNavForDate } from "@/lib/fund-api";
import { formatCurrency, formatSignedCurrency } from "@/lib/portfolio";
import { holdingDaysInMarket, isBeforeTradeCutoffInMarket, todayInMarket } from "@/lib/time";
import type { FundTransaction } from "@/lib/types";

type FundSellViewProps = {
  code: string;
};

const FEE_RATE = 0.0015;

const toNumber = (value: string) => {
  const normalized = value.replace(/,/g, "").trim();
  if (!normalized) return null;
  const next = Number(normalized);
  return Number.isFinite(next) ? next : null;
};

export function FundSellView({ code }: FundSellViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { addTransaction, updateTransaction, state } = useAppState();
  const fund = state.funds.find((item) => item.code === code);
  const holding = fund ? state.holdings[fund.code] : undefined;

  const [mode, setMode] = useState<"amount" | "share">("amount");
  const [amountInput, setAmountInput] = useState("");
  const [shareInput, setShareInput] = useState("");
  const [tradeDate, setTradeDate] = useState(todayInMarket());
  const [beforeClose, setBeforeClose] = useState(() => isBeforeTradeCutoffInMarket());
  const [submitting, setSubmitting] = useState(false);
  const [selectedTradeNav, setSelectedTradeNav] = useState<number | null>(null);
  const [selectedTradeNavDate, setSelectedTradeNavDate] = useState<string | null>(null);
  const [tradeNavLoading, setTradeNavLoading] = useState(false);
  const returnToDetail = searchParams.get("from") === "detail";
  const returnToHistory = searchParams.get("from") === "history";
  const editTxId = searchParams.get("editTxId");
  const didInitEditRef = useRef(false);
  const submittingRef = useRef(false);
  const editingTransaction = useMemo(() => {
    if (!editTxId) return null;
    return (state.transactions[code] || []).find((item) => item.id === editTxId && item.type === "sell") || null;
  }, [code, editTxId, state.transactions]);

  useEffect(() => {
    didInitEditRef.current = false;
  }, [code, editTxId]);

  const handleBack = () => {
    if (returnToDetail) {
      if (window.history.length > 1) {
        router.back();
      } else {
        router.replace(`/portfolio/${code}`);
      }
      return;
    }
    if (returnToHistory) {
      if (window.history.length > 1) {
        router.back();
      } else {
        router.replace("/history");
      }
      return;
    }
    router.replace(`/portfolio/${code}`);
  };

  useEffect(() => {
    document.body.classList.add("app-detail-open");
    return () => {
      document.body.classList.remove("app-detail-open");
    };
  }, []);

  useEffect(() => {
    if (!editingTransaction || didInitEditRef.current) return;
    const txAmount = Number(editingTransaction.share) * Number(editingTransaction.price);
    const nextAmount = Number.isFinite(txAmount) && txAmount > 0 ? txAmount.toFixed(2) : "";
    const nextShare = Number.isFinite(editingTransaction.share) && editingTransaction.share > 0 ? editingTransaction.share.toFixed(2) : "";
    setAmountInput(nextAmount);
    setShareInput(nextShare);
    setTradeDate(editingTransaction.date);
    setBeforeClose(!(editingTransaction.note || "").includes("15:00后"));
    didInitEditRef.current = true;
  }, [editingTransaction]);

  const today = todayInMarket();
  const officialNavRaw = Number(fund?.dwjz ?? 0);
  const officialNav = Number.isFinite(officialNavRaw) && officialNavRaw > 0 ? officialNavRaw : 0;
  const lastNavRaw = Number(fund?.lastNav ?? 0);
  const lastOfficialNav = Number.isFinite(lastNavRaw) && lastNavRaw > 0 ? lastNavRaw : 0;
  const estimateNavRaw = Number(fund?.gsz ?? 0);
  const estimateNav = Number.isFinite(estimateNavRaw) && estimateNavRaw > 0 ? estimateNavRaw : 0;
  const latestNav = estimateNav || officialNav || lastOfficialNav;
  const fallbackNav = latestNav > 0
    ? latestNav
    : editingTransaction && Number.isFinite(Number(editingTransaction.price)) && Number(editingTransaction.price) > 0
      ? Number(editingTransaction.price)
      : 0;
  const tradePrice = selectedTradeNav != null && selectedTradeNav > 0 ? selectedTradeNav : fallbackNav;

  useEffect(() => {
    let active = true;

    const resolveTradeNav = async () => {
      if (!fund) {
        if (active) {
          setSelectedTradeNav(null);
          setSelectedTradeNavDate(null);
        }
        return;
      }
      if (!tradeDate || tradeDate >= today) {
        if (active) {
          setTradeNavLoading(false);
          setSelectedTradeNav(fallbackNav > 0 ? fallbackNav : null);
          setSelectedTradeNavDate(today);
        }
        return;
      }

      try {
        if (active) setTradeNavLoading(true);
        const point = await fetchFundHistoricalNavForDate(code, tradeDate);
        if (!active) return;
        const historicalNav = point?.nav ?? null;
        const resolvedDate = point?.date ?? null;
        setSelectedTradeNav(historicalNav != null && Number.isFinite(historicalNav) && historicalNav > 0 ? historicalNav : (fallbackNav > 0 ? fallbackNav : null));
        setSelectedTradeNavDate(resolvedDate ?? (fallbackNav > 0 ? today : null));
      } catch {
        if (active) {
          setSelectedTradeNav(fallbackNav > 0 ? fallbackNav : null);
          setSelectedTradeNavDate(fallbackNav > 0 ? today : null);
        }
      } finally {
        if (active) setTradeNavLoading(false);
      }
    };

    void resolveTradeNav();
    return () => {
      active = false;
    };
  }, [code, fallbackNav, fund, today, tradeDate]);

  if (!fund) {
    return (
      <div className="-mx-3 -mt-4 min-h-full bg-white md:-mx-4 md:-mt-4">
        <header className="z-20 shrink-0 border-b border-[#e2e7ff] bg-white">
          <div className="relative min-h-12 px-3 py-1">
            <BackButton onClick={() => router.push("/portfolio")} className="absolute left-3 top-1/2 -translate-y-1/2" />
            <div className="mx-auto max-w-[72%] text-center">
              <h1 className="typo-body-strong">基金减仓</h1>
            </div>
          </div>
        </header>
      </div>
    );
  }
  const holdingShare = holding?.share != null && Number.isFinite(Number(holding.share)) ? Number(holding.share) : null;
  const holdingCost = holding?.cost != null && Number.isFinite(Number(holding.cost)) ? Number(holding.cost) : null;
  const holdingAmount = holdingShare != null && tradePrice > 0 ? holdingShare * tradePrice : null;
  const holdingProfit = holdingShare != null && holdingCost != null && tradePrice > 0 ? (tradePrice - holdingCost) * holdingShare : null;
  const maxSellShare = Math.max(Number(holding?.share || 0), 0);
  const maxSellAmount = Math.max(maxSellShare * tradePrice, 0);
  const shareRaw = mode === "share" ? toNumber(shareInput) || 0 : tradePrice > 0 ? (toNumber(amountInput) || 0) / tradePrice : 0;
  const share = Math.min(Math.max(shareRaw, 0), maxSellShare);
  const amount = Math.min(Math.max(share * tradePrice, 0), maxSellAmount);
  const estimatedFee = amount * FEE_RATE;
  const usingHistoricalNav = tradeDate < today && selectedTradeNavDate && selectedTradeNavDate !== today;
  const usingLatestOfficialFallback = tradeDate >= today && estimateNav <= 0 && (officialNav > 0 || lastOfficialNav > 0);
  const latestOfficialDate = fund?.jzrq || null;
  const tradeNavHint = tradePrice > 0
    ? usingHistoricalNav
      ? selectedTradeNavDate !== tradeDate
        ? `换算净值 ${tradePrice.toFixed(4)}（${selectedTradeNavDate} 最近交易日）`
        : `换算净值 ${tradePrice.toFixed(4)}（按 ${selectedTradeNavDate}）`
      : usingLatestOfficialFallback
        ? `今日暂无估值，按最新净值 ${tradePrice.toFixed(4)}${latestOfficialDate ? `（${latestOfficialDate}）` : ""}计算`
        : `换算净值 ${tradePrice.toFixed(4)}（按 ${selectedTradeNavDate || tradeDate || today}）`
    : "暂无可用净值，无法换算";

  const handleConfirm = () => {
    if (!tradePrice || amount <= 0 || share <= 0 || submittingRef.current) return;
    if (editTxId && !editingTransaction) return;
    const payload: Omit<FundTransaction, "id"> = {
      date: tradeDate,
      type: "sell",
      share,
      price: tradePrice,
      fee: estimatedFee,
      note: beforeClose ? "15:00前下单" : "15:00后下单",
    };
    submittingRef.current = true;
    setSubmitting(true);
    try {
      flushSync(() => {
        if (editingTransaction && editTxId) {
          updateTransaction(fund.code, editTxId, payload);
        } else {
          addTransaction(fund.code, payload);
        }
      });
      handleBack();
    } catch {
      submittingRef.current = false;
      setSubmitting(false);
      throw new Error("保存减仓记录失败");
    }
  };

  return (
    <div className="-mx-3 -mt-4 flex h-[var(--app-height)] flex-col overflow-hidden bg-white text-[#131b2e] md:-mx-4 md:-mt-4">
      <header className="z-20 shrink-0 border-b border-[#e2e7ff] bg-white">
        <div className="relative min-h-12 px-3 py-1">
          <BackButton onClick={handleBack} className="absolute left-3 top-1/2 -translate-y-1/2" />
            <div className="mx-auto max-w-[calc(100%-7.5rem)] px-1 text-center">
              <h1 className="typo-fund-header-title">{fund.name}</h1>
              <p className="typo-fund-header-code">{fund.code}</p>
            </div>
        </div>
      </header>

      <main className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain space-y-3 bg-[var(--page-bg)] p-3 pb-[calc(var(--bottom-nav-total-height)+0.7rem)]">
        <Card className="p-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="typo-label">持仓金额/份额</p>
              <p className="mt-1 text-xl font-normal tabular-nums text-[#131b2e]">{formatCurrency(holdingAmount)}</p>
            </div>
            <div className="text-right">
              <p className="typo-label">持有收益</p>
              <p className={`mt-1 text-xl font-normal tabular-nums ${(holdingProfit || 0) >= 0 ? "text-rose-600" : "text-emerald-700"}`}>
                {formatSignedCurrency(holdingProfit)}
              </p>
            </div>
            <div className="border-t border-[#e2e7ff] pt-2">
              <p className="typo-label">持有天数</p>
              <p className="mt-1 text-base font-normal text-[#131b2e]">
                {holding?.firstPurchaseDate ? `${holdingDaysInMarket(holding.firstPurchaseDate) ?? 0}天` : "—"}
              </p>
            </div>
            <div className="border-t border-[#e2e7ff] pt-2 text-right">
              <p className="typo-label">最新净值（{fund.jzrq?.slice(5, 10) || "--"}）</p>
              <p className="mt-1 text-base font-normal tabular-nums text-[#131b2e]">{tradePrice ? tradePrice.toFixed(4) : "—"}</p>
            </div>
          </div>
        </Card>

        <Card className="p-3">
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <label className="text-sm font-normal text-[#131b2e]">{mode === "amount" ? "减仓金额（元）" : "减仓份额"}</label>
              <Button
                variant="outline"
                className="min-h-9 w-9 rounded-full p-0"
                onClick={() => setMode((prev) => (prev === "amount" ? "share" : "amount"))}
                aria-label="切换金额和份额"
              >
                <Repeat2 size={16} />
              </Button>
            </div>
            <span className="text-[11px] font-medium text-[#747781]">费率: {(FEE_RATE * 100).toFixed(2)}%</span>
          </div>
          <div className="relative border-b border-[#d5dbea] pb-1">
            <span className="absolute left-0 top-1/2 -translate-y-1/2 typo-value-emphasis font-semibold text-[#131b2e]">{mode === "amount" ? "¥" : "份"}</span>
            <input
              inputMode="decimal"
              value={mode === "amount" ? amountInput : shareInput}
              onChange={(event) => (mode === "amount" ? setAmountInput(event.target.value) : setShareInput(event.target.value))}
              placeholder="0.00"
              className="typo-value-emphasis w-full border-0 bg-transparent py-2 pl-6 pr-3 outline-none placeholder:text-[#9aa5bb] focus:ring-0"
              style={{ fontSize: "var(--type-metric-strong)", fontWeight: 700 }}
            />
          </div>
          <div className="mt-3 grid grid-cols-4 gap-2">
            {(mode === "amount" ? [1000, 5000, 10000] : [100, 500, 1000]).map((value) => (
              <Button variant="outline"
                key={value}
                type="button"
                className="min-h-9 rounded-lg px-1 text-xs font-medium"
                onClick={() => (mode === "amount" ? setAmountInput(String(Math.min(value, maxSellAmount))) : setShareInput(String(Math.min(value, maxSellShare))))}
              >
                {value.toLocaleString("zh-CN")}
              </Button>
            ))}
            <Button variant="outline"
              type="button"
              className="min-h-9 rounded-lg px-1 text-xs font-medium"
              onClick={() => (mode === "amount" ? setAmountInput(String(maxSellAmount.toFixed(2))) : setShareInput(String(maxSellShare.toFixed(2))))}
            >
              最大
            </Button>
          </div>
          <div className="mt-2 text-[11px] font-medium text-[#747781]">
            {mode === "amount" ? `预计赎回份额: ${share.toFixed(2)} 份` : `预计成交金额: ${formatCurrency(amount)}`}
          </div>
          <div className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-[#747781]">
            <Info size={12} />
            <span>估算手续费: {formatCurrency(estimatedFee)}</span>
          </div>
          <div className="mt-1 flex items-center gap-1 text-[11px] font-medium text-[#747781]">
            <Info size={12} />
            <span>{tradeNavHint}</span>
          </div>
          {tradeNavLoading ? (
            <div className="mt-1 flex items-center gap-1 text-[11px] font-medium text-[#747781]">
              <Info size={12} />
              <span>{`正在获取 ${tradeDate} 的历史净值...`}</span>
            </div>
          ) : null}
        </Card>

        <TradeDateFields tradeDate={tradeDate} today={today} beforeClose={beforeClose}
          setTradeDate={setTradeDate} setBeforeClose={setBeforeClose} />
      </main>

      <SecondaryBottomNav listClassName="grid-cols-1">
          <Button
            type="button"
            onClick={handleConfirm}
            disabled={submitting || !amount || !share || !tradePrice || maxSellAmount <= 0 || tradeNavLoading}
            className="min-h-11 w-full"
          >
            <span>{tradeNavLoading ? "加载净值中..." : submitting ? "保存中..." : "确认修改"}</span>
          </Button>
      </SecondaryBottomNav>
    </div>
  );
}
