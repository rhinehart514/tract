// The conversation with agents about the map: what you asked (with what you had
// selected), each step the agent took, and its answer. A branch answer links to
// its changes on the map. Follow-ups carry the conversation.

import { ArrowUp, Bot, Check, ChevronDown, FileCode2, GitBranch, Hash, Loader2, Map as MapIcon, Plug, Quote, RotateCw, ShieldCheck, Sparkles, Square, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { AgentRequest, Architecture } from "@core/types.ts";
import { Button } from "@/components/ui/button";
import { ago, api } from "@/lib/api";
import { cn } from "@/lib/utils";

const SUGGESTIONS = ["Where are we missing proof?", "What would bring coding agents to us?", "Find a loop we don't have yet"];

const branchOf = (r: AgentRequest) => /branch ([a-z0-9-]+)/.exec(r.response)?.[1] ?? null;
// The agent's answer without the "Proposed on branch x:" prefix the tool adds.
const answerOf = (r: AgentRequest) => r.response.replace(/^Proposed on branch [a-z0-9-]+:\s*/, "");

// What a step was, as an icon: the map, the code, finds, a connected tool, a number, or writing.
function StepIcon({ step, className }: { step: string; className?: string }) {
  const c = cn("size-3.5", className);
  if (/code|repo/i.test(step)) return <FileCode2 className={c} />;
  if (/find|proof/i.test(step)) return <Quote className={c} />;
  if (/number/i.test(step)) return <Hash className={c} />;
  if (/^Opening|^Reading (?!the )/.test(step)) return <Plug className={c} />;
  if (/branch|writing/i.test(step)) return <GitBranch className={c} />;
  if (/thinking/i.test(step)) return <Sparkles className={c} />;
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
        className="-ml-1 flex max-w-full items-center gap-2 rounded-lg py-1 pr-2 pl-1 text-xs text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground"
      >
        <span className="flex shrink-0" aria-hidden="true">
          {last.map((s, i) => (
            <span key={`${i}-${s}`} className={cn("grid size-6 place-items-center rounded-md bg-muted text-foreground ring-1 ring-border ring-offset-2 ring-offset-background", i > 0 && "-ml-1.5")}>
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
              <li key={`${i}-${s}`} className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-xs ring-1 ring-border">
                <span className="grid size-6 shrink-0 place-items-center rounded-md bg-muted text-foreground ring-1 ring-border">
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

function Turn({ r, labels, live, open, runner, onShow, onRun, onRetry, onStop }: { r: AgentRequest; labels: (ids: string[]) => string[]; live: string | null; open: string[]; runner: string | null; onShow: (b: string) => void; onRun: () => void; onRetry: () => void; onStop: () => void }) {
  const branch = branchOf(r);
  const sel = labels(r.selection);
  return (
    <li className="space-y-2">
      <div className="ml-8 rounded-2xl rounded-br-md bg-muted px-3 py-2 text-sm text-foreground">
        {sel.length > 0 && <p className="mb-1 truncate text-xs text-muted-foreground">On {sel.join(", ")}</p>}
        <p className="whitespace-pre-wrap">{r.instruction}</p>
      </div>
      <div className="flex gap-2.5">
        <span className={cn("mt-0.5 grid size-6 shrink-0 place-items-center rounded-full", r.status === "failed" ? "bg-destructive/15 text-destructive" : "bg-primary/15 text-primary")}>
          <Bot className="size-3.5" />
        </span>
        <div className="min-w-0 flex-1 text-sm">
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="font-medium text-foreground">{r.agent || "Agent"}</span>
            <span className="font-mono tabular-nums">{ago(r.createdAt)}</span>
          </p>
          {r.status === "open" && (
            <>
              <p className="mt-1 text-muted-foreground">Waiting for an agent connected with gtm mcp.</p>
              {runner && (
                <Button size="sm" variant="ghost" className="-ml-2.5 h-7" onClick={onRun}>
                  <Bot /> Run with {runner}
                </Button>
              )}
            </>
          )}
          {r.status === "running" && <Steps steps={r.steps.length ? r.steps : ["Starting"]} live />}
          {r.status === "done" && (
            <>
              <p className="mt-1 max-w-[65ch] whitespace-pre-wrap text-foreground">{answerOf(r)}</p>
              <Steps steps={r.steps} live={false} />
              {branch && !open.includes(branch) && (
                <p className="mt-2 flex items-center gap-2 rounded-xl px-3 py-2 text-xs text-muted-foreground ring-1 ring-border">
                  <GitBranch className="size-3.5 shrink-0" />
                  <span className="min-w-0 flex-1 truncate font-mono">{branch}</span>
                  <span className="shrink-0">Settled</span>
                </p>
              )}
              {branch && open.includes(branch) && (
                <button
                  type="button"
                  onClick={() => onShow(branch)}
                  className={cn("mt-2 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left ring-1 transition-colors duration-150", live === branch ? "bg-primary/10 ring-primary/40" : "ring-border hover:bg-muted")}
                >
                  <GitBranch className="size-3.5 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1 truncate font-mono text-xs text-foreground">{branch}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{live === branch ? "On the map" : "Show on map"}</span>
                </button>
              )}
            </>
          )}
          {r.status === "failed" && (
            <>
              <p className="mt-1 text-destructive">{r.response}</p>
              <Button size="sm" variant="ghost" className="-ml-2.5 h-7" onClick={onRetry}>
                <RotateCw /> Try again
              </Button>
            </>
          )}
          {r.status === "running" && (
            <Button size="sm" variant="ghost" className="-ml-2.5 h-7" onClick={onStop}>
              <Square /> Stop
            </Button>
          )}
        </div>
      </div>
    </li>
  );
}

export function AgentThread({
  product,
  branch,
  runner,
  requests,
  arch,
  selection,
  onClearSelection,
  live,
  open,
  onShow,
  onChanged,
}: {
  product: string;
  branch: string;
  runner: string | null;
  requests: AgentRequest[];
  arch: Architecture;
  selection: string[];
  onClearSelection: () => void;
  // The branch currently shown on the map, if any.
  live: string | null;
  // Branches still waiting for a decision.
  open: string[];
  onShow: (branch: string) => void;
  onChanged: () => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const turns = [...requests].reverse();
  const running = requests.some((r) => r.status === "running");
  const labels = (ids: string[]) => ids.map((id) => arch.nodes.find((n) => n.id === id)?.label ?? id);
  const last = turns.at(-1);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [turns.length, last?.status, last?.steps.length]);

  const ask = (instruction: string, sel = selection) => {
    if (!instruction.trim()) return;
    setBusy(true);
    setError(null);
    api
      .request(product, branch, sel, instruction)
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
        {turns.length === 0 ? (
          <div className="space-y-3 pt-6">
            <p className="text-sm text-muted-foreground">{runner ? `Ask ${runner} about the map. It answers here, and changes land on the map for you to keep.` : "Ask an agent about the map. Any agent connected with gtm mcp answers here."}</p>
            <div className="flex flex-col items-start gap-1.5">
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" onClick={() => ask(s, [])} className="rounded-full px-3 py-1.5 text-left text-sm text-foreground ring-1 ring-border transition-colors duration-150 hover:bg-muted">
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <ol className="space-y-5">
            {turns.map((r) => (
              <Turn
                key={r.id}
                r={r}
                labels={labels}
                live={live}
                open={open}
                runner={runner}
                onShow={onShow}
                onRun={() => void api.runRequest(r.id).then(onChanged, (e: Error) => setError(e.message))}
                onRetry={() => ask(r.instruction, r.selection)}
                onStop={() => void api.cancelRequest(r.id).then(onChanged)}
              />
            ))}
          </ol>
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
        {selection.length > 0 && (
          <span className="mb-2 inline-flex max-w-full items-center gap-1 rounded-full bg-muted py-0.5 pr-1 pl-2.5 text-xs text-muted-foreground">
            <span className="truncate">On {labels(selection).join(", ")}</span>
            <button type="button" aria-label="Ask about the whole map" onClick={onClearSelection} className="grid size-4 place-items-center rounded-full hover:bg-background">
              <X className="size-3" />
            </button>
          </span>
        )}
        <div className="flex items-end gap-2 rounded-2xl bg-surface p-1.5 pl-3 ring-1 ring-border focus-within:ring-2 focus-within:ring-ring/50">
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
            placeholder={turns.length ? "Follow up…" : "Ask about the map…"}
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
