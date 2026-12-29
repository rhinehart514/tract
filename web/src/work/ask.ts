// Asking for an act from a workspace. Two ways, and which one is used is who has read what. `press`
// is for a button that had what will happen written beside it: the press is the yes, held against
// those words (lib/protocol.ts askFor). `ask` is for everything else (a surface, a card's menu): it's
// said, and anything that needs a yes comes back with its whole plan to be read first.

import type { Address, Can } from "@protocol/types.ts";
import { askFor, askId, client, type Outcome } from "@/lib/protocol";

export interface Asked {
  space: string;
  act: string;
  on?: Address | undefined;
  input?: Record<string, unknown> | undefined;
}

export const ask = async ({ space, act, on, input = {} }: Asked, id: string = askId()): Promise<Outcome> => {
  const c = await client();
  const [r] = await c.say({ id, space, is: "want", act, input, ...(on ? { on } : {}) });
  if (!r) return { was: "refused", says: "Cofork gave no receipt." };
  if (r.was === "refused") return { was: "refused", says: r.says };
  if (r.was === "waiting") return { was: "waiting", at: r.at, waits: { plan: r.plan, digest: r.digest } };
  if (r.was === "stale") return { was: "stale", now: r.now, says: r.says };
  return { was: "done", says: r.was === "done" ? r.says : "Said.", at: r.at, undo: null };
};

export const press = async (a: Asked): Promise<Outcome> => {
  const c = await client();
  // A yes is only ever given to an act that's offered where it's being asked.
  const offered = await Promise.all([...new Set([a.on ?? a.space, a.space])].map((at) => c.look({ at, limit: 1 }).then((s) => s.thing?.can ?? [], () => [] as Can[])));
  const can = offered.flat().find((x) => x.act === a.act);
  return can ? askFor({ id: askId(), space: a.space, can, input: a.input ?? {}, ...(a.on ? { on: a.on } : {}) }) : ask(a);
};

// What to tell a person of an outcome.
export const why = (r: Outcome): string => (r.was === "waiting" ? "It's waiting for a yes." : r.was === "changed" ? "What this does has changed since it was on screen. Nothing was sent: try again." : r.was === "stale" ? `${r.says} ${r.now.says}` : r.says);

// The place an act says it made: "Forked: acme/workspace/pricing."
export const madeAt = (says: string): { space: string; kind: string; id: string } | null => {
  const m = /([^\s:/]+)\/(workspace|surface)\/([^\s]+?)\.?(?:\s|$)/.exec(says);
  return m ? { space: decodeURIComponent(m[1] ?? ""), kind: m[2] ?? "", id: decodeURIComponent(m[3] ?? "") } : null;
};
