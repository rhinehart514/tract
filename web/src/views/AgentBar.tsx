// Ask an agent. gtm has no model inside: the request waits here until an agent
// connected over MCP picks it up (get_agent_requests), answers on a branch, and
// resolves it. Agents never touch production.

import { ArrowUp, Bot, Check, GitBranch, X } from "lucide-react";
import { useState } from "react";
import type { AgentRequest } from "@core/types.ts";
import { Button } from "@/components/ui/button";
import { ago, api } from "@/lib/api";
import { cn } from "@/lib/utils";

export function AgentBar({
  product,
  branch,
  runner,
  selection,
  selectionLabel,
  requests,
  onFiled,
  onOpenBranch,
}: {
  product: string;
  branch: string;
  runner: string | null;
  selection: string[];
  selectionLabel: string;
  requests: AgentRequest[];
  onFiled: () => void;
  onOpenBranch: (name: string) => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const waiting = requests.filter((r) => r.status === "open" || r.status === "running");
  const running = requests.find((r) => r.status === "running");
  const recent = requests.slice(0, 6);

  const submit = () => {
    if (!text.trim()) return;
    setBusy(true);
    setError(null);
    api
      .request(product, branch, selection, text)
      .then(() => {
        setText("");
        setOpen(false);
        onFiled();
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(false));
  };

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex flex-col items-center gap-2 px-3">
      {open && recent.length > 0 && (
        <div className="pointer-events-auto w-full max-w-xl rounded-2xl bg-surface p-1.5 shadow-float ring-1 ring-border">
          <div className="flex items-center justify-between px-2.5 py-1 text-sm text-muted-foreground">
            <span>{waiting.length > 0 ? `${waiting.length} waiting for an agent` : "Requests"}</span>
            <Button variant="ghost" size="icon" className="size-7" aria-label="Hide requests" onClick={() => setOpen(false)}>
              <X />
            </Button>
          </div>
          <ul className="max-h-60 overflow-y-auto">
            {recent.map((r) => (
              <RequestRow key={r.id} r={r} onCancel={() => void api.cancelRequest(r.id).then(onFiled)} onOpenBranch={onOpenBranch} />
            ))}
          </ul>
          {waiting.some((r) => r.status === "open") && <p className="px-2.5 pt-1 pb-1.5 text-xs text-muted-foreground">Waiting ones are picked up by any agent connected with gtm mcp.</p>}
        </div>
      )}
      {running && !open && (
        <div className="pointer-events-auto flex max-w-xl items-center gap-2 rounded-full bg-surface py-1 pr-1 pl-3 text-sm shadow-float ring-1 ring-border" aria-live="polite">
          <span className="size-1.5 animate-pulse rounded-full bg-primary" aria-hidden="true" />
          <span className="font-medium text-foreground">{running.agent || "Agent"}</span>
          <span className="truncate text-muted-foreground">{running.progress || "Working"}…</span>
          <Button size="sm" variant="ghost" className="h-7" onClick={() => void api.cancelRequest(running.id).then(onFiled)}>
            Stop
          </Button>
        </div>
      )}
      <form
        className="pointer-events-auto flex w-full max-w-xl items-center gap-2 rounded-full bg-surface py-1.5 pr-1.5 pl-2 shadow-float ring-1 ring-border focus-within:ring-2 focus-within:ring-ring/50"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label={waiting.length ? `${waiting.length} requests waiting` : "Show requests"}
          className={cn("relative grid size-8 shrink-0 place-items-center rounded-full transition-colors duration-150", waiting.length ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground hover:text-foreground")}
        >
          <Bot className="size-4" />
          {waiting.length > 0 && <span className="absolute -top-0.5 -right-0.5 size-2.5 animate-pulse rounded-full bg-primary ring-2 ring-surface" />}
        </button>
        <span className="hidden shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground sm:inline">{selectionLabel}</span>
        <input
          id="agent-ask"
          aria-label="Ask an agent"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={runner ? "Ask an agent to change the map…" : "Ask an agent… (answered by any agent on gtm mcp)"}
          className="h-8 min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
        />
        <Button type="submit" size="icon" className="size-8" aria-label="Send to agents" disabled={busy || !text.trim()}>
          <ArrowUp />
        </Button>
      </form>
      {error && <p role="alert" className="pointer-events-auto rounded-full bg-surface px-3 py-1 text-sm text-destructive shadow-tile ring-1 ring-border">{error}</p>}
    </div>
  );
}

function RequestRow({ r, onCancel, onOpenBranch }: { r: AgentRequest; onCancel: () => void; onOpenBranch: (name: string) => void }) {
  const branch = /branch ([a-z0-9-]+)/.exec(r.response)?.[1];
  return (
    <li className="flex items-start gap-2.5 rounded-xl px-2.5 py-2 text-sm">
      <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full", r.status === "done" ? "bg-success/15 text-success" : r.status === "failed" ? "bg-destructive/15 text-destructive" : "bg-muted")}>
        {r.status === "done" ? <Check className="size-3" /> : r.status === "failed" ? <X className="size-3" /> : <span className="size-1.5 animate-pulse rounded-full bg-primary" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-foreground">{r.instruction}</span>
        <span className={cn("block truncate", r.status === "failed" ? "text-destructive" : "text-muted-foreground")}>
          {r.status === "done" || r.status === "failed" ? r.response : r.status === "running" ? `${r.agent} · ${r.progress || "working"}…` : `Waiting · ${r.selection.length ? `${r.selection.length} selected · ` : ""}${ago(r.createdAt)}`}
        </span>
      </span>
      {r.status !== "done" ? (
        <Button variant="ghost" size="sm" onClick={onCancel}>
          {r.status === "running" ? "Stop" : r.status === "failed" ? "Clear" : "Cancel"}
        </Button>
      ) : (
        branch && (
          <Button variant="ghost" size="sm" onClick={() => onOpenBranch(branch)}>
            <GitBranch /> Open
          </Button>
        )
      )}
    </li>
  );
}
