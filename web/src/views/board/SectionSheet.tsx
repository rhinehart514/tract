// One section of the board as a whole: how it's doing, what Claude runs in it, what nothing measures,
// and other ways to win it. The board shows the shape of the go-to-market; this shows whether that
// part of it works. Every number comes from what Tract holds (a tool's reading, results by ref, a
// card's list); a step nothing measures is named, never left looking fine.
import { leadOf } from "@core/noise.ts";
import { countShort, STAGE_WORDS, stageOf } from "@core/lists.ts";
import { kindWords, OUTCOME_KINDS } from "@core/outcomes.ts";
import type { SectionStats } from "@core/sections.ts";
import type { ArchNode, Workspace } from "@core/types.ts";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { agoWords } from "@/lib/api";
import { amount, Sparkline, Trend } from "@/lib/arch";
import { cn } from "@/lib/utils";
import { powersFor } from "../story/plain";
import { listWords } from "./List";

export type SectionAsks = { observe: string; explore: string; measure: string };

function Tile({ label, value, sub, children }: { label: string; value: string; sub?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="min-w-0 space-y-1 rounded-panel bg-background p-3.5 shadow-card ring-1 ring-border/60">
      <p className="truncate text-xs text-muted-foreground">{label}</p>
      <p className="text-2xl leading-none font-medium tracking-[-0.03em] text-foreground tabular-nums">{value}</p>
      <div className="flex min-h-5 items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="truncate">{sub}</span>
        {children}
      </div>
    </div>
  );
}

export function SectionSheet({
  open,
  onOpenChange,
  title,
  question,
  dot,
  ws,
  nodes,
  stats,
  asks,
  busy,
  onAsk,
  onOpenCard,
  onTools,
  onCatchUp,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  question: string;
  dot: string;
  ws: Workspace;
  nodes: ArchNode[];
  stats: SectionStats;
  asks: SectionAsks;
  busy: boolean;
  onAsk: (selection: string[], instruction: string, asked: string) => void;
  onOpenCard: (id: string) => void;
  onTools: () => void;
  onCatchUp: () => void;
}) {
  const ids = new Set(nodes.map((n) => n.id));
  const steps = nodes.filter((n) => n.kind !== "note");
  // What happened to its cards, not where they sit: moves are left out.
  const recent = ws.activity.filter((a) => a.cards.some((c) => ids.has(c)) && !/^Moved /.test(a.said)).slice(0, 8);
  const back = OUTCOME_KINDS.filter((k) => stats.results[k]);
  const ask = (instruction: string, asked: string) => onAsk(steps.map((n) => n.id), instruction, asked);
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={title} className="max-w-3xl">
      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <span className={cn("size-2 rounded-full", dot)} aria-hidden="true" />
            {question}
          </p>
          <div role="group" aria-label="Claude on this section" className="flex flex-wrap gap-1.5">
            <Button size="sm" disabled={busy} onClick={() => ask(asks.explore, `Explore ${title}`)}>
              Explore 3 other ways
            </Button>
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => ask(asks.observe, `Observe ${title}`)}>
              Observe
            </Button>
            <Button size="sm" variant="secondary" disabled={busy || !stats.blind.length} onClick={() => ask(asks.measure, `Measure ${title}`)}>
              Measure
            </Button>
          </div>
        </div>

        {/* How it's doing: each number its cards carry, added up, then what came back and what was found. */}
        <section aria-label="How it's doing" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {stats.numbers.slice(0, 4).map((n) => (
            <Tile key={n.label} label={n.label} value={amount(n.value)} sub={`${n.cards} ${n.cards === 1 ? "card" : "cards"}`}>
              <Trend r={{ nodeId: "", label: n.label, value: n.value, period: "", source: "", at: "", before: n.before, history: n.history }} />
              <Sparkline values={n.history} className="w-14" />
            </Tile>
          ))}
          {back.slice(0, 2).map((k) => (
            <Tile key={k} label="Came back from your links" value={countShort(stats.results[k] ?? 0)} sub={kindWords(k, stats.results[k] ?? 0).replace(/^[\d,.k]+\s/, "")} />
          ))}
          {stats.found > 0 && <Tile label="On its lists" value={countShort(stats.found)} sub={stats.foundWeek ? `+${countShort(stats.foundWeek)} this week` : "Nothing new this week"} />}
          <Tile label="Measured" value={`${stats.measured}/${stats.cards}`} sub={stats.running ? `Claude fills ${stats.running}` : `${stats.live} live`}>
            <span className="h-1 w-14 overflow-hidden rounded-full bg-muted" aria-hidden="true">
              <span className="block h-full bg-foreground/70" style={{ width: `${stats.cards ? (stats.measured / stats.cards) * 100 : 0}%` }} />
            </span>
          </Tile>
        </section>

        {/* Every step in the section: how far it has come and its number. */}
        <section aria-label="Its steps" className="space-y-1.5">
          <h3 className="text-xs font-medium text-muted-foreground">Steps · {steps.length}</h3>
          {steps.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing here yet. Explore asks Claude for three ways to start it.</p>
          ) : (
            <ul className="divide-y divide-border/60 rounded-panel bg-background shadow-card ring-1 ring-border/60">
              {steps.map((n) => {
                const r = leadOf(ws.readings[n.id]);
                const list = ws.lists[n.id];
                const stage = stageOf(n, list, Boolean(r));
                return (
                  <li key={n.id}>
                    <button type="button" onClick={() => onOpenCard(n.id)} className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left outline-none hover:bg-muted/40 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-selection">
                      <span className="min-w-0 flex-1 truncate text-sm text-foreground">{n.label}</span>
                      <span className={cn("hidden shrink-0 rounded-full px-2 py-px text-xs ring-1 sm:inline", stage === "running" ? "text-claude ring-claude/40" : stage === "sketch" ? "text-muted-foreground ring-border" : "text-foreground ring-border")}>{STAGE_WORDS[stage]}</span>
                      <span className="w-40 shrink-0 truncate text-right text-xs text-muted-foreground tabular-nums">{r ? `${amount(r.value)} ${r.label.toLowerCase()}` : (listWords(list) ?? "Not measured")}</span>
                      <span className="w-14 shrink-0">{r && <Sparkline values={r.history} className="w-14" />}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* What nothing measures: each with the one ask that would measure it. */}
        {stats.blind.length > 0 && (
          <section aria-label="Blind spots" className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-medium text-muted-foreground">Nothing measures · {stats.blind.length}</h3>
              <Button size="sm" variant="ghost" onClick={onTools}>
                Connect a tool
              </Button>
            </div>
            <ul className="flex flex-wrap gap-1.5">
              {stats.blind.map((n) => {
                const m = powersFor(n).measure;
                return (
                  <li key={n.id} className="flex items-center gap-1 rounded-full bg-background py-0.5 pr-0.5 pl-3 text-xs ring-1 ring-border">
                    <span className="max-w-56 truncate text-foreground">{n.label}</span>
                    <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" disabled={busy} onClick={() => onAsk([n.id], m.ask, m.label)}>
                      Measure
                    </Button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        <section aria-label="What happened here" className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-medium text-muted-foreground">What happened here</h3>
            <Button size="sm" variant="ghost" disabled={busy} onClick={onCatchUp}>
              Read what's already out there
            </Button>
          </div>
          {recent.length ? (
            <ul className="space-y-1">
              {recent.map((a) => (
                <li key={a.id} className="flex gap-2 text-xs">
                  <span className="w-16 shrink-0 text-muted-foreground tabular-nums">{agoWords(a.at)}</span>
                  <span className="shrink-0 text-muted-foreground">{a.who}</span>
                  <span className="min-w-0 truncate text-foreground">{a.said}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted-foreground">Nothing yet.</p>
          )}
        </section>
      </div>
    </Sheet>
  );
}
