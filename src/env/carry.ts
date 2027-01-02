// An approach used again (docs/adr/0053): brought to another business, or two made into one, with what
// was swapped, what it worked under and what's different here. Nothing about anybody goes with it, and
// no permission ever does: a play asks for what it needs, and the person answers. A play is an approach
// with that ask and a workspace, kept to start from. Nothing here has a table: what was said is it.

import { z } from "zod";
import type { Gtm } from "../app.ts";
import { addDays, localDay, shortDay } from "../core/dates.ts";
import type { Node } from "../core/forks.ts";
import { addressOf, newId, partsOfAddress } from "../protocol/client.ts";
import type { Address, Can } from "../protocol/types.ts";
import { GtmError } from "../shared/errors.ts";
import type { Act, Doing } from "./acts.ts";
import { readBusiness, usesOf } from "./forks.ts";
import { readThinking } from "./ideas.ts";
import type { Ctx, Draft, Kind } from "./kinds.ts";
import { words } from "./lessons.ts";
import { allows, noAddresses, plainAddress } from "./said.ts";
import { someonesIn } from "./whose.ts";

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const quoted = (s: string) => `“${s}”`;

// Puts a want on record as carried out (`done`), or left waiting for the person's yes.
export const record = async (d: Doing, act: string, on: Address | null, input: Record<string, unknown>, o: { done?: boolean; says?: string } = {}): Promise<number> => {
  const { seq } = await d.gtm.statements.keep({ key: d.key, who: d.by, publicKey: "", reads: null, speaks: null, people: null }, { id: newId(), space: d.space, is: "want", act, input, ...(on ? { on } : {}) }, localDay());
  if (o.done !== false) {
    await d.gtm.statements.settle(seq, { yes: true, by: d.by.name, digest: "", state: "done" });
    await d.gtm.statements.became(seq, "done", o.says ?? "");
  }
  return seq;
};

// ---- an approach as words

export interface Card {
  at: Address;
  name: string;
  says: string;
  who: string;
  pays: string;
  price: string;
  wrong_if: string;
}
export const cardOf = async (gtm: Gtm, at: Address): Promise<Card> => {
  const { space, kind, id } = partsOfAddress(at);
  const t = await readThinking(gtm, space);
  const idea = t.ideas.find((i) => (kind === "idea" ? i.at === at : kind === "version" && i.tried === at));
  if (idea) return { at: idea.at, name: idea.name, says: idea.says, who: idea.who, pays: idea.pays, price: idea.price ?? "", wrong_if: idea.wrong_if };
  if (kind === "version") {
    const page = (await gtm.truth.pages(space)).pages.find((p) => p.id === id);
    if (page) return { at, name: page.name, says: page.offer.promise, who: page.offer.audiences[0]?.who ?? "", pays: "", price: page.offer.price, wrong_if: "" };
  }
  throw new GtmError(`There's no approach at ${at}.`, 404, "not_found");
};

// ---- nothing about anybody goes with it

// A day written as one is no phone number.
const PHONE = /(?<![\w$.,])(?!\d{4}-\d{2}-\d{2}(?!\d))\+?\d[\d ().-]{7,}\d(?![\w%])/g;
const LINK = /https?:\/\/\S+/g;
const COMMON = new Set("the and for bakery shop company studio house group team club market street office works".split(" "));
const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Every name a business has on record, taken out of words that leave it, with addresses, numbers and links.
export const scrubber = async (gtm: Gtm, product: string): Promise<(s: string) => string> => {
  const [people, rels] = await Promise.all([someonesIn(gtm, product), gtm.relationships(product).catch(() => [])]);
  const names = [...new Set([...people.map((p) => p.name), ...rels.map((r) => r.entity.name)].map((n) => n.trim()).filter((n) => n.length > 2))].sort((a, b) => b.length - a.length);
  const bounded = (n: string) => `(?<![\\p{L}\\p{N}])${escaped(n)}(?![\\p{L}\\p{N}])`;
  const whole = names.map((n) => new RegExp(bounded(n), "giu"));
  // A first or last name alone, as written.
  const parts = [...new Set(names.filter((n) => n.includes(" ")).flatMap((n) => n.split(/\s+/)))].filter((w) => w.length > 2 && /^\p{Lu}/u.test(w) && !COMMON.has(w.toLowerCase())).map((w) => new RegExp(bounded(w), "gu"));
  return (s) => [...whole, ...parts].reduce((out, re) => out.replace(re, "(someone)"), noAddresses(s).replace(LINK, "(a link)").replace(PHONE, "(a number)"));
};

// ---- what it did where it was

const ctxOf = (d: Pick<Doing, "gtm" | "reads">, product: string, from?: Ctx): Ctx =>
  from ? { ...from, product } : { gtm: d.gtm, said: d.gtm.statements, product, from: { key: "tract", who: { name: "Tract", is: "agent" }, publicKey: "", reads: d.reads, speaks: null, people: null }, happened: () => Promise.reject(new Error("not read here")), memo: new Map() };
const nameOf = async (gtm: Gtm, id: string) => (await gtm.truth.list()).find((p) => p.id === id)?.name ?? id;
const REACHED = { found: "found", made: "made", out: "gone out", heard: "answers", paid: "payments" } as const;
const howItDid = (n: Node | undefined, clean: (s: string) => string): string => {
  const got = (n?.steps ?? []).filter((s) => s.reached).map((s) => `${s.n} ${REACHED[s.id]}`);
  const end = n?.is === "standing" ? " It's kept running there." : n?.ended?.how === "stopped" ? ` It was stopped there: ${clean(n.ended.why)}` : n?.ended?.how === "kept" ? " It became the business there." : "";
  return `${got.length ? `${got.join(", ")}.` : "Nothing came of it that's on record."}${n?.proof?.not.includes("Nobody has paid for it") ? " Nobody paid." : ""}${end}`;
};
const soldAt = (who: string, price: string) => [who ? `for ${who}` : "", price ? `at ${price}` : ""].filter(Boolean).join(" ");
const nodeAt = async (c: Ctx, at: Address): Promise<Node | undefined> => (await readBusiness(c, await nameOf(c.gtm, c.product))).nodes.find((n) => n.at === at);

// ---- use it here

export const carryHere = async (d: Doing, from: Address, x: { name?: string | undefined; who?: string | undefined; says?: string | undefined; price?: string | undefined }): Promise<string> => {
  const p = partsOfAddress(from);
  if (p.space === d.space) throw new GtmError("It's here already. Start another way from it, or branch it.", 400, "invalid");
  const play = p.kind === "play" ? await playAt(d.gtm, p.space, p.id) : null;
  if (p.kind === "play" && !play) throw new GtmError("That play isn't there.", 404, "not_found");
  const card = await cardOf(d.gtm, play ? play.of : from);
  const [clean, there, here, node] = await Promise.all([scrubber(d.gtm, p.space), nameOf(d.gtm, p.space), nameOf(d.gtm, d.space), nodeAt(ctxOf(d, p.space), card.at)]);
  const named = new RegExp(`(?<![\\p{L}\\p{N}])${escaped(there)}(?![\\p{L}\\p{N}])`, "giu");
  const swapped = new Set<string>();
  const moved = (s: string): string => {
    const c = clean(s);
    if (c !== s) swapped.add("what named people or places to reach them");
    const out = c.replace(named, here);
    if (out !== c) swapped.add(`${there} for ${here}`);
    return out;
  };
  const mine = (await d.gtm.truth.pages(d.space).catch(() => ({ pages: [] }))).pages[0]?.offer;
  for (const [k, what] of [["who", "who it's for"], ["says", "what it is"], ["price", "the price"]] as const) if (x[k] && x[k] !== card[k]) swapped.add(`${what} (there: ${quoted(clip(clean(card[k]) || "nothing", 60))})`);
  const name = clip(x.name ?? moved(card.name), 80);
  const t = await readThinking(d.gtm, d.space);
  if (t.ideas.some((i) => i.name.toLowerCase() === name.toLowerCase())) throw new GtmError(`There's already one called ${quoted(name)} here. Give this one another name.`, 409, "invalid");
  const who = x.who || moved(card.who) || "Not said yet";
  const price = x.price || moved(card.price);
  const idea = { name, says: clip(x.says || moved(card.says) || name, 400), who: clip(who, 200), pays: clip(moved(card.pays), 300), wrong_if: clip(moved(card.wrong_if), 300), ...(price ? { price: clip(price, 80) } : {}) };
  const seq = await record(d, "idea", null, idea);
  const at = addressOf(d.space, "idea", String(seq));

  const theirBuyer = clean(card.who);
  const different = [
    mine?.audiences[0]?.who && theirBuyer && mine.audiences[0].who !== theirBuyer ? `${here} sells to ${mine.audiences[0].who}, not ${theirBuyer}` : "",
    mine?.price && card.price && mine.price !== card.price ? `${here} charges ${mine.price}, not ${clean(card.price)}` : "",
    mine?.promise ? "" : `${here} says nothing about itself yet, so little can be compared`,
  ].filter(Boolean);
  const asked = play ? await askFor(d, play) : "";
  return clip(
    [
      `Brought here: ${at}.`,
      `Swapped: ${swapped.size ? [...swapped].join("; ") : "nothing"}.`,
      `Worked under: in ${there}${soldAt(theirBuyer, clean(card.price)) ? ` ${soldAt(theirBuyer, clean(card.price))}` : ""}. ${howItDid(node, clean)}`,
      `Different here: ${different.length ? different.join("; ") : "nothing that's on record"}.`,
      asked,
    ].filter(Boolean).join(" "),
    1000,
  );
};

// ---- plays

const SavePlay = z.strictObject({
  name: z.string().trim().min(1).max(80).optional(),
  workspace: z.string().max(300).optional().describe("The workspace it was worked in, by address"),
  needs: z.array(z.record(z.string().max(40), z.unknown())).max(10).default([]).describe("What it has to be allowed to do, each as `authorize` takes it (do, use, channels, times, spend, rules), with no business, agent or last day: asked for again wherever it's used"),
  days: z.number().int().min(1).max(365).default(30).describe("How long each permission is asked for"),
});
type Play = z.output<typeof SavePlay> & { at: Address; of: Address; name: string; day: string; by: string };

export const readPlays = async (gtm: Gtm, product: string): Promise<Play[]> => {
  const wants = await gtm.statements.wants(product, ["save-play", "drop-play"]);
  const settled = await gtm.statements.settledBy(wants.map((k) => k.seq));
  const done = wants.filter((k) => settled.get(k.seq)?.state === "done" && k.s.is === "want" && k.s.on);
  const dropped = new Set(done.flatMap((k) => (k.s.is === "want" && k.s.act === "drop-play" ? [k.s.on] : [])));
  const out: Play[] = [];
  for (const k of done) {
    if (k.s.is !== "want" || k.s.act !== "save-play") continue;
    const i = SavePlay.safeParse(k.s.input ?? {});
    const at = addressOf(product, "play", String(k.seq));
    const of = k.s.on;
    if (!i.success || !of || dropped.has(at)) continue;
    out.push({ ...i.data, at, of, name: i.data.name ?? (await cardOf(gtm, of).then((c) => c.name, () => "A play")), day: k.day, by: k.by.name });
  }
  return out;
};
const playAt = async (gtm: Gtm, product: string, id: string): Promise<Play | null> => (await readPlays(gtm, product)).find((p) => partsOfAddress(p.at).id === id) ?? null;

// Who, where and until when are never a play's to say.
const NOT_CARRIED = ["agents", "in", "until", "never"];
const askedFor = async (need: Record<string, unknown>, days: number): Promise<Record<string, unknown>> => {
  const { AuthorityIn } = await import("./authority.ts");
  const input = { ...Object.fromEntries(Object.entries(need).filter(([k]) => !NOT_CARRIED.includes(k))), until: addDays(localDay(), days) };
  const fits = AuthorityIn.safeParse(input);
  if (!fits.success) throw new GtmError(fits.error.issues.map((i) => `${i.path.join(".") || "needs"}: ${i.message}`).join("; "), 400, "invalid");
  return input;
};
const needWords = (need: Record<string, unknown>): string => {
  const x = need as { do?: string[]; use?: { capability: string; tool?: string }[]; channels?: string[]; times?: number; per?: string; spend?: number };
  return [[...(x.do ?? []), ...(x.use ?? []).map((u) => u.tool ?? u.capability), ...(x.channels ?? [])].join(", "), x.times ? `${x.times} a ${x.per ?? "day"}` : "", x.spend === undefined ? "" : `$${x.spend} in all`].filter(Boolean).join(", ");
};
// The workspace comes along; what it needs is asked for, and waits for the person.
const askFor = async (d: Doing, play: Play): Promise<string> => {
  const [{ actOf }, { WORKSPACE_ACTS }] = await Promise.all([import("./acts.ts"), import("./workspaces.ts")]);
  const made: string[] = [];
  if (play.workspace) made.push(await (WORKSPACE_ACTS.reuse as Act).run({ from: play.workspace }, d).catch((e: Error) => `The workspace didn't come: ${e.message}`));
  const theirs = await scrubber(d.gtm, partsOfAddress(play.at).space);
  let asks = 0;
  const not: string[] = [];
  for (const n of play.needs) {
    try {
      // Words that named somebody there can't come, and leaving a limit out would widen it.
      const written = [...((n.rules as string[] | undefined) ?? []), ...Object.values((n.only as Record<string, string> | undefined) ?? {})];
      if (written.some((w) => theirs(w) !== w)) throw new GtmError("it names somebody from where it was saved", 409, "invalid");
      const input = await askedFor(n, play.days);
      await actOf("authorize")?.check?.(input, d);
      await record(d, "authorize", null, input, { done: false });
      asks++;
    } catch (e) {
      not.push(`${needWords(n)}: ${(e as Error).message}`);
    }
  }
  if (asks) made.push(`${asks === 1 ? "One permission waits" : `${asks} permissions wait`} for your yes: none came with it.`);
  if (not.length) made.push(`Couldn't ask for ${not.join("; ")}`);
  return made.join(" ");
};

const Nothing = z.strictObject({});
export const PLAY_ACTS: Record<string, Act> = {
  "save-play": {
    label: "Save it as a play",
    input: SavePlay,
    where: "an approach",
    needs: "nothing",
    then: "It's kept to start another business from, with its workspace and what it has to be allowed to do. No permission is given by saving or by using it.",
    undo: "Drop the play.",
    shows: (i) => ["Save as a play", SavePlay.parse(i).name].filter(Boolean).join("\n\n"),
    async check(i, d) {
      await cardOf(d.gtm, d.on ?? "");
      const x = SavePlay.parse(i);
      // Held to what using it will be held to, or it's saved as something that can never be asked for.
      const { actOf } = await import("./acts.ts");
      for (const n of x.needs) await actOf("authorize")?.check?.(await askedFor(n, x.days), d);
      if (partsOfAddress(d.on ?? "").space !== d.space) throw new GtmError("Say which approach here, in `on`.", 404, "not_found");
      const ws = SavePlay.parse(i).workspace;
      if (!ws) return;
      const p = partsOfAddress(plainAddress(ws));
      if (p.space !== d.space || p.kind !== "workspace" || !(await d.gtm.workspaces.read(d.space, p.id))) throw new GtmError("That workspace isn't in this business.", 404, "not_found");
    },
    // The statement is the play, so its address is the statement's.
    run: async (_, d) => `Saved: ${addressOf(d.space, "play", String(d.seq))}.`,
  },
  "drop-play": {
    label: "Drop the play",
    input: Nothing,
    where: "a play",
    needs: "nothing",
    then: "It's no longer offered. Where it was used stays as it is.",
    undo: "Save it again.",
    shows: () => "Drop the play",
    async check(_, d) {
      const p = partsOfAddress(d.on ?? "");
      if (p.space !== d.space || p.kind !== "play" || !(await playAt(d.gtm, d.space, p.id))) throw new GtmError("Say which play, in `on`.", 404, "not_found");
    },
    run: async () => "Dropped.",
  },
};

const prefilled = (from: Address, canDo: (act: string) => Can): Can => {
  const can = canDo("reuse");
  const s = can.input as { properties?: Record<string, Record<string, unknown>> } | undefined;
  return { ...can, input: { ...s, properties: { ...s?.properties, from: { ...s?.properties?.from, enum: [from], default: from } } } };
};

export const PLAYS: Kind = {
  id: "play", one: "Play", many: "Plays", says: "An approach that worked once, with its workspace and what it has to be allowed to do, kept to start the next business from.",
  async list(c) {
    const { canDo } = await import("./acts.ts");
    return Promise.all((await readPlays(c.gtm, c.product)).map(async (p): Promise<Draft> => {
      const uses = await usesOf(c, [p.at, p.of]);
      return {
        at: p.at, kind: "play", name: p.name, day: p.day,
        says: `Saved ${shortDay(p.day)} by ${p.by}.${uses.length ? ` Used in ${uses.length} ${uses.length === 1 ? "place" : "places"}.` : ""}`,
        more: [
          ...p.needs.map((n) => `Needs ${needWords(n)}: asked for wherever it's used.`),
          ...uses.map((u) => `${u.business}: ${u.reached ? `got as far as ${u.reached.toLowerCase()}` : "nothing back yet"}, ${u.is}.`),
        ],
        links: [{ as: "of", to: p.of, name: p.name }],
        can: [canDo("drop-play"), prefilled(p.at, canDo)],
        data: { of: p.of, needs: p.needs, workspace: p.workspace ?? null, uses },
      };
    }));
  },
};

// ---- what worked elsewhere, offered where it fits

const WORKED_MOST = 5;
// Approaches of other businesses that got an answer or a payment, or were kept, whose words are close
// to the job at hand. Each with what it worked under and why it might not carry over.
export const workedFor = async (c: Ctx, job: string): Promise<Draft[]> => {
  const { canDo } = await import("./acts.ts");
  const others = (await c.gtm.truth.list()).filter((p) => p.id !== c.product && allows(c.from.reads, p.id));
  if (!others.length) return [];
  const mine = (await c.gtm.truth.pages(c.product).catch(() => ({ pages: [] }))).pages[0]?.offer;
  const here = words([job, mine?.promise, ...(mine?.audiences ?? []).map((a) => a.who)].filter(Boolean).join(" "));
  const found = await Promise.all(others.map(async (p) => {
    // One whose folder is gone has nothing to offer, and takes nothing from this one.
    const nodes = ((await readBusiness({ ...c, product: p.id }, p.name).catch(() => null))?.nodes ?? []).filter((n) => n.kind === "fork" && n.is !== undefined && (n.is === "taken" || n.is === "standing" || n.steps.some((s) => s.reached && (s.id === "heard" || s.id === "paid"))));
    if (!nodes.length) return [];
    const clean = await scrubber(c.gtm, p.id);
    return Promise.all(nodes.map(async (n) => {
      const card = await cardOf(c.gtm, n.at);
      const fit = [...words(`${card.says} ${card.who} ${card.pays}`)].filter((w) => here.has(w)).length;
      const who = clean(card.who);
      const price = clean(card.price);
      const not = [
        mine?.audiences[0]?.who && who && mine.audiences[0].who !== who ? `it was for ${who}, and you sell to ${mine.audiences[0].who}` : who ? `it was for ${who}` : "",
        mine?.price && price && mine.price !== price ? `it was sold at ${price}, and you charge ${mine.price}` : "",
        n.steps.find((s) => s.id === "paid")?.reached ? "" : "nobody has paid for it there",
        n.ended?.how === "stopped" ? `it was stopped there: ${clean(n.ended.why)}` : "",
      ].filter(Boolean);
      const from = n.at;
      // Staying on isn't working: only an answer or a payment is told as that.
      const got = n.steps.some((s) => s.reached && (s.id === "heard" || s.id === "paid"));
      const label = got ? "Worked there" : n.is === "standing" ? "Kept running there" : "Taken in there";
      return {
        fit,
        draft: {
          at: addressOf(c.product, "worked", `${p.id}.${partsOfAddress(from).kind}.${partsOfAddress(from).id}`), kind: "worked",
          // Not "worked": that's the growth loops' mark, which the next moves press on.
          state: { id: "fits", label, tone: "quiet" },
          name: clip(clean(card.name), 120),
          says: clip(`${got ? "Worked" : "Tried"} in ${p.name}: ${howItDid(n, clean)} It might not work here: ${not.length ? not.join("; ") : "nothing on record says how this business differs"}.`, 600),
          more: [clean(card.says)],
          links: [{ as: "from", to: from, name: clip(clean(card.name), 120) }],
          can: [prefilled(from, canDo)],
        } satisfies Draft,
      };
    }));
  }));
  return found.flat().filter((x) => x.fit > 0).sort((a, b) => b.fit - a.fit).slice(0, WORKED_MOST).map((x) => x.draft);
};
