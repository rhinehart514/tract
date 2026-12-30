// What an idea comes to if its guesses hold, and what happens when they don't: the ground in profile.
// Along the bottom, how many of 100 buy; the slope is what's left at each, out of the water where it
// covers its cost. Move a number and it all follows; nothing is kept, or seen by anyone else, until you
// say so.

import { useId, useState } from "react";
import type { Address, Can, Value } from "@protocol/types.ts";
import { money, workOut, type Sums } from "@core/ideas.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { askFor, askId } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { readNumber as read, type Typed } from "./ground";
import { Sea, useSize } from "./Land";
import { spaceOf } from "./where";

const FIELDS: { k: keyof Sums; label: string; money?: boolean }[] = [
  { k: "people", label: "Reached in a month" },
  { k: "buy", label: "Of 100, how many buy" },
  { k: "price", label: "Each pays", money: true },
  { k: "cost", label: "Cost that month", money: true },
];
// These are drawn here, so the place's other facts leave them out.
export const isSum = (v: Value): boolean => v.id === "left" || v.id === "because" || v.id.startsWith("sum-");

export function Worth({ at, can, values, typed, onType }: { at: Address; can: Can; values: Value[]; typed: Typed; onType: (t: Typed | null) => void }) {
  const id = useId();
  const kept = (k: keyof Sums) => values.find((v) => v.id === `sum-${k}`)?.value;
  const [because, setBecause] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ says: string; bad: boolean } | null>(null);
  const text = (k: keyof Sums) => typed[k] ?? (kept(k) === undefined || kept(k) === null ? "" : String(kept(k)));
  const n = Object.fromEntries(FIELDS.map(({ k }) => [k, read(text(k))])) as Record<keyof Sums, number | null>;
  const wrong = (k: keyof Sums) => (text(k) !== "" && n[k] === null) || (k === "buy" && (n.buy ?? 0) > 100);
  const sums = Object.values(n).every((x) => x !== null) && !wrong("buy") ? (n as Sums) : null;
  const w = sums && workOut(sums);
  const moved = FIELDS.some(({ k }) => typed[k] !== undefined && read(typed[k]) !== (kept(k) ?? null));
  const set = (k: keyof Sums, v: string) => {
    onType({ ...typed, [k]: v });
    setNote(null);
  };
  const keep = async () => {
    if (!sums || !moved || busy) return;
    setBusy(true);
    try {
      const r = await askFor({ id: askId(), space: spaceOf(at), can, on: at, input: { ...sums, because } });
      if (r.was === "done") {
        onType(null);
        setBecause("");
        setNote({ says: "Kept, as your guesses.", bad: false });
      } else setNote({ says: "says" in r ? r.says : "This changed while you were typing. Press it again.", bad: true });
    } catch (e) {
      setNote({ says: `${(e as Error).message} Your numbers are still here.`, bad: true });
    }
    setBusy(false);
  };
  const from = values.find((v) => v.id === "because")?.value;
  // As far as twice what's guessed, or past where it breaks even, and it doesn't move as you slide.
  const keptBuy = Number(kept("buy") ?? 0);
  const top = Math.min(100, Math.max(10, Math.ceil(Math.max(keptBuy * 2, sums?.buy ?? 0, (w?.even ?? 0) * 1.25))));
  return (
    <section aria-labelledby={`${id}h`} className="border border-foreground bg-background">
      <div className="px-5 pt-5">
        <h2 id={`${id}h`} className="text-base font-medium text-foreground">Does the money work?</h2>
        <div aria-live="polite" className="pt-3 pb-4">
          {w && sums ? (
            <>
              <p className={cn("text-figure font-normal tabular-nums", w.left < 0 ? "text-destructive" : "text-foreground")}>{money(w.left)}</p>
              <p className="pt-1.5 text-sm text-muted-foreground tabular-nums">
                {w.left < 0 ? "lost" : "left"} in the first month, from {w.buyers.toLocaleString("en-US", { maximumFractionDigits: 1 })} {w.buyers === 1 ? "buyer" : "buyers"}.{" "}
                {w.even === null ? "At that price it can't cover its cost." : w.even > 0 ? `It needs ${w.even < 0.1 ? "0.1" : w.even.toLocaleString("en-US", { maximumFractionDigits: 1 })} in 100 to cover its cost.` : ""}
              </p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Put in four guesses to see.</p>
          )}
        </div>
      </div>
      {sums && <Profile sums={sums} top={top} onBuy={(v) => set("buy", v)} />}
      <form onSubmit={(e) => { e.preventDefault(); void keep(); }} className="space-y-2 p-5">
        {FIELDS.map((f) => (
          <div key={f.k} className="flex items-center gap-3">
            <label htmlFor={`${id}${f.k}`} className="flex-1 text-sm text-foreground">{f.label}</label>
            <div className="relative w-28">
              {f.money && <span aria-hidden="true" className="absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">$</span>}
              <Input id={`${id}${f.k}`} inputMode="decimal" autoComplete="off" aria-invalid={wrong(f.k) || undefined} value={text(f.k)} onChange={(e) => set(f.k, e.target.value)} className={cn("h-9 text-right tabular-nums pointer-coarse:h-11", f.money && "pl-6")} />
            </div>
          </div>
        ))}
        {!moved && from && <p className="pt-2 text-xs wrap-anywhere text-muted-foreground">{from}</p>}
        {moved && sums && (
          <div className="space-y-2 pt-2">
            <label htmlFor={`${id}b`} className="text-sm text-foreground">Where they come from <span className="text-muted-foreground">(if you like)</span></label>
            <Input id={`${id}b`} value={because} maxLength={600} onChange={(e) => setBecause(e.target.value)} className="pointer-coarse:h-11" />
            <div className="flex gap-2 pt-1">
              <Button type="submit" size="sm" aria-disabled={busy} className="aria-disabled:opacity-50 pointer-coarse:min-h-11">{busy ? "Keeping…" : "Keep these numbers"}</Button>
              <Button size="sm" variant="ghost" className="pointer-coarse:min-h-11" onClick={() => { onType(null); setNote(null); }}>Put them back</Button>
            </div>
          </div>
        )}
        <p role="status" className={cn("text-xs empty:hidden", note?.bad ? "text-destructive" : "text-muted-foreground")}>{note?.says}</p>
      </form>
    </section>
  );
}

const TALL = 168;
const PAD = 20;
function Profile({ sums, top, onBuy }: { sums: Sums; top: number; onBuy: (v: string) => void }) {
  const [ref, { w }] = useSize<HTMLDivElement>();
  const left = (buy: number) => workOut({ ...sums, buy }).left;
  const [lo, hi] = [Math.min(left(0), 0), Math.max(left(top), 1)];
  const y = (v: number) => 30 + ((hi - v) / (hi - lo || 1)) * (TALL - 60);
  const x = (b: number) => PAD + (b / top) * (w - PAD * 2);
  const even = workOut(sums).even;
  const here = left(sums.buy);
  const shore = y(0);
  const slope = `M${x(0)},${y(left(0))}L${x(top)},${y(left(top))}`;
  return (
    <div>
      <div ref={ref} className="relative border-y border-foreground bg-background" style={{ height: TALL }}>
        {w > 0 && (
          <svg aria-hidden="true" width={w} height={TALL} className="absolute inset-0">
            <Sea s={{ shore, shelf: null, ticks: [] }} w={w} h={TALL} />
            <path d={`${slope}L${w},${y(left(top))}V${TALL}H0V${y(left(0))}Z`} className="fill-land-firm" />
            <path d={`M0,${y(left(0))}H${x(0)}${slope.replace("M", "L")}H${w}`} fill="none" strokeWidth={1.6} className="stroke-foreground" />
            {even !== null && even > 0 && even <= top && <circle cx={x(even)} cy={shore} r={3} strokeWidth={1.2} className="fill-background stroke-foreground" />}
            <line x1={x(sums.buy)} x2={x(sums.buy)} y1={y(here)} y2={TALL} strokeWidth={1.2} className={here < 0 ? "stroke-destructive" : "stroke-primary"} />
            <circle cx={x(sums.buy)} cy={y(here)} r={5.5} className={here < 0 ? "fill-destructive" : "fill-primary"} />
          </svg>
        )}
        {even !== null && even > 0 && even <= top && w > 0 && <p aria-hidden="true" className="pointer-events-none absolute -translate-x-1/2 -translate-y-full pb-1.5 text-xs whitespace-nowrap text-foreground" style={{ left: Math.max(56, x(even) - 34), top: shore }}>Breaks even</p>}
      </div>
      <div style={{ paddingInline: PAD - 5.5 }}>
        <input type="range" aria-label="Slide how many of 100 buy" min={0} max={top} step={top > 40 ? 1 : 0.5} value={sums.buy} onChange={(e) => onBuy(e.target.value)} className="slide relative z-raised -mt-3.5 block" />
        <div aria-hidden="true" className="flex justify-between px-1 text-xs text-muted-foreground tabular-nums"><span>None buy</span><span>{top} in 100</span></div>
      </div>
    </div>
  );
}
