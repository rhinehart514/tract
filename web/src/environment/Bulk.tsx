// What can be done to everything picked, at once. Each row is held to everything one alone would be, and
// what became of each is shown, with one undo where all of it can be taken back.

import { X } from "lucide-react";
import { useState } from "react";
import { partsOfAddress } from "@protocol/client.ts";
import { Button } from "@/components/ui/button";
import { pressAll } from "@/lab/shell/data";
import { note } from "@/lab/shell/ctx";
import type { Move } from "@core/moves.ts";
import { forget, remember, type Step } from "@/lab/shell/undo";
import { each, run, valueOf, type Came, type Row } from "./data.ts";
import { MoveMoney } from "./Move.tsx";


// An act on many: its words, the one thing to fill in (if any) and what it sends.
interface Deed {
  label: string;
  act: string;
  ask?: { label: string; type: "date" | "number" | "text"; optional?: boolean };
  input: (v: string) => Record<string, unknown>;
}
const GOAL: Deed[] = [
  { label: "Pause", act: "set-goal", input: () => ({ state: "paused" }) },
  { label: "Resume", act: "set-goal", input: () => ({ state: "open" }) },
  { label: "Done", act: "set-goal", input: () => ({ state: "done" }) },
  { label: "Due day", act: "set-goal", ask: { label: "Due", type: "date" }, input: (v) => ({ due: v || null }) },
  { label: "Money", act: "set-goal", ask: { label: "Dollars each", type: "number" }, input: (v) => ({ money: Number(v) }) },
  { label: "Order", act: "set-goal", ask: { label: "Place in line", type: "number" }, input: (v) => ({ order: Number(v) }) },
  { label: "Hand to", act: "hand-off", ask: { label: "Agent or person", type: "text" }, input: (v) => ({ to: v }) },
  { label: "Put away", act: "put-away", ask: { label: "Why", type: "text" }, input: (v) => ({ why: v }) },
];
const APPROACH: Deed[] = [
  { label: "Pause", act: "pause-fork", input: () => ({}) },
  { label: "Resume", act: "resume-fork", input: () => ({}) },
  { label: "Stop", act: "stop-fork", ask: { label: "Why", type: "text" }, input: (v) => ({ why: v }) },
  { label: "Keep running", act: "keep-running", ask: { label: "Who it's for", type: "text" }, input: (v) => ({ for: v }) },
  { label: "Bring back", act: "bring-back", input: () => ({}) },
];

export function Bulk({ kind, rows, business, clear, done }: { kind: string; rows: Row[]; business: (s: string) => string; clear: () => void; done: () => void }) {
  const [deed, setDeed] = useState<Deed | null>(null);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [came, setCame] = useState<Came | null>(null);
  const [moving, setMoving] = useState(false);
  const [taken, setTaken] = useState<Step | null>(null);
  const on = rows.map((r) => r.at);
  const moves = kind === "next" ? rows.map((r) => r.data as unknown as Move).filter((m) => m.press?.length && !m.items?.length) : [];
  const go = async (d: Deed, v: string) => {
    setBusy(true);
    const out = await each(d.act, on, d.input(v));
    setBusy(false);
    setDeed(null);
    setValue("");
    if (out) setCame(out);
    // Typed "undo" and ⌘Z take back the same thing as the button.
    if (out?.of && out.rows.some((r) => r.was === "done")) {
      const step: Step = { says: out.says, run: async () => ((await undo(out.of)), setCame(null), "") };
      setTaken(step);
      remember(step);
    }
    done();
  };
  const end = async () => {
    setBusy(true);
    const r = await run({ space: "~", act: "each", input: { do: "revoke", rows: rows.map((x) => ({ space: partsOfAddress(x.at).space, input: { authority: Number(x.data.authority) } })) } });
    setBusy(false);
    if (r?.was === "done") clear();
    done();
  };
  const undo = (of: Came["of"]) => (of ? run({ space: of.space, act: "undo-each", input: { of: of.at } }) : Promise.resolve(null));
  const bad = came?.rows.filter((r) => r.was !== "done") ?? [];
  const deeds = kind === "goal" ? GOAL : kind === "approach" ? APPROACH : [];
  if (!rows.length && !came) return null;
  return (
    <div role="region" aria-label="With what's picked" className="rounded-panel bg-background p-2 shadow-float ring-1 ring-selection/40">
      {came && (
        <div className="mb-1 border-b border-border px-2 pb-2 text-sm">
          <div className="flex items-center gap-2">
            <p role="status" className="min-w-0 flex-1">{came.says}</p>
            {came.of && came.rows.some((r) => r.was === "done") && (
              <Button size="sm" variant="outline" onClick={() => (taken && forget(taken), void undo(came.of).then(() => (setCame(null), done())))}>Undo all</Button>
            )}
            <Button size="sm" variant="ghost" aria-label="Dismiss" onClick={() => setCame(null)}><X /></Button>
          </div>
          {bad.length > 0 && (
            <ul className="max-h-32 overflow-y-auto pt-1 text-muted-foreground">
              {bad.map((r) => <li key={r.on}>{rows.find((x) => x.at === r.on)?.name ?? r.on}: {r.was === "waiting" ? "waits for your yes" : r.says || r.was}</li>)}
            </ul>
          )}
        </div>
      )}
      {rows.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="px-2 text-sm font-medium tabular-nums">{rows.length} picked</span>
          {deeds.map((d) => (
            <Button key={d.label} size="sm" variant="ghost" aria-disabled={busy} aria-expanded={deed === d} onClick={() => (d.ask ? (setDeed(d), setValue("")) : void go(d, ""))}>{d.label}</Button>
          ))}
          {kind === "goal" && rows.length > 1 && <Button size="sm" variant="ghost" aria-expanded={moving} onClick={() => setMoving(!moving)}>Move money</Button>}
          {kind === "authority" && <Button size="sm" variant="ghost" aria-disabled={busy} onClick={() => void end()}>End {rows.length > 1 ? "these" : "it"}</Button>}
          {moves.length > 0 && (
            <Button size="sm" variant="ghost" aria-disabled={busy} onClick={() => (setBusy(true), void pressAll(moves.flatMap((m) => m.press)).then((r) => note(r.says, r.bad), (e: Error) => note(e.message, true)).finally(() => (setBusy(false), done())))}>
              Do {moves.length === rows.length ? "these" : `the ${moves.length} that need no reading`}
            </Button>
          )}
          <Button size="sm" variant="ghost" className="ml-auto" aria-label="Pick nothing" onClick={clear}><X /></Button>
        </div>
      )}
      {deed?.ask && (
        <form className="flex items-center gap-2 px-2 pt-2" onSubmit={(e) => (e.preventDefault(), void go(deed, value.trim()))}>
          <label className="flex min-w-0 flex-1 items-center gap-2 text-sm text-muted-foreground">
            {deed.ask.label}
            <input autoFocus required={deed.act !== "set-goal"} type={deed.ask.type} value={value} onChange={(e) => setValue(e.target.value)} className="min-w-0 flex-1 rounded-item bg-surface px-2 py-1.5 text-foreground ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-ring/60" />
          </label>
          <Button size="sm" type="submit" aria-disabled={busy}>{deed.label} {rows.length}</Button>
        </form>
      )}
      {moving && rows.length > 1 && (
        <div className="px-2 pt-2">
          <MoveMoney pots={rows.map((r) => ({ at: r.at, space: r.space, name: r.name, money: Number(valueOf(r, "money") ?? NaN) || null }))} into={(rows.at(-1) as Row).at} each={null} business={business} done={() => (setMoving(false), clear(), done())} />
        </div>
      )}
    </div>
  );
}

