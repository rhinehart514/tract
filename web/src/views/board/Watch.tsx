// Watching a GTM change fast, for vibe-coding go-to-market with agents in the terminal:
//   ChecksPill / ChecksPanel  the GTM's checks, like CI: one status, each red saying what and where
//   NumbersStrip              every connected number under the top bar, a real drop flagged with the change before it
//   ActivityPanel             the Activity tab: runs waiting on you (keep or undo each as one), cards
//                             that keep changing, asks in flight, every write as it lands, checkpoints,
//                             and the trust switch
//   ReplayBar                 scrub through the day's boards
//   useNotify                 a system notification when an ask finishes or something new waits, while you're away

import { Bot, Eye, CircleCheck, CircleX, FileWarning, Pause, Play, TriangleAlert, User, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ActivityEntry, AgentRequest, AgentRun, ArchNode, Bet, GtmCheck, GtmChecks, Reading, Snapshot, Workspace } from "@core/types.ts";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { amount, Sparkline } from "@/lib/arch";
import { unquote } from "@core/claimtext.ts";
import { realDrop } from "@core/noise.ts";
import { ago } from "@/lib/api";
import { cn, plural } from "@/lib/utils";
import { isRefKind } from "@core/types.ts";
import { lensLabel } from "../story/lens";

const PEOPLE = new Set(["you", "file"]);
const time = (iso: string) => new Date(iso.includes("T") ? iso : `${iso.replace(" ", "T")}Z`).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

// ---------------------------------------------------------------- checks

const STATUS: Record<GtmChecks["status"], { dot: string; words: (c: GtmChecks) => string }> = {
  pass: { dot: "bg-success", words: () => "Checks pass" },
  // It counts checks on the plan, not what waits on you (that's the Inbox), so it says "check".
  warn: { dot: "bg-warning", words: (c) => plural(c.checks.length, "check") + " to look at" },
  fail: { dot: "bg-destructive", words: (c) => `${plural(c.checks.filter((x) => x.level === "fail").length, "check")} failing` },
};

// The one pill in the top bar for what needs a look: what waits on you, then the checks, each
// counted on its own so its number is the one the Inbox (and the product menu, and the home) shows.
// It opens right under itself, a short read, not a sheet.
export const lookWords = (waiting: number, checks: number): string =>
  waiting && checks ? `${waiting} waiting · ${plural(checks, "check")}` : waiting ? `${waiting} waiting on you` : checks ? `${plural(checks, "check")} to look at` : "All clear";

export function ChecksPill({ checks, waiting = 0, open, onOpenChange, children }: { checks: GtmChecks; waiting?: number; open: boolean; onOpenChange: (open: boolean) => void; children: ReactNode }) {
  const s = STATUS[checks.status];
  const total = waiting + checks.checks.length;
  const fail = checks.status === "fail";
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger
        aria-label={`To look at: ${plural(waiting, "thing")} waiting, ${s.words(checks)}`}
        className={cn("flex h-7 items-center gap-2 rounded-full px-2.5 text-xs ring-1 outline-none focus-visible:ring-selection data-popup-open:bg-muted", fail ? "text-destructive ring-destructive/40 hover:bg-destructive/5" : "text-muted-foreground ring-border hover:text-foreground")}
      >
        <span className={cn("size-1.5 rounded-full", fail ? "bg-destructive" : total ? "bg-warning" : "bg-success")} aria-hidden="true" />
        {lookWords(waiting, checks.checks.length)}
      </PopoverTrigger>
      <PopoverContent title="To look at" hideTitle>
        {children}
      </PopoverContent>
    </Popover>
  );
}

const CheckIcon = ({ c }: { c: GtmCheck }) => (c.level === "fail" ? <CircleX className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" /> : <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />);

export function ChecksPanel({ checks, checking, onCheck, onOpen, onFix }: { checks: GtmChecks; checking: boolean; onCheck: () => void; onOpen: (c: GtmCheck) => void; onFix: (() => void) | null }) {
  const reds = checks.checks.filter((c) => c.level === "fail").length;
  // A check's detail folds under it: Show can only open one place, and some checks (several numbers,
  // facts nobody vouched for) have no one place to open.
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section aria-label="Checks" className="space-y-2 border-t border-border px-2 pt-2 pb-3">
      <h2 className="flex h-8 items-center px-2 text-xs font-medium text-muted-foreground">Checks</h2>
      {checks.checks.length === 0 ? (
        <p className="flex items-center gap-2 px-2 text-sm text-foreground">
          <CircleCheck className="size-4 text-success" aria-hidden="true" /> Everything passes.
        </p>
      ) : (
        <ul className="space-y-1" aria-label="What to fix">
          {checks.checks.map((c) => (
            <li key={c.id}>
              <div className="flex items-start gap-1 rounded-tile hover:bg-muted">
                <button type="button" onClick={() => onOpen(c)} disabled={!c.card && !c.asset} className="flex min-w-0 flex-1 items-start gap-2.5 rounded-tile px-2.5 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-selection">
                  <CheckIcon c={c} />
                  <span className="min-w-0 flex-1 text-sm text-foreground">{c.title}</span>
                  {(c.card || c.asset) && <span className="shrink-0 text-xs text-muted-foreground">Show</span>}
                </button>
                {c.detail?.trim() && (
                  <button type="button" aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)} className="shrink-0 rounded-tile px-2 py-2 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection">
                    {open === c.id ? "Hide" : "Details"}
                  </button>
                )}
              </div>
              {open === c.id && c.detail?.trim() && <p className="px-9 pb-2 text-xs whitespace-pre-wrap text-muted-foreground">{c.detail}</p>}
            </li>
          ))}
        </ul>
      )}
      {checks.passed.length > 0 && (
        <p className="flex flex-wrap items-center gap-1.5 px-2.5 text-xs text-muted-foreground">
          <CircleCheck className="size-3.5 text-success" aria-hidden="true" />
          {checks.passed.join(" · ")}
        </p>
      )}
      <div className="flex items-center gap-2 px-2 pt-1">
        {onFix && reds > 0 && (
          <Button size="sm" onClick={onFix}>
            Ask Claude to fix the {reds === 1 ? "red" : `${reds} reds`}
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={onCheck} disabled={checking}>
          {checking ? "Checking links…" : "Check links now"}
        </Button>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- numbers

// A reading that fell by a fifth or more since the one before, and for counts, by more than chance.
const dropOf = (r: Reading): number | null => realDrop(r.before, r.value);
const sqlMs = (s: string) => Date.parse(s.includes("T") ? s : `${s.replace(" ", "T")}Z`);

// The last agent change before a reading came in. Said as timing ("after"), never as the cause:
// one change before one drop proves nothing.
const changeBefore = (r: Reading, activity: ActivityEntry[]): ActivityEntry | null => {
  const at = sqlMs(r.at);
  // Readings are stored to the second, changes to the millisecond: a change in the same second counts as before.
  // Tract's own writes (a number it recorded, a check) are not an agent's change to blame.
  return activity.find((a) => a.kind === "board" && !PEOPLE.has(a.who) && a.who !== "Tract" && Date.parse(a.at) < at + 1000 && at - Date.parse(a.at) < 7 * 86_400_000) ?? null;
};

// `bare`: set inside the top bar, beside the GTM's name, instead of as a bar of its own.
export function NumbersStrip({ readings, nodes, bet, activity, onCard, track = null, bare = false }: { readings: Record<string, Reading[]>; nodes: ArchNode[]; bet: Bet | null; activity: ActivityEntry[]; onCard: (id: string) => void; track?: ReactNode; bare?: boolean }) {
  const all = Object.values(readings)
    .flat()
    .filter((r) => nodes.some((n) => n.id === r.nodeId));
  if (!all.length && !bet?.count && !track) return null;
  // Drops first: they're what to look at.
  all.sort((a, b) => (dropOf(b) ?? 0) - (dropOf(a) ?? 0));
  return (
    <div role="region" aria-label="Numbers" className={cn("flex items-center gap-0.5 overflow-x-auto", bare ? "min-w-0 [scrollbar-width:none] [mask-image:linear-gradient(to_right,black_calc(100%-32px),transparent)]" : "h-10 shrink-0 border-b border-border bg-background px-3")}>
      {track}
      {track && all.length > 0 && <span className="mx-1 h-4 w-px shrink-0 bg-border" aria-hidden="true" />}
      {!track && bet?.count && (
        <span className="flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs">
          <span className="text-muted-foreground">The bet</span>
          <span className="font-medium text-foreground tabular-nums">{bet.count.n}</span>
          {bet.test?.pass && <span className="text-muted-foreground">of {bet.test.pass}</span>}
        </span>
      )}
      {all.map((r) => {
        const n = nodes.find((x) => x.id === r.nodeId);
        const drop = dropOf(r);
        const after = drop ? changeBefore(r, activity) : null;
        return (
          <button
            key={`${r.nodeId}/${r.label}`}
            type="button"
            onClick={() => onCard(r.nodeId)}
            title={undefined}
            className="flex h-7 shrink-0 items-center gap-2 rounded-full px-2.5 text-xs outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection"
          >
            {/* The number and what it counts; its card's name is a click away. A drop is said in red. */}
            <span className="sr-only">{n?.label ?? r.nodeId}: </span>
            <span className="font-medium text-foreground tabular-nums">
              {amount(r.value)} {r.label}
            </span>
            <Sparkline values={r.history} className={cn("h-4 w-12", drop ? "text-destructive" : "text-muted-foreground")} />
            {drop !== null && (
              <span className="text-destructive">
                down {drop}%{after ? <span className="text-muted-foreground">, after {after.who}'s change at {time(after.at)}</span> : ""}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- the Activity tab

const WhoIcon = ({ who }: { who: string }) => {
  const cls = "size-3.5 shrink-0";
  if (who === "you") return <User className={cn(cls, "text-muted-foreground")} aria-hidden="true" />;
  if (who === "file") return <FileWarning className={cn(cls, "text-warning")} aria-hidden="true" />;
  if (who === "Tract") return <Eye className={cn(cls, "text-muted-foreground")} aria-hidden="true" />;
  return <Bot className={cn(cls, "text-claude")} aria-hidden="true" />;
};
// How long ago, while that's the useful word ("now", "4m", "3h"); the clock time after that.
const when = (iso: string) => {
  const a = ago(iso);
  return !a || a.endsWith("d") ? time(iso) : a;
};
// One day's writes under its name: Today, Yesterday, then the date.
const byDay = (rows: ActivityEntry[]): [string, ActivityEntry[]][] => {
  const today = new Date();
  const name = (iso: string) => {
    const d = new Date(sqlMs(iso));
    const days = Math.round((new Date(today.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86_400_000);
    return days === 0 ? "Today" : days === 1 ? "Yesterday" : d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  };
  const out: [string, ActivityEntry[]][] = [];
  for (const r of rows) {
    const n = name(r.at);
    const last = out.at(-1);
    if (last && last[0] === n) last[1].push(r);
    else out.push([n, [r]]);
  }
  return out;
};
// What a write did, with the names of what it touched in ink, so the eye lands on them.
function Said({ text }: { text: string }) {
  return (
    <>
      {text.split(/(“[^”]*”)/).map((part, i) => (part.startsWith("“") ? <span key={i} className="text-foreground">{part}</span> : part))}
    </>
  );
}
const whoWords = (who: string) => (who === "you" ? "You" : who === "file" ? "The file" : who);

function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-2">
      <div className="flex h-6 items-center justify-between">
        <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

function RunCard({ run, nodes, onCard, onKeep, onUndo, onReview, busy }: { run: AgentRun; nodes: ArchNode[]; onCard: (ids: string[]) => void; onKeep: () => void; onUndo: () => void; onReview?: () => void; busy: boolean }) {
  const label = (id: string) => nodes.find((n) => n.id === id)?.label ?? id;
  const rows: [string, string[], string][] = [
    ["Added", run.added, "text-success"],
    ["Changed", run.changed, "text-foreground"],
    ["Removed", run.removed, "text-destructive"],
  ];
  return (
    <article aria-label={`Run by ${run.agent}`} className="space-y-3 rounded-[16px] bg-background p-3.5 shadow-card ring-1 ring-border/60">
      <header className="flex items-start gap-2">
        <WhoIcon who={run.agent} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-foreground">{run.prompt ? `“${run.prompt}”` : "No prompt named"}</p>
          <p className="text-xs text-muted-foreground">
            {run.agent} · {run.changes.length} change{run.changes.length === 1 ? "" : "s"} · {ago(run.lastAt) === "now" ? "just now" : `${ago(run.lastAt)} ago`}
          </p>
        </div>
      </header>
      <dl className="space-y-1.5">
        {rows
          .filter(([, ids]) => ids.length)
          .map(([what, ids, tone]) => (
            <div key={what} className="flex gap-2 text-xs">
              <dt className={cn("w-16 shrink-0", tone)}>
                {what} {ids.length}
              </dt>
              <dd className="flex min-w-0 flex-wrap gap-1">
                {ids.slice(0, 5).map((id) => (
                  <button key={id} type="button" onClick={() => onCard([id])} disabled={what === "Removed"} className="max-w-[16ch] truncate rounded-[6px] bg-muted px-1.5 py-0.5 text-foreground outline-none hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-selection disabled:line-through disabled:opacity-70">
                    {label(id)}
                  </button>
                ))}
                {ids.length > 5 && <span className="text-muted-foreground">+{ids.length - 5}</span>}
              </dd>
            </div>
          ))}
        {!run.added.length && !run.changed.length && !run.removed.length && <p className="text-xs text-muted-foreground">{run.lines[0]?.said ?? "Nothing left on the board from it."}</p>}
      </dl>
      {!run.settled && run.changes.length > 0 && (
        <div className="flex items-center justify-end gap-1.5">
          {onReview && (
            <Button size="sm" variant="ghost" className="mr-auto" onClick={onReview}>
              Review
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={onUndo} disabled={busy}>
            Undo the run
          </Button>
          <Button size="sm" onClick={onKeep} disabled={busy}>
            Keep the run
          </Button>
        </div>
      )}
    </article>
  );
}

export function ActivityPanel({
  ws,
  onCard,
  onKeepRun,
  onUndoRun,
  checkpoints = false,
  onTrust,
  onSaveCheckpoint,
  onRestoreCheckpoint,
  onAsk,
  onHistory,
  busy,
  onReviewRun,
}: {
  ws: Workspace;
  onCard: (ids: string[]) => void;
  onKeepRun: (run: string) => void;
  onUndoRun: (run: string) => void;
  // Checkpoints show only when asked for (⌘K: Checkpoints), with the name box ready; replay is ⌘K's too.
  checkpoints?: boolean;
  onTrust: (on: boolean) => void;
  onSaveCheckpoint: (name: string) => void;
  onRestoreCheckpoint: (id: number, name: string) => void;
  onAsk: (cards: string[], instruction: string, asked: string) => void;
  onHistory: () => void;
  busy: boolean;
  // Opens one run's review sheet (RunReview.tsx).
  onReviewRun?: (run: string) => void;
}) {
  // A lens card (value, copy, fact, number) has no words of its own: it's named by what it shows.
  const nodes = ws.architecture.nodes.map((n) => {
    const lens = isRefKind(n.kind) ? ws.cards.find((c) => c.id === n.id) : undefined;
    return lens ? { ...n, label: lensLabel(lens) } : n;
  });
  const waiting = ws.runs.filter((r) => !r.settled && r.changes.length);
  const done = ws.runs.filter((r) => r.settled || !r.changes.length).slice(0, 4);
  // Cards that changed four or more times today: usually a sign the ask behind them is under-specified.
  const hot = Object.entries(ws.heat)
    .filter(([id, n]) => n >= 4 && nodes.some((x) => x.id === id))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);
  const asks = ws.requests.filter((r) => r.status === "open" || r.status === "running");
  const [naming, setNaming] = useState<string | null>(checkpoints ? "" : null);
  return (
    <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-4">
      <div className="flex items-center gap-2">
        <span className="relative flex size-2" aria-hidden="true">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-success/40" />
          <span className="relative inline-flex size-2 rounded-full bg-success" />
        </span>
        <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">Live</p>
        <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={onHistory}>
          History
        </Button>
      </div>

      {waiting.length > 0 && (
        <Section title={`Waiting on you · ${waiting.length} run${waiting.length === 1 ? "" : "s"}`}>
          <div className="space-y-2.5">
            {waiting.map((r) => (
              <RunCard key={r.id} run={r} nodes={nodes} onCard={onCard} onKeep={() => onKeepRun(r.id)} onUndo={() => onUndoRun(r.id)} onReview={onReviewRun ? () => onReviewRun(r.id) : undefined} busy={busy} />
            ))}
          </div>
        </Section>
      )}

      {hot.length > 0 && (
        <Section title="Keeps changing">
          <ul className="space-y-1">
            {hot.map(([id, n]) => {
              const label = nodes.find((x) => x.id === id)?.label ?? id;
              return (
                <li key={id} className="flex items-center gap-2 rounded-tile px-2.5 py-1.5 text-sm hover:bg-muted">
                  <button type="button" onClick={() => onCard([id])} className="min-w-0 flex-1 truncate text-left text-foreground outline-none focus-visible:underline">
                    “{unquote(label)}” changed {n} times today
                  </button>
                  <button
                    type="button"
                    onClick={() => onAsk([id], `"${label}" has changed ${n} times today. Look at what each change did, say what's unsettled about it, and propose one version to keep, in one plain paragraph.`, "Why does this keep changing?")}
                    className="shrink-0 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:underline"
                  >
                    Ask why
                  </button>
                </li>
              );
            })}
          </ul>
        </Section>
      )}

      {asks.length > 0 && (
        <Section title={`Asks in flight · ${asks.length}`}>
          <ul className="space-y-1">
            {asks.map((r: AgentRequest) => (
              <li key={r.id} className="flex items-center gap-2 px-2.5 py-1 text-sm">
                <span className={cn("size-1.5 shrink-0 rounded-full", r.status === "running" ? "animate-pulse bg-selection" : "bg-muted-foreground/40")} aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate text-foreground">{r.asked || r.instruction}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{r.status === "running" ? "working" : "queued"}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <section aria-label="Every write">
        {ws.activity.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing yet. Edits from here, from any agent on tract mcp, and to the file by hand show up as they land.</p>
        ) : (
          <div className="space-y-3">
            {byDay(ws.activity.slice(0, 40)).map(([day, rows]) => (
              <div key={day} className="space-y-1">
                <p className="flex items-center gap-2 text-[11px] text-muted-foreground">
                  {day}
                  <span className="h-px flex-1 bg-border" aria-hidden="true" />
                </p>
                <ol className="relative">
                  {/* The rail that ties one day's writes together. */}
                  <span className="absolute top-3 bottom-3 left-[18px] w-px bg-border" aria-hidden="true" />
                  {rows.map((a) => {
                    const live = a.cards.filter((id) => nodes.some((n) => n.id === id));
                    return (
                      <li key={a.id} className="relative">
                        <button type="button" disabled={!live.length} onClick={() => onCard(live)} className="flex w-full items-start gap-2.5 rounded-item px-2 py-1.5 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection disabled:hover:bg-transparent">
                          <span className="grid size-5 shrink-0 place-items-center rounded-full bg-background ring-1 ring-border">
                            <WhoIcon who={a.who} />
                          </span>
                          <span className="min-w-0 flex-1 text-[13px] leading-snug text-muted-foreground">
                            <span className="font-medium text-foreground">{whoWords(a.who)}</span> <Said text={a.said.charAt(0).toLowerCase() + a.said.slice(1)} />
                          </span>
                          <time className="shrink-0 pt-px text-[11px] text-muted-foreground tabular-nums" dateTime={a.at}>
                            {when(a.at)}
                          </time>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </div>
            ))}
          </div>
        )}
      </section>

      {done.length > 0 && (
        <Section title="Earlier runs">
          <ul className="space-y-1">
            {done.map((r) => (
              <li key={r.id} className="flex items-center gap-2 px-2 text-xs text-muted-foreground">
                <WhoIcon who={r.agent} />
                <span className="min-w-0 flex-1 truncate">
                  {r.agent}: {r.prompt ? `“${r.prompt}”` : `${r.lines.length} write${r.lines.length === 1 ? "" : "s"}`}
                </span>
                <span>{r.settled && r.changes.length ? "kept" : ""}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {checkpoints && (
        <Section
          title="Checkpoints"
          aside={
            naming === null && (
              <button type="button" onClick={() => setNaming("")} className="text-xs font-medium text-foreground outline-none hover:underline focus-visible:underline">
                Save one
              </button>
            )
          }
        >
          {ws.checkpoints.length === 0 && naming === null && <p className="text-sm text-muted-foreground">None yet. A checkpoint is the board as it is, to come back to in one click.</p>}
          {naming !== null && (
            <form
              className="flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                onSaveCheckpoint(naming);
                setNaming(null);
              }}
            >
              <input autoFocus value={naming} onChange={(e) => setNaming(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setNaming(null)} placeholder="Before the pricing blitz" aria-label="Checkpoint name" className="h-8 min-w-0 flex-1 rounded-tile bg-background px-2.5 text-sm ring-1 ring-border outline-none focus:ring-selection" />
              <Button size="sm" type="submit">
                Save
              </Button>
            </form>
          )}
          <ul className="space-y-px">
            {ws.checkpoints.map((c) => (
              <li key={c.id} className="flex items-center gap-2 rounded-item px-2 py-1.5 text-sm hover:bg-muted">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-foreground">{c.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {c.by === "you" ? "" : `${c.by} · `}
                    {plural(c.cards, "card")} · {time(c.at)}
                  </span>
                </span>
                <button type="button" onClick={() => onRestoreCheckpoint(c.id, c.name)} className="shrink-0 text-xs font-medium text-foreground outline-none hover:underline focus-visible:underline">
                  Go back
                </button>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <label className="flex items-start gap-3 border-t border-border pt-4">
        <Switch checked={ws.trusted} onCheckedChange={(on) => onTrust(on)} aria-label="Keep agents' board changes as they land" className="mt-0.5" />
        <span className="min-w-0">
          <span className="block text-sm text-foreground">Keep agents' board changes as they land</span>
          <span className="block text-xs text-muted-foreground">Copy and sending still wait for you.</span>
        </span>
      </label>
    </div>
  );
}

// ---------------------------------------------------------------- replay

export function ReplayBar({ snaps, i, onIndex, onExit, onRestore }: { snaps: Snapshot[]; i: number; onIndex: (i: number) => void; onExit: () => void; onRestore: () => void }) {
  const s = snaps[i];
  const [playing, setPlaying] = useState(false);
  const at = useRef(i);
  useEffect(() => {
    at.current = i;
  }, [i]);
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => {
      if (at.current >= snaps.length - 1) setPlaying(false);
      else onIndex(at.current + 1);
    }, 700);
    return () => clearInterval(t);
  }, [playing, snaps.length, onIndex]);
  if (!s) return null;
  return (
    <div role="region" aria-label="Replay" className="pointer-events-auto flex w-[min(640px,calc(100%-2rem))] flex-col gap-2 rounded-[16px] bg-background p-3 shadow-float ring-1 ring-border">
      <div className="flex items-center gap-2">
        <Button size="icon" variant="ghost" className="size-7" aria-label={playing ? "Pause" : "Play"} onClick={() => setPlaying((p) => !p)}>
          {playing ? <Pause /> : <Play />}
        </Button>
        <input type="range" min={0} max={snaps.length - 1} value={i} onChange={(e) => onIndex(Number(e.target.value))} aria-label="When" className="h-1 min-w-0 flex-1 accent-(--selection)" />
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
          {i + 1} of {snaps.length}
        </span>
        <Button size="icon" variant="ghost" className="size-7" aria-label="Stop replaying" onClick={onExit}>
          <X />
        </Button>
      </div>
      <div className="flex items-center gap-2 text-[13px]">
        <WhoIcon who={s.who} />
        <span className="min-w-0 flex-1 truncate">
          <span className="font-medium">{whoWords(s.who)}</span> {s.said.charAt(0).toLowerCase() + s.said.slice(1)}
        </span>
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{time(s.at)}</span>
        {i < snaps.length - 1 && (
          <button type="button" onClick={onRestore} className="shrink-0 text-xs font-medium text-foreground outline-none hover:underline focus-visible:underline">
            Go back to this
          </button>
        )}
      </div>
      <p className="text-[11px] text-muted-foreground">← → step · glowing cards changed most today · Esc goes back to now</p>
    </div>
  );
}

// ---------------------------------------------------------------- notifications

// While the tab is in the background: tell the person when an ask finishes or something new waits.
export function useNotify(ws: Workspace): () => void {
  const seen = useRef<{ product: string; done: Set<number>; waiting: Set<string> } | null>(null);
  useEffect(() => {
    const done = new Set(ws.requests.filter((r) => r.status === "done" || r.status === "failed").map((r) => r.id));
    const waiting = new Set(ws.waiting.map((w) => w.id));
    const was = seen.current;
    seen.current = { product: ws.product, done, waiting };
    if (!was || was.product !== ws.product || !document.hidden || typeof Notification === "undefined" || Notification.permission !== "granted") return;
    for (const r of ws.requests) if (done.has(r.id) && !was.done.has(r.id)) new Notification(r.status === "failed" ? "An ask didn't finish" : "Claude finished", { body: r.asked || r.instruction.slice(0, 120), tag: `tract-ask-${r.id}` });
    const fresh = ws.waiting.filter((w) => !was.waiting.has(w.id));
    if (fresh[0]) new Notification(fresh.length === 1 ? "Waiting on you" : `${fresh.length} things wait on you`, { body: fresh[0].title, tag: `tract-wait-${ws.product}` });
  }, [ws]);
  // Asked once, from a click (browsers only allow it then).
  return () => {
    if (typeof Notification !== "undefined" && Notification.permission === "default") void Notification.requestPermission();
  };
}
