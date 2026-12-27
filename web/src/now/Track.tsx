// A thing with a line: a product, a part of its site, a page. Its name goes in; its line answers for
// the days you pick. The same row at every depth, so going deeper teaches nothing new.

import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import type { OnDay } from "@core/record.ts";
import { cn } from "@/lib/utils";
import { Line, type Mark, type Span } from "./Line";

export type Thing = { id: string; name: string; sub: ReactNode; tone?: "down" | "up" | undefined; days: OnDay[]; breaks?: string[]; marks?: Mark[]; open?: (() => void) | undefined; near?: (() => void) | undefined };

export function Track({ t, from, to, span, onSpan, height = 60 }: { t: Thing; from: string; to: string; span: Span | null; onSpan: (s: Span | null) => void; height?: number }) {
  const words = (
    <>
      <span className="flex items-center gap-1 text-sm text-foreground">
        <span className="truncate">{t.name}</span>
        {t.open && <ChevronRight className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity duration-150 group-hover/t:opacity-100 group-focus-visible/t:opacity-100 pointer-coarse:opacity-100" aria-hidden="true" />}
      </span>
      <span className={cn("block truncate text-xs tabular-nums", t.tone === "down" ? "text-destructive" : t.tone === "up" ? "text-success" : "text-muted-foreground")}>{t.sub}</span>
    </>
  );
  return (
    <li className="flex flex-col border-b border-border py-1.5 last:border-0 sm:flex-row sm:items-center sm:gap-5">
      {t.open ? (
        <button type="button" data-row="" onClick={t.open} onPointerEnter={t.near} onFocus={t.near} className="group/t -mx-2 min-w-0 shrink-0 rounded-item px-2 py-1.5 text-left outline-none transition-colors duration-150 hover:bg-surface focus-visible:ring-2 focus-visible:ring-ring/60 sm:w-56">
          {words}
        </button>
      ) : (
        <div className="-mx-2 min-w-0 shrink-0 px-2 py-1.5 sm:w-56">{words}</div>
      )}
      {t.days.length > 1 ? (
        <Line className="min-w-0 flex-1" axis={false} height={height} days={t.days} from={from} to={to} breaks={t.breaks ?? []} marks={t.marks ?? []} span={span} onSpan={onSpan} label={t.name} />
      ) : (
        <p className="flex-1 text-sm text-muted-foreground">No numbers yet</p>
      )}
    </li>
  );
}
