"use client";

import { BarChart3, History, Settings2, TrendingUp } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { useAppState } from "@/components/app-provider";
import { Tabs05 } from "@/components/ui/tabs-05";

const items = [
  { href: "/portfolio", label: "持仓", icon: BarChart3 },
  { href: "/market", label: "估值", icon: TrendingUp },
  { href: "/history", label: "历史", icon: History },
  { href: "/settings", label: "设置", icon: Settings2 },
];

export function BottomNav({ className }: { className?: string }) {
  const pathname = usePathname();
  const { state, autoRefreshCycleStartedAt, refreshing } = useAppState();
  const [progress, setProgress] = useState({ value: 0, duration: 0 });

  useEffect(() => {
    if (!autoRefreshCycleStartedAt || refreshing) {
      setProgress({ value: 0, duration: 0 });
      return;
    }
    const remaining = Math.max(0, autoRefreshCycleStartedAt + state.refreshMs - Date.now());
    setProgress({ value: 1 - remaining / state.refreshMs, duration: 0 });
    // 交给 CSS 合成进度条，避免每帧重绘整个导航。
    const frame = requestAnimationFrame(() => setProgress({ value: 1, duration: remaining }));
    return () => cancelAnimationFrame(frame);
  }, [autoRefreshCycleStartedAt, refreshing, state.refreshMs]);

  return (
    <Tabs05 items={items} pathname={pathname} className={className}
      style={{
        ["--bottom-nav-progress" as string]: progress.value,
        ["--progress-time" as string]: `${progress.duration}ms`,
      }}
    />
  );
}
