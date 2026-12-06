// The conversation with Claude about what's selected (a card, several, or the whole GTM): what
// you asked, each step it took, its answer and what it cost; and the box to ask the next thing.

import { ArrowUp, Check, ChevronDown, CircleStop, Loader2, RotateCw } from "lucide-react";
import { useState } from "react";
import type { AgentRequest, ArchNode } from "@core/types.ts";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { ago, cn, messageOf } from "@/lib/utils";

// The ask box's id, so A (and the bet's "Ask") can put the cursor in it.
export const ASK_BOX = "bar-ask";

// What a run Tract started cost, in plain words: "Cost $0.04 · 38s". Nothing for an MCP agent's answer.
const costOf = (r: AgentRequest): string | null => {
  if (r.costUsd === null) return null;
  const usd = r.costUsd < 0.01 ? "under $0.01" : `$${r.costUsd.toFixed(2)}`;
  if (r.durationMs === null) return `Cost ${usd}`;
  return `Cost ${usd} · ${r.durationMs < 60_000 ? `${Math.max(1, Math.round(r.durationMs / 1000))}s` : `${Math.round(r.durationMs / 60_000)} min`}`;
};

// Each step it took, folded to one line ("6 steps"); while it runs, the step it's on.
function Steps({ steps, live }: { steps: string[]; live: boolean }) {
  const [open, setOpen] = useState(false);
  if (steps.length === 0) return null;
  return (
    <div className="mt-2 text-xs text-muted-foreground">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="-ml-1 flex max-w-full items-center gap-1.5 rounded-item px-1 py-1 hover:bg-muted hover:text-foreground">
        {live ? <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden="true" /> : <Check className="size-3.5 shrink-0" aria-hidden="true" />}
        <span className={cn("truncate font-medium", live && "text-foreground")}>{live ? `${steps.at(-1) ?? ""}…` : `${steps.length} step${steps.length === 1 ? "" : "s"}`}</span>
        <ChevronDown className={cn("size-3.5 shrink-0 transition-transform duration-200", open && "rotate-180")} aria-hidden="true" />
      </button>
      {open && (
        <ol className="mt-1 list-decimal space-y-0.5 pl-6">
          {steps.map((s, i) => (
            <li key={`${i}-${s}`}>{s}</li>
          ))}
        </ol>
      )}
    </div>
  );
}

type TurnActions = { run: () => void; retry: () => void; stop: () => void };

// What the agent did with it, by where it stands.
function Answer({ r, runner, on }: { r: AgentRequest; runner: string | null; on: TurnActions }) {
  const cost = costOf(r);
  const costLine = cost && <p className="mt-1 text-xs text-muted-foreground tabular-nums">{cost}</p>;
  const ghost = "-ml-2.5 h-7";
  switch (r.status) {
    case "open":
      return (
        <>
          <p className="mt-1 text-muted-foreground">Waiting for an agent connected with tract mcp.</p>
          {runner && (
            <Button size="sm" variant="ghost" className={ghost} onClick={on.run}>
              Run with {runner}
            </Button>
          )}
        </>
      );
    case "running":
      return (
        <>
          <Steps steps={r.steps.length ? r.steps : ["Starting"]} live />
          <Button size="sm" variant="ghost" className={ghost} onClick={on.stop}>
            <CircleStop /> Stop
          </Button>
        </>
      );
    case "done":
      return (
        <>
          <p className="mt-1 max-w-[65ch] whitespace-pre-wrap text-foreground">{r.response.replace(/^Proposed on branch [a-z0-9-]+:\s*/, "")}</p>
          <Steps steps={r.steps} live={false} />
          {costLine}
        </>
      );
    case "failed":
      return (
        <>
          <p className="mt-1 text-destructive">{r.response}</p>
          {costLine}
          <Button size="sm" variant="ghost" className={ghost} onClick={on.retry}>
            <RotateCw /> Try again
          </Button>
        </>
      );
  }
}

// The turns, oldest first: what was asked (and about which cards), then the answer.
export function Conversation({ requests, nodes, runner, onChanged, onError }: { requests: AgentRequest[]; nodes: ArchNode[]; runner: string | null; onChanged: () => void; onError: (m: string) => void }) {
  if (requests.length === 0) return null;
  const fail = (e: unknown) => onError(messageOf(e));
  return (
    <ol className="space-y-5" aria-label="Conversation">
      {[...requests].reverse().map((r) => {
        // Card names only: an id with no card (copy, a deleted card) never shows as text.
        const on = r.selection.flatMap((id) => nodes.find((n) => n.id === id)?.label ?? []);
        const acts: TurnActions = {
          run: () => void api.runRequest(r.id).then(onChanged, fail),
          retry: () => void api.request(r.product, r.selection, r.instruction, r.asked).then(onChanged, fail),
          stop: () => void api.cancelRequest(r.id).then(onChanged, fail),
        };
        return (
          <li key={r.id} className="space-y-2">
            <div className="ml-8 rounded-item bg-muted px-3 py-2 text-sm text-foreground">
              {on.length > 0 && <p className="mb-1 truncate text-xs text-muted-foreground">On {on.join(", ")}</p>}
              <p className="whitespace-pre-wrap">{r.asked}</p>
            </div>
            <div className="text-sm">
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{r.agent || "Agent"}</span>
                <span className="tabular-nums">{ago(r.createdAt)}</span>
              </p>
              <Answer r={r} runner={runner} on={acts} />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

// The box to ask Claude about what's selected. Enter sends, Shift+Enter is a new line; while
// Claude works, another ask queues behind it.
export function AskBox({ placeholder, working, onAsk }: { placeholder: string; working: boolean; onAsk: (text: string) => Promise<void> }) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const send = () => {
    const t = text.trim();
    if (!t || sending) return;
    setSending(true);
    void onAsk(t)
      .then(() => setText(""))
      .finally(() => setSending(false));
  };
  return (
    <form
      className="border-t border-border p-3"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <div className="overflow-hidden rounded-[16px] bg-background ring-1 ring-border focus-within:ring-selection">
        <textarea
          id={ASK_BOX}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.shiftKey) return;
            e.preventDefault();
            send();
          }}
          rows={2}
          placeholder={placeholder}
          aria-label="Ask Claude"
          className="block w-full resize-none bg-transparent px-3.5 pt-3 text-[13px] text-foreground outline-none placeholder:text-muted-foreground"
        />
        <div className="flex items-center gap-2 border-t border-border px-2 py-1.5">
          <span className="text-[11px] text-muted-foreground">{working ? "Claude is working · ↵ queues another" : "↵ to send · ⇧↵ new line"}</span>
          <Button type="submit" size="icon" disabled={!text.trim() || sending} className="ml-auto size-7" aria-label="Send">
            <ArrowUp />
          </Button>
        </div>
      </div>
    </form>
  );
}
