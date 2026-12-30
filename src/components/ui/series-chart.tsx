"use client";

import { CartesianGrid, Line, LineChart, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";
import { ChartContainer } from "@/components/ui/chart";

export type SeriesLine = {
  key: string;
  name: string;
  color: string;
  reference?: number | null;
  referenceColor?: string;
};

type SeriesChartProps = {
  data: { date: string; [key: string]: string | number | null }[];
  lines: SeriesLine[];
  precision?: number;
  tooltip?: boolean;
  height?: number;
};

export function SeriesChart({ data, lines, precision = 2, tooltip = true, height = 192 }: SeriesChartProps) {
  const values = lines.flatMap(({ key, reference }) => [
    ...data.map((point) => point[key]), reference,
  ]).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  if (!values.length) return <div className="chart-empty">暂无有效数据</div>;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const margin = Math.max((max - min) * 0.08, 10 ** -precision);
  const decimals = Math.min(precision, Math.max(0, Math.ceil(-Math.log10(margin))));
  const tick = { fill: "var(--chart-axis, #64748b)", fontSize: 11 };
  const shortRange = data.length < 250;

  return (
    <ChartContainer config={{}} className="aspect-auto w-full min-w-0" style={{ height }}>
      <LineChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--chart-grid, #e2e8f0)" strokeDasharray="3 4" />
        <XAxis dataKey="date" tick={tick} axisLine={false} tickLine={false} minTickGap={32}
          interval="preserveStartEnd" tickMargin={8}
          tickFormatter={(date: string) => date.length === 10 ? shortRange ? date.slice(5) : date.slice(0, 7) : date} />
        <YAxis domain={[min - margin, max + margin]} tick={tick} tickLine={false} axisLine={false}
          width={precision === 4 ? 52 : 40} tickCount={5} tickFormatter={(v: number) => v.toFixed(decimals)} />
        {tooltip && <Tooltip isAnimationActive={false} cursor={{ strokeDasharray: "3 3" }}
          formatter={(v) => typeof v === "number" ? v.toFixed(precision) : "—"}
          contentStyle={{ background: "var(--surface, white)", borderRadius: 12, borderColor: "var(--chart-grid, #e2e8f0)" }} />}
        {lines.map(({ key, reference, referenceColor, color }) => reference != null && (
          <ReferenceLine key={key} y={reference} stroke={referenceColor ?? color} strokeDasharray="5 4" strokeWidth={1.4} />
        ))}
        {lines.map(({ key, color, name }) => (
          <Line key={key} type="linear" name={name} dataKey={key} stroke={color} strokeWidth={1.8}
            dot={data.length === 1} activeDot={tooltip ? { r: 3 } : false} connectNulls={false} isAnimationActive={false} />
        ))}
      </LineChart>
    </ChartContainer>
  );
}
