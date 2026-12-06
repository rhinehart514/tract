// Claude's last change to the board, one edit at a time, after Detent's Diff Review on 21st.dev:
// what it added, changed and removed, each row jumping to its card, and the call for the whole
// change (Keep all, Undo all). Cards of yours Claude would have changed are listed as left alone.

import { Check, Minus, Plus, Shuffle } from "lucide-react";
import { useState } from "react";
import type { ArchNode, BoardChange } from "@core/types.ts";
import { AREA_BG } from "@/views/story/StoryCard";
import { areaOf } from "@core/shapes.ts";
import { cn, plural } from "@/lib/utils";

const ago = (at: string, now: number): string => {
  const m = Math.max(0, Math.round((now - Date.parse(at)) / 60_000));
  return m < 1 ? "now" : m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
};
const words = (id: string) => id.replace(/[-_]+/g, " ").replace(/^./, (c) => c.toUpperCase());

export function ChangeReview({
  change,
  nodes,
  settled,
  busy,
  now,
  onSelect,
  onKeep,
  onUndo,
  who = "Claude",
}: {
  who?: string;
  change: BoardChange;
  nodes: ArchNode[];
  settled: boolean;
  busy: boolean;
  now: number;
  onSelect: (id: string) => void;
  onKeep: () => void;
  onUndo: () => void;
}) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const rows: { verb: string; id: string; tone: "add" | "change" | "remove" | "kept" }[] = [
    ...change.added.map((id) => ({ verb: "New card", id, tone: "add" as const })),
    ...change.changed.map((id) => ({ verb: "Changed", id, tone: "change" as const })),
    ...change.removed.map((id) => ({ verb: "Removed", id, tone: "remove" as const })),
  ];
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, 4);
  const tally = [change.added.length && `+${change.added.length}`, change.changed.length && `~${change.changed.length}`, change.removed.length && `−${change.removed.length}`].filter(Boolean).join("  ");
  return (
    <section aria-label={`${who}'s last change`} className="overflow-hidden rounded-[18px] bg-background shadow-card ring-1 ring-border/60">
      <header className="space-y-1.5 border-b border-border px-4 pt-3.5 pb-3">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-foreground">{who}'s change</h3>
          {tally && <span className="font-mono text-xs text-muted-foreground">{tally}</span>}
          <span className="ml-auto text-xs text-muted-foreground">{ago(change.at, now)}</span>
        </div>
        {change.why && <p className="text-[12.5px] leading-relaxed text-muted-foreground">“{change.why}”</p>}
      </header>
      <ul className="max-h-72 divide-y divide-border overflow-y-auto">
        {shown.map((r) => {
          const n = byId.get(r.id);
          const area = n ? areaOf(n) : null;
          const Icon = r.tone === "add" ? Plus : r.tone === "remove" ? Minus : r.tone === "change" ? Shuffle : Check;
          return (
            <li key={`${r.tone}-${r.id}`}>
              <button
                type="button"
                disabled={!n}
                onClick={() => n && onSelect(r.id)}
                className="flex w-full items-start gap-3 px-4 py-2.5 text-left outline-none transition-colors duration-150 hover:bg-muted/50 focus-visible:bg-muted/60 disabled:cursor-default"
              >
                <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-[6px]", r.tone === "add" ? "bg-success/12 text-success" : r.tone === "remove" ? "bg-destructive/10 text-destructive" : r.tone === "change" ? "bg-selection/10 text-selection" : "bg-muted text-muted-foreground")}>
                  <Icon className="size-3" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{r.verb}</span>
                  <span className={cn("flex items-center gap-1.5 text-[13px] text-foreground", r.tone === "remove" && "text-muted-foreground line-through")}>
                    {area && <span className={cn("size-1.5 shrink-0 rounded-full", AREA_BG[area])} aria-hidden="true" />}
                    <span className="min-w-0 truncate">{n?.label ?? words(r.id)}</span>
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {(rows.length > shown.length || change.kept.length > 0) && (
        <p className="flex items-center gap-2 border-t border-border px-4 py-2 text-xs text-muted-foreground">
          {rows.length > shown.length && (
            <button type="button" onClick={() => setAll(true)} className="font-medium text-foreground outline-none hover:underline focus-visible:underline">
              {rows.length - shown.length} more
            </button>
          )}
          {change.kept.length > 0 && <span>Left {change.kept.length} of your cards as they are.</span>}
        </p>
      )}
      <footer className="flex items-center gap-2 border-t border-border px-4 py-3">
        {settled ? (
          <span className="flex items-center gap-1.5 text-xs font-medium text-success">
            <Check className="size-3.5" aria-hidden="true" /> Kept
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">{plural(change.added.length + change.changed.length + change.removed.length, "edit")}</span>
        )}
        <button type="button" disabled={busy} onClick={onUndo} className="ml-auto h-8 rounded-full px-3 text-[13px] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection disabled:opacity-45">
          Undo all
        </button>
        {!settled && (
          <button type="button" disabled={busy} onClick={onKeep} className="h-8 rounded-full bg-foreground px-3.5 text-[13px] font-medium text-background outline-none hover:bg-foreground/90 focus-visible:ring-2 focus-visible:ring-selection disabled:opacity-45">
            Keep all
          </button>
        )}
      </footer>
    </section>
  );
}
