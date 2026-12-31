// Authority (docs/adr/0052): what may be done without asking, given once by a person. One model over the
// yes given ahead and the goal handed over, which are read into it as they were said. Every limit is
// checked in the transaction that uses it, and every action under it leaves a receipt.

import { createHash } from "node:crypto";
import { z } from "zod";
import type { Gtm } from "../app.ts";
import { atWeekend, covers, inHours, mentioned, narrowest, OUTSIDE, reachOf, recipientsIn, sameWords, type Action, type Authority, type Mapping, type Reach } from "../core/authority.ts";
import { claimsUsed, unfilled } from "../core/claimtext.ts";
import { fullDay, localDay, realDay, shortDay } from "../core/dates.ts";
import { channelRecord } from "../core/distribution.ts";
import { money } from "../core/ideas.ts";
import { atMs } from "../core/outcomes.ts";
import { addressOf, partsOfAddress } from "../protocol/client.ts";
import { canonical } from "../protocol/sign.ts";
import type { Address, State, Value } from "../protocol/types.ts";
import { GtmError } from "../shared/errors.ts";
import { num, str, type Row } from "../shared/sql.ts";
import { ACTS, actOf, canDo, needsOf, type Act, type Doing } from "./acts.ts";
import { connected, type Connected } from "./capabilities.ts";
import { callOff, costOf, goalFor, goalMark, MAY } from "./handover.ts";
import type { Ctx, Draft, Kind } from "./kinds.ts";
import { allows, noAddresses, packActWords, saidAt, type GrantedPack, type Kept, type Settled } from "./said.ts";

type Want = Kept & { s: Extract<Kept["s"], { is: "want" }> };
const HOURS = { day: 24, week: 24 * 7 } as const;
const DAY_MS = 86_400_000;
// A call that was started and never heard of again, this long after, has an unknown result.
const LOST_MS = 5 * 60_000;
// The mark a yes leaves on what it covered. A yes given ahead keeps its old one, so what it already used counts.
export const markOf = (a: Pick<Authority, "seq" | "form">): string => (a.form === "allow" ? `standing:${a.seq}` : a.form === "hand-over" ? goalMark(a.seq) : `authority:${a.seq}`);
const hash = (v: unknown): string => createHash("sha256").update(typeof v === "string" ? v : canonical(v)).digest("base64url").slice(0, 32);
const stamp = (ms: number): string => new Date(ms).toISOString().slice(0, 19).replace("T", " ");
// What ends or narrows: a never doesn't stop these.
const ENDING = new Set(["revoke", "stop-allowing", "take-back", "leave-alone", "disconnect", "stop", "stop-fork"]);

// ---- what's asked for

// One line, and nothing that reorders it: what's written here can't pose as a line of the plan a person reads.
const ONE_LINE = /^[^\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]*$/u;
const Line = (max: number) => z.string().trim().min(1).max(max).regex(ONE_LINE, "One line, please.");
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a day is YYYY-MM-DD").refine(realDay, "not a real day");
const Clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$|^24:00$/, "a time like 09:00");
export const AuthorityIn = z
  .strictObject({
    do: z.array(z.string().trim().min(1).max(160)).max(40).optional().describe("Acts of Tract's or a pack's it covers"),
    use: z.array(z.strictObject({ capability: Line(60), tool: Line(300).optional().describe("Left out, every tool of it") })).max(40).optional().describe("Connected tools it may use outside Tract"),
    channels: z.array(Line(40).toLowerCase()).max(20).optional().describe('Only on these channels, like "email", by what each tool was declared to reach'),
    only: z.record(Line(60), z.string().max(300).regex(ONE_LINE, "One line, please.")).optional().describe("Only when these parts of the ask are exactly this"),
    agents: z.array(Line(60)).min(1).max(20).optional().describe("Only these agents, by the names they give. Left out, any"),
    in: z.array(z.string().min(1).max(100)).min(1).max(200).optional().describe('Which businesses, when asked in "~". Left out, all of them'),
    times: z.number().int().min(1).max(10_000).optional().describe("How many times"),
    per: z.enum(["day", "week"]).default("day").describe("In any 24 hours, or any 7 days"),
    spend: z.number().min(0).max(1_000_000).optional().describe("The most it may cost in all, in dollars"),
    spend_a_day: z.number().min(0).max(1_000_000).optional().describe("The most in any 24 hours"),
    hours: z.strictObject({ from: Clock, to: Clock }).optional().describe("Only between these times, on this computer's clock"),
    weekdays: z.literal(true).optional().describe("Only Monday to Friday, on this computer's clock"),
    apart: z.number().int().min(1).max(365).optional().describe("One message to a person in so many days, across every business"),
    rules: z.array(Line(300)).max(20).default([]).describe("Rules in words. No machine checks them"),
    never: z.literal(true).optional().describe("Forbid this instead: it wins over every yes"),
    until: Day.describe("The last day it holds"),
  })
  .refine((a) => a.never === true || Boolean(a.do?.length || a.use?.length || a.channels?.length), "Say what it covers: `do`, `use` or `channels`");
export type AuthorityInput = z.infer<typeof AuthorityIn>;

// ---- every authority there is, as it was said

const ACTS_READ = ["authorize", "allow", "stop-allowing", "hand-over", "take-back", "revoke"];
export interface Held extends Authority {
  // Taken back, stopped, revoked or replaced.
  ended: boolean;
  // A later yes to the same thing took its place.
  replaced: boolean;
  // Ended by an agent: when. Until a person says otherwise, what it covered waits for them.
  held: number | null;
  goal: Address | null;
}
const spaces = async (gtm: Gtm): Promise<string[]> => ["~", ...(await gtm.truth.list()).map((p) => p.id)];
const answered = async (gtm: Gtm, acts: string[]): Promise<{ k: Want; s: Settled }[]> => {
  const all = (await Promise.all((await spaces(gtm)).map((p) => gtm.statements.wants(p, acts)))).flat() as Want[];
  if (!all.length) return [];
  const settled = await gtm.statements.settledBy(all.map((k) => k.seq));
  return all.flatMap((k) => { const s = settled.get(k.seq); return s?.yes && s.state === "done" ? [{ k, s }] : []; }).sort((a, b) => a.s.order - b.s.order);
};

export const authorities = async (gtm: Gtm): Promise<Held[]> => {
  const yeses = await answered(gtm, ACTS_READ);
  // Anyone may end one. Only a person's ending lets something wider cover the same things.
  const ending = (mine: { k: Want; s: Settled }[]) => ({ ended: mine.length > 0, held: mine.length && !mine.some((y) => y.k.by.is === "person") ? Math.max(...mine.map((y) => y.s.order)) : null });
  return yeses.flatMap(({ k, s }): Held[] => {
    const space = k.s.space;
    const none = { seq: k.seq, order: s.order, by: s.by, at: s.at, space, key: null, agents: null, tools: [], channels: [], only: {}, never: false, spend: null, spendADay: null, times: null, per: "day" as const, hours: null, apart: null, words: [], goal: null, replaced: false, ended: false, held: null };
    const revokes = yeses.filter((y) => y.k.s.act === "revoke" && Number(y.k.s.input?.authority) === k.seq);
    const i = k.s.input ?? {};
    if (k.s.act === "allow") {
      const a = z.object({ act: z.string(), times: z.number(), per: z.enum(["day", "week"]), until: z.string(), only: z.record(z.string(), z.string()).optional() }).safeParse(i);
      if (!a.success) return [];
      const later = yeses.filter((y) => y.k.s.space === space && y.k.s.input?.act === a.data.act && y.s.order > s.order);
      const ends = ending([...revokes, ...later.filter((y) => y.k.s.act === "stop-allowing")]);
      // A later yes for the same asker and the same thing is the one that holds, for good.
      const replaced = later.some((y) => y.k.s.act === "allow" && (y.k.by.is === "agent") === (k.by.is === "agent") && (k.by.is !== "agent" || y.k.key === k.key) && canonical(y.k.s.input?.only ?? {}) === canonical(a.data.only ?? {}));
      // One given before what's connected had to be named covers nothing: `covers` wants both.
      return [{ ...none, form: "allow", key: k.by.is === "agent" ? k.key : null, where: [space], acts: [a.data.act], only: a.data.only ?? {}, times: a.data.times, per: a.data.per, until: a.data.until, ...ends, replaced, ended: ends.ended || replaced }];
    }
    if (k.s.act === "hand-over") {
      const h = z.object({ spend: z.number(), until: z.string(), may: z.array(z.string()), a_day: z.number().default(10), rules: z.string().default("") }).safeParse(i);
      if (!h.success) return [];
      const goal = k.s.on ?? null;
      const later = yeses.filter((y) => y.k.s.space === space && y.k.s.on === goal && y.s.order > s.order);
      const ends = ending([...revokes, ...later.filter((y) => y.k.s.act === "take-back")]);
      const replaced = later.some((y) => y.k.s.act === "hand-over");
      return [{ ...none, form: "hand-over", where: [space], goal, acts: h.data.may, spend: h.data.spend, times: h.data.a_day, words: h.data.rules ? [h.data.rules] : [], until: h.data.until, ...ends, replaced, ended: ends.ended || replaced }];
    }
    if (k.s.act !== "authorize") return [];
    const a = AuthorityIn.safeParse(i);
    if (!a.success) return [];
    const d = a.data;
    return [{ ...none, form: "authority", agents: d.agents ?? null, where: space === "~" ? (d.in ?? null) : [space], acts: d.do ?? [], tools: d.use ?? [], channels: (d.channels ?? []).map((c) => c.toLowerCase()), only: d.only ?? {}, never: d.never === true, spend: d.spend ?? null, spendADay: d.spend_a_day ?? null, times: d.times ?? null, per: d.per, hours: d.hours ?? null, ...(d.weekdays ? { weekdays: true } : {}), apart: d.apart ?? null, words: d.rules, until: d.until, ...ending(revokes) }];
  });
};

// Who asked to be left alone, everywhere: the latest word about each.
export const leftAlone = async (gtm: Gtm): Promise<Set<string>> => {
  const out = new Set<string>();
  for (const { k } of await answered(gtm, ["leave-alone", "contact-again"])) {
    for (const who of recipientsIn(typeof k.s.input?.who === "string" ? k.s.input.who : "").to) {
      if (k.s.act === "leave-alone") out.add(who);
      else out.delete(who);
    }
  }
  return out;
};

// ---- receipts

export type ReceiptState = "reserved" | "done" | "failed" | "unknown";
export interface Receipted {
  n: number;
  space: string;
  want: number;
  authority: string;
  act: string;
  capability: string;
  tool: string;
  channel: string;
  to: string[];
  dollars: number;
  state: ReceiptState;
  says: string;
  undo: string;
  by: string;
  at: string;
}
const toReceipt = (r: Row, now = Date.now()): Receipted => {
  const state = str(r.state) as ReceiptState;
  return { n: num(r.id), space: str(r.space), want: num(r.want), authority: str(r.authority), act: str(r.act), capability: str(r.capability), tool: str(r.tool), channel: str(r.channel), to: JSON.parse(str(r.recipients)) as string[], dollars: num(r.dollars), state: state === "reserved" && str(r.act) === OUTSIDE && now - atMs(str(r.at)) > LOST_MS ? "unknown" : state, says: str(r.says), undo: str(r.undo), by: str(r.by_name), at: str(r.at) };
};
export const receipts = async (gtm: Gtm, space: string, limit = 500): Promise<Receipted[]> => (await gtm.store.all("select * from env_receipts where space = ? order by id desc limit ?", space, limit)).map((r) => toReceipt(r));

// ---- what an ask would do

export interface Ask extends Action {
  spends: number;
  // What the tool was declared to reach, for an outside call.
  reach: Reach | null;
  map: Mapping | null;
}
export const askOf = async (gtm: Gtm, x: { space: string; act: string; input: Record<string, unknown>; key: string; by: string; spends?: number | undefined }): Promise<Ask> => {
  const base = { ...x, spends: x.spends ?? 0, reach: null, map: null };
  if (x.act !== OUTSIDE) return base;
  const capability = String(x.input.capability);
  const tool = String(x.input.tool);
  const map = (await connected(gtm)).get(capability)?.def.maps?.[tool] ?? null;
  const reach = map ? reachOf(map, (x.input.input ?? {}) as Record<string, unknown>) : null;
  return { ...base, capability, tool, channel: map?.channel.toLowerCase(), reach, map };
};

// Forbidden, or to someone who asked to be left alone: no yes given ahead or now gets past either.
export const forbidden = async (gtm: Gtm, a: Ask, today = localDay(), now = new Date()): Promise<string | null> => {
  if (ENDING.has(a.act)) return null;
  const no = (await authorities(gtm)).find((h) => h.never && !h.ended && h.until >= today && covers(h, a) && (!h.hours || inHours(h.hours, now)) && !(h.weekdays && atWeekend(now)));
  if (no) return `${no.by === "You" ? "You" : no.by} said never to this until ${shortDay(no.until)}. Only ending that changes it.`;
  if (a.act === OUTSIDE) {
    const left = await leftAlone(gtm);
    // Where the connection doesn't say who's reached, anyone named anywhere in it counts.
    const named = a.reach ? [...a.reach.to, ...a.reach.strays] : mentioned(a.input.input);
    const who = [...new Set(named.filter((t) => left.has(t)))];
    if (who.length) return `${who.join(", ")} asked to be left alone, so nothing goes to them.`;
  }
  return null;
};

// When the capability of that name was last connected or taken away, in the order things were answered.
const swapped = async (gtm: Gtm, id: string): Promise<number> => Math.max(0, ...(await answered(gtm, ["connect", "disconnect"])).flatMap(({ k, s }) => (k.s.input?.id === id ? [s.order] : [])));
// The same for a pack's act: put in again since, it may mean something else by it.
const repacked = async (gtm: Gtm, act: string): Promise<{ order: number; spends: boolean } | null> => {
  if (Object.hasOwn(ACTS, act)) return null;
  const g = (await gtm.statements.packs()).find((p) => p.pack.acts?.some((a) => a.id === act));
  if (!g) return null;
  return { order: (await gtm.statements.settledBy([g.want])).get(g.want)?.order ?? 0, spends: g.pack.acts?.some((a) => a.id === act && a.spends) === true };
};

// What has been spent under one mark, in all and in the last 24 hours. Tract's own work costs what it
// came to, and the most it could while it runs. An outside call whose result is unknown cost all of it.
const spentUnder = async (gtm: Gtm, mark: string, now: number): Promise<{ all: number; day: number }> => {
  const rows = (await gtm.store.all("select * from env_receipts where authority = ?", mark)).map((r) => toReceipt(r, now));
  let all = 0;
  let day = 0;
  for (const r of rows) {
    let cost = r.state === "failed" ? 0 : r.dollars;
    if (r.act !== OUTSIDE) {
      const k = await gtm.statements.one(r.space, r.want);
      const s = (await gtm.statements.settledBy([r.want])).get(r.want);
      if (k?.s.is === "want" && s) cost = await costOf(gtm, r.space, k as Want, s).then((i) => i.holds + i.spent);
    }
    all += cost;
    if (now - atMs(r.at) < DAY_MS) day += cost;
  }
  return { all: Math.round(all * 100) / 100, day: Math.round(day * 100) / 100 };
};

const costFor = (a: Ask): number | null => (a.act === OUTSIDE ? (a.reach?.cost ?? null) : a.spends ? a.spends : Object.hasOwn(MAY, a.act) ? (MAY[a.act]?.most ?? 0) : 0);

// A tool that doesn't say who it reaches can't be held to any rule about who, or on what channel.
const unchecked = async (gtm: Gtm, a: Ask, all: Held[], today: string): Promise<string | null> => {
  if (a.act !== OUTSIDE) return null;
  // Naming its channel or its cost says nothing about who hears it.
  if (!a.map?.to?.length && (await leftAlone(gtm)).size) return "Someone asked to be left alone, and this tool doesn't say who it reaches, so each call waits for you.";
  if (!a.map && all.some((h) => h.never && !h.ended && h.until >= today && h.channels.length)) return "A channel is forbidden, and this tool doesn't say which it uses, so each call waits for you.";
  return null;
};

// The rules about who's reached and what's said. Why it has to wait, or null.
const reachRules = async (gtm: Gtm, a: Ask, apart: number | null, now: number): Promise<string | null> => {
  const input = hash([a.capability, a.tool, a.input.input ?? {}]);
  const last = await gtm.store.one("select * from env_receipts where input_hash = ? order by id desc limit 1", input);
  if (last && toReceipt(last, now).state === "unknown") return "The last time exactly this was called, the answer was lost, so it may have happened. It isn't repeated without you.";
  const r = a.reach;
  if (apart !== null) {
    if (!r || !a.map?.to?.length) return "This authority limits how often one person hears from you, and this tool doesn't say who it reaches.";
    if (r.blind) return "Nobody could be read as the recipient.";
    if (r.unmapped.length) return `It sends ${r.unmapped.join(", ")}, which the connection doesn't describe, so who it reaches can't be checked.`;
  }
  if (!r) return null;
  if (a.map?.to?.length && r.blind) return "Nobody could be read as the recipient.";
  if (r.unclear.length) return `It can't be told for certain everyone “${r.unclear[0]?.slice(0, 120)}” reaches. Give each as one address or number.`;
  if (a.map?.to?.length && r.unmapped.length) return `It sends ${r.unmapped.join(", ")}, which the connection doesn't describe, so it could reach someone else too.`;
  const sent = "(state <> 'failed')";
  const overlap = "exists (select 1 from json_array_elements_text(recipients::json) t where t in (select json_array_elements_text(?::json)))";
  if (apart !== null && r.to.length && (await gtm.store.one(`select 1 as one from env_receipts where ${sent} and at >= ? and ${overlap} limit 1`, stamp(now - apart * DAY_MS), JSON.stringify(r.to)))) return `Someone here already heard from you in the last ${apart} days.`;
  if (r.content) {
    const words = hash(sameWords(r.content));
    const again = r.to.length
      ? await gtm.store.one(`select 1 as one from env_receipts where ${sent} and content_hash = ? and ${overlap} limit 1`, words, JSON.stringify(r.to))
      : await gtm.store.one(`select 1 as one from env_receipts where ${sent} and content_hash = ? and capability = ? and tool = ? limit 1`, words, a.capability ?? "", a.tool ?? "");
    if (again) return "These exact words already went there.";
    if (a.space !== "~") {
      const offer = await gtm.truth.offer(a.space).catch(() => null);
      if (!offer) return "The business's facts can't be read, so what it says can't be checked.";
      const claims = [...offer.claims, ...offer.held];
      const lost = claimsUsed(r.content, claims).filter((u) => u.status !== "verified");
      if (lost.length) return `It says “${claims.find((c) => c.id === lost[0]?.claimId)?.text ?? lost[0]?.claimId}”, and nothing proves that now.`;
      const holes = unfilled(r.content);
      if (holes.length) return `It still has ${holes.join(", ")} in it.`;
    }
  }
  return null;
};

export type Decision = { seq: number; by: string; mark: string } | { why: string } | null;
// Whether a yes already given covers this, or why none does. Read inside the transaction that uses it
// up (`reserve`), so two agents can't both have the last dollar or the last time.
export const decide = async (gtm: Gtm, a: Ask, goal: Address | undefined, today: string, now = new Date()): Promise<Decision> => {
  if (needsOf(a.act, a.input) === "nothing") return null;
  let why = "";
  const all = await authorities(gtm);
  // What an agent ended waits for a person: nothing said before the ending may stand in for it.
  const held = all.filter((h) => h.held !== null && !h.never && h.until >= today && (h.form === "hand-over" ? h.goal === goal && h.where?.includes(a.space) && h.acts.includes(a.act) : covers(h, a)));
  const floor = Math.max(0, ...held.map((h) => h.held ?? 0));
  const waits = floor ? "An agent ended what limited this, so it waits for you." : "";
  // A goal handed over is checked first, by what's left of it. Past it, another yes may still cover.
  if (goal !== undefined && a.space !== "~") {
    const under = await goalFor(gtm, a.space, goal, a.act, a.spends, today);
    if (under && "seq" in under) {
      if ((all.find((h) => h.seq === under.seq)?.order ?? 0) > floor) return { ...under, mark: goalMark(under.seq) };
    } else if (under) why = under.why;
  }
  // What a person reads each time, nothing given ahead covers. A goal's own round is the one exception, above.
  if (Object.hasOwn(ACTS, a.act) && ACTS[a.act]?.ahead === false) return why ? { why } : null;
  const no = (w: string): Decision => ({ why: why || w });
  const live = all.filter((h) => !h.never && !h.ended && h.form !== "hand-over" && h.order > floor && (h.form === "allow" || h.until >= today));
  const covering = live.filter((h) => covers(h, a));
  const w = narrowest(covering);
  if (!w) return why || waits ? { why: why || waits } : null;
  if (w.until < today) return no("That yes has run out.");
  const pack = await repacked(gtm, a.act);
  // So many times a day is no limit on money.
  if (pack?.spends && (w.form === "allow" || (w.spend === null && w.spendADay === null))) return no("It spends money, and what allows it has no amount.");
  if (pack && pack.order > w.order) return no("The pack that does this changed after you allowed it.");
  if (a.capability !== undefined && (await swapped(gtm, a.capability)) > w.order) return no("What's connected under that name changed after you allowed it.");
  if (w.weekdays && atWeekend(now)) return no("It's allowed Monday to Friday only.");
  if (w.hours && !inHours(w.hours, now)) return no(`It's allowed between ${w.hours.from} and ${w.hours.to}.`);
  if (w.times !== null && (await gtm.statements.settledUnder(markOf(w), HOURS[w.per])) >= w.times) return no(`It has had its ${w.times} in ${w.per === "day" ? "24 hours" : "7 days"}.`);
  if (w.spend !== null || w.spendADay !== null) {
    const cost = costFor(a);
    if (cost === null) return no("The authority has a dollar limit, and nothing says what this costs.");
    const used = await spentUnder(gtm, markOf(w), now.getTime());
    if (w.spend !== null && used.all + cost > w.spend) return no(`It could cost ${money(cost)}, and ${money(Math.max(0, w.spend - used.all))} is left.`);
    if (w.spendADay !== null && used.day + cost > w.spendADay) return no(`It could cost ${money(cost)}, over what's left for the day.`);
  }
  if (a.act === OUTSIDE) {
    // Protecting the person reached takes the longest gap any live yes asks for, not only the narrowest one's.
    const apart = Math.max(0, ...covering.map((h) => h.apart ?? 0)) || null;
    const broke = (await unchecked(gtm, a, all, today)) ?? (await reachRules(gtm, a, apart, now.getTime()));
    if (broke) return no(broke);
  }
  return { seq: w.seq, by: w.by, mark: markOf(w) };
};

// Writes down what's about to happen, and holds what it may cost. In the same transaction as `decide`.
export const reserve = async (gtm: Gtm, want: number, a: Ask, mark: string): Promise<void> => {
  const undo = a.act === OUTSIDE ? (a.map?.undo ?? "It can't be undone from here.") : (actOf(a.act)?.undo ?? "Ask whoever does it.");
  const cost = costFor(a) ?? 0;
  await gtm.store.run(
    "insert into env_receipts (space, want, authority, act, capability, tool, channel, recipients, content_hash, input_hash, dollars, state, undo, by_name) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'reserved', ?, ?) on conflict (want) do nothing",
    a.space, want, mark, a.act, a.capability ?? "", a.tool ?? "", a.channel ?? "", JSON.stringify(a.reach?.to ?? []), a.reach?.content ? hash(sameWords(a.reach.content)) : "", a.act === OUTSIDE ? hash([a.capability, a.tool, a.input.input ?? {}]) : "", cost, undo, a.by,
  );
};
// What came of it. One whose answer was lost stays unknown, whatever is said after.
export const came = async (gtm: Gtm, want: number, state: Exclude<ReceiptState, "reserved">, says: string): Promise<void> => {
  await gtm.store.run("update env_receipts set state = ?, says = ? where want = ? and state = 'reserved'", state, says.slice(0, 600), want);
};

// Just before an outside call leaves: what stands now, not when it was asked. A person's own yes to this
// one call is recorded here too.
export const leaving = async (d: Doing, input: Record<string, unknown>): Promise<void> => {
  if (d.seq === null) return;
  const gtm = d.gtm;
  const a = await askOf(gtm, { space: d.space, act: OUTSIDE, input, key: d.key, by: d.by.name });
  const stop = await gtm.store.tx(async (): Promise<string | null> => {
    const no = await forbidden(gtm, a);
    if (no) return no;
    const mark = (await gtm.statements.settledBy([d.seq ?? 0])).get(d.seq ?? 0)?.over ?? "";
    const held = /^(standing|authority):(\d+)$/.exec(mark);
    if (held) {
      const all = await authorities(gtm);
      const h = all.find((x) => x.seq === Number(held[2]));
      if (!h || (h.ended && !h.replaced)) return "What allowed it was ended before it left.";
      const blind = await unchecked(gtm, a, all, localDay());
      if (blind) return blind;
    }
    await reserve(gtm, d.seq ?? 0, a, held ? mark : "");
    return null;
  });
  if (stop) {
    await came(gtm, d.seq, "failed", stop);
    throw new GtmError(stop, 403, "not_allowed");
  }
};

// ---- ending one

// What was allowed under it and hasn't happened is called off, and what's running is stopped.
export const callOffUnder = async (d: Doing, mark: string): Promise<number> => {
  let n = 0;
  for (const space of await spaces(d.gtm)) {
    const wants = (await d.gtm.statements.list(space, { is: ["want"] })) as Want[];
    const settled = await d.gtm.statements.settledBy(wants.map((k) => k.seq));
    const mine = wants.filter((k) => settled.get(k.seq)?.over === mark);
    if (!mine.length) continue;
    n += await callOff({ ...d, space }, await Promise.all(mine.map((k) => costOf(d.gtm, space, k, settled.get(k.seq) as Settled))), "what allowed it was ended");
  }
  return n;
};

// ---- acts

const whereWords = (space: string, only: string[] | undefined): string => (space !== "~" ? "this business" : only ? only.join(", ") : "every business here");
const shown = (i: Record<string, unknown>, packs: GrantedPack[], space: string): string => {
  const a = AuthorityIn.parse(i);
  const what = [
    ...(a.do ?? []).map((x) => ACTS[x]?.label ?? packActWords(packs, x)),
    ...(a.use ?? []).map((u) => (u.tool ? `“${u.tool}” of ${u.capability}` : `any tool of ${u.capability}`)),
    ...(a.channels ? [`${a.use?.length ? "only on" : "what reaches people on"} ${a.channels.join(", ")}`] : []),
  ];
  const who = a.agents ? a.agents.join(", ") : "any agent connected here";
  const times = `In any ${a.per === "day" ? "24 hours" : "7 days"}: ${a.times === undefined ? "as often as they like" : `${a.times} at most`}.`;
  const only = a.only ? [`Only when ${Object.entries(a.only).map(([k, v]) => `${JSON.stringify(k)} is ${JSON.stringify(v)}`).join(" and ")}.`] : [];
  // A name is only what an agent calls itself.
  const self = a.agents ? [`Agents name themselves, so this is no lock: any agent on this computer that gives ${a.agents.length === 1 ? "that name" : "one of those names"} ${a.never ? "is held to it, and one that gives another is not" : "gets it"}.`] : [];
  if (a.never) return [`Never, for ${who} in ${whereWords(space, a.in)}, until ${fullDay(a.until)}: ${what.length ? what.join("; ") : "anything at all"}.`, ...only, ...self, "It wins over every yes, given before or after."].join("\n\n");
  const checked = [
    times,
    ...(a.spend !== undefined ? [`${money(a.spend)} at most in all.`] : []),
    ...(a.spend_a_day !== undefined ? [`${money(a.spend_a_day)} at most in any 24 hours.`] : []),
    ...(a.weekdays ? ["Monday to Friday only."] : []),
    ...(a.hours ? [`Only between ${a.hours.from} and ${a.hours.to}.`] : []),
    ...(a.apart ? [`One message to a person in ${a.apart} days, across every business.`] : []),
  ];
  const reaches = a.use?.length || a.channels?.length
    ? ["For a tool whose connection says who it reaches: nothing goes to anyone who asked to be left alone, the same words don't go twice, and nothing goes that says something no longer proven. A tool that doesn't say can't be checked for any of that."]
    : [];
  return [
    `Until ${fullDay(a.until)}, ${who} may do these in ${whereWords(space, a.in)} without asking you:`,
    what.map((w) => `- ${w}`).join("\n"),
    ...only,
    ...self,
    `Checked by Cofork:\n${checked.map((c) => `- ${c}`).join("\n")}`,
    ...reaches,
    ...(a.rules.length ? [`Said to agents, and not checked by anything:\n${a.rules.map((r) => `- ${r}`).join("\n")}`] : []),
    "It can't record money as earned or say whether something worked. You can end it at any moment.",
  ].join("\n\n");
};

const heldBy = async (d: Doing, n: number): Promise<Held> => {
  const h = (await authorities(d.gtm)).find((x) => x.seq === n);
  // Another business's is as good as not there.
  if (!h || (d.space !== "~" && h.where !== null && !h.where.includes(d.space))) throw new GtmError(`There's no authority ${n} here.`, 404, "not_found");
  return h;
};
const RevokeIn = z.strictObject({ authority: z.number().int().positive().describe("Its number, from looking at kind authority") });
const WhoIn = z.strictObject({ who: Line(200).describe("Their address, number or handle, as a tool would send to it"), why: Line(300).optional() });

export const AUTHORITY_ACTS: Record<string, Act> = {
  authorize: {
    label: "Give standing authority",
    input: AuthorityIn,
    where: 'a business, or "~" for several',
    // Nothing given ahead covers giving more.
    ahead: false,
    then: "Inside its limits it happens without asking, and leaves a receipt. Past them, it asks.",
    undo: "Revoke it, at any moment. What was already done stays done.",
    shows: (i, _by, packs, space) => shown(i, packs, space ?? "~"),
    async check(i, d) {
      const a = AuthorityIn.parse(i);
      if (a.until < localDay()) throw new GtmError(`${a.until} has passed.`, 400, "invalid");
      if (d.space !== "~" && a.in) throw new GtmError('Asked in a business, it\'s for that business. Ask in "~" to say which.', 400, "invalid");
      const here = (await d.gtm.truth.list()).map((p) => p.id);
      for (const p of a.in ?? []) if (!here.includes(p)) throw new GtmError(`There's no ${p} here.`, 404, "not_found");
      const packs = (await d.gtm.statements.packs()).flatMap((g) => g.pack.acts ?? []);
      for (const x of a.do ?? []) {
        const own = actOf(x);
        const theirs = own ? undefined : packs.find((p) => p.id === x);
        if (!own && !theirs) throw new GtmError(`Nothing here does ${x}.`, 404, "not_found");
        if (a.never) continue;
        if (own?.ahead === false) throw new GtmError(`A person reads each “${own.label}” before it happens, so it can't be allowed ahead.`, 403, "not_allowed");
        if (x === OUTSIDE) throw new GtmError("Say which outside tools in `use`, or which channel in `channels`.", 400, "invalid");
        if (theirs?.spends && a.spend === undefined && a.spend_a_day === undefined) throw new GtmError(`“${theirs.label}” spends money: give an amount.`, 403, "not_allowed");
      }
      const all = await connected(d.gtm);
      // A channel nothing names would allow, or forbid, nothing at all.
      const channels = new Set([...all.values()].flatMap((c) => Object.values(c.def.maps ?? {}).map((m) => m.channel.toLowerCase())));
      for (const x of a.channels ?? []) if (!channels.has(x) && !channelRecord(x)) throw new GtmError(`There's no channel called ${x}. Connected tools reach ${[...channels].join(", ") || "none"}.`, 404, "not_found");
      for (const u of a.use ?? []) {
        const c = all.get(u.capability);
        if (!c || (d.space !== "~" && c.for !== null && !c.for.includes(d.space))) throw new GtmError(`Nothing called ${u.capability} is connected here.`, 404, "not_found");
        const maps = c.def.maps ?? {};
        const mapped = u.tool ? maps[u.tool]?.to?.length : Object.values(maps).some((m) => m.to?.length);
        if (a.apart && !a.never && !mapped) throw new GtmError(`The connection to ${u.capability} doesn't say who ${u.tool ?? "its tools"} reach${u.tool ? "es" : ""}, so “one message a person” can't be promised. Connect it again with \`maps\`, or leave \`apart\` out.`, 409, "invalid");
      }
    },
    run: async (i) => ((a) => (a.never ? `Forbidden until ${shortDay(a.until)}.` : `Allowed until ${shortDay(a.until)}.`))(AuthorityIn.parse(i)),
  },
  revoke: {
    label: "End this authority",
    input: RevokeIn,
    where: 'a business it covers, or "~"',
    needs: "nothing",
    ahead: false,
    then: "It ends at once. What was waiting to run under it is called off. If an agent ends it, what it covered waits for you, even where something wider would allow it.",
    undo: "Ask for it again, with a yes.",
    shows: (i) => `End authority ${RevokeIn.parse(i).authority}.`,
    async check(i, d) {
      const h = await heldBy(d, RevokeIn.parse(i).authority);
      // A person ending what an agent ended lets the rest of what they've allowed apply again.
      if (h.ended && !(h.held !== null && d.person)) throw new GtmError("It has ended already.", 409, "invalid");
      // Ending a never widens what may happen, so it's the person's.
      if (h.never && !d.person) throw new GtmError("Only a person can lift a never.", 403, "not_allowed");
    },
    async run(i, d) {
      const h = await heldBy(d, RevokeIn.parse(i).authority);
      if (h.ended) return "Lifted. What else you've allowed applies to these again.";
      const n = await callOffUnder(d, markOf(h));
      return `It's ended.${d.person ? "" : " What it covered waits for a person."}${n ? ` ${n} ${n === 1 ? "thing was" : "things were"} called off.` : ""}`;
    },
  },
  "leave-alone": {
    label: "Never contact them again",
    input: WhoIn,
    where: 'a business, or "~"',
    needs: "nothing",
    ahead: false,
    then: "No connected tool sends to them, from any business. A call naming them is refused, and a tool that doesn't say who it reaches waits for you.",
    undo: "A person can allow contact again.",
    shows: (i) => `Leave ${WhoIn.parse(i).who} alone, in every business.`,
    run: async () => "They're left alone, in every business.",
  },
  "contact-again": {
    label: "Allow contact again",
    input: WhoIn,
    where: 'a business, or "~"',
    ahead: false,
    then: "They can be contacted again.",
    undo: "Leave them alone again.",
    shows: (i) => `Allow contacting ${WhoIn.parse(i).who} again.`,
    run: async () => "They can be contacted again.",
  },
};

// ---- the kinds

const STATE: Record<"on" | "over" | "ended" | "never" | "held", State> = {
  held: { id: "held", label: "Ended by an agent: waits for you", tone: "wait" },
  on: { id: "live", label: "In force", tone: "good" },
  over: { id: "over", label: "Past its last day", tone: "quiet" },
  ended: { id: "ended", label: "Ended", tone: "quiet" },
  never: { id: "never", label: "Never", tone: "bad" },
};
const toolWords = (h: Held, mine: Map<string, Connected>): string[] =>
  h.tools.flatMap((t) => {
    const c = mine.get(t.capability);
    const m = t.tool ? c?.def.maps?.[t.tool] : undefined;
    if (!t.tool) return [`Any tool of ${t.capability}${Object.keys(c?.def.maps ?? {}).length ? `; only ${Object.keys(c?.def.maps ?? {}).join(", ")} ${Object.keys(c?.def.maps ?? {}).length === 1 ? "says who it reaches" : "say who they reach"}` : ", and none says who it reaches, so nobody reached can be checked"}.`];
    return [m?.to?.length ? `“${t.tool}” of ${t.capability} sends on ${m.channel} to ${m.to.join(", ")}.` : `“${t.tool}” of ${t.capability} doesn't say who it reaches, so left alone and one-message rules can't be checked for it.`];
  });
const authorityThing = async (c: Ctx, h: Held, mine: Map<string, Connected>, packs: GrantedPack[]): Promise<Draft> => {
  const what = [...h.acts.filter((x) => x !== OUTSIDE).map((x) => ACTS[x]?.label ?? packActWords(packs, x)), ...h.tools.map((t) => `${t.tool ?? "any tool"} of ${t.capability}`), ...(h.channels.length ? [`on ${h.channels.join(", ")}`] : []), ...(h.form === "allow" && h.only.tool ? [`${h.only.tool} of ${h.only.capability ?? ""}`] : [])].join("; ") || "anything";
  const mark = markOf(h);
  const used = h.times === null ? null : await c.gtm.statements.settledUnder(mark, HOURS[h.per]);
  const spent = h.form === "hand-over" || h.never ? null : await spentUnder(c.gtm, mark, Date.now());
  const done = (await c.gtm.store.one("select count(*) as n from env_receipts where authority = ?", mark))?.n;
  const window = h.per === "day" ? "24 hours" : "7 days";
  const values: Value[] = [
    ...(used === null || h.form === "hand-over" ? [] : [{ id: "used", label: `Used in ${window}`, value: used }, { id: "left", label: `Left in ${window}`, value: Math.max(0, (h.times ?? 0) - used) }]),
    ...(spent ? [{ id: "spent", label: "Spent", value: spent.all, unit: "$" }] : []),
    ...(spent && h.spend !== null ? [{ id: "dollars-left", label: "Left to spend", value: Math.max(0, Math.round((h.spend - spent.all) * 100) / 100), unit: "$" }] : []),
    ...(spent && h.spendADay !== null ? [{ id: "today", label: "Spent in 24 hours", value: spent.day, unit: "$" }] : []),
    { id: "receipts", label: "Done under it", value: num(done) },
    { id: "until", label: "Ends", value: fullDay(h.until) },
  ];
  const state = h.held !== null ? STATE.held : h.ended ? STATE.ended : h.until < localDay() ? STATE.over : h.never ? STATE.never : STATE.on;
  const rules = [
    ...(h.agents ? ["Agents name themselves, so which agent this is for is not a lock."] : []),
    ...(h.weekdays ? ["Monday to Friday only."] : []),
    ...(h.hours ? [`Only between ${h.hours.from} and ${h.hours.to}.`] : []),
    ...(h.apart ? [`One message to a person in ${h.apart} days, across every business.`] : []),
  ];
  // What the channel itself asks, which nothing here checks.
  const theirs = h.channels.flatMap((x) => channelRecord(x)?.rules.map((r) => r.text) ?? []);
  const words = [...h.words, ...theirs];
  return {
    at: addressOf(c.product, "authority", String(h.seq)), kind: "authority", name: h.never ? `Never: ${what}` : what.charAt(0).toUpperCase() + what.slice(1),
    says: `${h.agents?.join(", ") ?? (h.key ? "The agent that asked" : "Any agent")}, ${h.where === null ? "every business" : h.where.join(", ")}, until ${shortDay(h.until)}.`,
    state, values, day: h.at.slice(0, 10),
    more: [`${h.by} said yes on ${fullDay(h.at.slice(0, 10))}.`, ...rules, ...toolWords(h, mine), ...(words.length ? [`In words only, checked by nothing: ${words.join(" ")}`] : [])],
    data: { authority: h.seq, form: h.form, where: h.where, agents: h.agents, acts: h.acts, tools: h.tools, channels: h.channels, never: h.never, words },
    ...(state.id === "live" || state.id === "never" || state.id === "held" ? { can: [{ ...canDo("revoke"), input: { type: "object", properties: { authority: { type: "integer", enum: [h.seq], default: h.seq } }, required: ["authority"], additionalProperties: false } }] } : {}),
  };
};
export const AUTHORITY: Kind = {
  id: "authority",
  one: "Authority",
  many: "What may happen without asking",
  says: "Each standing yes: what it covers, what's used and left, and how to end it.",
  asked: true,
  async list(c) {
    const here = (await authorities(c.gtm)).filter((h) => (h.where === null ? true : h.where.includes(c.product)));
    if (!here.length) return [];
    const [mine, packs] = await Promise.all([connected(c.gtm), c.gtm.statements.packs()]);
    return Promise.all(here.reverse().map((h) => authorityThing(c, h, mine, packs)));
  },
  // One covering several businesses is one, not one a business.
  async across(cs) {
    const all = (await Promise.all(cs.map((c) => AUTHORITY.list(c)))).flat();
    return [...new Map(all.map((d) => [partsOfAddress(d.at).id, d])).values()];
  },
};

const RECEIPT_STATE: Record<ReceiptState, State> = {
  reserved: { id: "started", label: "Going", tone: "wait" },
  done: { id: "done", label: "Done", tone: "good" },
  failed: { id: "failed", label: "Didn't happen", tone: "bad" },
  unknown: { id: "unknown", label: "Not known", tone: "bad" },
};
export const RECEIPT: Kind = {
  id: "receipt",
  one: "Receipt",
  many: "What was done outside and under a yes",
  says: "One for each action: what, to whom, what it cost, which yes covered it, how it came out and how to undo it. Narrow by `authority`.",
  asked: true,
  field: (d, f) => (f === "authority" ? ((d.data?.authority as number | undefined) ?? null) : null),
  async list(c) {
    const people = allows(c.from.people, c.product);
    const out: Draft[] = [];
    for (const r of await receipts(c.gtm, c.product, 200)) {
      const what = r.act === OUTSIDE ? `${r.tool} of ${r.capability}` : (ACTS[r.act]?.label ?? r.act);
      const to = r.to.length ? (people ? r.to.join(", ") : `${r.to.length} ${r.to.length === 1 ? "person" : "people"}`) : "";
      const authority = Number(/:(\d+)$/.exec(r.authority)?.[1] ?? 0) || null;
      const k = r.act === OUTSIDE ? null : await c.gtm.statements.one(r.space, r.want);
      const s = k ? (await c.gtm.statements.settledBy([r.want])).get(r.want) : undefined;
      const cost = k && s ? await costOf(c.gtm, r.space, k as Want, s).then((i) => i.spent || i.holds) : r.state === "failed" ? 0 : r.dollars;
      const under = authority ? `Under authority ${authority}.` : "You said yes to this one.";
      out.push({
        at: addressOf(c.product, "receipt", String(r.n)), kind: "receipt", name: `${what}${to ? ` to ${to}` : ""}`,
        says: `${r.by}. ${under}`,
        state: RECEIPT_STATE[r.state], day: r.at.slice(0, 10),
        values: [{ id: "cost", label: "Cost", value: cost, unit: "$" }],
        more: [under, ...(r.says ? [people ? r.says : noAddresses(r.says)] : []), `To undo: ${r.undo}`],
        data: { authority, channel: r.channel, at: r.at },
        links: [{ as: "asked in", to: saidAt(r.space, r.want), name: "What was asked" }],
      });
    }
    return out;
  },
};
