// Comparisons, each drawn for what's compared: businesses against an amount as distances to cover,
// tests pinned to the step they'd move, bets as what was expected against what came, and anything else
// side by side.

import { useState } from "react";
import { addressOf, partsOfAddress } from "@protocol/client.ts";
import { sayMine } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { hashOf } from "@/now/where";
import { note } from "../../lab/shell/ctx";
import { receiptWords, useLineup } from "../../lab/shell/data";
import { count, FOCUSABLE, SMALL, type DrawProps } from "./draw";
import { firstNumber, logHeight } from "./geometry";
import { LineupGrid } from "./Lineup";
import { useWidth } from "./useWidth";

const cell = (surface: DrawProps["surface"], o: string, r: string): string => String(surface.cells?.[`${o}.${r}`]?.value ?? "");
const spaceOfOption = (o: { id: string; at?: string }) => (o.at ? partsOfAddress(o.at).space : o.id);

// What an amount takes of each: who arrives today against how many would have to buy, on one scale.
export function Routes({ surface, picked, onPick }: DrawProps) {
  const [ref, width] = useWidth();
  const narrow = width < 560;
  const rows = (surface.options ?? []).map((o) => {
    const today = firstNumber(cell(surface, o.id, "today"));
    const need = cell(surface, o.id, "need") === "Can't say" ? null : firstNumber(cell(surface, o.id, "need"));
    return { o, today: /Not measured/.test(cell(surface, o.id, "today")) ? null : today, need };
  });
  const most = Math.max(10, ...rows.flatMap((r) => [r.today ?? 0, r.need ?? 0]));
  const at = (v: number) => logHeight(v, most, 100, 1);
  return (
    <div ref={ref}>
      <ul>
        {rows.map(({ o, today, need }) => {
          const on = picked.has(`${o.at}#`);
          return (
            <li key={o.id} className={cn("grid items-center gap-x-5 gap-y-2 border-t border-border py-4 first:border-t-0", narrow ? "grid-cols-1" : "grid-cols-[11rem_1fr_13rem]")}>
              <div>
                <button type="button" aria-pressed={on} onClick={() => o.at && onPick(o.at, o.name)} className={cn("rounded-item text-base font-medium", FOCUSABLE, on && "ring-2 ring-selection")}>{o.name}</button>
                <p className="text-sm text-muted-foreground">{cell(surface, o.id, "price")}</p>
              </div>
              <div className="relative h-9">
                {today === null ? <span className="lab-unknown absolute inset-x-0 top-1/2 h-3 -translate-y-1/2 rounded-full" /> : <span className="lab-measured absolute top-1/2 left-0 h-3 -translate-y-1/2 rounded-full" style={{ width: `${at(today)}%` }} />}
                {need !== null && <span aria-hidden className="lab-need absolute top-0 bottom-0 w-4 -translate-x-1/2 rounded-full" style={{ left: `${at(need)}%` }} />}
              </div>
              <div className="text-sm">
                <p>{need === null ? <span className="text-muted-foreground">No price, so it can't be worked back</span> : <><span className="font-medium text-selection-ink">{cell(surface, o.id, "need")}</span></>}</p>
                <p className="text-muted-foreground">{today === null ? "Who arrives isn't measured" : `${cell(surface, o.id, "today")}${need !== null ? `, ${cell(surface, o.id, "share")}` : ""}`}</p>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-xs text-muted-foreground">Solid is who arrives a month, the blue mark is how many would have to buy, on a log scale. No payment is counted for any of them.</p>
    </div>
  );
}

// Tests ready to run, each on the step it would move, in the order money flows.
export function Tests({ surface, space, picked, onPick }: DrawProps) {
  const [done, setDone] = useState<Record<string, string>>({});
  const steps = [...new Set((surface.options ?? []).map((o) => cell(surface, o.id, "step")))];
  const start = (id: string, name: string, at: string) => {
    void sayMine({ space, act: "work", on: space, input: { ask: `${name}. This is about ${at}.` } }).then(
      (r) => {
        const out = receiptWords(r);
        setDone((d) => ({ ...d, [id]: out.says }));
      },
      (e: Error) => note(e.message, true),
    );
  };
  return (
    <div>
      <ol className="relative grid gap-x-5 gap-y-6 sm:grid-flow-col sm:auto-cols-fr">
        {steps.map((step) => {
          const here = (surface.options ?? []).filter((o) => cell(surface, o.id, "step") === step);
          const first = here[0];
          const measured = first ? !/not measured/i.test(cell(surface, first.id, "today")) : false;
          return (
            <li key={step} className="min-w-0">
              <div className={cn("h-2 rounded-full", measured ? "lab-measured" : "lab-unknown")} />
              <p className="mt-2 text-sm font-medium">{step}</p>
              <p className="text-sm text-muted-foreground">{first ? cell(surface, first.id, "today") : ""}</p>
              <ul className="mt-3 space-y-4">
                {here.map((o) => {
                  const on = picked.has(`${surface.id}#${o.id}`);
                  const needs = cell(surface, o.id, "needs");
                  return (
                    <li key={o.id} className="border-l-2 border-foreground pl-3">
                      <button type="button" aria-pressed={on} onClick={() => o.at && onPick(o.at, o.name, false)} className={cn("block rounded-item text-left text-sm leading-snug", FOCUSABLE)}>{o.name}</button>
                      <p className="mt-1 text-xs text-muted-foreground">{needs === "Something connected" ? "Takes something connected" : needs === "You send it" ? "You send it" : "An agent, inside today's budget"} · judged by {cell(surface, o.id, "read").toLowerCase()}</p>
                      {done[o.id] ? <p role="status" className="mt-1.5 text-sm">{done[o.id]}</p> : needs !== "You send it" && o.at && <button type="button" className={cn(SMALL, "mt-2")} onClick={() => start(o.id, o.name, o.at as string)}>{needs === "Something connected" ? "Set it up" : "Try it"}</button>}
                    </li>
                  );
                })}
              </ul>
            </li>
          );
        })}
      </ol>
      <p className="mt-4 text-xs text-muted-foreground">None has an expected number yet. Say one, and what's measured is set beside it.</p>
    </div>
  );
}

const range = (s: string): [number, number] | null => {
  const m = /([\d.]+)% to ([\d.]+)%/.exec(s);
  return m ? [Number(m[1]), Number(m[2])] : null;
};
export function Bets({ things, picked, onPick }: DrawProps) {
  const value = (i: number, id: string) => String(things[i]?.values?.find((v) => v.id === id)?.value ?? "");
  return (
    <ul>
      {things.map((t, i) => {
        const expected = range(value(i, "expected"));
        const came = /^([\d.]+)%/.exec(value(i, "came"));
        const top = Math.max(10, (expected?.[1] ?? 0) * 1.4, Number(came?.[1] ?? 0) * 1.4);
        return (
          <li key={t.at} data-thing={t.at} className="grid gap-x-5 gap-y-1 border-t border-border py-3 first:border-t-0 sm:grid-cols-[1fr_14rem]">
            <div className="min-w-0">
              <button type="button" aria-pressed={picked.has(`${t.at}#`)} onClick={(e) => onPick(t.at, t.name, e.shiftKey)} className={cn("block rounded-item text-left text-sm font-medium", FOCUSABLE)}>{t.name}</button>
              <p className="text-sm text-muted-foreground">{value(i, "step")} · {t.says}</p>
            </div>
            <div>
              {expected ? (
                <>
                  <div className="relative h-4">
                    <span className="lab-guess absolute inset-y-0 rounded-sm" style={{ left: `${(expected[0] / top) * 100}%`, width: `${((expected[1] - expected[0]) / top) * 100}%` }} />
                    {came && <span className="lab-measured absolute inset-y-0 w-1" style={{ left: `${(Number(came[1]) / top) * 100}%` }} />}
                  </div>
                  <p className="text-xs text-muted-foreground">Expected {value(i, "expected")} · {value(i, "came")}</p>
                </>
              ) : (
                <p className="text-sm">{value(i, "came")}<span className="block text-xs text-muted-foreground">{value(i, "expected")}</span></p>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

// Every business on the same steps.
export function Where({ surface }: DrawProps) {
  const lineup = useLineup();
  const only = (surface.at ?? []).map((a) => partsOfAddress(a).space);
  if (!lineup) return <p className="text-sm text-muted-foreground">Reading every business</p>;
  return <LineupGrid lineup={lineup} {...(only.length ? { only } : {})} />;
}

export function Costs({ surface }: DrawProps) {
  const options = surface.options ?? [];
  const spent = options.map((o) => firstNumber(cell(surface, o.id, "agents")) ?? 0);
  const most = Math.max(1, ...spent);
  return (
    <ul className="space-y-3">
      {options.map((o, i) => (
        <li key={o.id} className="grid grid-cols-[9rem_1fr] items-center gap-4 text-sm sm:grid-cols-[11rem_1fr_10rem]">
          <a href={hashOf(addressOf(spaceOfOption(o)))} className={cn("truncate rounded-item font-medium", FOCUSABLE)}>{o.name}</a>
          <span className="flex items-center gap-2"><span className="lab-measured h-3 rounded-sm" style={{ width: `${Math.max(1, (spent[i] ?? 0) / most * 85)}%` }} /><span className="tabular-nums">${(spent[i] ?? 0).toFixed(2)}</span></span>
          <span className="text-muted-foreground max-sm:col-start-2">Money in: {cell(surface, o.id, "money").toLowerCase()}</span>
        </li>
      ))}
    </ul>
  );
}

// Anything else, side by side: options across, what's compared down.
export function Sides({ surface, things, picked, onPick }: DrawProps) {
  const options = [...(surface.options ?? []), ...things.filter((t) => !(surface.options ?? []).some((o) => o.at === t.at)).map((t) => ({ id: t.at, name: t.name, at: t.at }))];
  const rows = surface.rows ?? [];
  const thing = (at?: string) => things.find((t) => t.at === at);
  return (
    <div className="overflow-x-auto">
      <div className="grid gap-x-4" style={{ gridTemplateColumns: `repeat(${Math.max(1, options.length)}, minmax(12rem, 1fr))` }}>
        {options.map((o) => {
          const t = thing(o.at);
          const on = picked.has(`${o.at}#`);
          return (
            <div key={o.id} className="border-t-2 border-foreground pt-2">
              <button type="button" aria-pressed={on} onClick={(e) => o.at && onPick(o.at, o.name, e.shiftKey)} className={cn("rounded-item text-left text-sm font-medium", FOCUSABLE, on && "ring-2 ring-selection")}>{o.name}</button>
              {!rows.length && t && <p className="mt-1 text-sm text-muted-foreground">{t.says}</p>}
              <dl className="mt-2 space-y-2">
                {rows.map((r) => (
                  <div key={r.id}>
                    <dt className="text-xs text-muted-foreground">{r.name}</dt>
                    <dd className="text-sm">{cell(surface, o.id, r.id) || <span className="text-muted-foreground">nothing yet</span>}</dd>
                  </div>
                ))}
                {!rows.length && (t?.values ?? []).filter((v) => v.value !== null).slice(0, 5).map((v) => (
                  <div key={v.id}>
                    <dt className="text-xs text-muted-foreground">{v.label}</dt>
                    <dd className="text-sm tabular-nums">{typeof v.value === "number" ? count(v.value) : v.value}{v.unit ? ` ${v.unit}` : ""}</dd>
                  </div>
                ))}
              </dl>
            </div>
          );
        })}
      </div>
      {!options.length && <p className="text-sm text-muted-foreground">Nothing to compare yet.</p>}
    </div>
  );
}
