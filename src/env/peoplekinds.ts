// Who's in front of a product and what's wrong with it: each person with their thread, and what
// get_checks says. Both are read fresh, and nothing here is typed in.

import { RELATIONSHIP_STAGES, type Relationship, type RelationshipStage } from "../core/relationships.ts";
import { shortDay } from "../core/dates.ts";
import { PAUSE_WORDS } from "../core/firsttouch.ts";
import { addressOf } from "../protocol/client.ts";
import type { State } from "../protocol/types.ts";
import { canDo } from "./acts.ts";
import { prefill } from "./coveracts.ts";
import { allows } from "./said.ts";
import type { Saying, Someone } from "../core/whose.ts";
import { oneLine } from "../protocol/words.ts";
import { idOf, someonesIn } from "./whose.ts";
import type { Ctx, Draft, Kind } from "./kinds.ts";

const STAGE: Record<RelationshipStage, string> = { asked: "Asked", told: "Told", tried: "Tried it", paid: "Paid", left: "Left" };
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const SIDE = { said: "Said", sent: "Sent", back: "Back" } as const;

// What they said, word for word and with where: never cut to fit.
const saidRow = (s: Saying): string => `${shortDay(s.day)} · Said: “${oneLine(s.words)}” (${[s.from, s.url].filter(Boolean).join(", ")})${s.note ? ` ${s.note}` : ""}`;
// Somebody whose words were kept, and who nothing has gone to or come from.
const someoneThing = (c: Ctx, p: Someone): Draft => {
  const last = p.sayings.at(-1);
  return {
    at: addressOf(c.product, "person", idOf(p)),
    kind: "person",
    name: p.name,
    says: `Said ${shortDay(last?.day ?? "")}: “${clip(oneLine(last?.words ?? ""), 90)}”`,
    day: last?.day ?? "",
    state: { id: "asked", label: STAGE.asked, tone: "quiet" },
    more: p.sayings.map(saidRow),
    links: p.sayings.map((s) => ({ as: "kept as", to: s.at, name: s.from })),
  };
};
const personThing = (c: Ctx, r: Relationship, themes: Set<string>, p: Someone | undefined): Draft => {
  // Their words come from what was kept, whole; the thread has what went to them and came back.
  const kept = new Set(p?.all.map((s) => s.at));
  const told = [...(p?.sayings ?? []).map((s) => ({ on: s.day, row: saidRow(s) })), ...r.thread.filter((t) => !(t.side === "said" && kept.has(addressOf(c.product, "signal", `find-${t.ref.signal ?? ""}`)))).map((t) => ({ on: t.on.slice(0, 10), row: `${shortDay(t.on.slice(0, 10))} · ${SIDE[t.side]}: ${t.what}${t.link ? ` (${t.link})` : ""}` }))].sort((a, b) => a.on.localeCompare(b.on));
  const last = r.thread.at(-1);
  const waits = r.waiting?.on === "you";
  const theirs = r.asks.flatMap((a) => a.themes).find((t) => themes.has(t.toLowerCase()));
  const sent = [...r.thread].reverse().find((t) => t.ref.asset)?.ref.asset;
  const state: State = { id: waits ? "waiting-on-you" : r.stage, label: waits ? "Waiting on you" : STAGE[r.stage], tone: waits ? "wait" : r.stage === "paid" ? "good" : "quiet" };
  return {
    at: addressOf(c.product, "person", String(r.entity.id)),
    kind: "person",
    name: r.entity.org ? `${r.entity.name}, ${r.entity.org}` : r.entity.name,
    says: last ? `${SIDE[last.side]} ${shortDay(last.on.slice(0, 10))}: ${last.what}` : (r.steps.at(-1)?.what ?? STAGE[r.stage]),
    day: r.last.slice(0, 10),
    state,
    more: [
      `${STAGE[r.stage]} since ${shortDay(r.since.slice(0, 10))}.${r.quiet ? " Quiet lately." : ""}`,
      ...(r.entity.email ? [r.entity.email] : []),
      ...told.map((t) => t.row),
      ...r.promises.map((p) => `${p.late ? "Late" : "Due"} ${shortDay(p.due)}: you promised “${p.says}”`),
    ],
    can: [prefill("result", { person: r.entity.id }, sent ? { ref: sent } : {}), ...(theirs ? [prefill("build-ask", { theme: theirs.toLowerCase() })] : [])],
  };
};

export const PEOPLE: Kind = {
  id: "person", one: "Person", many: "People", says: "Each person or company, by how far they've come, with everything said, sent and heard back. One record each, however and however often they were kept.",
  async list(c) {
    if (!allows(c.from.people, c.product)) return [];
    const [rels, asks, all] = await Promise.all([c.gtm.relationships(c.product), c.gtm.asks(c.product), someonesIn(c.gtm, c.product)]);
    const by = new Map(all.flatMap((p) => (p.entity === null ? [] : [[p.entity, p] as const])));
    // Only what isn't already being built.
    const themes = new Set(asks.filter((a) => !a.change || ["proposed", "failed", "closed"].includes(a.change.status)).map((a) => a.theme.toLowerCase()));
    const weight = (r: Relationship) => (r.waiting?.on === "you" ? 0 : 1);
    const known = [...rels]
      .sort((a, b) => weight(a) - weight(b) || RELATIONSHIP_STAGES.indexOf(a.stage) - RELATIONSHIP_STAGES.indexOf(b.stage) || (a.last < b.last ? 1 : -1))
      .map((r) => personThing(c, r, themes, by.get(r.entity.id)));
    const shown = new Set(rels.map((r) => r.entity.id));
    return [...known, ...all.filter((p) => p.entity === null || !shown.has(p.entity)).map((p) => someoneThing(c, p)).reverse()];
  },
  // Any address they were ever given still finds them.
  async get(c, id) {
    if (!/^said-\d+$/.test(id) || !allows(c.from.people, c.product)) return null;
    const p = (await someonesIn(c.gtm, c.product)).find((x) => x.all.some((s) => s.at === addressOf(c.product, "said", id.slice(5))));
    return p ? ((await PEOPLE.list(c)).find((d) => d.at === addressOf(c.product, "person", idOf(p))) ?? null) : null;
  },
};

export const CHECKS: Kind = {
  id: "check", one: "Check", many: "Checks", says: "What's wrong with the product's own words and pages, worst first.",
  async list(c) {
    const [found, held] = await Promise.all([c.gtm.checks(c.product), allows(c.from.people, c.product) ? c.gtm.pausedCommunities(c.product) : []]);
    const red = [...found.checks].sort((a, b) => Number(b.level === "fail") - Number(a.level === "fail"));
    const rows = red.map((x): Draft => ({
      at: addressOf(c.product, "check", x.id),
      kind: "check",
      name: x.title,
      says: x.detail || x.title,
      state: x.level === "fail" ? { id: "fail", label: "Failing", tone: "bad" } : { id: "warn", label: "Worth a look", tone: "wait" },
      ...(x.asset ? { links: [{ as: "about", to: addressOf(c.product, "copy", x.asset), name: x.asset }] } : {}),
      can: [canDo("work")],
    }));
    const stopped = held.map((p): Draft => ({
      at: addressOf(c.product, "check", `paused ${p.community}`),
      kind: "check",
      name: `First messages to ${p.label} are paused`,
      says: `Paused since ${shortDay(p.on.slice(0, 10))}: ${PAUSE_WORDS[p.kind]}.`,
      state: { id: "paused", label: "Paused", tone: "wait" },
      can: [prefill("resume", { community: p.community })],
    }));
    const passed: Draft[] = found.passed.length ? [{ at: addressOf(c.product, "check", "passed"), kind: "check", name: "Nothing wrong here", says: found.passed.join(", "), state: { id: "pass", label: "Passing", tone: "good" } }] : [];
    return [...rows, ...stopped, ...passed];
  },
};
