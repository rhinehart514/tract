// What to do next (docs/specs/one-loop.md): every move worked out from what's true, folded and ranked.
// A move says what to do, why now, what it rests on, the statements one press says, what it could cost
// and how sure it is. Nothing here is stored or written by anyone, and no move is made up: with nothing
// that deserves a person, there are none.

import type { BrandId } from "./brands.ts";
import type { Better } from "./ahead.ts";
import { addDays, shortDay } from "./dates.ts";
import { askFor, type Built } from "./found.ts";

// What one press says, in order: a want (signed by the person, so it starts at once) or their yes to
// something already waiting. An agent can say the wants; only a person's key can answer.
export type Press =
  | { is: "want"; space: string; act: string; on?: string; input: Record<string, unknown> }
  | { is: "answer"; space: string; to: string; digest: string; yes: true };

export interface Rest {
  at: string;
  name: string;
}
// One thing inside a move, with its own press: a yes of its own when it needs judgement.
export interface Item {
  at: string;
  says: string;
  // What a yes covers, in full, so it can be read before it's said.
  shows: string;
  press: Press[];
  // What the button that says it is called.
  yes?: string | undefined;
  // Where who it's for came from, when that's a place with a name.
  place?: BrandId | undefined;
  // For words written to somebody: what they said first, and the wake those words can be changed on.
  theirs?: Theirs | undefined;
  wake?: string | undefined;
}
export interface Theirs {
  who: string;
  // Their exact words, or "" when nobody kept any.
  words: string;
  url: string | null;
  day: string;
}
export type Sure = "known" | "likely" | "guess";
export interface Cost {
  usd: number;
  says: string;
}

// A flow already redrawn, for a person to see in place before they say anything (src/core/ahead.ts).
export interface Change {
  id: Better;
  at: string;
  was: string;
  text: string;
  adds: string[];
  drops: string[];
  // What the yes leaves as it was: how many a day, how much, until when.
  keeps: string;
  // What each new box does (or, for a drawing of their own, each that changed), in words, and everything a yes to running it covers, which is
  // null when it's only drawn. Turning on is a yes over words that were read, so a client shows these and
  // answers only when what it's then asked says exactly the same.
  news: string[];
  shows: string | null;
}

export type MoveKind = "money" | "waits-on-you" | "untrue" | "keep" | "fell" | "your-ask" | "want-idle" | "due" | "post" | "read" | "answer" | "asked" | "lost-proof" | "flow" | "connect" | "changes" | "words" | "quiet" | "elsewhere" | "rose" | "paperwork" | "missing";

export interface Move {
  id: string;
  // The business, or "" when it's about several.
  space: string;
  kind: MoveKind;
  // The move in plain words.
  move: string;
  why: string;
  // The button.
  label: string;
  // What one press says. Empty when it needs reading first: then `open` says where.
  press: Press[];
  open: string | null;
  rests: Rest[];
  cost: Cost;
  sure: { level: Sure; says: string };
  items: Item[];
  change?: Change | undefined;
  weight: number;
  // What doing this one takes from the others listed: the same money, or the same person's attention.
  competes?: string;
}

// ---- facts

export interface Fell {
  space: string;
  business: string;
  at: string;
  // "Google search views".
  what: string;
  day: string;
  before: number;
  after: number;
  // The parts of the site it was mostly in.
  where: { name: string; before: number; after: number }[];
  // Changes shipped in the week before, and ones to those same parts.
  shipped: number;
  near: Rest[];
  // Somebody is already looking, or something was done about it.
  onIt: boolean;
}

export interface Waits {
  space: string;
  business: string;
  at: string;
  // The gate item's id, or "ask" for something asked for through the protocol.
  id: string;
  // Its kind (src/core/types.ts), or "ask".
  kind: string;
  title: string;
  sub: string;
  shows: string;
  digest: string | null;
  // What the yes does (approve, use and so on), where there is one.
  act?: string | undefined;
  place?: BrandId | undefined;
  // Safe, undoable and no judgement needed (proof only, or a change already in place).
  tidy: boolean;
  // ("message": words a flow wrote for one person, waiting.)
  // For finds: how many people, and how many have a reply drafted.
  people: number;
  // Of those, how many are only listed somewhere and haven't said anything.
  listed?: number;
  drafted: number;
  // For an ask: who asked, and whether it was the person themselves.
  by: string;
  own: boolean;
  theirs?: Theirs | undefined;
  wake?: string | undefined;
}

export interface Wanting {
  space: string;
  business: string;
  at: string;
  says: string;
  day: string;
  forks: number;
  // Forks still going.
  live: number;
  // Somebody is on it, or it waits for an agent to take it.
  busy: boolean;
  // It has a measure, a day or money of its own, so work starts on it without an approach.
  plain?: boolean;
  due?: string;
}

export interface Judged {
  space: string;
  business: string;
  at: string;
  name: string;
  call: "keep" | "stop" | "due";
  says: string;
  press: Press[];
}

export interface Posted {
  space: string;
  business: string;
  at: string;
  who: string;
  on: string;
}

export interface Flowing {
  space: string;
  business: string;
  fix: "money" | "winner" | "price" | "leak" | "out" | "changed";
  name: string;
  says: string;
  weight: number;
  at: string;
  press: Press[];
  change?: Change | undefined;
}

export interface Elsewhere {
  space: string;
  business: string;
  at: string;
  name: string;
  says: string;
  press: Press[];
}

// A business with nothing drawn yet, and what its folder shows is between it and money.
export interface Missed {
  space: string;
  business: string;
  built: Pick<Built, "is" | "says" | "next">;
}

export interface Rose extends Omit<Fell, "onIt" | "shipped" | "near"> {
  onIt: boolean;
}

export interface Facts {
  today: string;
  fells: Fell[];
  roses: Rose[];
  waits: Waits[];
  wants: Wanting[];
  judged: Judged[];
  posted: Posted[];
  flows: Flowing[];
  elsewhere: Elsewhere[];
  missing: Missed[];
  // What agents' work can start on right now: whether an agent can start here, and what's left today.
  agents: { can: boolean; left: number; daily: number };
}

// ---- words

const usd = (n: number): string => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;
const num = (n: number): string => (Math.abs(n) >= 10 ? Math.round(n).toLocaleString("en-US") : String(Math.round(n * 10) / 10));
export const plural = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const list = (xs: string[]): string => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1) ?? ""}`);
const clip = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const capital = (s: string): string => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;
const possessive = (name: string): string => `${name}${name.endsWith("s") ? "'" : "'s"}`;

const RUN_USD = 1;
const CHANGE_USD = 2;
const FREE: Cost = { usd: 0, says: "Costs nothing." };
// What agents' work could cost, and what happens when none can start.
export const agentCost = (a: Facts["agents"], runs: number, each = RUN_USD): Cost => {
  if (!a.can) return { usd: 0, says: "No agent can start from this computer, so it waits for the next one that connects." };
  if (a.left < 0.01) return { usd: 0, says: `Today's ${usd(a.daily)} for agent work is spent, so it waits for the next agent that connects.` };
  const most = Math.min(runs * each, a.left);
  return { usd: Math.round(most * 100) / 100, says: `Up to ${usd(Math.round(most * 100) / 100)} of agent work, out of the ${usd(Math.round(a.left * 100) / 100)} left today.` };
};

const answer = (w: Waits): Press[] => (w.digest ? [{ is: "answer", space: w.space, to: w.at, digest: w.digest, yes: true }] : []);
// A line that tells one thing from the next: a reworded fact says its new words, a draft says why it was written.
const saying = (w: Waits): string => {
  const copy = /^Read .+?'s words for the (.+)$/.exec(w.title)?.[1];
  if (copy) return `${capital(copy)}${w.sub ? `: ${clip(w.sub.split(/(?<=[.;])\s/)[0]?.replace(/[.;]$/, "") ?? "", 110)}` : ""}`;
  const reworded = /suggests: (“.+”) now proven by /.exec(w.title)?.[1];
  return reworded ? `${w.tidy ? "Better proof for" : "New words:"} ${reworded}` : w.title;
};
const itemOf = (w: Waits, many: boolean): Item => ({ at: w.at, says: many ? `${w.business}: ${saying(w)}` : saying(w), shows: w.shows, press: answer(w), ...(w.act === "use" ? { yes: "Use these words" } : {}), ...(w.place ? { place: w.place } : {}), ...(w.theirs ? { theirs: w.theirs } : {}), ...(w.wake ? { wake: w.wake } : {}) });
const restOf = (w: Waits): Rest => ({ at: w.at, name: clip(w.title, 120) });

// ---- which shape each waiting thing is

// A prediction is asked inside the move that needs it, a commit check is setup, and a board nobody draws
// any more has nothing to say: none of these is put to a person here.
// Keeping and stopping a version is worked out with its numbers (judged), not from the list.
const skip = (w: Waits): boolean => w.kind === "bet" || w.kind === "call" || w.kind === "setup" || w.kind === "advice" || w.kind === "ship" || (w.kind === "proposal" && !w.digest);

const shapeOf = (w: Waits): "paperwork" | "answer" | "read" | "lost" | "facts" | "changes" | "words" | "untrue" | "asked" | "your-ask" | "person" | "post" | "connect" | "messages" | null => {
  if (w.kind === "message") return "messages";
  if (w.kind === "ask") return w.own ? "your-ask" : "asked";
  if (w.id.startsWith("fact-lost-")) return "lost";
  if (w.tidy) return "paperwork";
  if (w.kind === "post") return "post";
  if (w.kind === "alert") return "untrue";
  if (w.kind === "person") return "person";
  if (w.kind === "find") return w.id === "finds-to-answer" || !w.drafted ? "answer" : "read";
  if (w.kind === "copy" || w.id === "replies" || w.id.startsWith("approve-") || w.id.startsWith("item-") || w.kind === "asked") return "read";
  // A count with nothing to say yes to is a step only the person can take, like connecting a payment account.
  if (w.kind === "count" && !w.digest) return w.title.startsWith("Nothing has counted") ? null : "connect";
  if (w.kind === "change" || w.kind === "count") return "changes";
  if (w.kind === "fact") return "facts";
  if (w.kind === "proposal") return "words";
  return null;
};

// ---- the moves

const RANK: Record<MoveKind, number> = {
  money: 2000, "waits-on-you": 1900, untrue: 1800, keep: 1700, fell: 1600, "your-ask": 1500, "want-idle": 1400, due: 1300,
  post: 1200, read: 1100, answer: 1000, asked: 900, "lost-proof": 800, flow: 700, connect: 650, missing: 640, changes: 600, words: 500, quiet: 400, elsewhere: 300, rose: 200, paperwork: 100,
};
// How long a fall stays worth putting first, and how big it has to be.
const RECENT = 30;
const RISE_RECENT = 14;
const RISE_TIMES = 3;
const QUIET_DAYS = 5;
// With this many better moves, a rise is only good news and waits.
const CROWDED = 5;

const fellMoves = (f: Facts): Move[] => {
  const since = addDays(f.today, -RECENT);
  const by = new Map<string, Fell[]>();
  for (const x of f.fells) if (!x.onIt && x.day >= since) by.set(x.space, [...(by.get(x.space) ?? []), x]);
  return [...by.values()].map((all): Move => {
    // The worst one leads, the others are said under it: one business, one thing to look into.
    const [x, ...rest] = all.sort((a, b) => b.before - b.after - (a.before - a.after)) as [Fell, ...Fell[]];
    const pct = Math.round((1 - x.after / Math.max(1, x.before)) * 100);
    const parts = x.where.slice(0, 2);
    const went = parts.map((p, i) => (i ? `${p.name.toLowerCase()} from ${num(p.before)} to ${num(p.after)}` : `${capital(p.name)} went from ${num(p.before)} to ${num(p.after)} a day`));
    const first = parts.length ? `${went.join(" and ")}, so I'd look there first.` : "";
    const changed = x.shipped ? `${plural(x.shipped, "change")} shipped in the week before. Close in time isn't the cause.` : "";
    const also = rest[0] ? `${rest[0].what} fell too, on ${shortDay(rest[0].day)}.` : "";
    const ask = `Find out why ${possessive(x.business)} ${x.what} fell ${pct}% on ${shortDay(x.day)}: about ${num(x.before)} a day before, about ${num(x.after)} after.${parts.length ? ` Start with ${list(parts.map((p) => p.name))}.` : ""} Check those pages load and can be indexed, and what changed just before. Say what you found and what you'd do. Change nothing.`;
    return {
      id: `fell-${x.space}`, space: x.space, kind: "fell",
      move: `Find out why ${possessive(x.business)} ${x.what} fell ${pct}%`,
      why: [`About ${num(x.before)} a day before ${shortDay(x.day)}, about ${num(x.after)} since.`, first, changed, also].filter(Boolean).join(" "),
      label: "Find out why",
      press: [{ is: "want", space: x.space, act: "work", on: x.at, input: { ask } }],
      open: x.at,
      rests: [{ at: x.at, name: `${x.what} fell ${pct}% on ${shortDay(x.day)}` }, ...x.near.slice(0, 3)],
      cost: agentCost(f.agents, 1),
      sure: { level: "known", says: "The fall is read from the numbers. Why it happened isn't known yet." },
      items: [],
      weight: pct + Math.max(0, 30 - (Date.parse(f.today) - Date.parse(x.day)) / 86_400_000),
    };
  });
};

const roseMoves = (f: Facts): Move[] => {
  const since = addDays(f.today, -RISE_RECENT);
  return f.roses
    .filter((x) => !x.onIt && x.day >= since && x.before > 0 && x.after / x.before >= RISE_TIMES)
    .map((x): Move => {
      const times = Math.round((x.after / x.before) * 10) / 10;
      return {
        id: `rose-${x.space}`, space: x.space, kind: "rose",
        move: `See what made ${possessive(x.business)} ${x.what} rise ${times} times`,
        why: `About ${num(x.before)} a day before ${shortDay(x.day)}, about ${num(x.after)} since. If it was something you did, there's more of it to do.`,
        label: "Find out why",
        press: [{ is: "want", space: x.space, act: "work", on: x.at, input: { ask: `Find out what made ${possessive(x.business)} ${x.what} rise ${times} times on ${shortDay(x.day)} and how to do more of it. Say what you found and what you'd do. Change nothing.` } }],
        open: x.at,
        rests: [{ at: x.at, name: `${x.what} rose on ${shortDay(x.day)}` }],
        cost: agentCost(f.agents, 1),
        sure: { level: "known", says: "The rise is read from the numbers. What caused it isn't known yet." },
        items: [],
        weight: times,
      };
    });
};

const LOST = "Find where the code proves these facts now, and suggest the change for each:";
export const lostAsk = (facts: { id: string; says: string }[]): string =>
  `${LOST}\n${facts.map((x) => `- ${x.id}: ${x.says}`).join("\n")}\nUse propose_fact_change: a new proof (path#phrase), new words, or drop: true. Change nothing else.`;
export const isLostAsk = (instruction: string): boolean => instruction.includes(LOST);
const factOf = (title: string): string => /“(.+)”/.exec(title)?.[1] ?? title;

const waitMoves = (f: Facts): Move[] => {
  const by = new Map<string, Waits[]>();
  const put = (k: string, w: Waits) => by.set(k, [...(by.get(k) ?? []), w]);
  for (const w of f.waits) {
    if (skip(w)) continue;
    const shape = shapeOf(w);
    if (!shape) continue;
    // What's one business's job goes by business; what's one kind of judgement goes together.
    put(shape === "answer" || shape === "read" ? `${shape} ${w.space}` : shape === "your-ask" || shape === "person" || shape === "connect" ? `${shape} ${w.at}` : shape, w);
  }
  const out: Move[] = [];
  for (const [key, ws] of by) {
    const shape = key.split(" ")[0] as NonNullable<ReturnType<typeof shapeOf>>;
    const [w] = ws as [Waits, ...Waits[]];
    const spaces = [...new Set(ws.map((x) => x.space))];
    const names = [...new Set(ws.map((x) => x.business))];
    const many = spaces.length > 1;
    const space = many ? "" : w.space;
    const items = ws.map((x) => itemOf(x, many));
    const rests = ws.slice(0, 8).map(restOf);
    const base = { space, items, rests, press: [] as Press[], open: w.at as string | null };
    switch (shape) {
      case "paperwork": {
        const proofs = ws.filter((x) => x.kind !== "proposal" || !x.id.startsWith("run-"));
        const kept = ws.length - proofs.length;
        // One yes may stand for several facts, so what's counted is what's shown.
        const facts = proofs.reduce((n, x) => n + (/^The code proves (\d+) facts/.exec(x.title) ? Number(/^The code proves (\d+) facts/.exec(x.title)?.[1]) : 1), 0);
        const move = facts && kept ? `Accept better proof for ${plural(facts, "fact")}, and keep what agents added` : facts ? `Accept better proof for ${plural(facts, "fact")}` : `Keep ${plural(kept, "thing")} agents added`;
        out.push({ ...base, id: "paperwork", kind: "paperwork", move, why: `Nothing changes what you say or reaches anyone, and each can be undone. ${list(names)}.`, label: "Accept them", press: ws.flatMap(answer), cost: FREE, sure: { level: "known", says: "Each one only changes what a fact points at, or keeps what's already there." }, weight: ws.length });
        break;
      }
      case "lost": {
        const running = names;
        const each = spaces.map((s): Press => ({ is: "want", space: s, act: "work", on: s, input: { ask: lostAsk(ws.filter((x) => x.space === s).map((x) => ({ id: x.at.split("/").at(-1)?.replace(/^fact-lost-/, "") ?? "", says: factOf(x.title) }))) } }));
        out.push({ ...base, id: "lost-proof", kind: "lost-proof", move: `${plural(ws.length, "thing you say", "things you say")} about ${list(running)} ${ws.length === 1 ? "has" : "have"} lost ${ws.length === 1 ? "its" : "their"} proof`, why: `Copy that states ${ws.length === 1 ? "it" : "them"} may no longer be true. An agent can find where the code does ${ws.length === 1 ? "it" : "each"} now; you accept what it finds.`, label: "Find the proof", press: each, items: ws.map((x) => ({ ...itemOf(x, many), press: [] })), cost: agentCost(f.agents, spaces.length), sure: { level: "known", says: "The code each one pointed at is gone or changed." }, weight: ws.length });
        break;
      }
      case "answer": {
        const people = ws.reduce((n, x) => n + x.people, 0);
        const listed = ws.reduce((n, x) => n + (x.listed ?? 0), 0);
        const asked = people - listed;
        const replies = `Draft replies to ${plural(asked, "person", "people")} ${w.business} could answer`;
        const move = !listed ? replies : !asked ? `Draft messages to ${listed} on file for ${w.business}` : `${replies}, and messages to ${listed} on file`;
        const who = !listed ? "They said so in public and nobody has written back." : `${asked ? `${asked} said so in public and nobody has written back. ` : ""}${listed} ${listed === 1 ? "is a listing or a company's own site, and hasn't" : "are listings or companies' own sites, and haven't"} said anything to you.`;
        const sure = !listed ? "What they said is quoted. Whether they'd buy is a guess." : "What's quoted from a listing is about them, not from them. Whether they'd buy is a guess.";
        out.push({ ...base, id: `answer-${w.space}`, kind: "answer", move, why: `${w.sub ? `${w.sub} ` : ""}${who} You read every one before it goes anywhere.`, label: listed ? "Draft them" : "Draft replies", press: ws.flatMap(answer), cost: agentCost(f.agents, ws.length), sure: { level: "guess", says: sure }, weight: people });
        break;
      }
      case "read": {
        const n = ws.reduce((t, x) => t + (x.drafted || 1), 0);
        const about = ws.filter((x) => x.kind === "find").map((x) => /about (.+?)(?:, and \d+ [^:]*)?:/.exec(x.title)?.[1] ?? "").filter(Boolean);
        const other = ws.filter((x) => x.kind === "copy").length;
        const what = about.length ? `Replies to people asking about ${list(about.map((a) => `“${a}”`))}${other ? `, and ${plural(other, "other piece")} of writing` : ""}. ` : "The words are written. ";
        out.push({ ...base, id: `read-${w.space}`, kind: "read", move: `Read the ${n === 1 ? "draft" : `${n} drafts`} waiting for ${w.business}`, why: `${what}Nothing goes out until you say so, and you send it yourself.`, label: "Read them", cost: FREE, sure: { level: "guess", says: "Drafted by an agent: the words are yours to check." }, weight: n });
        break;
      }
      case "facts":
        out.push({ ...base, id: "facts", kind: "words", move: ws.length === 1 ? w.title : `Say whether ${ws.length} things are true`, why: `Only you can vouch for ${ws.length === 1 ? "it" : "them"}, so ${ws.length === 1 ? "it can't" : "they can't"} be used in copy until you do.`, label: ws.length === 1 ? "Yes, it's true" : "Go through them", press: ws.length === 1 ? answer(w) : [], cost: FREE, sure: { level: "guess", says: "Nothing in the code proves these." }, weight: ws.length });
        break;
      case "changes": {
        const one = ws.length === 1;
        const title = w.title.replace(/^Change the product: /, "");
        out.push({ ...base, id: "changes", kind: "changes", move: one ? `Start: ${title}` : `${ws.length} changes to ${list(names)} are ready to start`, why: one ? (w.sub || "An agent makes it in a copy of the repo and opens a pull request you merge.") : "An agent makes each one in a copy of the repo and opens a pull request. Nothing changes until you merge it.", label: one ? "Start it" : "Choose", press: one ? answer(w) : [], cost: agentCost(f.agents, ws.length, CHANGE_USD), sure: { level: "likely", says: "Proposed by an agent from what's in the product. Whether it helps shows afterwards." }, weight: ws.length });
        break;
      }
      case "words":
        out.push({ ...base, id: "words", kind: "words", move: ws.length === 1 ? `Decide: ${clip(saying(w).replace(/^New words:/, "new words,"), 90)}` : `${ws.length} new ways to say what you sell are waiting on you`, why: ws.length === 1 ? (w.sub || "It changes what your product says about itself.") : `For ${list(names)}. Each changes what a product says about itself, so each has its own yes.`, label: ws.length === 1 ? "Yes" : "Read them", press: ws.length === 1 ? answer(w) : [], cost: FREE, sure: { level: "guess", says: "Suggested by an agent. It's your wording to judge." }, weight: ws.length });
        break;
      case "untrue":
        out.push({ ...base, id: "untrue", kind: "untrue", move: ws.length === 1 ? w.title : `${ws.length} things you've put out are no longer true`, why: "Words that already reached people say something the product no longer does.", label: "Fix the words", press: ws.flatMap(answer), cost: agentCost(f.agents, ws.length), sure: { level: "known", says: "Checked against the code." }, weight: ws.length });
        break;
      case "person":
        out.push({ ...base, id: `person-${w.space}-${w.id}`, kind: "waits-on-you", move: w.title, why: `${w.sub}${w.sub.endsWith(".") ? "" : "."} They answered and haven't heard back.`, label: "Draft a reply", press: answer(w), cost: agentCost(f.agents, 1), sure: { level: "known", says: "Their words are in the record." }, weight: 1 });
        break;
      case "connect":
        {
          const [, tool, who, what] = /^Grant (.+?) to (.+?) to count (.+?)(?: on .+)?$/.exec(w.title) ?? [];
          out.push({ ...base, id: `connect-${w.space}-${w.id}`, kind: "connect", move: tool ? `Connect ${tool} so ${possessive(who ?? w.business)} ${what ?? ""} get counted` : w.title, why: tool ? `Nothing connected can see ${what ?? "them"} yet, so there's no number to say whether it's working.` : w.sub, label: "See how", cost: FREE, sure: { level: "known", says: "Read from what's connected." }, weight: 1 });
        }
        break;
      case "messages": {
        const n = ws.length;
        out.push({ ...base, id: "messages", kind: "read", move: n === 1 ? `Read the message written ${w.title.split(":")[0]?.replace(/^To /, "for ") ?? ""}` : `Read the ${n} messages written for people at ${list(names)}`, why: `${n === 1 ? "It's" : "They're"} written and the flow is waiting. Nothing goes out until you say so, and you send it yourself.`, label: n === 1 ? "Read it" : "Read them", cost: FREE, sure: { level: "guess", says: "Drafted by an agent: the words are yours to check." }, weight: n });
        break;
      }
      case "post":
        out.push({ ...base, id: "post", kind: "post", move: ws.length === 1 ? w.title : `Post the ${ws.length} messages you already said yes to`, why: "They're approved. Sending them is the part only you can do.", label: "See them", cost: FREE, sure: { level: "known", says: "You approved the words." }, weight: ws.length });
        break;
      case "asked": {
        const one = ws.length === 1;
        out.push({ ...base, id: "asked", kind: "asked", move: one ? `${w.by} asks: ${clip(w.title, 90)}` : `${ws.length} things agents asked for are waiting on you`, why: one ? "An agent asked, so it waits for your yes." : `${list([...new Set(ws.map((x) => x.by))])} asked. Each has its own yes.`, label: one ? "Yes" : "Go through them", press: one ? answer(w) : [], cost: agentCost(f.agents, ws.length), sure: { level: "guess", says: "An agent's idea of what to do." }, weight: ws.length });
        break;
      }
      case "your-ask":
        out.push({ ...base, id: `ask-${w.space}-${w.at.split("/").at(-1) ?? ""}`, kind: "your-ask", move: `Start what you asked for: ${clip(w.title, 90)}`, why: `You asked in ${w.business} and it hasn't started.`, label: "Start it", press: answer(w), cost: agentCost(f.agents, 1), sure: { level: "known", says: "Your own words." }, weight: 1 });
        break;
      default:
        break;
    }
  }
  return out;
};

const wantMoves = (f: Facts): Move[] =>
  f.wants
    .filter((w) => w.live === 0 && !w.busy)
    .map((w): Move => w.plain && !w.forks ? {
      id: `want-${w.space}-${w.at.split("/").at(-1) ?? ""}`, space: w.space, kind: "want-idle",
      move: `Nobody has picked up “${clip(w.says, 70)}”`,
      why: w.due ? `For ${w.business}, due ${shortDay(w.due)}.` : `For ${w.business}, wanted since ${shortDay(w.day)}.`,
      label: "Put an agent on it",
      press: [{ is: "want", space: w.space, act: "work", on: w.at, input: { ask: `Get on with “${clip(w.says, 400)}”. Pick it up first, say what you did, and hand it off with a note if you stop.` } }],
      open: w.at, rests: [{ at: w.at, name: clip(w.says, 120) }],
      cost: agentCost(f.agents, 1),
      sure: { level: "known", says: "Nobody has said they’re on it." },
      items: [],
      // The sooner it's due, the higher.
      weight: w.due ? 3 + 1 / Math.max(1, (Date.parse(w.due) - Date.parse(f.today)) / 86_400_000) : 2,
    } : {
      id: `want-${w.space}-${w.at.split("/").at(-1) ?? ""}`, space: w.space, kind: "want-idle",
      move: w.forks ? `Try another way to get “${clip(w.says, 70)}”` : `Nothing is trying “${clip(w.says, 70)}” yet`,
      why: w.forks ? `Every way tried for ${w.business} has stopped.` : `You wanted it on ${shortDay(w.day)} and nobody has found a way yet.`,
      label: "Find ways",
      press: [{ is: "want", space: w.space, act: "explore", on: w.at, input: { looking: "" } }],
      open: w.at, rests: [{ at: w.at, name: clip(w.says, 120) }],
      cost: agentCost(f.agents, 1),
      sure: { level: "known", says: "Nobody has said they’re on it." },
      items: [],
      weight: w.forks ? 1 : 2,
    });

const judgedMoves = (f: Facts): Move[] =>
  f.judged.map((j): Move => ({
    id: `${j.call}-${j.space}-${j.at.split("/").at(-1) ?? ""}`, space: j.space,
    kind: j.call === "keep" ? "keep" : "due",
    move: j.call === "keep" ? `Keep ${j.name}` : j.call === "stop" ? `Stop ${j.name}` : `Keep ${j.name} or stop it`,
    why: j.says,
    label: j.call === "keep" ? "Keep it" : j.call === "stop" ? "Stop it" : "Look",
    press: j.press, open: j.at, rests: [{ at: j.at, name: j.name }],
    cost: FREE,
    sure: { level: j.call === "keep" ? "known" : "likely", says: j.call === "keep" ? "A payment is on it." : "From what came back against what you said would count." },
    items: [], weight: 1,
  }));

const postedMoves = (f: Facts): Move[] => {
  const quiet = f.posted.filter((p) => p.on <= addDays(f.today, -QUIET_DAYS));
  if (!quiet.length) return [];
  const by = new Map<string, Posted[]>();
  for (const p of quiet) by.set(p.space, [...(by.get(p.space) ?? []), p]);
  return [...by.values()].map((ps): Move => {
    const [p] = ps as [Posted, ...Posted[]];
    const oldest = ps.map((x) => x.on).sort()[0] ?? p.on;
    return {
      id: `quiet-${p.space}`, space: p.space, kind: "quiet",
      move: `${plural(ps.length, "person", "people")} you wrote to for ${p.business} ${ps.length === 1 ? "hasn't" : "haven't"} answered`,
      why: `The oldest was posted ${shortDay(oldest)}. If they did answer, say so here; if not, one short follow-up.`,
      label: "See them", press: [], open: p.at, rests: ps.slice(0, 5).map((x) => ({ at: x.at, name: x.who })),
      cost: FREE, sure: { level: "known", says: "Nothing has come back that was written down." },
      items: ps.map((x) => ({ at: x.at, says: `${x.who}, posted ${shortDay(x.on)}`, shows: "", press: [] })), weight: ps.length,
    };
  });
};

const FIX_KIND: Record<Flowing["fix"], MoveKind> = { money: "money", winner: "flow", price: "flow", leak: "flow", out: "flow", changed: "flow" };
const FIX_LABEL: Record<Flowing["fix"], string> = { money: "Answer them", winner: "Keep the winner", price: "Try it", leak: "Fix it", out: "Turn it on again", changed: "Yes, run it" };
const oneFlow = (f: Facts, x: Flowing): Move => ({
    id: `${x.fix}-${x.space}-${x.at.split("/").at(-1) ?? ""}`, space: x.space, kind: FIX_KIND[x.fix],
    move: x.name, why: x.says, label: !x.press.length ? "Look" : x.change ? (x.press.some((p) => p.is === "want" && p.act === "turn-on") ? "Yes, run it" : "Add it") : FIX_LABEL[x.fix], press: x.press, open: x.at,
    rests: [{ at: x.at, name: x.name }], cost: x.fix === "leak" && !x.change ? agentCost(f.agents, 1) : FREE,
    sure: { level: "known", says: "Counted from what the flow did." }, items: [], ...(x.change ? { change: x.change } : {}), weight: x.weight,
});
// Several flows stalling with nothing drawn for them is one thing to fix, with every one of them named.
const flowMoves = (f: Facts): Move[] => {
  const leaks = f.flows.filter((x) => x.fix === "leak" && !x.change).sort((a, b) => b.weight - a.weight);
  const [worst] = leaks;
  if (!worst || leaks.length < 2) return f.flows.map((x) => oneFlow(f, x));
  const spaces = [...new Set(leaks.map((x) => x.space))];
  const one: Move = {
    ...oneFlow(f, worst), id: "leaks", space: spaces.length > 1 ? "" : worst.space,
    move: `People stall in ${leaks.length} flows`,
    why: `The worst is in ${worst.business}: ${worst.name}.`,
    label: "Fix them", press: leaks.flatMap((x) => x.press), open: worst.at,
    rests: leaks.slice(0, 8).map((x) => ({ at: x.at, name: `${x.business}: ${x.name}` })),
    cost: agentCost(f.agents, leaks.length),
    items: leaks.map((x) => ({ at: x.at, says: `${x.business}: ${x.name}`, shows: x.says, press: x.press })),
  };
  return [...f.flows.filter((x) => !leaks.includes(x)).map((x) => oneFlow(f, x)), one];
};

const elsewhereMoves = (f: Facts): Move[] =>
  f.elsewhere.slice(0, 1).map((x): Move => ({
    id: `elsewhere-${x.space}`, space: x.space, kind: "elsewhere", move: `Try “${x.name}” in ${x.business}`, why: x.says, label: "Draw it here",
    press: x.press, open: x.at, rests: [{ at: x.at, name: x.name }], cost: FREE,
    sure: { level: "guess", says: "It worked somewhere else; it may not work here." }, items: [], weight: 1,
  }));

const missingMoves = (f: Facts): Move[] =>
  f.missing.map(({ space, business, built }): Move => {
    const { ask, does } = askFor(built);
    return {
      id: `missing-${space}`, space, kind: "missing", move: built.next, why: does, label: "Have it done",
      press: [{ is: "want", space, act: "work", on: space, input: { ask } }], open: null, rests: [{ at: space, name: business }], cost: agentCost(f.agents, 1),
      sure: { level: "likely", says: `${built.says} Read from its files, which can't show everything.` }, items: [], weight: 1,
    };
  });

export const rankMoves = (ms: Move[]): Move[] => [...ms].sort((a, b) => RANK[b.kind] - RANK[a.kind] || b.weight - a.weight || a.id.localeCompare(b.id));

// Said on each one that takes something others here also take, so choosing it shows what it's chosen over.
const contested = (ms: Move[], a: Facts["agents"]): Move[] => {
  const paid = ms.filter((m) => m.cost.usd > 0);
  const yes = ms.filter((m) => m.press.some((p) => p.is === "answer"));
  const wanted = paid.reduce((n, m) => n + m.cost.usd, 0);
  return ms.map((m) => {
    const says = [
      m.cost.usd > 0 && paid.length > 1 ? `Shares today's ${usd(Math.round(a.left * 100) / 100)} with ${plural(paid.length - 1, "other move")} here${wanted > a.left ? `, which together could cost ${usd(Math.round(wanted * 100) / 100)}: not all of them fit` : ""}.` : "",
      m.press.some((p) => p.is === "answer") && yes.length > 1 ? `Takes your attention, as ${plural(yes.length - 1, "other move")} here ${yes.length === 2 ? "does" : "do"}.` : "",
    ].filter(Boolean).join(" ");
    return says ? { ...m, competes: says } : m;
  });
};

export const movesOf = (f: Facts): Move[] => {
  const main = [...fellMoves(f), ...waitMoves(f), ...wantMoves(f), ...judgedMoves(f), ...postedMoves(f), ...flowMoves(f), ...elsewhereMoves(f), ...missingMoves(f)];
  return contested(rankMoves(main.length < CROWDED ? [...main, ...roseMoves(f)] : main), f.agents);
};
