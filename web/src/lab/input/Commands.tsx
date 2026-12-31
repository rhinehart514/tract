// A sentence that orders something (src/core/saidact.ts): what would happen is shown filled in from the
// words, and one press does it. Nothing is made, moved or given by the sentence alone.

import { useState } from "react";
import { named, type Ordered } from "@core/saidact.ts";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { Give } from "@/environment/Give";
import { run, useRows, valueOf, type Row } from "@/environment/data.ts";
import { MoveMoney, type Pot } from "@/environment/Move.tsx";
import { hashOf } from "@/now/where";

export type Sheeted = Extract<Ordered, { is: "move" | "authority" | "try" }>;
const FIELD = "w-full rounded-item bg-surface px-2 py-1.5 text-sm ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-2.5";
const TITLE: Record<Sheeted["is"], string> = { move: "Move money", authority: "Give authority", try: "Try a new approach" };

export function Commands({ order, space, businesses, close }: { order: Sheeted | null; space: string | null; businesses: { space: string; name: string }[]; close: () => void }) {
  const business = (s: string) => businesses.find((b) => b.space === s)?.name ?? s;
  return (
    <Sheet open={order !== null} onOpenChange={(o) => !o && close()} title={order ? TITLE[order.is] : ""} className="max-w-xl">
      {order?.is === "authority" && <Give space={space} businesses={businesses} about="" said={order.words} done={close} />}
      {order?.is === "move" && <Moving order={order} business={business} done={close} />}
      {order?.is === "try" && <Trying order={order} space={space} businesses={businesses} done={close} />}
    </Sheet>
  );
}

function Moving({ order, business, done }: { order: Extract<Ordered, { is: "move" }>; business: (s: string) => string; done: () => void }) {
  const { rows, error } = useRows({ kind: "goal", space: "*" });
  // Picked by hand where the words fit none, or several.
  const [by, setBy] = useState<Record<number, string>>({});
  if (error) return <p role="alert" className="p-4 text-sm text-destructive">{error.message}</p>;
  if (!rows) return <p role="status" className="p-4 text-sm text-muted-foreground">Finding those objectives…</p>;
  if (order.wrong) return <p role="alert" className="p-4 text-sm">{order.wrong} Nothing was moved.</p>;
  const phrases = [...order.from, order.to];
  const found = phrases.map((p, i): Row | undefined => {
    if (by[i]) return rows.find((r) => r.at === by[i]);
    const hit = named(p, rows);
    return "one" in hit ? hit.one : undefined;
  });
  const pot = (r: Row): Pot => ({ at: r.at, space: r.space, name: r.name, money: typeof valueOf(r, "money") === "number" ? (valueOf(r, "money") as number) : null });
  const all = found.every(Boolean) && new Set(found.map((r) => r?.at)).size === found.length;
  return (
    <div className="space-y-3 overflow-y-auto p-4 text-sm">
      {phrases.map((p, i) => {
        if (found[i] && !by[i]) return null;
        const hit = named(p, rows);
        const among = "many" in hit && hit.many.length ? hit.many : rows;
        return (
          <label key={i} className="block space-y-1">
            <span>Which objective is “{p}”, {i === phrases.length - 1 ? "the one it goes to" : "one it comes out of"}?</span>
            <select value={by[i] ?? ""} onChange={(e) => setBy((b) => ({ ...b, [i]: e.target.value }))} className={FIELD}>
              <option value="">Pick one</option>
              {among.map((r) => <option key={r.at} value={r.at}>{r.name} ({business(r.space)})</option>)}
            </select>
          </label>
        );
      })}
      {all ? (
        <MoveMoney key={found.map((r) => r?.at).join()} pots={(found as Row[]).map(pot)} into={(found.at(-1) as Row).at} each={order.each || null} business={business} done={done} />
      ) : (
        <p className="text-muted-foreground">{new Set(found.map((r) => r?.at)).size < found.filter(Boolean).length ? "The same objective was picked twice." : "Nothing is moved until every one is picked and you press Move."}</p>
      )}
    </div>
  );
}

function Trying({ order, space, businesses, done }: { order: Extract<Ordered, { is: "try" }>; space: string | null; businesses: { space: string; name: string }[]; done: () => void }) {
  // A business named in the words is the one meant.
  const meant = businesses.find((b) => order.words.toLowerCase().includes(b.name.toLowerCase()));
  const [on, setOn] = useState(meant?.space ?? space ?? (businesses.length === 1 ? (businesses[0]?.space ?? "") : ""));
  const said = meant ? order.words.replace(new RegExp(`\\s*\\b(?:for|at|on) ${meant.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i"), "").trim() : order.words;
  const words = said.charAt(0).toUpperCase() + said.slice(1);
  const [name, setName] = useState(words.length > 80 ? `${words.slice(0, 77)}…` : words);
  const [says, setSays] = useState(words);
  const [who, setWho] = useState(order.who);
  const [price, setPrice] = useState(order.price);
  const [busy, setBusy] = useState(false);
  const add = async () => {
    setBusy(true);
    const r = await run({ space: on, act: "idea", input: { name: name.trim(), says: says.trim(), who: who.trim(), ...(price.trim() ? { price: price.trim() } : {}) } });
    setBusy(false);
    if (r?.was !== "done") return;
    done();
    window.location.hash = `${hashOf(on)}?at=env%2Fapproaches`;
  };
  const line = (label: string, value: string, set: (v: string) => void, max: number, required = true, hint = "") => (
    <label className="block space-y-1">
      <span className="text-muted-foreground">{label}</span>
      <input required={required} maxLength={max} value={value} placeholder={hint} onChange={(e) => set(e.target.value)} className={FIELD} />
    </label>
  );
  return (
    <form className="space-y-3 overflow-y-auto p-4 text-sm" onSubmit={(e) => (e.preventDefault(), void add())}>
      <label className="block space-y-1">
        <span className="text-muted-foreground">For which business</span>
        <select required value={on} onChange={(e) => setOn(e.target.value)} className={FIELD}>
          <option value="">Pick one</option>
          {businesses.map((b) => <option key={b.space} value={b.space}>{b.name}</option>)}
        </select>
      </label>
      {line("Called", name, setName, 80)}
      {line("What it is", says, setSays, 400)}
      {line("Who it's for", who, setWho, 200, true, "Narrow enough to go and find")}
      {line("Price to try", price, setPrice, 80, false, "$199 once, $29 a month")}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" aria-disabled={busy}>Add this approach</Button>
        <p className="text-muted-foreground">It's put beside the others as a guess. Nothing goes out and no agent starts.</p>
      </div>
    </form>
  );
}
