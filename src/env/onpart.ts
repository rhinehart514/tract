// Which part of the product each agent is on, said by the agent as it starts. The parts are read from
// the code (../core/partlist.ts); who's on one is the last thing each of them said, for a few hours.
// It's what they said and nothing more: it can be wrong, and it never stands for work that was done.
// Nobody says it for somebody else, and saying it starts, sends and approves nothing.

import { z } from "zod";
import type { Gtm } from "../app.ts";
import { atMs } from "../core/outcomes.ts";
import { picked, type PickPart } from "../core/partlist.ts";
import { addressOf, partsOfAddress } from "../protocol/client.ts";
import { GtmError } from "../shared/errors.ts";
import type { Act, Doing } from "./acts.ts";
import type { Draft, Kind } from "./kinds.ts";
import type { Who } from "../protocol/types.ts";

// Said and then nothing for this long: whoever it was has most likely stopped.
const HOLDS = 4 * 3_600_000;
const NONE = "none";
const NEW = "new";

export const OnPart = z.strictObject({
  part: z.string().trim().min(1).max(200).describe('Its key or address, from look kind "product-part". "none" when the work is about no one part, "new" when it isn\'t listed'),
  name: z.string().trim().min(1).max(60).regex(/^[^\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]*$/u, "One line, please.").optional().describe('What to call it. Only with "new"'),
  // Two Claude Codes on one computer are one speaker (./said.ts), and can be on two parts at once.
  session: z.string().max(60).optional().describe("Filled in for you. Leave it out"),
});

const keyIn = (part: string): string => {
  const p = partsOfAddress(part);
  return p.kind === "product-part" && p.id ? p.id : part;
};
const partIn = async (i: Record<string, unknown>, d: Doing): Promise<PickPart | null> => {
  const { part, name } = OnPart.parse(i);
  if (part === NONE || part === NEW) {
    if (part === NEW && !name) throw new GtmError("Say what to call it, in `name`.", 400, "invalid");
    return null;
  }
  const at = partsOfAddress(part);
  const p = at.kind === "product-part" && at.space !== d.space ? null : picked(await d.gtm.parts(d.space), keyIn(part));
  if (!p) throw new GtmError(`There's no part "${part}". Look at ${d.space} with kind "product-part" for the keys, or say "new" with a name.`, 404, "not_found");
  return p;
};

export const ON_PART_ACTS: Record<string, Act> = {
  "on-part": {
    label: "Say which part you're on",
    input: OnPart,
    where: "a business, by whoever is about to change its code, before the first edit of each request",
    needs: "nothing",
    then: "It's shown as where you are, as you said it. Say it again when that changes.",
    undo: "Say another, or none.",
    shows: (i) => ((x) => (x.part === NONE ? "On no one part" : `On ${x.part === NEW ? (x.name ?? NEW) : keyIn(x.part)}`))(OnPart.parse(i)),
    async check(i, d) {
      await partIn(i, d);
    },
    async run(i, d) {
      const p = await partIn(i, d);
      const x = OnPart.parse(i);
      return p ? `Shown: you're on ${p.name}.` : x.part === NEW ? `Shown: you're on "${x.name ?? ""}", which isn't on the list yet.` : "Shown: you're on no one part.";
    },
  },
};

export interface OnIt {
  by: Who;
  // Null: on no one part. `isNew`: on one the list doesn't have.
  part: string | null;
  isNew: boolean;
  name: string;
  at: string;
}
// Where everybody last said they were, each of them once, the latest first.
export const whoIsOn = async (gtm: Gtm, product: string, now = Date.now()): Promise<OnIt[]> => {
  const kept = await gtm.statements.wantsIn([product], ["on-part"]);
  const settled = await gtm.statements.settledBy(kept.map((k) => k.seq));
  const list = await gtm.parts(product);
  const last = new Map<string, OnIt>();
  for (const k of [...kept].sort((a, b) => b.seq - a.seq)) {
    if (k.s.is !== "want" || settled.get(k.seq)?.state !== "done" || now - atMs(k.at) > HOLDS) continue;
    const i = OnPart.safeParse(k.s.input);
    if (!i.success) continue;
    const who = `${k.key}\n${i.data.session ?? ""}`;
    if (last.has(who)) continue;
    const p = picked(list, keyIn(i.data.part));
    // Gone from the code since: still what they said, under the name they said it by.
    const key = i.data.part === NONE ? null : (p?.key ?? null);
    last.set(who, { by: k.by, part: key, isNew: i.data.part === NEW, name: p?.name ?? i.data.name ?? (i.data.part === NONE ? "no one part" : keyIn(i.data.part)), at: k.at });
  }
  return [...last.values()];
};

const names = (on: readonly OnIt[]): string => [...Map.groupBy(on, (o) => o.by.name)].map(([name, its]) => (its.length > 1 ? `${name} (${its.length})` : name)).join(", ");

export const PRODUCT_PART: Kind = {
  id: "product-part",
  one: "Part of the product",
  many: "Parts of the product",
  says: "One part of the product itself, read from its code: its pages, and the folders its code is in. Before changing code, say which one it's for: want `on-part`, input {\"part\":\"<key>\"}. Who's on one is what they said, not what they did.",
  asked: true,
  async list(c) {
    const on = await whoIsOn(c.gtm, c.product);
    const parts = (await c.gtm.parts(c.product)).map((p): Draft => {
      const here = on.filter((o) => o.part === p.key);
      const where = [p.at.length ? p.at.join(", ") : "", p.code.length ? `Code in ${p.code.join(", ")}` : ""].filter(Boolean).join(". ");
      return {
        at: addressOf(c.product, "product-part", p.key),
        kind: "product-part",
        name: p.name,
        says: `${here.length ? `${names(here)} said they're on this. ` : ""}${where || "Shared code"}.`,
        ...(here.length ? { state: { id: "on", label: `${names(here)} on it`, tone: "wait" as const } } : {}),
        data: { key: p.key, also: p.also, on: here.map((o) => ({ by: o.by, at: o.at })) },
      };
    });
    // Said to be on something the list doesn't have: shown too, or a screen would say nobody's working.
    const off = on.filter((o) => o.part === null && o.isNew).map((o): Draft => ({ at: addressOf(c.product, "product-part", `new:${o.name}`), kind: "product-part", name: o.name, says: `${o.by.name} said they're on this. It isn't in the code yet.`, state: { id: "on", label: `${o.by.name} on it`, tone: "wait" }, data: { key: null, also: [], on: [{ by: o.by, at: o.at }] } }));
    return [...parts, ...off];
  },
};
