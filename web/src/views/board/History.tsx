// Everything that changed the board, yours and Claude's, newest first, in one list. Undo to any
// point: your own edits step back in order; a change of Claude's goes with every change it made
// after it, and your cards stay as you left them.

import { Bot, Undo2, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type HistoryRow = { key: string; who: "you" | "claude"; said: string; at: number; undo: () => void; kept?: boolean };

const ago = (at: number, now: number): string => {
  const m = Math.max(0, Math.round((now - at) / 60_000));
  return m < 1 ? "just now" : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
};

export function History({ rows, now }: { rows: HistoryRow[]; now: number }) {
  if (!rows.length) return <p className="px-4 py-6 text-sm text-muted-foreground">Nothing has changed this board yet.</p>;
  return (
    <ol className="space-y-px px-2 pb-4">
      {rows.map((r, i) => (
        <li key={r.key} className="group flex items-start gap-3 rounded-tile px-2 py-2 hover:bg-muted/60">
          <span className={cn("mt-0.5 grid size-6 shrink-0 place-items-center rounded-full", r.who === "claude" ? "bg-claude/12 text-claude" : "bg-muted text-muted-foreground")}>
            {r.who === "claude" ? <Bot className="size-3.5" aria-hidden="true" /> : <User className="size-3.5" aria-hidden="true" />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm text-foreground">{r.said}</span>
            <span className="block text-xs text-muted-foreground">
              {r.who === "claude" ? "Claude" : "You"} · {ago(r.at, now)}
              {r.kept ? " · kept" : ""}
            </span>
          </span>
          <Button size="sm" variant="ghost" className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100" onClick={r.undo}>
            <Undo2 /> {i === 0 ? "Undo" : "Undo to here"}
          </Button>
        </li>
      ))}
    </ol>
  );
}
