// Numbers to play with. Drag one and everything follows in the same frame; what's dragged is a try on
// top of the saved numbers until it's kept (src/core/model.ts does every sum).

import { ChevronRight, RotateCcw, X } from "lucide-react";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { amount, mainOut, meets, ModelError, monthsOf, rangeOf, ready, run, sways, type Input, type Model as Numbers_, type Ready } from "@core/model.ts";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { pickKey, type SurfaceProps } from "../types";
import { ModelChart } from "./Model.Chart";
import { Field } from "./Model.Field";
import { ModelNumbers } from "./Model.Numbers";
import { differs, newId, readNumber, savedOf, span, tryOf, tryPatch, TRY, type Numbers } from "./Model.data";
import { useWorked } from "./Model.sums";
import { ModelHeat, ModelSpread } from "./Model.Sure";

const read = (m: Numbers_): { r: Ready; error: null } | { r: null; error: string } => {
  try {
    return { r: ready(m), error: null };
  } catch (e) {
    if (e instanceof ModelError) return { r: null, error: e.message };
    throw e;
  }
};
const last = (xs: number[] | undefined): number => xs?.at(-1) ?? 0;
const none: Numbers = {};

export function Model(p: SurfaceProps) {
  const model = p.surface.model;
  const ok = useMemo(() => (model ? read(model) : null), [model]);
  if (!model || !ok) return <p className="p-4 text-sm text-muted-foreground">No numbers yet.</p>;
  if (!ok.r)
    return (
      <div className="overflow-y-auto p-4" style={{ height: p.height }}>
        <p role="alert" className="pb-3 text-sm text-destructive">{ok.error}</p>
        <ModelNumbers model={model} onChange={(x) => p.change(x)} />
      </div>
    );
  return <Playing {...p} model={model} r={ok.r} />;
}

const Section = ({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) => (
  <section aria-label={title} className="min-w-0">
    <div className="flex min-h-8 items-center justify-between gap-2">
      <h3 className="text-sm text-muted-foreground">{title}</h3>
      {aside}
    </div>
    {children}
  </section>
);

function Playing({ model, r, at, picked, onPick, change, width, height }: SurfaceProps & { model: Numbers_; r: Ready }) {
  const saved = useMemo(() => savedOf(model), [model]);
  const kept = useMemo(() => tryOf(model), [model]);
  // Under a finger: ahead of the surface until it's let go. It dies with the model it was dragged on.
  const [drag, setDrag] = useState<{ on: Numbers_; set: Numbers } | null>(null);
  const set = drag && drag.on === model ? drag.set : kept;
  const trying = Object.keys(set).length > 0;
  const latest = useRef({ model, set, change, at, onPick });
  useEffect(() => {
    latest.current = { model, set, change, at, onPick };
  });

  const slide = useCallback((id: string, v: number) => {
    const { model: m, set: s } = latest.current;
    const next = differs(m, { ...s, [id]: v });
    latest.current.set = next;
    setDrag({ on: m, set: next });
  }, []);
  // Said once, when it's let go, so agents see what's being tried and undo takes back one move.
  const settle = useCallback((next?: Numbers) => {
    const { model: m, set: s, change: say } = latest.current;
    const to = next ?? s;
    if (JSON.stringify(differs(m, to)) === JSON.stringify(tryOf(m))) return;
    setDrag({ on: m, set: differs(m, to) });
    say(tryPatch(m, to), { key: `try:${latest.current.at}` });
  }, []);
  const choose = useCallback((id: string, name: string, more: boolean) => latest.current.onPick({ at: latest.current.at, name, part: id }, more), []);

  const main = mainOut(model) ?? "";
  const out = model.outputs.find((o) => o.id === main);
  const unit = out?.unit ?? "";
  const now = useMemo(() => run(r, set), [r, set]);
  const before = useMemo(() => run(r), [r]);
  const order = useMemo(() => sways(r, set).filter((s) => s.low !== s.high), [r, set]);
  const goal = model.goal ?? null;

  const [against, setAgainst] = useState<{ a?: string; b?: string }>({});
  const ids = model.inputs.map((x) => x.id);
  const a = against.a && ids.includes(against.a) ? against.a : (order[0]?.id ?? ids[0]);
  const b = against.b && ids.includes(against.b) && against.b !== a ? against.b : [...order.map((s) => s.id), ...ids].find((i) => i !== a);
  const worked = useWorked(useMemo(() => ({ model, set, a, b }), [model, set, a, b]));
  const [editing, setEditing] = useState(false);

  const wide = width >= 700;
  const column = wide ? width - 300 - 24 - 32 : width - 32;
  const value = (id: string) => set[id] ?? saved[id] ?? 0;
  const end = last(now[main]);
  const was = last(before[main]);
  const cases = (model.cases ?? []).filter((c) => c.id !== TRY);
  const heatA = model.inputs.find((x) => x.id === worked?.of.a);
  const heatB = model.inputs.find((x) => x.id === worked?.of.b);
  const select = "max-w-full min-w-0 rounded-item bg-transparent py-0.5 pr-1 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:min-h-11";

  const headline = (
    <div className="min-w-0">
      <button type="button" onClick={(e) => choose(`output:${main}`, out?.name ?? main, e.shiftKey || e.metaKey)} aria-pressed={picked.has(pickKey({ at, part: `output:${main}` }))} className="block max-w-full truncate rounded-item text-left text-xs text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-selection aria-pressed:ring-2 aria-pressed:ring-selection">
        {out?.name ?? main}
        {monthsOf(model) > 1 ? `, month ${monthsOf(model)}` : ""}
      </button>
      <p className="flex flex-wrap items-baseline gap-x-2">
        <output aria-live="off" className="text-2xl font-medium tracking-tight tabular-nums">{amount(end, unit)}</output>
        {trying && (
          <>
            <span className="text-xs text-muted-foreground tabular-nums">saved {amount(was, unit)}</span>
            <span className="ml-auto flex flex-wrap justify-end gap-1">
              <Button size="sm" variant="ghost" className="text-xs pointer-coarse:min-h-11" onClick={() => settle({})}>
                <RotateCcw /> Back
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="text-xs pointer-coarse:min-h-11"
                onClick={() => {
                  const id = newId("v", cases.map((c) => c.id));
                  change({ model: { cases: [{ id: TRY, gone: true }, { id, name: `Version ${id.slice(1)}`, set }] } });
                }}
              >
                Save as a version
              </Button>
              <Button size="sm" variant="secondary" className="text-xs pointer-coarse:min-h-11" onClick={() => change({ model: { inputs: Object.entries(set).map(([id, value]) => ({ id, value })), cases: [{ id: TRY, gone: true }] } })}>
                Keep
              </Button>
            </span>
          </>
        )}
      </p>
    </div>
  );
  const chart = column > 80 && <ModelChart name={out?.name ?? main} unit={unit} values={now[main] ?? []} was={trying ? (before[main] ?? null) : null} goal={goal && goal.out === main ? goal.at : null} width={column} height={wide ? Math.max(120, Math.min(200, height * 0.3)) : 130} />;

  const inputs = (
    <Section title="Inputs">
      {model.inputs.map((x) => (
        <Row key={x.id} x={x} value={value(x.id)} saved={x.value} picked={picked.has(pickKey({ at, part: `input:${x.id}` }))} onSlide={slide} onSettle={settle} onPick={choose} />
      ))}
      {model.outputs.length > 1 && (
        <dl className="border-t border-border pt-2 text-sm">
          {model.outputs
            .filter((o) => o.id !== main)
            .map((o) => (
              <div key={o.id} className="flex justify-between gap-3 py-0.5">
                <dt className="min-w-0 truncate">
                  <button type="button" aria-pressed={picked.has(pickKey({ at, part: `output:${o.id}` }))} onClick={(e) => choose(`output:${o.id}`, o.name, e.shiftKey || e.metaKey)} className="max-w-full truncate rounded-item text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-selection aria-pressed:text-foreground aria-pressed:ring-2 aria-pressed:ring-selection">
                    {o.name}
                  </button>
                </dt>
                <dd className="tabular-nums">{amount(last(now[o.id]), o.unit)}</dd>
              </div>
            ))}
        </dl>
      )}
    </Section>
  );

  const needs = goal && (
    <Section title="What would it take" aside={<Button size="icon" variant="ghost" aria-label="Take the goal away" className="-mr-2 size-7 pointer-coarse:size-11" onClick={() => change({ model: { goal: null } })}><X /></Button>}>
      <div className="flex flex-wrap items-center gap-x-1 gap-y-1 text-sm">
        <select aria-label="Which number the goal is about" value={goal.out} onChange={(e) => change({ model: { goal: { out: e.target.value } } })} className={cn(select, "font-medium")}>
          {model.outputs.map((o) => (
            <option key={o.id} value={o.id}>{o.name}</option>
          ))}
        </select>
        <select aria-label="At least or at most" value={goal.under ? "under" : "over"} onChange={(e) => change({ model: { goal: { under: e.target.value === "under" ? true : null } } })} className={cn(select, "text-muted-foreground")}>
          <option value="over">at least</option>
          <option value="under">at most</option>
        </select>
        <Field label="The goal" inputMode="decimal" value={amount(goal.at, unit)} onSay={(v) => ((n) => n !== null && change({ model: { goal: { at: n } } }))(readNumber(v))} size={Math.max(5, amount(goal.at, unit).length)} className="font-medium underline decoration-border underline-offset-4" />
        <span className="text-muted-foreground">by month</span>
        <Field label="The month it should be there by" inputMode="numeric" value={String(monthsOf(model))} size={3} onSay={(v) => ((n) => n !== null && change({ model: { months: Math.max(1, Math.min(60, Math.round(n))) } }))(readNumber(v))} className="font-medium underline decoration-border underline-offset-4" />
      </div>
      {meets(goal, last(now[goal.out])) ? (
        <p className="flex items-center gap-2 py-1.5 text-sm">
          <span aria-hidden="true" className="size-2 rounded-full bg-success" /> These numbers get there
        </p>
      ) : (
        <ul className="pt-1 text-sm">
          {order.map((s) => {
            const x = model.inputs.find((y) => y.id === s.id);
            const v = worked?.solves[s.id];
            if (!x || v === undefined) return null;
            const to = v === null ? null : Number(v.toPrecision(4));
            return (
              <li key={s.id} className="flex min-h-8 items-center gap-2 border-t border-border">
                <span className="min-w-0 flex-1 truncate">{x.name}</span>
                {to === null ? (
                  <span className="text-muted-foreground">no number does it</span>
                ) : (
                  <>
                    <span className="tabular-nums">
                      <span className="text-muted-foreground">{amount(value(x.id), x.unit)} → </span>
                      {amount(to, x.unit)}
                    </span>
                    <Button size="sm" variant="ghost" aria-label={`Set ${x.name} to ${amount(to, x.unit)}`} className="-mr-2 text-xs pointer-coarse:min-h-11" onClick={() => settle({ ...set, [x.id]: v as number })}>
                      Set
                    </Button>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );

  const sure = worked && (
    <Section title="How sure">
      <ModelSpread spread={worked.spread} goal={worked.of.model.goal ?? null} unit={unit} name={out?.name ?? main} />
    </Section>
  );

  const swing = Math.max(1e-9, ...order.map((s) => Math.max(Math.abs(s.low - end), Math.abs(s.high - end))));
  const matters = order.length > 0 && (
    <Section title="What matters most">
      <ol className="text-sm">
        {order.slice(0, 8).map((s) => {
          const [from, to] = [Math.min(s.low, s.high), Math.max(s.low, s.high)];
          const left = 50 + ((Math.min(from, end) - end) / swing) * 50;
          return (
            <li key={s.id}>
              <button type="button" aria-pressed={picked.has(pickKey({ at, part: `input:${s.id}` }))} onClick={(e) => choose(`input:${s.id}`, s.name, e.shiftKey || e.metaKey)} aria-label={`${s.name}: ${amount(from, unit)} to ${amount(to, unit)}`} className="flex min-h-8 w-full items-center gap-3 rounded-item text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection aria-pressed:ring-2 aria-pressed:ring-selection pointer-coarse:min-h-11">
                <span className="w-1/2 truncate">{s.name}</span>
                <span aria-hidden="true" className="relative h-1.5 min-w-0 flex-1">
                  <span className="absolute inset-y-0 rounded-full bg-foreground/25" style={{ left: `${Math.max(0, left)}%`, width: `${Math.min(100, ((Math.max(to, end) - Math.min(from, end)) / swing) * 50)}%` }} />
                  <span className="absolute -inset-y-1 left-1/2 w-px bg-foreground" />
                </span>
                <span className="w-16 shrink-0 text-right text-xs text-muted-foreground tabular-nums">±{amount((to - from) / 2, unit)}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </Section>
  );

  const heat = worked?.sheet && heatA && heatB && (
    <Section
      title="Two at once"
      aside={
        <span className="flex min-w-0 items-center gap-1 text-xs">
          {(["a", "b"] as const).map((k) => (
            <select key={k} aria-label={k === "a" ? "Across" : "Up"} value={k === "a" ? a : b} onChange={(e) => setAgainst({ a, b, [k]: e.target.value })} className={cn(select, "w-24")}>
              {model.inputs.map((x) => (
                <option key={x.id} value={x.id}>{x.name}</option>
              ))}
            </select>
          ))}
        </span>
      }
    >
      <ModelHeat sheet={worked.sheet} a={heatA} b={heatB} goal={worked.of.model.goal ?? null} unit={unit} here={{ a: value(heatA.id), b: value(heatB.id) }} onSet={(x, y) => settle({ ...set, [heatA.id]: x, [heatB.id]: y })} />
    </Section>
  );

  const moved = model.inputs.filter((x) => [...cases.map((c) => c.set), set].some((s) => s[x.id] !== undefined && s[x.id] !== x.value));
  const columns = [{ id: "", name: "Saved", set: none }, ...cases, ...(trying ? [{ id: TRY, name: "Trying", set }] : [])];
  const ran = columns.map((c) => run(r, c.set));
  const versions = cases.length > 0 && (
    <Section title="Versions">
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Versions side by side">
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr>
              <td />
              {columns.map((c) => (
                <th key={c.id} scope="col" className={cn("px-2 py-1 text-right font-medium whitespace-nowrap", c.id === TRY && "text-muted-foreground")}>
                  {c.id && c.id !== TRY ? (
                    <span className="inline-flex items-center justify-end">
                      <Field label={`Name of ${c.name}`} value={c.name} size={Math.max(6, c.name.length)} onSay={(v) => v.trim() && change({ model: { cases: [{ id: c.id, name: v.trim().slice(0, 80) }] } })} className="text-right" />
                      <Button size="icon" variant="ghost" aria-label={`Take ${c.name} away`} className="size-6 pointer-coarse:size-11" onClick={() => change({ model: { cases: [{ id: c.id, gone: true }] } })}>
                        <X />
                      </Button>
                    </span>
                  ) : (
                    c.name
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {model.outputs.map((o) => (
              <tr key={o.id} className="border-t border-border">
                <th scope="row" className="py-1 text-left font-normal">{o.name}</th>
                {ran.map((x, i) => (
                  <td key={columns[i]?.id} className="px-2 py-1 text-right">{amount(last(x[o.id]), o.unit)}</td>
                ))}
              </tr>
            ))}
            {moved.map((x) => (
              <tr key={x.id} className="border-t border-border text-muted-foreground">
                <th scope="row" className="py-1 text-left font-normal">{x.name}</th>
                {columns.map((c) => (
                  <td key={c.id} className={cn("px-2 py-1 text-right", c.set[x.id] !== undefined && c.set[x.id] !== x.value && "text-foreground")}>{amount(c.set[x.id] ?? x.value, x.unit)}</td>
                ))}
              </tr>
            ))}
            <tr className="border-t border-border">
              <td />
              {columns.map((c) => (
                <td key={c.id} className="px-2 py-1 text-right">
                  {c.id && c.id !== TRY && (
                    <span className="inline-flex gap-1">
                      <Button size="sm" variant="ghost" className="px-2 text-xs pointer-coarse:min-h-11" aria-label={`Try ${c.name}`} onClick={() => settle(c.set)}>
                        Try
                      </Button>
                      <Button size="sm" variant="ghost" className="px-2 text-xs pointer-coarse:min-h-11" aria-label={`Make ${c.name} the saved numbers`} onClick={() => change({ model: { inputs: Object.entries(differs(model, c.set)).map(([id, v]) => ({ id, value: v })), cases: [{ id: TRY, gone: true }] } })}>
                        Use
                      </Button>
                    </span>
                  )}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </Section>
  );

  const numbers = (
    <div className="border-t border-border pt-1">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-expanded={editing} onClick={() => setEditing(!editing)} className="-ml-1 flex min-h-8 items-center gap-1 rounded-item px-1 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:min-h-11">
          <ChevronRight className={cn("size-3.5 transition-transform motion-reduce:transition-none", editing && "rotate-90")} aria-hidden="true" />
          Numbers and formulas
        </button>
        {!goal && (
          <Button size="sm" variant="ghost" className="pointer-coarse:min-h-11" onClick={() => change({ model: { goal: { out: main, at: Number((end * 2 || 100).toPrecision(2)) } } })}>
            Set a goal
          </Button>
        )}
      </div>
      {editing && <ModelNumbers model={model} onChange={(x) => change(x)} />}
    </div>
  );

  return (
    <div className="overflow-x-hidden overflow-y-auto overscroll-contain px-4 pb-4" style={{ height, width }}>
      {wide ? (
        <div className="grid grid-cols-[minmax(0,1fr)_300px] items-start gap-6">
          <div className="space-y-5">
            <div>
              {headline}
              {chart}
            </div>
            {needs}
            <div className={cn("grid gap-6", column >= 560 ? "grid-cols-2" : "grid-cols-1")}>
              {sure}
              {heat}
            </div>
          </div>
          <div className="space-y-5">
            {inputs}
            {matters}
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* The number stays in sight while the inputs under it are dragged. */}
          <div className="sticky top-0 z-raised -mb-5 bg-background pb-1">{headline}</div>
          <div>{chart}</div>
          {inputs}
          {needs}
          {sure}
          {matters}
          {heat}
        </div>
      )}
      <div className="space-y-5 pt-5">
        {versions}
        {numbers}
      </div>
    </div>
  );
}

const Row = memo(function Row({ x, value, saved, picked, onSlide, onSettle, onPick }: { x: Input; value: number; saved: number; picked: boolean; onSlide: (id: string, v: number) => void; onSettle: (n?: Numbers) => void; onPick: (id: string, name: string, more: boolean) => void }) {
  const range = useMemo(() => rangeOf(x), [x]);
  const s = span(x, value, range);
  const moved = value !== saved;
  return (
    <div className={cn("border-t border-border py-1.5", picked && "rounded-item ring-2 ring-selection")}>
      <div className="flex items-baseline gap-2 text-sm">
        <button type="button" aria-pressed={picked} onClick={(e) => onPick(`input:${x.id}`, x.name, e.shiftKey || e.metaKey)} className="min-w-0 flex-1 truncate rounded-item text-left outline-none focus-visible:ring-2 focus-visible:ring-selection">
          {x.name}
        </button>
        {moved && (
          <button type="button" aria-label={`Put ${x.name} back to ${amount(saved, x.unit)}`} onClick={() => ((n) => (onSlide(x.id, n), onSettle()))(saved)} className="shrink-0 rounded-item text-xs text-muted-foreground tabular-nums line-through outline-none hover:no-underline focus-visible:ring-2 focus-visible:ring-selection">
            {amount(saved, x.unit)}
          </button>
        )}
        <Field
          label={`${x.name} value`}
          inputMode="decimal"
          value={amount(value, x.unit)}
          size={Math.max(3, amount(value, x.unit).length)}
          onSay={(v) => {
            const n = readNumber(v);
            if (n === null) return;
            onSlide(x.id, n);
            onSettle();
          }}
          className="shrink-0 text-right font-medium"
        />
      </div>
      <input
        type="range"
        aria-label={x.name}
        aria-valuetext={amount(value, x.unit)}
        min={s.min}
        max={s.max}
        step={s.step}
        value={value}
        onChange={(e) => onSlide(x.id, Number(e.target.value))}
        onPointerUp={() => onSettle()}
        onPointerCancel={() => onSettle()}
        onKeyUp={() => onSettle()}
        onBlur={() => onSettle()}
        onKeyDown={(e) => !e.metaKey && !e.ctrlKey && e.key !== "Escape" && e.key !== "Tab" && e.stopPropagation()}
        className="block h-5 w-full cursor-ew-resize appearance-none bg-transparent outline-none pointer-coarse:h-11 [&::-moz-range-thumb]:size-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-foreground [&::-moz-range-track]:h-0.5 [&::-moz-range-track]:bg-border [&::-webkit-slider-runnable-track]:h-0.5 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:bg-border [&::-webkit-slider-thumb]:-mt-1.5 [&::-webkit-slider-thumb]:size-3.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-foreground [&::-webkit-slider-thumb]:ring-2 [&::-webkit-slider-thumb]:ring-background focus-visible:[&::-webkit-slider-thumb]:ring-selection pointer-coarse:[&::-webkit-slider-thumb]:-mt-2.5 pointer-coarse:[&::-webkit-slider-thumb]:size-5.5"
      />
      <div className="flex items-baseline justify-between gap-2 text-xs text-muted-foreground tabular-nums">
        <span>{amount(s.min, x.unit)}</span>
        <span className="flex min-w-0 items-center gap-1 truncate">
          {x.from ? (
            <span className="truncate">{x.from}</span>
          ) : (
            <>
              <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-(--area-customer)" />
              guess
            </>
          )}
        </span>
        <span>{amount(s.max, x.unit)}</span>
      </div>
    </div>
  );
});
