// Who's in front of a product and what's wrong with it: each person with their thread, and what
// get_checks says. Both are read fresh, and nothing here is typed in.

import { RELATIONSHIP_STAGES, saidItThemselves, type Relationship, type RelationshipStage } from "../core/relationships.ts";
import { shortDay } from "../core/dates.ts";
import { PAUSE_WORDS } from "../core/firsttouch.ts";
import { addressOf } from "../protocol/client.ts";
import type { State } from "../protocol/types.ts";
import { canDo } from "./acts.ts";
import { prefill } from "./coveracts.ts";
import { allows } from "./said.ts";
import { heldOf, type Saying, type Someone } from "../core/whose.ts";
import { oneLine } from "../protocol/words.ts";
import { idOf, matching, someonesIn, someonesInAll } from "./whose.ts";
import type { Ctx, Draft, Kind } from "./kinds.ts";

const STAGE: Record<RelationshipStage, string> = { asked: "Asked", told: "Told", tried: "Tried it", paid: "Paid", left: "Left" };
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const SIDE = { said: "Said", sent: "Sent", back: "Back" } as const;

// The number a site gives what somebody wrote, said as one and not only inside the link. One agent that took
// over passed on just the people whose number was also in words (9 of 30, 31 December 2026). It was rare: six
// more agents given the same records passed on everyone, with this and without it.
export const numberIn = (url: string | null | undefined): string => {
  if (!url || !URL.canParse(url)) return "";
  const u = new URL(url);
  const named = u.searchParams.get("id") ?? "";
  const part = /^#?(?:issuecomment-|comment-?)?(\d{4,})$/.exec(u.hash)?.[1] ?? u.pathname.split("/").filter(Boolean).findLast((x) => /^\d{5,}$/.test(x)) ?? "";
  return /^[\w-]{3,40}$/.test(named) ? named : part;
};
// What they said, word for word and with where: never cut to fit.
const saidRow = (s: Saying): string => `${shortDay(s.day)} · Said: “${oneLine(s.words)}” (${[s.from, numberIn(s.url) && `id ${numberIn(s.url)}`, s.url].filter(Boolean).join(", ")})${s.note ? ` ${s.note}` : ""}${s.check && s.check.state !== "found" ? ` Not proven: ${s.check.why}.` : ""}`;
// What a list or a page says about a business: nobody's words, so never in quotes.
const foundRow = (s: Saying): string => `${shortDay(s.day)} · Found: ${oneLine(s.words)} (${[s.from, numberIn(s.url) && `id ${numberIn(s.url)}`, s.url].filter(Boolean).join(", ")})${s.note ? ` ${s.note}` : ""}`;
// Nobody is called somebody who asked until a page shows it: an agent can write down a person who isn't there.
const DOUBT = { missing: { id: "unproven", label: "Not on the page", tone: "bad" }, unread: { id: "unproven", label: "Couldn't check", tone: "wait" }, nowhere: { id: "unproven", label: "No link", tone: "wait" } } as const;
const askedState = (p: Someone): NonNullable<Draft["state"]> => {
  const held = heldOf(p);
  if (!held) return { id: "unproven", label: "Not checked yet", tone: "quiet" };
  return held.state === "found" ? { id: "asked", label: STAGE.asked, tone: "quiet" } : DOUBT[held.state];
};
// A business taken from a list was described, not quoted: it's on file once a page has its name, and never "asked".
const onFile = (p: Someone): NonNullable<Draft["state"]> => {
  if (p.all.some((s) => s.vouched || s.check?.named)) return { id: "on-file", label: "On file", tone: "quiet" };
  // Lists write a business's name their own way, so a name that isn't there word for word isn't a made-up one.
  return { id: "unproven", label: p.all.some((s) => !s.check) ? "Not checked yet" : "On file, not confirmed", tone: "quiet" };
};
const RULED: State = { id: "ruled-out", label: "Ruled out", tone: "quiet" };
const ruledRow = (p: Someone | undefined): string[] => (p?.out ? [`Ruled out by ${p.out.by}, ${shortDay(p.out.day)}: ${p.out.why}`] : []);
const holds = (p: Someone): boolean => heldOf(p)?.state === "found";
// Somebody whose words were kept, and who nothing has gone to or come from.
const someoneThing = (c: Ctx, p: Someone): Draft => {
  const last = p.sayings.at(-1);
  return {
    at: addressOf(c.product, "person", idOf(p)),
    kind: "person",
    name: p.name,
    says: `Said ${shortDay(last?.day ?? "")}: “${clip(oneLine(last?.words ?? ""), 90)}”`,
    day: last?.day ?? "",
    state: p.out ? RULED : askedState(p),
    more: [...p.sayings.map(saidRow), ...ruledRow(p)],
    can: [canDo(p.out ? "rule-in" : "rule-out")],
    // Saying something isn't answering: nothing has gone to them.
    data: { said: saidItThemselves("person", p.sayings.map((s) => s.from)), found: !p.out && holds(p), replied: false, paid: false },
    links: p.sayings.map((s) => ({ as: "kept as", to: s.at, name: s.from })),
  };
};
// They answered something that went to them: a reply, a call or a booking tied to them, or words after it.
const replied = (r: Relationship): boolean => {
  const sent = r.thread.findIndex((t) => t.side === "sent");
  return r.thread.some((t, i) => (t.side === "back" && /^(Replied|Said no|Had a call|Booked)/.test(t.what)) || (t.side === "said" && sent >= 0 && i > sent));
};
const personThing = (c: Ctx, r: Relationship, themes: Set<string>, p: Someone | undefined): Draft => {
  // Their words come from what was kept, whole; the thread has what went to them and came back.
  const kept = new Set(p?.all.map((s) => s.at));
  const told = [...(p?.sayings ?? []).map((s) => ({ on: s.day, row: r.said ? saidRow(s) : foundRow(s) })), ...r.thread.filter((t) => !(t.side === "said" && kept.has(addressOf(c.product, "signal", `find-${t.ref.signal ?? ""}`)))).map((t) => ({ on: t.on.slice(0, 10), row: `${shortDay(t.on.slice(0, 10))} · ${SIDE[t.side]}: ${t.what}${t.link ? ` (${t.link})` : ""}` }))].sort((a, b) => a.on.localeCompare(b.on));
  const last = r.thread.at(-1);
  const waits = r.waiting?.on === "you";
  const theirs = r.asks.flatMap((a) => a.themes).find((t) => themes.has(t.toLowerCase()));
  const sent = [...r.thread].reverse().find((t) => t.ref.asset)?.ref.asset;
  // Once something has gone between you, that's what's known about them; before it, only what a page shows.
  const doubt = p && r.stage === "asked" && !r.thread.some((t) => t.side !== "said") && (!holds(p) || !r.said) ? (r.said ? askedState(p) : onFile(p)) : null;
  const state: State = p?.out ? RULED : doubt ?? { id: waits ? "waiting-on-you" : r.stage, label: waits ? "Waiting on you" : STAGE[r.stage], tone: waits ? "wait" : r.stage === "paid" ? "good" : "quiet" };
  return {
    at: addressOf(c.product, "person", String(r.entity.id)),
    kind: "person",
    name: r.entity.org ? `${r.entity.name}, ${r.entity.org}` : r.entity.name,
    says: last ? `${r.said || last.side !== "said" ? SIDE[last.side] : "Found"} ${shortDay(last.on.slice(0, 10))}: ${r.said || last.side !== "said" ? last.what : last.what.replace(/^“|”$/g, "")}` : (r.steps.at(-1)?.what ?? STAGE[r.stage]),
    day: r.last.slice(0, 10),
    state,
    data: { said: r.said, found: !p?.out && (!doubt || doubt.id === "on-file"), replied: replied(r), paid: r.steps.some((x) => x.stage === "paid") },
    more: [
      `${doubt ? doubt.label + ", kept" : STAGE[r.stage]} since ${shortDay(r.since.slice(0, 10))}.${r.quiet ? " Quiet lately." : ""}`,
      ...(r.entity.email ? [r.entity.email] : []),
      ...told.map((t) => t.row),
      ...ruledRow(p),
      ...r.promises.map((p) => `${p.late ? "Late" : "Due"} ${shortDay(p.due)}: you promised “${p.says}”`),
    ],
    can: [prefill("result", { person: r.entity.id }, sent ? { ref: sent } : {}), ...(theirs ? [prefill("build-ask", { theme: theirs.toLowerCase() })] : []), canDo(p?.out ? "rule-in" : "rule-out")],
  };
};

function peopleThings(c: Parameters<Kind["list"]>[0], rels: Relationship[], asks: Awaited<ReturnType<Ctx["gtm"]["asks"]>>, all: Someone[]) {
  const by = new Map(all.flatMap((p) => (p.entity === null ? [] : [[p.entity, p] as const])));
  // Only what isn't already being built.
  const themes = new Set(asks.filter((a) => !a.change || ["proposed", "failed", "closed"].includes(a.change.status)).map((a) => a.theme.toLowerCase()));
  const weight = (r: Relationship) => (r.waiting?.on === "you" ? 0 : 1);
  const known = [...rels]
    .sort((a, b) => weight(a) - weight(b) || RELATIONSHIP_STAGES.indexOf(a.stage) - RELATIONSHIP_STAGES.indexOf(b.stage) || (a.last < b.last ? 1 : -1))
    .map((r) => personThing(c, r, themes, by.get(r.entity.id)));
  const shown = new Set(rels.map((r) => r.entity.id));
  const everyone = [...known, ...all.filter((p) => p.entity === null || !shown.has(p.entity)).map((p) => someoneThing(c, p)).reverse()];
  return [...everyone.filter((d) => d.state?.id !== RULED.id), ...everyone.filter((d) => d.state?.id === RULED.id)];
}

export const PEOPLE: Kind = {
  id: "person", one: "Person", many: "People", says: "Each person or company, by how far they've come, with everything said, sent and heard back. One record each, however and however often they were kept.",
  field: (d, f) => (f === "replied" || f === "paid" || f === "found" ? (d.data?.[f] ? "yes" : "no") : null),
  async list(c) {
    if (!allows(c.from.people, c.product)) return [];
    const [rels, asks, all] = await Promise.all([c.gtm.relationships(c.product), c.gtm.asks(c.product), someonesIn(c.gtm, c.product)]);
    return peopleThings(c, rels, asks, all);
  },
  // Everybody, in every business, read once. A business where nothing went to or came from anybody has
  // no thread to work out, so it costs next to nothing.
  async across(cs) {
    const seen = cs.filter((c) => allows(c.from.people, c.product));
    const first = seen[0];
    if (!first) return [];
    const by = await someonesInAll(first.gtm, seen.map((c) => c.product));
    const things = await Promise.all(
      seen.map(async (c) => {
        const here = by.get(c.product);
        const threaded = here?.tied || (await c.gtm.outcomes.list(c.product)).length > 0;
        const [rels, asks] = threaded ? await Promise.all([c.gtm.relationships(c.product), c.gtm.asks(c.product)]) : [[], []];
        return peopleThings(c, rels, asks, here?.people ?? []);
      }),
    );
    return things.flat().sort((a, b) => (b.day ?? "").localeCompare(a.day ?? ""));
  },
  // Any address they were ever given still finds them.
  async get(c, id) {
    if (/^\d+$/.test(id) || !allows(c.from.people, c.product)) return null;
    const p = matching(await someonesIn(c.gtm, c.product), c.product, id);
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
