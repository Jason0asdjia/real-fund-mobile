import { Button } from "@/components/ui/button";

type Props<T extends string | number> = {
  label: string;
  options: readonly { key: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
};

export function SegmentedControl<T extends string | number>({ label, options, value, onChange }: Props<T>) {
  return (
    <div role="group" aria-label={label} className="flex gap-1 overflow-x-auto rounded-xl bg-[var(--control-bg,#e7ecf4)] p-1 [scrollbar-width:none]">
      {options.map((option) => (
        <Button key={option.key} variant="outline" aria-pressed={value === option.key}
          className="min-h-9 shrink-0 grow whitespace-nowrap rounded-lg px-2 text-[13px] aria-pressed:shadow-sm"
          style={{ border: 0, color: "inherit", background: value === option.key ? "var(--surface, white)" : "transparent" }}
          onClick={() => onChange(option.key)}>
          {option.label}
        </Button>
      ))}
    </div>
  );
}
