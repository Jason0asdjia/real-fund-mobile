"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { ChevronLeft, X } from "lucide-react";

import { cn } from "@/lib/utils";

type ButtonVariant = "primary" | "destructive" | "outline";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  children: ReactNode;
};

const variantStyle: Record<ButtonVariant, React.CSSProperties> = {
  primary: { backgroundColor: "#00193c", color: "#fff" },
  destructive: { backgroundColor: "#ba1a1a", color: "#fff" },
  outline: { backgroundColor: "#fff", borderColor: "#d5dbea", color: "#131b2e", borderWidth: 1, borderStyle: "solid" },
};

export function Button({ variant = "primary", className, style, children, ...props }: ButtonProps) {
  return (
    <button
      type="button"
      className={cn("inline-flex min-h-10 items-center justify-center rounded-xl px-3 text-sm font-semibold disabled:opacity-60", className)}
      style={{ ...variantStyle[variant], ...style }}
      {...props}
    >
      {children}
    </button>
  );
}

export function BackButton({ onClick, className, iconOnly }: Pick<ButtonProps, "onClick" | "className"> & { iconOnly?: boolean }) {
  return (
    <Button variant="outline" aria-label="返回" onClick={onClick}
      className={cn("min-w-10 gap-1 p-0 font-normal", className)}
      style={{ border: 0, backgroundColor: "transparent", color: "#24467c" }}>
      <ChevronLeft size={iconOnly ? 20 : 16} />
      {!iconOnly && "返回"}
    </Button>
  );
}

export function CloseButton({ onClick, label = "关闭弹窗" }: Pick<ButtonProps, "onClick"> & { label?: string }) {
  return (
    <Button variant="outline" aria-label={label} onClick={onClick} className="w-10 shrink-0 rounded-full p-0"
      style={{ border: 0, backgroundColor: "transparent", color: "#53617a" }}>
      <X size={18} />
    </Button>
  );
}
