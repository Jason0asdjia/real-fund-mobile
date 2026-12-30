"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { GripVertical } from "lucide-react";
import {
  closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

import { useAppState } from "@/components/app-provider";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { MobilePage } from "@/components/ui/mobile-page";
import { orderFunds } from "@/lib/portfolio";
import type { FundSnapshot } from "@/lib/types";

function FundItem({ fund, position }: { fund: FundSnapshot; position: number }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: fund.code });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`relative flex items-center gap-3 border-b border-slate-100 px-3 py-2 last:border-0 ${isDragging ? "z-10 bg-blue-50 shadow-lg" : "bg-white"}`}>
      <span className="w-6 text-center text-sm font-medium tabular-nums text-slate-500">{position}</span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold">{fund.name}</div>
        <div className="text-xs tabular-nums text-slate-500">{fund.code}</div>
      </div>
      <Button variant="outline" {...attributes} {...listeners} aria-label={`拖动排序 ${fund.name} ${fund.code}`}
        className="size-11 shrink-0 touch-none select-none p-0"
        style={{ cursor: isDragging ? "grabbing" : "grab", border: 0, color: "#53617a", backgroundColor: "transparent" }}>
        <GripVertical size={21} />
      </Button>
    </li>
  );
}

export default function ReorderPage() {
  const { state, hydrated, reorderFunds } = useAppState();
  const router = useRouter();
  const [draft, setDraft] = useState<string[]>([]);
  const funds = orderFunds(state.funds, draft);
  const codes = funds.map((fund) => fund.code);
  const changed = state.funds.some((fund, i) => fund.code !== codes[i]);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const onDrop = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = codes.indexOf(String(active.id));
    const to = codes.indexOf(String(over.id));
    if (from >= 0 && to >= 0) setDraft(arrayMove(codes, from, to));
  };
  const exit = () => router.replace("/portfolio");
  return (
    <MobilePage style={{ height: "var(--app-height)" }}>
      <header className="page-header">
        <Button variant="outline" onClick={exit}>取消</Button>
        <h1 className="m-0 text-lg font-bold">调整基金顺序</h1>
        <Button disabled={!changed} onClick={() => { reorderFunds(codes); exit(); }}>保存</Button>
      </header>
      <p className="shrink-0 px-4 pb-3 text-xs text-slate-500">
        {hydrated && !codes.length ? "还没有添加基金" : "按住右侧手柄上下拖动，保存后应用到持仓列表。"}
      </p>
      <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-[calc(var(--bottom-nav-safe-area)+1rem)]">
        {!!codes.length && <Card className="overflow-clip">
          <DndContext id="fund-order" sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDrop}
            accessibility={{
              screenReaderInstructions: { draggable: "按空格键开始排序，用上下键移动，再按空格键放下，按 Esc 取消。" },
              announcements: {
                onDragStart: ({ active }) => `正在移动基金 ${active.id}`,
                onDragOver: ({ over }) => over ? `第 ${codes.indexOf(String(over.id)) + 1} 位` : undefined,
                onDragEnd: () => "拖动结束，保存后生效",
                onDragCancel: () => "已取消拖动",
              },
            }}>
            <SortableContext items={codes} strategy={verticalListSortingStrategy}>
              <ol className="m-0 list-none p-0">
                {funds.map((fund, i) => <FundItem key={fund.code} fund={fund} position={i + 1} />)}
              </ol>
            </SortableContext>
          </DndContext>
        </Card>}
      </main>
    </MobilePage>
  );
}
