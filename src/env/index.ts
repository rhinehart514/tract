// The environment: answers the protocol's two verbs (src/protocol) over everything Tract holds. The
// app, the terminal, `tract mcp` and any program someone else wrote all come through here, and none
// of them can do anything here the others can't (docs/adr/0036).

import { createHash } from "node:crypto";
import { z } from "zod";
import type { Gtm } from "../app.ts";
import type { AgentRunner } from "../canvas/runner.ts";
import { briefOf, glanceOf } from "../core/brief.ts";
import { localDay, realDay } from "../core/dates.ts";
import type { Happened } from "../core/record.ts";
import { addressOf, partsOfAddress } from "../protocol/client.ts";
import { canonical, digestOf, verifyAnswer } from "../protocol/sign.ts";
import { isClock, isResult, isTracts, SORT } from "../core/signals.ts";
import { PROTOCOL, type Group, type Look, type Receipt, type Refusal, type Seen, type Statement, type Thing } from "../protocol/types.ts";
import { GtmError } from "../shared/errors.ts";
import { serial, type Serial } from "../shared/serial.ts";
import { ACTS, actOf, canDo, checkInput, needsOf, type Doing } from "./acts.ts";
import { goalFor, goalMark, ROUND } from "./handover.ts";
import { markOf, standingFor } from "./standing.ts";
import { seesSaid } from "./wakes.ts";
import { idOf, sayingIn, someonesIn } from "./whose.ts";
import { markOf as whoseMark, sameSaying, type Someone } from "../core/whose.ts";
import { oneNext } from "./growth.ts";
import { across, inOrder, MORNING, running } from "./morning.ts";
import type { Surface } from "../core/workspace.ts";
import { createKinds, packActs, planOf, productThing, saidThing, waitingItem, type Ctx, type Draft, type Kind } from "./kinds.ts";
import { allows, pathOfPage, plainAddress, saidAt, seqOf, type GrantedPack, type Kept, type Speaker } from "./said.ts";

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a day is YYYY-MM-DD").refine(realDay, "not a real day");
const At = z.string().min(1).max(600);
export const LookIn = z.strictObject({
  at: z.string().max(600).optional(),
  kind: z.string().max(60).optional(),
  text: z.string().max(200).optional(),
  where: z.array(z.strictObject({ field: z.string().max(120), is: z.union([z.string(), z.number()]).optional(), over: z.number().optional(), under: z.number().optional() })).max(10).optional(),
  order: z.strictObject({ by: z.string().max(120), up: z.boolean().optional() }).optional(),
  limit: z.number().int().min(1).max(200).optional(),
  after: z.string().max(2000).optional(),
  brief: z.boolean().optional(),
  unless: z.string().max(80).optional(),
  wait: z.number().min(0).max(25).optional(),
});
const base = { id: z.string().min(1).max(200), space: z.string().min(1).max(100) };
const Says = z.string().trim().min(1).max(2000);
const Happening = z.strictObject({
  sort: z.string().regex(SORT, "one lowercase word like cancelled, or a pack's id and a slash").describe("What sort of thing happened: asked, complained, cancelled. Not money, a visit or a reply: those are results, so want the act `result`"),
  says: z.string().trim().min(1).max(8000),
  key: z.string().min(1).max(200).optional(),
  url: z.url({ protocol: /^https?$/ }).optional(),
  about: At.optional(),
  who: z.string().trim().min(1).max(200).optional(),
  ref: z.string().trim().min(1).max(100).optional(),
  day: Day.optional(),
  facts: z.record(z.string().min(1).max(60), z.union([z.string().max(8000), z.number(), z.boolean()])).optional(),
});
// What's asked for about everything here, and what can be asked for there or in one business.
const TOP = new Set(["start", "bring-in", "pack", "drop-pack"]);
const EITHER = new Set(["connect", "disconnect", "find-capability", "read-with", "do-with"]);
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
export const StatementIn = z.discriminatedUnion("is", [
  z.strictObject({
    ...base,
    is: z.literal("saw"),
    from: z.string().trim().min(1).max(100),
    numbers: z.array(z.strictObject({ metric: z.string().min(1).max(160), about: At.optional(), day: Day, value: z.number() })).min(1).max(5000).optional(),
    words: z.strictObject({ text: z.string().min(1).max(8000), url: z.url({ protocol: /^https?$/ }), who: z.string().trim().min(1).max(200).optional().describe("Who said it, as the page names them. Everything kept from one person becomes one record"), note: z.string().trim().min(1).max(500).optional().describe("Why it matters, in your words"), about: At.optional().describe("Only an address, like acme/page/%2Fprices. Leave it out otherwise") }).optional(),
    event: Happening.optional(),
    payments: z.array(z.strictObject({
      id: z.string().trim().min(1).max(200).describe("The tool's own id for it, like cs_live_…"),
      amount: z.number().positive().max(100_000_000),
      currency: z.string().regex(/^[A-Z]{3}$/, "a currency is three capitals, like USD"),
      state: z.enum(["paid", "refunded", "failed"]),
      refund: z.string().trim().min(1).max(200).optional().describe("The tool's own id for the refund"),
      who: z.string().trim().min(1).max(200).optional(),
      day: Day.optional(),
    })).min(1).max(500).optional().describe("Each payment a tool or its export shows, with its id. Kept as evidence; it isn't counted as money earned until a person or the tool confirms it"),
  }),
  z.strictObject({ ...base, is: z.literal("did"), says: Says, day: Day, about: z.array(At).max(50).optional(), for: At.optional(), failed: z.literal(true).optional().describe("Only with `for`"), spent: z.number().min(0).max(1_000_000).optional().describe("Only with `for`. Otherwise put what it cost in `says`") }),
  z.strictObject({ ...base, is: z.literal("think"), says: Says, about: At, because: z.array(At).max(20).optional() }),
  z.strictObject({ ...base, is: z.literal("want"), act: z.string().min(1).max(160), on: At.optional(), input: z.record(z.string(), z.unknown()).optional(), why: z.string().trim().max(1000).optional(), for: At.optional(), spends: z.number().positive().max(1_000_000).optional(), read: z.string().max(80).optional() }),
  z.strictObject({ ...base, is: z.literal("answer"), to: At, yes: z.boolean(), digest: z.string().max(200), words: z.string().trim().max(1000).optional(), signed: z.string().max(400) }),
  z.strictObject({ ...base, is: z.literal("unsay"), of: At }),
]);
export const SayIn = z.strictObject({ say: z.array(z.unknown()).min(1).max(100) });

// Whose record a new saying joins, in words, or "" when they're new.
const joins = (space: string, had: Someone[], k: Kept): string => {
  const s = sayingIn(space, k);
  const p = s ? had.find((x) => x.all.some((y) => whoseMark(y) === whoseMark(s))) : undefined;
  if (!s || !p) return "";
  return `${p.name} was already here [${addressOf(space, "person", idOf(p))}]${p.all.some((x) => sameSaying(x, s)) ? ", with these same words, so they still count once" : ", so this was added to them: still one person"}.`;
};

class No extends Error {
  readonly code: Refusal;
  constructor(code: Refusal, says: string) {
    super(says);
    this.code = code;
  }
}
const REFUSED = new Set<string>(["not_allowed", "not_found", "invalid", "same_id", "already_answered", "failed"]);
const hash = (v: unknown): string => createHash("sha256").update(canonical(v)).digest("base64url").slice(0, 16);
const versioned = (d: Draft): Thing => ({ ...d, version: hash(d) });
// What can't be kept as it was said: a zero byte, which Postgres has no place for, and nesting too
// deep to be written back out.
const DEEP = 60;
const unfit = (v: unknown, depth = 0): string | null => {
  if (typeof v === "string") return v.includes("\0") ? "There's a zero byte in it. Take it out." : null;
  if (typeof v !== "object" || v === null) return null;
  if (depth > DEEP) return `It's nested more than ${DEEP} deep.`;
  for (const [k, x] of Object.entries(v)) {
    const why = unfit(k) ?? unfit(x, depth + 1);
    if (why) return why;
  }
  return null;
};
const brief = (t: Thing): Thing => Object.fromEntries(Object.entries(t).filter(([k]) => !["series", "can", "more", "waits"].includes(k))) as unknown as Thing;
const WHY = { yes: "Needs a yes", failed: "Failed", due: "Coming up", unsure: "Not sure" } as const;
const issues = (e: z.ZodError): string => e.issues.map((i) => `${i.path.join(".") || "it"}: ${i.message}`).join("; ");

const fieldOf = (t: Draft, f: string, k?: Kind): string | number | null => k?.field?.(t, f) ?? (f === "name" ? t.name : f === "day" ? (t.day ?? null) : f === "state" ? (t.state?.id ?? null) : f === "act" && t.asks ? t.asks.act : (t.values?.find((v) => v.id === f)?.value ?? null));
const matches = (t: Draft, q: Look, k?: Kind): boolean => {
  if (q.text) {
    const all = [t.name, t.says, ...(t.more ?? []), t.by?.name ?? ""].join("\n").toLowerCase();
    if (!q.text.toLowerCase().split(/\s+/).every((w) => all.includes(w))) return false;
  }
  return (q.where ?? []).every((w) => {
    const v = fieldOf(t, w.field, k);
    return (w.is === undefined || v === w.is || (v !== null && String(v).toLowerCase() === String(w.is).toLowerCase())) && (w.over === undefined || (typeof v === "number" && v > w.over)) && (w.under === undefined || (typeof v === "number" && v < w.under));
  });
};
const narrow = (ds: Draft[], q: Pick<Look, "text" | "where" | "order">, k?: Kind): Draft[] => {
  const kept = q.text || q.where ? ds.filter((d) => matches(d, q, k)) : [...ds];
  const by = q.order?.by;
  if (!by) return kept;
  const way = q.order?.up ? 1 : -1;
  // Ones without it go last whichever way it's ordered.
  return kept.sort((a, b) => ((x, y) => (x === y ? 0 : x === null ? 1 : y === null ? -1 : (x < y ? -1 : 1) * way))(fieldOf(a, by), fieldOf(b, by)));
};
// Where a page ended: the last thing on it, and its place in case it has gone since.
const cursor = (at: string, n: number): string => Buffer.from(JSON.stringify([at, n])).toString("base64url");
const pageOf = (ds: Draft[], after: string | undefined, limit: number): { things: Draft[]; more: string | null } => {
  let from = 0;
  if (after) {
    try {
      const [at, n] = z.tuple([z.string(), z.number()]).parse(JSON.parse(Buffer.from(after, "base64url").toString()));
      const i = ds.findIndex((d) => d.at === at);
      from = i < 0 ? n : i + 1;
    } catch {
      throw new GtmError("`after` has to be the `more` an earlier answer gave.", 400, "invalid");
    }
  }
  const things = ds.slice(from, from + limit);
  const last = things.at(-1);
  return { things, more: last && from + limit < ds.length ? cursor(last.at, from + limit - 1) : null };
};

// One product whose repo or file has gone doesn't take the others with it: it's shown as that.
const lost = <T>(instead: () => T) => (e: unknown): T => {
  if (e instanceof GtmError) return instead();
  throw e;
};
const unreadable = (id: string, name = id): Draft => ({ at: addressOf(id), kind: "product", name, says: "Its .tract file can't be read, so nothing here knows how it's doing.", state: { id: "unreadable", label: "Can't be read", tone: "wait" } });

export interface Env {
  look(q: Look, from: Speaker, signal?: AbortSignal): Promise<Seen>;
  say(statements: unknown[], from: Speaker): Promise<Receipt[]>;
}

// The things a page of words points at, so each is shown by name.
const mentioned = (text: string): string[] => [...new Set([...text.matchAll(/\[\[([^\]\n]{1,500})\]\]/g)].map((m) => m[1] as string))].filter((a) => URL.canParse(a) || /^[~\w./#-]+$/.test(a)).slice(0, 60);
export const createEnv = (gtm: Gtm, o: { runner?: () => AgentRunner | null; today?: () => string; turn?: Serial } = {}): Env => {
  // Answers go one at a time, in the same line as anything else that settles what's waiting.
  const turn = o.turn ?? serial();
  const said = gtm.statements;
  const runner = o.runner ?? (() => null);
  const today = o.today ?? (() => localDay());
  const port = { runner };
  const kinds = createKinds(port);
  const kindOf = (id: string): Kind | undefined => kinds.find((k) => k.id === id);

  const context = (from: Speaker, product: string, memo: Ctx["memo"] = new Map()): Ctx => {
    const had = new Map<string, Promise<Happened>>();
    return {
      gtm, said, from, product, memo,
      happened(pages) {
        let h = had.get(pages ?? "");
        if (!h) had.set(pages ?? "", (h = gtm.record.happened({ product, ...(pages ? { pages: pages.split(",") } : {}) })));
        return h;
      },
    };
  };
  const products = async (from: Speaker) => (await gtm.truth.list()).filter((p) => allows(from.reads, p.id));
  // Not there and not yours are the same answer, so nobody learns what they can't see.
  const inSpace = async (from: Speaker, space: string): Promise<Ctx> => {
    const ps = await products(from);
    if (!ps.some((p) => p.id === space)) throw new GtmError(`There's no ${space} here.${ps.length ? ` There's ${ps.map((p) => p.id).join(", ")}.` : ""}`, 404, "not_found");
    return context(from, space);
  };
  const kindsHere = (ks: Kind[]) => ks.map((k) => k.id).join(", ");

  const saidOne = async (c: Ctx, id: string): Promise<Draft> => {
    const seq = seqOf(id);
    const k = seq ? await said.one(c.product, seq) : null;
    if (!k || !seesSaid(c.from.people, c.product, k)) throw new GtmError("Nothing was said there.", 404, "not_found");
    const t = await saidThing(c, k, await said.packs(), await said.settledBy([k.seq]));
    if (!(await said.unsaid(saidAt(c.product, k.seq)))) return t;
    delete t.waits;
    return { ...t, state: { id: "unsaid", label: "Taken back", tone: "quiet" } };
  };
  // What's asked for in a space and nobody has answered.
  const asked = async (c: Ctx): Promise<Draft[]> => {
    const ws = await said.list(c.product, { is: ["want"] });
    const [packs, settled] = await Promise.all([said.packs(), said.settledBy(ws.map((k) => k.seq))]);
    return Promise.all(ws.filter((k) => !settled.has(k.seq)).map((k) => saidThing(c, k, packs, settled)));
  };

  const describe = async (from: Speaker, q: Look): Promise<{ thing: Draft; groups: [Kind | { id: string; many: string }, Draft[]][] }> => {
    const packs = await said.packs();
    const ks = kinds.map((k): Draft => ({ at: addressOf("~", "kind", k.id), kind: "kind", name: k.many, says: k.says }));
    const ps = packs.map((g): Draft => ({ at: addressOf("~", "pack", g.pack.id), kind: "pack", name: g.pack.name, says: g.pack.says, state: g.judge && g.pack.metrics?.some((m) => m.adds === "sum" && m.good === "up") ? { id: "trusted", label: "Its numbers can say if a change worked", tone: "good" } : { id: "shown", label: "Its numbers are only shown", tone: "quiet" }, more: [`${g.pack.id}, version ${g.pack.version}`, ...(g.pack.channels ?? []).map((x) => `A way to reach people: ${x.label}.`), ...(g.pack.metrics ?? []).map((m) => `${m.id}: ${m.many}, better when it goes ${m.good === "neither" ? "either way" : m.good}`)], can: packActs([g]) }));
    const { kind, id } = partsOfAddress(plainAddress(q.at ?? ""));
    const c = context(from, "~");
    if (kind === "said" && id) {
      // What's asked for here is about every product, so a key for some of them doesn't see it.
      if (from.reads !== null) throw new GtmError("Nothing was said there.", 404, "not_found");
      return { thing: await saidOne(c, id), groups: [] };
    }
    const wants = from.reads === null ? await asked(c) : [];
    // Everything that can be asked for and where, whether or not it's offered on what's on screen.
    const as = Object.entries(ACTS).map(([act, a]): Draft => ({ at: addressOf("~", "act", act), kind: "act", name: a.label, says: a.then, more: [`Ask for it with "${act}", on ${a.where}.`, canDo(act).needs === "nothing" ? "It happens when it's said." : a.ahead === false ? "It waits for a yes, each time." : "It waits for a yes, unless a person allowed it ahead.", `Its input: ${JSON.stringify(canDo(act).input ?? {})}`, `To undo: ${a.undo ?? "it can't be undone."}`] }));
    if (kind === "capability" && id) {
      const one = await kindOf("capability")?.get?.(c, id);
      if (!one) throw new GtmError(`There's no capability called ${id}. Look at ~ for what there is.`, 404, "not_found");
      return { thing: one, groups: [] };
    }
    const all = kind === "kind" ? ks : kind === "pack" ? ps : kind === "act" ? as : [];
    const uses = (await kindOf("capability")?.list(c)) ?? [];
    if (id) {
      const one = all.find((d) => partsOfAddress(d.at).id === id);
      if (!one) throw new GtmError(`There's no ${kind} called ${id}. Look at ~ for what there is.`, 404, "not_found");
      return { thing: one, groups: [] };
    }
    return { thing: { at: "~", kind: "about", name: "This environment", says: `${ks.length} kinds of thing and ${ps.length === 1 ? "1 pack" : `${ps.length} packs`}.`, can: [canDo("start"), canDo("bring-in"), canDo("connect"), canDo("find-capability"), canDo("pack"), canDo("drop-pack")] }, groups: [[{ id: "waiting", many: "Waiting on you" }, wants], [{ id: "capability", many: "What can be used" }, uses], [{ id: "pack", many: "Packs" }, ps], [{ id: "act", many: "What can be asked for" }, as], [{ id: "kind", many: "Kinds of thing" }, ks]].filter(([k]) => !q.kind || (k as { id: string }).id === q.kind) as [{ id: string; many: string }, Draft[]][] };
  };

  const find = async (from: Speaker, at: string): Promise<{ thing: Draft; c: Ctx; kind: Kind | null; id: string }> => {
    const p = partsOfAddress(at);
    const c = await inSpace(from, p.space);
    if (!p.kind) return { thing: await productThing(c, addressOf(p.space)), c, kind: null, id: "" };
    const kind = kindOf(p.kind);
    if (!kind) throw new GtmError(`There's no kind called ${p.kind}. There's ${kindsHere(kinds)}.`, 404, "not_found");
    if (!p.id) throw new GtmError(`Which one? Look at ${p.space} with kind "${p.kind}" for all of them.`, 400, "invalid");
    if (p.kind === "said") return { thing: await saidOne(c, p.id), c, kind, id: p.id };
    const thing = (kind.get ? await kind.get(c, p.id) : null) ?? (await kind.list(c)).find((d) => partsOfAddress(d.at).id === p.id);
    if (!thing) throw new GtmError(`There's no ${kind.one.toLowerCase()} at ${at}.`, 404, "not_found");
    return { thing, c, kind, id: p.id };
  };

  // What each surface of a workspace shows, read live, as one group per surface: so one look follows the
  // whole workspace, and an agent reads exactly what the person sees. A thing they may not see, or that
  // has gone, is left out, and the surface says how many it names.
  // A surface's things, how many there are past what it draws, and what they come to when a count says too little.
  // What it draws, how many there are, what they come to, and all of them.
  type Shown = [{ id: string; many: string }, Draft[], number, string, Draft[]];
  const surfaced = async (from: Speaker, space: string, surfaces: Surface[]): Promise<Shown[]> => {
    const ctx = new Map<string, Promise<Ctx | null>>();
    const memo: Ctx["memo"] = new Map();
    const ps = await products(from);
    const cOf = (id: string) => { let c = ctx.get(id); if (!c) ctx.set(id, (c = Promise.resolve(ps.some((p) => p.id === id) ? context(from, id, memo) : null))); return c; };
    const lists = new Map<string, Promise<Draft[]>>();
    const listed = (id: string, k: Kind, q?: Pick<Look, "where">) => { const key = `${id}\0${k.id}${k.narrows ? JSON.stringify(q?.where ?? []) : ""}`; let l = lists.get(key); if (!l) lists.set(key, (l = cOf(id).then((c) => (c ? k.list(c, q) : [])).catch(lost<Draft[]>(() => [])))); return l; };
    const one = async (at: string): Promise<Draft[]> => {
      const p = partsOfAddress(at);
      const c = await cOf(p.space);
      if (!c) return [];
      try {
        if (!p.kind) return [await productThing(c, addressOf(p.space))];
        const k = kindOf(p.kind);
        if (!k || !p.id) return [];
        if (k.id === "said") return [await saidOne(c, p.id)];
        const t = (k.get ? await k.get(c, p.id) : null) ?? (await listed(p.space, k)).find((d) => partsOfAddress(d.at).id === p.id);
        return t ? [t] : [];
      } catch (e) {
        return lost<Draft[]>(() => [])(e);
      }
    };
    return Promise.all(surfaces.map(async (s): Promise<Shown> => {
      const named = await Promise.all([...(s.at ?? []), ...(s.shows === "document" ? mentioned(s.text ?? "") : [])].map(one));
      const q = s.look;
      const k = q ? kindOf(q.kind) : undefined;
      // "*" is every business the reader may see.
      const spaces = q?.space === "*" ? ps.map((p) => p.id) : [q?.space ?? space];
      const found = q?.kind === "product" ? (await Promise.all((q.space && q.space !== "*" ? [q.space] : ps.map((p) => p.id)).map((id) => one(addressOf(id))))).flat() : q && k ? (await Promise.all(spaces.map((id) => listed(id, k, q)))).flat() : [];
      const kept = q ? narrow(found, q, k) : [];
      const most = q?.limit ?? 50;
      const things = [...named.flat(), ...kept.slice(0, most).map((d) => k?.light?.(d) ?? d)].filter((d, i, all) => all.findIndex((x) => x.at === d.at) === i);
      // What it finds past the most it draws is counted, so nobody takes a part for the whole.
      const all = [...new Map([...named.flat(), ...kept].map((d) => [d.at, d])).values()];
      const c = k?.tells && kept.length ? await cOf(partsOfAddress(kept[0]?.at ?? "").space) : null;
      return [{ id: s.id, many: s.name }, things, things.length + Math.max(0, kept.length - most), c && k?.tells && !named.flat().length ? await k.tells(c, kept) : "", all];
    }));
  };

  // Several windows on the same thing ask the same question, again and again. One read of it runs at
  // a time and one waits; whoever asks meanwhile gets the one that hasn't begun, so nobody is ever
  // told how things were before they asked.
  const reading = new Map<string, { now: Promise<unknown>; next: Promise<Seen> | null }>();
  const once = (q: Look, from: Speaker): Promise<Seen> => {
    // What's read depends on what they may see, not on who they are.
    const key = JSON.stringify([{ ...q, unless: undefined, wait: undefined }, from.reads, from.speaks, from.people]);
    const line = reading.get(key);
    if (line) {
      line.next ??= line.now.then(() => begin(key, q, from));
      return line.next;
    }
    // The first waits a moment, for the ones asked along with it.
    const at: { now: Promise<unknown>; next: Promise<Seen> | null } = { now: new Promise((r) => setTimeout(r, 5)), next: null };
    reading.set(key, at);
    return (at.next = at.now.then(() => begin(key, q, from)));
  };
  const begin = (key: string, q: Look, from: Speaker): Promise<Seen> => {
    const seen = readOnce(q, from);
    const at: { now: Promise<unknown>; next: Promise<Seen> | null } = { now: Promise.resolve(), next: null };
    const done = () => {
      if (!at.next && reading.get(key) === at) reading.delete(key);
    };
    at.now = seen.then(done, done);
    reading.set(key, at);
    return seen;
  };
  const readOnce = async (q: Look, from: Speaker): Promise<Seen> => {
    const at = plainAddress(q.at ?? "");
    const { space, kind: atKind } = partsOfAddress(at);
    let thing: Draft;
    let groups: [{ id: string; many: string }, Draft[]][] = [];
    const wanted = (id: string) => !q.kind || q.kind === id;
    const path: Seen["path"] = at ? [{ as: "in", to: "", name: "Everything" }] : [];
    if (space === "~") ({ thing, groups } = await describe(from, q));
    else if (!at) {
      const ps = await products(from);
      const memo: Ctx["memo"] = new Map();
      const cs = ps.map((p) => context(from, p.id, memo));
      const many = <T>(each: (c: Ctx, i: number) => Promise<T[]>) => Promise.all(cs.map((c, i) => each(c, i).catch(lost<T[]>(() => [])))).then((x) => x.flat());
      const waitsAll = async (k: Kind) => inOrder(gtm, [...(from.reads === null ? await asked(context(from, "~")) : []), ...(await many((c) => k.list(c)))]);
      if (q.kind && q.kind !== "product") {
        const k = MORNING.find((m) => m.id === q.kind) ?? kindOf(q.kind);
        if (!k) throw new GtmError(`There's no kind called ${q.kind}. There's product, ${kindsHere([...MORNING, ...kinds])}.`, 404, "not_found");
        const byDay = (a: Draft, b: Draft) => ((b.day ?? "") < (a.day ?? "") ? -1 : (b.day ?? "") > (a.day ?? "") ? 1 : 0);
        // Each in the order it's read in: what waits by what it costs, the rest newest first.
        const all = k.id === "waiting" ? await waitsAll(k) : MORNING.includes(k) ? across(k.id, await many((c) => k.list(c))) : k.id === "next" ? oneNext(await many((c) => k.list(c))) : (await many((c) => k.list(c))).sort(byDay);
        groups = [[k, all]];
        thing = { at: "", kind: "everything", name: "Everything", says: ps.length ? `${ps.length} products.` : "No product here yet.", can: [canDo("start"), canDo("pack")] };
      } else {
        // The morning, in the order a person takes it: what needs them, what was done, what happened, how they're doing.
        const wait = q.kind ? undefined : kindOf("waiting");
        const [here, waits, rest, runs] = await Promise.all([
          Promise.all(cs.map((c, i) => productThing(c, addressOf(c.product)).catch(lost(() => unreadable(c.product, ps[i]?.name))))),
          wait ? waitsAll(wait) : [],
          wait ? Promise.all(MORNING.map(async (k): Promise<[Kind, Draft[]]> => [k, across(k.id, await many((c) => k.list(c)))])) : [],
          wait ? many(async (c, i) => [await running(c, ps[i]?.name ?? c.product)]) : [],
        ]);
        // What fell first, then what rose, then the steady ones.
        const rank = (d: Draft) => ({ bad: 0, good: 1, quiet: 2, wait: 3 })[d.state?.tone ?? "wait"];
        const byTone = here.sort((a, b) => rank(a) - rank(b));
        groups = [...(wait ? [[wait, waits] as [Kind, Draft[]], ...rest] : []), [{ id: "product", many: "Products" }, byTone]];
        const moved = byTone.filter((d) => d.state?.id === "fell" || d.state?.id === "rose");
        // Calm is only claimed where numbers were read, and said only when nothing waits.
        const calm = byTone.some((d) => d.series?.length) ? "Nothing broke." : "";
        const health = moved.length ? moved.slice(0, 2).map((d) => `${d.name}: ${d.says}`).join(" ") : calm;
        const yes = waits.filter((d) => d.waits).length;
        // What's finished some other way is listed, and nothing is stuck on it.
        const post = waits.filter((d) => d.state?.id === "post").length;
        const need = [yes ? `${yes} ${yes === 1 ? "needs" : "need"} your yes.` : "", post ? `${post} to post.` : ""].filter(Boolean).join(" ") || "Nothing needs you.";
        const lines = runs.flatMap((r) => r.lines);
        // With nothing set to happen by itself, the first thing to do is say what should.
        const first = ps[0];
        const idle = first !== undefined && wait !== undefined && !runs.some((r) => r.flows);
        thing = {
          at: "", kind: "everything", name: "Everything",
          // What broke is said beside what needs them; that all's calm, only when nothing does.
          says: ps.length ? (wait ? ((yes || post) && !moved.length ? need : [need, health].filter(Boolean).join(" ")) : health || "No numbers yet.") : "No product here yet.",
          more: [...(idle ? ["Nothing happens by itself yet."] : []), ...lines.slice(0, 5), ...(lines.length > 5 ? [`And ${lines.length - 5} more running.`] : [])],
          ...(idle && first ? { links: [{ as: "say what should happen", to: addressOf(first.id), name: first.name }] } : {}),
          can: [canDo("start"), canDo("pack")],
        };
      }
    } else {
      const f = await find(from, at);
      thing = f.thing;
      if (atKind) path.push({ as: "in", to: addressOf(space), name: (await products(from)).find((p) => p.id === space)?.name ?? space });
      if (!f.kind) {
        const shown = kinds.filter((k) => wanted(k.id) && (q.kind === k.id || !k.asked));
        if (!shown.length) throw new GtmError(`There's no kind called ${q.kind ?? ""}. There's ${kindsHere(kinds)}.`, 404, "not_found");
        groups = await Promise.all(shown.map(async (k): Promise<[Kind, Draft[]]> => [k, await k.list(f.c, q)]));
      } else if (f.kind.id === "workspace" || f.kind.id === "surface") {
        const d = f.thing.data as unknown as { surfaces?: Surface[] } & Surface;
        return laid(f.thing, path, await surfaced(from, space, f.kind.id === "surface" ? [d] : (d.surfaces ?? [])), q);
      } else if (f.kind.inside) groups = (await f.kind.inside(f.c, f.id)).filter((g) => wanted(g.kind)).map((g) => [kindOf(g.kind) ?? { id: g.kind, many: g.kind }, g.things]);
      if (f.kind && f.kind.id !== "said") {
        const about = (await said.about(at)).filter((k) => seesSaid(from.people, space, k));
        // A goal can have hundreds of things done for it, so the latest come first.
        if (f.kind.id === "goal") about.reverse();
        const [packs, settled] = await Promise.all([said.packs(), said.settledBy(about.map((k) => k.seq))]);
        if (wanted("said")) groups.push([{ id: "said", many: "What was said about it" }, await Promise.all(about.map((k) => saidThing(f.c, k, packs, settled)))]);
      }
    }
    const filtering = Boolean(q.kind || q.text || q.where || q.order);
    const limit = q.limit ?? (q.kind ? 50 : 8);
    if (q.after && !q.kind) throw new GtmError("Say which kind the next page is of.", 400, "invalid");
    const out = groups.flatMap(([k, ds]): Group[] => {
      const kind = kinds.find((x) => x === k);
      const kept = narrow(ds, q, kind);
      if (!kept.length && !filtering) return [];
      const page = pageOf(kept, q.after, limit);
      const { more } = page;
      const things = kind?.light ? page.things.map(kind.light) : page.things;
      return [{ kind: k.id, label: k.many, total: kept.length, things: things.map(versioned).map((t) => (q.brief || !q.kind ? { ...brief(t), ...((k.id === "happened" || k.id === "sent" || k.id === "unpaid" || t.state?.id === "post") && !q.brief && t.can ? { can: t.can } : {}), ...(t.waits && !q.brief ? { waits: t.waits, ...(t.more ? { more: t.more } : {}) } : {}), ...(t.kind === "product" && !q.brief && t.series ? { series: t.series } : {}) } : t)), more }];
    });
    const t = versioned(thing);
    return { protocol: PROTOCOL, thing: q.brief ? brief(t) : t, path, groups: out, version: hash([t.version, out.map((g) => [g.kind, g.total, g.things.map((x) => [x.at, x.version])])]) };
  };

  // A workspace's answer keeps what its surfaces draw (numbers, days, steps, what waits), and leaves out
  // what can be done to each thing until one is looked at.
  const laid = (thing: Draft, path: Seen["path"], groups: Shown[], q: Look): Seen => {
    // What each comes to, and what may not be missed, so nobody has to read all of it to know.
    const surfaces = thing.kind === "workspace" ? ((thing.data?.surfaces ?? []) as Surface[]) : [];
    const told = surfaces.flatMap((s) => ((g) => (g ? [{ surface: s, brief: briefOf(s, g[4], g[2], today(), g[3]) }] : []))(groups.find(([k]) => k.id === s.id)));
    const glance = glanceOf(told);
    const t = versioned(
      surfaces.length
        ? {
            ...thing,
            more: told.map(({ surface: s, brief: b }) => `${s.name}: ${b.says}${b.must.length ? ` ${b.must.slice(0, 5).map((m) => `${WHY[m.why]}: ${m.says}.`).join(" ")}` : ""} [${addressOf(partsOfAddress(thing.at).space, "surface", `${partsOfAddress(thing.at).id}.${s.id}`)}]`),
            values: [...(thing.values ?? []), { id: "working", label: "Agents working", value: glance.working }, { id: "waiting", label: "Waiting on you", value: glance.yes }, { id: "failed", label: "Failed", value: glance.failed }],
          }
        : thing,
    );
    const briefs = new Map(told.map((x) => [x.surface.id, x.brief]));
    const out = groups.map(([k, ds, total, says]): Group => {
      const sum = briefs.get(k.id);
      const { things, more } = pageOf(ds, undefined, 200);
      return { kind: k.id, label: k.many, total, ...(says ? { says } : {}), ...(sum ? { brief: sum } : {}), things: things.map(versioned).map((x) => (q.brief ? brief(x) : (({ can, ...rest }) => (x.waits || x.kind === "work" ? { ...rest, ...(can ? { can } : {}) } : rest))(x))), more };
    });
    return { protocol: PROTOCOL, thing: q.brief ? brief(t) : t, path, groups: out, version: hash([t.version, out.map((g) => [g.kind, g.total, g.brief, g.things.map((x) => [x.at, x.version])])]) };
  };

  // What an agent or a program was given is kept with who and when (docs/adr/0048). Told only that nothing
  // changed, they were given nothing.
  const look = async (q: Look, from: Speaker, signal?: AbortSignal): Promise<Seen> => {
    const s = await seen(q, from, signal);
    if (from.who.is !== "person" && s.thing) await said.looked(from, s.thing.at, q.kind ?? "");
    return s;
  };
  const seen = async (q: Look, from: Speaker, signal?: AbortSignal): Promise<Seen> => {
    if (!q.unless) return once(q, from);
    const end = Date.now() + (q.wait ?? 0) * 1000;
    let wake: () => void = () => undefined;
    const at = { changed: false };
    // Listening starts before the first read, so a change between the two isn't missed.
    const stop = q.wait ? await gtm.store.changes(() => ((at.changed = true), wake())) : async () => undefined;
    try {
      for (;;) {
        at.changed = false;
        const s = await once(q, from);
        const left = end - Date.now();
        if (s.version !== q.unless) return s;
        if (left <= 0 || signal?.aborted) return { ...s, thing: null, groups: [], path: [] };
        // The .tract file and git change without the store saying so: looked at again every few seconds.
        if (!at.changed) await new Promise<void>((r) => { const t = setTimeout(r, Math.min(left, 4000)); wake = () => (clearTimeout(t), setTimeout(r, 40)); signal?.addEventListener("abort", () => (clearTimeout(t), r()), { once: true }); });
      }
    } finally {
      await stop();
    }
  };

  // ---- say

  const pageIn = (space: string, at: string | undefined) => {
    if (at === undefined) return;
    plainAddress(at);
    if (/\s/.test(at) || !at.includes("/") && at !== space) throw new No("invalid", `“${at.slice(0, 80)}” isn't an address, like ${addressOf(space, "page", "/prices")}. Leave \`about\` out if there's none: who said something goes in \`who\`, and why it matters in \`note\`, both inside \`words\`.`);
    if (partsOfAddress(at).space !== space) throw new No("invalid", `${at} isn't in ${space}. An address starts with its product: ${addressOf(space, "page", at.startsWith("/") ? at : "/prices")}`);
  };
  const finish = async (seq: number, how: () => Promise<{ state: "done" | "approved"; says: string }>): Promise<string> => {
    try {
      const r = await how();
      await said.became(seq, r.state, r.says);
      return r.says;
    } catch (e) {
      await said.became(seq, "failed", (e as Error).message);
      throw new No("failed", (e as Error).message);
    }
  };

  type Wanted = Extract<Statement, { is: "want" }>;
  type Asker = Pick<Speaker, "key" | "who" | "publicKey" | "people" | "reads">;
  const doingOf = (s: Wanted, from: Asker): Doing => ({ gtm, runner: runner(), space: s.space, on: s.on ?? null, by: from.who, why: s.why ?? "", key: from.key, reads: from.reads, person: from.who.is === "person" && from.publicKey !== "", people: allows(from.people, s.space), sees: from.people });
  // What a yes starts: Tract's own act is done here; a pack's is its maker's to do.
  const carryOut = (seq: number, s: Wanted, from: Asker, input: Record<string, unknown>): Promise<string> =>
    finish(seq, async () => {
      const own = actOf(s.act);
      if (own) return { state: "done", says: await own.run(input, doingOf(s, from)) };
      return { state: "approved", says: `Yes. ${(await said.packs()).find((x) => x.pack.acts?.some((a) => a.id === s.act))?.pack.name ?? "Its pack"} can go ahead.` };
    });

  const answer = async (s: Extract<Statement, { is: "answer" }>, from: Speaker): Promise<Receipt | (() => Promise<Receipt>)> => {
    if (from.who.is !== "person" || !from.publicKey) throw new No("not_allowed", "Only a person can answer. Give them the address of what's waiting; any client they've signed in to can show it to them.");
    if (!(await verifyAnswer(from.publicKey, s))) throw new No("not_allowed", "The signature doesn't match this answer and the key it came with.");
    const p = partsOfAddress(s.to);
    pageIn(s.space, s.to);
    // A pack is nobody's product: whoever answers has to speak for all of them.
    if (s.space === "~" && from.speaks !== null) throw new No("not_allowed", "That's for every product here, and you speak for only some.");
    const c = s.space === "~" ? context(from, "~") : await inSpace(from, s.space);
    const stale = (now: Draft): Receipt => ({ id: s.id, was: "stale", now: versioned(now), says: "It has changed since you read it. Read it again, then answer." });
    if (p.kind === "waiting") {
      const w = await waitingItem(c, p.id, port);
      if (!w) throw new No("already_answered", "It isn't waiting any more.");
      if (!w.settle || !w.thing.waits) throw new No("not_allowed", "This one has no yes or no. Look at it for what finishes it.");
      if (w.thing.waits.digest !== s.digest) return stale(w.thing);
      if (!s.yes && !w.settle.no) throw new No("not_allowed", "There's no no to this one: change what it says, or leave it waiting.");
      const { seq } = await said.keep(from, s, today());
      try {
        return { id: s.id, was: "done", at: saidAt(s.space, seq), says: await (s.yes ? w.settle.yes() : (w.settle.no ?? w.settle.yes)()) };
      } catch (e) {
        throw new No("failed", (e as Error).message);
      }
    }
    const n = p.kind === "said" ? seqOf(p.id) : null;
    const k = n ? await said.one(s.space, n) : null;
    if (k?.s.is !== "want" || (await said.unsaid(saidAt(s.space, k.seq)))) throw new No("not_found", "Nothing waits there.");
    const want = k.s;
    const packs = await said.packs();
    const plan = planOf(s.space, k, packs);
    if (!plan) throw new No("not_found", "Nothing waits there.");
    if ((await digestOf(plan)) !== s.digest) return stale(await saidThing(c, k, packs, new Map()));
    const own = actOf(want.act);
    const g = packs.find((x) => x.pack.acts?.some((a) => a.id === want.act));
    if (!own && !g && s.yes) throw new No("not_allowed", "The pack it belongs to is gone.");
    if (!(await said.settle(k.seq, { yes: s.yes, by: from.who.name, digest: s.digest, state: s.yes ? "started" : "no" }))) throw new No("already_answered", "Someone already answered this.");
    const { seq } = await said.keep(from, s, today());
    if (!s.yes) return { id: s.id, was: "done", at: saidAt(s.space, seq), says: "Said no. Nothing was done." };
    // It's done as whoever asked: the yes gives it no key and no more sight of people.
    const done = async (): Promise<Receipt> => ({ id: s.id, was: "done", at: saidAt(s.space, seq), says: await carryOut(k.seq, want, { key: k.key, who: k.by, publicKey: "", people: [], reads: [] }, want.input ?? {}) });
    return own?.reaches ? done : done();
  };

  const sayOne = async (raw: unknown, from: Speaker): Promise<Receipt> => {
    const given = z.object({ id: z.string() }).safeParse(raw);
    const id = given.success ? given.data.id : "";
    try {
      const why = unfit(raw);
      if (why) throw new No("invalid", why);
      const r = StatementIn.safeParse(raw);
      if (!r.success) throw new No("invalid", issues(r.error));
      const s = r.data;
      // What's asked for in "~": what has no product of its own yet, or is about all of them.
      const forPack = s.space === "~";
      if (forPack && s.is !== "want" && s.is !== "answer" && s.is !== "unsay") throw new No("invalid", "Only something for every business is asked for in ~.");
      if (!allows(from.speaks, s.space)) {
        // A made-up name is told apart from a real one only to whoever may see which are real.
        const real = forPack || (await products(from)).some((p) => p.id === s.space);
        const mine = from.speaks?.length ? ` \`space\` is a product's id, and yours is ${[...new Set(from.speaks)].join(" or ")}.` : "";
        throw real ? new No("not_allowed", `You can read ${s.space}, not speak in it.${mine}`) : new No("not_found", `There's no product called ${s.space.slice(0, 100)} here.${mine}`);
      }
      if (!forPack) await inSpace(from, s.space);
      // Sent again: it was already taken, whatever has happened to what it was about since.
      const before = await said.had(from, s);
      if (before) return { id: s.id, was: "had", at: saidAt(s.space, before) };
      if (s.is === "answer")
      {
        const r = await turn(async () => {
          // The same answer may have been taken while this one stood in line.
          const taken = await said.had(from, s);
          return taken ? ({ id: s.id, was: "had", at: saidAt(s.space, taken) } satisfies Receipt) : answer(s, from);
        });
        return typeof r === "function" ? await r() : r;
      }
      let doing: { seq: number; g: GrantedPack } | null = null;
      let undone: string | null = null;
      let input: Record<string, unknown> = {};
      switch (s.is) {
        case "saw":
          if ([s.numbers, s.words, s.event, s.payments].filter(Boolean).length !== 1) throw new No("invalid", "Say `numbers`, `words`, an `event` or `payments`: one of the four in each statement.");
          for (const p of s.payments ?? []) {
            if (p.day !== undefined && p.day > today()) throw new No("invalid", `${p.day} hasn't happened yet.`);
            if ([p.id, p.refund, p.who].some((v) => v !== undefined && EMAIL.test(v))) throw new No("invalid", "Leave email addresses out. Use the tool's own id, and the name it gives them.");
          }
          for (const n of s.numbers ?? []) {
            pageIn(s.space, n.about);
            if (n.about !== undefined && pathOfPage(n.about) === null) throw new No("invalid", `A number is about a page: ${addressOf(s.space, "page", "/prices")}. Leave \`about\` out for the whole site.`);
            if (n.day > today()) throw new No("invalid", `${n.day} hasn't happened yet.`);
          }
          pageIn(s.space, s.words?.about);
          if (s.words && [s.words.who, s.words.note].some((v) => v !== undefined && EMAIL.test(v))) throw new No("invalid", "Leave email addresses out of `who` and `note`. Use the name the page gives them.");
          if (s.event) {
            const e = s.event;
            // Money, numbers and finds come with their own proof, so an event can't claim to be one.
            if (isTracts(e.sort)) throw new No("invalid", `"${e.sort}" has its own way in. ${isResult(e.sort) ? `File it as a result: {"is": "want", "act": "result", "input": {"kind": "${e.sort}", "ref": "<the copy or person it came from>", "value": <the amount or how many>, "on": "<the day>", "source": "<the tool that shows it>"}}, with "currency" for money. To only keep what an export shows, with each one's id, say \`payments\`.` : isClock(e.sort) ? "The clock starts those by itself." : e.sort === "found" ? "Add the person as a find, with their words and where they said them." : "Say the `numbers`, and what broke is worked out from them."}`);
            pageIn(s.space, e.about);
            if (e.day !== undefined && e.day > today()) throw new No("invalid", `${e.day} hasn't happened yet.`);
            if ([e.says, e.who, e.key, ...Object.values(e.facts ?? {})].some((v) => typeof v === "string" && EMAIL.test(v))) throw new No("invalid", "Leave email addresses out. Use the source's own id for them.");
          }
          break;
        case "did": {
          if (s.day > today()) throw new No("invalid", `${s.day} hasn't happened yet. Say it once it's done.`);
          for (const a of s.about ?? []) pageIn(s.space, a);
          if (s.for === undefined) {
            if (s.failed || s.spent !== undefined) throw new No("invalid", "`failed` and `spent` go with `for`, the address of something asked for that you carried out. For anything else leave them out and put it in `says`: \"Spent $40 on an ad.\"");
            break;
          }
          pageIn(s.space, s.for);
          const seq = seqOf(partsOfAddress(s.for).id);
          const w = seq ? await said.one(s.space, seq) : null;
          if (!seq || w?.s.is !== "want") throw new No("not_found", "`for` has to be the address of something wanted.");
          const act = w.s.act;
          if (s.spent !== undefined && w.s.spends === undefined) throw new No("invalid", "That wasn't asked for as something that spends money, so leave `spent` out.");
          const g = (await said.packs()).find((x) => x.pack.acts?.some((a) => a.id === act));
          if (!g || g.key !== from.key) throw new No("not_allowed", "Only whoever added that act can say it's done.");
          const st = (await said.settledBy([seq])).get(seq)?.state;
          if (st !== "approved" && st !== "done" && st !== "failed") throw new No("not_allowed", "Nobody has said yes to that yet.");
          doing = { seq, g };
          break;
        }
        case "think":
          pageIn(s.space, s.about);
          await find(from, s.about);
          break;
        case "want": {
          const g = (await said.packs()).find((x) => x.pack.acts?.some((a) => a.id === s.act));
          const top = TOP.has(s.act);
          if (top && !forPack) throw new No("invalid", 'This is for everything here, not one product: ask in the space "~".');
          if (forPack && !top && !EITHER.has(s.act)) throw new No("invalid", `Only ${[...TOP, ...EITHER].map((a) => `"${a}"`).join(", ")} are asked for in ~.`);
          if (forPack && from.speaks !== null) throw new No("not_allowed", "That's for every product here, and you speak for only some.");
          if (!actOf(s.act) && !g) throw new No("not_found", `Nothing here does ${s.act}. There's ${Object.keys(ACTS).join(", ")}${s.act.includes("/") ? ", and what added packs bring" : ""}.`);
          const ok = checkInput(s.act, g?.pack.acts?.find((a) => a.id === s.act)?.input, s.input);
          if ("why" in ok) throw new No("invalid", ok.why);
          input = ok.ok;
          const costs = g?.pack.acts?.find((a) => a.id === s.act)?.spends === true;
          if (costs && s.spends === undefined) throw new No("invalid", "This spends money. Say the most it may cost, in dollars, in `spends`.");
          if (!costs && s.spends !== undefined) throw new No("invalid", "This isn't something that spends money, so leave `spends` out. A pack says which of its acts do.");
          if (s.for !== undefined) {
            pageIn(s.space, s.for);
            if (partsOfAddress(s.for).kind !== "goal") throw new No("invalid", `\`for\` is the goal it's done for: ${addressOf(s.space, "goal", "…")}.`);
            await find(from, s.for);
          }
          if (s.on !== undefined) {
            pageIn(s.space, s.on);
            const on = versioned((await find(from, s.on)).thing);
            if (s.read !== undefined && s.read !== on.version) return { id: s.id, was: "stale", now: on, says: "It has changed since you read it. This is how it stands." };
          }
          await actOf(s.act)?.check?.(input, doingOf(s, from));
          break;
        }
        case "unsay": {
          pageIn(s.space, s.of);
          const p = partsOfAddress(s.of);
          const n = p.kind === "said" ? seqOf(p.id) : null;
          const k = n ? await said.one(s.space, n) : null;
          if (!k) throw new No("not_found", "Nothing was said there.");
          if (k.key !== from.key) throw new No("not_allowed", "Only whoever said it can take it back.");
          if (k.s.is === "answer" || k.s.is === "unsay" || (await said.settledBy([k.seq])).get(k.seq)?.yes) throw new No("not_allowed", "It has been acted on, so it can't be taken back. Say what should happen instead.");
          if (k.s.is === "did" && k.s.for) undone = plainAddress(k.s.for);
          break;
        }
      }
      // Whoever said it may already be here, however they were kept: then this joins them, and it's said.
      const theirs = s.is === "saw" && (s.words?.who ?? s.event?.who) && allows(from.people, s.space) ? await someonesIn(gtm, s.space) : [];
      const { seq, had } = await said.keep(from, s, today());
      const at = saidAt(s.space, seq);
      const joined = theirs.length && !had ? joins(s.space, theirs, { seq, key: from.key, by: from.who, day: today(), at: "", s }) : "";
      if (doing && s.is === "did") await said.became(doing.seq, s.failed ? "failed" : "done", s.says);
      // Taken back, it stands as whatever was last said of it, or as still to do.
      if (undone) {
        const last = (await said.about(undone)).filter((k) => k.s.is === "did").at(-1)?.s;
        const want = seqOf(partsOfAddress(undone).id);
        if (want) await (last?.is === "did" ? said.became(want, last.failed ? "failed" : "done", last.says) : said.became(want, "approved", ""));
      }
      if (s.is === "want" && !had) {
        // Why a goal it was done for didn't cover it, when there is one.
        let why = "";
        const goal = s.act === ROUND ? s.on : s.for;
        // Nothing to ask about, or a person already said yes to this much of it.
        const now = await turn(async (): Promise<Receipt | (() => Promise<Receipt>) | null> => {
          const free = needsOf(s.act, input) === "nothing";
          // Counted and used up in one go: another Tract on this computer can be asking under the same yes.
          const ahead = await gtm.store.tx(async () => {
            const under = free || goal === undefined ? null : await goalFor(gtm, s.space, plainAddress(goal), s.act, s.spends ?? 0, today());
            if (under && "why" in under) why = under.why;
            const covered = under && "seq" in under ? { by: under.by, mark: goalMark(under.seq) } : null;
            const standing = free || covered ? null : await standingFor(said, from, s.space, s.act, input, today(), async () => (await gtm.truth.list()).map((p) => p.id));
            const a = covered ?? (standing && { by: standing.by, mark: markOf(standing.seq) });
            if (!free && !a) return undefined;
            return (await said.settle(seq, { yes: true, by: a?.by ?? from.who.name, digest: a?.mark ?? "", state: "started" })) ? a : undefined;
          });
          if (ahead === undefined) return null;
          const done = async (): Promise<Receipt> => {
            const says = await carryOut(seq, s, from, input);
            return { id: s.id, was: "done", at, says: ahead ? `${says} ${ahead.by === "You" ? "You" : ahead.by} allowed it ahead.` : says };
          };
          return actOf(s.act)?.reaches ? done : done();
        });
        if (now) return typeof now === "function" ? await now() : now;
        const k = await said.one(s.space, seq);
        const plan = k ? planOf(s.space, k, await said.packs()) : null;
        if (plan) return { id: s.id, was: "waiting", at, plan, digest: await digestOf(plan), ...(why ? { says: why } : {}) };
      }
      return had ? { id: s.id, was: "had", at } : { id: s.id, was: "kept", at, ...(joined ? { says: joined } : {}) };
    } catch (e) {
      if (e instanceof No) return { id, was: "refused", code: e.code, says: e.message };
      if (e instanceof GtmError) return { id, was: "refused", code: REFUSED.has(e.code) ? (e.code as Refusal) : e.status === 404 ? "not_found" : "invalid", says: e.message };
      throw e;
    }
  };
  // One at a time and in order, so a statement can rest on the one before it.
  const say = async (statements: unknown[], from: Speaker): Promise<Receipt[]> => {
    const out: Receipt[] = [];
    for (const s of statements) out.push(await sayOne(s, from));
    return out;
  };
  return { look, say };
};
