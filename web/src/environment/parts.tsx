// What every pane form shares: the props it's given, the marks, the tick and a value changed in place.

import { Pencil } from "lucide-react";
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { cn } from "@/lib/utils";
import { valueOf, type Row } from "./data.ts";
import { value } from "./words.ts";

export type How = "toggle" | "range";
export interface FormProps {
  // The kind of thing these are.
  kind: string;
  rows: Row[];
  // Ticked, for acting on several at once.
  ticked: ReadonlySet<string>;
  tick: (at: string, how: How) => void;
  // The one the other panes are narrowed to.
  focus: string | null;
  // Pressing a row: narrows the other panes to it, or opens it when there's nothing to narrow.
  press: (r: Row) => void;
  // Its whole record, beside the panes.
  open: (r: Row) => void;
  edit: (r: Row, field: string, value: string) => void;
  business: (space: string) => string;
  // Rows come from several businesses, so each says whose it is.
  many: boolean;
  // Narrows this pane by a value of a field, or lets that go.
  only: (field: string, value: string | null) => void;
  // How it's sorted, and grouped.
  by: string;
  up: boolean;
  sort: (by: string) => void;
  group: string;
  // The months being planned, when the pane lays them out.
  span?: string;
  // Lets the channel and the rest of a system pane know what's in it.
  wide: boolean;
}

export const FOCUS_RING = "outline-none focus-visible:ring-2 focus-visible:ring-ring/60";
const TONE: Record<string, string> = { good: "bg-success", bad: "bg-destructive", wait: "bg-warning", quiet: "bg-(--frame-line)" };
export const Dot = ({ tone }: { tone: string }) => <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", TONE[tone] ?? "bg-(--frame-line)")} />;
export const StateWord = ({ r }: { r: Row }) => (r.state ? <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground"><Dot tone={r.state.tone} /><span className="truncate">{r.state.label}</span></span> : null);
export const shown = (v: Row["values"][number] | undefined): string => value(v);

// An objective's words, money, day, measure and place in line can be changed where they're shown. An aim
// is changed with its own act.
export const editable = (r: Row, field: string): boolean => /\/goal\/(?!aim-)[^/]+$/.test(r.at) && ["name", "money", "due", "measure", "order"].includes(field);

const how = (e: MouseEvent | KeyboardEvent): How => (e.shiftKey ? "range" : "toggle");

// Out of the way until it's wanted: under the pointer, once anything is ticked, and on a touch screen.
export function Tick({ r, ticked, tick, className }: { r: Row; ticked: ReadonlySet<string>; tick: FormProps["tick"]; className?: string }) {
  return (
    <span className={cn("flex shrink-0 items-center justify-center pointer-coarse:size-9", !ticked.size && "opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 pointer-coarse:opacity-100", className)}>
      <input type="checkbox" tabIndex={-1} aria-label={`Pick ${r.name}`} checked={ticked.has(r.at)} onClick={(e) => (e.stopPropagation(), tick(r.at, how(e)))} onChange={() => undefined} className="size-3.5 accent-[var(--selection)]" />
    </span>
  );
}

export function Cell({ r, field, label, edit, press, children, className }: { r: Row; field: string; label: string; edit: FormProps["edit"]; press?: () => void; children?: React.ReactNode; className?: string }) {
  const raw = field === "name" ? r.name : valueOf(r, field);
  const words = field === "name" ? r.name : shown(r.values.find((v) => v.id === field));
  const [editing, setEditing] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (editing) box.current?.select();
  }, [editing]);
  if (!editable(r, field)) return <span className={cn("block truncate", field === "name" && "whitespace-normal", className)}>{children ?? words}</span>;
  const done = (keep: boolean) => {
    setEditing(false);
    const next = box.current?.value.trim() ?? "";
    if (keep && next !== String(raw ?? "")) edit(r, field, next);
  };
  if (editing)
    return (
      <input
        ref={box}
        type={field === "due" ? "date" : field === "money" || field === "order" ? "number" : "text"}
        defaultValue={String(raw ?? "")}
        aria-label={`${label} of ${r.name}`}
        onClick={(e) => e.stopPropagation()}
        onBlur={() => done(true)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") done(true);
          if (e.key === "Escape") {
            e.preventDefault();
            done(false);
          }
        }}
        className="w-full min-w-0 rounded-item bg-surface px-1.5 py-0.5 text-sm ring-2 ring-selection/50 outline-none"
      />
    );
  // The name is pressed like the rest of its row; its words are changed with the pencil, or `e`.
  if (field === "name")
    return (
      <span className={cn("group/name flex min-w-0 items-start gap-1", className)}>
        <button type="button" tabIndex={-1} onClick={(e) => (e.stopPropagation(), press?.())} className={cn("min-w-0 rounded-item text-left", FOCUS_RING)}>{children ?? words}</button>
        <button type="button" data-edit tabIndex={-1} aria-label={`Change words of ${r.name}`} onClick={(e) => (e.stopPropagation(), setEditing(true))} className={cn("shrink-0 rounded-item p-0.5 text-muted-foreground opacity-0 group-hover/name:opacity-100 hover:text-foreground focus-visible:opacity-100 pointer-coarse:hidden", FOCUS_RING)}><Pencil className="size-3" /></button>
      </span>
    );
  return (
    <button type="button" data-edit tabIndex={-1} aria-label={words ? `Change ${label.toLowerCase()} of ${r.name}` : `Add ${label.toLowerCase()} to ${r.name}`} onClick={(e) => (e.stopPropagation(), setEditing(true))} className={cn("min-w-0 truncate rounded-item text-left hover:underline hover:decoration-border hover:underline-offset-4", !words && "text-muted-foreground", FOCUS_RING, className)}>
      {children ?? (words || `Add ${label.toLowerCase()}`)}
    </button>
  );
}
