"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Check, Circle, GripVertical, ListOrdered, SlidersHorizontal, RefreshCw, Search } from "lucide-react";

import { MobilePage, PageHeader } from "@/components/ui/mobile-page";
import { Button, CloseButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useAppState } from "@/components/app-provider";
import {
  PORTFOLIO_OVERVIEW_COLUMN_OPTIONS,
  PortfolioOverviewTable,
  type PortfolioOverviewColumn,
  type PortfolioOverviewColumnId,
  type PortfolioOverviewRow,
} from "@/components/portfolio-overview-table";
import { formatCurrency, formatSignedCurrency } from "@/lib/portfolio";
import { holdingDaysInMarket, isBeforeTradeCutoffInMarket, isEstimateTimestampDisplayable, isEstimateTimestampUsable, toMarketDay, todayInMarket } from "@/lib/time";
import type { FundHolding, FundSnapshot, FundTransaction } from "@/lib/types";

const VIEW_STATE_KEY = "real-fund-mobile:portfolio-view-state";
const COLUMN_VISIBILITY_KEY = "real-fund-mobile:portfolio-column-visibility";
const COLUMN_ORDER_KEY = "real-fund-mobile:portfolio-column-order";

type PortfolioViewState = {
  windowY: number;
  tableTop: number;
  tableLeft: number;
};

type DragGhostState = {
  id: PortfolioOverviewColumnId;
  x: number;
  y: number;
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
};

const readViewState = (): PortfolioViewState => {
  if (typeof window === "undefined") return { windowY: 0, tableTop: 0, tableLeft: 0 };
  try {
    const raw = window.sessionStorage.getItem(VIEW_STATE_KEY);
    if (!raw) return { windowY: 0, tableTop: 0, tableLeft: 0 };
    return { windowY: 0, tableTop: 0, tableLeft: 0, ...JSON.parse(raw) };
  } catch {
    return { windowY: 0, tableTop: 0, tableLeft: 0 };
  }
};

const defaultColumnVisibility = PORTFOLIO_OVERVIEW_COLUMN_OPTIONS.reduce<Record<PortfolioOverviewColumnId, boolean>>((acc, item) => {
  acc[item.id] = item.defaultVisible;
  return acc;
}, {} as Record<PortfolioOverviewColumnId, boolean>);

const defaultColumnOrder = PORTFOLIO_OVERVIEW_COLUMN_OPTIONS.map((item) => item.id);
const isDevMode = process.env.NODE_ENV !== "production";

const getSourceLabel = (source?: FundSnapshot["source"]) => {
  if (!source) return "--";
  if (source === "eastmoney") return "东方财富";
  if (source === "tencent") return "腾讯";
  if (source === "sina") return "新浪";
  if (source === "supabase") return "Supabase";
  if (source === "danjuan") return "蛋卷(历史)";
  if (source === "fallback") return "备用源";
  return "未知";
};

const getEstimateSourceLabel = (fund: FundSnapshot) => {
  if (fund.noValuation) return "无";

  if (fund.valuationSource === "fundgz") return "东方财富";
  if (fund.valuationSource === "sina_ds2") return "新浪2";
  if (fund.valuationSource === "sina_ds3") return "新浪3";
  if (fund.valuationSource === "supabase_qdii") return "QDII";
  if (fund.valuationSource === "fallback") return "备用源";

  if (fund.estimateSource) return getSourceLabel(fund.estimateSource);
  if (fund.quoteStatus === "estimated" && fund.source) return getSourceLabel(fund.source);

  if (fund.dataSource === 1) return "东方财富";
  if (fund.dataSource === 2) return "新浪2";
  if (fund.dataSource === 3) return "新浪3";
  if (fund.dataSource === 4) return "QDII";

  return "--";
};

const getConfiguredSourceLabel = (fund: FundSnapshot) => {
  if (fund.dataSource === 1) return "东方财富";
  if (fund.dataSource === 2) return "新浪2";
  if (fund.dataSource === 3) return "新浪3";
  if (fund.dataSource === 4) return "QDII";
  return "--";
};

const numberFormatter = new Intl.NumberFormat("zh-CN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const formatSignedPercent = (value?: number | null) => {
  if (value == null || !Number.isFinite(value)) return "—";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}%`;
};

const formatNav = (value?: string | number | null) => {
  const nav = Number(value);
  if (!Number.isFinite(nav)) return "—";
  return nav.toFixed(4);
};

const resolveClosingEstimate = (fund: FundSnapshot, today: string, series: Array<{ date: string; time: string; value: number }> = []) => {
  const point = [...series]
    .filter((item) => item.date === today && item.time <= "15:00" && Number.isFinite(item.value))
    .sort((a, b) => a.time.localeCompare(b.time))
    .at(-1);

  if (!point) return null;

  const previousNav = Number(fund.lastNav);
  const growth = Number.isFinite(previousNav) && previousNav > 0
    ? ((point.value - previousNav) / previousNav) * 100
    : Number.isFinite(Number(fund.gszzl))
      ? Number(fund.gszzl)
      : null;

  return {
    nav: point.value,
    growth,
    gztime: `${today} 15:00:00`,
  };
};

const resolveTodayProfitStatus = (hasOfficialToday: boolean, todayProfit: number | null): PortfolioOverviewRow["todayProfitStatus"] => {
  if (todayProfit == null) return "none";
  if (hasOfficialToday) return "official";

  return "estimated";
};

const buildRows = (
  funds: FundSnapshot[],
  holdings: Record<string, FundHolding>,
  _transactions: Record<string, FundTransaction[]>,
  today: string,
): PortfolioOverviewRow[] => {
  const afterTradeCutoff = !isBeforeTradeCutoffInMarket();
  const holdingDaysSettlementLabel = toMarketDay(`${today}T00:00:00`).format("MM-DD");

  return funds.map((fund) => {
    const holding = holdings[fund.code];
    const share = holding?.share != null ? Number(holding.share) : null;
    const unitCost = holding?.cost != null ? Number(holding.cost) : null;
    const hasValidPosition = share != null && Number.isFinite(share) && share > 0;
    const hasValidCost = unitCost != null && Number.isFinite(unitCost);
    const hasCostPosition = hasValidPosition && hasValidCost;
    const normalizedOfficialDate = fund.jzrq ? toMarketDay(`${fund.jzrq}T00:00:00`).format("YYYY-MM-DD") : null;
    const hasTodayData = normalizedOfficialDate === today;
    const hasTodayValuation = !fund.noValuation && isEstimateTimestampUsable(fund.gztime);
    const hasEstimateForDisplay = !fund.noValuation && isEstimateTimestampDisplayable(fund.gztime, { allowPreviousCloseCarry: true });
    const hasTodayEstimate = hasEstimateForDisplay;
    const estimateNav = hasTodayEstimate && Number.isFinite(Number(fund.gsz)) ? Number(fund.gsz) : null;
    const latestNav = Number.isFinite(Number(fund.dwjz)) ? Number(fund.dwjz) : null;
    const lastNav = Number(fund.lastNav);
    const estimateChangePercent = fund.noValuation
      ? null
      : hasEstimateForDisplay && Number.isFinite(Number(fund.gszzl))
        ? Number(fund.gszzl)
        : null;
    const canUseEstimate = !hasTodayData && estimateNav != null && estimateChangePercent != null && (
      hasTodayValuation || (afterTradeCutoff && hasEstimateForDisplay)
    );
    const officialChangePercentFromNav =
      latestNav != null && Number.isFinite(lastNav) && lastNav > 0
        ? ((latestNav - lastNav) / lastNav) * 100
        : null;
    const officialChangePercent = Number.isFinite(Number(fund.zzl)) ? Number(fund.zzl) : officialChangePercentFromNav;
    const yesterdayChangePercent = Number.isFinite(Number(fund.zzl)) ? Number(fund.zzl) : null;
    const useOfficialForTodayProfit = officialChangePercent != null && (hasTodayData || !canUseEstimate);
    const activeTodayChangePercent = useOfficialForTodayProfit ? officialChangePercent : canUseEstimate ? estimateChangePercent : null;
    const totalChangePercent = hasCostPosition
      ? estimateNav != null
        ? (estimateNav - Number(unitCost)) * Number(share)
        : null
      : null;
    const firstPurchaseDate = holding?.firstPurchaseDate || null;
    const holdingDays = holdingDaysInMarket(firstPurchaseDate);
    const holdingDaysUpdatedAt = holdingDaysSettlementLabel;
    const todayProfit =
      hasValidPosition && activeTodayChangePercent != null
        ? Number.isFinite(lastNav) && lastNav > 0
          ? Number(share) * lastNav * (activeTodayChangePercent / 100)
          : (() => {
              const navForBackCalc = hasTodayData ? latestNav : estimateNav;
              if (navForBackCalc == null) return null;
              const currentAmount = Number(share) * navForBackCalc;
              return currentAmount - currentAmount / (1 + activeTodayChangePercent / 100);
            })()
        : null;
    const holdingProfit = hasCostPosition
      ? latestNav != null
        ? (latestNav - Number(unitCost)) * Number(share)
        : null
      : null;
    const holdingAmount = hasValidPosition && latestNav != null ? Number(share) * latestNav : 0;
    const estimatedHoldingProfit = hasCostPosition
      ? estimateNav != null
        ? (estimateNav - Number(unitCost)) * Number(share)
        : holdingProfit
      : null;
    const officialUpdatedAt = normalizedOfficialDate?.slice(5) ?? "—";
    const officialConfirmedUpdatedAt =
      fund.officialConfirmedAt && fund.officialConfirmedForDate === fund.jzrq
        ? toMarketDay(fund.officialConfirmedAt).format("MM-DD HH:mm")
        : officialUpdatedAt;
    const yesterdayChangeUpdatedAt = officialUpdatedAt;
    const estimateTime = afterTradeCutoff && fund.gztime && toMarketDay(fund.gztime).format("YYYY-MM-DD") === today
      ? `${today} 15:00:00`
      : fund.gztime;
    const estimateUpdatedAt = hasTodayEstimate && estimateTime ? toMarketDay(estimateTime).format("MM-DD HH:mm") : "—";
    const estimateRealtimeUpdatedAt = hasTodayEstimate && fund.gztime && estimateTime !== fund.gztime ? toMarketDay(fund.gztime).format("MM-DD HH:mm") : estimateUpdatedAt;
    const holdingAmountUpdatedAt = officialConfirmedUpdatedAt;
    const currentValueUpdatedAt = useOfficialForTodayProfit ? officialConfirmedUpdatedAt : canUseEstimate ? estimateRealtimeUpdatedAt : officialUpdatedAt;
    const estimatedProfitUpdatedAt = estimateNav != null ? estimateUpdatedAt : "—";
    const officialSourceLabel = getSourceLabel(fund.officialSource ?? (fund.quoteStatus === "official" ? fund.source : undefined));
    const estimateSourceLabel = getEstimateSourceLabel(fund);
    const activeSourceLabel = useOfficialForTodayProfit ? officialSourceLabel : canUseEstimate ? estimateSourceLabel : officialSourceLabel;
    const configuredSourceLabel = getConfiguredSourceLabel(fund);
    const debugSourceTag = `${activeSourceLabel} · ${fund.autoSource === false ? "手动" : "自动"}${configuredSourceLabel}`;

    return {
      code: fund.code,
      fundName: fund.name,
      estimateNav: estimateNav != null ? formatNav(estimateNav) : "—",
      yesterdayChangePercent,
      estimateChangePercent,
      latestNav: formatNav(fund.dwjz),
      totalChangePercent,
      holdingAmount,
      holdingDays,
      holdingDaysUpdatedAt,
      todayProfit,
      todayProfitStatus: resolveTodayProfitStatus(useOfficialForTodayProfit, todayProfit),
      holdingProfit,
      estimatedHoldingProfit,
      holdingAmountLabel: formatCurrency(holdingAmount),
      officialUpdatedAt,
      officialConfirmedUpdatedAt,
      yesterdayChangeUpdatedAt,
      estimateUpdatedAt,
      holdingAmountUpdatedAt,
      currentValueUpdatedAt,
      estimatedProfitUpdatedAt,
      debugSourceTag: isDevMode ? debugSourceTag : null,
    };
  });
};

const readColumnVisibility = (): Record<PortfolioOverviewColumnId, boolean> => {
  if (typeof window === "undefined") return defaultColumnVisibility;
  try {
    const raw = window.localStorage.getItem(COLUMN_VISIBILITY_KEY);
    if (!raw) return defaultColumnVisibility;
    const parsed = JSON.parse(raw) as Partial<Record<PortfolioOverviewColumnId, boolean>>;
    return { ...defaultColumnVisibility, ...parsed };
  } catch {
    return defaultColumnVisibility;
  }
};

const readColumnOrder = (): PortfolioOverviewColumnId[] => {
  if (typeof window === "undefined") return defaultColumnOrder;
  try {
    const raw = window.localStorage.getItem(COLUMN_ORDER_KEY);
    if (!raw) return defaultColumnOrder;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return defaultColumnOrder;

    const parsedIds = parsed.filter(
      (item): item is PortfolioOverviewColumnId => typeof item === "string" && defaultColumnOrder.includes(item as PortfolioOverviewColumnId),
    );
    const deduped = Array.from(new Set(parsedIds));
    const missing = defaultColumnOrder.filter((id) => !deduped.includes(id));
    return [...deduped, ...missing];
  } catch {
    return defaultColumnOrder;
  }
};

export default function PortfolioPage() {
  const { state, hydrated, refreshing, refreshFunds } = useAppState();
  const [restoredState] = useState(readViewState);
  const [columnVisibility, setColumnVisibility] = useState<Record<PortfolioOverviewColumnId, boolean>>(() => readColumnVisibility());
  const [columnOrder, setColumnOrder] = useState<PortfolioOverviewColumnId[]>(() => readColumnOrder());
  const [draggingColumnId, setDraggingColumnId] = useState<PortfolioOverviewColumnId | null>(null);
  const [touchDraggingColumnId, setTouchDraggingColumnId] = useState<PortfolioOverviewColumnId | null>(null);
  const [dragGhost, setDragGhost] = useState<DragGhostState | null>(null);
  const [columnModalOpen, setColumnModalOpen] = useState(false);
  const [showTodayProfitPercent, setShowTodayProfitPercent] = useState(false);
  const [showTotalProfitPercent, setShowTotalProfitPercent] = useState(false);
  const viewStateRef = useRef<PortfolioViewState>({ windowY: 0, tableTop: 0, tableLeft: 0 });
  const pendingViewStateRef = useRef<Partial<PortfolioViewState> | null>(null);
  const persistTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPersistAtRef = useRef(0);
  const tableRef = useRef<HTMLDivElement | null>(null);
  const tableRestoredRef = useRef(false);
  const columnItemRefs = useRef<Partial<Record<PortfolioOverviewColumnId, HTMLDivElement | null>>>({});
  const previousRectsRef = useRef<Partial<Record<PortfolioOverviewColumnId, DOMRect>>>({});
  const touchDragTargetRef = useRef<PortfolioOverviewColumnId | null>(null);

  useEffect(() => {
    viewStateRef.current = restoredState;

    const frame = window.requestAnimationFrame(() => {
      window.scrollTo(0, restoredState.windowY);
    });

    return () => window.cancelAnimationFrame(frame);
  }, [restoredState]);

  useEffect(() => {
    if (!tableRef.current || tableRestoredRef.current) return;
    tableRef.current.scrollTop = restoredState.tableTop;
    tableRef.current.scrollLeft = restoredState.tableLeft;
    tableRestoredRef.current = true;
  }, [restoredState.tableLeft, restoredState.tableTop, state.funds.length]);

  const flushViewState = useCallback(() => {
    if (typeof window === "undefined") return;
    if (!pendingViewStateRef.current) return;
    viewStateRef.current = {
      ...viewStateRef.current,
      ...pendingViewStateRef.current,
    };
    pendingViewStateRef.current = null;
    window.sessionStorage.setItem(VIEW_STATE_KEY, JSON.stringify(viewStateRef.current));
  }, []);

  const persistViewState = useCallback(
    (next?: Partial<PortfolioViewState>, options?: { immediate?: boolean }) => {
      if (typeof window === "undefined" || !next) return;
      pendingViewStateRef.current = {
        ...(pendingViewStateRef.current ?? {}),
        ...next,
      };

      if (options?.immediate) {
        if (persistTimeoutRef.current != null) {
          clearTimeout(persistTimeoutRef.current);
          persistTimeoutRef.current = null;
        }
        lastPersistAtRef.current = Date.now();
        flushViewState();
        return;
      }

      const THROTTLE_MS = 120;
      const now = Date.now();
      const elapsed = now - lastPersistAtRef.current;

      if (elapsed >= THROTTLE_MS) {
        if (persistTimeoutRef.current != null) {
          clearTimeout(persistTimeoutRef.current);
          persistTimeoutRef.current = null;
        }
        lastPersistAtRef.current = now;
        flushViewState();
        return;
      }

      if (persistTimeoutRef.current != null) return;
      persistTimeoutRef.current = setTimeout(() => {
        persistTimeoutRef.current = null;
        lastPersistAtRef.current = Date.now();
        flushViewState();
      }, THROTTLE_MS - elapsed);
    },
    [flushViewState],
  );

  useEffect(
    () => () => {
      if (persistTimeoutRef.current != null) {
        clearTimeout(persistTimeoutRef.current);
        persistTimeoutRef.current = null;
      }
      flushViewState();
    },
    [flushViewState],
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(COLUMN_VISIBILITY_KEY, JSON.stringify(columnVisibility));
  }, [columnVisibility]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(COLUMN_ORDER_KEY, JSON.stringify(columnOrder));
  }, [columnOrder]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.body.classList.toggle("app-modal-open", columnModalOpen);
    return () => {
      document.body.classList.remove("app-modal-open");
    };
  }, [columnModalOpen]);

  const rows = useMemo(
    () => buildRows(state.funds, state.holdings, state.transactions, todayInMarket()),
    [state.funds, state.holdings, state.transactions],
  );
  const totals = useMemo(
    () =>
      rows.reduce(
        (acc, row) => {
          acc.amount += row.holdingAmount || 0;
          acc.today += row.todayProfit || 0;
          acc.total += row.holdingProfit || 0;
          return acc;
        },
        { amount: 0, today: 0, total: 0 },
      ),
    [rows],
  );
  const totalUpdatedAt = state.lastUpdatedAt ? toMarketDay(state.lastUpdatedAt).format("MM-DD HH:mm") : "--";
  const todayBase = totals.amount - totals.today;
  const todayRate = todayBase > 0 ? (totals.today / todayBase) * 100 : null;
  const totalBase = totals.amount - totals.total;
  const totalRate = totalBase > 0 ? (totals.total / totalBase) * 100 : null;
  const effectiveTodayProfitRows = rows.filter((row) => row.holdingAmount > 0 && row.todayProfit != null);
  const totalTodayProfitStatus = effectiveTodayProfitRows.some((row) => row.todayProfitStatus === "estimated")
    ? "estimated"
    : effectiveTodayProfitRows.some((row) => row.todayProfitStatus === "official")
      ? "official"
      : "none";

  const orderedColumns = useMemo(() => {
    const optionById = new Map(PORTFOLIO_OVERVIEW_COLUMN_OPTIONS.map((item) => [item.id, item] as const));
    return columnOrder.map((id) => optionById.get(id)).filter((item): item is PortfolioOverviewColumn => Boolean(item));
  }, [columnOrder]);

  const visibleColumns = useMemo(
    () => orderedColumns.filter((item) => columnVisibility[item.id]),
    [columnVisibility, orderedColumns],
  );

  const moveColumn = useCallback((sourceId: PortfolioOverviewColumnId, targetId: PortfolioOverviewColumnId) => {
    if (sourceId === targetId) return;

    const nextPreviousRects: Partial<Record<PortfolioOverviewColumnId, DOMRect>> = {};
    defaultColumnOrder.forEach((id) => {
      const node = columnItemRefs.current[id];
      if (!node) return;
      nextPreviousRects[id] = node.getBoundingClientRect();
    });
    previousRectsRef.current = nextPreviousRects;

    setColumnOrder((prev) => {
      const sourceIndex = prev.indexOf(sourceId);
      const targetIndex = prev.indexOf(targetId);
      if (sourceIndex < 0 || targetIndex < 0) return prev;
      const next = [...prev];
      const [moved] = next.splice(sourceIndex, 1);
      next.splice(targetIndex, 0, moved);
      return next;
    });
  }, []);

  useLayoutEffect(() => {
    const previousRects = previousRectsRef.current;
    const nextRects: Partial<Record<PortfolioOverviewColumnId, DOMRect>> = {};

    defaultColumnOrder.forEach((id) => {
      const node = columnItemRefs.current[id];
      if (!node) return;
      nextRects[id] = node.getBoundingClientRect();
    });

    defaultColumnOrder.forEach((id) => {
      const node = columnItemRefs.current[id];
      const previous = previousRects[id];
      const next = nextRects[id];
      if (!node || !previous || !next) return;

      const deltaX = previous.left - next.left;
      const deltaY = previous.top - next.top;
      if (!deltaX && !deltaY) return;

      node.getAnimations().forEach((animation) => animation.cancel());
      node.animate(
        [
          { transform: `translate(${deltaX}px, ${deltaY}px)` },
          { transform: "translate(0, 0)" },
        ],
        {
          duration: 280,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        },
      );
    });

    previousRectsRef.current = nextRects;
  }, [columnOrder]);

  const handleTouchDragMove = useCallback(
    (clientX: number, clientY: number) => {
      if (!touchDraggingColumnId) return;

      let hoveredId: PortfolioOverviewColumnId | null = null;

      defaultColumnOrder.forEach((id) => {
        if (hoveredId) return;
        const node = columnItemRefs.current[id];
        if (!node) return;
        const rect = node.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;
        const centerThresholdX = rect.width * 0.28;
        const centerThresholdY = rect.height * 0.32;
        const insideCenterZone = Math.abs(clientX - centerX) <= centerThresholdX && Math.abs(clientY - centerY) <= centerThresholdY;

        if (insideCenterZone) {
          hoveredId = id;
        }
      });

      if (!hoveredId) {
        touchDragTargetRef.current = null;
        return;
      }

      if (hoveredId === touchDraggingColumnId) {
        touchDragTargetRef.current = null;
        return;
      }

      if (touchDragTargetRef.current === hoveredId) return;
      touchDragTargetRef.current = hoveredId;
      moveColumn(touchDraggingColumnId, hoveredId);
    },
    [moveColumn, touchDraggingColumnId],
  );

  useEffect(() => {
    if (!touchDraggingColumnId) return;

    const handlePointerMove = (event: PointerEvent) => {
      event.preventDefault();
      setDragGhost((current) =>
        current
          ? {
              ...current,
              x: event.clientX,
              y: event.clientY,
            }
          : current,
      );
      handleTouchDragMove(event.clientX, event.clientY);
    };

    const stopDragging = () => {
      touchDragTargetRef.current = null;
      setTouchDraggingColumnId(null);
      setDragGhost(null);
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: false });
    window.addEventListener("pointerup", stopDragging);
    window.addEventListener("pointercancel", stopDragging);

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", stopDragging);
      window.removeEventListener("pointercancel", stopDragging);
    };
  }, [handleTouchDragMove, touchDraggingColumnId]);

  const renderCellValue = (row: PortfolioOverviewRow, id: PortfolioOverviewColumnId) => {
    const primaryValue =
      id === "latestNav"
        ? row.latestNav
        : id === "estimateNav"
          ? row.estimateNav
          : id === "yesterdayChangePercent"
            ? formatSignedPercent(row.yesterdayChangePercent)
            : id === "estimateChangePercent"
              ? formatSignedPercent(row.estimateChangePercent)
              : id === "totalChangePercent"
                ? formatSignedCurrency(row.totalChangePercent)
                : id === "holdingAmount"
                  ? formatCurrency(row.holdingAmount)
                  : id === "holdingDays"
                    ? row.holdingDays == null
                      ? "—"
                      : `${row.holdingDays}天`
                    : id === "todayProfit"
                      ? formatSignedCurrency(row.todayProfit)
                      : formatSignedCurrency(row.holdingProfit);

    const signedValue =
      id === "yesterdayChangePercent"
        ? row.yesterdayChangePercent
        : id === "estimateChangePercent"
          ? row.estimateChangePercent
          : id === "totalChangePercent"
            ? row.totalChangePercent
            : id === "todayProfit"
              ? row.todayProfit
              : id === "holdingProfit"
                ? row.holdingProfit
                : null;
    const valueClass = signedValue == null ? "text-slate-900" : getSignedValueTextClass(signedValue);

    const valueNode =
      id === "todayProfit" && row.todayProfitStatus !== "none" ? (
        <span className={`inline-flex items-center gap-1 ${valueClass}`}>
          {row.todayProfitStatus === "official" ? (
            <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full border border-current">
              <Check size={10} strokeWidth={3} />
            </span>
          ) : (
            <Circle size={12} className="text-rose-600" strokeWidth={2.2} />
          )}
          <span className={valueClass}>{primaryValue}</span>
        </span>
      ) : (
        <span className={valueClass}>{primaryValue}</span>
      );

    const updatedAt =
      id === "latestNav"
        ? row.officialUpdatedAt
        : id === "yesterdayChangePercent"
          ? row.yesterdayChangeUpdatedAt
        : id === "estimateNav" || id === "estimateChangePercent"
          ? row.estimateUpdatedAt
        : id === "totalChangePercent"
          ? row.estimatedProfitUpdatedAt
        : id === "holdingProfit"
          ? row.officialUpdatedAt
        : id === "holdingAmount"
          ? row.holdingAmountUpdatedAt
        : id === "holdingDays"
          ? row.holdingDaysUpdatedAt
              : id === "todayProfit"
                ? row.todayProfitStatus === "official"
                  ? row.officialConfirmedUpdatedAt
                  : row.currentValueUpdatedAt
              : row.officialUpdatedAt;

    return (
      <div className="flex flex-col leading-tight">
        {valueNode}
        <span className="mt-0.5 text-[10px] font-medium text-slate-500">{updatedAt}</span>
      </div>
    );
  };

  const getSignedValueTextClass = (value: number | null | undefined) => {
    if (value == null || !Number.isFinite(value) || value === 0) return "text-slate-500";
    return value < 0 ? "text-emerald-700" : "text-rose-600";
  };

  return (
    <MobilePage className="portfolio-page">
      <PageHeader title="持仓总览">
        <Button variant="outline" className="w-10 p-0" onClick={() => refreshFunds("manual")}
          disabled={refreshing || !state.funds.length} aria-label="刷新基金估值">
          <RefreshCw size={18} className={refreshing ? "animate-spin" : ""} />
        </Button>
        <Link href="/discover" aria-label="搜索基金" className="grid size-10 place-items-center rounded-xl border border-[#d5dbea] bg-white">
          <Search size={19} />
        </Link>
      </PageHeader>
      <section aria-label="持仓汇总" className="mb-2 shrink-0 border-y border-slate-200 bg-white px-3 pt-2">
        <div className="flex flex-wrap items-center justify-between gap-x-1">
          <div className="flex items-baseline gap-2">
            <span className="text-xs text-slate-600">总资产 (元)</span>
            <strong className="text-[clamp(20px,6vw,26px)] leading-tight tracking-tight">
              {hydrated ? numberFormatter.format(totals.amount) : "—"}
            </strong>
          </div>
          <span className="ml-auto text-right text-[11px] leading-tight text-slate-500" aria-live="polite">
            <span className="max-[355px]:hidden">{refreshing ? "更新中" : "更新于"} </span>{totalUpdatedAt}
          </span>
        </div>
        <div className="mt-1.5 grid grid-cols-2 gap-x-3 border-t border-slate-200">
          {[
            { title: "今日收益", value: totals.today, rate: todayRate, showRate: showTodayProfitPercent, toggle: setShowTodayProfitPercent },
            { title: "累计收益", value: totals.total, rate: totalRate, showRate: showTotalProfitPercent, toggle: setShowTotalProfitPercent },
          ].map(({ title, value, rate, showRate, toggle }, i) => (
            <Button key={title} variant="outline" className="min-w-0 flex-col items-start rounded-md px-0 py-1.5 last:items-end"
              style={{ border: 0, background: "transparent" }}
              onClick={() => toggle((prev) => !prev)} aria-label={`切换${title}显示方式`}>
              <span className="flex items-center gap-1 text-xs font-medium text-slate-500">
                {title}
                {i === 0 && totalTodayProfitStatus === "official" && <Check size={13} />}
                {i === 0 && totalTodayProfitStatus === "estimated" && <Circle size={9} className="text-rose-600" />}
              </span>
              <span className={`text-[clamp(14px,4vw,18px)] font-bold leading-tight tracking-tight ${getSignedValueTextClass(value)}`}>
                {!hydrated ? "—" : showRate ? formatSignedPercent(rate) : formatSignedCurrency(value)}
              </span>
            </Button>
          ))}
        </div>
      </section>

      <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {!hydrated ? null : !state.funds.length ? (
          <Card className="mx-2 p-5 text-center text-sm text-slate-600">
              <h2 className="m-0 text-base font-bold text-[#131b2e]">还没有可展示的基金持仓</h2>
              <p className="mb-0 mt-2">搜索并添加基金，录入份额和成本后即可查看收益。</p>
              <Link href="/discover" className="mt-3 inline-flex items-center rounded-full bg-[#00193c] px-3 py-1.5 text-sm font-semibold text-white">
                去添加基金
              </Link>
          </Card>
        ) : (
            <Card className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-none border-x-0 border-b-0 shadow-none">
              <div className="flex shrink-0 items-center pl-3 pr-1">
                <h2 className="m-0 text-base font-bold">我的基金 <span className="typo-meta">{rows.length}</span></h2>
                <Link href="/portfolio/reorder" aria-label="调整基金顺序" title="调整基金顺序"
                  className="ml-auto inline-flex h-10 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-slate-600">
                  <ListOrdered size={17} />排序
                </Link>
                <Button variant="outline" aria-label="配置列显示" onClick={() => setColumnModalOpen(true)} className="w-10 p-0" style={{border: 0}}><SlidersHorizontal size={18}/></Button>
              </div>
              <PortfolioOverviewTable
                rows={rows}
                visibleColumns={visibleColumns}
                scrollContainerRef={tableRef}
                onScrollPositionChange={(position) =>
                  persistViewState({
                    tableTop: position.top,
                    tableLeft: position.left,
                  })
                }
                onBeforeNavigate={() => persistViewState({ windowY: window.scrollY }, { immediate: true })}
                renderCellValue={renderCellValue}
              />
            </Card>
        )}
      </main>

      {columnModalOpen ? (
        <div className="app-modal-backdrop" onClick={() => setColumnModalOpen(false)}>
          <div className="app-modal-sheet" onClick={(event) => event.stopPropagation()}>
            <div className="app-modal-sheet__grabber" />
            <div className="app-modal-sheet__header">
              <h3 className="m-0 text-base font-bold text-[#131b2e]">表格列显示设置</h3>
              <CloseButton onClick={() => setColumnModalOpen(false)} label="关闭列设置" />
            </div>
            <div className="app-modal-sheet__content">
              <div className="grid grid-cols-2 gap-2">
                {orderedColumns.map((item) => (
                  <div
                    key={item.id}
                    data-column-id={item.id}
                    ref={(node) => {
                      columnItemRefs.current[item.id] = node;
                    }}
                    draggable
                    onDragStart={(event) => {
                      setDraggingColumnId(item.id);
                      event.dataTransfer.effectAllowed = "move";
                      event.dataTransfer.setData("text/plain", item.id);
                    }}
                    onDragOver={(event) => {
                      event.preventDefault();
                      event.dataTransfer.dropEffect = "move";
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      const sourceId = event.dataTransfer.getData("text/plain") as PortfolioOverviewColumnId;
                      if (!sourceId) return;
                      moveColumn(sourceId, item.id);
                      setDraggingColumnId(null);
                    }}
                    onDragEnd={() => setDraggingColumnId(null)}
                    className={`flex items-center gap-2 rounded-lg border border-[#e2e7ff] px-2.5 py-2 text-sm text-[#131b2e] will-change-transform ${draggingColumnId === item.id ? "opacity-60" : touchDraggingColumnId === item.id ? "opacity-25" : "opacity-100"}`}
                  >
                    <input
                      type="checkbox"
                      className="h-4 w-4"
                      checked={columnVisibility[item.id]}
                      onChange={(event) =>
                        setColumnVisibility((prev) => ({
                          ...prev,
                          [item.id]: event.target.checked,
                        }))
                      }
                    />
                    <span className="flex-1">{item.label}</span>
                    <Button
                      variant="outline"
                      onPointerDown={(event) => {
                        if (event.pointerType === "mouse") return;
                        if (touchDraggingColumnId && touchDraggingColumnId !== item.id) return;
                        event.preventDefault();
                        const container = event.currentTarget.closest("[data-column-id]") as HTMLDivElement | null;
                        const rect = container?.getBoundingClientRect();
                        touchDragTargetRef.current = item.id;
                        setTouchDraggingColumnId(item.id);
                        if (rect) {
                          setDragGhost({
                            id: item.id,
                            x: event.clientX,
                            y: event.clientY,
                            width: rect.width,
                            height: rect.height,
                            offsetX: event.clientX - rect.left,
                            offsetY: event.clientY - rect.top,
                          });
                        }
                      }}
                      className={`min-h-8 w-8 shrink-0 cursor-grab p-0 active:cursor-grabbing ${touchDraggingColumnId === item.id ? "opacity-60" : "opacity-100"}`}
                      aria-label="拖拽排序"
                      style={{ border: 0, backgroundColor: "transparent", touchAction: "none", pointerEvents: touchDraggingColumnId && touchDraggingColumnId !== item.id ? "none" : "auto" }}
                    >
                      <GripVertical size={15} />
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : null}
      {dragGhost ? (
        <div
          className="pointer-events-none fixed z-[90] rounded-lg border border-[#d8e3ff] bg-white px-2.5 py-2 text-sm text-[#131b2e] shadow-[0_16px_34px_rgba(0,25,60,0.2)] ring-1 ring-[#e7eeff]"
          style={{
            width: dragGhost.width,
            height: dragGhost.height,
            left: dragGhost.x - dragGhost.offsetX,
            top: dragGhost.y - dragGhost.offsetY,
            transform: "scale(1.03)",
          }}
        >
          <div className="flex items-center gap-2">
            <input type="checkbox" className="h-4 w-4" checked={columnVisibility[dragGhost.id]} readOnly />
            <span className="flex-1">{orderedColumns.find((item) => item.id === dragGhost.id)?.label || ""}</span>
            <span className="inline-flex text-[#8a90a0]">
              <GripVertical size={15} />
            </span>
          </div>
        </div>
      ) : null}
    </MobilePage>
  );
}
