// Starting bets on one step, several at once. Each says what's tried and what it's expected to do, in
// the person's own numbers: none is filled in for them. An agent is put on each only if they say so.

import { useState } from "react";
import type { StepData, SystemData } from "@core/systemread.ts";
import { shortDay } from "@core/dates.ts";
import { sayMine } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { say } from "../system/say.ts";
import { FIELD, QUIET, SOLID } from "../business/Forms.tsx";
import { bettable, inHundred, stepToStart } from "./bets.ts";

interface Line {
  what: string;
  low: string;
  high: string;
}
const EMPTY: Line = { what: "", low: "", high: "" };
// Kinds of thing to try at a step, offered as words to start from. Never numbers.
const IDEAS: Partial<Record<StepData["role"], string[]>> = {
  visit: ["Rewrite the titles of the pages shown most", "A tool page people search for", "Answer the question in the first line"],
  try: ["Put the tool at the top of the page", "Show a worked example before they type", "Ask for one number, not five"],
  join: ["Join with just an email", "Show what they get before asking", "Ask after they've had something"],
  ask: ["A form of three fields", "A price shown up front", "A phone number on every page"],
  pay: ["A lower first price", "Pay after the first result", "A yearly price"],
  stay: ["A weekly note with what's new", "Remind them before it lapses", "One thing worth coming back for"],
  told: ["A short note about their own problem", "Offer to do it for them once", "Send the result, not the pitch"],
};
const ok = (l: Line) => l.what.trim().length >= 3 && l.low !== "" && l.high !== "" && Number(l.low) <= Number(l.high) && Number(l.high) <= 100;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const digits = (v: string) => v.replace(/[^\d.]/g, "");

export function Start({ data, step, what, left, onStep, onDone }: { data: SystemData; step: string | null; what: string | null; left: number | null; onStep: (id: string) => void; onDone?: (() => void) | undefined }) {
  const at = stepToStart(data, step);
  const to = data.steps.find((s) => s.id === at);
  const i = data.steps.findIndex((s) => s.id === at);
  const from = data.steps[i - 1];
  const [lines, setLines] = useState<Line[]>(() => [{ ...EMPTY, what: what ?? "" }, EMPTY, EMPTY]);
  const [agents, setAgents] = useState(true);
  const [until, setUntil] = useState(() => isoDay(Date.now() + 14 * 86_400_000));
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  if (!to || !from) return <p className="text-sm text-muted-foreground">This business has one step, so there's no share between two to bet on.</p>;
  const ready = lines.filter(ok);
  const half = lines.some((l) => !ok(l) && l.what.trim());
  const set = (k: number, next: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === k ? { ...l, ...next } : l)));
  const hints = IDEAS[to.role] ?? [];
  const now = to.rate?.enough ? to.rate.value : null;

  const start = async () => {
    setBusy(true);
    const out: string[] = [];
    let failed = 0;
    for (const l of ready) {
      let work: string | undefined;
      if (agents) {
        const ask = `${l.what.trim().replace(/[.]+$/, "")}. This is a bet on getting more people from “${from.label}” to “${to.label}”: I expect ${l.low} to ${l.high} in 100 to get there. Do what can be done without sending or publishing anything, and say what you did.`;
        const r = await sayMine({ space: data.space, act: "work", on: data.space, input: { ask: ask.slice(0, 1000) } }).catch(() => null);
        if (r?.was === "done") {
          work = /[^\s:/]+\/work\/\d+/.exec(r.says)?.[0];
          if (!/started:/.test(r.says)) out.push(r.says);
        } else failed++;
      }
      const kept = await say(data.space, "expect", { step: to.id, what: l.what.trim(), low: Number(l.low), high: Number(l.high), ...(until ? { until } : {}), ...(work ? { work } : {}) });
      if (kept === null) failed++;
    }
    setBusy(false);
    setSaid(failed ? "Some of it wasn't taken. What was is below." : (out[0] ?? ""));
    if (!failed) {
      setLines([EMPTY, EMPTY, EMPTY]);
      onDone?.();
    }
  };

  return (
    <form
      aria-label={`Bets on ${to.label}`}
      onSubmit={(e) => {
        e.preventDefault();
        if (ready.length && !half) void start();
      }}
      className="text-sm"
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span>Get more from “{from.label}” to</span>
        <select aria-label="Which step" value={at} onChange={(e) => onStep(e.target.value)} className={cn(FIELD, "max-w-full font-medium")}>
          {bettable(data).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
        <span className="text-muted-foreground">{now !== null ? `today ${inHundred(now)} in 100 do` : "nobody counts how many do yet"}</span>
      </div>
      <div className="mt-3 space-y-2">
        {lines.map((l, k) => (
          <div key={k} className="flex flex-wrap items-center gap-2">
            <input aria-label={`Bet ${k + 1}: what you'll try`} value={l.what} onChange={(e) => set(k, { what: e.target.value })} placeholder={hints[k] ?? "Another way"} maxLength={200} className={cn(FIELD, "min-w-0 flex-1 basis-72")} />
            <span className="flex items-center gap-1.5 whitespace-nowrap text-muted-foreground">
              expect
              <input aria-label={`Bet ${k + 1}: at worst, in 100`} inputMode="decimal" value={l.low} onChange={(e) => set(k, { low: digits(e.target.value) })} className={cn(FIELD, "w-16 text-foreground")} />
              to
              <input aria-label={`Bet ${k + 1}: at best, in 100`} inputMode="decimal" value={l.high} onChange={(e) => set(k, { high: digits(e.target.value) })} className={cn(FIELD, "w-16 text-foreground")} />
              in 100
            </span>
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
        <label className="flex items-center gap-2 pointer-coarse:py-2">
          <input type="checkbox" checked={agents} onChange={(e) => setAgents(e.target.checked)} className="size-4 accent-foreground" />
          <span>Put an agent on each{left !== null ? <span className="text-muted-foreground">, ${left.toFixed(2)} left today</span> : null}</span>
        </label>
        <label className="flex items-center gap-2 text-muted-foreground">
          judge by
          <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} aria-label="Judge them by" className={cn(FIELD, "text-foreground")} />
          {until ? <span className="sr-only">{shortDay(until)}</span> : null}
        </label>
        <span className="ml-auto flex items-center gap-2">
          {half && <span className="text-muted-foreground">Each one needs what you expect.</span>}
          {onDone && <button type="button" onClick={onDone} className={QUIET}>Cancel</button>}
          <button type="submit" disabled={!ready.length || half || busy} className={SOLID}>{busy ? "Starting" : ready.length > 1 ? `Start ${ready.length} bets` : "Start the bet"}</button>
        </span>
      </div>
      {said && <p role="status" className="mt-2 text-muted-foreground">{said}</p>}
    </form>
  );
}
