// The other ways to see the same rows: a table, side by side, on steps, over time, as a document. Every
// form draws the same things, shows what's ticked and focused, and opens a row the same way.

import { useState } from "react";
import { dayOf } from "@core/panes.ts";
import { localDay } from "@core/dates.ts";
import { cn } from "@/lib/utils";
import { valueOf, type Row } from "./data.ts";
import { grouped, stepsOf, Track, useCursor } from "./instruments.tsx";
import { Cell, FOCUS_RING, StateWord, shown, Tick, editable, type FormProps } from "./parts.tsx";
import { daysFrom, isDay } from "./words.ts";

// The columns worth having: what the rows have, the most common first.
export const columnsOf = (rows: Row[], most = 5): { id: string; label: string }[] => {
  const count = new Map<string, { label: string; n: number }>();
  for (const r of rows) for (const v of r.values) count.set(v.id, { label: v.label, n: (count.get(v.id)?.n ?? 0) + (v.value === null ? 0.01 : 1) });
  if (rows.some((r) => editable(r, "money"))) for (const [id, label] of [["money", "Money"], ["due", "Due"]] as const) count.set(id, { label, n: Math.max(count.get(id)?.n ?? 0, rows.length) });
  return [...count].sort((a, b) => b[1].n - a[1].n).slice(0, most).map(([id, x]) => ({ id, label: x.label }));
};

const rowClass = (p: FormProps, r: Row) => cn(p.focus === r.at ? "bg-selection/10" : p.ticked.has(r.at) ? "bg-selection/8" : "hover:bg-surface");

export function Table(p: FormProps) {
  const cols = columnsOf(p.rows, p.wide ? 6 : 3);
  const { at, setAt, list, keys } = useCursor(p);
  const state = p.rows.some((r) => r.state);
  const grid = { gridTemplateColumns: `1.5rem minmax(12rem,1fr) ${p.many ? "7rem " : ""}${state ? "8rem " : ""}${cols.map(() => "6.5rem").join(" ")}` };
  const groups = p.group ? grouped(p.rows, p.group, p.business) : [{ is: "", label: "", rows: p.rows }];
  const head = (id: string, label: string) => (
    <button type="button" aria-label={`Sort by ${label}`} onClick={() => p.sort(id)} className={cn("flex items-center gap-1 truncate rounded-item px-1 text-left text-xs hover:text-foreground", p.by === id ? "text-foreground" : "text-muted-foreground", FOCUS_RING)}>
      <span className="truncate">{label}</span>
      {p.by === id && <span aria-hidden>{p.up ? "↑" : "↓"}</span>}
    </button>
  );
  let i = -1;
  return (
    <div role="grid" aria-label="Things" aria-multiselectable ref={list} onKeyDown={keys} className="min-w-fit text-sm">
      <div role="row" className="sticky top-0 z-raised grid items-center gap-2 border-b border-border bg-background py-1 pr-3 pl-1.5" style={grid}>
        <span />
        {head("name", "Name")}
        {p.many && head("business", "Business")}
        {state && head("state", "State")}
        {cols.map((c) => <span key={c.id} className="contents">{head(c.id, c.label)}</span>)}
      </div>
      {groups.map((g) => (
        <div key={g.is || "all"} role="rowgroup">
          {p.group && (
            <button type="button" onClick={() => p.only(p.group, g.is)} className={cn("flex w-full items-baseline gap-2 border-b border-border bg-surface px-3 py-1 text-left text-xs font-medium hover:bg-muted", FOCUS_RING)}>
              {g.label}
              <span className="font-normal text-muted-foreground tabular-nums">{g.rows.length}</span>
            </button>
          )}
          {g.rows.map((r) => {
            const n = ++i;
            return (
              <div key={r.at} role="row" data-row={n} aria-selected={p.focus === r.at || p.ticked.has(r.at)} tabIndex={n === at ? 0 : -1} onFocus={(e) => e.target === e.currentTarget && setAt(n)} onClick={(e) => (e.metaKey || e.ctrlKey ? p.tick(r.at, "toggle") : e.shiftKey ? p.tick(r.at, "range") : p.press(r))} style={grid} className={cn("group/row grid cursor-default items-center gap-2 border-b border-border/60 py-1 pr-3 pl-1.5 outline-none [contain-intrinsic-size:auto_2rem] [content-visibility:auto] focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-inset", rowClass(p, r))}>
                <Tick r={r} ticked={p.ticked} tick={p.tick} />
                <Cell r={r} field="name" label="Words" edit={p.edit} press={() => p.press(r)} />
                {p.many && <span className="truncate text-muted-foreground">{p.business(r.space)}</span>}
                {state && <StateWord r={r} />}
                {cols.map((c) => <span key={c.id} className="min-w-0 tabular-nums"><Cell r={r} field={c.id} label={c.label} edit={p.edit} /></span>)}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

// Side by side: what each has shown, in columns, with what differs in full ink.
export function Side(p: FormProps) {
  const chosen = p.rows.filter((r) => p.ticked.has(r.at));
  const set = (chosen.length >= 2 ? chosen : p.rows).slice(0, p.wide ? 6 : 3);
  const fields = columnsOf(set, 14);
  const differs = (id: string) => new Set(set.map((r) => String(valueOf(r, id) ?? ""))).size > 1;
  const steps = set.some((r) => stepsOf(r).length);
  return (
    <div>
      {p.rows.length > set.length && <p className="border-b border-border/60 px-3 py-1.5 text-xs text-muted-foreground">{chosen.length >= 2 ? `The ${set.length} you picked.` : `The first ${set.length} of ${p.rows.length}. Tick two or more to compare those.`}</p>}
      <div className="overflow-x-auto">
        <table className="w-full table-fixed border-collapse text-sm" style={{ minWidth: `${7 + set.length * 11}rem` }}>
          <thead>
            <tr className="border-b border-border align-top">
              <th className="w-28 px-3 py-2"><span className="sr-only">Field</span></th>
              {set.map((r) => (
                <th key={r.at} aria-current={p.focus === r.at ? "true" : undefined} className={cn("group/row border-l border-border/60 px-3 py-2 text-left font-medium", p.focus === r.at ? "bg-selection/10 shadow-[inset_0_2px_0_var(--selection)]" : p.ticked.has(r.at) && "bg-selection/8")}>
                  <div className="flex items-start gap-1.5">
                    <button type="button" onClick={() => p.press(r)} className={cn("min-w-0 flex-1 rounded-item text-left leading-snug hover:underline", FOCUS_RING)}>{r.name}</button>
                    <Tick r={r} ticked={p.ticked} tick={p.tick} />
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2 text-xs font-normal text-muted-foreground">
                    {p.many && <span>{p.business(r.space)}</span>}
                    <button type="button" aria-label={`Open ${r.name}`} onClick={() => p.open(r)} className={cn("rounded-item underline decoration-border underline-offset-2 hover:decoration-foreground", FOCUS_RING)}>Open</button>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {steps && (
              <Line label="How far">
                {set.map((r) => <td key={r.at} className="border-l border-border/60 px-3 py-2 align-top"><Track steps={stepsOf(r)} /><span className="text-xs text-muted-foreground">{String(valueOf(r, "reached") ?? "Nothing yet")}</span></td>)}
              </Line>
            )}
            <Line label="State">{set.map((r) => <td key={r.at} className="border-l border-border/60 px-3 py-1.5"><StateWord r={r} /></td>)}</Line>
            {p.kind !== "goal" && <Line label="What it is">{set.map((r) => <td key={r.at} className="border-l border-border/60 px-3 py-1.5 align-top text-muted-foreground"><span className="line-clamp-4">{r.says}</span></td>)}</Line>}
            {fields.filter((f) => !(steps && f.id === "reached")).map((f) => (
              <Line key={f.id} label={f.label}>
                {set.map((r) => <td key={r.at} className={cn("border-l border-border/60 px-3 py-1.5 align-top tabular-nums", !differs(f.id) && "text-muted-foreground")}>{shown(r.values.find((v) => v.id === f.id)) || <span className="text-muted-foreground/60">Not measured</span>}</td>)}
              </Line>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
const Line = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <tr className="border-b border-border/60">
    <th scope="row" className="px-3 py-1.5 text-left align-top text-xs font-normal text-muted-foreground">{label}</th>
    {children}
  </tr>
);

// One row, small: in a column of steps, on a day.
function Small({ p, r, note }: { p: FormProps; r: Row; note: string }) {
  return (
    <div className={cn("group/row flex items-start gap-1 rounded-item px-1 py-1", rowClass(p, r))}>
      <Tick r={r} ticked={p.ticked} tick={p.tick} />
      <button type="button" onClick={(e) => (e.metaKey || e.ctrlKey ? p.tick(r.at, "toggle") : p.press(r))} onDoubleClick={() => p.open(r)} className={cn("min-w-0 flex-1 rounded-item text-left", FOCUS_RING)}>
        <span className="line-clamp-2 leading-snug">{r.name}</span>
        {note && <span className="block truncate text-xs text-muted-foreground">{note}</span>}
      </button>
    </div>
  );
}

export function Steps(p: FormProps) {
  const by = p.group || "state";
  const cols = grouped(p.rows, by, p.business);
  const note = (r: Row) => [p.many && by !== "business" ? p.business(r.space) : "", shown(r.values.find((v) => v.id === "money")), shown(r.values.find((v) => v.id === "due"))].filter(Boolean).join(" · ");
  return (
    <div className="flex items-start gap-px overflow-x-auto bg-border/60 text-sm max-sm:flex-col">
      {cols.map((c) => (
        <section key={c.is} aria-label={c.label} className="min-w-52 flex-1 self-stretch bg-background p-1.5 max-sm:w-full">
          <button type="button" onClick={() => p.only(by, c.is)} className={cn("mb-1 flex w-full items-baseline gap-2 rounded-item px-1 py-0.5 text-left text-xs font-medium hover:bg-muted", FOCUS_RING)}>
            {c.label}
            <span className="font-normal text-muted-foreground tabular-nums">{c.rows.length}</span>
          </button>
          <div className="max-h-96 overflow-y-auto">{c.rows.map((r) => <Small key={r.at} p={p} r={r} note={note(r)} />)}</div>
        </section>
      ))}
    </div>
  );
}

// An objective sits on the day it's due and nowhere else: the day it was written down isn't a plan.
const dayOn = (kind: string, r: Row): string => String(valueOf(r, "due") ?? (kind === "goal" ? "" : (r.day ?? ""))).slice(0, 10);
const monthWord = (m: string) => new Date(`${m}-02T00:00:00`).toLocaleDateString("en-US", { month: "long", year: "numeric" });
// The months a pane lays out, when it was asked to plan some.
const monthsOf = (span: string): string[] => {
  const from = dayOf(span, localDay());
  if (!from) return [];
  const n = /year$/.test(span) ? 12 : /quarter$|q[1-4]$/.test(span) ? 3 : 1;
  const [y, m] = from.split("-").map(Number) as [number, number];
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(y, m - 1 + i, 1)).toISOString().slice(0, 7));
};
const MONTH_ROWS = 40;
export function Time(p: FormProps) {
  const [whole, setWhole] = useState<ReadonlySet<string>>(new Set());
  const planned = monthsOf(p.span ?? "");
  const dated = p.rows.filter((r) => isDay(dayOn(p.kind, r))).sort((a, b) => dayOn(p.kind, a).localeCompare(dayOn(p.kind, b)));
  const undated = p.rows.filter((r) => !isDay(dayOn(p.kind, r)));
  const months = new Map<string, Row[]>(planned.map((m) => [m, []]));
  let outside = 0;
  for (const r of dated) {
    const m = dayOn(p.kind, r).slice(0, 7);
    if (planned.length && !months.has(m)) outside++;
    else months.set(m, [...(months.get(m) ?? []), r]);
  }
  const most = Math.max(1, ...[...months.values()].map((m) => m.length));
  const row = (r: Row, day: boolean) => (
    <div key={r.at} className="flex items-start gap-2">
      {day && <span className={cn("w-7 shrink-0 pt-1 text-right text-xs tabular-nums", daysFrom(dayOn(p.kind, r)) < 0 && valueOf(r, "due") !== null ? "text-destructive" : "text-muted-foreground")}>{Number(dayOn(p.kind, r).slice(8))}</span>}
      <div className="min-w-0 flex-1"><Small p={p} r={r} note={[p.many ? p.business(r.space) : "", r.state?.label ?? "", p.kind === "goal" ? "" : shown(r.values.find((v) => v.id === "money") ?? r.values.find((v) => v.id === "amount"))].filter(Boolean).join(" · ")} /></div>
      {p.kind === "goal" && (
        <span className="flex w-40 shrink-0 gap-2 pt-1 text-xs tabular-nums">
          <Cell r={r} field="money" label="Money" edit={p.edit} className="w-16" />
          <Cell r={r} field="due" label="Due" edit={p.edit} className="w-20" />
        </span>
      )}
    </div>
  );
  const part = (key: string, title: string, rs: Row[], day: boolean, bar: boolean) => {
    const all = whole.has(key) || rs.length <= MONTH_ROWS;
    return (
      <section key={key} aria-label={title}>
        <div className="mb-1 flex items-center gap-3">
          <h3 className="w-32 shrink-0 text-xs font-medium">{title}</h3>
          {bar && <span aria-hidden className="lab-measured h-1.5 rounded-[2px]" style={{ width: `${(rs.length / most) * 40}%` }} />}
          <span className="text-xs text-muted-foreground tabular-nums">{rs.length}</span>
        </div>
        {!rs.length && <p className="px-1 text-xs text-muted-foreground">Nothing due this month.</p>}
        {(all ? rs : rs.slice(0, MONTH_ROWS)).map((r) => row(r, day))}
        {!all && <button type="button" onClick={() => setWhole((w) => new Set([...w, key]))} className={cn("rounded-item px-1 py-1 text-xs text-muted-foreground underline underline-offset-4", FOCUS_RING)}>{rs.length - MONTH_ROWS} more</button>}
      </section>
    );
  };
  return (
    <div className="space-y-3 p-2 text-sm">
      {dated.length === 0 && !planned.length && <p className="px-1 text-muted-foreground">None of these has a day. Give one a due day {p.kind === "goal" ? "beside it" : "in the table"}.</p>}
      {[...months].map(([m, rs]) => part(m, monthWord(m), rs, true, true))}
      {undated.length > 0 && part("none", "No day yet", undated, false, false)}
      {outside > 0 && <p className="px-1 text-muted-foreground">{outside} due outside these months aren't shown here.</p>}
    </div>
  );
}

export function Doc(p: FormProps) {
  const by = p.group || (p.many ? "business" : "state");
  return (
    <article className="max-w-2xl space-y-5 px-4 py-3 text-sm leading-relaxed">
      {grouped(p.rows, by, p.business).map((s) => (
        <section key={s.is}>
          <h3 className="mb-1 font-medium">{s.label}</h3>
          {s.rows.map((r) => (
            <div key={r.at} className="mb-2">
              <h4 className="font-medium">
                <button type="button" onClick={() => p.open(r)} className={cn("rounded-item text-left hover:underline", FOCUS_RING)}>{r.name}</button>
              </h4>
              <p className="text-muted-foreground">{[r.state?.label, p.kind === "goal" ? "" : r.says, ...r.values.map((v) => `${v.label}: ${shown(v) || "not measured"}`)].filter(Boolean).join(". ").replace(/\.\./g, ".")}</p>
            </div>
          ))}
        </section>
      ))}
    </article>
  );
}
