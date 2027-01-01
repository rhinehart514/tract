// What's being tried on a part and what came of it: the range somebody expected, hatched, and what was
// counted, solid, on one scale. Whether it helped is only ever read from the numbers. Going on with it or
// stopping is the person's.

import { useState } from "react";
import { shortDay } from "@core/dates.ts";
import type { Model } from "@core/operating.ts";
import type { StepData, Test } from "@core/path.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { axisOf, inHundred, stepBefore } from "./scale.ts";

const TOUCH = "pointer-coarse:h-11 pointer-coarse:text-base";

export function Range({ t, now = null, axis }: { t: Test; now?: number | null; axis?: number }) {
  const top = axis ?? axisOf([t], now);
  const x = (share: number) => `${Math.min(100, (share / top) * 100)}%`;
  return (
    <span role="img" aria-label={`Expected ${inHundred(t.low)} to ${inHundred(t.high)} in 100. ${t.cameSays}`} className="relative block h-5">
      <span className="absolute inset-x-0 top-1/2 h-px bg-border" />
      <span className="lab-guess absolute inset-y-0.5 rounded-item" style={{ left: x(t.low), width: `calc(${x(t.high)} - ${x(t.low)})`, minWidth: 4 }} />
      {now !== null && <span className="absolute inset-y-0 w-px bg-foreground/50" style={{ left: x(now) }} />}
      {t.came && <span className="absolute top-1/2 size-3 -translate-1/2 rounded-full bg-foreground ring-2 ring-background" style={{ left: x(t.came.value) }} />}
    </span>
  );
}
export const cameOf = (t: Test): string => (t.ended ? (t.ended.keep ? "Kept" : "Stopped") : t.came ? `${inHundred(t.came.value)} in 100 so far${t.came.of < 30 ? ", too few to judge" : ""}` : "Nothing back yet");

export function TestRow({ t, now, busy, end }: { t: Test; now: number | null; busy: boolean; end: ((keep: boolean) => void) | null }) {
  return (
    <li className="space-y-1">
      <p className="text-sm">{t.what}</p>
      <Range t={t} now={now} />
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-xs text-muted-foreground">Expected {inHundred(t.low)} to {inHundred(t.high)} in 100. <span className={t.came || t.ended ? "text-foreground" : ""}>{cameOf(t)}</span>{t.until && !t.ended ? `, judged ${shortDay(t.until)}` : ""}</p>
        {!t.ended && end && (
          <span className="flex gap-1.5">
            <Button size="sm" variant="secondary" aria-disabled={busy} className="pointer-coarse:min-h-11" onClick={() => !busy && end(true)}>Keep</Button>
            <Button size="sm" variant="ghost" aria-disabled={busy} className="pointer-coarse:min-h-11" onClick={() => !busy && end(false)}>Stop</Button>
          </span>
        )}
      </div>
    </li>
  );
}

const digits = (v: string) => v.replace(/[^\d.]/g, "");
// What to try, and what you'd expect of it. The numbers are theirs: none is filled in.
export function TryIt({ m, step, busy, start }: { m: Model; step: StepData; busy: boolean; start: (t: { what: string; low: number; high: number }) => void }) {
  const [what, setWhat] = useState("");
  const [low, setLow] = useState("");
  const [high, setHigh] = useState("");
  const before = stepBefore(m, step.id);
  const ok = what.trim().length >= 3 && low !== "" && high !== "" && Number(low) <= Number(high) && Number(high) <= 100;
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok && !busy) start({ what: what.trim(), low: Number(low), high: Number(high) });
      }}
    >
      <Input autoFocus value={what} maxLength={200} onChange={(e) => setWhat(e.target.value)} aria-label="What to try" placeholder={`To get more people to “${step.label}”`} className={TOUCH} />
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <span>I expect</span>
        <Input value={low} inputMode="decimal" onChange={(e) => setLow(digits(e.target.value))} aria-label="At worst, in 100" className={cn("w-16", TOUCH)} />
        <span>to</span>
        <Input value={high} inputMode="decimal" onChange={(e) => setHigh(digits(e.target.value))} aria-label="At best, in 100" className={cn("w-16", TOUCH)} />
        <span>in 100{before ? ` of “${before.label}”` : ""}</span>
        <Button type="submit" size="sm" aria-disabled={!ok || busy} className="ml-auto aria-disabled:opacity-50 pointer-coarse:min-h-11">Have Claude try it</Button>
      </div>
    </form>
  );
}
