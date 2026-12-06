// One row in a list: a 40px tile, a title over one quiet line, up to two meta items, one
// action. Start uses it for repos, Settings for tools. Long text truncates.
import type * as React from "react";
import { cn } from "@/lib/utils";

export function IconTile({ children, strong }: { children: React.ReactNode; strong?: boolean }) {
  return <span className={cn("grid size-10 shrink-0 place-items-center rounded-tile text-sm ring-1", strong ? "bg-foreground text-background ring-foreground" : "bg-muted/70 text-foreground ring-border")}>{children}</span>;
}

export function ListRow({ tile, title, sub, meta, action, active, tone }: { tile?: React.ReactNode; title: React.ReactNode; sub?: React.ReactNode; meta?: React.ReactNode; action?: React.ReactNode; active?: boolean; tone?: "quiet" | "error" }) {
  return (
    <div className={cn("flex w-full items-center gap-3 px-3 py-3 text-left transition-colors duration-150", active && "bg-muted/60")}>
      {tile}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-foreground">{title}</span>
        {sub && <span className={cn("block truncate text-sm", tone === "error" ? "text-destructive" : "text-muted-foreground")}>{sub}</span>}
      </span>
      {meta && <span className="hidden shrink-0 items-center gap-3 text-xs text-muted-foreground sm:flex">{meta}</span>}
      {action}
    </div>
  );
}
