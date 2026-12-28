// What an idea comes to if its guesses hold, and what happens when they don't. Move a number and the
// sum follows, here and on the idea itself; nothing is kept, or seen by anyone else, until you say so.

import { useId, useRef, useState, type CSSProperties } from "react";
import type { Address, Can, Value } from "@protocol/types.ts";
import { money, workOut, type Sums } from "@core/ideas.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { askFor, askId } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { spaceOf } from "./where";

const FIELDS: { k: keyof Sums; label: string; money?: boolean }[] = [
  { k: "people", label: "Reached in a month" },
  { k: "buy", label: "Of 100, how many buy" },
  { k: "price", label: "Each pays", money: true },
  { k: "cost", label: "Cost that month", money: true },
];
// These are drawn here, so the place's other facts leave them out.
export const isSum = (v: Value): boolean => v.id === "left" || v.id === "because" || v.id.startsWith("sum-");
const read = (s: string): number | null => ((n) => (s.trim() && Number.isFinite(n) && n >= 0 ? n : null))(Number(s.replace(/[$,%\s]/g, "")));

export function Worth({ at, can, values, onTry }: { at: Address; can: Can; values: Value[]; onTry: (s: Sums | null) => void }) {
  const id = useId();
  const kept = (k: keyof Sums) => values.find((v) => v.id === `sum-${k}`)?.value;
  const [typed, setTyped] = useState<Partial<Record<keyof Sums, string>>>({});
  const [because, setBecause] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ says: string; bad: boolean } | null>(null);
  const text = (k: keyof Sums) => typed[k] ?? (kept(k) === undefined || kept(k) === null ? "" : String(kept(k)));
  const n = Object.fromEntries(FIELDS.map(({ k }) => [k, read(text(k))])) as Record<keyof Sums, number | null>;
  const wrong = (k: keyof Sums) => (text(k) !== "" && n[k] === null) || (k === "buy" && (n.buy ?? 0) > 100);
  const sums = Object.values(n).every((x) => x !== null) && !wrong("buy") ? (n as Sums) : null;
  const w = sums && workOut(sums);
  const moved = FIELDS.some(({ k }) => typed[k] !== undefined && read(typed[k]) !== (kept(k) ?? null));
  // The idea on the table moves with them, before any of it is kept.
  const put = (next: Partial<Record<keyof Sums, string>>) => {
    setTyped(next);
    const of = (k: keyof Sums) => (next[k] === undefined ? read(String(kept(k) ?? "")) : read(next[k]));
    const [people, buy, price, cost] = [of("people"), of("buy"), of("price"), of("cost")];
    onTry(Object.keys(next).length && people !== null && buy !== null && buy <= 100 && price !== null && cost !== null ? { people, buy, price, cost } : null);
  };
  const set = (k: keyof Sums, v: string) => {
    put({ ...typed, [k]: v });
    setNote(null);
  };
  const most = Math.min(100, Math.max(10, Math.ceil(Number(kept("buy") ?? 0) * 3)));
  const keep = async () => {
    if (!sums || !moved || busy) return;
    setBusy(true);
    try {
      const r = await askFor({ id: askId(), space: spaceOf(at), can, on: at, input: { ...sums, because } });
      if (r.was === "done") {
        put({});
        setBecause("");
        setNote({ says: "Kept, as your guesses.", bad: false });
      } else setNote({ says: "says" in r ? r.says : "This changed while you were typing. Press it again.", bad: true });
    } catch (e) {
      setNote({ says: `${(e as Error).message} Your numbers are still here.`, bad: true });
    }
    setBusy(false);
  };
  const from = values.find((v) => v.id === "because")?.value;
  const comes = sums && w ? w.left + sums.cost : 0;
  const top = sums ? Math.max(comes, sums.cost, 1) : 1;
  const scale = Math.max(most, Math.ceil(sums?.buy ?? 0));
  const [people, buy, ...rest] = FIELDS;
  const field = (f: (typeof FIELDS)[number]) => (
    <div key={f.k} className="flex items-center gap-3">
      <Scrub htmlFor={`${id}${f.k}`} value={n[f.k]} most={f.k === "buy" ? 100 : Infinity} onValue={(v) => set(f.k, String(v))}>{f.label}</Scrub>
      <div className="relative w-24">
        {f.money && <span aria-hidden="true" className="absolute top-1/2 left-2.5 -translate-y-1/2 text-sm text-muted-foreground">$</span>}
        <Input id={`${id}${f.k}`} inputMode="decimal" autoComplete="off" aria-invalid={wrong(f.k) || undefined} value={text(f.k)} onChange={(e) => set(f.k, e.target.value)} className={cn("h-8 rounded-item px-2.5 text-right tabular-nums pointer-coarse:h-11", f.money && "pl-6")} />
      </div>
    </div>
  );
  return (
    <section aria-labelledby={`${id}h`} className="slab rounded-panel p-5" data-lift="rest">
      <h2 id={`${id}h`} className="text-sm font-medium text-foreground">Does the money work?</h2>
      <div aria-live="polite" className="pt-3 pb-4">
        {w && sums ? (
          <>
            <p className={cn("text-2xl font-medium tracking-tight tabular-nums", w.left < 0 ? "text-destructive" : "text-foreground")}>{money(w.left)}</p>
            <p className="pt-0.5 text-xs text-muted-foreground tabular-nums">
              {w.left < 0 ? "lost" : "left"} in the first month, from {w.buyers.toLocaleString("en-US", { maximumFractionDigits: 1 })} {w.buyers === 1 ? "buyer" : "buyers"}.{" "}
              {w.even === null ? "At that price it can't cover its cost." : w.even > 0 ? `It needs ${w.even < 0.1 ? "0.1" : w.even.toLocaleString("en-US", { maximumFractionDigits: 1 })} in 100 to cover its cost.` : ""}
            </p>
            {/* What comes in against what goes out, on one scale: the gap between their ends is what's left. */}
            <dl className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1.5 pt-4 text-xs text-muted-foreground tabular-nums">
              {[["Comes in", comes, "bg-foreground"], ["Goes out", sums.cost, "bg-foreground/35"]].map(([says, much, ink]) => (
                <div key={String(says)} className="contents">
                  <dt>{says}</dt>
                  <dd aria-hidden="true" className="h-2.5"><span className={cn("block h-full min-w-px rounded-[2px] transition-[width] duration-150", String(ink))} style={{ width: `${(Number(much) / top) * 100}%` }} /></dd>
                  <dd className="text-right text-foreground">{money(Number(much))}</dd>
                </div>
              ))}
            </dl>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Put in four guesses to see.</p>
        )}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); void keep(); }} className="space-y-2.5 border-t border-border pt-4">
        {people && field(people)}
        {buy && field(buy)}
        {sums && (
          <div className="relative pb-5">
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-[9px] top-2 h-2" style={{ background: `repeating-linear-gradient(90deg, var(--slab-side) 0 1px, transparent 1px ${100 / Math.min(scale, 40)}%)` }} />
            <input type="range" aria-label="Slide how many of 100 buy" min={0} max={scale} step={0.5} value={sums.buy} onChange={(e) => set("buy", e.target.value)} className="fader relative block" style={fill(sums.buy / scale)} />
            {w && w.even !== null && w.even > 0 && w.even <= scale && (
              <div aria-hidden="true" className="absolute inset-x-[9px] bottom-0 h-7">
                <span className="absolute top-0 h-2 w-px bg-foreground" style={{ left: `${(w.even / scale) * 100}%` }} />
                <span className="absolute bottom-0 text-xs whitespace-nowrap text-muted-foreground" style={{ left: `${(w.even / scale) * 100}%`, translate: `-${(w.even / scale) * 100}%` }}>covers its cost</span>
              </div>
            )}
          </div>
        )}
        {rest.map(field)}
        {sums && sums.buy > 0 && (
          <dl className="grid grid-cols-[1fr_auto] gap-y-1 border-t border-border pt-3 text-xs text-muted-foreground tabular-nums">
            {[["If half as many buy", sums.buy / 2], ["If twice as many buy", Math.min(100, sums.buy * 2)]].map(([says, buy]) => {
              const left = workOut({ ...sums, buy: Number(buy) }).left;
              return [<dt key={`${String(says)}t`}>{says}</dt>, <dd key={`${String(says)}d`} className={cn("text-right", left < 0 ? "text-destructive" : "text-foreground")}>{money(left)}</dd>];
            })}
          </dl>
        )}
        {!moved && from && <p className="border-t border-border pt-3 text-xs leading-relaxed wrap-anywhere text-muted-foreground">{from}</p>}
        {moved && sums && (
          <div className="space-y-2 border-t border-border pt-3">
            <label htmlFor={`${id}b`} className="text-sm text-foreground">Where they come from <span className="text-muted-foreground">(if you like)</span></label>
            <Input id={`${id}b`} value={because} maxLength={600} onChange={(e) => setBecause(e.target.value)} className="pointer-coarse:h-11" />
            <div className="flex gap-2">
              <Button type="submit" size="sm" aria-disabled={busy} className="aria-disabled:opacity-50 pointer-coarse:min-h-11">{busy ? "Keeping…" : "Keep these numbers"}</Button>
              <Button size="sm" variant="ghost" className="pointer-coarse:min-h-11" onClick={() => { put({}); setNote(null); }}>Put them back</Button>
            </div>
          </div>
        )}
        <p role="status" className={cn("text-xs empty:hidden", note?.bad ? "text-destructive" : "text-muted-foreground")}>{note?.says}</p>
      </form>
    </section>
  );
}

const fill = (part: number): CSSProperties & Record<"--at", string> => ({ "--at": `${part * 100}%` });

// A number's name is also its handle, as in a design tool: drag it sideways and the number follows, in
// steps that suit its size. The box beside it is for anyone who'd sooner type.
const stepFor = (n: number) => (n >= 1000 ? 50 : n >= 200 ? 10 : n >= 50 ? 5 : 1);
function Scrub({ htmlFor, value, most, onValue, children }: { htmlFor: string; value: number | null; most: number; onValue: (v: number) => void; children: string }) {
  const from = useRef<{ x: number; value: number } | null>(null);
  return (
    <label
      htmlFor={htmlFor}
      onPointerDown={(e) => { from.current = { x: e.clientX, value: value ?? 0 }; e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => {
        const f = from.current;
        if (!f || Math.abs(e.clientX - f.x) < 4) return;
        const step = stepFor(f.value);
        const next = Math.min(most, Math.max(0, f.value + Math.round((e.clientX - f.x) / 6) * step));
        if (next !== value) onValue(next);
      }}
      onPointerUp={() => (from.current = null)}
      onPointerCancel={() => (from.current = null)}
      className="flex min-h-8 flex-1 cursor-ew-resize touch-pan-y items-center text-sm text-foreground select-none pointer-coarse:min-h-11"
    >
      {children}
    </label>
  );
}
