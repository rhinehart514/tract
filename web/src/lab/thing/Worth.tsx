// What an idea comes to if its guesses hold, and what happens when they don't. Move a number and the
// sum follows; nothing is kept, or seen by anyone else, until you say so.

import { useId, useState } from "react";
import type { Address, Can, Value } from "@protocol/types.ts";
import { money, workOut, type Sums } from "@core/ideas.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { askFor, askId } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { spaceOf } from "@/now/where";

const FIELDS: { k: keyof Sums; label: string; money?: boolean }[] = [
  { k: "people", label: "Reached in a month" },
  { k: "buy", label: "Of 100, how many buy" },
  { k: "price", label: "Each pays", money: true },
  { k: "cost", label: "Cost that month", money: true },
];
// These are drawn here, so the place's other facts leave them out.
export const isSum = (v: Value): boolean => v.id === "left" || v.id === "because" || v.id.startsWith("sum-");
const read = (s: string): number | null => ((n) => (s.trim() && Number.isFinite(n) && n >= 0 ? n : null))(Number(s.replace(/[$,%\s]/g, "")));

export function Worth({ at, can, values }: { at: Address; can: Can; values: Value[] }) {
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
  const set = (k: keyof Sums, v: string) => {
    setTyped({ ...typed, [k]: v });
    setNote(null);
  };
  const most = Math.min(100, Math.max(10, Math.ceil(Number(kept("buy") ?? 0) * 3)));
  const keep = async () => {
    if (!sums || !moved || busy) return;
    setBusy(true);
    try {
      const r = await askFor({ id: askId(), space: spaceOf(at), can, on: at, input: { ...sums, because } });
      if (r.was === "done") {
        setTyped({});
        setBecause("");
        setNote({ says: "Kept, as your guesses.", bad: false });
      } else setNote({ says: "says" in r ? r.says : "This changed while you were typing. Press it again.", bad: true });
    } catch (e) {
      setNote({ says: `${(e as Error).message} Your numbers are still here.`, bad: true });
    }
    setBusy(false);
  };
  const from = values.find((v) => v.id === "because")?.value;
  return (
    <section aria-labelledby={`${id}h`} className="rounded-panel bg-background p-5 shadow-card ring-1 ring-border">
      <h2 id={`${id}h`} className="text-sm font-medium text-foreground">Does the money work?</h2>
      <div aria-live="polite" className="pt-2 pb-4">
        {w && sums ? (
          <>
            <p className={cn("text-2xl font-medium tracking-tight tabular-nums", w.left < 0 ? "text-destructive" : "text-foreground")}>{money(w.left)}</p>
            <p className="text-xs text-muted-foreground tabular-nums">
              {w.left < 0 ? "lost" : "left"} in the first month, from {w.buyers.toLocaleString("en-US", { maximumFractionDigits: 1 })} {w.buyers === 1 ? "buyer" : "buyers"}.{" "}
              {w.even === null ? "At that price it can't cover its cost." : w.even > 0 ? `It needs ${w.even < 0.1 ? "0.1" : w.even.toLocaleString("en-US", { maximumFractionDigits: 1 })} in 100 to cover its cost.` : ""}
            </p>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Put in four guesses to see.</p>
        )}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); void keep(); }} className="space-y-3">
        {FIELDS.map((f) => (
          <div key={f.k}>
            <div className="flex items-center gap-3">
              <label htmlFor={`${id}${f.k}`} className="flex-1 text-sm text-foreground">{f.label}</label>
              <div className="relative w-28">
                {f.money && <span aria-hidden="true" className="absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">$</span>}
                <Input id={`${id}${f.k}`} inputMode="decimal" autoComplete="off" aria-invalid={wrong(f.k) || undefined} value={text(f.k)} onChange={(e) => set(f.k, e.target.value)} className={cn("h-9 text-right tabular-nums pointer-coarse:h-11", f.money && "pl-6")} />
              </div>
            </div>
            {f.k === "buy" && sums && <input type="range" aria-label="Slide how many of 100 buy" min={0} max={Math.max(most, Math.ceil(sums.buy))} step={0.5} value={sums.buy} onChange={(e) => set("buy", e.target.value)} className="mt-2 h-4 w-full accent-foreground pointer-coarse:h-11" />}
          </div>
        ))}
        {sums && sums.buy > 0 && (
          <dl className="grid grid-cols-[1fr_auto] gap-y-1 border-t border-border pt-3 text-xs text-muted-foreground tabular-nums">
            {[["If half as many buy", sums.buy / 2], ["If twice as many buy", Math.min(100, sums.buy * 2)]].map(([says, buy]) => {
              const left = workOut({ ...sums, buy: Number(buy) }).left;
              return [<dt key={`${String(says)}t`}>{says}</dt>, <dd key={`${String(says)}d`} className={cn("text-right", left < 0 ? "text-destructive" : "text-foreground")}>{money(left)}</dd>];
            })}
          </dl>
        )}
        {!moved && from && <p className="border-t border-border pt-3 text-xs wrap-anywhere text-muted-foreground">{from}</p>}
        {moved && sums && (
          <div className="space-y-2 border-t border-border pt-3">
            <label htmlFor={`${id}b`} className="text-sm text-foreground">Where they come from <span className="text-muted-foreground">(if you like)</span></label>
            <Input id={`${id}b`} value={because} maxLength={600} onChange={(e) => setBecause(e.target.value)} className="pointer-coarse:h-11" />
            <div className="flex gap-2">
              <Button type="submit" size="sm" aria-disabled={busy} className="aria-disabled:opacity-50 pointer-coarse:min-h-11">{busy ? "Keeping…" : "Keep these numbers"}</Button>
              <Button size="sm" variant="ghost" className="pointer-coarse:min-h-11" onClick={() => { setTyped({}); setNote(null); }}>Put them back</Button>
            </div>
          </div>
        )}
        <p role="status" className={cn("text-xs empty:hidden", note?.bad ? "text-destructive" : "text-muted-foreground")}>{note?.says}</p>
      </form>
    </section>
  );
}
