// The product's one thread with Claude, in time order like any agent chat: what you asked, the steps
// Claude took and its answer, and what each run did to the board, with Undo right there. Runs an agent
// started from a terminal (Claude Code, Codex over tract mcp) show up in it too, and so do the board
// commands the app did on its own ("flow", "tidy"). With nothing in it yet, it offers what to ask
// first for where this product is.
//
// The look is an agent log in a design tool: your words in a soft block, Claude's work as quiet lines
// on a thin rail, and the board change as one line of card names. No boxes inside boxes.

import { Check, ChevronDown, ChevronRight, FileCode2, GitBranch, Globe, Hash, Inbox, LayoutGrid, Lightbulb, Loader2, Map as MapIcon, PenLine, Plug, Quote, ShieldCheck, Target, Undo2, type LucideIcon } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { AgentRequest, AgentRun, Architecture, BoardChange } from "@core/types.ts";
import { ConnectAgent } from "@/components/patterns/ConnectAgent";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { ago, api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { costOf } from "../AgentThread";
import { DRAFT_BOARD } from "../story/plain";
import { AREA_BG } from "../story/StoryCard";
import { areaOf } from "@core/shapes.ts";

// Something worth asking right now, in a few words. Picking it sends it to Claude or does it in the app.
export interface Suggestion {
  id: string;
  label: string;
  // The one thing Tract already knows comes next: shown as a step to take, not a question to ask.
  next?: boolean;
}

// An answer's first sentence leads, bold: what it did. The rest is how, shown under it on the newest
// answer and folded behind More on the ones before, so the thread reads as what happened.
function AnswerText({ text, folded }: { text: string; folded: boolean }) {
  const [open, setOpen] = useState(false);
  const m = /^([\s\S]*?[.!?])(\s+[\s\S]+)$/.exec(text.trim());
  const lead = m?.[1] ?? text.trim();
  const rest = m?.[2]?.trim() ?? "";
  return (
    <div className="max-w-[65ch] space-y-1.5">
      <p className="font-medium text-pretty whitespace-pre-wrap">{lead}</p>
      {rest && (!folded || open) && <p className="whitespace-pre-wrap">{rest}</p>}
      {rest && folded && (
        <button type="button" aria-expanded={open} aria-label={open ? "Less of this answer" : "More of this answer"} onClick={() => setOpen(!open)} className="rounded-item text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection">
          {open ? "Less" : "More"}
        </button>
      )}
    </div>
  );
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
// The agent's answer, without the "Proposed on branch x:" prefix older answers carry. Answers from
// before Claude was told never to show ids still say "signals 34, 37 and 43" and name setup
// variables: those read as people and as the docs, the way new answers say them.
const idList = /\bsignals? (\d+(?:,\s*\d+)*(?:,?\s+and\s+\d+)?)/g;
const setupVars = /(?:(?!\.\s)[^\n])*?\bTRACT_[A-Z_]+(?:(?:,\s*|\s+and\s+)TRACT_[A-Z_]+)*\.?/;
const answerOf = (r: AgentRequest) =>
  r.response
    .replace(/^Proposed on branch [a-z0-9-]+:\s*/, "")
    .replace(idList, (_m, ids: string) => {
      const n = ids.split(/,\s*|\s+and\s+/).filter(Boolean).length;
      return n === 1 ? "one person" : `${n} people`;
    })
    .replace(setupVars, (m) => `${/^\s*/.exec(m)?.[0] ?? ""}${/reddit/i.test(m) ? "The Reddit setup steps in Tract's docs make it live." : "Tract's docs say how to set it up."}`)
    .replace(/\bdraft (\d+(?:,\s*\d+)+,?\s+and\s+\d+)\b/g, (_m, ids: string) => `draft for ${ids.split(/,\s*|\s+and\s+/).length} people`);
const whoOf = (agent: string) => (!agent || agent === "agent" || agent === "claude" ? "Claude" : agent);

// What a run (or one change with no run) did to the board.
interface Did {
  added: string[];
  changed: string[];
  removed: string[];
  moved: string[];
  settled: boolean;
  // Said when it changed nothing a card shows (lines, frames).
  fallback: string;
}
const didOfRun = (run: AgentRun, history: BoardChange[]): Did => ({
  added: run.added,
  changed: run.changed,
  removed: run.removed,
  moved: [...new Set(history.filter((h) => run.changes.includes(h.at)).flatMap((h) => h.moved ?? []))],
  settled: run.settled,
  fallback: run.lines[0]?.said ?? "Changed the board",
});
const didOfChange = (h: BoardChange): Did => ({ added: h.added, changed: h.changed, removed: h.removed, moved: h.moved ?? [], settled: h.settled === true, fallback: h.why || "Changed the board" });

// Runs an agent began with the same words, one after another, read as one. `ids` keeps every run
// in it, oldest first, so Keep and Undo settle all of them, not only the first.
type ThreadRun = AgentRun & { ids: string[] };
const mergeRuns = (runs: AgentRun[]): ThreadRun[] => {
  const out = new Map<string, ThreadRun>();
  for (const r of [...runs].sort((a, b) => sqlMs(a.startedAt) - sqlMs(b.startedAt))) {
    const k = `${r.agent}|${r.prompt.trim()}`;
    const was = out.get(k);
    if (!was || !r.prompt.trim()) {
      out.set(was ? `${k}|${r.id}` : k, { ...r, ids: [r.id] });
      continue;
    }
    const u = (a: string[], b: string[]) => [...new Set([...a, ...b])];
    out.set(k, { ...was, lastAt: r.lastAt, added: u(was.added, r.added), changed: u(was.changed, r.changed), removed: u(was.removed, r.removed), changes: [...was.changes, ...r.changes], settled: was.settled && r.settled, lines: [...r.lines, ...was.lines], ids: [...was.ids, r.id] });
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
    const run = runs
      .filter((x) => !used.has(x.id) && x.prompt.trim() === asked && sqlMs(x.lastAt) >= t - 5_000)
      .sort((a, b) => Math.abs(sqlMs(a.startedAt) - t) - Math.abs(sqlMs(b.startedAt) - t))[0];
    if (run) {
      used.add(run.id);
      byAsk.set(r.id, run);
    }
  }
  return { byAsk, used };
};

type Entry = { at: number; key: string } & ({ kind: "ask"; r: AgentRequest; run: AgentRun | null } | { kind: "run"; run: AgentRun } | { kind: "change"; h: BoardChange } | { kind: "local"; line: LocalLine });

// A quiet text button, the thread's only kind.
function Act({ onClick, disabled, strong, children }: { onClick: () => void; disabled?: boolean; strong?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className={cn("-mx-1 flex items-center gap-1 rounded-item px-1 text-xs outline-none focus-visible:ring-2 focus-visible:ring-selection disabled:opacity-50", strong ? "font-medium text-foreground hover:bg-muted" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>
      {children}
    </button>
  );
}

// What you said: a soft block on the right, with what it was about.
function You({ text, on }: { text: string; on: string[] }) {
  return (
    <div className="ml-auto max-w-[88%] rounded-tile rounded-br-[5px] bg-muted px-3 py-2 text-sm leading-snug text-foreground">
      {on.length > 0 && (
        <Tooltip label={`On ${on.join(", ")}`}>
          <p tabIndex={0} className="mb-0.5 line-clamp-2 rounded-item text-xs text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-selection">
            On {on.join(", ")}
          </p>
        </Tooltip>
      )}
      <p className="whitespace-pre-wrap">{text}</p>
    </div>
  );
}

// Claude's side of a turn: a dot on a thin rail, who and when, then its work.
// `tract`: Tract itself speaking (an ask nothing has picked up yet), not an agent: a quiet dot, never live.
function Agent({ who, at, live, meta, tract, children }: { who: string; at: string; live?: boolean; meta?: string | null; tract?: boolean; children: React.ReactNode }) {
  const when = at ? ago(at) : "";
  return (
    <div className="relative pl-4">
      <span className="absolute top-[17px] bottom-0 left-[3px] w-px bg-border" aria-hidden="true" />
      <span className={cn("absolute top-[5px] left-0 size-[7px] rounded-full", tract ? "bg-muted-foreground/50" : /claude/i.test(who) ? "bg-claude" : "bg-foreground/60", live && !tract && "animate-pulse")} aria-hidden="true" />
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">{who}</span>
        {live && !tract && <span className="sr-only">is working now</span>}
        {when && <span className="tabular-nums">{when === "now" ? "just now" : when}</span>}
        {meta && <span className="tabular-nums">· {meta}</span>}
      </p>
      <div className="mt-1 space-y-1.5 text-sm leading-snug text-pretty text-foreground">{children}</div>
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
const secs = (ms: number) => (ms < 60_000 ? `${Math.max(1, Math.round(ms / 1000))}s` : `${Math.round(ms / 60_000)}m`);

// A small round mark on the rail, the shape every row in the timeline shares.
function Mark({ icon: Icon, live }: { icon: LucideIcon; live?: boolean }) {
  return (
    <span className={cn("relative z-raised grid size-5 shrink-0 place-items-center rounded-full bg-background ring-1", live ? "ring-claude/50" : "ring-border")}>
      <Icon className={cn("size-3", live ? "text-claude" : "text-muted-foreground")} aria-hidden="true" />
    </span>
  );
}

// Its steps as a timeline: open while it works (the newest spinning, with the time it has taken), then
// folded into one line, "6 steps · 38s", that opens again.
function Steps({ steps, live, ms }: { steps: string[]; live: boolean; ms: number | null }) {
  const [open, setOpen] = useState(false);
  if (!steps.length) return null;
  const shown = live || open;
  const rows = live ? steps.slice(-5) : steps;
  return (
    <div>
      {!live && (
        <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="-mx-1 flex items-center gap-2 rounded-item px-1 py-0.5 text-xs text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection">
          <Check className="size-3" aria-hidden="true" />
          <span>
            {steps.length} step{steps.length === 1 ? "" : "s"}
            {ms ? ` · ${secs(ms)}` : ""}
          </span>
          <ChevronDown className={cn("size-3 transition-transform duration-150", open && "rotate-180")} aria-hidden="true" />
        </button>
      )}
      {shown && (
        <ol className={cn("relative space-y-1.5", !live && "mt-1.5")}>
          <span className="absolute top-2.5 bottom-2.5 left-[9.5px] w-px bg-border" aria-hidden="true" />
          {rows.map((s, i) => {
            const now = live && i === rows.length - 1;
            return (
              <li key={`${i}-${s}`} className="flex items-center gap-2 text-xs">
                <Mark icon={stepIcon(s)} live={now} />
                <span className={cn("min-w-0 flex-1 truncate", now ? "text-foreground" : "text-muted-foreground")}>
                  {s}
                  {now && "…"}
                </span>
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

// What it did to the board: one line with Undo (and Keep while it waits for you), then the cards.
function Receipt({ did, arch, busy, onCard, onKeep, onUndo }: { did: Did; arch: Architecture; busy: boolean; onCard: (ids: string[]) => void; onKeep: () => void; onUndo: () => void }) {
  const label = (id: string) => arch.nodes.find((n) => n.id === id)?.label ?? null;
  const n = did.added.length + did.changed.length + did.removed.length + did.moved.length;
  const parts = [did.added.length && `added ${did.added.length}`, did.changed.length && `changed ${did.changed.length}`, did.removed.length && `removed ${did.removed.length}`, did.moved.length && `moved ${did.moved.length}`].filter(Boolean) as string[];
  // One kind of change: "Added 2 cards". Several: "3 cards: 2 added, 1 changed".
  const one = parts.length === 1 ? parts[0] : null;
  const said = !parts.length ? did.fallback : one ? `${one} card${n === 1 ? "" : "s"}`.replace(/^./, (c) => c.toUpperCase()) : `${n} cards: ${parts.map((p) => p.replace(/^(\w+) (\d+)$/, "$2 $1")).join(", ")}`;
  const shown = [...did.added, ...did.changed, ...did.moved].filter((id, i, all) => all.indexOf(id) === i && label(id));
  return (
    <div aria-label="What it changed" className="space-y-1.5">
      <div className="flex items-center gap-2 text-xs">
        <Mark icon={LayoutGrid} live={!did.settled} />
        <span className={cn("min-w-0 truncate", did.settled ? "text-muted-foreground" : "font-medium text-foreground")}>{said}</span>
        <span className="ml-auto flex shrink-0 items-center gap-2.5">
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
      {shown.length > 0 && (
        // Each card it touched is a row: what it is, what happened to it, and a click shows it on the board.
        <ul className="space-y-px pl-5">
          {shown.slice(0, 6).map((id) => {
            const node = arch.nodes.find((x) => x.id === id);
            const area = node ? areaOf(node) : null;
            const what = did.added.includes(id) ? "added" : did.changed.includes(id) ? "changed" : "moved";
            return (
              <li key={id}>
                <button type="button" onClick={() => onCard([id])} className="flex w-full items-center gap-2 rounded-item px-2 py-1 text-left outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-selection">
                  <span className={cn("size-1.5 shrink-0 rounded-full", area ? AREA_BG[area] : "bg-border")} aria-hidden="true" />
                  <span className={cn("min-w-0 flex-1 truncate text-xs", did.settled ? "text-muted-foreground" : "text-foreground")}>{label(id)}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{what}</span>
                </button>
              </li>
            );
          })}
          {shown.length > 6 && <li className="px-2 text-xs text-muted-foreground">and {shown.length - 6} more</li>}
        </ul>
      )}
    </div>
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
  waiting,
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
  // What waits on you: it leads the thread, right above the conversation, never across an empty gap.
  waiting?: React.ReactNode;
  busy: boolean;
  onCard: (ids: string[]) => void;
  // Every run a receipt stands for, oldest first.
  onKeepRun: (runs: string[]) => void;
  onUndoRun: (runs: string[]) => void;
  onKeepChange: (at: string) => void;
  onUndoChange: (at: string) => void;
  onTrust: () => void;
  onChanged: () => void;
  onError: (m: string) => void;
}) {
  const { byAsk, used } = pairRuns(requests, allRuns);
  const runs = mergeRuns(allRuns.filter((x) => !used.has(x.id) && (x.changes.length || x.lines.length)));
  const entries: Entry[] = [
    ...requests.map((r): Entry => ({ kind: "ask", r, run: byAsk.get(r.id) ?? null, at: sqlMs(r.createdAt), key: `ask-${r.id}` })),
    // Runs nobody asked for here: an agent working from a terminal.
    ...runs.map((run): Entry => ({ kind: "run", run, at: sqlMs(run.startedAt), key: `run-${run.id}` })),
    // A change in no run we know (an older agent, a draft): still undoable. Waiting on you, or from today.
    ...history
      .filter((h) => !allRuns.some((x) => x.changes.includes(h.at)) && (!h.settled || now - Date.parse(h.at) < DAY))
      .map((h): Entry => ({ kind: "change", h, at: Date.parse(h.at), key: `change-${h.at}` })),
    ...local.map((line): Entry => ({ kind: "local", line, at: line.at, key: `local-${line.id}` })),
  ].sort((a, b) => a.at - b.at);
  const labels = (ids: string[]) => ids.flatMap((id) => arch.nodes.find((n) => n.id === id)?.label ?? []);
  const calm = useReducedMotion();
  const newestDone = [...requests].filter((r) => r.status === "done").sort((a, b) => sqlMs(b.createdAt) - sqlMs(a.createdAt))[0]?.id;
  const newestOpen = [...requests].filter((r) => r.status === "open").sort((a, b) => sqlMs(b.createdAt) - sqlMs(a.createdAt))[0]?.id;
  const pending = entries.some((e) => (e.kind === "ask" && e.run && !e.run.settled && e.run.changes.length > 0) || (e.kind === "run" && !e.run.settled && e.run.changes.length > 0) || (e.kind === "change" && !e.h.settled));

  // Said to screen readers, once, when Claude starts on what you asked and when it finishes: the
  // thread itself changes silently. What was already there when the thread opened isn't re-read.
  const newest = [...requests].sort((a, b) => sqlMs(b.createdAt) - sqlMs(a.createdAt))[0];
  const newestState = newest ? `${newest.id}:${newest.status}` : "";
  const heard = useRef(newestState);
  const [said, setSaid] = useState("");
  useEffect(() => {
    if (!newest || heard.current === newestState) return;
    heard.current = newestState;
    const first = answerOf(newest).split("\n").find((l) => l.trim()) ?? "";
    setSaid(newest.status === "done" ? `Claude finished: ${first}` : newest.status === "failed" ? `Claude stopped: ${newest.response}` : newest.status === "running" ? "Claude is working on it." : "");
  }, [newest, newestState]);

  // A thread reads from the bottom: open there, and follow what's new while you're near it.
  const box = useRef<HTMLDivElement>(null);
  // The Next card repeats the top waiting item, so it shows only once that list has scrolled away.
  const inbox = useRef<HTMLDivElement>(null);
  const [inboxSeen, setInboxSeen] = useState(true);
  const hasInbox = Boolean(waiting);
  useEffect(() => {
    const el = inbox.current;
    if (!el || !box.current) return setInboxSeen(false);
    const io = new IntersectionObserver(([e]) => setInboxSeen(e?.isIntersecting ?? false), { root: box.current });
    io.observe(el);
    return () => io.disconnect();
  }, [hasInbox]);
  const shown = suggestions.filter((s) => !(s.next && inboxSeen));
  const near = useRef(true);
  const last = entries.at(-1);
  const tail = last?.kind === "ask" ? `${last.r.status}-${last.r.steps.length}-${last.run?.changes.length ?? 0}` : last?.key;
  useLayoutEffect(() => {
    const el = box.current;
    if (el && near.current) el.scrollTop = el.scrollHeight;
  }, [entries.length, tail, sending.length, inboxSeen]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const on = () => (near.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80);
    el.addEventListener("scroll", on, { passive: true });
    return () => el.removeEventListener("scroll", on);
  }, []);

  const receiptOfRun = (run: AgentRun) => (run.changes.length ? <Receipt did={didOfRun(run, history)} arch={arch} busy={busy} onCard={onCard} onKeep={() => onKeepRun("ids" in run ? (run as ThreadRun).ids : [run.id])} onUndo={() => onUndoRun("ids" in run ? (run as ThreadRun).ids : [run.id])} /> : null);
  const fail = (x: Error) => onError(x.message);
  const cancel = (r: AgentRequest) => <Act onClick={() => void api.cancelRequest(r.id).then(onChanged)}>Cancel</Act>;

  const ask = (r: AgentRequest, run: AgentRun | null) => {
    const live = r.status === "running";
    // Nothing has picked it up and nothing can: Tract says so, not Claude.
    const unheard = r.status === "open" && !runner && !r.agent;
    return (
      <>
        <You text={r.asked || r.instruction} on={labels(r.selection)} />
        <Agent who={unheard ? "Tract" : whoOf(r.agent || (runner ?? ""))} tract={unheard} at={r.createdAt} live={live || r.status === "open"} meta={r.status === "done" || r.status === "failed" ? costOf(r)?.replace(/^Cost /, "") : null}>
          {r.status === "open" &&
            (r.id !== newestOpen ? (
              <p className="flex items-center gap-2.5 text-xs text-muted-foreground">
                Waiting for an agent
                {cancel(r)}
              </p>
            ) : runner ? (
              <p className="flex items-center gap-2.5 text-xs text-muted-foreground">
                Ready to start
                <Act strong onClick={() => void api.runRequest(r.id).then(onChanged, fail)}>
                  Run with {runner}
                </Act>
                {cancel(r)}
              </p>
            ) : r.instruction.trim() === DRAFT_BOARD.trim() && arch.nodes.length === 0 ? (
              // The empty board already says how to connect an agent for its draft: one place, not two.
              <p className="flex items-center gap-2.5 text-xs text-muted-foreground">
                Waiting for an agent. The board says how to connect one.
                {cancel(r)}
              </p>
            ) : (
              <ConnectAgent onCancel={() => void api.cancelRequest(r.id).then(onChanged)} />
            ))}
          {live && (
            <>
              {r.steps.length ? <Steps steps={r.steps} live ms={null} /> : <Thinking label="Thinking" />}
              <Act onClick={() => void api.cancelRequest(r.id).then(onChanged)}>Stop</Act>
            </>
          )}
          {r.status === "done" && (
            <>
              <Steps steps={r.steps} live={false} ms={r.durationMs} />
              {answerOf(r) && <AnswerText text={answerOf(r)} folded={r.id !== newestDone} />}
            </>
          )}
          {r.status === "failed" && (
            <>
              <p className="text-destructive">{r.response}</p>
              <Act onClick={() => void api.request(r.product, r.selection, r.instruction, r.asked).then(onChanged, fail)}>Try again</Act>
            </>
          )}
          {run && receiptOfRun(run)}
        </Agent>
      </>
    );
  };

  return (
    <div ref={box} className="min-h-0 flex-1 overflow-y-auto">
      <p role="status" className="sr-only">
        {said}
      </p>
      <div className="flex min-h-full flex-col justify-end gap-6 px-4 pt-4 pb-3">
        {waiting && <div ref={inbox} className="-mx-4 -mb-2">{waiting}</div>}
        {pinned}
        {entries.length + sending.length > 0 && (
          <ol aria-label="Thread" className="space-y-6">
            {entries.map((e) => (
              <motion.li key={e.key} initial={calm ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }} className="space-y-2.5">
                {e.kind === "local" ? (
                  <p className="flex items-center gap-2 pl-4 text-xs text-muted-foreground">
                    <LayoutGrid className="size-3" aria-hidden="true" />
                    {e.line.text}
                  </p>
                ) : e.kind === "change" ? (
                  <Agent who={whoOf(e.h.by)} at={e.h.at}>
                    {e.h.why && <p>{e.h.why}</p>}
                    <Receipt did={didOfChange(e.h)} arch={arch} busy={busy} onCard={onCard} onKeep={() => onKeepChange(e.h.at)} onUndo={() => onUndoChange(e.h.at)} />
                  </Agent>
                ) : e.kind === "run" ? (
                  <Agent who={whoOf(e.run.agent)} at={e.run.lastAt}>
                    <p>{e.run.prompt || (e.run.lines.at(-1)?.said ?? "Worked on the board")}</p>
                    {receiptOfRun(e.run)}
                  </Agent>
                ) : (
                  ask(e.r, e.run)
                )}
              </motion.li>
            ))}
            {sending.map((x) => (
              <motion.li key={`sending-${x.id}`} initial={calm ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }} className="space-y-2.5">
                <You text={x.text} on={labels(x.on)} />
                <Agent who="Claude" at="" live>
                  <Thinking label="Sending to Claude" />
                </Agent>
              </motion.li>
            ))}
          </ol>
        )}
        {pending && !trusted && (
          <Button size="sm" variant="ghost" onClick={onTrust} className="ms-2 h-auto min-h-7 self-start rounded-item px-2 py-1 text-start text-xs text-pretty whitespace-normal text-muted-foreground hover:text-foreground">
            Keep every agent's board changes as they land, from now on
          </Button>
        )}
        {entries.length + sending.length === 0 && !pinned && (
          <div className="space-y-1 px-1 pb-1">
            <p className="text-lede font-medium tracking-[-0.01em] text-balance text-foreground">What should Claude do?</p>
            <p className="text-xs text-pretty text-muted-foreground">It works on the board while you watch. Only what leaves the machine waits for your yes.</p>
          </div>
        )}
        {shown.length > 0 && sending.length === 0 &&
          (entries.length === 0 ? (
            <ul aria-label="Suggestions" className="-mx-1 space-y-0.5">
              {shown.slice(0, 4).map((s) => {
                const Icon = iconOf(s.id);
                return (
                  <li key={s.id}>
                    <button type="button" onClick={() => onSuggest(s)} className="flex w-full items-center gap-2.5 rounded-item px-2 py-2 text-left text-sm text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection">
                      <span className="grid size-6 shrink-0 place-items-center rounded-item bg-background ring-1 ring-border">
                        <Icon className="size-3.5 text-muted-foreground" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1 text-pretty">{s.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="space-y-2 pt-1">
            {shown.filter((s) => s.next).map((s) => (
              <div key={s.id} className="flex items-center gap-3 rounded-tile bg-background p-3 ring-1 ring-border">
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-muted-foreground">Next</p>
                  <p className="text-sm font-medium text-pretty text-foreground">{s.label}</p>
                </div>
                <Button size="sm" aria-label={`Open: ${s.label}`} onClick={() => onSuggest(s)}>
                  Open
                </Button>
              </div>
            ))}
            <div aria-label="Suggestions" role="group" className="flex flex-wrap gap-1.5">
              {shown.filter((s) => !s.next).slice(0, 3).map((s) => {
                const Icon = iconOf(s.id);
                return (
                  <button key={s.id} type="button" onClick={() => onSuggest(s)} className="flex min-h-7 max-w-full items-center gap-1.5 rounded-full bg-background px-2.5 py-1 text-left text-xs text-foreground ring-1 ring-border outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection">
                    <Icon className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span className="min-w-0">{s.label}</span>
                  </button>
                );
              })}
            </div>
            </div>
          ))}
      </div>
    </div>
  );
}
