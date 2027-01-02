// The product's captain as a person meets it (docs/adr/0069): on or off and its limit, what it last said, what
// it did and why. Read and told through the protocol like everything else here.

import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { Can, Receipt } from "@protocol/types.ts";
import { receiptWords } from "@/lab/shell/data";
import { askFor, askId, sayMine, useLook } from "@/lib/protocol";

export interface Logged {
  id: number;
  what: "turn" | "job";
  at: string;
  state: "running" | "done" | "failed" | "stopped";
  woke: string[];
  did: string;
  why: string;
  tell: string;
  title: string;
  kind: string;
  result: string;
  cost: number | null;
  turn: number | null;
  branch?: string;
  passed?: boolean | null;
}
export interface CaptainData {
  is: "off" | "paused" | "thinking" | "working" | "limit" | "watching";
  aDay: number;
  jobsADay: number;
  may: string[];
  rules: string;
  used: number;
  held: number;
  jobs: number;
  message: { id: number; says: string; at: string; because: string } | null;
  now: { title: string; kind: string; since: string } | null;
  log: Logged[];
}
export const usd = (n: number): string => (Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`);

type Said = { says: string; bad: boolean };
const words = (e: unknown): Said => ({ says: e instanceof Error ? e.message : String(e), bad: true });
export const useCaptain = (space: string) => {
  const { seen } = useLook(useMemo(() => ({ at: space, kind: "captain" }), [space]));
  const thing = seen?.groups.find((g) => g.kind === "captain")?.things[0];
  const data = (thing?.data as unknown as CaptainData | undefined) ?? null;
  const on = thing?.can?.find((c) => c.act === "captain");
  const press = useCallback((act: string, input: Record<string, unknown> = {}): Promise<Said> => sayMine({ space, act, on: space, input }).then((r: Receipt) => receiptWords(r), words), [space]);
  return {
    data,
    say: useCallback((says: string) => press("captain-say", { says }), [press]),
    pause: useCallback(() => press("captain-pause"), [press]),
    off: useCallback(() => press("captain-off"), [press]),
    // Turning it on is a yes to its limits, so it goes the way every yes does: the plan, then the answer.
    turnOn: useCallback(async (input: { a_day: number; jobs: number; may: string[]; rules: string }): Promise<Said> => {
      if (!on || !thing) return { says: "Still reading. Press it again in a moment.", bad: true };
      try {
        const r = await askFor({ id: askId(), space, can: on satisfies Can, on: thing.at, input });
        return r.was === "done" ? { says: r.says, bad: false } : { says: "says" in r && r.says ? r.says : r.was === "waiting" ? "It’s waiting for your yes, under what waits on you." : "What this does has changed. Look again.", bad: r.was !== "waiting" };
      } catch (e) {
        return words(e);
      }
    }, [on, space, thing]),
  };
};
export type CaptainHere = ReturnType<typeof useCaptain>;

// The last one you pressed Got it on, on this computer.
const readKey = (space: string) => `captain-read:${space}`;
const heard = new Set<() => void>();
export const markRead = (space: string, id: number): void => {
  localStorage.setItem(readKey(space), String(id));
  for (const f of heard) f();
};
const follow = (f: () => void) => (heard.add(f), () => void heard.delete(f));
export const useUnread = (space: string, captain: CaptainData | null): CaptainData["message"] => {
  const read = useSyncExternalStore(follow, () => Number(localStorage.getItem(readKey(space)) ?? 0));
  const m = captain?.message ?? null;
  // The same one while it's the same, so nothing on screen is worked out again for it.
  return useMemo(() => (m && m.id > read ? m : null), [m?.id, read]); // eslint-disable-line react-hooks/exhaustive-deps
};
