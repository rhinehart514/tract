// What a workspace's panes show that wasn't a kind of its own: approaches, money, and offers
// (docs/adr/0055). Each is read from what's already kept: an approach is a way being tried (an idea
// or a version), money is what came in by a payment, what an agent or an action cost, and what a
// person set as a limit. Nothing here is stored.

import { money } from "../core/ideas.ts";
import { moneyWords, MONEY_KINDS } from "../core/outcomes.ts";
import { addressOf, partsOfAddress } from "../protocol/client.ts";
import type { Link, State } from "../protocol/types.ts";
import { canDo } from "./acts.ts";
import { authorities, receipts } from "./authority.ts";
import { readBusiness } from "./forks.ts";
import { readThinking } from "./ideas.ts";
import type { Ctx, Draft, Kind } from "./kinds.ts";
import { namedBranches } from "./named.ts";
import { allows } from "./said.ts";

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const nameOf = async (c: Ctx) => (await c.gtm.truth.list()).find((p) => p.id === c.product)?.name ?? c.product;

const STANDING: Record<string, State> = {
  running: { id: "running", label: "An agent is on it", tone: "wait" },
  going: { id: "going", label: "Being tried", tone: "quiet" },
  standing: { id: "standing", label: "Kept running", tone: "good" },
  paused: { id: "paused", label: "Paused", tone: "quiet" },
  stopped: { id: "stopped", label: "Stopped", tone: "quiet" },
  taken: { id: "taken", label: "Part of the business now", tone: "good" },
};

export const APPROACHES: Kind = {
  id: "approach", one: "Approach", many: "Approaches", says: "A way being tried: who it's for, how far the world has taken it, and what it cost.",
  asked: true,
  field: (d, f) => (f === "paid" || f === "heard" ? (d.data?.[f] ? "yes" : "no") : null),
  async list(c) {
    const read = await readBusiness(c, await nameOf(c));
    return read.nodes.filter((n) => n.kind === "fork" && n.name !== "What it is now").map((n): Draft => {
      const reached = [...n.steps].reverse().find((s) => s.reached);
      const is = n.is ?? "going";
      const step = (id: string) => n.steps.some((s) => s.id === id && s.reached);
      const links: Link[] = [{ as: "for", to: n.from, name: read.nodes.find((x) => x.at === n.from)?.name ?? "" }, ...(n.version && n.version !== n.at ? [{ as: "tried as", to: n.version, name: n.name }] : [])];
      return {
        at: n.at, kind: "approach", name: n.name,
        says: n.ended ? n.ended.why : n.on?.says || n.says || (reached ? reached.label : "Nothing from the world yet."),
        state: STANDING[n.on && !n.on.waiting && is === "going" ? "running" : is] ?? { id: "going", label: "Being tried", tone: "quiet" },
        values: [
          { id: "reached", label: "Got as far as", value: reached?.label ?? "Nothing yet" },
          ...(n.cost ? [{ id: "cost", label: "Cost", value: n.cost, unit: "$" }] : []),
        ],
        links,
        data: { paid: step("paid"), heard: step("heard"), steps: n.steps.map((s) => ({ id: s.id, label: s.label, reached: s.reached })), ...(n.version ? { version: n.version } : {}) },
        can: n.can.map((a) => canDo(a)),
      };
    });
  },
};

const way = (w: "in" | "out" | "limit") => ({ id: "way", label: "Way", value: w });
const sum = (amount: number, cur = "USD") => ({ id: "amount", label: "Amount", value: Math.round(amount * 100) / 100, unit: cur === "USD" ? "$" : cur });

const moneyIn = async (c: Ctx): Promise<Draft[]> => {
  const people = allows(c.from.people, c.product);
  const paid = (await c.gtm.outcomes.list(c.product)).filter((o) => o.currency && MONEY_KINDS.includes(o.kind));
  if (!paid.length) return [];
  const [whose, assets] = await Promise.all([people ? c.gtm.outcomes.whose(c.product) : new Map<number, number>(), c.gtm.assets.list(c.product)]);
  const title = new Map(assets.map((a) => [a.id, a.shown.title || a.id]));
  return paid.map((o): Draft => {
    const person = whose.get(o.id);
    const copy = o.asset ? addressOf(c.product, "copy", o.asset) : null;
    const tied = [...(copy ? [copy] : []), ...(person === undefined ? [] : [addressOf(c.product, "person", String(person))])];
    return {
      at: addressOf(c.product, "money", `in-${o.id}`), kind: "money",
      name: `${moneyWords(o.currency as string, o.value)} ${o.kind === "donation" ? "given" : "paid"}`,
      says: `${o.source}${o.asset ? `, through “${clip(title.get(o.asset) ?? o.ref, 60)}”` : o.ref ? `, by ref ${o.ref}` : ""}.`,
      state: { id: "in", label: "Came in", tone: "good" }, day: o.observedAt.slice(0, 10),
      values: [sum(o.value, o.currency as string), way("in")],
      data: { ties: tied },
    };
  });
};

const moneyOut = async (c: Ctx): Promise<Draft[]> => {
  const [requests, done] = await Promise.all([c.gtm.requests.list(c.product), receipts(c.gtm, c.product, 500)]);
  const work = requests.filter((r) => (r.costUsd ?? 0) > 0).map((r): Draft => ({
    at: addressOf(c.product, "money", `out-work-${r.id}`), kind: "money",
    name: `${money(Math.round((r.costUsd ?? 0) * 100) / 100)} on agent work`,
    says: clip(r.asked || "Something an agent was asked to do.", 140),
    state: { id: "out", label: "Spent", tone: "quiet" }, day: (r.doneAt ?? r.createdAt).slice(0, 10),
    values: [sum(r.costUsd ?? 0), way("out")],
    data: { ties: [addressOf(c.product, "work", String(r.id))] },
  }));
  const paid = done.filter((r) => r.dollars > 0 && r.state !== "failed").map((r): Draft => ({
    at: addressOf(c.product, "money", `out-receipt-${r.n}`), kind: "money",
    name: `${money(r.dollars)} done outside`,
    says: `${r.tool ? `${r.tool} of ${r.capability}` : r.act}, by ${r.by}.`,
    state: { id: "out", label: r.state === "done" ? "Spent" : "Held for it", tone: "quiet" }, day: r.at.slice(0, 10),
    values: [sum(r.dollars), way("out")],
    data: { ties: [addressOf(c.product, "receipt", String(r.n))] },
  }));
  return [...work, ...paid];
};

// What a person set: on an objective, on a standing yes, and a day for every business together.
const limits = async (c: Ctx): Promise<Draft[]> => {
  const [thinking, held, daily] = await Promise.all([readThinking(c.gtm, c.product), authorities(c.gtm), c.gtm.budget.daily()]);
  const line = (id: string, name: string, says: string, amount: number, extra: Partial<Draft> = {}): Draft => ({
    at: addressOf(c.product, "money", id), kind: "money", name, says, state: { id: "limit", label: "A limit", tone: "quiet" }, values: [sum(amount), way("limit")], ...extra,
  });
  const goals = thinking.goals.filter((g) => g.money !== null && !g.away).map((g) => line(`limit-goal-${g.seq}`, `${money(g.money as number)} for “${clip(g.says, 60)}”`, "Set on the objective.", g.money as number, { day: g.day, data: { ties: [g.at] } }));
  const yeses = held.filter((h) => !h.ended && !h.never && (h.spend !== null || h.spendADay !== null) && (h.where === null || h.where.includes(c.product))).map((h) => {
    const amount = h.spend ?? h.spendADay ?? 0;
    return line(`limit-authority-${h.seq}`, `${money(amount)}${h.spend === null ? " a day" : ""} without asking`, `${h.by} said yes to it.`, amount, { data: { ties: [addressOf(c.product, "authority", String(h.seq)), ...(h.goal ? [h.goal] : [])] } });
  });
  return [...goals, ...yeses, ...(daily > 0 ? [line("limit-daily", `${money(daily)} a day for agent work`, "One for every business together.", daily)] : [])];
};

// One covering several businesses is listed once.
const shared = (d: Draft): string => ((id) => (/^limit-(authority|daily)/.test(id) ? id : d.at))(partsOfAddress(d.at).id);
const newest = (a: Draft, b: Draft): number => (b.day ?? "").localeCompare(a.day ?? "");

export const MONEY: Kind = {
  id: "money", one: "Money", many: "Money", says: "What came in by a payment, what agent work and actions cost, and what was set as a limit.",
  asked: true,
  async list(c) {
    return (await Promise.all([moneyIn(c), moneyOut(c), limits(c)])).flat().sort(newest);
  },
  async across(cs) {
    const all = (await Promise.all(cs.map((c) => MONEY.list(c)))).flat().sort(newest);
    return [...new Map(all.map((d) => [shared(d), d])).values()];
  },
  async tells(_, of) {
    const by = new Map<string, number>();
    for (const d of of) {
      const w = String(d.values?.find((v) => v.id === "way")?.value);
      const unit = d.values?.find((v) => v.id === "amount")?.unit ?? "$";
      const key = `${w}\0${unit}`;
      // Limits are ceilings on different things, so they aren't added up.
      if (w !== "limit") by.set(key, (by.get(key) ?? 0) + Number(d.values?.find((v) => v.id === "amount")?.value ?? 0));
    }
    return [...by].map(([key, v]) => ((([w, unit]) => `${unit === "$" ? money(Math.round(v * 100) / 100) : `${v} ${unit}`} ${w === "in" ? "in" : "out"}`)(key.split("\0") as [string, string]))).join(", ");
  },
};

const priceIn = (s: string): number | null => ((m) => (m ? Number(m[1]?.replace(/,/g, "")) : null))(/(\d[\d,]*(?:\.\d+)?)/.exec(s));

export const OFFERS: Kind = {
  id: "offer", one: "Offer", many: "Offers", says: "What the business offers now, and what each approach offers instead.",
  asked: true,
  field: (d, f) => (f === "price" ? priceIn(String(d.values?.find((v) => v.id === "price")?.value ?? "")) : null),
  async list(c) {
    return (await namedBranches(c.gtm, c.product)).filter((b) => b.offer.offer || b.offer.price || b.offer.promise).map((b): Draft => ({
      at: addressOf(c.product, "offer", b.id), kind: "offer", name: b.main ? "What it offers now" : b.name,
      says: b.offer.offer || b.offer.promise || "No words for it yet.",
      state: b.main ? { id: "main", label: "Now", tone: "good" } : { id: b.status, label: "Being tried", tone: "quiet" },
      values: [
        ...(b.offer.price ? [{ id: "price", label: "Price", value: b.offer.price }] : []),
        ...(b.offer.audiences[0]?.who ? [{ id: "for", label: "For", value: b.offer.audiences[0].who }] : []),
      ],
      links: [{ as: "offered by", to: addressOf(c.product, "version", b.id), name: b.name }],
    }));
  },
};
