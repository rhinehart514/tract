// What the shell reads, all through the protocol, and the one way it says a move's presses.

import { useMemo } from "react";
import type { Receipt, Thing } from "@protocol/types.ts";
import type { Lineup } from "@core/lineup.ts";
import type { Move, Press } from "@core/moves.ts";
import { answer, sayMine, useLook, useOnce } from "@/lib/protocol";

export interface Business {
  space: string;
  name: string;
}
export const useBusinesses = (): Business[] => {
  // Followed, so a business just started has its name at once.
  const root = useLook(useMemo(() => ({ kind: "product", limit: 200 }), [])).seen;
  return useMemo(() => (root?.groups.find((g) => g.kind === "product")?.things ?? []).map((t) => ({ space: t.at.split("/")[0] ?? "", name: t.name })), [root]);
};

// The moves worth making, ranked: across everything, or in one business. Looked at once, and again
// when `tick` moves.
export const useNext = (space: string | null, tick = 0): { moves: Thing[]; ready: boolean; error: Error | null } => {
  const looked = useOnce(useMemo(() => (space ? { at: space, kind: "next" } : { kind: "next" }), [space]), tick);
  return { moves: looked.seen?.groups[0]?.things ?? [], ready: looked.seen !== null, error: looked.error };
};
export const moveOf = (t: Thing): Move => t.data as unknown as Move;

export const useLineupRead = (): { lineup: Lineup | null; error: Error | null; retry: () => void } => {
  const { seen, error, retry } = useLook(useMemo(() => ({ kind: "lineup" }), []));
  return { lineup: (seen?.groups[0]?.things[0]?.data as unknown as Lineup | undefined) ?? null, error, retry };
};
export const useLineup = (): Lineup | null => useLineupRead().lineup;

export const receiptWords = (r: Receipt): { says: string; bad: boolean } => {
  if (r.was === "done") return { says: r.says.replace(/\s+(?:as|to)\s+[^\s:/]+\/(?:workspace|surface|work|flow|version|idea|business)\/[^\s]+?(?=\.?(?:\s|$))/g, "").replace(/:?\s+[^\s:/]+\/(?:workspace|surface|work|flow|version|idea|business)\/[^\s]+/g, ".").replace(/\.{2,}/g, "."), bad: false };
  if (r.was === "refused") return { says: r.says, bad: true };
  if (r.was === "stale") return { says: r.says, bad: true };
  if (r.was === "waiting") return { says: "It's waiting for your yes, on its product.", bad: false };
  return { says: "Said.", bad: false };
};

// Each press in order; the person pressed the button, so each want is signed as theirs.
// A thing by its address, watched or read once; nothing while there is none.
export const useLookAt = (at: string | null) => useLook(useMemo(() => (at ? { at } : null), [at]));
export const useOnceAt = (at: string | null) => useOnce(useMemo(() => (at ? { at } : null), [at]));

// A yes to a change that's ready. Turning on waits for a yes over its own words (docs/adr/0042), and those
// words were on the card: it's given only when what's asked is exactly what was read.
export const sayChange = (m: Pick<Move, "change" | "press">, presses: Press[] = m.press) => sayShown(m.change?.shows ?? undefined, presses);
// A yes to exactly what was on screen: if what it would do reads differently by now, nothing is done.
export const sayShown = async (shows: string | undefined, presses: Press[]): Promise<{ says: string; bad: boolean }> => {
  let last = { says: "It's in.", bad: false };
  for (const p of presses) {
    if (p.is !== "want") continue;
    const r = await sayMine({ space: p.space, act: p.act, input: p.input, ...(p.on ? { on: p.on } : {}) });
    if (r.was !== "waiting") last = receiptWords(r);
    else if (r.plan.shows === shows) last = receiptWords(await answer(r.at, r.digest, true));
    else last = { says: "What it would do has changed. Read it again.", bad: true };
    if (last.bad) break;
  }
  return last;
};

export const pressAll = async (presses: Press[]): Promise<{ says: string; bad: boolean }> => {
  let last = { says: "Nothing to do.", bad: false };
  for (const p of presses) {
    const r = p.is === "want" ? await sayMine({ space: p.space, act: p.act, input: p.input, ...(p.on ? { on: p.on } : {}) }) : await answer(p.to, p.digest, true);
    last = receiptWords(r);
    if (last.bad) break;
  }
  return last;
};
