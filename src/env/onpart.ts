// Which part of the product each agent is on, said by the agent as it starts. The parts are read from
// the code (../core/partlist.ts); who's on one is the last thing each of them said, for a few hours.
// It's what they said and nothing more: it can be wrong, and it never stands for work that was done.
// No agent says it for another, and saying it starts, sends and approves nothing. A person can put one on
// the right part, and that answer holds until the agent says something new (docs/adr/0067).

import { z } from "zod";
import type { Gtm } from "../app.ts";
import { atMs } from "../core/outcomes.ts";
import { picked, type PickPart } from "../core/partlist.ts";
import { isOurs, pieceOf } from "../core/picture.ts";
import { wordsIn } from "../core/productparts.ts";
import { addressOf, partsOfAddress } from "../protocol/client.ts";
import { GtmError } from "../shared/errors.ts";
import type { Act, Doing } from "./acts.ts";
import type { Draft, Kind } from "./kinds.ts";
import type { Who } from "../protocol/types.ts";

// Said and then nothing for this long: whoever it was has most likely stopped.
const HOLDS = 4 * 3_600_000;
const NONE = "none";
const NEW = "new";
const OneLine = /^[^\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]*$/u;

export const OnPart = z.strictObject({
  part: z.string().trim().min(1).max(200).describe('Its key or address, from look kind "product-part". "none" when the work is about no one part, "new" when it isn\'t listed'),
  name: z.string().trim().min(1).max(60).regex(OneLine, "One line, please.").optional().describe('What to call it. Only with "new"'),
  // Two Claude Codes on one computer are one speaker (./said.ts), and can be on two parts at once. Its
  // thread and session, when its own tool gave them, are how it's known from the ones seen running.
  session: z.string().max(600).optional().describe("Filled in for you. Leave it out"),
});
const MoveAgent = z.strictObject({
  session: z.string().min(1).max(600).regex(OneLine),
  part: z.string().trim().min(1).max(200).describe('The part it\'s on, by key, or "none"'),
});

interface Named {
  key: string;
  name: string;
}
const keyIn = (part: string): string => {
  const p = partsOfAddress(part);
  return p.kind === "product-part" && p.id ? p.id : part;
};
// A part by its key: one agents pick from, or anything else on the picture.
const findPart = async (gtm: Gtm, product: string, key: string): Promise<Named | null> => {
  const look = async (read: Awaited<ReturnType<Gtm["pictures"]["read"]>>) => (read ? (picked(read.list, key) ?? pieceOf(read.picture.pieces, key) ?? null) : null);
  return (await look(await gtm.pictures.read(product))) ?? (await look(await gtm.pictures.now(product)));
};
const partIn = async (i: Record<string, unknown>, d: Doing): Promise<Named | null> => {
  const { part, name } = OnPart.parse(i);
  if (part === NONE || part === NEW) {
    if (part === NEW && !name) throw new GtmError("Say what to call it, in `name`.", 400, "invalid");
    return null;
  }
  const at = partsOfAddress(part);
  const p = at.kind === "product-part" && at.space !== d.space ? null : await findPart(d.gtm, d.space, keyIn(part));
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
  "move-agent": {
    label: "Put an agent on another part",
    input: MoveAgent,
    where: "a business, by the person, for an agent shown on the wrong part",
    needs: "nothing",
    then: "It's shown there as your answer, until the agent says something new.",
    undo: "Put it on another.",
    shows: (i) => ((x) => (x.part === NONE ? "On no one part" : `On ${keyIn(x.part)}`))(MoveAgent.parse(i)),
    async check(i, d) {
      if (!d.person) throw new GtmError("Only the person can say where another agent is. For yourself, want `on-part`.", 403, "not_allowed");
      const { part } = MoveAgent.parse(i);
      if (part !== NONE && !(await findPart(d.gtm, d.space, keyIn(part)))) throw new GtmError("That part isn't in the product's code now.", 404, "not_found");
    },
    async run(i, d) {
      const { part } = MoveAgent.parse(i);
      const p = part === NONE ? null : await findPart(d.gtm, d.space, keyIn(part));
      return p ? `It's shown on ${p.name}, as you said.` : "It's shown on no one part, as you said.";
    },
  },
};

interface Said {
  // Null: on no one part. `isNew`: on one the code doesn't have yet.
  part: string | null;
  isNew: boolean;
  name: string;
}
export interface OnIt extends Said {
  // Null when nobody but the person has said where it is.
  by: Who | null;
  // The names its tool gave it, apart by spaces.
  session: string;
  at: string;
  // The person put it here, and what the agent had said, if anything.
  moved: { from: Said | null } | null;
}
export const sessionsIn = (s: string): string[] => s.split(" ").filter(Boolean);
const overlap = (a: string, b: string): boolean => a === b || sessionsIn(a).some((x) => sessionsIn(b).includes(x));

// Where everybody is, each of them once, the latest first: what they last said, or what the person last said
// for them. An agent's newer word wins, unless it's only the one the person already put right.
// `live`: sessions seen running now, whose word holds however long ago they said it.
export const whoIsOn = async (gtm: Gtm, product: string, now = Date.now(), live: readonly string[] = []): Promise<OnIt[]> => {
  const kept = await gtm.statements.wantsIn([product], ["on-part", "move-agent"]);
  const fresh = kept.filter((k) => now - atMs(k.at) <= HOLDS || (k.s.is === "want" && typeof k.s.input?.session === "string" && live.some((l) => overlap(l, k.s.is === "want" ? String(k.s.input?.session) : ""))));
  if (!fresh.length) return [];
  const settled = await gtm.statements.settledBy(fresh.map((k) => k.seq));
  const read = await gtm.pictures.read(product);
  const named = (part: string, name?: string): Said => {
    if (part === NONE) return { part: null, isNew: false, name: "no one part" };
    const key = keyIn(part);
    if (part !== NEW) {
      const p = read ? (picked(read.list, key) ?? pieceOf(read.picture.pieces, key)) : undefined;
      // Gone from the code since: still what they said, under the name they said it by.
      return { part: p?.key ?? null, isNew: false, name: p?.name ?? key };
    }
    // "Email" isn't on the list agents pick from, and may still be on the picture.
    const same = wordsIn(name ?? "").join(" ");
    const p = read?.picture.pieces.find((x) => isOurs(x) && wordsIn(x.name).join(" ") === same);
    return p ? { part: p.key, isNew: false, name: p.name } : { part: null, isNew: true, name: name ?? NEW };
  };
  interface Row { seq: number; at: string; who: string; session: string; by: Who; says: Said; person: boolean }
  const rows = [...fresh].sort((a, b) => a.seq - b.seq).flatMap((k): Row[] => {
    if (k.s.is !== "want" || settled.get(k.seq)?.state !== "done") return [];
    const own = k.s.act === "on-part" ? OnPart.safeParse(k.s.input) : null;
    if (own?.success) return [{ seq: k.seq, at: k.at, who: k.key, session: own.data.session ?? "", by: k.by, says: named(own.data.part, own.data.name), person: false }];
    const moved = k.s.act === "move-agent" && k.by.is === "person" ? MoveAgent.safeParse(k.s.input) : null;
    return moved?.success ? [{ seq: k.seq, at: k.at, who: "", session: moved.data.session, by: k.by, says: named(moved.data.part), person: true }] : [];
  });
  const on: (OnIt & { who: string; seq: number })[] = [];
  for (const r of rows) {
    const i = on.findIndex((o) => (r.person || !o.by ? overlap(o.session, r.session) : o.who === r.who && overlap(o.session, r.session)));
    const had = i < 0 ? undefined : on[i];
    if (r.person) {
      const from = had ? (had.moved ? had.moved.from : { part: had.part, isNew: had.isNew, name: had.name }) : null;
      const o = { ...r.says, by: had?.by ?? null, session: had?.session ?? r.session, at: r.at, moved: { from }, who: had?.who ?? "", seq: r.seq };
      if (i < 0) on.push(o);
      else on[i] = o;
      continue;
    }
    const again = had?.moved?.from && had.moved.from.part === r.says.part && had.moved.from.name === r.says.name;
    const o = again && had ? { ...had, by: r.by, who: r.who, session: r.session } : { ...r.says, by: r.by, session: r.session, at: r.at, moved: null, who: r.who, seq: r.seq };
    if (i < 0) on.push(o);
    else on[i] = o;
  }
  return on.sort((a, b) => b.seq - a.seq).map((o): OnIt => ({ part: o.part, isNew: o.isNew, name: o.name, by: o.by, session: o.session, at: o.at, moved: o.moved }));
};

const names = (on: readonly OnIt[]): string => [...Map.groupBy(on, (o) => o.by?.name ?? "An agent")].map(([name, its]) => (its.length > 1 ? `${name} (${its.length})` : name)).join(", ");

export const PRODUCT_PART: Kind = {
  id: "product-part",
  one: "Part of the product",
  many: "Parts of the product",
  says: "One part of the product itself, read from its code: its pages, and the folders its code is in. Before changing code, say which one it's for: want `on-part`, input {\"part\":\"<key>\"}. Who's on one is what they said, not what they did.",
  asked: true,
  async list(c) {
    const on = await whoIsOn(c.gtm, c.product);
    const read = await c.gtm.pictures.now(c.product);
    // And what else is on the picture with code of its own, so an agent can say the part a person sees it on.
    const listed: PickPart[] = [...(read?.list ?? []), ...(read?.picture.pieces ?? []).filter((p) => /^(code|job|ai):/.test(p.key)).map((p): PickPart => ({ key: p.key, name: p.name, at: p.at, code: p.code.slice(0, 3), also: [] }))];
    const parts = listed.map((p): Draft => {
      const here = on.filter((o) => o.part === p.key);
      const said = here.filter((o) => !o.moved);
      const put = here.filter((o) => o.moved);
      const where = [p.at.length ? p.at.join(", ") : "", p.code.length ? `Code in ${p.code.join(", ")}` : ""].filter(Boolean).join(". ");
      return {
        at: addressOf(c.product, "product-part", p.key),
        kind: "product-part",
        name: p.name,
        says: `${said.length ? `${names(said)} said they're on this. ` : ""}${put.length ? `The person said ${names(put)} is on this. ` : ""}${where || "Shared code"}.`,
        ...(here.length ? { state: { id: "on", label: `${names(here)} on it`, tone: "wait" as const } } : {}),
        data: { key: p.key, also: p.also, on: here.map((o) => ({ by: o.by, at: o.at })) },
      };
    });
    // Said to be on something the list doesn't have: shown too, or a screen would say nobody's working.
    const off = on.filter((o) => o.by && (o.isNew || (o.part !== null && !listed.some((p) => p.key === o.part)))).map((o): Draft => ({ at: addressOf(c.product, "product-part", `new:${o.name}`), kind: "product-part", name: o.name, says: `${o.by?.name ?? "An agent"} said they're on this.${o.isNew ? " It isn't in the code yet." : ""}`, state: { id: "on", label: `${o.by?.name ?? "An agent"} on it`, tone: "wait" }, data: { key: o.part, also: [], on: [{ by: o.by, at: o.at }] } }));
    return [...parts, ...off];
  },
};
