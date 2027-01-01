// What's behind a part: what was tried on it and what came, what people said about it, what was paid, and
// what's counted on the way through. Nobody filed any of it here. It's put with the part when it's read
// (src/core/known.ts), and an agent reads the same thing at the part's address.

import { useState, type ReactNode } from "react";
import { addressOf } from "@protocol/client.ts";
import { shortDay } from "@core/dates.ts";
import type { Known } from "@core/known.ts";
import { count } from "@core/numbers.ts";
import { cash, type Model, type Part } from "@core/operating.ts";
import type { StepData } from "@core/path.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLookAt } from "@/lab/shell/data";
import { hashOf } from "@/now/where";
import type { Doing } from "./Picked";
import { stepBefore, testable } from "./scale.ts";
import { TestRow, TryIt } from "./Tests";

const FEW = 3;
const LINK = "rounded-item underline decoration-border underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-selection";

function Some<T>({ name, of, children }: { name: string; of: T[]; children: (x: T) => ReactNode }) {
  const [all, setAll] = useState(false);
  if (!of.length) return null;
  return (
    <section aria-label={name} className="space-y-1.5">
      <h3 className="text-xs text-muted-foreground">{name}</h3>
      <ul className="space-y-2">{(all ? of : of.slice(0, FEW)).map(children)}</ul>
      {of.length > FEW && !all && <button type="button" className={`${LINK} text-xs text-muted-foreground pointer-coarse:py-2`} onClick={() => setAll(true)}>{of.length - FEW} more</button>}
    </section>
  );
}

// Nothing counts it yet: an agent can be put on that, and until then somebody can say what they think.
function Uncounted({ m, step, busy, act }: { m: Model; step: StepData; busy: boolean; act: Doing }) {
  const [v, setV] = useState("");
  const before = stepBefore(m, step.id);
  const guess = m.path.assumptions.filter((a) => a.what === step.id).at(-1);
  const ok = v !== "" && Number(v) >= 0 && Number(v) <= 100;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-sm">Nobody counts “{step.label}”.</p>
        <Button size="sm" variant="secondary" aria-disabled={busy} className="pointer-coarse:min-h-11" onClick={() => !busy && act.say("work", { ask: `Record how many reach “${step.label}”: ${step.connect ?? "count it"}. Say what you changed. Nothing gets published without my yes.`.slice(0, 1000) })}>Have Claude count it</Button>
      </div>
      {before && (
        <form
          className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground"
          onSubmit={(e) => {
            e.preventDefault();
            if (ok && !busy) act.say("assume-step", { what: step.id, value: Number(v) });
          }}
        >
          <span>{guess ? `${guess.person ? "You think" : `${guess.by} thinks`} ${Math.round(guess.value * 1000) / 10} in 100 do. Or` : "I'd guess"}</span>
          <Input value={v} inputMode="decimal" onChange={(e) => setV(e.target.value.replace(/[^\d.]/g, ""))} aria-label={`How many in 100 reach “${step.label}”`} className="h-8 w-16 pointer-coarse:h-11 pointer-coarse:text-base" />
          <span>in 100 do</span>
          <Button type="submit" size="sm" variant="ghost" aria-disabled={!ok || busy} className="aria-disabled:opacity-50 pointer-coarse:min-h-11">Use that</Button>
        </form>
      )}
    </div>
  );
}

export function Behind({ p, m, busy, act }: { p: Part; m: Model; busy: boolean; act: Doing }) {
  const { seen } = useLookAt(addressOf(m.space, "part", p.id));
  const known = (seen?.thing?.data as unknown as { known?: Known } | undefined)?.known;
  const [trying, setTrying] = useState(false);
  if (!known) return null;
  const counted = known.steps.filter((s) => s.number);
  const dark = known.steps.find((s) => !s.number);
  const on = testable(m, known.steps);
  const most = Math.max(1, ...known.paid.map((x) => x.n));
  const begin = (t: { what: string; low: number; high: number }) => {
    if (!on) return;
    act.test(on, t);
    setTrying(false);
  };
  return (
    <div className="space-y-3.5 border-t border-border pt-3 empty:hidden">
      <Some name="Counted on the way" of={counted}>
        {(s) => (
          <li key={s.id} className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate">{s.label}{s.broke && <span className="text-destructive"> · fell {shortDay(s.broke.day)}</span>}</span>
            <span className="shrink-0 tabular-nums"><span className="font-medium">{count(s.number?.value ?? 0)}</span> <span className="text-xs text-muted-foreground">{s.number?.days ? `in ${s.number.days} days` : "to date"}</span></span>
          </li>
        )}
      </Some>
      {dark && <Uncounted key={dark.id} m={m} step={dark} busy={busy} act={act} />}
      <Some name="Tried on it" of={known.tests}>
        {(t) => <TestRow key={t.at} t={t} now={((s) => (s?.rate?.enough ? s.rate.value : null))(m.path.steps.find((x) => x.id === t.step))} busy={busy} end={(keep) => act.say("end-bet", { bet: t.at, keep })} />}
      </Some>
      <Some name="Tried beside it" of={known.tries}>
        {(t) => <li key={t.at} className="flex items-baseline justify-between gap-3 text-sm"><a href={hashOf(t.at)} className={`${LINK} min-w-0 truncate`}>{t.name}</a><span className="shrink-0 text-xs text-muted-foreground">{t.got || "Nobody has answered yet"}</span></li>}
      </Some>
      <Some name="What was paid" of={known.paid}>
        {(x) => (
          <li key={x.amount} className="grid grid-cols-[4.5rem_1fr_auto] items-center gap-2 text-sm tabular-nums">
            <span className="font-medium">{cash(x.amount, m.unit)}</span>
            <span aria-hidden="true" className="h-2 rounded-full bg-(--ink)" style={{ width: `${Math.max(4, (x.n / most) * 100)}%` }} />
            <span className="text-xs text-muted-foreground">{x.n} {x.n === 1 ? "sale" : "sales"}</span>
          </li>
        )}
      </Some>
      <Some name="What people said" of={known.said}>
        {(s) => <li key={`${s.at}${s.says}`} className="text-sm"><span className="line-clamp-3">“{s.says}”</span><a href={hashOf(s.at)} className={`${LINK} text-xs text-muted-foreground`}>{s.who}, {shortDay(s.day)}</a></li>}
      </Some>
      <Some name="What changed" of={known.changes}>
        {(c) => <li key={`${c.day}${c.says}`} className="flex gap-3 text-sm"><span className="w-12 shrink-0 text-muted-foreground tabular-nums">{shortDay(c.day)}</span><span className="line-clamp-2 min-w-0">{c.says}</span></li>}
      </Some>
      {on && (trying ? <TryIt m={m} step={on} busy={busy} start={begin} /> : <Button size="sm" variant="secondary" className="pointer-coarse:min-h-11" onClick={() => setTrying(true)}>Try something here</Button>)}
    </div>
  );
}
