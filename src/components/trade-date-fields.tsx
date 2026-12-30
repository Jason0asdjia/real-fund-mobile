"use client";

import { DatePicker } from "antd";
import zhCN from "antd/locale/zh_CN";
import dayjs from "dayjs";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

type Props = {
  tradeDate: string;
  today: string;
  beforeClose: boolean;
  setTradeDate: (value: string) => void;
  setBeforeClose: (value: boolean) => void;
};

export function TradeDateFields({ tradeDate, today, beforeClose, setTradeDate, setBeforeClose }: Props) {
  return (
    <Card className="divide-y divide-slate-200">
      <div className="p-3">
        <label className="mb-1 block typo-label" htmlFor="trade-date">交易日期</label>
        <DatePicker
          id="trade-date"
          value={tradeDate ? dayjs(tradeDate, "YYYY-MM-DD") : null}
          format="YYYY-MM-DD"
          allowClear={false}
          inputReadOnly
          disabledDate={(current) => current.format("YYYY-MM-DD") > today}
          locale={zhCN.DatePicker}
          className="no-zoom-picker w-full text-base"
          onChange={(_, dateString) => setTradeDate(Array.isArray(dateString) ? dateString[0] || "" : dateString || "")}
        />
      </div>
      <div className="p-3">
        <div className="mb-2 typo-label">成交时间节点</div>
        <div className="grid grid-cols-2 gap-2">
          {[true, false].map((before) => (
            <Button key={String(before)} variant="outline" aria-pressed={beforeClose === before}
              className="flex-col gap-1 px-1 py-2 text-[13px]"
              style={beforeClose === before ? { background: "#edf4ff", color: "#174fae", borderColor: "#91b2ef" } : undefined}
              onClick={() => setBeforeClose(before)}>
              {before ? "15:00 前" : "15:00 后"}
              <span className="text-xs font-normal text-slate-500">{before ? "下个交易日确认" : "后两个交易日确认"}</span>
            </Button>
          ))}
        </div>
      </div>
    </Card>
  );
}
