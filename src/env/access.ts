// Who can get in, and what each has read and said (docs/adr/0048). Ending one is a person's alone
// (`tract key end`, or the hosted app's own page), so there's no act for it here.

import { shortDay } from "../core/dates.ts";
import { addressOf } from "../protocol/client.ts";
import type { Ctx, Draft, Kind } from "./kinds.ts";
import type { Access } from "./said.ts";

const many = (n: number, one: string): string => `${n.toLocaleString("en-US")} ${one}${n === 1 ? "" : "s"}`;
export const accessWords = (a: Access): string => `${a.spaces ? `May read and add to ${a.spaces.join(", ")}` : a.since ? "May read and add to every business" : "Runs on this computer"}. ${a.last ? `Looked ${many(a.looks, "time")}, said ${many(a.said, "thing")}, last on ${shortDay(a.last.slice(0, 10))}.` : "Hasn't come in yet."}`;

const draft = (c: Ctx, a: Access): Draft => ({
  at: addressOf(c.product, "access", a.key),
  kind: "access",
  name: a.name,
  says: accessWords(a),
  state: a.endedAt ? { id: "ended", label: "Ended", tone: "quiet" } : { id: "open", label: "Can get in", tone: "good" },
  by: { name: a.name, is: a.is },
  ...(a.last ? { day: a.last.slice(0, 10) } : {}),
});
// A person sees everyone; an agent sees itself.
const theirs = async (c: Ctx): Promise<Access[]> => (await c.said.access(c.product)).filter((a) => c.from.who.is === "person" || a.key === c.from.key);

export const ACCESS: Kind = {
  id: "access",
  one: "Who has access",
  many: "Who has access",
  says: "Every agent and program that can read or add here, whether it still can, and what it has read and said, by time.",
  asked: true,
  list: async (c) => (await theirs(c)).map((a) => draft(c, a)),
  async get(c, id) {
    const a = (await theirs(c)).find((x) => x.key === id);
    return a ? { ...draft(c, a), more: (await c.said.trail(id, 100, c.product)).map((t) => `${t.at.slice(0, 16)} ${t.did} ${t.what}`) } : null;
  },
};
