// A yes given ahead: "Codex may do this twice a day until March" (docs/adr/0037). A person says yes to
// it once, like anything else; after that the same agent's asks inside the limits don't wait. Worked out
// from what was said each time, so stopping it, or its last day passing, is enough.

import type { Kept, Said, Speaker } from "./said.ts";
import { ACTS, AllowIn, needsOf } from "./acts.ts";

const HOURS = { day: 24, week: 24 * 7 } as const;
export const markOf = (seq: number): string => `standing:${seq}`;

// When the capability of that name was last connected or taken away, in the order things were answered.
const capabilityChanged = async (said: Said, id: string, products: string[]): Promise<number> => {
  const asked = (await Promise.all(["~", ...products].map((p) => said.wants(p, ["connect", "disconnect"])))).flat().filter((k) => k.s.is === "want" && k.s.input?.id === id);
  return Math.max(0, ...[...(await said.settledBy(asked.map((k) => k.seq))).values()].filter((x) => x.yes && x.state === "done").map((x) => x.order));
};

// The yes that covers this ask, or null when it has to wait.
export const standingFor = async (said: Said, from: Speaker, space: string, act: string, input: Record<string, unknown>, today: string, products: () => Promise<string[]>): Promise<{ seq: number; by: string } | null> => {
  if (space === "~" || (Object.hasOwn(ACTS, act) && ACTS[act]?.ahead === false) || needsOf(act, input) === "nothing") return null;
  const wants = (await said.list(space, { is: ["want"] })).filter((k): k is Kept & { s: { is: "want" } } => k.s.is === "want" && (k.s.act === "allow" || k.s.act === "stop-allowing"));
  if (!wants.length) return null;
  const settled = await said.settledBy(wants.map((k) => k.seq));
  // Newest yes first: the order they were answered in, not asked in.
  const yeses = wants.flatMap((k) => { const s = settled.get(k.seq); return s?.yes && s.state === "done" ? [{ k, s }] : []; }).sort((a, b) => b.s.order - a.s.order);
  const stopped = yeses.find((y) => y.k.s.act === "stop-allowing" && y.k.s.input?.act === act)?.s.order ?? 0;
  const pack = Object.hasOwn(ACTS, act) ? undefined : (await said.packs()).find((g) => g.pack.acts?.some((a) => a.id === act));
  // So many times a day is no limit on money: only a goal's dollars cover what spends it (./handover.ts).
  if (pack?.pack.acts?.some((a) => a.id === act && a.spends)) return null;
  // What a capability is can change under the same name: connected or taken away since, the yes was for another one.
  const swapped = act === "do-with" ? await capabilityChanged(said, String(input.capability), await products()) : 0;
  for (const { k, s } of yeses) {
    if (k.s.act !== "allow" || s.order < stopped) continue;
    const a = AllowIn.safeParse(k.s.input);
    if (!a.success || a.data.act !== act || (k.by.is === "agent" && k.key !== from.key)) continue;
    const only = Object.entries(a.data.only ?? {});
    // One that names what it's for says nothing about the rest. One given before that had to be named covers nothing.
    if (only.some(([k2, v]) => input[k2] !== v) || (act === "do-with" && !(a.data.only?.capability && a.data.only.tool))) continue;
    if (swapped > s.order) return null;
    // A pack put in again since then may mean something else by it.
    if (pack && ((await said.settledBy([pack.want])).get(pack.want)?.order ?? 0) > s.order) return null;
    // The latest one for this agent is the one that holds: a tighter limit replaces a looser one.
    if (a.data.until < today) return null;
    return (await said.settledUnder(markOf(k.seq), HOURS[a.data.per])) < a.data.times ? { seq: k.seq, by: s.by } : null;
  }
  return null;
};
