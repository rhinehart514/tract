// Giving authority starts from a sentence. The limits it says are read back, each changeable where it
// stands; then what will happen is written by the side that holds to it, read whole, and only then said
// yes to.

import { Search, X } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { newId, partsOfAddress } from "@protocol/client.ts";
import type { Thing } from "@protocol/types.ts";
import { Button } from "@/components/ui/button";
import { client, seeAgain, useLook } from "@/lib/protocol";
import { Answer } from "@/now/Answer";
import { note } from "@/lab/shell/ctx";
import { cn } from "@/lib/utils";
import { authorityInput, readAuthority, type Limits } from "./authoritysaid.ts";

const INPUT = "rounded-item bg-surface px-2 py-1 text-sm ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-ring/60";
const CHIP = "flex items-center gap-1 rounded-full px-2.5 py-1 text-sm ring-1 ring-border outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60 aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:ring-foreground";

export function Give({ space, businesses, about, said = "", done }: { space: string | null; businesses: { space: string; name: string }[]; about: string; said?: string; done: () => void }) {
  const capabilities = useLook(useMemo(() => ({ kind: "capability", limit: 100 }), []));
  const tools = useMemo(() => {
    const all = (capabilities.seen?.groups.flatMap((g) => g.things) ?? []).filter((t) => (t.can ?? []).some((c) => c.act === "do-with"));
    return [...new Map(all.map((t) => [partsOfAddress(t.at).id, t.name])).entries()].map(([id, name]) => ({ id, name }));
  }, [capabilities.seen]);
  const known = useMemo(() => businesses.map((b) => ({ id: b.space, name: b.name })), [businesses]);
  const [words, setWords] = useState(said);
  // What the person changed by hand wins over what the sentence says.
  const [set, setSet] = useState<Partial<Limits>>({});
  const read = useMemo(() => readAuthority(words, { tools, businesses: known }), [words, tools, known]);
  const limits: Limits = { ...read, ...set };
  const [waiting, setWaiting] = useState<Thing | null>(null);
  const [wrong, setWrong] = useState("");
  const [busy, setBusy] = useState(false);
  const change = (next: Partial<Limits>) => setSet((s) => ({ ...s, ...next }));
  const toggle = (k: "use" | "channels" | "businesses", id: string) => change({ [k]: limits[k].includes(id) ? limits[k].filter((x) => x !== id) : [...limits[k], id] });
  const submit = async () => {
    setWrong("");
    if (!limits.use.length && !limits.channels.length) return setWrong("Say or press what it may use: a tool or a channel.");
    setBusy(true);
    try {
      const c = await client();
      const [r] = await c.say({ id: newId(), space: space ?? "~", is: "want", act: "authorize", input: authorityInput(limits, !space) });
      if (r?.was === "waiting") setWaiting({ at: r.at, kind: "want", name: "Give standing authority", says: "", version: r.digest, waits: { plan: r.plan, digest: r.digest } });
      else setWrong(r && "says" in r ? (r.says ?? "") : "It wasn't taken.");
    } catch (e) {
      setWrong((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  if (waiting)
    return (
      <div className="space-y-2 overflow-y-auto p-4">
        <p className="text-sm text-muted-foreground">This is exactly what happens without you once you say yes.</p>
        {limits.channels.length > 0 && !limits.never && !tools.length && (
          <p role="status" className="text-sm text-warning">
            Nothing can be sent yet: no connected tool sends anything. <a href="#/s/settings" onClick={done} className="underline underline-offset-4">Connect one in Settings</a>. After that, each send is one message to one person, inside the limits below.
          </p>
        )}
        <Answer thing={waiting} onSettled={(s) => (note(`${s.yes ? "You said yes." : "You said no."} ${s.says}`), seeAgain(), done())} />
        <Button size="sm" variant="ghost" onClick={() => setWaiting(null)}>Change the limits</Button>
      </div>
    );
  const number = (k: "times" | "spend" | "spendADay" | "apart", label: string, none: string) => (
    <input type="number" min={0} aria-label={label} placeholder={none} value={limits[k] ?? ""} onChange={(e) => change({ [k]: e.target.value === "" ? null : Number(e.target.value) })} className={cn(INPUT, "w-24")} />
  );
  const channels = [...new Set(["email", "x", "linkedin", "reddit", ...limits.channels])];
  return (
    <form className="space-y-4 overflow-y-auto p-4 text-sm" onSubmit={(e) => (e.preventDefault(), void submit())}>
      <label className="block space-y-1">
        <span className="font-medium">What may happen without you?</span>
        <textarea autoFocus rows={3} value={words} onChange={(e) => (setWords(e.target.value), setSet({}))} placeholder={`Email up to 10 a day${about ? ` about ${about}` : ""} for two weeks, $5 a day, never mention prices`} className={cn(INPUT, "w-full")} />
      </label>
      {words && limits.unread.length > 0 && <p role="status" className="text-warning">Didn't read: {limits.unread.join(", ")}. It isn't part of the limits below.</p>}
      <dl className="divide-y divide-border/70 border-y border-border/70">
        <Line label={limits.never ? "Forbidden" : "May use"}>
          {tools.map((t) => <button key={t.id} type="button" aria-pressed={limits.use.includes(t.id)} onClick={() => toggle("use", t.id)} className={CHIP}>{t.name}</button>)}
          {channels.map((c) => <button key={c} type="button" aria-pressed={limits.channels.includes(c)} onClick={() => toggle("channels", c)} className={CHIP}>{c === "x" ? "Posts on X" : `By ${c}`}</button>)}
          {capabilities.seen && !tools.length && <span className="w-full text-xs text-muted-foreground">No tool is connected that reaches outside yet. A channel covers one once it is.</span>}
        </Line>
        {!space && (
          <Line label="Businesses">
            <Businesses all={known} chosen={limits.businesses} change={(b) => change({ businesses: b })} />
          </Line>
        )}
        {!limits.never && (
          <>
            <Line label="How often">
              {number("times", "Times", "any")} <span className="text-muted-foreground">times in any</span>
              <select aria-label="Counted over" value={limits.per} onChange={(e) => change({ per: e.target.value as "day" | "week" })} className={INPUT}><option value="day">24 hours</option><option value="week">7 days</option></select>
            </Line>
            <Line label="Money">
              <span className="text-muted-foreground">$</span>{number("spendADay", "Dollars in 24 hours", "no limit")}<span className="text-muted-foreground">a day, $</span>{number("spend", "Dollars in all", "no limit")}<span className="text-muted-foreground">in all</span>
            </Line>
            <Line label="One person">
              <span className="text-muted-foreground">at most once in</span>{number("apart", "Days between messages to one person", "no rule")}<span className="text-muted-foreground">days</span>
            </Line>
          </>
        )}
        <Line label="When">
          <span className="text-muted-foreground">until</span>
          <input type="date" required aria-label="Last day" value={limits.until} onChange={(e) => change({ until: e.target.value })} className={INPUT} />
          <label className="flex items-center gap-1.5 text-muted-foreground"><input type="checkbox" checked={limits.weekdays} onChange={(e) => change({ weekdays: e.target.checked })} />Monday to Friday only</label>
          <span className="text-muted-foreground">between</span>
          <input type="time" aria-label="From" value={limits.from} onChange={(e) => change({ from: e.target.value })} className={INPUT} />
          <input type="time" aria-label="To" value={limits.to} onChange={(e) => change({ to: e.target.value })} className={INPUT} />
        </Line>
        <Line label="Agents">
          <input aria-label="Only these agents" placeholder="any agent" value={limits.agents.join(", ")} onChange={(e) => change({ agents: e.target.value.split(",").map((a) => a.trim()).filter(Boolean) })} className={cn(INPUT, "w-44")} />
        </Line>
        <Line label="Told">
          <textarea rows={Math.max(1, limits.rules.length)} aria-label="Rules in words, one a line" placeholder="Rules in words. Agents are told; no machine checks them." value={limits.rules.join("\n")} onChange={(e) => change({ rules: e.target.value ? e.target.value.split("\n") : [] })} className={cn(INPUT, "w-full")} />
        </Line>
      </dl>
      <label className="flex items-center gap-2 text-muted-foreground"><input type="checkbox" checked={limits.never} onChange={(e) => change({ never: e.target.checked })} />Forbid this instead. It wins over every yes.</label>
      {wrong && <p role="alert" className="text-destructive">{wrong}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" aria-disabled={busy}>Read what will happen</Button>
        <p className="text-muted-foreground">Nothing is given until you read it and say yes.</p>
      </div>
    </form>
  );
}

const Line = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="grid grid-cols-[6rem_minmax(0,1fr)] items-start gap-2 py-2">
    <dt className="pt-1 text-muted-foreground">{label}</dt>
    <dd className="flex flex-wrap items-center gap-1.5">{children}</dd>
  </div>
);

// Fifty businesses are found by typing, not by reading a wall of them.
function Businesses({ all, chosen, change }: { all: { id: string; name: string }[]; chosen: string[]; change: (b: string[]) => void }) {
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const found = q.trim() ? all.filter((b) => !chosen.includes(b.id) && b.name.toLowerCase().includes(q.trim().toLowerCase())) : [];
  const add = (id: string) => (change([...chosen, id]), setQ(""), setAt(0));
  return (
    <div className="w-full space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        {chosen.length === 0 && <span className="font-medium">All {all.length}</span>}
        {chosen.map((id) => (
          <button key={id} type="button" aria-label={`Remove ${all.find((b) => b.id === id)?.name ?? id}`} onClick={() => change(chosen.filter((x) => x !== id))} className={CHIP}>{all.find((b) => b.id === id)?.name ?? id} <X aria-hidden className="size-3" /></button>
        ))}
        {all.length > 1 && (
          <span className="flex items-center gap-1 rounded-full px-2 ring-1 ring-border focus-within:ring-2 focus-within:ring-ring/60">
            <Search aria-hidden className="size-3.5 text-muted-foreground" />
            <input type="search" aria-label="Find a business" placeholder={chosen.length ? "Add another" : "Only some? Find one"} value={q} onChange={(e) => (setQ(e.target.value), setAt(0))} onKeyDown={(e) => {
              if (!["ArrowDown", "ArrowUp", "Enter", "Escape"].includes(e.key) || (e.key === "Escape" && !q)) return;
              e.preventDefault();
              if (e.key === "Escape") {
                e.stopPropagation();
                return setQ("");
              }
              if (e.key === "ArrowDown") return setAt((n) => Math.min(found.length - 1, n + 1));
              if (e.key === "ArrowUp") return setAt((n) => Math.max(0, n - 1));
              const hit = found[at];
              if (hit) add(hit.id);
            }} className="w-40 bg-transparent py-1 text-sm outline-none" />
          </span>
        )}
      </div>
      {q.trim() && (
        <ul aria-label="Matching businesses" className="max-h-40 overflow-y-auto rounded-item ring-1 ring-border">
          {found.slice(0, 50).map((b, i) => (
            <li key={b.id}><button type="button" onClick={() => add(b.id)} className={cn("block w-full px-2 py-1 text-left hover:bg-muted", i === at && "bg-muted")}>{b.name}</button></li>
          ))}
          {!found.length && <li className="px-2 py-1 text-muted-foreground">None called that.</li>}
          {found.length > 1 && <li><button type="button" onClick={() => (change([...chosen, ...found.map((b) => b.id)]), setQ(""))} className="block w-full border-t border-border px-2 py-1 text-left font-medium hover:bg-muted">All {found.length} that match</button></li>}
        </ul>
      )}
    </div>
  );
}
