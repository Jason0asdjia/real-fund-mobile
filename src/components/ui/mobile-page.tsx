"use client";

import { type HTMLAttributes, type ReactNode, useEffect } from "react";
import { cn } from "@/lib/utils";

export function MobilePage({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  useEffect(() => {
    document.body.classList.add("app-page-self-scroll");
    return () => document.body.classList.remove("app-page-self-scroll");
  }, []);

  return <div className={cn("mobile-page", className)} {...props} />;
}

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="page-header">
      <h1 className="typo-page-title">{title}</h1>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </header>
  );
}
