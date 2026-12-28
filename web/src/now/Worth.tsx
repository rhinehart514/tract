// What an idea comes to if its guesses hold, and what happens when they don't. Move a number and the
// sum follows; nothing is kept, or seen by anyone else, until you say so.

import { useId, useState } from "react";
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
  const some = (x: number) => x.toLocaleString("en-US", { maximumFractionDigits: 1 });
  const ifs = sums && sums.buy > 0 ? [["If half as many buy", sums.buy / 2] as const, ["If twice as many buy", Math.min(100, sums.buy * 2)] as const].map(([says, buy]) => ({ says, left: workOut({ ...sums, buy }).left })) : [];
  return (
    <section aria-labelledby={`${id}h`} className="space-y-5 border-t-4 border-foreground pt-3">
      <h2 id={`${id}h`} className="text-sm font-semibold text-foreground">Does the money work?</h2>
      <div className="grid gap-x-16 gap-y-8 lg:grid-cols-2">
        <div className="press-measure flex min-w-0 flex-col gap-6">
          <div aria-live="polite">
            {w && sums ? (
              <>
                <p className="money text-money font-extralight whitespace-nowrap tabular-nums">{money(w.left)}</p>
                <p className="max-w-[44ch] pt-3 text-sm text-muted-foreground tabular-nums">
                  {w.left < 0 ? "lost" : "left"} in the first month, from {some(w.buyers)} {w.buyers === 1 ? "buyer" : "buyers"}.{" "}
                  {w.even === null ? "At that price it can't cover its cost." : w.even > 0 ? `It needs ${w.even < 0.1 ? "0.1" : some(w.even)} in 100 to cover its cost.` : ""}
                </p>
              </>
            ) : (
              <p className="headline text-third font-light">Put in four guesses to see.</p>
            )}
          </div>
          {ifs.length > 0 && (
            <dl className="mt-auto grid grid-cols-2 gap-6 tabular-nums">
              {ifs.map((x) => (
                <div key={x.says} className="flex flex-col-reverse justify-end border-t border-foreground pt-3">
                  <dt className="pt-1.5 text-xs text-muted-foreground">{x.says}</dt>
                  <dd className="money text-third font-light">{money(x.left)}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); void keep(); }} className="min-w-0 space-y-4">
          <div>
            {FIELDS.map((f) => (
              <div key={f.k} className="border-t border-foreground">
                <div className="flex items-center gap-3">
                  <label htmlFor={`${id}${f.k}`} className="flex-1 text-sm text-foreground">{f.label}</label>
                  <div className="flex min-w-0 items-center text-third font-light tabular-nums">
                    {f.money && <span aria-hidden="true">$</span>}
                    <input id={`${id}${f.k}`} inputMode="decimal" autoComplete="off" aria-invalid={wrong(f.k) || undefined} value={text(f.k)} onChange={(e) => set(f.k, e.target.value)} className="field-sizing-content h-14 max-w-48 min-w-12 bg-transparent text-right hover:bg-muted aria-invalid:line-through" />
                  </div>
                </div>
                {f.k === "buy" && sums && <input type="range" aria-label="Slide how many of 100 buy" min={0} max={Math.max(most, Math.ceil(sums.buy))} step={0.5} value={sums.buy} onChange={(e) => set("buy", e.target.value)} className="press-slide mb-3 w-full" />}
              </div>
            ))}
          </div>
          {!moved && from && <p className="border-t border-foreground pt-3 text-xs leading-relaxed wrap-anywhere text-muted-foreground">{from}</p>}
          {moved && sums && (
            <div className="space-y-3 border-t border-foreground pt-3">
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
      </div>
    </section>
  );
}
