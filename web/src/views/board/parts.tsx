// The small pieces of a product's view: writing a note or a card in place, the add buttons, the
// empty board, and the loading shape.

import { Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { AgentRequest, AssetKind, NodeKind } from "@core/types.ts";
import { EmptyState } from "@/components/patterns/EmptyState";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { api } from "@/lib/api";
import { messageOf } from "@/lib/utils";
import { KIND_LABEL } from "../story/AssetPanel";
import { DRAFT_BOARD } from "../story/plain";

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

// A card edited where it sits: its name, then its one line. Enter (or leaving) saves; Esc keeps what was there.
export function CardEditor({ label, line, onSave, onDone }: { label: string; line: string; onSave: (label: string, line: string) => void; onDone: () => void }) {
  const [name, setName] = useState(label);
  const [about, setAbout] = useState(line);
  const box = useRef<HTMLDivElement>(null);
  const cancelled = useRef(false);
  const done = () => {
    const changed = name.trim() !== label || about.trim() !== line;
    if (!cancelled.current && name.trim() && changed) onSave(name.trim(), about.trim());
    onDone();
  };
  return (
    <div
      ref={box}
      className="space-y-1 rounded-[14px] bg-background p-3 shadow-card ring-2 ring-selection"
      onBlur={(e) => {
        if (!(e.relatedTarget instanceof Node && box.current?.contains(e.relatedTarget))) done();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") cancelled.current = true;
        if (e.key !== "Escape" && (e.key !== "Enter" || e.shiftKey)) return;
        e.preventDefault();
        if (e.target instanceof HTMLElement) e.target.blur();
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

// Where a board usually starts, as three cards you can place in one click and rename.
export type Starter = { kind: NodeKind; label: string; at: [number, number] };
const STARTERS: Starter[] = [
  { kind: "audience", label: "Who you sell to", at: [0, 0] },
  { kind: "surface", label: "Where they find you", at: [330, 0] },
  { kind: "conversion", label: "What they pay", at: [660, 0] },
];

// Claude drafting this board right now: the draft it was asked for, or whatever runs about the
// whole product while the board is still empty (right after Start).
const drafting = (requests: AgentRequest[]): AgentRequest | null => requests.find((r) => ((r.status === "open" || r.status === "running") && r.instruction.trim() === DRAFT_BOARD.trim()) || (r.status === "running" && r.selection.length === 0)) ?? null;

const draftLine = (r: AgentRequest, runner: string | null): string => {
  const step = r.progress || r.steps.at(-1) || "";
  if (r.status === "running") return step ? `Claude is reading your code · ${step}` : "Claude is reading your code. Its board shows up here.";
  return runner ? "Claude is starting to read your code. Its board shows up here." : "Claude will draft your board when it picks this up: in Claude Code inside this repo, type /mcp__tract__start.";
};

export function EmptyBoard({ product, runner, requests, onReload, onAdd }: { product: string; runner: string | null; requests: AgentRequest[]; onReload: () => void; onAdd?: (starter: Starter) => void }) {
  const [state, setState] = useState<{ s: "idle" } | { s: "asking" } | { s: "error"; message: string }>({ s: "idle" });
  const draft = drafting(requests);
  if (draft)
    return (
      <div role="status" aria-live="polite" className="flex h-full min-h-40 flex-col items-center justify-center p-6 text-center">
        <p className="max-w-[65ch] text-sm text-muted-foreground">{draftLine(draft, runner)}</p>
      </div>
    );
  // Filing it starts Claude when it's installed; otherwise it waits for an agent on tract mcp.
  const ask = () => {
    setState({ s: "asking" });
    api.request(product, [], DRAFT_BOARD, "Draft from the code").then(
      () => {
        setState({ s: "idle" });
        onReload();
      },
      (e: unknown) => setState({ s: "error", message: messageOf(e) }),
    );
  };
  return (
    <div>
      <EmptyState
        title={runner ? "Claude reads the repo and lays out who buys, where they find you, and what you charge. Or start with one card." : "Claude drafts it from your code once an agent picks it up (in Claude Code, /mcp__tract__start). Or start with one card."}
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button disabled={state.s === "asking"} onClick={ask}>
              {state.s === "asking" ? "Asking Claude…" : "Draft from the code"}
            </Button>
            {onAdd && (
              <Button variant="outline" onClick={() => onAdd({ kind: "audience", label: "New group of people", at: [0, 0] })}>
                Add the first card
              </Button>
            )}
          </div>
        }
      />
      {onAdd && (
        <div className="mx-auto -mt-2 flex max-w-xl flex-wrap justify-center gap-2 px-6">
          <span className="w-full text-center text-xs text-muted-foreground">Or start from one of these:</span>
          {STARTERS.map((st) => (
            <button key={st.label} type="button" onClick={() => onAdd(st)} className="rounded-[14px] border border-dashed border-(--frame-line) bg-background/60 px-3.5 py-2.5 text-sm text-muted-foreground outline-none hover:border-solid hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection">
              {st.label}
            </button>
          ))}
        </div>
      )}
      {state.s === "error" && (
        <p role="alert" className="px-6 pb-6 text-center text-sm text-destructive">
          {state.message}
        </p>
      )}
    </div>
  );
}

// The page's shape while the workspace loads.
export function ProductViewSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading the product" className="canvas-fill flex min-h-0 flex-1 items-start justify-center gap-[72px] p-10">
      {[3, 2, 3, 2].map((n, col) => (
        <div key={col} className="w-[260px] space-y-3.5">
          {Array.from({ length: n }, (_, i) => (
            <Skeleton key={i} className="h-20 w-full rounded-panel" />
          ))}
        </div>
      ))}
    </div>
  );
}
