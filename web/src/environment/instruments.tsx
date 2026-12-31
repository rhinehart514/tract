// The default form of a pane: each kind drawn so a decision can be read off it. The channel's language:
// solid ink is measured, a dashed open outline is what isn't known, red is late or gone, and nothing is
// drawn that doesn't change what somebody does next.

import { ArrowUpRight, ChevronDown } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { valueOf, type Row } from "./data.ts";
import { Cell, Dot, FOCUS_RING, StateWord, Tick, type FormProps } from "./parts.tsx";
import { amount, daysFrom, dueWords, isDay, num, value } from "./words.ts";

// ---- marks

// How far toward its measure. `pace`: how much of the time to its day is gone, so behind reads at a glance.
function Measure({ now, target, pace }: { now: number | null; target: number; pace: number | null }) {
  const part = now === null ? 0 : Math.min(1, now / (target || 1));
  return (
    <div role="img" aria-label={now === null ? `Not measured yet, aiming for ${num(target)}` : `${num(now)} of ${num(target)}${pace === null ? "" : `, ${Math.round(pace * 100)}% of the time gone`}`} className="relative h-1.5 w-full">
      {now === null ? <div className="lab-unknown h-full rounded-[2px]" /> : <div className="h-full overflow-hidden rounded-[2px] bg-muted"><div className="lab-measured h-full" style={{ width: `${Math.max(part * 100, now > 0 ? 1 : 0)}%` }} /></div>}
      {pace !== null && <span aria-hidden className="absolute -top-0.5 -bottom-0.5 w-px bg-destructive" style={{ left: `${Math.min(100, pace * 100)}%` }} />}
    </div>
  );
}

export interface Step {
  id: string;
  label: string;
  reached: boolean;
}
// How far the world has taken an approach: a segment a step, filled where it got.
export function Track({ steps, labelled }: { steps: Step[]; labelled?: boolean }) {
  return (
    <div>
      <div role="img" aria-label={steps.map((s) => `${s.label}: ${s.reached ? "reached" : "not yet"}`).join(", ")} className="flex gap-0.5">
        {steps.map((s) => <span key={s.id} title="" className={cn("h-1.5 flex-1 rounded-[2px]", s.reached ? "lab-measured" : "lab-unknown")} />)}
      </div>
      {labelled && <div aria-hidden className="mt-0.5 flex gap-0.5 text-[0.6875rem] leading-3 text-muted-foreground">{steps.map((s) => <span key={s.id} className={cn("flex-1 truncate", s.reached && "text-foreground")}>{s.label}</span>)}</div>}
    </div>
  );
}
export const stepsOf = (r: Row): Step[] => (r.data.steps as Step[] | undefined) ?? [];

// An amount against the largest beside it: came in is solid, gone out is grey, a limit is only an outline.
function Amount({ n, most, way }: { n: number; most: number; way: string }) {
  return (
    <div aria-hidden className="h-1.5 w-full">
      <div className={cn("h-full rounded-[2px]", way === "in" ? "lab-measured" : way === "out" ? "bg-(--frame-line)" : "lab-unknown")} style={{ width: `${Math.max(1.5, Math.min(100, (n / (most || 1)) * 100))}%` }} />
    </div>
  );
}

// ---- what a row says, by kind

interface Said {
  figure?: ReactNode;
  draw?: ReactNode;
  meta: ReactNode[];
}
const due = (r: Row): ReactNode => {
  const d = valueOf(r, "due");
  if (!isDay(d)) return null;
  const w = dueWords(d);
  return <span key="due" className={cn("tabular-nums", w.late && r.state?.id !== "done" && "text-destructive")}>{w.says}</span>;
};
// How much of the time from when it was set to its day is gone. Only where both are on record.
const paceOf = (r: Row): number | null => {
  const d = valueOf(r, "due");
  if (!isDay(d) || !isDay(r.day) || d <= r.day) return null;
  return Math.max(0, Math.min(1, -daysFrom(r.day) / (daysFrom(d) - daysFrom(r.day))));
};

const SAYS: Record<string, (r: Row, p: FormProps, most: number) => Said> = {
  goal: (r, p) => {
    const target = valueOf(r, "target");
    const now = valueOf(r, "now");
    const money = valueOf(r, "money");
    const pace = paceOf(r);
    const behind = typeof target === "number" && typeof now === "number" && pace !== null && now / target < pace;
    const aim = r.data.aim === true;
    return {
      figure: typeof target === "number" ? <span className="tabular-nums"><span className={cn(now === null && "text-muted-foreground")}>{typeof now === "number" ? num(now) : "?"}</span><span className="text-muted-foreground"> / {num(target)}</span></span> : null,
      draw: typeof target === "number" ? <Measure now={typeof now === "number" ? now : null} target={target} pace={pace} /> : null,
      meta: [
        p.many && <span key="b">{p.business(r.space)}</span>,
        r.state && r.state.id !== "open" && <StateWord key="s" r={r} />,
        behind && <span key="p" className="text-destructive">behind</span>,
        due(r),
        !aim && <Cell key="m" r={r} field="money" label="Money" edit={p.edit}>{typeof money === "number" ? amount(money) : undefined}</Cell>,
        valueOf(r, "on") !== null && <span key="on">{String(valueOf(r, "on"))}</span>,
      ],
    };
  },
  approach: (r, p) => {
    const steps = stepsOf(r);
    const cost = valueOf(r, "cost");
    const to = r.links.find((l) => l.as === "for")?.name;
    return {
      figure: typeof cost === "number" ? <span className="text-muted-foreground tabular-nums">{amount(cost)}</span> : null,
      draw: steps.length ? <Track steps={steps} labelled={p.wide} /> : null,
      meta: [p.many && <span key="b">{p.business(r.space)}</span>, <StateWord key="s" r={r} />, <span key="r">{String(valueOf(r, "reached") ?? "Nothing yet")}</span>, to && <span key="f" className="truncate">for {to}</span>],
    };
  },
  money: (r, p, most) => {
    const n = Number(valueOf(r, "amount") ?? 0);
    const way = String(valueOf(r, "way") ?? "");
    const unit = r.values.find((v) => v.id === "amount")?.unit ?? "$";
    return {
      figure: <span className={cn("tabular-nums", way !== "in" && "text-muted-foreground", way === "in" && "font-medium")}>{way === "in" ? "+" : way === "out" ? "−" : ""}{amount(n, unit)}</span>,
      draw: <Amount n={n} most={most} way={way} />,
      meta: [p.many && <span key="b">{p.business(r.space)}</span>, <span key="w">{way === "in" ? "came in" : way === "out" ? "spent" : "limit"}</span>, r.day && <span key="d" className="tabular-nums">{value({ value: r.day })}</span>],
    };
  },
  person: (r, p) => ({
    figure: r.data.paid ? <span className="text-success">paid</span> : r.data.replied ? <span>replied</span> : null,
    meta: [p.many && <span key="b">{p.business(r.space)}</span>, <StateWord key="s" r={r} />, r.says && <span key="y" className="truncate">{r.says}</span>],
  }),
  evidence: (r, p) => ({
    meta: [p.many && <span key="b">{p.business(r.space)}</span>, ...r.values.slice(0, 2).map((v) => <span key={v.id} className="truncate">{String(v.value ?? "")}</span>), r.day && <span key="d">{value({ value: r.day })}</span>],
  }),
  waiting: (r, p) => ({ meta: [p.many && <span key="b">{p.business(r.space)}</span>, <StateWord key="s" r={r} />, <span key="y" className="truncate">{r.says}</span>] }),
};
const plain = (r: Row, p: FormProps): Said => {
  const price = r.values.find((v) => v.id === "price" || v.id === "cost");
  return {
    figure: price && price.value !== null ? <span className="text-muted-foreground tabular-nums">{value(price)}</span> : null,
    meta: [p.many && <span key="b">{p.business(r.space)}</span>, <StateWord key="s" r={r} />, r.says && <span key="y" className="truncate">{r.says}</span>],
  };
};

// ---- the drawing over a pane, when there's enough in it to need one

const WEEKS = 8;
// What comes due when, with what's already late on the left in red. A bar pressed narrows to it.
function DueWeeks({ rows, only }: { rows: Row[]; only: FormProps["only"] }) {
  const open = rows.filter((r) => isDay(valueOf(r, "due")) && r.state?.id !== "done");
  if (open.length < 8) return null;
  const bins = [
    { id: "late", label: "late", n: 0 },
    ...Array.from({ length: WEEKS }, (_, i) => ({ id: `w${i}`, label: i === 0 ? "this week" : `+${i}w`, n: 0 })),
    { id: "later", label: "later", n: 0 },
  ];
  for (const r of open) {
    const d = daysFrom(String(valueOf(r, "due")));
    const at = d < 0 ? 0 : d >= WEEKS * 7 ? bins.length - 1 : 1 + Math.floor(d / 7);
    (bins[at] as { n: number }).n++;
  }
  const most = Math.max(...bins.map((b) => b.n));
  return (
    <div className="border-b border-border/70 px-3 pt-2 pb-1.5">
      <p className="mb-1 text-xs text-muted-foreground">What comes due, by week</p>
      <div className="flex items-end gap-px">
        {bins.map((b) => (
          <button key={b.id} type="button" disabled={!b.n} aria-label={`${b.n} due ${b.id === "late" ? "already, late" : b.label}`} onClick={() => only("due-week", b.id)} className={cn("group/bar flex min-w-0 flex-1 flex-col items-center justify-end rounded-[3px] pt-1 hover:bg-muted disabled:hover:bg-transparent", FOCUS_RING)}>
            <span className={cn("text-[0.6875rem] tabular-nums", b.id === "late" && b.n ? "text-destructive" : "text-muted-foreground")}>{b.n || ""}</span>
            <span aria-hidden className={cn("w-full", b.id === "late" ? "bg-destructive" : "lab-measured", !b.n && "opacity-0")} style={{ height: Math.max(2, Math.round((b.n / most) * 28)) }} />
            <span className="mt-0.5 w-full truncate text-center text-[0.6875rem] text-muted-foreground">{b.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

const monthWords = (m: string) => new Date(`${m}-02T00:00:00`).toLocaleDateString("en-US", { month: "short" });
// In above the line, out below it, a month each. Limits are ceilings, so they're never added to either.
export function Months({ rows, only }: { rows: Row[]; only: FormProps["only"] }) {
  const sum = (w: string) => rows.filter((r) => valueOf(r, "way") === w).reduce((n, r) => n + Number(valueOf(r, "amount") ?? 0), 0);
  const [came, went] = [sum("in"), sum("out")];
  const limits = rows.filter((r) => valueOf(r, "way") === "limit").length;
  const months = new Map<string, { in: number; out: number }>();
  for (const r of rows) {
    const w = String(valueOf(r, "way"));
    if (!r.day || (w !== "in" && w !== "out")) continue;
    const m = months.get(r.day.slice(0, 7)) ?? { in: 0, out: 0 };
    m[w] += Number(valueOf(r, "amount") ?? 0);
    months.set(r.day.slice(0, 7), m);
  }
  const last = [...months].sort(([a], [b]) => a.localeCompare(b)).slice(-8);
  const most = Math.max(0.01, ...last.flatMap(([, v]) => [v.in, v.out]));
  return (
    <div className="border-b border-border/70 px-3 pt-2 pb-2">
      <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
      <dl className="contents">
        {([["in", "Came in", came], ["out", "Spent", went]] as const).map(([w, label, n]) => (
          <div key={w}>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd>
              <button type="button" onClick={() => only("way", w)} className={cn("rounded-item text-2xl font-medium tracking-tight tabular-nums hover:underline hover:decoration-border hover:underline-offset-4", !n && "text-muted-foreground", FOCUS_RING)}>{amount(Math.round(n * 100) / 100)}</button>
            </dd>
          </div>
        ))}
        {limits > 0 && (
          <div>
            <dt className="text-xs text-muted-foreground">Set as limits</dt>
            <dd><button type="button" onClick={() => only("way", "limit")} className={cn("rounded-item text-sm hover:underline", FOCUS_RING)}>{limits}</button></dd>
          </div>
        )}
      </dl>
        {last.length > 0 && (
          <div className="ml-auto" role="img" aria-label={last.map(([m, v]) => `${monthWords(m)}: ${amount(v.in)} in, ${amount(v.out)} out`).join("; ")}>
            <div className="flex items-stretch gap-1">
              {last.map(([m, v]) => (
                <div key={m} className="flex w-6 flex-col items-center">
                  <div className="flex h-5 w-full items-end"><div className="lab-measured w-full" style={{ height: v.in ? Math.max(2, (v.in / most) * 20) : 0 }} /></div>
                  <div className="h-px w-full bg-foreground/25" />
                  <div className="flex h-5 w-full items-start"><div className="w-full bg-(--frame-line)" style={{ height: v.out ? Math.max(2, (v.out / most) * 20) : 0 }} /></div>
                  <span className="text-[0.6875rem] text-muted-foreground">{monthWords(m)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// How many approaches have got as far as each step: where they all stop is what to work on.
function Reach({ rows }: { rows: Row[] }) {
  const by = new Map<string, { label: string; n: number; of: number }>();
  for (const r of rows)
    for (const s of stepsOf(r)) {
      const had = by.get(s.id) ?? { label: s.label, n: 0, of: 0 };
      had.of++;
      if (s.reached) had.n++;
      by.set(s.id, had);
    }
  if (rows.length < 4 || !by.size) return null;
  return (
    <div className="border-b border-border/70 px-3 py-2">
      <p className="mb-1 text-xs text-muted-foreground">How many got to each step, of {rows.length}</p>
      <div className="flex gap-2">
        {[...by.values()].slice(0, 6).map((s) => (
          <div key={s.label} className="min-w-0 flex-1">
            <div aria-hidden className="lab-unknown relative h-1.5 rounded-[2px]">{s.n > 0 && <div className="lab-measured absolute inset-y-0 -left-px rounded-[2px]" style={{ width: `${(s.n / s.of) * 100}%` }} />}</div>
            <p className="mt-0.5 truncate text-xs"><span className="tabular-nums">{s.n}</span> <span className="text-muted-foreground">{s.label}</span></p>
          </div>
        ))}
      </div>
    </div>
  );
}

function PeopleCounts({ rows, only }: { rows: Row[]; only: FormProps["only"] }) {
  if (rows.length < 4) return null;
  const n = (f: (r: Row) => boolean) => rows.filter(f).length;
  const all = [["replied", "yes", "replied", n((r) => Boolean(r.data.replied))], ["paid", "yes", "paid", n((r) => Boolean(r.data.paid))], ["state", "waiting-on-you", "waiting on you", n((r) => r.state?.id === "waiting-on-you")]] as const;
  return (
    <div className="flex flex-wrap gap-x-5 border-b border-border/70 px-3 py-2">
      {all.map(([field, is, label, count]) => (
        <button key={label} type="button" disabled={!count} onClick={() => only(field, is)} className={cn("rounded-item text-left hover:underline disabled:no-underline", FOCUS_RING)}>
          <span className={cn("text-2xl font-medium tracking-tight tabular-nums", !count && "text-muted-foreground")}>{count}</span> <span className="text-xs text-muted-foreground">{label}</span>
        </button>
      ))}
    </div>
  );
}

export const Head = ({ kind, rows, only }: Pick<FormProps, "kind" | "rows" | "only">) =>
  kind === "goal" ? <DueWeeks rows={rows} only={only} /> : kind === "money" ? <Months rows={rows} only={only} /> : kind === "approach" ? <Reach rows={rows} /> : kind === "person" ? <PeopleCounts rows={rows} only={only} /> : null;

// ---- the rows

// Arrows move, Enter presses the row, "o" or the right arrow opens it, Space or "x" ticks it.
export function useCursor(p: Pick<FormProps, "rows" | "press" | "open" | "tick">) {
  const [at, setAt] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const i = Math.min(at, Math.max(0, p.rows.length - 1));
  // The keyboard goes where the cursor is, once it has been in the list.
  useLayoutEffect(() => {
    if (list.current?.contains(document.activeElement) && document.activeElement?.getAttribute("role") === "row") list.current.querySelector<HTMLElement>(`[data-row="${i}"]`)?.focus();
  }, [i]);
  const keys = (e: React.KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).getAttribute("role") !== "row") return;
    const r = p.rows[i];
    if (e.key === "ArrowDown") setAt(Math.min(p.rows.length - 1, i + 1));
    else if (e.key === "ArrowUp") setAt(Math.max(0, i - 1));
    else if (e.key === "Home") setAt(0);
    else if (e.key === "End") setAt(p.rows.length - 1);
    else if (!r) return;
    else if (e.key === "Enter") p.press(r);
    else if (e.key === "o" || e.key === "ArrowRight") p.open(r);
    else if (e.key === " " || e.key.toLowerCase() === "x") p.tick(r.at, e.shiftKey ? "range" : "toggle");
    else if (e.key === "e") list.current?.querySelector<HTMLElement>(`[data-row="${i}"] [data-edit]`)?.click();
    else return;
    e.preventDefault();
  };
  return { at: i, setAt, list, keys };
}

const PAGE = 120;
// A long list of money is read as totals first: whose, or which way it went, each opening to its rows.
const MONEY_ROWS = 12;
const sumOf = (rows: Row[], w: string) => Math.round(rows.filter((r) => valueOf(r, "way") === w && (w !== "limit" || r.at.includes("/limit-goal-"))).reduce((n, r) => n + Number(valueOf(r, "amount") ?? 0), 0) * 100) / 100;
const totals = (rows: Row[]): string => {
  const [came, went, aside, limits] = [sumOf(rows, "in"), sumOf(rows, "out"), sumOf(rows, "limit"), rows.filter((r) => valueOf(r, "way") === "limit").length];
  return [came ? `${amount(came, "$")} in` : "", `${amount(went, "$")} spent`, aside ? `${amount(aside, "$")} set on objectives` : limits ? `${limits} ${limits === 1 ? "limit" : "limits"}` : ""].filter(Boolean).join(" · ");
};

export function Instruments(all: FormProps) {
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const summed = all.kind === "money" && (!all.group || all.group === "business") && all.rows.length > MONEY_ROWS;
  const by = summed ? (all.many ? "business" : "way") : all.group;
  const whole = useMemo(() => (summed ? grouped(all.rows, by, all.business) : []), [summed, all.rows, by, all.business]);
  const p = summed ? { ...all, rows: whole.flatMap((g) => (opened.has(g.is) ? g.rows : [])) } : all;
  const { at, setAt, list, keys } = useCursor(p);
  const [many, setMany] = useState(PAGE);
  const most = p.kind === "money" ? Math.max(0, ...p.rows.map((r) => Number(valueOf(r, "amount") ?? 0))) : 0;
  const rows = p.rows.slice(0, Math.max(many, at + 1));
  const WAY: Record<string, string> = { in: "Came in", out: "Spent", limit: "Limits" };
  const groups = summed ? whole.map((g) => ({ ...g, label: by === "way" ? (WAY[g.is] ?? g.label) : g.label, rows: opened.has(g.is) ? rows.filter((r) => g.rows.includes(r)) : [] })) : p.group ? grouped(rows, p.group, p.business) : [{ is: "", label: "", rows }];
  let i = -1;
  return (
    <>
      <Head kind={all.kind} rows={all.rows} only={all.only} />
      <div role="grid" aria-label="Things" aria-multiselectable ref={list} onKeyDown={keys} className="text-sm">
        {groups.map((g) => (
          <div key={g.is || "all"} role="rowgroup">
            {summed && (
              <button type="button" aria-expanded={opened.has(g.is)} onClick={() => setOpened((o) => new Set(o.has(g.is) ? [...o].filter((x) => x !== g.is) : [...o, g.is]))} className={cn("flex w-full items-baseline gap-2 border-b border-border/60 px-3 py-2 text-left hover:bg-muted pointer-coarse:py-2.5", FOCUS_RING)}>
                <ChevronDown aria-hidden className={cn("size-3.5 shrink-0 self-center text-muted-foreground transition-transform", !opened.has(g.is) && "-rotate-90")} />
                <span className="min-w-0 flex-1 truncate">{g.label}</span>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{totals(whole.find((w) => w.is === g.is)?.rows ?? [])}</span>
              </button>
            )}
            {p.group && !summed && (
              <button type="button" onClick={() => p.only(p.group, g.is)} className={cn("sticky top-0 z-raised flex w-full items-baseline gap-2 border-b border-border bg-surface px-3 py-1 text-left text-xs font-medium hover:bg-muted", FOCUS_RING)}>
                {g.label}
                <span className="font-normal text-muted-foreground tabular-nums">{g.rows.length}</span>
              </button>
            )}
            {g.rows.map((r) => {
              const n = ++i;
              const said = (SAYS[p.kind] ?? plain)(r, p, most);
              const on = p.focus === r.at;
              const meta = said.meta.filter(Boolean);
              return (
                <div
                  key={r.at}
                  role="row"
                  data-row={n}
                  aria-selected={on || p.ticked.has(r.at)}
                  aria-current={on ? "true" : undefined}
                  tabIndex={n === at ? 0 : -1}
                  onFocus={(e) => e.target === e.currentTarget && setAt(n)}
                  onClick={(e) => (e.metaKey || e.ctrlKey ? p.tick(r.at, "toggle") : e.shiftKey ? p.tick(r.at, "range") : (setAt(n), p.press(r)))}
                  className={cn("group/row relative flex cursor-default items-start gap-1.5 border-b border-border/60 py-1.5 pr-1.5 pl-1.5 outline-none [contain-intrinsic-size:auto_3.25rem] [content-visibility:auto] focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-inset", on ? "bg-selection/10 before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:bg-selection" : p.ticked.has(r.at) ? "bg-selection/8" : "hover:bg-surface")}
                >
                  <div role="gridcell" className="pt-0.5"><Tick r={r} ticked={p.ticked} tick={p.tick} /></div>
                  <div role="gridcell" className="min-w-0 flex-1">
                    <div className="flex items-start gap-3">
                      <Cell r={r} field="name" label="Words" edit={p.edit} press={() => p.press(r)} className="min-w-0 flex-1"><span className="line-clamp-2 leading-snug">{r.name}</span></Cell>
                      {said.figure && (
                        <button type="button" tabIndex={-1} aria-label={`Where ${r.name} stands comes from`} onClick={(e) => (e.stopPropagation(), p.open(r))} className={cn("shrink-0 rounded-item leading-snug hover:underline hover:decoration-border hover:underline-offset-4", FOCUS_RING)}>{said.figure}</button>
                      )}
                    </div>
                    {said.draw && <div className="mt-1">{said.draw}</div>}
                    {meta.length > 0 && <div className="mt-0.5 flex min-w-0 flex-wrap items-baseline gap-x-2.5 text-xs text-muted-foreground [&>span:last-child]:min-w-0">{meta}</div>}
                  </div>
                  <div role="gridcell" className="shrink-0">
                    <button type="button" tabIndex={-1} aria-label={`Open ${r.name}`} onClick={(e) => (e.stopPropagation(), p.open(r))} className={cn("flex size-6 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground pointer-coarse:size-9", !on && "opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 pointer-coarse:opacity-100", FOCUS_RING)}><ArrowUpRight className="size-3.5" /></button>
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {p.rows.length > rows.length && (
        <button type="button" onClick={() => setMany((m) => m + PAGE)} className={cn("flex w-full items-center justify-center gap-1 py-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground", FOCUS_RING)}>
          <ChevronDown className="size-3.5" /> {p.rows.length - rows.length} more
        </button>
      )}
    </>
  );
}

// By a field, in the order first met: businesses by name, states as the things say them.
export const grouped = (rows: Row[], by: string, business: (s: string) => string): { is: string; label: string; rows: Row[] }[] => {
  const out = new Map<string, { is: string; label: string; rows: Row[] }>();
  for (const r of rows) {
    const is = by === "business" ? r.space : by === "state" ? (r.state?.id ?? "") : String(valueOf(r, by) ?? "");
    let g = out.get(is);
    if (!g) out.set(is, (g = { is, label: by === "business" ? business(is) : by === "state" ? (r.state?.label ?? "None") : is || "None", rows: [] }));
    g.rows.push(r);
  }
  return [...out.values()].sort((a, b) => a.label.localeCompare(b.label));
};

export { Dot };
