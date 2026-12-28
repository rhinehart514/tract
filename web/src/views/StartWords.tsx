// Starting a business from words, before there's any code: its name for now, and what you want from it.
// Asked for through the protocol like everything else, and it opens on that goal.

import { useState } from "react";
import { addressOf, partsOfAddress } from "@protocol/client.ts";
import type { Address } from "@protocol/types.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { askFor, askId, useOnce, type Outcome } from "@/lib/protocol";

// Where to go once something is made: the business that was started, on the goal it was started for, or
// the goal or idea itself. Each is numbered like the statement that made it.
export const madeBy = (act: string, space: string, input: Record<string, unknown>, r: Outcome): Address | null => {
  if (r.was !== "done") return null;
  const { id } = partsOfAddress(r.at);
  if (act === "goal" || act === "idea") return addressOf(space, act, id);
  const started = act === "start" ? / is started: (\S+)\.$/.exec(r.says)?.[1] : undefined;
  return started ? (input.goal ? addressOf(started, "goal", id) : addressOf(started)) : null;
};

export function StartWords({ onStarted }: { onStarted: (to: Address) => void }) {
  const { seen, error } = useOnce({ at: "~" });
  const can = seen?.thing?.can?.find((c) => c.act === "start");
  const [name, setName] = useState("");
  const [goal, setGoal] = useState("");
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState("");
  const start = async () => {
    if (!can || busy || !name.trim()) return;
    setBusy(true);
    setWrong("");
    try {
      const input = { name: name.trim(), ...(goal.trim() ? { goal: goal.trim() } : {}) };
      const r = await askFor({ id: askId(), space: "~", can, input });
      const to = madeBy("start", "~", input, r);
      if (to) return onStarted(to);
      setWrong("says" in r ? r.says : "It wasn't started. Try again.");
    } catch (e) {
      setWrong((e as Error).message);
    }
    setBusy(false);
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); void start(); }} className="space-y-4">
      <div className="space-y-1">
        <label htmlFor="start-goal" className="text-sm text-foreground">What do you want, or wonder about?</label>
        <Textarea id="start-goal" autoFocus maxLength={1000} value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="Something local shops would pay for every month" className="min-h-20" />
      </div>
      <div className="space-y-1">
        <label htmlFor="start-name" className="text-sm text-foreground">Call it something for now</label>
        <Input id="start-name" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} className="pointer-coarse:h-11" />
      </div>
      {can && <p className="text-xs text-muted-foreground">{can.then}</p>}
      {(wrong || (error && !can)) && <p role="alert" className="text-sm text-destructive">{wrong || error?.message}</p>}
      <Button type="submit" disabled={!name.trim() || !can} aria-disabled={busy} className="pointer-coarse:min-h-11">{busy ? "Starting…" : "Start it"}</Button>
    </form>
  );
}
