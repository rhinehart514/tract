// What opens beside the drawing: the same flow as text, what's waiting at a box, turning it on, and the
// little lists for what comes next and what's on a line. On a phone they come up from the bottom.

import { X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { BOXES, FlowError, readFlow, type BoxKind } from "@core/flow.ts";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { KINDS } from "./looks";
import type { Point } from "./Canvas";

export function Side({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const from = document.activeElement;
    head.current?.focus();
    return () => {
      if (from instanceof HTMLElement && from.isConnected) from.focus();
    };
  }, []);
  return (
    <aside
      aria-label={title}
      onKeyDown={(e) => e.key === "Escape" && !e.defaultPrevented && (e.preventDefault(), onClose())}
      className="absolute z-sheet flex flex-col rounded-panel bg-background shadow-float ring-1 ring-border max-md:inset-x-2 max-md:bottom-2 max-md:max-h-[70%] md:top-16 md:right-3 md:bottom-3 md:w-96"
    >
      <header className="flex items-center gap-2 py-2 pr-2 pl-4">
        <h2 ref={head} tabIndex={-1} className="min-w-0 flex-1 truncate text-base font-medium outline-none">
          {title}
        </h2>
        <Button variant="ghost" size="icon" className="size-8 pointer-coarse:size-11" aria-label="Close" onClick={onClose}>
          <X />
        </Button>
      </header>
      <div data-scroll className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-4">
        {children}
      </div>
    </aside>
  );
}

// The drawing as Mermaid, both ways. Text that can't be read yet stays here, with the line that's wrong
// named, and the drawing stays as it last was.
export function AsText({ text, onText }: { text: string; onText: (t: string) => void }) {
  const [draft, setDraft] = useState<{ over: string; value: string } | null>(null);
  // A change made on the canvas replaces whatever was typed here.
  const value = draft?.over === text ? draft.value : text;
  let wrong: { says: string; line: string } | null = null;
  try {
    readFlow(value);
  } catch (e) {
    if (!(e instanceof FlowError)) throw e;
    wrong = { says: e.message, line: e.line ? (value.split("\n")[e.line - 1]?.trim() ?? "") : "" };
  }
  const type = (next: string) => {
    let ok = true;
    try {
      readFlow(next);
    } catch {
      ok = false;
    }
    setDraft({ over: ok ? next : text, value: next });
    if (ok) onText(next);
  };
  return (
    <div className="flex h-full min-h-64 flex-col gap-2">
      <textarea
        aria-label="Drawing text"
        aria-invalid={wrong !== null}
        aria-describedby="as-text-says"
        spellCheck={false}
        autoCapitalize="off"
        value={value}
        onChange={(e) => type(e.target.value)}
        className="min-h-48 flex-1 resize-none rounded-tile bg-surface p-3 font-mono text-xs leading-relaxed whitespace-pre ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:text-base"
      />
      <div id="as-text-says" aria-live="polite" className="text-xs">
        {wrong ? (
          <>
            <p className="font-medium text-destructive">{wrong.says}</p>
            {wrong.line && <code className="block truncate font-mono text-muted-foreground">{wrong.line}</code>}
          </>
        ) : (
          <p className="text-muted-foreground">Type here or move boxes: they're the same thing.</p>
        )}
      </div>
      <Button variant="secondary" size="sm" className="self-start pointer-coarse:min-h-11" onClick={() => void navigator.clipboard.writeText(value).catch(() => undefined)}>
        Copy
      </Button>
    </div>
  );
}

export interface Choice {
  id: string;
  label: string;
  says?: string;
  dot?: string;
  run: () => void;
}
// A short list at a point. Arrows move, Escape or a press elsewhere closes it.
export function Picker({ at, label, choices, onClose, children }: { at: Point; label: string; choices: Choice[]; onClose: () => void; children?: ReactNode }) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const from = document.activeElement;
    list.current?.querySelector<HTMLElement>("input,button")?.focus();
    return () => {
      if (from instanceof HTMLElement && from.isConnected) from.focus();
    };
  }, []);
  const room = { w: window.innerWidth, h: window.innerHeight };
  const top = Math.max(8, Math.min(at.y, room.h - 380));
  return (
    <>
      <div aria-hidden="true" className="absolute inset-0 z-popover" onPointerDown={onClose} />
      <div
        ref={list}
        role="dialog"
        aria-label={label}
        data-scroll
        style={{ left: Math.max(8, Math.min(at.x - 20, room.w - 248)), top }}
        onKeyDown={(e) => {
          if (e.key === "Escape") return (e.preventDefault(), onClose());
          if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
          e.preventDefault();
          const all = [...(list.current?.querySelectorAll<HTMLElement>("input,button") ?? [])];
          const i = all.indexOf(document.activeElement as HTMLElement);
          all[(i + (e.key === "ArrowDown" ? 1 : all.length - 1)) % all.length]?.focus();
        }}
        className="fixed z-popover max-h-[22rem] w-60 overflow-y-auto rounded-tile bg-background p-1 text-sm shadow-float ring-1 ring-border"
      >
        {children}
        {choices.map((c) => (
          <button key={c.id} type="button" onClick={c.run} className="flex w-full items-center gap-2.5 rounded-item px-2.5 py-1.5 text-left outline-none hover:bg-muted focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:min-h-11">
            {c.dot && <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", c.dot)} />}
            <span className="min-w-0">
              <span className="block truncate font-medium">{c.label}</span>
              {c.says && <span className="block text-xs text-muted-foreground">{c.says}</span>}
            </span>
          </button>
        ))}
      </div>
    </>
  );
}
export const kindChoices = (run: (kind: BoxKind) => void): Choice[] => (Object.keys(BOXES) as BoxKind[]).map((k) => ({ id: k, label: KINDS[k].says, says: BOXES[k], dot: KINDS[k].dot, run: () => run(k) }));

export interface Limits {
  a_day: number;
  spend: number;
  until: string;
}
export function LimitsForm({ start, busy, onSend }: { start: Limits; busy: boolean; onSend: (l: Limits) => void }) {
  const [v, setV] = useState({ a_day: String(start.a_day), spend: String(start.spend), until: start.until });
  const input = "h-9 w-full rounded-tile bg-surface px-3 text-sm ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:h-11 pointer-coarse:text-base";
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSend({ a_day: Number(v.a_day), spend: Number(v.spend), until: v.until });
      }}
    >
      <label className="block space-y-1 text-sm">
        <span className="text-muted-foreground">Most things in a day</span>
        <input type="number" min={1} max={500} step={1} required value={v.a_day} onChange={(e) => setV({ ...v, a_day: e.target.value })} className={input} />
      </label>
      <label className="block space-y-1 text-sm">
        <span className="text-muted-foreground">Most it may spend, in dollars</span>
        <input type="number" min={0} step="any" required value={v.spend} onChange={(e) => setV({ ...v, spend: e.target.value })} className={input} />
      </label>
      <label className="block space-y-1 text-sm">
        <span className="text-muted-foreground">Last day</span>
        <input type="date" required value={v.until} onChange={(e) => setV({ ...v, until: e.target.value })} className={input} />
      </label>
      <Button type="submit" variant="secondary" aria-disabled={busy} className="pointer-coarse:min-h-11">
        Read what you're saying yes to
      </Button>
    </form>
  );
}
