// A pane of one kind of record: read with its own conditions and whatever is picked in another pane,
// drawn in the form asked for. What a drawing narrows stays inside the pane and says so.

import { X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { paneKind } from "@core/panes.ts";
import type { Surface } from "@core/workspace.ts";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { note } from "@/lab/shell/ctx";
import { useBusinesses } from "@/lab/shell/data";
import { editGoal, run, useRows, valueOf, type Row } from "./data.ts";
import { Doc, Side, Steps, Table, Time } from "./forms.tsx";
import { Instruments } from "./instruments.tsx";
import { AddRecord, useOwnKinds } from "./records.tsx";
import { Shares, StartShare } from "./Shares.tsx";
import { FOCUS_RING, type FormProps, type How } from "./parts.tsx";
import { daysFrom, isDay } from "./words.ts";

export interface Focus {
  pane: string;
  at: string;
  name: string;
  space: string;
}
export interface Ticked {
  pane: string;
  kind: string;
  rows: ReadonlyMap<string, Row>;
}

const FORM = { table: Table, side: Side, bets: Side, steps: Steps, timeline: Time, document: Doc } as const;

const dueWeek = (r: Row): string => {
  const d = valueOf(r, "due");
  if (!isDay(d)) return "";
  const n = daysFrom(d);
  return n < 0 ? "late" : n >= 56 ? "later" : `w${Math.floor(n / 7)}`;
};
const fieldOf = (r: Row, f: string): string => (f === "business" ? r.space : f === "state" ? (r.state?.id ?? "") : f === "due-week" ? dueWeek(r) : f === "replied" || f === "paid" ? (r.data[f] ? "yes" : "") : String(valueOf(r, f) ?? ""));
const sorted = (rows: Row[], by: string, up: boolean): Row[] => {
  if (!by) return rows;
  const of = (r: Row) => (by === "name" ? r.name : by === "business" ? r.space : by === "state" ? (r.state?.label ?? "") : (valueOf(r, by) ?? ""));
  return [...rows].sort((a, b) => {
    const [x, y] = [of(a), of(b)];
    if (x === "" || y === "") return x === y ? 0 : x === "" ? 1 : -1;
    const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
    return up ? c : -c;
  });
};

export interface KindBodyProps {
  surface: Surface;
  // The business the environment is of, or "*".
  space: string;
  focus: Focus | null;
  setFocus: (f: Focus | null) => void;
  ticked: Ticked | null;
  setTicked: (t: Ticked | null) => void;
  open: (r: Row, rows: Row[]) => void;
  business: (s: string) => string;
  change: (patch: Record<string, unknown>) => void;
  report: (id: string, n: { total: number; shown: number; narrowed: boolean }) => void;
  // There's more than one pane, so pressing a row has something to narrow.
  alone: boolean;
  wide: boolean;
  adds: string | null;
}

export function KindBody({ surface: s, space, focus, setFocus, ticked, setTicked, open, business, change, report, alone, wide, adds }: KindBodyProps) {
  const look = s.look as NonNullable<Surface["look"]>;
  const kind = look.kind;
  const at = look.space ?? space;
  // Narrowed by what's focused elsewhere, unless this pane was told to show all of it anyway.
  const [free, setFree] = useState("");
  const of = focus && focus.pane !== s.id && free !== focus.at ? focus.at : null;
  const { rows, total, stale, error, retry } = useRows({ kind, space: at, ...(look.where ? { where: look.where } : {}), ...(look.text ? { text: look.text } : {}), ...(look.order ? { order: look.order } : {}), of });
  const [only, setOnly] = useState<Record<string, string>>({});
  // Nobody answered isn't nobody there: how many are on record but filtered out by having to have replied.
  const chasing = kind === "person" && !of && rows?.length === 0 && Boolean(look.where?.some((w) => w.field === "replied" && w.not === undefined));
  const others = useRows(chasing ? { kind, space: at } : null).rows?.length ?? 0;
  const by = look.order?.by ?? "";
  const up = look.order?.up ?? true;
  const list = useMemo(() => {
    let out = rows ?? [];
    for (const [f, v] of Object.entries(only)) out = out.filter((r) => fieldOf(r, f) === v);
    return sorted(out, by, up);
  }, [rows, only, by, up]);
  const many = at === "*" && new Set(list.map((r) => r.space)).size > 1;
  useEffect(() => {
    // One that couldn't be read has answered too: nothing waits on it.
    if (rows || error) report(s.id, { total, shown: list.length + Math.max(0, total - (rows?.length ?? 0)), narrowed: of !== null });
  }, [report, s.id, rows, error, total, list.length, of]);

  const [anchor, setAnchor] = useState("");
  const mine = ticked?.pane === s.id ? ticked.rows : null;
  const tick = (id: string, how: How) => {
    const next = new Map(mine ?? []);
    const from = how === "range" ? list.findIndex((r) => r.at === anchor) : -1;
    const to = list.findIndex((r) => r.at === id);
    if (to < 0) return;
    if (from >= 0) for (const r of list.slice(Math.min(from, to), Math.max(from, to) + 1)) next.set(r.at, r);
    else if (next.has(id)) next.delete(id);
    else next.set(id, list[to] as Row);
    if (how !== "range") setAnchor(id);
    setTicked(next.size ? { pane: s.id, kind, rows: next } : null);
  };
  const focused = focus?.pane === s.id ? focus.at : null;
  const props: FormProps = {
    kind,
    rows: list,
    ticked: useMemo(() => new Set(mine?.keys() ?? []), [mine]),
    tick,
    focus: focused,
    press: (r) => {
      if (alone) return open(r, list);
      setFocus(focused === r.at ? null : { pane: s.id, at: r.at, name: r.name, space: r.space });
    },
    open: (r) => open(r, list),
    edit: (r, field, value) => void editGoal(r, field, value),
    business,
    many,
    only: (field, value) => setOnly((o) => (value === null || o[field] === value ? Object.fromEntries(Object.entries(o).filter(([k]) => k !== field)) : { ...o, [field]: value })),
    by,
    up,
    sort: (next) => change({ look: { order: { by: next, up: by === next ? !up : next !== "money" && next !== "amount" } } }),
    group: look.group ?? "",
    ...(s.span ? { span: s.span } : {}),
    wide,
  };
  const Form = kind === "share" && (!s.as || s.as === "rows") ? Shares : (FORM[s.as as keyof typeof FORM] ?? Instruments);
  const kept = useOwnKinds(at).find((k) => k.id === kind);
  const words = paneKind(kind)?.label.toLowerCase() ?? kept?.many.toLowerCase() ?? "records";
  const chips = Object.entries(only);
  const label = (f: string, v: string) => (f === "business" ? business(v) : f === "due-week" ? (v === "late" ? "Late" : v === "later" ? "Due later" : v === "w0" ? "Due this week" : `Due in ${v.slice(1)} weeks`) : f === "replied" || f === "paid" ? f : f === "way" ? (v === "in" ? "Came in" : v === "out" ? "Spent" : "Limits") : (rows?.find((r) => fieldOf(r, f) === v)?.state?.label ?? v));
  return (
    <div className={cn("min-w-0 transition-opacity", stale && rows && "opacity-60")} aria-busy={stale}>
      {chips.length > 0 && (
        <div className="flex flex-wrap gap-1 border-b border-border/70 px-3 py-1.5">
          {chips.map(([f, v]) => (
            <button key={f} type="button" aria-label={`Remove filter ${label(f, v)}`} onClick={() => props.only(f, null)} className={cn("flex items-center gap-1 rounded-item bg-selection/10 px-2 py-0.5 text-xs hover:bg-selection/20", FOCUS_RING)}>{label(f, v)} <X aria-hidden className="size-3" /></button>
          ))}
        </div>
      )}
      {error ? (
        <p className="px-3 py-4 text-sm text-destructive">{error.message} <button type="button" className="underline" onClick={retry}>Try again</button></p>
      ) : !rows ? (
        <p role="status" className="px-3 py-4 text-sm text-muted-foreground">Reading {words}…</p>
      ) : list.length === 0 ? (
        <div className="px-3 py-4 text-sm text-muted-foreground">
          {of ? (
            <p>Nothing on record ties these to “{focus?.name}”. <button type="button" className={cn("rounded-item text-foreground underline underline-offset-4", FOCUS_RING)} onClick={() => setFree(of)}>Show all of them</button></p>
          ) : chips.length ? (
            <p>Nothing fits that. <button type="button" className={cn("rounded-item text-foreground underline underline-offset-4", FOCUS_RING)} onClick={() => setOnly({})}>Show all {rows.length}</button></p>
          ) : chasing ? (
            <p>Nobody has replied yet. {others > 0 && <>{others} {others === 1 ? "person is" : "people are"} on record. <button type="button" className={cn("rounded-item text-foreground underline underline-offset-4", FOCUS_RING)} onClick={() => change({ name: paneKind(kind)?.label ?? s.name, look: { kind, where: (look.where ?? []).filter((w) => w.field !== "replied") } })}>Show {others === 1 ? "them" : "all of them"}</button></>}</p>
          ) : (
            <p>{EMPTY[kind] ?? `No ${words} on record yet.`}</p>
          )}
        </div>
      ) : (
        <Form {...props} />
      )}
      {adds && !of && <AddGoal space={adds} every={at === "*"} />}
      {kind === "share" && !of && rows && <StartShare space={at} taken={rows} business={business} />}
      {kept && !of && <AddRecord def={kept} space={at === "*" ? kept.space : at} />}
    </div>
  );
}

const EMPTY: Record<string, string> = {
  goal: "No objective on record. Type one below: what should be true, by when.",
  money: "No money on record. It shows here when a payment or a cost is recorded.",
  approach: "Nothing is being tried yet. Say “try a cheaper price” in the box below to start one.",
  person: "Nobody on record yet. People show here once they reply or pay.",
  authority: "Nothing may happen without you yet.",
  receipt: "Nothing has been done outside yet.",
  waiting: "Nothing waits on you.",
  work: "No work under way.",
  evidence: "No evidence on record yet.",
  share: "Nothing is shared out yet. Pick an objective and say what its approaches may use.",
  research: "Nothing has been looked into yet. What agents find out shows here, so none of them looks twice.",
};

// New objectives, one or a pasted list of them.
function AddGoal({ space: home, every }: { space: string; every: boolean }) {
  const [words, setWords] = useState("");
  const businesses = useBusinesses();
  // Across every business, which one it's for is picked, never guessed quietly.
  const [picked, setPicked] = useState("");
  const space = every ? picked : home;
  const add = async () => {
    const lines = words.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!lines.length) return;
    if (!space) return note("Pick which business it's for.", true);
    const r = lines.length === 1 ? await run({ space, act: "goal", input: { goal: lines[0] } }) : await run({ space, act: "each", input: { do: "goal", rows: lines.map((goal) => ({ input: { goal } })) } });
    if (r?.was === "done") setWords("");
  };
  return (
    <form className="flex items-start gap-1.5 border-t border-border/70 px-2 py-1.5" onSubmit={(e) => (e.preventDefault(), void add())}>
      <textarea rows={1} aria-label="New objective" placeholder="Add an objective, or paste a list" value={words} onChange={(e) => setWords(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && (e.preventDefault(), void add())} className="min-h-8 min-w-0 flex-1 resize-y rounded-item bg-surface px-2 py-1.5 text-sm ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-ring/60" />
      {every && (
        <select aria-label="Which business" value={picked} onChange={(e) => setPicked(e.target.value)} className="min-h-8 max-w-32 rounded-item bg-surface px-1.5 text-sm ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:min-h-10">
          <option value="">Business</option>
          {businesses.map((b) => <option key={b.space} value={b.space}>{b.name}</option>)}
        </select>
      )}
      <Button size="sm" type="submit" variant="outline">Add</Button>
    </form>
  );
}
