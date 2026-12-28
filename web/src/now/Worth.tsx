// What an idea comes to if its guesses hold, where that puts it among the others, and what happens when
// they don't. Move a number, or the mark itself, and it goes there; nothing is kept, or seen by anyone
// else, until you say so.

import { useId, useMemo, useState, type ReactNode } from "react";
import type { Can, Thing, Value } from "@protocol/types.ts";
import { partsOfAddress } from "@protocol/client.ts";
import { workOut, type Sums } from "@core/ideas.ts";
import { byStanding, leftOf, type Scale } from "@core/standing.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useList } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { Ladder, placed, scaleFor, wantOf } from "./Board";
import { few, Grid, keepSums, Losing, standOf, Track, type Kept } from "./Track";

const FIELDS: { k: keyof Sums; label: string; says: string; before: string; money?: boolean }[] = [
  { k: "people", label: "Reached in a month", says: "reached in a month", before: "" },
  { k: "buy", label: "Of 100, how many buy", says: "of every 100 buy", before: "×" },
  { k: "price", label: "Each pays", says: "each pays", before: "×", money: true },
  { k: "cost", label: "Cost that month", says: "cost that month", before: "−", money: true },
];
// These are drawn here, so the place's other facts leave them out.
export const isSum = (v: Value): boolean => v.id === "left" || v.id === "left-before" || v.id === "because" || v.id.startsWith("sum-");
const read = (s: string): number | null => ((n) => (s.trim() && Number.isFinite(n) && n >= 0 ? n : null))(Number(s.replace(/[$,%\s]/g, "")));

export function Worth({ thing, can, tick, children }: { thing: Thing; can: Can; tick: number; children: ReactNode }) {
  const { at } = thing;
  const values = useMemo(() => thing.values ?? [], [thing]);
  const id = useId();
  const kept = (k: keyof Sums) => values.find((v) => v.id === `sum-${k}`)?.value;
  const [typed, setTyped] = useState<Partial<Record<keyof Sums, string>>>({});
  const [because, setBecause] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Kept | null>(null);
  const [still, setStill] = useState<Scale | null>(null);
  const value = (k: keyof Sums) => typed[k] ?? (kept(k) === undefined || kept(k) === null ? "" : String(kept(k)));
  const n = Object.fromEntries(FIELDS.map(({ k }) => [k, read(value(k))])) as Record<keyof Sums, number | null>;
  const wrong = (k: keyof Sums) => (value(k) !== "" && n[k] === null) || (k === "buy" && (n.buy ?? 0) > 100);
  const sums = Object.values(n).every((x) => x !== null) && !wrong("buy") ? (n as Sums) : null;
  const w = sums && workOut(sums);
  const moved = FIELDS.some(({ k }) => typed[k] !== undefined && read(typed[k]) !== (kept(k) ?? null));
  const set = (k: keyof Sums, v: string) => {
    setTyped((t) => ({ ...t, [k]: v }));
    setNote(null);
  };
  const keep = async () => {
    if (!sums || !moved || busy) return;
    setBusy(true);
    const r = await keepSums({ at, can: [can] }, sums, because);
    if (r.ok) {
      setTyped({});
      setBecause("");
    }
    setNote(r);
    setBusy(false);
  };

  // The ideas for the same goal, and this one among them as its numbers stand right now.
  const goal = thing.links?.find((l) => partsOfAddress(l.to).kind === "goal")?.to ?? "";
  const beside = useList(goal, "idea", goal ? 4 : 0, tick).list?.things;
  const base = standOf(thing);
  const mine = { for: base?.for ?? 0, against: base?.against ?? 0, sums, before: moved && base?.sums ? leftOf(base) : (base?.before ?? null) };
  const others = placed((beside ?? []).filter((t) => t.at !== at));
  const rows = [...others, { t: thing, s: mine, moved }].sort((a, b) => byStanding(a.s, b.s));
  const want = wantOf([thing]);
  const fits = scaleFor([...others.map((x) => x.s), mine], want);
  const scale = still ?? fits;
  const from = values.find((v) => v.id === "because")?.value;
  const hold = sums && sums.people * sums.price > 0 ? {
    onMove: (buy: number, dragging: boolean) => { if (dragging) setStill((s) => s ?? fits); set("buy", String(buy)); },
    onDone: () => setStill(null),
  } : undefined;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-14 gap-y-10 xl:grid-cols-[minmax(0,1fr)_19rem]">
      <section aria-labelledby={`${id}h`} className="min-w-0">
        <h2 id={`${id}h`} className="sr-only">Does the money work?</h2>
        <div className="relative pt-7">
          <div className="absolute inset-x-0 top-7 bottom-0"><Grid scale={scale} want={want} className="absolute inset-0" /></div>
          {sums ? <Track name={thing.name} stand={mine} scale={scale} size="lead" busy={thing.state?.id === "working"} held={still !== null} hold={hold} /> : <p className="title-lead relative flex h-40 items-center pl-[18%] text-muted-foreground"><span className="bg-ground px-3">Put in four guesses to see.</span></p>}
          <div className="pointer-events-none absolute inset-x-0 top-7 bottom-0"><Losing scale={scale} /></div>
        </div>
        <div aria-live="polite" className="border-t border-foreground pt-3">
          {w && (
            <p className="text-sm text-foreground tabular-nums">
              <span className="font-semibold">{w.left < 0 ? "lost" : "left"} in the first month</span>, from {few(w.buyers)} {w.buyers === 1 ? "buyer" : "buyers"}.{" "}
              <span className="text-muted-foreground">{w.even === null ? "At that price it can't cover its cost." : w.even > 0 ? `It needs ${w.even < 0.1 ? "0.1" : few(w.even)} in 100 to cover its cost.` : ""}</span>
            </p>
          )}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); void keep(); }} className="pt-6">
          <div className="grid grid-cols-[repeat(2,minmax(0,1fr))] gap-x-8 gap-y-6 sm:flex sm:flex-wrap sm:items-start sm:gap-x-5">
            {FIELDS.map((f) => (
              <div key={f.k} className="flex min-w-0 items-start gap-5">
                {f.before && <span aria-hidden="true" className="figure-row pt-1.5 text-muted-foreground max-sm:hidden">{f.before}</span>}
                <div className="min-w-0 flex-1">
                  <div className={cn("flex items-baseline border-b-2 border-dashed focus-within:border-solid", wrong(f.k) ? "border-against" : typed[f.k] !== undefined && read(typed[f.k] ?? "") !== (kept(f.k) ?? null) ? "border-solid border-foreground" : "border-foreground/35 focus-within:border-foreground")}>
                    {f.money && <span aria-hidden="true" className="figure-row">$</span>}
                    {/* As wide as what's in it: these are read as a sum first, and typed in second. */}
                    <input id={`${id}${f.k}`} aria-label={f.label} inputMode="decimal" autoComplete="off" aria-invalid={wrong(f.k) || undefined} value={value(f.k)} placeholder="?" onChange={(e) => set(f.k, e.target.value)} className="figure-row field-sizing-content h-11 max-w-44 min-w-16 bg-transparent outline-none placeholder:text-muted-foreground max-sm:w-full" />
                  </div>
                  <p aria-hidden="true" className="pt-1.5 text-xs text-muted-foreground">{f.says}</p>
                </div>
              </div>
            ))}
          </div>
          {!moved && from && <p className="max-w-[72ch] pt-5 text-xs wrap-anywhere text-muted-foreground">{from}</p>}
          {moved && sums && (
            <div className="flex flex-wrap items-end gap-x-3 gap-y-3 pt-5">
              <div className="min-w-0 flex-1 basis-64">
                <label htmlFor={`${id}b`} className="text-xs text-muted-foreground">Where they come from (if you like)</label>
                <Input id={`${id}b`} value={because} maxLength={600} onChange={(e) => setBecause(e.target.value)} className="mt-1 h-9 rounded-item bg-background pointer-coarse:h-11" />
              </div>
              <div className="flex gap-1">
                <Button type="submit" aria-disabled={busy} className="aria-disabled:opacity-50 pointer-coarse:min-h-11">{busy ? "Keeping…" : "Keep these numbers"}</Button>
                <Button variant="ghost" className="pointer-coarse:min-h-11" onClick={() => { setTyped({}); setNote(null); }}>Put them back</Button>
              </div>
            </div>
          )}
          <p role="status" className={cn("pt-3 text-xs empty:hidden", note && !note.ok ? "text-against" : "text-muted-foreground")}>{note?.says}</p>
        </form>
      </section>
      <div className="space-y-6">
        {others.length > 0 && <Ladder rows={rows} at={at} goal={goal} />}
        {children}
      </div>
    </div>
  );
}
