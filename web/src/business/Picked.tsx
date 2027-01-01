// The part that's picked, close up: what each of its numbers stands on, what may be done to it without
// you, and everything you can do to it. Every part can be changed, tried another way or taken out from here.

import { X } from "lucide-react";
import { useState } from "react";
import { nextPrice } from "@core/ahead.ts";
import { cash, type Model, type Part } from "@core/operating.ts";
import type { StepData } from "@core/path.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LogoTile } from "@/logos/Logo";
import { hashOf } from "@/now/where";
import { Behind } from "./Behind";
import { N, STAND } from "./Parts";

export interface Doing {
  ask: (words: string) => void;
  say: (act: string, input: Record<string, unknown>, on?: string) => void;
  open: (group: string) => void;
  // Try something to get more people to a step, with an agent on it.
  test: (step: StepData, t: { what: string; low: number; high: number }) => void;
}
// Everything of this kind on record, past the one part.
const ALL: Partial<Record<Part["kind"], { env: string; says: string }>> = { money: { env: "stand", says: "Every payment" }, who: { env: "people", says: "Everyone you know of" }, offer: { env: "approaches", says: "Every approach" } };
const FOLLOW = "rounded-item text-sm text-muted-foreground underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:py-3";

// One thing changed, started beside what runs now.
function Another({ part, m, busy, say }: { part: "buyer" | "promise"; m: Model; busy: boolean; say: Doing["say"] }) {
  const [v, setV] = useState("");
  const sells = m.parts.find((p) => p.kind === "offer")?.name ?? m.name;
  const ok = v.trim().length >= (part === "buyer" ? 3 : 10);
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const t = v.trim();
        if (ok && !busy) say("branch", part === "buyer" ? { name: t.slice(0, 60), buyer: t, find: `${t} who would want: ${sells}`.slice(0, 300) } : { name: t.slice(0, 60), promise: t, find: `People who would want: ${t}`.slice(0, 300) });
      }}
    >
      <Input value={v} maxLength={120} onChange={(e) => setV(e.target.value)} aria-label={part === "buyer" ? "Who else to try it with" : "What else it could promise"} placeholder={part === "buyer" ? "Try it with someone else" : "Try promising something else"} className="pointer-coarse:h-11 pointer-coarse:text-base" />
      <Button type="submit" variant="secondary" aria-disabled={!ok || busy} className="h-10 aria-disabled:opacity-50 pointer-coarse:h-11">Try it beside</Button>
    </form>
  );
}
function Priced({ m, busy, say }: { m: Model; busy: boolean; say: Doing["say"] }) {
  const [v, setV] = useState("");
  const n = Number(v.replace(/[$,\s]/g, ""));
  const ok = v.trim() !== "" && Number.isFinite(n) && n > 0;
  return (
    <form className="flex gap-2" onSubmit={(e) => (e.preventDefault(), ok && !busy && say("set-system", { price: n, per: m.path.earns.price?.per ?? "once" }))}>
      <Input value={v} inputMode="decimal" onChange={(e) => setV(e.target.value)} aria-label="What it costs to buy" placeholder={m.money.each.price.v === null ? "What does one cost to buy?" : `${cash(m.money.each.price.v, m.unit)} as written. What should it be?`} className="pointer-coarse:h-11 pointer-coarse:text-base" />
      <Button type="submit" variant="secondary" aria-disabled={!ok || busy} className="h-10 aria-disabled:opacity-50 pointer-coarse:h-11">Use it</Button>
    </form>
  );
}
function Cost({ m, busy, say }: { m: Model; busy: boolean; say: Doing["say"] }) {
  const [v, setV] = useState("");
  const n = Number(v.replace(/[$,\s]/g, ""));
  const ok = v.trim() !== "" && Number.isFinite(n) && n >= 0;
  return (
    <form className="flex gap-2" onSubmit={(e) => (e.preventDefault(), ok && !busy && say("shape-business", { say: [{ is: "each", value: n }] }))}>
      <Input value={v} inputMode="decimal" onChange={(e) => setV(e.target.value)} aria-label="What one costs you to make" placeholder={m.money.each.make.v === null ? "What does one cost you to make?" : `${cash(m.money.each.make.v, m.unit)} now. What should it be?`} className="pointer-coarse:h-11 pointer-coarse:text-base" />
      <Button type="submit" variant="secondary" aria-disabled={!ok || busy} className="h-10 aria-disabled:opacity-50 pointer-coarse:h-11">Use it</Button>
    </form>
  );
}

export function Picked({ p, m, busy, past, act, onClose }: { p: Part; m: Model; busy: boolean; past: boolean; act: Doing; onClose: () => void }) {
  const price = m.money.each.price.v;
  const small = "pointer-coarse:min-h-11";
  const group = p.of.length > 1;
  return (
    <section aria-label={p.name} className="w-full max-w-xl space-y-3 rounded-panel bg-background p-4 shadow-float ring-1 ring-border">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-base leading-snug font-medium text-balance">{p.kind === "price" ? `${p.name} each` : p.name}</h2>
          <p className="text-sm text-muted-foreground">{p.says}</p>
        </div>
        <Button variant="ghost" size="icon" aria-label="Close" className="-mt-1 -mr-1 shrink-0 pointer-coarse:size-11" onClick={onClose}><X /></Button>
      </div>
      {p.nums.length > 0 && (
        <dl className="grid grid-cols-2 gap-x-5 gap-y-2 text-sm sm:grid-cols-3">
          {p.nums.slice(0, 6).map((n) => (
            <div key={n.id}>
              <dt className="text-xs text-muted-foreground">{n.label}</dt>
              <dd><N n={n} className="font-medium" /><span className="block text-xs text-muted-foreground">{n.is === "unknown" ? n.from : n.is === "assumed" ? STAND.assumed : n.from}</span></dd>
            </div>
          ))}
        </dl>
      )}
      {p.uses.length > 0 && (
        <ul aria-label="What it leans on" className="space-y-1.5">
          {p.uses.slice(0, 6).map((u) => (
            <li key={u.name} className="flex items-center gap-2.5 text-sm">
              <LogoTile brand={u.brand} name={u.name} />
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{u.name}</span><span className="block truncate text-xs text-muted-foreground">{u.does} · {u.from}</span></span>
              {!u.read && p.kind === "money" && <span className="shrink-0 text-xs text-muted-foreground">Nothing read yet</span>}
            </li>
          ))}
        </ul>
      )}
      {!past && (
        <>
          {p.kind === "who" && !group && <Another key={p.id} part="buyer" m={m} busy={busy} say={act.say} />}
          {p.kind === "offer" && <Another key={p.id} part="promise" m={m} busy={busy} say={act.say} />}
          {p.kind === "price" && m.money.each.price.is !== "counted" && <Priced key={p.id} m={m} busy={busy} say={act.say} />}
          {p.kind === "make" && <Cost key={p.id} m={m} busy={busy} say={act.say} />}
          <div className="flex flex-wrap items-center gap-2 empty:hidden">
            {group && <Button size="sm" variant="secondary" className={small} onClick={() => act.open(p.id)}>Open all {p.of.length}</Button>}
            {p.kind === "price" && price !== null && [Math.max(1, Math.round(price * 0.85)), nextPrice(price)].map((n) => <Button key={n} size="sm" variant="secondary" className={small} onClick={() => act.ask(`Charge ${cash(n, m.unit)}`)}>What if it's {cash(n, m.unit)}</Button>)}
            {p.kind === "way" && p.nums.some((n) => n.id === "made") && !group && <Button size="sm" variant="secondary" className={small} onClick={() => act.ask("What if twice as many people came from this")}>What if twice as many came</Button>}
            {p.kind === "way" && p.nums.some((n) => n.id === "made") && !group && <Button size="sm" variant="secondary" className={small} onClick={() => act.ask("What if I stop this")}>What if it stopped</Button>}
            {p.kind === "loop" && p.at && !group && <Button size="sm" className={small} onClick={() => void (window.location.hash = hashOf(p.at ?? ""))}>Open it</Button>}
            {p.kind === "loop" && p.at && !group && p.state === "on" && <Button size="sm" variant="secondary" className={small} onClick={() => act.ask("What if I turn this off")}>What if it was off</Button>}
            {(p.kind === "limit" || p.kind === "needs") && !group && <Button size="sm" variant="secondary" aria-disabled={busy} className={small} onClick={() => act.say("shape-business", { say: [{ is: p.kind, name: p.name, drop: true }] })}>It doesn't limit me any more</Button>}
            {p.kind === "money" && <Button size="sm" variant="secondary" className={small} onClick={() => act.ask("Where does the money go")}>Where it goes</Button>}
            {p.at && p.kind !== "loop" && <a href={hashOf(p.at)} className={FOLLOW}>See it</a>}
            {ALL[p.kind] && <a href={`#/in/${encodeURIComponent(m.space)}?at=env%2F${ALL[p.kind]?.env}`} className={FOLLOW}>{ALL[p.kind]?.says}</a>}
          </div>
          <p className="text-xs text-muted-foreground">{p.may}</p>
          {!group && <Behind key={`behind ${p.id}`} p={p} m={m} busy={busy} act={act} />}
        </>
      )}
    </section>
  );
}
