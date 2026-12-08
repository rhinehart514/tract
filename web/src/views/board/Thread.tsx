// The product's one thread with Claude, in time order like any agent chat: what you asked, Claude's
// steps and words as it writes them, its answer, and what each run did to the board, with Undo right
// there and each card's words before and after. Runs an agent started from a terminal (Claude Code,
// Codex over tract mcp) show up in it too, and so do the board commands the app did on its own
// ("flow", "tidy"). With nothing in it yet, it offers what to ask first for where this product is.
// `Turns` is the same conversation without the board's side, for a card's panel and a phone's sheet.
//
// The look is an agent log in a design tool: your words in a soft block, Claude's work as quiet lines
// on a thin rail, the board change as one row of card names. No boxes inside boxes.

import { Check, ChevronDown, ChevronRight, FileCode2, GitBranch, Globe, Hash, Inbox, LayoutGrid, Lightbulb, Loader2, Map as MapIcon, PenLine, Plug, Quote, ShieldCheck, Target, Undo2, type LucideIcon } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { AgentRequest, AgentRun, Architecture, BoardChange } from "@core/types.ts";
import { CopyLine } from "@/components/patterns/CopyLine";
import { Prose } from "@/components/patterns/Prose";
import { ago, api } from "@/lib/api";
import { cn } from "@/lib/utils";

// What to say to an agent that has the tract MCP, so it picks up what waits for one.
export const ANSWER_ASKS = "Answer my open Tract requests";

// Something worth asking right now, in a few words. Picking it sends it to Claude or does it in the app.
export interface Suggestion {
  id: string;
  label: string;
}

// What you just sent, shown the moment you press Enter, before the server has filed it.
export interface Sending {
  id: string;
  text: string;
  on: string[];
  // The newest request when it was sent: the one filed for it comes after.
  after: number;
}

// A line the app wrote itself: a board command it did ("Showing the board as a Flow").
export interface LocalLine {
  id: string;
  at: number;
  text: string;
}

const ICONS: Record<string, LucideIcon> = { draft: PenLine, bet: Target, next: ChevronRight, think: Lightbulb, "catch-up": Globe, tidy: LayoutGrid };
const iconOf = (id: string): LucideIcon => ICONS[id] ?? (id.startsWith("wait:") ? Inbox : ChevronRight);

const sqlMs = (s: string) => Date.parse(s.includes("T") ? s : `${s.replace(" ", "T")}Z`);
const DAY = 24 * 60 * 60 * 1000;
// The agent's answer, without the "Proposed on branch x:" prefix older answers carry.
const answerOf = (r: AgentRequest) => r.response.replace(/^Proposed on branch [a-z0-9-]+:\s*/, "");
const whoOf = (agent: string) => (!agent || agent === "agent" || agent === "claude" ? "Claude" : agent);
// What a run Tract started cost and took, in a few words: "$0.04 · 38s". Nothing for an MCP agent's answer.
const secs = (ms: number) => (ms < 60_000 ? `${Math.max(1, Math.round(ms / 1000))}s` : `${Math.round(ms / 60_000)}m`);
export const costOf = (r: AgentRequest): string | null => (r.costUsd === null ? null : `${r.costUsd < 0.01 ? "under $0.01" : `$${r.costUsd.toFixed(2)}`}${r.durationMs ? ` · ${secs(r.durationMs)}` : ""}`);

// What a run (or one change with no run) did to the board.
interface Did {
  added: string[];
  changed: string[];
  removed: string[];
  moved: string[];
  // Each changed card's words before the change.
  was: NonNullable<BoardChange["was"]>;
  settled: boolean;
  // Said when it changed nothing a card shows (lines, frames).
  fallback: string;
}
const didOf = (changes: BoardChange[], o: Pick<Did, "added" | "changed" | "removed" | "settled" | "fallback">): Did => ({
  ...o,
  moved: [...new Set(changes.flatMap((h) => h.moved ?? []))],
  // The oldest words win: a card changed twice in a run shows where it started.
  was: Object.assign({}, ...[...changes].reverse().map((h) => h.was ?? {})) as Did["was"],
});

// Runs an agent began with the same words, one after another, read as one.
const mergeRuns = (runs: AgentRun[]): AgentRun[] => {
  const out = new Map<string, AgentRun>();
  const u = (a: string[], b: string[]) => [...new Set([...a, ...b])];
  for (const r of [...runs].sort((a, b) => sqlMs(a.startedAt) - sqlMs(b.startedAt))) {
    const k = `${r.agent}|${r.prompt.trim()}`;
    const was = out.get(k);
    if (!was || !r.prompt.trim()) out.set(was ? `${k}|${r.id}` : k, r);
    else out.set(k, { ...was, lastAt: r.lastAt, added: u(was.added, r.added), changed: u(was.changed, r.changed), removed: u(was.removed, r.removed), changes: [...was.changes, ...r.changes], settled: was.settled && r.settled, lines: [...r.lines, ...was.lines] });
  }
  return [...out.values()];
};

// Which run answered which ask: a run started for an ask is named after what was asked.
const pairRuns = (requests: AgentRequest[], runs: AgentRun[]) => {
  const used = new Set<string>();
  const byAsk = new Map<number, AgentRun>();
  for (const r of [...requests].sort((a, b) => sqlMs(a.createdAt) - sqlMs(b.createdAt))) {
    const asked = (r.asked || r.instruction).slice(0, 140).trim();
    const t = sqlMs(r.createdAt);
    const run = runs.filter((x) => !used.has(x.id) && x.prompt.trim() === asked && sqlMs(x.lastAt) >= t - 5_000).sort((a, b) => Math.abs(sqlMs(a.startedAt) - t) - Math.abs(sqlMs(b.startedAt) - t))[0];
    if (run) {
      used.add(run.id);
      byAsk.set(r.id, run);
    }
  }
  return { byAsk, used };
};

// A quiet text button, the thread's only kind.
function Act({ onClick, disabled, strong, children }: { onClick: () => void; disabled?: boolean; strong?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className={cn("-mx-1 flex items-center gap-1 rounded-[6px] px-1 text-xs outline-none focus-visible:ring-2 focus-visible:ring-selection disabled:opacity-50", strong ? "font-medium text-foreground hover:bg-muted" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>
      {children}
    </button>
  );
}

// What you said: a soft block on the right, with what it was about.
function You({ text, on }: { text: string; on: string[] }) {
  return (
    <div className="ml-auto max-w-[88%] rounded-[14px] rounded-br-[5px] bg-muted px-3 py-2 text-[13px] leading-snug text-foreground">
      {on.length > 0 && <p className="mb-0.5 truncate text-[11px] text-muted-foreground">On {on.join(", ")}</p>}
      <p className="whitespace-pre-wrap">{text}</p>
    </div>
  );
}

// Claude's side of a turn: a dot on a thin rail, who and when, then its work.
function Agent({ who, at, live, meta, children }: { who: string; at: string; live?: boolean; meta?: string | null; children: React.ReactNode }) {
  const when = at ? ago(at) : "";
  return (
    <div className="relative pl-4">
      <span className="absolute top-[17px] bottom-0 left-[3px] w-px bg-border" aria-hidden="true" />
      <span className={cn("absolute top-[5px] left-0 size-[7px] rounded-full bg-claude", live && "animate-pulse")} aria-hidden="true" />
      <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <span className="font-medium text-foreground">{who}</span>
        {when && <span className="tabular-nums">{when === "now" ? "just now" : when}</span>}
        {meta && <span className="tabular-nums">· {meta}</span>}
      </p>
      <div className="mt-1 space-y-1.5 text-[13px] leading-snug text-foreground">{children}</div>
    </div>
  );
}

// What a step was, as an icon: the board, the code, finds, a connected tool, a number, or writing.
const stepIcon = (step: string): LucideIcon => {
  if (/code|repo/i.test(step)) return FileCode2;
  if (/find|proof|quote/i.test(step)) return Quote;
  if (/number|count/i.test(step)) return Hash;
  if (/^Opening|^Reading (?!the )/.test(step)) return Plug;
  if (/branch|writing|draft/i.test(step)) return GitBranch;
  if (/offer|claims|fact/i.test(step)) return ShieldCheck;
  if (/arrang|layout|moving/i.test(step)) return LayoutGrid;
  return MapIcon;
};

// A small round mark on the rail, the shape every row in the timeline shares.
function Mark({ icon: Icon, live }: { icon: LucideIcon; live?: boolean }) {
  return (
    <span className={cn("relative z-raised grid size-5 shrink-0 place-items-center rounded-full bg-background ring-1", live ? "ring-claude/50" : "ring-border")}>
      <Icon className={cn("size-3", live ? "text-claude" : "text-muted-foreground")} aria-hidden="true" />
    </span>
  );
}

// Its steps as a timeline: open while it works (the newest spinning), then folded into one line,
// "6 steps · 38s", that opens again.
function Steps({ steps, live, ms }: { steps: string[]; live: boolean; ms: number | null }) {
  const [open, setOpen] = useState(false);
  if (!steps.length) return null;
  const rows = live ? steps.slice(-5) : steps;
  return (
    <div>
      {!live && (
        <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="-mx-1 flex items-center gap-1.5 rounded-[8px] px-1 py-0.5 text-xs text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection">
          <Check className="size-3" aria-hidden="true" />
          {steps.length} step{steps.length === 1 ? "" : "s"}
          {ms ? ` · ${secs(ms)}` : ""}
          <ChevronDown className={cn("size-3 transition-transform duration-150", open && "rotate-180")} aria-hidden="true" />
        </button>
      )}
      {(live || open) && (
        <ol className={cn("relative space-y-1.5", !live && "mt-1.5")}>
          <span className="absolute top-2.5 bottom-2.5 left-[9.5px] w-px bg-border" aria-hidden="true" />
          {rows.map((s, i) => {
            const now = live && i === rows.length - 1;
            return (
              <li key={`${i}-${s}`} className="flex items-center gap-2 text-xs">
                <Mark icon={stepIcon(s)} live={now} />
                <span className={cn("min-w-0 flex-1 truncate", now ? "text-foreground" : "text-muted-foreground")}>{s}</span>
                {now ? <Loader2 className="size-3 shrink-0 animate-spin text-muted-foreground" aria-hidden="true" /> : <Check className="size-3 shrink-0 text-muted-foreground/70" aria-hidden="true" />}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

// Three soft dots while Claude hasn't said anything yet.
function Thinking({ label }: { label: string }) {
  return (
    <p className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
      <span className="flex gap-0.5" aria-hidden="true">
        {[0, 150, 300].map((d) => (
          <span key={d} className="size-1 animate-pulse rounded-full bg-muted-foreground/60" style={{ animationDelay: `${d}ms` }} />
        ))}
      </span>
      {label}
    </p>
  );
}

// What it did to the board: one row with Undo (and Keep while it waits for you), the cards it touched,
// and, opened, each changed card's words before and after.
function Receipt({ did, arch, busy, onCard, onKeep, onUndo }: { did: Did; arch: Architecture; busy: boolean; onCard: (ids: string[]) => void; onKeep: () => void; onUndo: () => void }) {
  const [diff, setDiff] = useState(false);
  const node = (id: string) => arch.nodes.find((n) => n.id === id);
  const n = did.added.length + did.changed.length + did.removed.length + did.moved.length;
  const parts = [did.added.length && `added ${did.added.length}`, did.changed.length && `changed ${did.changed.length}`, did.removed.length && `removed ${did.removed.length}`, did.moved.length && `moved ${did.moved.length}`].filter(Boolean) as string[];
  const said = parts.length ? `${parts.join(", ")} card${n === 1 ? "" : "s"}`.replace(/^./, (c) => c.toUpperCase()) : did.fallback;
  const shown = [...did.added, ...did.changed, ...did.moved].filter((id, i, all) => all.indexOf(id) === i && node(id));
  const diffs = did.changed.flatMap((id) => {
    const was = did.was[id];
    const now = node(id);
    return was && now && (was.label !== now.label || (was.notes ?? "") !== (now.notes ?? "")) ? [{ id, was, now }] : [];
  });
  return (
    <div aria-label="What it changed" className="space-y-1.5">
      <div className="flex items-center gap-2 text-xs">
        <Mark icon={LayoutGrid} live={!did.settled} />
        <span className={cn("min-w-0 truncate", did.settled ? "text-muted-foreground" : "font-medium text-foreground")}>{said}</span>
        <span className="ml-auto flex shrink-0 items-center gap-2.5">
          {diffs.length > 0 && (
            <Act onClick={() => setDiff((d) => !d)}>
              {diff ? "Hide" : "Before and after"}
            </Act>
          )}
          <Act onClick={onUndo} disabled={busy}>
            <Undo2 className="size-3" aria-hidden="true" /> Undo
          </Act>
          {!did.settled && (
            <Act onClick={onKeep} disabled={busy} strong>
              Keep
            </Act>
          )}
        </span>
      </div>
      {shown.length > 0 && !diff && (
        <div className="flex flex-wrap gap-1 pl-7">
          {shown.slice(0, 6).map((id) => (
            <button key={id} type="button" onClick={() => onCard([id])} className={cn("max-w-[22ch] truncate rounded-[6px] px-1.5 py-0.5 text-[11px] ring-1 outline-none focus-visible:ring-2 focus-visible:ring-selection", did.settled ? "text-muted-foreground ring-border hover:text-foreground" : "text-foreground ring-claude/30 hover:bg-muted")}>
              {node(id)?.label}
            </button>
          ))}
          {shown.length > 6 && <span className="px-1 text-[11px] text-muted-foreground">+{shown.length - 6}</span>}
        </div>
      )}
      {diff && (
        <ul aria-label="Before and after" className="space-y-2 pl-7">
          {diffs.map(({ id, was, now }) => (
            <li key={id} className="space-y-0.5 text-xs">
              <button type="button" onClick={() => onCard([id])} className="text-left text-muted-foreground line-through decoration-muted-foreground/50 outline-none focus-visible:underline">
                {was.label}
                {was.notes && was.notes !== now.notes ? ` · ${was.notes}` : ""}
              </button>
              <p className="text-foreground">
                {now.label}
                {now.notes && was.notes !== now.notes ? <span className="text-muted-foreground"> · {now.notes}</span> : null}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// One ask and Claude's side of it. `newest`: the newest ask still waiting, which says how to connect
// an agent; `queued`: another ask is running, so this one starts after it.
function Turn({ r, labels, runner, newest, queued, after, onChanged, onError }: { r: AgentRequest; labels: (ids: string[]) => string[]; runner: string | null; newest: boolean; queued: boolean; after?: React.ReactNode; onChanged: () => void; onError: (m: string) => void }) {
  const live = r.status === "running";
  const fail = (x: Error) => onError(x.message);
  const cancel = <Act onClick={() => void api.cancelRequest(r.id).then(onChanged)}>{live ? "Stop" : "Cancel"}</Act>;
  // What it's writing right now: its progress line, when that isn't just the step it's on.
  const words = live && r.progress && r.progress !== r.steps.at(-1) ? r.progress : "";
  return (
    <>
      <You text={r.asked || r.instruction} on={labels(r.selection)} />
      <Agent who={whoOf(r.agent || (runner ?? ""))} at={r.createdAt} live={live || r.status === "open"} meta={r.status === "done" || r.status === "failed" ? costOf(r) : null}>
        {r.status === "open" &&
          (queued || !newest ? (
            <p className="flex items-center gap-2.5 text-xs text-muted-foreground">
              {queued ? "Queued, next after the one running" : "Waiting for an agent"}
              {cancel}
            </p>
          ) : runner ? (
            <p className="flex items-center gap-2.5 text-xs text-muted-foreground">
              Ready to start
              <Act strong onClick={() => void api.runRequest(r.id).then(onChanged, fail)}>
                Run with {runner}
              </Act>
              {cancel}
            </p>
          ) : (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">No agent is connected yet. In Claude Code, inside this repo, say:</p>
              <CopyLine text={ANSWER_ASKS} label="What to say to your agent" />
              <p className="flex items-center gap-2.5 text-[11px] text-muted-foreground">
                <span>
                  Not set up? <code className="font-mono">tract connect</code>
                </span>
                <span className="ml-auto">{cancel}</span>
              </p>
            </div>
          ))}
        {live && (
          <>
            {r.steps.length ? <Steps steps={r.steps} live ms={null} /> : !words && <Thinking label="Thinking" />}
            {words && (
              <p className="text-muted-foreground">
                {words}
                <span className="ml-0.5 inline-block h-3 w-px translate-y-0.5 animate-pulse bg-foreground" aria-hidden="true" />
              </p>
            )}
            {cancel}
          </>
        )}
        {r.status === "done" && (
          <>
            <Steps steps={r.steps} live={false} ms={r.durationMs} />
            {answerOf(r) && <Prose text={answerOf(r)} />}
          </>
        )}
        {r.status === "failed" && (
          <>
            <p className="text-destructive">{r.response}</p>
            <Act onClick={() => void api.request(r.product, r.selection, r.instruction, r.asked).then(onChanged, fail)}>Try again</Act>
          </>
        )}
        {after}
      </Agent>
    </>
  );
}

const enter = { initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.18, ease: [0.2, 0, 0, 1] as const } };

// The asks alone, oldest first, for a card's panel or a phone's sheet.
export function Turns({ requests, arch, runner, onChanged, onError }: { requests: AgentRequest[]; arch: Architecture; runner: string | null; onChanged: () => void; onError: (m: string) => void }) {
  const labels = (ids: string[]) => ids.flatMap((id) => arch.nodes.find((n) => n.id === id)?.label ?? []);
  const sorted = [...requests].sort((a, b) => sqlMs(a.createdAt) - sqlMs(b.createdAt));
  const newest = sorted.filter((r) => r.status === "open").at(-1)?.id;
  const running = sorted.some((r) => r.status === "running");
  if (!sorted.length) return null;
  return (
    <ol aria-label="Conversation" className="space-y-6">
      {sorted.map((r) => (
        <li key={r.id} className="space-y-2.5">
          <Turn r={r} labels={labels} runner={runner} newest={r.id === newest} queued={running && r.status === "open" && Boolean(runner)} onChanged={onChanged} onError={onError} />
        </li>
      ))}
    </ol>
  );
}

export function Thread({
  requests,
  runs: allRuns,
  history,
  arch,
  runner,
  trusted,
  local,
  sending = [],
  suggestions,
  onSuggest,
  now,
  pinned,
  busy,
  onCard,
  onKeepRun,
  onUndoRun,
  onKeepChange,
  onUndoChange,
  onTrust,
  onChanged,
  onError,
}: {
  requests: AgentRequest[];
  runs: AgentRun[];
  history: BoardChange[];
  arch: Architecture;
  runner: string | null;
  trusted: boolean;
  local: LocalLine[];
  sending?: Sending[];
  suggestions: Suggestion[];
  onSuggest: (s: Suggestion) => void;
  now: number;
  // Something you opened on purpose that sits above the thread (the bet while you write it).
  pinned?: React.ReactNode;
  busy: boolean;
  onCard: (ids: string[]) => void;
  onKeepRun: (run: string) => void;
  onUndoRun: (run: string) => void;
  onKeepChange: (at: string) => void;
  onUndoChange: (at: string) => void;
  onTrust: () => void;
  onChanged: () => void;
  onError: (m: string) => void;
}) {
  const calm = useReducedMotion();
  const { byAsk, used } = pairRuns(requests, allRuns);
  const runs = mergeRuns(allRuns.filter((x) => !used.has(x.id) && (x.changes.length || x.lines.length)));
  const changesOf = (run: AgentRun) => history.filter((h) => run.changes.includes(h.at));
  const receipt = (did: Did, keep: () => void, undo: () => void) => <Receipt did={did} arch={arch} busy={busy} onCard={onCard} onKeep={keep} onUndo={undo} />;
  const ofRun = (run: AgentRun) => (run.changes.length ? receipt(didOf(changesOf(run), { ...run, fallback: run.lines[0]?.said ?? "Changed the board" }), () => onKeepRun(run.id), () => onUndoRun(run.id)) : null);
  // A change in no run we know (an older agent, a draft): still undoable. Waiting on you, or from today.
  const loose = history.filter((h) => !allRuns.some((x) => x.changes.includes(h.at)) && (!h.settled || now - Date.parse(h.at) < DAY));
  const labels = (ids: string[]) => ids.flatMap((id) => arch.nodes.find((n) => n.id === id)?.label ?? []);
  const newest = [...requests].filter((r) => r.status === "open").sort((a, b) => sqlMs(b.createdAt) - sqlMs(a.createdAt))[0]?.id;
  const running = requests.some((r) => r.status === "running");

  const entries: { at: number; key: string; body: React.ReactNode; pending?: boolean; tail?: string }[] = [
    ...requests.map((r) => {
      const run = byAsk.get(r.id) ?? null;
      return {
        at: sqlMs(r.createdAt),
        key: `ask-${r.id}`,
        pending: Boolean(run && !run.settled && run.changes.length),
        tail: `${r.status}-${r.steps.length}-${r.progress.length}-${run?.changes.length ?? 0}`,
        body: <Turn r={r} labels={labels} runner={runner} newest={r.id === newest} queued={running && r.status === "open" && Boolean(runner)} after={run && ofRun(run)} onChanged={onChanged} onError={onError} />,
      };
    }),
    // Runs nobody asked for here: an agent working from a terminal.
    ...runs.map((run) => ({
      at: sqlMs(run.startedAt),
      key: `run-${run.id}`,
      pending: !run.settled && run.changes.length > 0,
      body: (
        <Agent who={whoOf(run.agent)} at={run.lastAt}>
          <p>{run.prompt || (run.lines.at(-1)?.said ?? "Worked on the board")}</p>
          {ofRun(run)}
        </Agent>
      ),
    })),
    ...loose.map((h) => ({
      at: Date.parse(h.at),
      key: `change-${h.at}`,
      pending: !h.settled,
      body: (
        <Agent who={whoOf(h.by)} at={h.at}>
          {h.why && <p>{h.why}</p>}
          {receipt(didOf([h], { added: h.added, changed: h.changed, removed: h.removed, settled: h.settled === true, fallback: h.why || "Changed the board" }), () => onKeepChange(h.at), () => onUndoChange(h.at))}
        </Agent>
      ),
    })),
    ...local.map((line) => ({
      at: line.at,
      key: `local-${line.id}`,
      body: (
        <p className="flex items-center gap-2 pl-4 text-[11px] text-muted-foreground">
          <LayoutGrid className="size-3" aria-hidden="true" />
          {line.text}
        </p>
      ),
    })),
  ].sort((a, b) => a.at - b.at);
  const pending = entries.some((e) => e.pending);

  // A thread reads from the bottom: open there, and follow what's new while you're near it.
  const box = useRef<HTMLDivElement>(null);
  const near = useRef(true);
  const last = entries.at(-1);
  const tail = `${entries.length}-${last?.tail ?? last?.key}-${sending.length}`;
  useLayoutEffect(() => {
    const el = box.current;
    if (el && near.current) el.scrollTop = el.scrollHeight;
  }, [tail]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const on = () => (near.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80);
    el.addEventListener("scroll", on, { passive: true });
    return () => el.removeEventListener("scroll", on);
  }, []);
  const motionOf = calm ? { initial: false as const } : enter;

  return (
    <div ref={box} className="min-h-0 flex-1 overflow-y-auto">
      <div className="flex min-h-full flex-col justify-end gap-6 px-4 pt-4 pb-3">
        {pinned}
        {entries.length + sending.length > 0 && (
          <ol aria-label="Thread" className="space-y-6">
            {entries.map((e) => (
              <motion.li key={e.key} {...motionOf} className="space-y-2.5">
                {e.body}
              </motion.li>
            ))}
            {sending.map((x) => (
              <motion.li key={`sending-${x.id}`} {...motionOf} className="space-y-2.5">
                <You text={x.text} on={labels(x.on)} />
                <Agent who="Claude" at="" live>
                  <Thinking label="Sending to Claude" />
                </Agent>
              </motion.li>
            ))}
          </ol>
        )}
        {pending && !trusted && (
          <button type="button" onClick={onTrust} className="self-start pl-4 text-[11px] text-muted-foreground outline-none hover:text-foreground focus-visible:underline">
            Keep agents' board changes as they land from now on
          </button>
        )}
        {entries.length + sending.length === 0 && !pinned && (
          <div className="space-y-1 px-1 pb-1">
            <p className="text-[15px] font-medium tracking-[-0.01em] text-foreground">What should Claude do?</p>
            <p className="text-xs text-muted-foreground">It works on the board while you watch. Only what leaves the machine waits for your yes. Type @ to name a card.</p>
          </div>
        )}
        {suggestions.length > 0 &&
          sending.length === 0 &&
          (entries.length === 0 ? (
            <ul aria-label="Suggestions" className="-mx-1 space-y-0.5">
              {suggestions.slice(0, 4).map((s) => {
                const Icon = iconOf(s.id);
                return (
                  <li key={s.id}>
                    <button type="button" onClick={() => onSuggest(s)} className="flex w-full items-center gap-2.5 rounded-item px-2 py-2 text-left text-[13px] text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection">
                      <span className="grid size-6 shrink-0 place-items-center rounded-[7px] bg-background ring-1 ring-border">
                        <Icon className="size-3.5 text-muted-foreground" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1 truncate">{s.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div aria-label="Suggestions" role="group" className="flex flex-wrap gap-1.5 pt-1">
              {suggestions.slice(0, 3).map((s) => {
                const Icon = iconOf(s.id);
                return (
                  <button key={s.id} type="button" onClick={() => onSuggest(s)} className="flex h-7 max-w-[24ch] shrink-0 items-center gap-1.5 rounded-full bg-background px-2.5 text-xs text-foreground ring-1 ring-border outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection">
                    <Icon className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span className="truncate">{s.label}</span>
                  </button>
                );
              })}
            </div>
          ))}
      </div>
    </div>
  );
}
