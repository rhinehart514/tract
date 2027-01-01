// One part of a business, with everything known about it (docs/adr/0061). Nobody files a quote, a test or
// a payment under a part: each is kept where it happened, and put with the part it's about when it's read.
// A step on the way through has an address here too, and opens the same way.

import { knownOf, knownWords, type Saying } from "../core/known.ts";
import { count, percent } from "../core/numbers.ts";
import { cash, type Model, type Part } from "../core/operating.ts";
import type { StepData } from "../core/path.ts";
import { addressOf } from "../protocol/client.ts";
import { modelIn } from "./business.ts";
import type { Ctx, Draft, Kind } from "./kinds.ts";
import { allows } from "./said.ts";

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const CAN: Partial<Record<Part["kind"], string[]>> = { who: ["branch", "expect"], offer: ["branch", "describe", "expect"], price: ["branch", "expect"], make: ["shape-business"], limit: ["shape-business"], needs: ["shape-business"], money: ["aim", "expect"], way: ["expect"] };

// What people said themselves, when whoever reads may see people.
const sayingsIn = (c: Ctx): Promise<Saying[]> => {
  const key = `sayings ${c.product}`;
  let r = c.memo.get(key) as Promise<Saying[]> | undefined;
  if (!r)
    c.memo.set(key, (r = (async () =>
      allows(c.from.people, c.product)
        ? (await c.gtm.relationships(c.product)).filter((x) => x.said).flatMap((x) => x.thread.filter((t) => t.side !== "sent").map((t): Saying => ({ at: addressOf(c.product, "person", String(x.entity.id)), who: x.entity.name, says: clip(t.what, 300), day: t.on.slice(0, 10) })))
        : [])()));
  return r;
};
const stateOf = (m: Model, p: Part): Draft["state"] =>
  m.holds.is === "broke" && m.holds.part === p.id ? { id: "broke", label: "Fell", tone: "bad" } : p.state === "gap" || (p.nums.length > 0 && p.nums.every((n) => n.v === null)) ? { id: "dark", label: "Not measured", tone: "wait" } : p.nums[0]?.is === "assumed" ? { id: "guess", label: "Someone's number", tone: "quiet" } : { id: "measured", label: p.nums.some((n) => n.is === "counted") ? "Measured" : "As written", tone: "quiet" };

const partThing = async (c: Ctx, m: Model, p: Part): Promise<Draft> => {
  const [{ facts }, said, { canDo }] = await Promise.all([modelIn(c), sayingsIn(c), import("./acts.ts")]);
  const known = knownOf(m, facts, p, said);
  return {
    at: addressOf(c.product, "part", p.id),
    kind: "part",
    name: p.name,
    says: clip(p.says, 300),
    state: stateOf(m, p),
    values: p.nums.map((n) => ({ id: n.id, label: n.label, value: n.v, ...(n.unit === "%" ? { unit: "%" } : n.unit === m.unit ? { unit: m.unit } : {}) })),
    more: [...p.nums.map((n) => `${n.label}: ${n.v === null ? "not known" : n.unit === m.unit ? cash(n.v, m.unit) : count(n.v)} (${n.is}, ${n.from})`), ...knownWords(known, m.unit)],
    links: [...(p.at ? [{ as: p.kind, to: p.at, name: clip(p.name, 100) }] : []), ...known.said.map((s) => ({ as: "said", to: s.at, name: clip(s.who, 100) })), ...known.tries.map((t) => ({ as: "beside", to: t.at, name: clip(t.name, 100) })), ...known.steps.flatMap((s) => s.acting).map((a) => ({ as: a.is, to: a.at, name: clip(a.name, 100) }))].filter((l, i, all) => all.findIndex((x) => x.to === l.to) === i).slice(0, 20),
    data: { part: p, known } as unknown as Record<string, unknown>,
    can: (CAN[p.kind] ?? []).map((a) => canDo(a)),
  };
};
// A step is named for what somebody did, and is read from the part it's on.
const stepThing = async (c: Ctx, m: Model, x: StepData): Promise<Draft> => {
  const { canDo } = await import("./acts.ts");
  const on = m.parts.find((p) => p.steps.includes(x.id));
  const age = x.number && x.number.old > 3 ? `, ${x.number.old} days old` : "";
  return {
    at: addressOf(c.product, "part", x.id),
    kind: "part",
    name: x.label,
    says: x.number ? `${count(x.number.value)}${x.number.days === null ? " to date" : ` in ${x.number.days} days`} (${x.number.source}${age}).` : `Not measured. ${x.missing ?? ""}`,
    state: x.broke ? { id: "broke", label: "Fell", tone: "bad" } : x.number ? { id: "measured", label: "Measured", tone: "quiet" } : { id: "dark", label: "Not measured", tone: "wait" },
    values: [{ id: "count", label: "In the window", value: x.number?.value ?? null }, { id: "into", label: "From the step before", value: x.rate ? Math.round(x.rate.value * 10_000) / 100 : null, unit: "%" }],
    more: [...(x.rate ? [`${percent(x.rate.value)} of the step before.`] : []), ...x.acting.slice(0, 6).map((a) => `${a.name}: ${a.says}`), ...x.could.map((k) => `Could: ${k.says}`)],
    links: [...(on ? [{ as: "on", to: addressOf(c.product, "part", on.id), name: clip(on.name, 100) }] : []), ...x.acting.slice(0, 10).map((a) => ({ as: a.is, to: a.at, name: clip(a.name, 100) }))],
    data: { part: on ?? null, step: x } as unknown as Record<string, unknown>,
    can: ["assume-step", "expect", "set-system"].map((a) => canDo(a)),
  };
};

export const PART: Kind = {
  id: "part",
  one: "Part",
  many: "Parts of it",
  says: "One part of a business, like its price, a buyer or a way in: its numbers and what each stands on, what was tried on it and what came, what people said about it, and what was paid. A step on the way through, like `visit` or `pay`, can be asked for the same way.",
  asked: true,
  list: async (c) => {
    const { model: m } = await modelIn(c);
    return Promise.all(m.parts.map((p) => partThing(c, m, p)));
  },
  get: async (c, id) => {
    const { model: m } = await modelIn(c);
    const p = m.parts.find((x) => x.id === id);
    if (p) return partThing(c, m, p);
    const x = m.path.steps.find((s) => s.id === id);
    return x ? stepThing(c, m, x) : null;
  },
};
