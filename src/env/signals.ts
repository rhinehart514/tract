// What happened that should change what's done next, as one kind over everything Tract already holds:
// events anyone filed, people found, results that came back and numbers that broke (docs/adr/0042).
// All of it is worked out on read. So is what came of the last ones like it: nobody can write that.

import { listedAt } from "../core/relationships.ts";
import type { Gtm } from "../app.ts";
import { addDays, daysFrom, localDay, shortDay } from "../core/dates.ts";
import type { Facts } from "../core/flow.ts";
import { webLink } from "../core/ref.ts";
import { countOf, kindWords, moneyWords, type Outcome } from "../core/outcomes.ts";
import type { Happened } from "../core/record.ts";
import { sortOf, type Cost } from "../core/signals.ts";
import { addressOf, partsOfAddress } from "../protocol/client.ts";
import { oneLine, plainText } from "../protocol/words.ts";
import type { Address, Day, State, Value, Who } from "../protocol/types.ts";
import { GtmError } from "../shared/errors.ts";
import { canDo } from "./acts.ts";
import { cameBack } from "./came.ts";
import { prefill } from "./coveracts.ts";
import { ANNOUNCER } from "./growth.ts";
import { itemOfRef, refOfItem } from "./flowstore.ts";
import { breakName, breakSays, type Ctx, type Draft, type Kind } from "./kinds.ts";
import { allows, plainAddress, saidAt, type Kept } from "./said.ts";

export interface Sig {
  id: string;
  at: Address;
  sort: string;
  name: string;
  says: string;
  // Their exact words, or "".
  words: string;
  day: Day;
  // When Tract learned of it (UTC, "2026-12-28 14:03:00"): what "since" compares.
  recordedAt: string;
  url: string | null;
  who: string | null;
  ref: string | null;
  about: Address | null;
  facts: Facts;
  from: string;
  by: Who;
  // "confirmed": a receipt or a person. "linked": a link to go and see. "said": somebody's word.
  proven: "confirmed" | "linked" | "said";
  // About a person: only for speakers whose `people` allows the space.
  person: boolean;
  // Another loop said it: who it came through. Only Tract's own announcing can set this.
  up?: { hops: number; refs: string[]; person: boolean };
  // On a list a flow was given: which one (rows.ts).
  list?: string;
}

// How far back results are read. Older ones are long past acting on.
const RESULT_DAYS = 90;
// A late reading can move the day a number broke. Within this many days it's the same break.
const SAME_BREAK = 7;
const FOUND = new Set(["person", "inbound", "community"]);
const TRACT: Who = { name: "Tract", is: "source" };

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
// Every time written one way, so they can be compared as text.
const atTime = (s: string): string => s.replace("T", " ").slice(0, 19);
const factsOf = (s: Omit<Sig, "facts" | "person" | "proven" | "at">, own: Facts = {}, amount?: number): Facts => ({
  ...own,
  sort: s.sort,
  from: s.from,
  ...(s.says ? { says: s.says } : {}),
  ...(s.words ? { said: s.words } : {}),
  ...(s.who ? { who: s.who } : {}),
  ...(s.url ? { url: s.url } : {}),
  ...(amount === undefined ? {} : { amount }),
});
type Bare = Omit<Sig, "facts" | "at">;
// Much of this was written by strangers: a line stays one line, nothing is unseen, and a link is one
// that can be opened.
export const sig = (product: string, raw: Bare, own: Facts = {}, amount?: number): Sig => {
  const line = (x: string | null) => (x === null ? null : oneLine(x));
  const s: Bare = { ...raw, name: oneLine(raw.name), says: oneLine(raw.says), words: plainText(raw.words), who: line(raw.who), ref: line(raw.ref), from: oneLine(raw.from), url: raw.url === null ? null : webLink(raw.url) };
  const facts = Object.fromEntries(Object.entries(own).map(([k, v]) => [oneLine(k), typeof v === "string" ? plainText(v) : v]));
  return { ...s, at: addressOf(product, "signal", s.id), facts: factsOf(s, facts, amount) };
};

// The same source's own id again is the same event: it keeps its place and reads as the latest.
const events = async (gtm: Gtm, product: string): Promise<Sig[]> => {
  const by = new Map<string, { first: Kept; last: Kept; person: boolean }>();
  for (const k of [...(await gtm.statements.list(product, { is: ["saw"] }))].reverse()) {
    if (k.s.is !== "saw" || !k.s.event) continue;
    // What a loop said is kept apart, so nobody filing under its name and key can speak over it.
    const id = k.s.event.key === undefined ? String(k.seq) : JSON.stringify([k.s.from, k.s.event.key, k.key === ANNOUNCER.key]);
    const had = by.get(id);
    // About somebody once, about somebody still.
    const person = Boolean(k.s.event.who || k.s.event.facts?.said);
    if (had) Object.assign(had, { last: k, person: had.person || person });
    else by.set(id, { first: k, last: k, person });
  }
  return [...by.values()].flatMap(({ first, last, person: named }) => {
    let person = named;
    if (last.s.is !== "saw" || !last.s.event) return [];
    const { event: e, from } = last.s;
    const words = typeof e.facts?.said === "string" ? e.facts.said : "";
    let up: Sig["up"];
    let facts = e.facts;
    if (last.key === ANNOUNCER.key && facts) {
      const { hops, refs, person: about, ...rest } = facts;
      up = { hops: Number(hops), refs: String(refs).split(" "), person: about === true };
      facts = rest;
      person = up.person || person;
    }
    const made = sig(product, {
      id: `event-${first.seq}`, sort: e.sort, name: sortOf(e.sort).says, says: e.says, words,
      day: e.day ?? first.day, recordedAt: atTime(first.at), url: e.url ?? null, who: e.who ?? null, ref: e.ref ?? null, about: e.about ? plainAddress(e.about) : null,
      from, by: last.by, proven: last.by.is === "person" ? "confirmed" : e.url ? "linked" : "said", person,
    }, facts);
    return [up ? { ...made, up } : made];
  });
};

const finds = async (gtm: Gtm, product: string, since: string | undefined): Promise<Sig[]> => {
  const [all, people] = await Promise.all([gtm.signal.signals({ product, newest: 20_000, ...(since ? { since } : {}) }), gtm.signal.entities()]);
  return all.filter((f) => FOUND.has(f.kind) && f.status !== "dismissed").map((f) => sig(product, {
    id: `find-${f.id}`, sort: "found", name: listedAt(f.sourceName) ? "On file: hasn't said anything" : sortOf("found").says, says: f.title, words: f.evidence,
    day: f.observedAt.slice(0, 10), recordedAt: atTime(f.createdAt), url: f.sourceUrl, who: people.find((p) => p.id === f.entityId)?.name ?? null, ref: null, about: null,
    from: f.sourceName, by: TRACT, proven: f.sourceUrl ? "linked" : "said", person: true,
  }));
};

// One signal each, except visits: one per ref and day.
const results = async (gtm: Gtm, product: string, today: Day): Promise<Sig[]> => {
  const [all, whose, people] = await Promise.all([gtm.outcomes.list(product, { since: addDays(today, -RESULT_DAYS) }), gtm.outcomes.whose(product), gtm.signal.entities()]);
  const by = new Map<string, Outcome[]>();
  for (const o of [...all].sort((a, b) => a.id - b.id)) {
    const id = o.kind === "visit" ? JSON.stringify([o.ref, o.observedAt.slice(0, 10)]) : String(o.id);
    by.set(id, [...(by.get(id) ?? []), o]);
  }
  // What a flow sent is told by who it went to, and our own words by their title: never by an id.
  const sent = [...by.values()].some((os) => itemOfRef(os[0]?.ref ?? "") !== null) ? new Map((await gtm.flows.items(product)).map((i) => [refOfItem(i.id), i])) : new Map<string, never>();
  const titles = new Map((await gtm.assets.list(product).catch(() => [])).map((a) => [a.id, a.shown.title.trim()]));
  return [...by.values()].flatMap((os) => {
    const o = os[0];
    if (!o) return [];
    const n = os.reduce((sum, x) => sum + countOf(x), 0);
    const amount = o.currency ? o.value : undefined;
    const item = sent.get(o.ref);
    const theirs = item && typeof item.walker.facts.who === "string" ? item.walker.facts.who : null;
    const who = people.find((p) => p.id === whose.get(o.id))?.name ?? theirs;
    const title = titles.get(o.ref);
    const through = item || itemOfRef(o.ref) !== null ? "" : title ? `, through “${title}”` : o.ref ? ` through your link ${o.ref}` : "";
    const what = o.currency ? moneyWords(o.currency, o.value) : kindWords(o.kind, n);
    return [sig(product, {
      id: `result-${o.id}`, sort: o.kind, name: sortOf(o.kind).says, says: `${what}${item && who ? ` from ${who}` : ""}${through}.`, words: "",
      day: o.observedAt.slice(0, 10), recordedAt: atTime(o.createdAt), url: null, who, ref: o.ref || null, about: null,
      from: o.source, by: { name: o.createdBy, is: o.createdBy.toLowerCase() === "you" ? "person" : "agent" },
      proven: o.sourceRef || o.createdBy.toLowerCase() === "you" ? "confirmed" : "said", person: whose.has(o.id) || theirs !== null,
    }, {}, amount)];
  });
};

const breaks = async (gtm: Gtm, product: string): Promise<{ sig: Sig; shown: string }[]> => {
  // A product whose repo or file has gone still has its events and results.
  const h = await gtm.record.happened({ product }).catch((e: unknown): Pick<Happened, "shifts"> => {
    if (e instanceof GtmError) return { shifts: [] };
    throw e;
  });
  if (!h.shifts.length) return [];
  const had = (await gtm.flows.items(product)).filter((i) => i.signal.startsWith("break-"));
  return Promise.all(h.shifts.map(async (s) => {
    const of = `${s.source} ${s.metric}`;
    // A flow already has it under the day it first showed: keep that name, so it isn't taken twice.
    const was = had.find((i) => i.signal.slice(17) === of && Math.abs(daysFrom(i.signal.slice(6, 16), s.day)) <= SAME_BREAK);
    const learned = await gtm.record.learned(product, s);
    const sort = s.after < s.before ? "fell" : "rose";
    return {
      shown: `${s.day} ${of}`,
      sig: sig(product, {
        id: was?.signal ?? `break-${s.day} ${of}`, sort, name: breakName(s), says: breakSays(s), words: "",
        day: s.day, recordedAt: atTime(learned ?? `${s.day} 00:00:00`), url: null, who: null, ref: null, about: null,
        from: s.source, by: TRACT, proven: "confirmed", person: false,
      }),
    };
  }));
};

const COST: Record<Cost, number> = { money: 0, words: 1, click: 2, number: 3 };
const age = (s: Sig, today: Day): "fresh" | "fading" | "stale" => {
  const [old, fresh] = [daysFrom(s.day, today), sortOf(s.sort).fresh];
  return old > fresh ? "stale" : old > fresh / 2 ? "fading" : "fresh";
};
// `starts`: the sorts something starts on. People found and numbers that broke carry no ref to tie back,
// so when nothing starts on them they aren't read: each is the slow half of a pass.
const read = async (gtm: Gtm, product: string, o: { since?: string; today?: string; starts?: Set<string> }) => {
  const today = o.today ?? localDay();
  const since = o.since === undefined ? undefined : atTime(o.since);
  const wanted = (...sorts: string[]) => !o.starts || sorts.some((s) => o.starts?.has(s));
  const [a, b, c, d] = await Promise.all([events(gtm, product), wanted("found") ? finds(gtm, product, since) : [], results(gtm, product, today), wanted("fell", "rose") ? breaks(gtm, product) : []]);
  const all = [...a, ...b, ...c, ...d.map((x) => x.sig)].filter((s) => since === undefined || s.recordedAt >= since);
  return { all: all.sort((x, y) => y.day.localeCompare(x.day) || y.recordedAt.localeCompare(x.recordedAt)), breaks: new Map(d.map((x) => [x.sig.id, x.shown])) };
};
// Newest first.
export const readSignals = async (gtm: Gtm, product: string, o: { since?: string; today?: string; starts?: Set<string> } = {}): Promise<Sig[]> => (await read(gtm, product, o)).all;
// Read once for one look, however many kinds in it want them. Gone with the look, so never stale.
const looked = new WeakMap<Ctx, ReturnType<typeof read>>();
const readIn = (c: Ctx): ReturnType<typeof read> => {
  let r = looked.get(c);
  if (!r) looked.set(c, (r = read(c.gtm, c.product, {})));
  return r;
};
export const signalsIn = async (c: Ctx): Promise<Map<string, Sig>> => new Map((await readIn(c)).all.map((s) => [s.id, s]));

// ---- the track record

export interface Acted {
  space: string;
  item: number;
  sort: string;
  replied: boolean;
  paid: boolean;
}
// Every signal of these sorts that was acted on in these products, and what came back by its own ref.
export const trackOf = async (gtm: Gtm, sorts: string[], spaces: string[]): Promise<Acted[]> => {
  if (!sorts.length || !spaces.length) return [];
  const items = await gtm.flows.acted(sorts, spaces);
  const came = new Map(await Promise.all([...new Set(items.map((i) => i.space))].map(async (space) => [space, await cameBack(gtm, space)] as const)));
  return items.map((i) => {
    const got = came.get(i.space)?.get(i.id);
    return { space: i.space, item: i.id, sort: i.sort, replied: got?.replied === true, paid: got?.paid === true };
  });
};
// Counts only: nothing about who, or what was said, so it can cross products.
export const trackWords = (acted: Acted[]): string | null => {
  if (!acted.length) return null;
  const [replied, paid] = [acted.filter((a) => a.replied).length, acted.filter((a) => a.paid).length];
  return `Acted on ${acted.length} like it: ${replied || paid ? [...(replied ? [`${replied} replied`] : []), ...(paid ? [`${paid} paid`] : [])].join(", ") : "nothing back yet"}`;
};

// ---- as a thing every client is shown

const STATES: Record<"fresh" | "acted" | "fading" | "stale", State> = {
  fresh: { id: "fresh", label: "New", tone: "wait" },
  acted: { id: "acted", label: "Acted on", tone: "good" },
  fading: { id: "fading", label: "Getting old", tone: "wait" },
  stale: { id: "stale", label: "Too old to matter", tone: "quiet" },
};
const PROVEN: Record<Sig["proven"], string> = { confirmed: "confirmed", linked: "has a link", said: "only their word" };

const list: Kind["list"] = async (c) => {
  const today = localDay();
  const { all, breaks: shown } = await readIn(c);
  const people = allows(c.from.people, c.product);
  const signals = all.filter((s) => people || !s.person);
  if (!signals.length) return [];
  const [items, spoken, known] = await Promise.all([c.gtm.flows.items(c.product), c.said.list(c.product, { is: ["did", "want"] }), c.gtm.truth.list()]);
  const acted = await trackOf(c.gtm, [...new Set(signals.map((s) => s.sort))], known.map((p) => p.id).filter((p) => allows(c.from.reads, p)));
  // What a did or a want is about, whichever way it was pointed at.
  const wants = new Map(spoken.flatMap((k) => (k.s.is === "want" && k.s.on ? [[saidAt(c.product, k.seq), plainAddress(k.s.on)] as const] : [])));
  const done = new Set([...wants.values(), ...spoken.flatMap((k) => (k.s.is === "did" ? [...(k.s.about ?? []).map(plainAddress), wants.get(k.s.for ? plainAddress(k.s.for) : "") ?? ""] : []))]);
  const things = signals.map((s) => {
    const state = items.some((i) => i.signal === s.id) || done.has(s.at) ? "acted" : age(s, today);
    const own = new Set(items.filter((i) => i.signal === s.id).map((i) => i.id));
    const like = acted.filter((a) => a.sort === s.sort && !(a.space === c.product && own.has(a.item)));
    const here = trackWords(like.filter((a) => a.space === c.product));
    const elsewhere = trackWords(like.filter((a) => a.space !== c.product));
    const cost = sortOf(s.sort).cost;
    const amount = typeof s.facts.amount === "number" && cost === "money" ? s.facts.amount : null;
    const broke = shown.get(s.id);
    const link = broke ? { to: addressOf(c.product, "break", broke), name: s.name } : s.about ? { to: s.about, name: partsOfAddress(s.about).id || s.about } : null;
    const values: Value[] = [
      { id: "sort", label: "Sort", value: s.sort },
      { id: "cost", label: "What it cost them", value: cost },
      ...(amount === null ? [] : [{ id: "amount", label: "Amount", value: amount }]),
      ...(like.length ? [{ id: "track", label: "Like it before", value: trackWords(like) }] : []),
    ];
    const draft: Draft = {
      at: s.at, kind: "signal", name: clip(s.name, 140), says: clip(s.says, 300), day: s.day, by: s.by, state: STATES[state],
      more: [
        ...(s.says.length > 300 ? [s.says] : []),
        ...(s.words && s.words !== s.says ? [`“${oneLine(s.words)}”`] : []),
        [s.who, s.from, shortDay(s.day), PROVEN[s.proven]].filter(Boolean).join(" · "),
        ...(here ? [`Here: ${here}.`] : []),
        ...(elsewhere ? [`In your other products: ${elsewhere}.`] : []),
      ],
      values,
      ...(link ? { links: [{ as: "about", ...link }] } : {}),
      ...(s.url ? { open: { label: "Where it happened", url: s.url } } : {}),
      // Already worded, so the obvious next thing is one press and a read.
      can: [
        { ...prefill("work", {}, { ask: `Look into this and draft what I'd say: ${clip(s.says || s.name, 300)}` }), label: "Have an agent on it" },
        { ...prefill("describe", {}, { words: `When something like this happens (${s.name.toLowerCase()}), draft what I'd say for me to check` }), label: "Draw what happens next" },
        canDo("draw"),
      ],
    };
    return { draft, last: state === "stale" ? 1 : 0, cost: COST[cost], amount: amount ?? 0 };
  });
  // What cost the sender most first, then newest; too old to matter goes last.
  return things.sort((a, b) => a.last - b.last || a.cost - b.cost).map((t) => t.draft);
};

export const SIGNALS: Kind = { id: "signal", one: "Signal", many: "What happened", says: "Something that happened that should change what's done next: what it cost whoever sent it, what proves it, and what came of the last ones like it.", list };
