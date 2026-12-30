"use client";

import Link from "next/link";
import { useEffect, type ReactNode, type RefObject } from "react";

import { glidePosition, releaseVelocity, sampleVelocity } from "@/lib/scroll-momentum";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const PORTFOLIO_OVERVIEW_COLUMN_OPTIONS = [
  { id: "latestNav", label: "最新净值", defaultVisible: true },
  { id: "estimateNav", label: "估算净值", defaultVisible: false },
  { id: "yesterdayChangePercent", label: "昨日涨幅", defaultVisible: false },
  { id: "estimateChangePercent", label: "估值涨幅", defaultVisible: true },
  { id: "totalChangePercent", label: "估算收益", defaultVisible: true },
  { id: "holdingAmount", label: "持仓金额", defaultVisible: false },
  { id: "holdingDays", label: "持有天数", defaultVisible: false },
  { id: "todayProfit", label: "当日收益", defaultVisible: false },
  { id: "holdingProfit", label: "持有收益", defaultVisible: false },
] as const;

export type PortfolioOverviewColumnId = typeof PORTFOLIO_OVERVIEW_COLUMN_OPTIONS[number]["id"];

export type PortfolioOverviewColumn = (typeof PORTFOLIO_OVERVIEW_COLUMN_OPTIONS)[number];

export type PortfolioOverviewRow = {
  code: string;
  fundName: string;
  estimateNav: string;
  yesterdayChangePercent: number | null;
  estimateChangePercent: number | null;
  latestNav: string;
  totalChangePercent: number | null;
  holdingAmount: number;
  holdingDays: number | null;
  holdingDaysUpdatedAt: string;
  todayProfit: number | null;
  todayProfitStatus: "estimated" | "official" | "none";
  holdingProfit: number | null;
  estimatedHoldingProfit: number | null;
  holdingAmountLabel: string;
  officialUpdatedAt: string;
  officialConfirmedUpdatedAt: string;
  yesterdayChangeUpdatedAt: string;
  estimateUpdatedAt: string;
  holdingAmountUpdatedAt: string;
  currentValueUpdatedAt: string;
  estimatedProfitUpdatedAt: string;
  debugSourceTag: string | null;
};

type PortfolioOverviewTableProps = {
  rows: PortfolioOverviewRow[];
  visibleColumns: readonly PortfolioOverviewColumn[];
  scrollContainerRef: RefObject<HTMLDivElement>;
  onScrollPositionChange: (position: { top: number; left: number }) => void;
  onBeforeNavigate: () => void;
  renderCellValue: (row: PortfolioOverviewRow, id: PortfolioOverviewColumnId) => ReactNode;
};

export function PortfolioOverviewTable({
  rows,
  visibleColumns,
  scrollContainerRef,
  onScrollPositionChange,
  onBeforeNavigate,
  renderCellValue,
}: PortfolioOverviewTableProps) {
  useEffect(() => {
    const table = scrollContainerRef.current;
    if (!table) return;

    let start: { x: number; y: number; left: number } | null = null;
    let axis: "x" | "y" | null = null;

    let lastX = 0;
    let lastTime = 0;
    let velocity = 0;
    let frame: number | null = null;

    const stop = () => {
      if (frame != null) cancelAnimationFrame(frame);
      frame = null;
      start = null;
      axis = null;
      velocity = 0;
    };

    const onStart = (event: TouchEvent) => {
      stop();
      const touch = event.touches[0];
      const sticky = event.target instanceof Element && event.target.closest("[data-sticky-fund-cell]");
      start = event.touches.length === 1 && !sticky && table.scrollWidth > table.clientWidth
        ? { x: touch.clientX, y: touch.clientY, left: table.scrollLeft }
        : null;
      lastX = touch.clientX;
      lastTime = event.timeStamp;
    };

    // 纵向滚动及惯性由浏览器处理。横向手势只移动列，接近 45° 时优先上下浏览。
    const onMove = (event: TouchEvent) => {
      if (!start || event.touches.length !== 1 || axis === "y") return;
      const dx = event.touches[0].clientX - start.x;
      const dy = event.touches[0].clientY - start.y;
      if (!axis) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 6) return;
        axis = Math.abs(dx) > Math.abs(dy) * 1.1 ? "x" : "y";
      }
      if (axis === "x" && event.cancelable) {
        event.preventDefault();
        table.scrollLeft = start.left - dx;
        const x = event.touches[0].clientX;
        velocity = sampleVelocity(velocity, lastX - x, event.timeStamp - lastTime);
        lastX = x;
        lastTime = event.timeStamp;
      }
    };

    const onEnd = (event: TouchEvent) => {
      const speed = axis === "x" && !event.touches.length
        ? releaseVelocity(velocity, event.timeStamp - lastTime)
        : 0;
      stop();
      if (!speed) return;

      const origin = table.scrollLeft;
      const started = performance.now();
      const max = table.scrollWidth - table.clientWidth;
      const advance = (now: number) => {
        const { left, done } = glidePosition(origin, speed, now - started, max);
        table.scrollLeft = left;
        frame = done ? null : requestAnimationFrame(advance);
      };
      frame = requestAnimationFrame(advance);
    };

    table.addEventListener("touchstart", onStart, { passive: true });
    table.addEventListener("touchmove", onMove, { passive: false });
    table.addEventListener("touchend", onEnd);
    table.addEventListener("touchcancel", stop);
    table.addEventListener("wheel", stop, { passive: true });
    document.addEventListener("pointerdown", stop, true);
    document.addEventListener("visibilitychange", stop);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", stop);
      document.removeEventListener("pointerdown", stop, true);
      table.removeEventListener("wheel", stop);
      table.removeEventListener("touchcancel", stop);
      table.removeEventListener("touchend", onEnd);
      table.removeEventListener("touchstart", onStart);
      table.removeEventListener("touchmove", onMove);
    };
  }, [scrollContainerRef]);

  return (
    <ScrollArea
      ref={scrollContainerRef}
      orientation="both"
      hideScrollbar
      className="min-h-0 flex-1 bg-white overscroll-none [touch-action:pan-y_pinch-zoom]"
      role="region"
      aria-label="持仓总览表格"
      onScroll={(event) =>
        onScrollPositionChange({
          top: event.currentTarget.scrollTop,
          left: event.currentTarget.scrollLeft,
        })
      }
    >
      <Table className="w-max min-w-full border-separate border-spacing-0 text-left">
        <TableHeader>
          <TableRow className="bg-slate-50 hover:bg-slate-50">
            <TableHead
              data-sticky-fund-cell="true"
              className="sticky left-0 top-0 z-20 w-[124px] min-w-[124px] max-w-[124px] border-b border-slate-200 bg-slate-50 px-2 h-8 py-1 text-xs font-medium text-slate-600 shadow-[1px_0_0_0_theme(colors.slate.200)] [touch-action:pan-y]"
            >
              基金名称
            </TableHead>
            {visibleColumns.map((column) => (
              <TableHead
                key={column.id}
                className="sticky top-0 z-10 w-auto border-b border-slate-200 bg-slate-50 px-1.5 py-2 text-right text-xs font-medium text-slate-600 whitespace-nowrap"
              >
                {column.label}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.code} className="bg-white">
              <TableCell
                data-sticky-fund-cell="true"
                className="sticky left-0 z-[1] w-[124px] min-w-[124px] max-w-[124px] border-b border-slate-100 bg-white px-2 py-1.5 shadow-[1px_0_0_0_theme(colors.slate.200)] [touch-action:pan-y]"
              >
                <Link
                  href={`/portfolio/${row.code}`}
                  prefetch={false}
                  title={row.debugSourceTag ? row.fundName + " · " + row.debugSourceTag : row.fundName}
                  className="block rounded-sm outline-none transition-colors hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-slate-300 [touch-action:pan-y]"
                  onClick={onBeforeNavigate}
                >
                  <div className="max-w-[108px] truncate text-[13px] font-semibold leading-[17px] text-slate-900">
                    {row.fundName}
                  </div>
                  <div className="mt-0.5 max-w-[108px] truncate text-[10px] tabular-nums text-slate-500">
                    {row.code}<span className="mx-1 text-slate-300 max-[355px]:mx-0.5">|</span>{row.holdingAmountLabel}
                  </div>
                </Link>
              </TableCell>
              {visibleColumns.map((column) => (
                <TableCell
                  key={`${row.code}-${column.id}`}
                  className="whitespace-nowrap border-b border-slate-100 px-1.5 py-1.5 text-right align-middle text-[13px] font-medium tabular-nums"
                >
                  {renderCellValue(row, column.id)}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </ScrollArea>
  );
}
