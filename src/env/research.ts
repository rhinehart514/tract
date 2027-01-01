// One shared answer to "what do we already know, who's on it, and does it still hold?" for every agent
// on a business, whatever it's finding out (docs/adr/0058). Like a goal it has no table: asking and
// answering are statements, and how a question stands is worked out when someone looks.

import { z } from "zod";
import type { Gtm } from "../app.ts";
import { shortDay } from "../core/dates.ts";
import { answerWords, GOOD_DAYS, givenWords, HOLD_MINUTES, minutesAgo, replay, standingOf, type Changed, type Given, type Question, type Said, type Standing } from "../core/research.ts";
import { addressOf, partsOfAddress } from "../protocol/client.ts";
import type { State } from "../protocol/types.ts";
import { GtmError } from "../shared/errors.ts";
import { isThere, lastChanged } from "../shared/rests.ts";
import { canDo, type Act, type Doing } from "./acts.ts";
import { readThinking } from "./ideas.ts";
import type { Ctx, Draft, Kind } from "./kinds.ts";
import { plainAddress } from "./said.ts";

const Ask = z.string().trim().min(3).max(300);
const LookInto = z.strictObject({
  ask: z.array(Ask).min(1).max(40).describe("Each thing you're about to find out: a search in the words you'd type, a page to read, a question about the code, buyers, a rival or a sum"),
  decides: z.string().trim().max(300).default("").describe("What you'd do differently once it's known. If nothing, it isn't worth finding out"),
  minutes: z.number().int().min(1).max(1440).default(HOLD_MINUTES).describe("How long you need before somebody else may take it"),
});
const FoundOut = z.strictObject({
  rows: z
    .array(
      z.strictObject({
        ask: Ask.describe("In the same words as before, when it was asked for"),
        says: z.string().trim().min(1).max(1500).describe("What's known now. That nothing is there is worth saying too"),
        came: z.number().int().min(0).max(1_000_000).optional().describe("How many it brought, for a search: 0 means nobody has to run it again"),
        left: z.string().trim().max(500).default("").describe("What's still not known"),
        from: z.array(z.string().trim().min(1).max(600)).max(20).default([]).describe("What it was read from: pages, files in the repo (src/pay.ts), or addresses here. When a file changes, the answer says it's out of date"),
        good: z.number().int().min(1).max(730).default(GOOD_DAYS).describe("How many days before it's worth looking again"),
      }),
    )
    .min(1)
    .max(40),
});
// A search said as words, or under another word for the same thing, is still that search.
const first = (o: Record<string, unknown>, keys: string[]): unknown => keys.map((k) => o[k]).find((v) => v !== undefined);
const rest = (o: Record<string, unknown>, keys: string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
const ASKS = ["ask", "asks", "question", "questions", "search", "searches", "query", "queries"];
const SAYS = ["says", "found", "answer", "result", "what", "outcome"];
const ROWS = ["rows", "found", "results", "answers", "findings"];
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [v]);
const asked = (i: Record<string, unknown>): Record<string, unknown> => {
  const ask = first(i, ASKS);
  return ask === undefined ? i : { ...rest(i, [...ASKS, "for", "why"]), ask: list(ask).map((x) => (typeof x === "object" && x !== null ? (first(x as Record<string, unknown>, ASKS) ?? x) : x)).map((x) => (typeof x === "string" ? x.slice(0, 300) : x)) };
};
const found = (i: Record<string, unknown>): Record<string, unknown> => {
  // One answer said without a list around it, or the whole of it as a list.
  const rows = first(i, ROWS.slice(0, Array.isArray(i.found) ? 5 : 1)) ?? (Array.isArray(i.ask) ? i.ask : first(i, ASKS) !== undefined ? [i] : undefined);
  if (rows === undefined) return i;
  return {
    rows: list(rows).map((x) => {
      if (typeof x === "string") {
        // "what was asked: what came of it". With no colon it says what came and not of what, so it's refused.
        const m = /^(.{3,300}?)(?:: | → | - )(.+)$/s.exec(x.trim());
        return m ? { ask: m[1], says: m[2] } : x;
      }
      if (typeof x !== "object" || x === null) return x;
      const o = x as Record<string, unknown>;
      const [ask, says] = [first(o, ASKS), first(o, SAYS)];
      return { ...rest(o, [...ASKS, ...SAYS, "for", "why"]), ...(ask === undefined ? {} : { ask }), ...(says === undefined ? {} : { says }), ...(typeof o.from === "string" ? { from: [o.from] } : {}) };
    }),
  };
};
export const RESEARCH_READS = ["look-into", "found-out"];
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
// A path, or a name with an ending, that isn't a page or an address here is a file of the business's own. A source
// said any other way ("62503", "the trade report") is kept as said: refused, agents put its number elsewhere.
const isFile = (from: string, product: string): boolean => /^\S*\/\S*$|^[^/]*\.[a-z]\w{0,5}$/i.test(from) && !/^[a-z]+:\/\//i.test(from) && !from.startsWith(`${encodeURIComponent(product)}/`);

export interface Research {
  questions: Question[];
  given: Map<number, Given[]>;
  changed: Changed;
}
// `mine`: a claim asking what it was given sees itself and whatever was settled before it, so two agents
// reaching for the same question at once get one answer between them.
export const readResearch = async (gtm: Gtm, product: string, mine: number | null = null): Promise<Research> => {
  const wants = await gtm.statements.wants(product, RESEARCH_READS);
  if (!wants.length) return { questions: [], given: new Map(), changed: new Map() };
  const settled = await gtm.statements.settledBy(wants.map((k) => k.seq));
  const order = mine === null ? 0 : (settled.get(mine)?.order ?? 0);
  const said = wants
    .flatMap((k) => {
      const s = settled.get(k.seq);
      return k.s.is === "want" && s?.yes && (s.state === "done" || (mine !== null && s.state === "started" && s.order <= order)) ? [{ k, s, act: k.s.act, on: k.s.on, input: k.s.input }] : [];
    })
    .sort((a, b) => a.s.order - b.s.order)
    .flatMap(({ k, s, act, on, input }): Said[] => {
      if (act === "look-into") {
        const i = LookInto.safeParse(input);
        return i.success ? [{ is: "asked", seq: k.seq, by: k.by.name, at: s.at, for: on ?? null, ...i.data }] : [];
      }
      const i = FoundOut.safeParse(input);
      return i.success ? [{ is: "told", seq: k.seq, by: k.by.name, at: s.at, day: k.day, rows: i.data.rows.map((r) => ({ ...r, came: r.came ?? null })) }] : [];
    });
  // A whole second of room: the store keeps seconds, and a file saved just before it was read isn't news.
  const files = said.flatMap((x) => (x.is === "told" && x.rows.some((r) => r.from.some((f) => isFile(f, product))) ? [x] : []));
  const changed = new Map<number, number>();
  if (files.length) {
    const root = await gtm.truth.repoOf(product);
    const at = new Map<string, number | null>();
    const when = (f: string) => at.get(f) ?? at.set(f, lastChanged(root, f)).get(f) ?? null;
    for (const x of files) {
      const then = Date.parse(`${x.at.replace(" ", "T")}Z`) + 1000;
      const times = x.rows.flatMap((r) => r.from.filter((f) => isFile(f, product)).map((f) => when(f) ?? then + 1)).filter((t) => t > then);
      if (times.length) changed.set(x.seq, Math.min(...times));
    }
  }
  return { ...replay(said, changed), changed };
};

const aboutWhat = async (d: Doing): Promise<void> => {
  if (!d.on || !partsOfAddress(d.on).kind) return;
  const t = await readThinking(d.gtm, d.space);
  if (![...t.goals, ...t.ideas].some((x) => x.at === plainAddress(d.on ?? ""))) throw new GtmError("It goes on a goal or an idea, or on the business when it's for neither.", 404, "not_found");
};
export const RESEARCH_ACTS: Record<string, Act> = {
  "look-into": {
    label: "Look into something",
    input: LookInto,
    reads: asked,
    where: "a business, a goal or an idea",
    needs: "nothing",
    then: "You're told which of these are yours to find out, which somebody is on, and what's known already. Nobody else is given yours for a while.",
    undo: "It runs out by itself.",
    shows: (i) => ((x) => [`Look into: ${x.ask.join("; ")}`, x.decides ? `To decide: ${x.decides}` : ""].filter(Boolean).join("\n\n"))(LookInto.parse(i)),
    check: (_, d) => aboutWhat(d),
    async run(_, d) {
      const given = d.seq === null ? [] : ((await readResearch(d.gtm, d.space, d.seq)).given.get(d.seq) ?? []);
      return givenWords(given);
    },
  },
  "found-out": {
    label: "Say what you found out",
    input: FoundOut,
    reads: found,
    where: "a business",
    needs: "nothing",
    then: "Whoever asks the same is given this and doesn't look again, until it's old or what it was read from changes.",
    undo: "Say it again with what's right.",
    shows: (i) => FoundOut.parse(i).rows.map((r) => `${r.ask}: ${answerWords({ ...r, came: r.came ?? null })}`).join("\n"),
    async check(i, d) {
      const { rows } = FoundOut.parse(i);
      if (rows.some((r) => [r.ask, r.says, r.left].some((w) => EMAIL.test(w)))) throw new GtmError("Leave email addresses out. People go in with saw and `who`.", 400, "invalid");
      const files = [...new Set(rows.flatMap((r) => r.from.filter((f) => isFile(f, d.space))))];
      if (!files.length) return;
      const root = await d.gtm.truth.repoOf(d.space);
      const gone = files.filter((f) => !isThere(root, f));
      if (gone.length) throw new GtmError(`There's no ${gone.join(", ")} in this business's folder. \`from\` is a page's link, an address here, or a file by its path from the top of the folder.`, 400, "invalid");
    },
    run: async (i) => ((n) => `Kept: ${n === 1 ? "one thing nobody has" : `${n} things nobody has`} to find out again.`)(FoundOut.parse(i).rows.length),
  },
};

// ---- as the thing every client is shown

const STATE: Record<Standing, State> = {
  held: { id: "held", label: "Somebody is on it", tone: "wait" },
  open: { id: "open", label: "Asked, never answered", tone: "wait" },
  changed: { id: "changed", label: "What it was read from has changed", tone: "bad" },
  old: { id: "old", label: "Out of date", tone: "quiet" },
  known: { id: "known", label: "Known", tone: "good" },
  nothing: { id: "nothing", label: "Looked, nothing there", tone: "quiet" },
};
const ORDER: Standing[] = ["held", "open", "changed", "old", "known", "nothing"];
const thing = (product: string, q: Question, r: Research, now: number): Draft => {
  const is = standingOf(q, now, r.changed);
  const a = q.answer;
  return {
    at: addressOf(product, "research", q.id),
    kind: "research",
    name: q.ask,
    says: a ? answerWords(a) : is === "held" ? `${q.held?.by ?? ""} took it ${minutesAgo(q.held?.since ?? "", now)}.` : "Nobody has said what came of it.",
    state: is === "held" ? { ...STATE.held, label: `${q.held?.by ?? "Somebody"} is on it` } : STATE[is],
    ...(a ? { day: a.day } : {}),
    more: [
      ...(a && a.says.length > 400 ? [a.says] : []),
      ...(q.decides ? [`Worth knowing because: ${q.decides}`] : []),
      ...(q.before ? [`Before that, ${q.before.by} said on ${shortDay(q.before.day)}: ${q.before.says}`] : []),
      ...(a?.from.length ? [`Read from: ${a.from.join(", ")}`] : []),
    ],
    values: [
      ...(a ? [{ id: "by", label: "Found out by", value: a.by }, { id: "good", label: "Good for, in days", value: a.good }] : []),
      ...(a && a.came !== null ? [{ id: "came", label: "Came of it", value: a.came }] : []),
      ...(q.saved ? [{ id: "saved", label: "Times it saved looking again", value: q.saved }] : []),
    ],
    ...(q.for ? { links: [{ as: "for", to: q.for, name: partsOfAddress(q.for).kind || "the business" }] } : {}),
    can: [...(is === "known" || is === "nothing" || is === "held" ? [] : [canDo("look-into")]), canDo("found-out")],
  };
};
export const RESEARCH: Kind = {
  id: "research",
  one: "Question looked into",
  many: "What's been looked into",
  says: "Everything agents and people set out to learn about the business: what's known, what's still open, who's on it now, and whether it still holds.",
  async list(c: Ctx) {
    const r = await readResearch(c.gtm, c.product);
    const now = Date.now();
    return r.questions
      .map((q) => ({ q, n: ORDER.indexOf(standingOf(q, now, r.changed)) }))
      .sort((a, b) => a.n - b.n || (b.q.answer?.seq ?? 0) - (a.q.answer?.seq ?? 0))
      .map(({ q }) => thing(c.product, q, r, now));
  },
  async tells(c: Ctx) {
    const r = await readResearch(c.gtm, c.product);
    const saved = r.questions.reduce((n, q) => n + q.saved, 0);
    return saved ? `Looking again was saved ${saved} time${saved === 1 ? "" : "s"}.` : "";
  },
};
