// The conversation with Claude about whatever is selected (a card, or the whole
// product): what you asked, each step it took, and its answer. Above it sits the
// selection's rundown, whose buttons ask through the same composer. Follow-ups carry
// the conversation.

import { ArrowUp, Check, ChevronDown, FileCode2, GitBranch, Hash, Loader2, Map as MapIcon, Plug, Quote, RotateCw, ShieldCheck, CircleStop, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { AgentRequest, Architecture } from "@core/types.ts";
import { CopyLine } from "@/components/patterns/CopyLine";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { ago, api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { DRAFT_BOARD } from "./story/plain";

// What to say to an agent that has the tract MCP, so it picks up what waits for one.
export const ANSWER_ASKS = "Answer my open Tract requests";

// Asked in the last few seconds: the turn you just sent.
const fresh = (r: AgentRequest) => {
  const t = Date.parse(r.createdAt.includes("T") ? r.createdAt : `${r.createdAt.replace(" ", "T")}Z`);
  return !Number.isNaN(t) && Date.now() - t < 15_000;
};

// The agent's answer, without the "Proposed on branch x:" prefix older answers carry.
const answerOf = (r: AgentRequest) => r.response.replace(/^Proposed on branch [a-z0-9-]+:\s*/, "");

// What a run Tract started cost, in plain words: "Cost $0.04 · 38s". Nothing for an MCP agent's answer.
export const costOf = (r: AgentRequest): string | null => {
  if (r.costUsd === null) return null;
  const usd = r.costUsd < 0.01 ? "under $0.01" : `$${r.costUsd.toFixed(2)}`;
  const secs = r.durationMs === null ? "" : r.durationMs < 60_000 ? ` · ${Math.max(1, Math.round(r.durationMs / 1000))}s` : ` · ${Math.round(r.durationMs / 60_000)} min`;
  return `Cost ${usd}${secs}`;
};

export function Cost({ r }: { r: AgentRequest }) {
  const said = costOf(r);
  if (!said) return null;
  return (
    <p className="mt-1 text-xs text-muted-foreground tabular-nums" title={r.model ? `Ran on ${r.model}` : undefined}>
      {said}
    </p>
  );
}

// What a step was, as an icon: the board, the code, finds, a connected tool, a number, or writing.
function StepIcon({ step, className }: { step: string; className?: string }) {
  const c = cn("size-3.5", className);
  if (/code|repo/i.test(step)) return <FileCode2 className={c} />;
  if (/find|proof/i.test(step)) return <Quote className={c} />;
  if (/number/i.test(step)) return <Hash className={c} />;
  if (/^Opening|^Reading (?!the )/.test(step)) return <Plug className={c} />;
  if (/branch|writing/i.test(step)) return <GitBranch className={c} />;
  if (/offer|claims/i.test(step)) return <ShieldCheck className={c} />;
  return <MapIcon className={c} />;
}

// After 21st.dev's Tool Call group (affectUI): one quiet line with the last step
// icons stacked, that opens into every step.
function Steps({ steps, live }: { steps: string[]; live: boolean }) {
  const [open, setOpen] = useState(false);
  if (steps.length === 0) return null;
  const shown = open || live;
  const last = steps.slice(-3);
  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={shown}
        className="-ml-1 flex max-w-full items-center gap-2 rounded-item py-1 pr-2 pl-1 text-xs text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground"
      >
        <span className="flex shrink-0" aria-hidden="true">
          {last.map((s, i) => (
            <span key={`${i}-${s}`} className={cn("grid size-6 place-items-center rounded-item bg-muted text-foreground ring-1 ring-border ring-offset-2 ring-offset-background", i > 0 && "-ml-1.5")}>
              <StepIcon step={s} />
            </span>
          ))}
        </span>
        <span className={cn("truncate font-medium", live && "text-foreground")}>{live ? `${steps.at(-1)}…` : `${steps.length} step${steps.length === 1 ? "" : "s"}`}</span>
        <ChevronDown className={cn("size-3.5 shrink-0 transition-transform duration-200", shown && "rotate-180")} />
      </button>
      {shown && (
        <ol className="mt-1.5 space-y-1">
          {steps.map((s, i) => {
            const now = live && i === steps.length - 1;
            return (
              <li key={`${i}-${s}`} className="flex items-center gap-2.5 rounded-tile px-2 py-1.5 text-xs ring-1 ring-border">
                <span className="grid size-6 shrink-0 place-items-center rounded-item bg-muted text-foreground ring-1 ring-border">
                  <StepIcon step={s} />
                </span>
                <span className={cn("min-w-0 flex-1 truncate", now ? "text-foreground" : "text-muted-foreground")}>{s}</span>
                {now ? <Loader2 className="size-3.5 shrink-0 animate-spin text-muted-foreground" /> : <Check className="size-3.5 shrink-0 text-foreground" />}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

function Turn({
  r,
  labels,
  runner,
  onRun,
  onRetry,
  onStop,
}: {
  r: AgentRequest;
  labels: (ids: string[]) => string[];
  runner: string | null;
  onRun: () => void;
  onRetry: () => void;
  onStop: () => void;
}) {
  const sel = labels(r.selection);
  // The question you just sent stays in view where you asked it, however long the panel above it.
  const row = useRef<HTMLLIElement>(null);
  const [mine] = useState(() => fresh(r));
  useEffect(() => {
    if (mine) row.current?.scrollIntoView({ block: "nearest" });
  }, [mine]);
  return (
    <li ref={row} className="space-y-2">
      <div className="ml-8 rounded-item bg-muted px-3 py-2 text-sm text-foreground">
        {sel.length > 0 && <p className="mb-1 truncate text-xs text-muted-foreground">On {sel.join(", ")}</p>}
        <p className="whitespace-pre-wrap">{r.asked}</p>
      </div>
      <div className="flex">
        <div className="min-w-0 flex-1 text-sm">
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="font-medium text-foreground">{r.agent || "Agent"}</span>
            <span className="tabular-nums">{ago(r.createdAt)}</span>
          </p>
          {r.status === "open" &&
            (runner ? (
              <>
                <p className="mt-1 text-muted-foreground">Waiting to start.</p>
                <div className="flex gap-1">
                  <Button size="sm" variant="ghost" className="-ml-2.5 h-7" onClick={onRun}>
                    Run with {runner}
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7" onClick={onStop}>
                    Cancel
                  </Button>
                </div>
              </>
            ) : r.instruction.trim() === DRAFT_BOARD.trim() ? (
              // The empty board already says how to connect an agent for its draft.
              <div className="flex items-center gap-1">
                <p className="mt-1 flex-1 text-muted-foreground">No agent is connected yet. The board says how to connect one.</p>
                <Button size="sm" variant="ghost" className="h-7" onClick={onStop}>
                  Cancel
                </Button>
              </div>
            ) : (
              // No agent can pick it up yet: say so, and the one thing that connects one.
              <div role="status" className="mt-1.5 space-y-2 rounded-tile p-3 ring-1 ring-border">
                <p className="text-foreground">No agent is connected, so this waits here.</p>
                <p className="text-xs text-muted-foreground">In Claude Code (or any agent with the tract MCP), inside this repo, say:</p>
                <CopyLine text={ANSWER_ASKS} label="What to say to your agent" />
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs text-muted-foreground">
                    Not set up? <code className="font-mono">tract connect</code> says what to paste.
                  </p>
                  <Button size="sm" variant="ghost" className="-mr-2 h-7" onClick={onStop}>
                    Cancel
                  </Button>
                </div>
              </div>
            ))}
          {r.status === "running" && <Steps steps={r.steps.length ? r.steps : ["Starting"]} live />}
          {r.status === "done" && (
            <>
              <p className="mt-1 max-w-[65ch] whitespace-pre-wrap text-foreground">{answerOf(r)}</p>
              <Steps steps={r.steps} live={false} />
              <Cost r={r} />
            </>
          )}
          {r.status === "failed" && (
            <>
              <p className="mt-1 text-destructive">{r.response}</p>
              <Cost r={r} />
              <Button size="sm" variant="ghost" className="-ml-2.5 h-7" onClick={onRetry}>
                <RotateCw /> Try again
              </Button>
            </>
          )}
          {r.status === "running" && (
            <Button size="sm" variant="ghost" className="-ml-2.5 h-7" onClick={onStop}>
              <CircleStop /> Stop
            </Button>
          )}
        </div>
      </div>
    </li>
  );
}

// The turns alone, for an editor or the bar: what was asked, the steps, the answer.
// Older than a day and finished: folded under "Earlier", so the tab leads with what's live.
const FOLD_MS = 24 * 60 * 60 * 1000;
const sqlMs = (s: string) => Date.parse(s.includes("T") ? s : `${s.replace(" ", "T")}Z`);

export function Conversation({ requests, arch, runner, onChanged, onError }: { requests: AgentRequest[]; arch: Architecture; runner: string | null; onChanged: () => void; onError: (m: string) => void }) {
  const [now] = useState(() => Date.now());
  const [earlier, setEarlier] = useState(false);
  const all = [...requests].reverse();
  const old = all.filter((r) => (r.status === "done" || r.status === "failed") && now - sqlMs(r.createdAt) > FOLD_MS);
  const turns = earlier ? all : all.filter((r) => !old.includes(r));
  // Card names only: an id with no card (copy, a deleted card) never shows as text.
  const labels = (ids: string[]) => ids.flatMap((id) => arch.nodes.find((n) => n.id === id)?.label ?? []);
  if (all.length === 0) return null;
  return (
    <ol className="space-y-5">
      {old.length > 0 && (
        <li>
          <button type="button" aria-expanded={earlier} onClick={() => setEarlier((e) => !e)} className="text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:underline">
            {earlier ? "Hide earlier" : `Earlier · ${old.length}`}
          </button>
        </li>
      )}
      {turns.map((r) => (
        <Turn
          key={r.id}
          r={r}
          labels={labels}
          runner={runner}
          onRun={() => void api.runRequest(r.id).then(onChanged, (e: Error) => onError(e.message))}
          onRetry={() => void api.request(r.product, r.selection, r.instruction, r.asked).then(onChanged, (e: Error) => onError(e.message))}
          onStop={() => void api.cancelRequest(r.id).then(onChanged)}
        />
      ))}
    </ol>
  );
}

function SectionHead({ children }: { children: React.ReactNode }) {
  return <h3 className="mt-6 mb-3 text-sm text-muted-foreground">{children}</h3>;
}

export function AgentThread({
  product,
  runner,
  requests,
  arch,
  selection,
  onClearSelection,
  onChanged,
  rundown,
  placeholder,
}: {
  // What's selected, explained, with action buttons that ask Claude.
  rundown: (ask: (instruction: string, asked?: string) => void, busy: boolean) => React.ReactNode;
  placeholder?: string;
  product: string;
  runner: string | null;
  requests: AgentRequest[];
  arch: Architecture;
  selection: string[];
  onClearSelection: () => void;
  onChanged: () => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const turns = [...requests].reverse();
  const running = requests.some((r) => r.status === "running");
  // One block selected: the panel's heading already says what this is about.
  const chip = selection.length > 1;
  const labels = (ids: string[]) => ids.flatMap((id) => arch.nodes.find((n) => n.id === id)?.label ?? []);
  const last = turns.at(-1);

  // Follow new turns, steps and answers, but open at the top so the rundown shows first. The newest turn
  // comes to the top of the view, so what you asked and its answer are both in sight (on a phone too,
  // where the card's rundown above is long).
  const list = useRef<HTMLOListElement>(null);
  const seen = useRef(false);
  useEffect(() => {
    if (!seen.current) {
      seen.current = true;
      return;
    }
    const turn = list.current?.lastElementChild;
    if (turn) turn.scrollIntoView({ block: "start", behavior: "smooth" });
    else end.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [turns.length, last?.status, last?.steps.length, last?.response.length]);

  // `asked` is what the person sees in the thread; the instruction is what Claude is told.
  const ask = (instruction: string, sel = selection, asked = "") => {
    if (!instruction.trim()) return;
    setBusy(true);
    setError(null);
    api
      .request(product, sel, instruction, asked)
      .then(() => {
        setText("");
        onChanged();
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(false));
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {/* The card's inspector runs edge to edge, with its own gutter. */}
        <div className="-mx-4">{rundown((i, asked) => ask(i, selection, asked), busy || running)}</div>
        {turns.length > 0 && (
          <>
            <SectionHead>Conversation</SectionHead>
            <ol ref={list} className="space-y-5">
              {turns.map((r) => (
                <Turn
                  key={r.id}
                  r={r}
                  labels={labels}
                  runner={runner}
                  onRun={() => void api.runRequest(r.id).then(onChanged, (e: Error) => setError(e.message))}
                  onRetry={() => ask(r.instruction, r.selection, r.asked)}
                  onStop={() => void api.cancelRequest(r.id).then(onChanged)}
                />
              ))}
            </ol>
          </>
        )}
        <div ref={end} />
      </div>

      <form
        className="border-t border-border p-3"
        onSubmit={(e) => {
          e.preventDefault();
          ask(text);
        }}
      >
        {chip && (
          <span className="mb-2 inline-flex max-w-full items-center gap-1 rounded-item bg-muted py-0.5 pr-1 pl-2 text-xs text-muted-foreground">
            <span className="truncate">On {labels(selection).join(", ")}</span>
            <Tooltip label="Ask about the whole board instead">
              <Button variant="ghost" size="icon" aria-label="Ask about the whole board" onClick={onClearSelection} className="size-4 rounded-item hover:bg-background [&_svg]:size-3">
                <X />
              </Button>
            </Tooltip>
          </span>
        )}
        <div className="flex items-end gap-2 rounded-item bg-surface p-1.5 pl-3 ring-1 ring-border focus-within:ring-ring/60">
          <textarea
            id="agent-ask"
            aria-label="Ask an agent"
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                ask(text);
              }
            }}
            placeholder={turns.length ? "Follow up…" : (placeholder ?? "Ask about the board…")}
            className="field-sizing-content max-h-40 min-h-8 flex-1 resize-none bg-transparent py-1.5 text-sm text-foreground outline-none placeholder:text-muted-foreground"
          />
          <Button type="submit" size="icon" className="size-8" aria-label="Send" disabled={busy || running || !text.trim()}>
            <ArrowUp />
          </Button>
        </div>
        {error && (
          <p role="alert" className="mt-1.5 text-sm text-destructive">
            {error}
          </p>
        )}
      </form>
    </div>
  );
}
