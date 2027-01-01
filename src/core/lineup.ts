// Every business's model on one scale (docs/adr/0061): the same step side by side, where the
// next hour, dollar and agent would do most, what one learned that could fit another, and how the day's
// agent money is split. Only what both measure the same way is compared; the rest says why not. Pure.

import { must } from "./must.ts";
import { perMonthOf } from "./aim.ts";
import { count, percent } from "./numbers.ts";
import type { Model } from "./operating.ts";
import type { StepData } from "./path.ts";
import { ROLES, type Role } from "./steps.ts";

export const ROLE_WORD: Record<Role, string> = { shown: "Shown", visit: "Came", try: "Tried it", join: "Joined", ask: "Asked", pay: "Paid", stay: "Stayed", found: "Found", told: "Written to", answered: "Answered", list: "Listed" };

export interface Cell {
  space: string;
  step: string;
  label: string;
  perMonth: number | null;
  // The count as the business's own screen says it, over its days.
  value: number | null;
  days: number | null;
  rate: number | null;
  source: string | null;
  missing: string | null;
}
export interface Row {
  role: Role;
  word: string;
  cells: Cell[];
  comparable: boolean;
  says: string;
}
export interface Move {
  of: "agent" | "hour" | "dollar";
  space: string | null;
  step: string | null;
  says: string;
  why: string;
}
// A part of a site, and how often what was shown there was clicked, over the same days.
export interface PartSeen {
  space: string;
  name: string;
  pages: number;
  views: number;
  clicks: number;
  is: "tool" | "directory" | "article";
}
export interface Shares {
  daily: number;
  left: number;
  by: Record<string, number>;
  spent30: Record<string, number>;
}
export interface Lineup {
  // `in`: what came in over the span. `read`: anything about it is measured.
  businesses: { space: string; name: string; shape: string; holds: string; is: Model["holds"]["is"]; part: string; step: string; aim: string | null; in: number | null; unit: string; read: boolean }[];
  // Ones on record whose file couldn't be read this time: named, never left out quietly.
  unread: { space: string; why: string }[];
  rows: Row[];
  next: Move[];
  learned: { says: string; from: string; to: string }[];
  shared: { people: number; says: string };
  agents: Shares & { says: string };
}

const and = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const rowsOf = (models: Model[]): Row[] =>
  ROLES.flatMap((role): Row[] => {
    const cells = models.flatMap((s) => {
      const step = s.path.steps.find((x) => x.role === role);
      return step ? [{ space: s.space, step: step.id, label: step.label, perMonth: perMonthOf(step.number), value: step.number?.value ?? null, days: step.number?.days ?? null, rate: step.rate?.enough ? step.rate.value : null, source: step.kind, missing: step.missing }] : [];
    });
    if (!cells.length) return [];
    const measured = cells.filter((c) => c.source !== null);
    const by = new Map<string, Cell[]>();
    for (const c of measured) by.set(must(c.source), [...(by.get(must(c.source)) ?? []), c]);
    const biggest = [...by.values()].sort((a, b) => b.length - a.length)[0] ?? [];
    const name = (c: Cell) => must(models.find((s) => s.space === c.space)).name;
    const comparable = biggest.length > 1;
    const others = measured.filter((c) => !biggest.includes(c)).map(name);
    const dark = cells.filter((c) => c.source === null).map(name);
    const says = comparable
      ? `${and(biggest.map(name))} are counted the same way.${others.length ? ` ${and(others)} ${others.length > 1 ? "are" : "is"} counted another way.` : ""}${dark.length ? ` ${and(dark)} ${dark.length > 1 ? "don't" : "doesn't"} measure it.` : ""}`
      : measured.length === 1
        ? `Only ${name(must(measured[0]))} measures it, so there's nothing to set it against.`
        : measured.length
          ? "They're counted different ways, so they can't be compared."
          : "No business measures it.";
    return [{ role, word: ROLE_WORD[role], cells, comparable, says }];
  });

// The step's own count, said the way its business says it.
const counted = (s: StepData): string => (s.broke ? `${count(s.broke.now)} a day` : s.number ? `${count(s.number.value)} in ${s.number.days ?? "all"} days` : "");
const unseen = (s: Model): { step: StepData; next: StepData; n: number } | null => {
  const main = s.path.steps.filter((x) => x.route === "main");
  const last = main.filter((x) => x.number).at(-1);
  const next = last && main[main.indexOf(last) + 1];
  const n = last?.broke ? last.broke.now * 30.4 : perMonthOf(last?.number ?? null);
  return last && next && !next.number && n ? { step: last, next, n } : null;
};
const nextOf = (models: Model[]): Move[] => {
  const out: Move[] = [];
  // The agent: where the most people pass with nobody counting what they do.
  const blind = models.flatMap((s) => ((u) => (u ? [{ s, ...u }] : []))(unseen(s))).sort((a, b) => b.n - a.n);
  const broke = models.flatMap((s) => s.path.steps.filter((x) => x.broke).map((x) => ({ s, x })))[0];
  if (broke) out.push({ of: "agent", space: broke.s.space, step: broke.x.id, says: `Have an agent find what ${broke.s.name} lost.`, why: `${broke.s.holds.says} Whatever else is done there waits on people arriving.` });
  const first = blind[0];
  if (first) out.push({ of: "agent", space: first.s.space, step: first.next.id, says: `Have an agent record “${first.next.label}” for ${first.s.name}.`, why: `“${first.step.label}” was ${counted(first.step)} there, and nothing says what any of them did next${blind[1] ? `; at ${blind[1].s.name} it's ${counted(blind[1].step)}` : ""}. It's code, so an agent can do it, and every later decision there rests on it.` });
  // The hour: what only the person can do.
  const waiting = models.flatMap((s) => {
    const kept = s.path.steps.find((x) => x.role === "found" && x.route === "reach")?.number;
    const found = kept?.value ?? 0;
    const told = s.path.steps.find((x) => x.role === "told")?.number?.value ?? 0;
    return found > 0 && told === 0 ? [{ s, found, said: kept?.said ?? found, drafts: s.path.steps.find((x) => x.role === "told")?.acting.filter((a) => a.is === "copy").length ?? 0 }] : [];
  }).sort((a, b) => b.said - a.said || b.found - a.found)[0];
  if (waiting) out.push({ of: "hour", space: waiting.s.space, step: "told", says: `Write to the ${waiting.said ? "people already found" : "ones on file"} for ${waiting.s.name}.`, why: `${waiting.said >= waiting.found ? `${count(waiting.found)} said they have the problem` : waiting.said ? `${count(waiting.said)} said they have the problem, ${count(waiting.found - waiting.said)} others are on file` : `${count(waiting.found)} are on file`} and none is marked as written to${waiting.drafts ? "; drafts for them wait to be read" : ""}. Only you can send them, and their answers are the first real evidence of whether anyone would pay.` });
  else if (broke) out.push({ of: "hour", space: broke.s.space, step: broke.x.id, says: `Look into why ${broke.s.name} fell.`, why: broke.s.holds.says });
  // The dollar: only where something measures money.
  const paying = models.filter((s) => s.path.steps.some((x) => x.role === "pay" && x.number));
  out.push(
    paying.length
      ? { of: "dollar", space: must(paying[0]).space, step: "pay", says: `${must(paying[0]).name} is the one where money is counted.`, why: "A dollar there can be judged by what comes back; anywhere else it can't." }
      : { of: "dollar", space: null, step: null, says: "No dollar can be judged anywhere yet.", why: `None of the ${models.length} businesses records a payment, so nothing spent could be told apart from nothing. Connect what takes the money first.` },
  );
  return out;
};

export const ENOUGH_VIEWS = 500;
const perHundred = (p: PartSeen) => (p.views ? p.clicks / p.views : 0);
const IS_WORD = { tool: "tool pages", directory: "directory", article: "handful of written pages" };
const learnedOf = (models: Model[], parts: PartSeen[]): Lineup["learned"] => {
  const out: Lineup["learned"] = [];
  const name = (space: string) => models.find((s) => s.space === space)?.name ?? space;
  for (const space of new Set(parts.map((p) => p.space))) {
    const mine = parts.filter((p) => p.space === space && p.views >= ENOUGH_VIEWS).sort((a, b) => perHundred(b) - perHundred(a));
    const best = mine.find((p) => p.is === "tool") ?? mine[0];
    const rest = mine.filter((p) => p.is === "directory").sort((a, b) => b.views - a.views)[0];
    if (!best || !rest || best === rest || perHundred(best) < perHundred(rest) * 2) continue;
    for (const other of models) {
      if (other.space === space) continue;
      const theirs = parts.filter((p) => p.space === other.space);
      const directory = theirs.filter((p) => p.is === "directory").sort((a, b) => b.views - a.views)[0];
      if (!directory || theirs.some((p) => p.is === best.is && p.views >= ENOUGH_VIEWS)) continue;
      out.push({ from: space, to: other.space, says: `${name(space)}'s ${IS_WORD[best.is]} (${best.name}) were clicked ${percent(perHundred(best))} times shown, its directory ${percent(perHundred(rest))}. ${other.name} has a directory (${directory.name}, ${directory.pages} pages) and nothing like ${best.name}. Worth one try; different searches, so it proves nothing.` });
    }
  }
  return out;
};

export const lineupOf = (models: Model[], o: { parts: PartSeen[]; shared: number; budget: Shares; unread?: Lineup["unread"] }): Lineup => {
  const shares = Object.entries(o.budget.by);
  const taken = shares.reduce((n, [, v]) => n + v, 0);
  const names = (space: string) => models.find((s) => s.space === space)?.name ?? space;
  return {
    businesses: models.map((s) => ({ space: s.space, name: s.name, shape: s.path.earns.word, holds: s.holds.says, is: s.holds.is, part: s.holds.part, step: s.holds.step, aim: s.path.aim?.says ?? s.path.otherAim, in: s.money.lines.find((l) => l.id === "in")?.num.v ?? null, unit: s.unit, read: s.path.steps.some((x) => x.number) || s.money.sold.v !== null })),
    unread: o.unread ?? [],
    rows: rowsOf(models),
    next: nextOf(models),
    learned: learnedOf(models, o.parts),
    shared: { people: o.shared, says: o.shared ? `${o.shared} ${o.shared === 1 ? "person is" : "people are"} known to more than one business.` : "Nobody kept here is known to more than one business, so none of them hands the others any demand yet." },
    agents: {
      ...o.budget,
      says: shares.length ? `${shares.map(([s, v]) => `${names(s)} $${v.toFixed(2)}`).join(", ")} of $${o.budget.daily.toFixed(2)} a day; $${Math.max(0, o.budget.daily - taken).toFixed(2)} is anyone's.` : `$${o.budget.daily.toFixed(2)} a day for agents, shared: whichever business asks first gets it. $${o.budget.left.toFixed(2)} is left today.`,
    },
  };
};
export const lineupWords = (l: Lineup): string[] => [...l.unread.map((u) => `${u.space} can't be read right now: ${u.why}`), ...l.next.map((m) => `Next ${m.of}: ${m.says} ${m.why}`), ...l.learned.map((x) => x.says), l.shared.says, l.agents.says, ...l.rows.map((r) => `${r.word}: ${r.says}`)];
