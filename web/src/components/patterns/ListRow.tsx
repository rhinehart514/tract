// One row in a framed list, after 21st.dev's Preferences Card (ssych) and libraries.dev's
// item footer: a 40px icon tile, a title over one quiet line, up to two meta items, one
// action.
// Slots: tile, title, sub, meta (max 2), action (max 1). Long text truncates.
import type * as React from "react";
import { cn } from "@/lib/utils";

export function IconTile({ children, strong, className }: { children: React.ReactNode; strong?: boolean; className?: string }) {
  return (
    <span className={cn("grid size-10 shrink-0 place-items-center rounded-tile text-sm ring-1", strong ? "bg-foreground text-background ring-foreground" : "bg-muted/70 text-foreground ring-border", className)}>
      {children}
    </span>
  );
}

export function ListRow({
  tile,
  title,
  sub,
  meta,
  action,
  active,
  className,
}: {
  tile?: React.ReactNode;
  title: React.ReactNode;
  sub?: React.ReactNode;
  meta?: React.ReactNode;
  action?: React.ReactNode;
  active?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("flex w-full items-center gap-3 px-3 py-3 text-left transition-colors duration-150", active && "bg-muted/60", className)}>
      {tile}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-foreground">{title}</span>
        {sub && <span className="block truncate text-sm text-muted-foreground">{sub}</span>}
      </span>
      {meta && <span className="hidden shrink-0 items-center gap-3 text-xs text-muted-foreground sm:flex">{meta}</span>}
      {action}
    </div>
  );
}
