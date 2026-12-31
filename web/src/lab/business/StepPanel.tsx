// One step, opened where it is: its number and where that came from, its weeks, everything acting on
// it, and what can be said or done about it. The channel above stays in view.

import { useEffect, useRef, useState } from "react";
import type { StepData, SystemData } from "@core/systemread.ts";
import { count, percent } from "@core/system.ts";
import { shortDay } from "@core/dates.ts";
import { addressOf } from "@protocol/client.ts";
import { experimentsHash } from "@/now/where";
import { readable, sourceOf } from "../system/model.ts";
import { setHere } from "../shell/ctx";
import { ActButtons } from "../acts/ActButtons.tsx";
import { useOnceAt } from "../shell/data";
import { say } from "../system/say.ts";
import { FIELD, QUIET, SOLID } from "./Forms.tsx";

const LINK = "rounded-item text-left underline decoration-border underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring/60";

export function StepPanel({ data, step, onClose, onOpen }: { data: SystemData; step: StepData; onClose: () => void; onOpen: (at: string) => void }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [step.id]);
  const i = data.steps.findIndex((s) => s.id === step.id);
  const before = i > 0 && data.steps[i - 1]?.route === step.route ? data.steps[i - 1] : undefined;
  const assumed = data.assumptions.filter((a) => a.what === step.id).at(-1);
  const experiments = data.experiments.filter((x) => x.step === step.id);
  const also = data.constraint.also.filter((a) => a.step === step.id);
  const acting = step.acting.filter((a) => a.is !== "experiment");
  const work = step.could.filter((c) => ["work", "code", "find", "draft", "predict"].includes(c.act));
  const [busy, setBusy] = useState(false);
  const at = addressOf(data.space, "system-step", step.id);
  const can = useOnceAt(at).seen?.thing?.can;
  const open = async (words: string) => {
    setBusy(true);
    setHere({ composing: { words, panes: [], space: data.space } });
    const said = await say(data.space, "intend", { text: words.slice(0, 300), selected: at });
    setBusy(false);
    const made = said && /\S+\/workspace\/\S+?(?=\.?$)/.exec(said)?.[0];
    if (made) onOpen(made);
    else setHere({ composing: null });
  };
  return (
    <section ref={ref} tabIndex={-1} aria-label={step.label} onKeyDown={(e) => e.key === "Escape" && !e.defaultPrevented && onClose()} className="rounded-panel bg-background p-5 shadow-card outline-none">
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <Rename data={data} step={step} />
        <p className="text-sm text-muted-foreground">{step.by === "worked out" ? "Step worked out from how it earns" : `Step set by ${step.by}`}</p>
        <button type="button" onClick={onClose} className={`${QUIET} -my-2 ml-auto`}>
          Close
        </button>
      </header>
      {also.map((a) => (
        <p key={a.says} className="mt-2 max-w-2xl text-sm">
          {a.says}
        </p>
      ))}

      <div className="mt-4 grid gap-x-10 gap-y-6 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className="min-w-0 text-sm">
          <h3 className="font-medium">{step.number ? "The number" : "Nobody counts this yet"}</h3>
          {step.number && <p className="mt-1 text-2xl font-medium tracking-tight tabular-nums">{count(step.number.value)}</p>}
          {sourceOf(step).map((l) => (
            <p key={l} className="mt-1 text-muted-foreground">
              {l}
            </p>
          ))}
          {step.rate && before && (
            <p className="mt-2">
              {percent(step.rate.value)} of “{before.label}” get here{step.rate.enough ? "." : ", too few to mean much yet."}
            </p>
          )}
          {!step.rate && step.rateMissing && <p className="mt-2 text-muted-foreground">{step.rateMissing}</p>}
          {step.broke && (
            <div className="mt-3">
              <p className="text-destructive">
                Fell {shortDay(step.broke.day)}: {count(step.broke.before)} a day to {count(step.broke.now)}.
              </p>
              {step.broke.where?.map((w) => (
                <p key={w.name} className="mt-1 flex gap-3 tabular-nums">
                  <span className="min-w-0 flex-1 truncate">{w.name}</span>
                  <span className="text-muted-foreground">
                    {count(w.before)} to {count(w.after)} a day
                  </span>
                </p>
              ))}
            </div>
          )}
          {step.weeks.length > 0 && <Weeks step={step} />}
        </div>

        <div className="min-w-0 text-sm">
          <h3 className="font-medium">What's acting on it</h3>
          {acting.length === 0 && <p className="mt-1 text-muted-foreground">Nothing Tract knows of.</p>}
          <ul className="mt-1 max-h-72 divide-y divide-border overflow-y-auto">
            {acting.map((a) => (
              <li key={a.at + a.name} className="py-2">
                <button type="button" onClick={() => onOpen(a.at)} className={`${LINK} block no-underline hover:underline`}>
                  {readable(a.name)}
                </button>
                <p className="text-xs text-muted-foreground">{readable(a.says)}</p>
              </li>
            ))}
          </ul>
          {experiments.length > 0 && (
            <>
              <h3 className="mt-4 font-medium">Being tried</h3>
              {experiments.map((x) => (
                <p key={x.at} className="mt-2">
                  {x.what}
                  <span className="block text-xs text-muted-foreground">
                    Expected {Math.round(x.low * 100)} to {Math.round(x.high * 100)} in 100. {x.cameSays} {x.worth.says}
                  </span>
                </p>
              ))}
            </>
          )}
        </div>

        <div className="min-w-0 space-y-5 text-sm">
          {work.length > 0 && (
            <div>
              <h3 className="font-medium">Work on it</h3>
              <ul className="mt-1 space-y-1.5">
                {work.map((c) => (
                  <li key={c.says}>
                    <button type="button" disabled={busy} onClick={() => void open(`${c.says} (${step.label})`)} className={LINK}>
                      {c.says}
                    </button>
                  </li>
                ))}
              </ul>
              <p className="mt-1.5 text-xs text-muted-foreground">Opens a workspace beside this step. Nothing runs or goes out from here.</p>
            </div>
          )}
          {can && <ActButtons on={at} can={can} name={step.label} small />}
          {before && !step.number && <Guess data={data} step={step} before={before} had={assumed ? Math.round(assumed.value * 1000) / 10 : null} />}
          {before && (
            <a href={experimentsHash(data.space, { step: step.id })} className={`${QUIET} -ml-3 inline-block ring-1 ring-border`}>
              {experiments.length ? "Bets on this step" : "Start bets on this step"}
            </a>
          )}
        </div>
      </div>
    </section>
  );
}

// The weeks as columns, oldest first, on a scale that starts at none.
function Weeks({ step }: { step: StepData }) {
  const top = Math.max(...step.weeks.map((w) => w.value), 1);
  const changed = step.weeks.filter((w) => w.changes?.length);
  return (
    <figure className="mt-3 text-xs tabular-nums">
      <figcaption className="pb-1 text-muted-foreground">By week, top of the scale {count(top)}</figcaption>
      <ol className="flex h-28 items-end gap-1 border-b border-foreground/25">
        {step.weeks.map((w) => (
          <li key={w.from} className="flex h-full min-w-0 flex-1 flex-col justify-end text-center" aria-label={`Week from ${shortDay(w.from)}: ${count(w.value)}`}>
            <span aria-hidden="true">{count(w.value)}</span>
            <span aria-hidden="true" className={w.changes?.length ? "block rounded-t-sm bg-foreground" : "block rounded-t-sm bg-foreground/55"} style={{ height: `${Math.max(1, (w.value / top) * 80)}%` }} />
          </li>
        ))}
      </ol>
      <p aria-hidden="true" className="mt-1 flex justify-between text-muted-foreground">
        <span>{shortDay(step.weeks[0]?.from ?? "")}</span>
        <span>{shortDay(step.weeks.at(-1)?.from ?? "")}</span>
      </p>
      {changed.map((w) => (
        <p key={w.from} className="mt-1 text-muted-foreground">
          {shortDay(w.from)}: {w.changes?.[0]}
        </p>
      ))}
    </figure>
  );
}

function Rename({ data, step }: { data: SystemData; step: StepData }) {
  const [at, setAt] = useState<string | null>(null);
  if (at === null)
    return (
      <h2 className="text-base font-medium">
        <button type="button" aria-label={`${step.label}: change what this step is called`} onClick={() => setAt(step.label)} className={LINK}>
          {step.label}
        </button>
      </h2>
    );
  return (
    <form
      className="flex flex-wrap gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const label = at.trim();
        if (!label || label === step.label) return setAt(null);
        void say(data.space, "set-system", { steps: [{ id: step.id, label: label.slice(0, 60) }] }).then((ok) => ok !== null && setAt(null));
      }}
    >
      <input autoFocus aria-label="What this step is called" value={at} onChange={(e) => setAt(e.target.value)} onKeyDown={(e) => e.key === "Escape" && (e.preventDefault(), setAt(null))} className={FIELD} />
      <button type="submit" className={SOLID}>
        Rename
      </button>
    </form>
  );
}

function Guess({ data, step, before, had }: { data: SystemData; step: StepData; before: StepData; had: number | null }) {
  const [v, setV] = useState(had === null ? "" : String(had));
  const [why, setWhy] = useState("");
  const ok = v !== "" && Number(v) >= 0 && Number(v) <= 100;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) void say(data.space, "assume-step", { what: step.id, value: Number(v), why: why.trim() });
      }}
    >
      <h3 className="font-medium">Your guess</h3>
      <p className="mt-1 flex flex-wrap items-center gap-2">
        <input aria-label={`How many in 100 reach ${step.label}`} inputMode="decimal" value={v} onChange={(e) => setV(e.target.value.replace(/[^\d.]/g, ""))} className={`${FIELD} w-16`} />
        <span>in 100 of “{before.label}” get here</span>
      </p>
      <p className="mt-2 flex gap-2">
        <input aria-label="Why you think so" value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Because…" className={`${FIELD} flex-1`} />
        <button type="submit" disabled={!ok} className={SOLID}>
          Keep
        </button>
        {had !== null && (
          <button type="button" className={QUIET} onClick={() => void say(data.space, "assume-step", { what: step.id, value: null }).then((r) => r !== null && setV(""))}>
            Clear guess
          </button>
        )}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">Drawn hatched, as a guess, until something measures it.</p>
    </form>
  );
}
