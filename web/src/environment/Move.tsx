// Money moved from one or several objectives to one, with what each gives up read before one yes. Used
// by what's picked in a pane and by a sentence that says it. Nothing moves unless every part of it can.

import { useState } from "react";
import { sayMine } from "@/lib/protocol";
import { Button } from "@/components/ui/button";
import { note } from "@/lab/shell/ctx";
import { receiptWords } from "@/lab/shell/data";
import { remember } from "@/lab/shell/undo";
import { amount } from "@core/model.ts";

export interface Pot {
  at: string;
  space: string;
  name: string;
  money: number | null;
}

const moveOne = (from: Pot, to: Pot, money: number, test?: boolean) => sayMine({ space: from.space === to.space ? from.space : "~", act: "move", input: { from: from.at, to: to.at, money, ...(test ? { try: true } : {}) } });
const has = (n: number | null) => (n === null ? "no money" : amount(n, "$"));

export function MoveMoney({ pots, into, each, business, done }: { pots: Pot[]; into: string; each: number | null; business: (s: string) => string; done: () => void }) {
  const [toAt, setTo] = useState(into);
  const [money, setMoney] = useState(each === null ? "" : String(each));
  const [says, setSays] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const to: Pot = pots.find((p) => p.at === toAt) ?? pots[pots.length - 1] ?? { at: "", space: "~", name: "", money: null };
  const froms = pots.filter((p) => p.at !== to.at);
  const n = Number(money);
  const good = Number.isFinite(n) && n > 0;
  // Every part asked first, so a refusal stops all of it.
  const tried = async (): Promise<string[] | null> => {
    const all = await Promise.all(froms.map((f) => moveOne(f, to, n, true)));
    const no = all.findIndex((r) => r.was !== "done");
    if (no >= 0) {
      setSays([`${froms[no]?.name}: ${receiptWords(all[no] as Awaited<ReturnType<typeof moveOne>>).says}`, "Nothing was moved."]);
      return null;
    }
    const out = all.map((r) => (r.was === "done" ? r.says : ""));
    setSays(out);
    return out;
  };
  const go = async () => {
    setBusy(true);
    try {
      if (!(await tried())) return;
      const moved: Pot[] = [];
      let stopped = "";
      for (const f of froms) {
        const r = await moveOne(f, to, n);
        if (r.was !== "done") {
          stopped = receiptWords(r).says;
          break;
        }
        moved.push(f);
      }
      if (!moved.length) return note(stopped || "Nothing was moved.", true);
      const back = async () => {
        for (const f of moved) await moveOne(to, f, n);
        return `Moved ${amount(n * moved.length, "$")} back.`;
      };
      const step = { says: `${amount(n * moved.length, "$")} moved back`, run: back };
      remember(step);
      note(stopped ? `Only ${moved.length} of ${froms.length} moved: ${stopped} Type “undo” to put it back.` : `Moved ${amount(n * moved.length, "$")} to ${to.name}. Type “undo” or press ⌘Z to put it back.`, Boolean(stopped));
      done();
    } catch (e) {
      note(`${(e as Error).message} Check the amounts: it may not all have been sent.`, true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="space-y-2 text-sm" onSubmit={(e) => (e.preventDefault(), good && void go())}>
      <label className="flex items-center gap-2 text-muted-foreground">
        To
        <select value={to.at} onChange={(e) => (setTo(e.target.value), setSays([]))} className="min-w-0 flex-1 rounded-item bg-surface px-2 py-1.5 text-foreground ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-2.5">
          {pots.map((p) => <option key={p.at} value={p.at}>{p.name} ({business(p.space)})</option>)}
        </select>
      </label>
      <label className="flex items-center gap-2 text-muted-foreground">
        {froms.length > 1 ? "Dollars from each" : "Dollars"}
        <input autoFocus required min={1} type="number" value={money} onChange={(e) => (setMoney(e.target.value), setSays([]))} className="w-28 rounded-item bg-surface px-2 py-1.5 text-foreground ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-ring/60" />
      </label>
      <ul className="max-h-48 divide-y divide-border/60 overflow-y-auto">
        {froms.map((f) => (
          <li key={f.at} className="flex items-baseline justify-between gap-3 py-1">
            <span className="min-w-0 truncate">{f.name} <span className="text-muted-foreground">{business(f.space)}</span></span>
            <span className="shrink-0 tabular-nums">{has(f.money)}{good && <> → {amount((f.money ?? 0) - n, "$")}</>}</span>
          </li>
        ))}
        <li className="flex items-baseline justify-between gap-3 py-1 font-medium">
          <span className="min-w-0 truncate">{to.name} <span className="font-normal text-muted-foreground">{business(to.space)}</span></span>
          <span className="shrink-0 tabular-nums">{has(to.money)}{good && <> → {amount((to.money ?? 0) + n * froms.length, "$")}</>}</span>
        </li>
      </ul>
      {says.length > 0 && <ul role="status" className="space-y-0.5 text-muted-foreground">{says.map((s, i) => <li key={i}>{s}</li>)}</ul>}
      <div className="flex justify-end gap-2">
        <Button size="sm" type="button" variant="ghost" aria-disabled={busy} onClick={() => good && void tried()}>What it costs</Button>
        <Button size="sm" type="submit" aria-disabled={busy || !good}>{busy ? "Moving…" : <>Move {good ? amount(n * froms.length, "$") : "it"}</>}</Button>
      </div>
    </form>
  );
}
