// The small pieces of a product's view: writing a note in place, the add buttons, the
// empty board, and the loading shape.

import { Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { AgentRequest, AssetKind } from "@core/types.ts";
import { CopyLine } from "@/components/patterns/CopyLine";
import { EmptyState } from "@/components/patterns/EmptyState";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { KIND_LABEL } from "../story/AssetPanel";
import { COLUMNS, DRAFT_BOARD } from "../story/plain";

// Writing a sticky note right on the canvas: it saves as you pause and when you leave it.
export function NoteEditor({ text, onSave, onDone }: { text: string; onSave: (text: string) => void; onDone: () => void }) {
  const [value, setValue] = useState(text);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <textarea
      autoFocus
      aria-label="The note"
      value={value}
      placeholder="Write a note"
      className="field-sizing-content block min-h-20 w-full resize-none rounded-item bg-warning/15 px-3.5 py-3 text-sm text-foreground ring-2 ring-foreground outline-none placeholder:text-muted-foreground"
      onChange={(e) => {
        const v = e.target.value;
        setValue(v);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => onSave(v), 600);
      }}
      onBlur={() => {
        window.clearTimeout(timer.current);
        onSave(value);
        onDone();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" || (e.key === "Enter" && (e.metaKey || e.ctrlKey))) e.currentTarget.blur();
      }}
    />
  );
}

// A card edited where it sits: its name, then its one line. Enter (or leaving) saves; Esc keeps
// what was there.
export function CardEditor({ label, line, onSave, onDone }: { label: string; line: string; onSave: (label: string, line: string) => void; onDone: () => void }) {
  const [name, setName] = useState(label);
  const [about, setAbout] = useState(line);
  const box = useRef<HTMLDivElement>(null);
  const cancelled = useRef(false);
  const done = () => {
    if (!cancelled.current && name.trim() && (name.trim() !== label || about.trim() !== line)) onSave(name.trim(), about.trim());
    onDone();
  };
  return (
    <div
      ref={box}
      className="space-y-1 rounded-[14px] bg-background p-3 shadow-card ring-2 ring-selection"
      onBlur={(e) => {
        if (!box.current?.contains(e.relatedTarget as Node)) done();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          cancelled.current = true;
          (e.target as HTMLElement).blur();
        }
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          (e.target as HTMLElement).blur();
        }
      }}
    >
      <input autoFocus aria-label="Card name" value={name} onChange={(e) => setName(e.target.value)} onFocus={(e) => e.currentTarget.select()} className="block w-full bg-transparent text-sm font-medium text-foreground outline-none" />
      <input aria-label="One line about it" value={about} placeholder="One line about it" onChange={(e) => setAbout(e.target.value)} className="block w-full bg-transparent text-xs text-muted-foreground outline-none placeholder:text-muted-foreground/60" />
    </div>
  );
}

export function AddCopy({ kinds, onAdd }: { kinds: AssetKind[]; onAdd: (k: AssetKind) => void }) {
  return (
    <Menu>
      <MenuTrigger render={<Button variant="ghost" size="sm" className="-ml-1" />}>
        <Plus aria-hidden="true" /> Add copy
      </MenuTrigger>
      <MenuContent>
        {kinds.map((k) => (
          <MenuItem key={k} onClick={() => onAdd(k)}>
            {KIND_LABEL[k]}
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  );
}

export function AddButton({ column, onAdd }: { column: string; onAdd: () => void }) {
  return (
    <Button variant="ghost" size="sm" className="-ml-1" aria-label={`Add to ${column}`} onClick={onAdd}>
      <Plus aria-hidden="true" /> Add
    </Button>
  );
}

// Claude drafting this board right now: the draft it was asked for, or whatever runs about
// the whole product while the board is still empty (right after Start).
export const draftingRequest = (requests: AgentRequest[]): AgentRequest | null =>
  requests.find((r) => ((r.status === "open" || r.status === "running") && r.instruction.trim() === DRAFT_BOARD.trim()) || (r.status === "running" && r.selection.length === 0)) ?? null;

// Where a board usually starts, as three cards you can place in one click and rename.
const STARTERS: { kind: "audience" | "surface" | "conversion"; label: string; at: [number, number] }[] = [
  { kind: "audience", label: "Who you sell to", at: [0, 0] },
  { kind: "surface", label: "Where they find you", at: [330, 0] },
  { kind: "conversion", label: "What they pay", at: [660, 0] },
];

// No agent can pick up an ask yet: the one thing to type to connect one, to copy.
export const DRAFT_COMMAND = "/mcp__tract__start";

export function EmptyBoard({ product, runner, requests, onReload, onAdd }: { product: string; runner: string | null; requests: AgentRequest[]; onReload: () => void; onAdd?: (starter?: { kind: "audience" | "surface" | "conversion"; label: string; at: [number, number] }) => void }) {
  const [state, setState] = useState<{ s: "idle" } | { s: "asking" } | { s: "cancelling" } | { s: "error"; message: string }>({ s: "idle" });
  const drafting = draftingRequest(requests);
  const draft = () => {
    setState({ s: "asking" });
    // Filing it starts Claude when it's installed; otherwise it waits for an agent on tract mcp.
    api.request(product, [], DRAFT_BOARD, "Draft from the code").then(
      () => {
        setState({ s: "idle" });
        onReload();
      },
      (e: Error) => setState({ s: "error", message: e.message }),
    );
  };
  // Withdraw the ask: your own request, taken back. The board stays as it is.
  const cancel = (id: number) => {
    setState({ s: "cancelling" });
    api.cancelRequest(id).then(
      () => {
        setState({ s: "idle" });
        onReload();
      },
      (e: Error) => setState({ s: "error", message: e.message }),
    );
  };
  // Claude is on it (or about to be): say what it's doing, and offer to stop it.
  if (drafting && (drafting.status === "running" || runner)) {
    const step = drafting.progress || drafting.steps.at(-1) || "";
    const line = drafting.status === "running" ? (step ? `Claude is reading your code · ${step}` : "Claude is reading your code. Its board shows up here.") : "Claude is starting to read your code. Its board shows up here.";
    return (
      <div className="flex h-full min-h-40 flex-col items-center justify-center gap-3 p-6 text-center">
        <p role="status" aria-live="polite" className="max-w-[65ch] text-sm text-muted-foreground">
          {line}
        </p>
        <Button size="sm" variant="ghost" disabled={state.s === "cancelling"} onClick={() => cancel(drafting.id)}>
          Stop
        </Button>
      </div>
    );
  }
  // Waiting for an agent with none connected: the board stays yours to start, and it says the one
  // thing that gets the draft going, with Cancel to take the ask back.
  const waiting = drafting && drafting.status === "open" ? drafting : null;
  return (
    <div className="flex flex-col items-center">
      {waiting ? (
        <div className="w-full px-4">
          <section aria-label="Waiting for an agent" className="mx-auto mb-2 max-w-md space-y-2.5 rounded-panel bg-background p-4 text-left shadow-card ring-1 ring-border/60">
            <p role="status" aria-live="polite" className="text-sm text-foreground">
              Claude will draft your board once an agent picks this up. No agent is connected yet.
            </p>
            <p className="text-xs text-muted-foreground">In Claude Code, inside this repo, type:</p>
            <CopyLine text={DRAFT_COMMAND} label="The command that drafts the board" />
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <p className="text-xs text-muted-foreground">
                Another agent? <code className="font-mono">tract connect</code> says what to paste.
              </p>
              <Button size="sm" variant="ghost" className="-mr-2" disabled={state.s === "cancelling"} onClick={() => cancel(waiting.id)}>
                {state.s === "cancelling" ? "Cancelling…" : "Cancel"}
              </Button>
            </div>
          </section>
        </div>
      ) : (
        <EmptyState
          title={runner ? "Claude reads the repo and lays out who buys, where they find you, and what you charge. Or start with one card." : "Claude drafts it from your code once an agent picks it up (in Claude Code, /mcp__tract__start). Or start with one card."}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button disabled={state.s === "asking"} onClick={draft}>
                {state.s === "asking" ? "Asking Claude…" : "Draft from the code"}
              </Button>
              {onAdd && (
                <Button variant="outline" onClick={() => onAdd()}>
                  Add the first card
                </Button>
              )}
            </div>
          }
        />
      )}
      {waiting && onAdd && (
        <div className="flex justify-center p-3">
          <Button variant="outline" onClick={() => onAdd()}>
            Add the first card
          </Button>
        </div>
      )}
      {onAdd && (
        <div className={cn("mx-auto flex max-w-xl flex-wrap justify-center gap-2 px-6", !waiting && "-mt-2")}>
          <span className="w-full text-center text-xs text-muted-foreground">Or start from one of these:</span>
          {STARTERS.map((st) => (
            <button key={st.label} type="button" onClick={() => onAdd(st)} className="rounded-[14px] border border-dashed border-(--frame-line) bg-background/60 px-3.5 py-2.5 text-sm text-muted-foreground outline-none hover:border-solid hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection">
              {st.label}
            </button>
          ))}
        </div>
      )}
      {state.s === "error" && (
        <p role="alert" className="px-6 py-4 text-center text-sm text-destructive">
          {state.message}
        </p>
      )}
    </div>
  );
}

// The page's shape while the workspace loads: the canvas with a few cards in their lanes, the
// product menu and bet top left, and the bar at the foot. No side panel: the editor opens
// beside a card. Below 1024px it's the stacked lists.
export function ProductViewSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading the product" className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="hidden min-h-0 flex-1 lg:block">
        <div className="canvas-fill absolute inset-0" />
        <div className="absolute top-3 left-3 w-[min(560px,calc(100%-2rem))] space-y-2 px-4 pt-2">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-5 w-full" />
        </div>
        <div className="absolute inset-x-0 top-40 flex justify-center gap-[72px] px-8">
          {COLUMNS.map((c, col) => (
            <div key={c.title} className="w-[260px] space-y-3.5">
              {[0, 1, 2].slice(0, 3 - (col % 2)).map((i) => (
                <Skeleton key={i} className="h-20 w-full rounded-panel" />
              ))}
            </div>
          ))}
        </div>
        <div className="absolute bottom-4 left-1/2 flex w-[min(760px,calc(100%-2rem))] -translate-x-1/2 items-center gap-1 rounded-panel bg-background p-1 ring-1 ring-border">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="size-8 rounded-tile" />
          ))}
          <Skeleton className="mx-1 h-5 w-px" />
          <Skeleton className="h-4 flex-1" />
          <Skeleton className="h-8 w-24 rounded-tile" />
        </div>
      </div>
      <div className="space-y-6 p-4 lg:hidden">
        <Skeleton className="h-16 w-full rounded-panel" />
        <Skeleton className="h-5 w-3/4" />
        {COLUMNS.map((c) => (
          <div key={c.title} className="space-y-2">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-20 w-full rounded-panel" />
          </div>
        ))}
      </div>
    </div>
  );
}
