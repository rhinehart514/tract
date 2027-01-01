// What the record ties together, so picking a thing in one pane narrows the others to it (docs/adr/0055).
// An objective holds its ideas; an idea is the version it's tried as; a version holds its copy and the
// people found on it; copy holds who it went to and what came back. Picking one keeps what's under it and
// what it's under, and nothing beside it. Read when something is picked, and never written.

import { addressOf, partsOfAddress } from "../protocol/client.ts";
import { readThinking } from "./ideas.ts";
import type { Ctx, Draft } from "./kinds.ts";
import { namedBranches } from "./named.ts";
import { recordTies } from "./records.ts";
import { allows } from "./said.ts";

interface Record_ {
  down: Map<string, Set<string>>;
  up: Map<string, Set<string>>;
}

const read = async (c: Ctx): Promise<Record_> => {
  const space = c.product;
  const down: Record_["down"] = new Map();
  const up: Record_["up"] = new Map();
  const at = (kind: string, id: string | number) => addressOf(space, kind, String(id));
  const under = (parent: string, child: string) => {
    for (const [m, a, b] of [[down, parent, child], [up, child, parent]] as const) {
      const had = m.get(a);
      if (had) had.add(b);
      else m.set(a, new Set([b]));
    }
  };
  const people = allows(c.from.people, space);
  const [thinking, pages, assets, outcomes, rels, whose] = await Promise.all([
    readThinking(c.gtm, space),
    c.gtm.truth.pages(space),
    c.gtm.assets.list(space),
    c.gtm.outcomes.list(space),
    people ? c.gtm.relationships(space) : [],
    people ? c.gtm.outcomes.whose(space) : new Map<number, number>(),
  ]);
  const branches = pages.pages.length ? await namedBranches(c.gtm, space) : [];
  const main = branches.find((b) => b.main);
  // An idea and the version it's tried as are one thing under two addresses.
  const versionOf = new Map(thinking.ideas.flatMap((i) => (i.tried ? [[i.at, at("version", partsOfAddress(i.tried).id)] as const] : [])));
  for (const g of thinking.goals) for (const w of g.work) under(g.at, at("work", w));
  for (const i of thinking.ideas) {
    if (i.goal) under(i.goal, i.at);
    const v = versionOf.get(i.at);
    if (v) under(i.at, v);
    if (i.from) under(i.from, i.at);
    for (const e of i.evidence) under(v ?? i.at, e.at);
    for (const w of i.work) under(v ?? i.at, at("work", w));
  }
  for (const b of branches) {
    const v = at("version", b.id);
    under(v, at("offer", b.id));
    for (const p of b.persons) under(v, at("person", p.id));
  }
  for (const a of assets) {
    const v = a.gtm ?? main?.id;
    if (v) under(at("version", v), at("copy", a.id));
  }
  for (const r of rels) {
    const person = at("person", r.entity.id);
    for (const t of r.thread) {
      if (t.ref.asset) under(at("copy", t.ref.asset), person);
      if (t.ref.signal !== undefined) under(person, at("signal", `find-${t.ref.signal}`));
    }
  }
  for (const o of outcomes) {
    const money = at("money", `in-${o.id}`);
    if (o.asset) under(at("copy", o.asset), money);
    const person = whose.get(o.id);
    if (person !== undefined) {
      under(at("person", person), money);
      if (o.asset) under(at("copy", o.asset), at("person", person));
    }
  }
  for (const [named, record] of await recordTies(c)) under(named, record);
  return { down, up };
};

const walk = (from: string, edges: Map<string, Set<string>>, into: Set<string>): void => {
  const todo = [from];
  for (let x = todo.pop(); x !== undefined; x = todo.pop())
    for (const next of edges.get(x) ?? [])
      if (!into.has(next)) {
        into.add(next);
        todo.push(next);
      }
};

export interface Tied {
  // Whether this row is tied to anything picked. `by`: how its kind follows (core/panes.ts).
  has(d: Draft, by: "record" | "business"): boolean;
}

// An objective that's a business's aim holds everything in the business, and so does the business itself.
const isWhole = (address: string): boolean => ((p) => !p.kind || (p.kind === "goal" && p.id.startsWith("aim-")) || p.kind === "business" || p.kind === "system")(partsOfAddress(address));

export const tiedTo = async (cOf: (space: string) => Promise<Ctx | null>, picked: string[]): Promise<Tied> => {
  const records = new Map<string, Promise<Record_>>();
  const set = new Set<string>(picked);
  const whole = new Set<string>();
  const spaces = new Set<string>();
  for (const address of picked) {
    const space = partsOfAddress(address).space;
    spaces.add(space);
    if (isWhole(address)) {
      whole.add(space);
      continue;
    }
    const c = await cOf(space);
    if (!c) continue;
    let r = records.get(space);
    if (!r) records.set(space, (r = read(c)));
    const { down, up } = await r;
    walk(address, down, set);
    walk(address, up, set);
  }
  return {
    has(d, by) {
      const space = partsOfAddress(d.at).space;
      if (by === "business" || whole.has(space)) return spaces.has(space);
      if (set.has(d.at)) return true;
      if (((d.data?.ties as string[] | undefined) ?? []).some((x) => set.has(x))) return true;
      // What it says it's linked to, when that's one of them: not "in", which would be the whole business.
      return (d.links ?? []).some((l) => l.as !== "in" && set.has(l.to));
    },
  };
};
