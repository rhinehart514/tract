// Watching the GTM change, in one tab: its checks (like CI, on every write), runs waiting on you
// (an agent's prompt and what it did, kept or undone as one), every write as it lands (you, any
// agent on tract mcp, the file edited by hand), and checkpoints to go back to. The checks' status
// sits on the top bar too. While the tab is hidden, a notification says when an ask finishes or
// something new waits.

import { Bookmark, Bot, CircleCheck, CircleX, Eye, FileWarning, TriangleAlert, User } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { unquote } from "@core/claimtext.ts";
import { cameBackWords, totalsOf, type Outcome } from "@core/outcomes.ts";
import type { AgentRun, ArchNode, GtmCheck, GtmChecks, Workspace } from "@core/types.ts";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { ago, clockOf, cn, messageOf, plural } from "@/lib/utils";

// ---------------------------------------------------------------- checks

const STATUS: Record<GtmChecks["status"], { dot: string; words: (c: GtmChecks) => string }> = {
  pass: { dot: "bg-success", words: () => "Checks pass" },
  // It counts checks on the plan, not what waits on you (that's the Gate), so it says "check".
  warn: { dot: "bg-warning", words: (c) => `${plural(c.checks.length, "check")} to look at` },
  fail: { dot: "bg-destructive", words: (c) => `${plural(c.checks.filter((x) => x.level === "fail").length, "check")} failing` },
};

export function ChecksPill({ checks, onClick }: { checks: GtmChecks; onClick: () => void }) {
  const s = STATUS[checks.status];
  return (
    <button type="button" onClick={onClick} aria-label={`Checks: ${s.words(checks)}`} className={cn("flex h-7 items-center gap-2 rounded-full px-2.5 text-xs ring-1 outline-none focus-visible:ring-selection", checks.status === "fail" ? "text-destructive ring-destructive/40 hover:bg-destructive/5" : "text-muted-foreground ring-border hover:text-foreground")}>
      <span className={cn("size-1.5 rounded-full", s.dot)} aria-hidden="true" />
      {s.words(checks)}
    </button>
  );
}

const CheckIcon = ({ c }: { c: GtmCheck }) => (c.level === "fail" ? <CircleX className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" /> : <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />);

// Each red or amber with what and where (Show opens it); "Check links now" shows its answer until the next write.
function Checks({ ws, on }: { ws: Workspace; on: FeedActions }) {
  const [checked, setChecked] = useState<{ for: Workspace; checks: GtmChecks } | null>(null);
  const [checking, setChecking] = useState(false);
  const checks = checked?.for === ws ? checked.checks : ws.checks;
  const reds = checks.checks.filter((c) => c.level === "fail");
  const check = () => {
    setChecking(true);
    api
      .checks(ws.product)
      .then((k) => setChecked({ for: ws, checks: k }), (e: unknown) => on.fail(messageOf(e)))
      .finally(() => setChecking(false));
  };
  return (
    <Section title="Checks">
      <p className="text-xs text-muted-foreground">
        Run on every write, by you or any agent. Agents read the same list over MCP and fix their own reds; <code className="font-mono">tract ci</code> fails a build on a red.
      </p>
      {checks.checks.length === 0 && (
        <p className="flex items-center gap-2 text-sm text-foreground">
          <CircleCheck className="size-4 text-success" aria-hidden="true" /> Everything passes.
        </p>
      )}
      <ul className="space-y-1" aria-label="What to fix">
        {checks.checks.map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => on.openCheck(c)} disabled={!c.card && !c.asset} className="flex w-full items-start gap-2.5 rounded-tile px-2.5 py-2 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection disabled:hover:bg-transparent">
              <CheckIcon c={c} />
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-foreground">{c.title}</span>
                {c.detail && <span className="block text-xs text-muted-foreground">{c.detail}</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {checks.passed.length > 0 && <p className="text-xs text-muted-foreground">Passing: {checks.passed.join(" · ")}</p>}
      <div className="flex items-center gap-2">
        {on.fix && reds.length > 0 && (
          <Button size="sm" onClick={() => on.fix?.(reds)}>
            Ask Claude to fix the {reds.length === 1 ? "red" : `${reds.length} reds`}
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={check} disabled={checking}>
          {checking ? "Checking links…" : "Check links now"}
        </Button>
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------- the feed

const WHO: Record<string, { icon: typeof User; tone: string; words: string } | undefined> = {
  you: { icon: User, tone: "text-muted-foreground", words: "You" },
  file: { icon: FileWarning, tone: "text-warning", words: "The file" },
  Tract: { icon: Eye, tone: "text-muted-foreground", words: "Tract" },
};
const whoOf = (who: string) => WHO[who] ?? { icon: Bot, tone: "text-claude", words: who };
function Who({ who }: { who: string }) {
  const w = whoOf(who);
  return <w.icon className={cn("mt-0.5 size-3.5 shrink-0", w.tone)} aria-hidden="true" />;
}
const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

function Section({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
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

const RUN_ROWS = [
  ["Added", "added", "text-success"],
  ["Changed", "changed", "text-foreground"],
  ["Removed", "removed", "text-destructive"],
] as const;

function RunCard({ run, nodes, busy, onCard, onKeep, onUndo }: { run: AgentRun; nodes: ArchNode[]; busy: boolean; onCard: (ids: string[]) => void; onKeep: () => void; onUndo: () => void }) {
  const label = (id: string) => nodes.find((n) => n.id === id)?.label ?? id;
  const when = ago(run.lastAt);
  return (
    <article aria-label={`Run by ${run.agent}`} className="space-y-3 rounded-[16px] bg-background p-3.5 shadow-card ring-1 ring-border/60">
      <header className="flex items-start gap-2">
        <Who who={run.agent} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-foreground">{run.prompt ? `“${run.prompt}”` : "No prompt named"}</p>
          <p className="text-xs text-muted-foreground">
            {run.agent} · {plural(run.changes.length, "change")} · {when === "now" ? "just now" : `${when} ago`}
          </p>
        </div>
      </header>
      <dl className="space-y-1.5">
        {RUN_ROWS.filter(([, key]) => run[key].length).map(([what, key, tone]) => (
          <div key={what} className="flex gap-2 text-xs">
            <dt className={cn("w-16 shrink-0", tone)}>
              {what} {run[key].length}
            </dt>
            <dd className="flex min-w-0 flex-wrap gap-1">
              {run[key].slice(0, 5).map((id) => (
                <button key={id} type="button" onClick={() => onCard([id])} disabled={key === "removed"} className="max-w-[16ch] truncate rounded-[6px] bg-muted px-1.5 py-0.5 text-foreground outline-none hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-selection disabled:line-through disabled:opacity-70">
                  {label(id)}
                </button>
              ))}
            </dd>
          </div>
        ))}
      </dl>
      <div className="flex items-center justify-end gap-1.5">
        <Button size="sm" variant="ghost" onClick={onUndo} disabled={busy}>
          Undo the run
        </Button>
        <Button size="sm" onClick={onKeep} disabled={busy}>
          Keep the run
        </Button>
      </div>
    </article>
  );
}

export type FeedActions = {
  card: (ids: string[]) => void;
  keepRun: (run: string) => void;
  undoRun: (run: string) => void;
  saveCheckpoint: (name: string) => void;
  restoreCheckpoint: (id: number) => void;
  openCheck: (c: GtmCheck) => void;
  // Ask Claude to fix the reds, when Claude can run here.
  fix: ((reds: GtmCheck[]) => void) | null;
  fail: (m: string) => void;
};

export function ActivityPanel({ ws, busy, on }: { ws: Workspace; busy: boolean; on: FeedActions }) {
  const nodes = ws.architecture.nodes;
  const waiting = ws.runs.filter((r) => !r.settled && r.changes.length);
  return (
    <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-4">
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className="size-2 rounded-full bg-success" aria-hidden="true" />
        Live: you, every agent on tract mcp, the file
      </p>
      <Checks ws={ws} on={on} />
      <Results ws={ws} onCard={on.card} />
      {waiting.length > 0 && (
        <Section title={`Waiting on you · ${plural(waiting.length, "run")}`}>
          <div className="space-y-2.5">
            {waiting.map((r) => (
              <RunCard key={r.id} run={r} nodes={nodes} busy={busy} onCard={on.card} onKeep={() => on.keepRun(r.id)} onUndo={() => on.undoRun(r.id)} />
            ))}
          </div>
        </Section>
      )}
      <Section title="Every write">
        {ws.activity.length === 0 && <p className="text-sm text-muted-foreground">Nothing yet. Edits from here, from any agent on tract mcp, and to the file by hand show up as they land.</p>}
        <ol className="space-y-px">
          {ws.activity.slice(0, 40).map((a) => {
            const live = a.cards.filter((id) => nodes.some((n) => n.id === id));
            return (
              <li key={a.id}>
                <button type="button" disabled={!live.length} onClick={() => on.card(live)} className="flex w-full items-start gap-2 rounded-item px-2 py-1.5 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection disabled:hover:bg-transparent">
                  <Who who={a.who} />
                  <span className="min-w-0 flex-1 text-[13px] leading-snug">
                    <span className="font-medium text-foreground">{whoOf(a.who).words}</span> <span className="text-foreground/85">{lowerFirst(a.said)}</span>
                  </span>
                  <time className="shrink-0 pt-px text-[11px] text-muted-foreground tabular-nums" dateTime={a.at}>
                    {clockOf(a.at)}
                  </time>
                </button>
              </li>
            );
          })}
        </ol>
      </Section>
      <Checkpoints ws={ws} on={on} />
    </div>
  );
}

// What came back by ref lately (visits, sign-ups, payments on tagged links), by the card its copy sits on.
function Results({ ws, onCard }: { ws: Workspace; onCard: (ids: string[]) => void }) {
  const by = new Map<string, { label: string; card: string | null; list: Outcome[] }>();
  for (const o of ws.recentResults) {
    const a = ws.assets.find((x) => x.id === o.asset);
    const node = ws.architecture.nodes.find((x) => x.id === a?.card);
    const key = node?.id ?? `copy:${o.asset ?? o.ref}`;
    const row = by.get(key) ?? { label: unquote(node?.label ?? (a?.title.trim() || o.ref)), card: node?.id ?? null, list: [] };
    by.set(key, { ...row, list: [...row.list, o] });
  }
  const rows = [...by.values()].flatMap((r) => {
    const said = cameBackWords(totalsOf(r.list));
    return said ? [{ ...r, said }] : [];
  });
  if (!rows.length) return null;
  return (
    <Section title="Results came back">
      <ul className="space-y-1 text-sm">
        {rows.slice(0, 6).map((r) => (
          <li key={r.label}>
            <button type="button" disabled={!r.card} onClick={() => r.card && onCard([r.card])} className="text-left outline-none hover:underline focus-visible:underline disabled:no-underline">
              {r.said} came back on <span className="font-medium">{r.label}</span>
            </button>
          </li>
        ))}
      </ul>
    </Section>
  );
}

// Saved boards to come back to in one click; agents can save them too.
function Checkpoints({ ws, on }: { ws: Workspace; on: FeedActions }) {
  const [naming, setNaming] = useState<string | null>(null);
  const save = (
    <button type="button" onClick={() => setNaming("")} className="flex items-center gap-1 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:underline">
      <Bookmark className="size-3.5" aria-hidden="true" /> Save one
    </button>
  );
  return (
    <Section title="Checkpoints" aside={naming === null && save}>
      {naming !== null && (
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            on.saveCheckpoint(naming);
            setNaming(null);
          }}
        >
          <input autoFocus value={naming} onChange={(e) => setNaming(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setNaming(null)} placeholder="Before the pricing blitz" aria-label="Checkpoint name" className="h-8 min-w-0 flex-1 rounded-tile bg-background px-2.5 text-sm ring-1 ring-border outline-none focus:ring-selection" />
          <Button size="sm" type="submit">
            Save
          </Button>
        </form>
      )}
      {ws.checkpoints.length === 0 && naming === null && <p className="text-sm text-muted-foreground">Save the board before a big run, and come back to it in one click.</p>}
      <ul className="space-y-px">
        {ws.checkpoints.map((c) => (
          <li key={c.id} className="flex items-center gap-2 rounded-item px-2 py-1.5 text-sm hover:bg-muted">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-foreground">{c.name}</span>
              <span className="block text-xs text-muted-foreground">
                {c.by === "you" ? "" : `${c.by} · `}
                {plural(c.cards, "card")} · {clockOf(c.at)}
              </span>
            </span>
            <button type="button" onClick={() => on.restoreCheckpoint(c.id)} className="shrink-0 text-xs font-medium text-foreground outline-none hover:underline focus-visible:underline">
              Go back
            </button>
          </li>
        ))}
      </ul>
    </Section>
  );
}

// ---------------------------------------------------------------- notifications

const canNotify = () => typeof Notification !== "undefined" && Notification.permission === "granted";

// While the tab is in the background: tell the person when an ask finishes or something new waits.
export function useNotify(ws: Workspace): () => void {
  const seen = useRef<{ product: string; done: Set<number>; waiting: Set<string> } | null>(null);
  useEffect(() => {
    const done = new Set(ws.requests.filter((r) => r.status === "done" || r.status === "failed").map((r) => r.id));
    const was = seen.current;
    seen.current = { product: ws.product, done, waiting: new Set(ws.waiting.map((w) => w.id)) };
    if (was?.product !== ws.product || !document.hidden || !canNotify()) return;
    for (const r of ws.requests.filter((x) => done.has(x.id) && !was.done.has(x.id))) new Notification(r.status === "failed" ? "An ask didn't finish" : "Claude finished", { body: r.asked || r.instruction.slice(0, 120), tag: `tract-ask-${r.id}` });
    const fresh = ws.waiting.filter((w) => !was.waiting.has(w.id));
    if (fresh[0]) new Notification(fresh.length === 1 ? "Waiting on you" : `${fresh.length} things wait on you`, { body: fresh[0].title, tag: `tract-wait-${ws.product}` });
  }, [ws]);
  // Asked once, from a click (browsers only allow it then).
  return () => {
    if (typeof Notification !== "undefined" && Notification.permission === "default") void Notification.requestPermission();
  };
}
