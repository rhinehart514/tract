// A sentence that asks to see things, read into panes (docs/adr/0055). Kinds by the words people use
// (./panes.ts), conditions, relations, businesses and a form. Only what it says: a word that names
// nothing is said back once, never matched against what's on record. Null for a question, an aim or an
// instruction, which go where they went before. Plain code, no model. Pure.

import { meantBy, type Named } from "./naming.ts";
import { PANE_KINDS, paneId, paneKind, widths, within, type Form, type PaneKind, type Where } from "./panes.ts";
import type { Surface } from "./workspace.ts";

export interface PaneSaid {
  id: string;
  kind: string;
  name: string;
  // What was understood about it: "late", "replied", "over:500", "way:in", "state:paused".
  tags: string[];
  where: Where[];
  group?: string;
  order?: { by: string; up?: boolean };
  as?: Form;
  // The months laid out, for something being planned: "@nextquarter".
  span?: string;
  // The pane whose picks narrow it.
  follows?: string;
}
export interface PanesSaid {
  name: string;
  panes: PaneSaid[];
  // "*": every business. Null: wherever it's opened.
  on: string | null;
  // The businesses named, when there are several.
  only: string[];
  // Words that carried meaning and named nothing.
  unread: string[];
  // Something was to be left out and it couldn't be told what: nothing is made, and this is said.
  refuses?: string;
}

// Short ways of writing, spelled out before anything is read.
const SHORT: Record<string, string> = { shwo: "show", sho: "show", pls: "please", plz: "please", qtr: "quarter", qtrs: "quarter", n: "and", "&": "and", wat: "what", wut: "what", ppl: "people", abt: "about", msgs: "messages", objs: "objectives", obj: "objectives", mo: "month", wk: "week", yr: "year", w: "with", thier: "their", recieved: "received" };
// Words a pane or a condition is read from: one letter wrong, missing, extra or swapped still reads.
const SPELLED = "objectives objective goals targets priorities milestones approaches approach strategies experiments people contacts relationships customers prospects subscribers money revenue payments expenses spending budgets evidence research offers pricing claims drafts emails messages approvals authority receipts lessons flows automations changes numbers metrics problems overdue paused stopped finished running replied unpaid waiting business businesses".split(" ");
const oneOff = (a: string, b: string): boolean => {
  if (a === b || Math.abs(a.length - b.length) > 1 || a[0] !== b[0]) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
};
// Real words one letter from one of those, left as they are.
const REAL = new Set("changed charges chances planned waited wanting stopper moneys metric office offer often later pointed panes drafted claimed goes paid said plays pays posts people messaged emailed drafted contacted invoiced".split(" "));
const respelled = (text: string, names: ReadonlySet<string>): string =>
  text.replace(/&/g, " and ").replace(/(?<![a-z0-9$#'])[a-z]+(?![a-z0-9'])/g, (w) => {
    const short = SHORT[w];
    if (short) return short;
    if (w.length < 6 || names.has(w) || REAL.has(w) || SPELLED.includes(w) || SPELLED.includes(`${w}s`) || SPELLED.includes(w.replace(/s$/, ""))) return w;
    const near = SPELLED.filter((v) => oneOff(w, v));
    return near.length && near.every((v) => v.replace(/s$/, "") === (near[0] as string).replace(/s$/, "")) ? (near[0] as string) : w;
  });

// Asked, or ordered: those go to the answer, the agent or the environment an aim composes.
const QUESTION = /\?\s*$|^(why|how|is|are|am|was|were|did|does|do|has|have|had|should|would|could|can|will|when|who('s| is| are)|what('s| is| are| should| would| could| happened| changed| experiments)|which (way|business|one))\b/;
// A number that went wrong, or more of something wanted: that's to be looked into or worked at.
const TROUBLE = /\b(fell|dropp(ed|ing)|falling|went down|(is|are) down|broke|plunged|cratered)\b|\b(more|fewer) (customers|buyers|sales|users|visitors|traffic|revenue|sign[- ]?ups)\b/;
const ORDER = /^(please )?(can you |could you )?(write|draft|send|email|post|publish|ask|have|tell|get|find|research(?! and\b|,)|run|build|add|improve|increase|reach|sell|grow|redesign|rewrite|prepare|prep|start|stop|launch|fix|clean|investigate|ship|implement|optimi[sz]e|help|follow|understand|validate|dig(?! up\b)|look into)\b|^(please )?(make|create|set up)\b(?!( me)?( a| an)? ([a-z]+ )?(place|view|screen|board|dashboard|workspace|room|space|table))|^i (want|need) to (?!see|look at|compare|track|review|plan|watch|manage)/;
// A number of things to be made or found is work, not something to look at.
const WANTED = /\b(\d[\d,]*|one|two|three|four|five|six|ten|a (handful|few|hundred|thousand)( of)?)\s+(?!days?\b|weeks?\b|months?\b|years?\b)([a-z/-]+\s+)?(things?|experiments?|tests?|bets?|ideas?|ways?|options?|people|buyers?|customers?|leads?|users?|subscribers?|kits?|sales?|visitors?)\b/;

const PLACE = "(place|view|screen|board|dashboard|workspace|room|space|table|kanban|timeline|diagram|drawing)";
const FRAME = new RegExp(`\\b(show( me)?|see|list|view|open|pull up|bring up|give me|let me|put|lay out|i('d| would)? (want|need|like) to( see| look at)?|somewhere( to)?|(a|an) ([a-z]+ )?${PLACE}|kanban|compare|track|watch|keep an eye on|review|plan|manage|work through|go through|set up)\\b`, "g");
// What a kind is called the long way round.
const LONG: { re: RegExp; kind: string; tags: string[] }[] = [
  { re: /\b(things?|stuff|what) (we|i|agents?|you) (did|done|sent|posted) (outside|out there)\b|\bwhat (went|happened) outside\b/g, kind: "receipt", tags: [] },
  { re: /\b((money |cash )?(that'?s )?coming in|what'?s? (has )?c[oa]me in|what (we|i) (made|earned))\b/g, kind: "money", tags: ["way:in"] },
  { re: /\bwhat (it'?s|it is|that'?s|we'?re|i'?m|this is) (all )?(for|after|aiming (for|at))\b/g, kind: "goal", tags: [] },
  { re: /\bwhat (did |have )?(we|i) (send|sent|say|said|write|wrote|told|tell)( (to )?(them|her|him))?\b/g, kind: "copy", tags: [] },
  { re: /\bwhat (we'?re|were|we are|i'?m|is being) (trying|testing)\b/g, kind: "approach", tags: [] },
  { re: /\bwhat (have |did )?(they|agents?) (actually )?(done|did)\b/g, kind: "receipt", tags: [] },
  { re: /\b(posts?|e-?mails?|drafts?|messages?) (that )?(went|were sent|sent|gone|have gone) out\b/g, kind: "copy", tags: ["state:out"] },
  { re: /\bagents? (are |is )?(working|at work)( on)?\b/g, kind: "work", tags: ["state:running"] },
  { re: /\bprice (tests?|experiments?)\b/g, kind: "approach", tags: [] },
  // Chasing people is them and what's written to them.
  { re: /\b(chas(e|ing)|following up( with| on)?|follow[- ]ups?( with| to| for)?)\b/g, kind: "copy", tags: [] },
  { re: /\b(things?|stuff|anything|everything|what('s| is)?) (that('s| is| are)? )?(coming )?due\b/g, kind: "goal", tags: [] },
  { re: /\b(who|what) (can|may|is allowed to) (act|send|spend|run|happen|go out) (without (me|asking|my (ok|yes|approval))|on (its|their) own)\b/g, kind: "authority", tags: [] },
  { re: /\b(stuff|things?|anything|everything|whatever|what) (that )?(needs?|is waiting (for|on)|waiting (for|on)) my (ok|okay|yes|approval|sign[- ]?off)\b|\b(needs?|waiting (for|on)) my (ok|okay|yes|approval|sign[- ]?off)\b/g, kind: "waiting", tags: [] },
];
// Two kinds laid against each other are something to see, however the sentence starts.
const BESIDE = /\b(beside|next to|alongside|against|side by side|along ?side|versus|vs)\b/;

interface Found {
  at: number;
  end: number;
}
interface Mention extends Found {
  k: PaneKind;
  tags: string[];
}

// Conditions, by the words people use for them. `before`: said ahead of its noun ("overdue targets").
const CONDITIONS: [RegExp, string][] = [
  [/\b(overdue|past due|late|behind schedule|slipping|missed( their| the)? dates?)\b/g, "late"],
  [/\b((that |who )?(has |have )?(went|gone|go(ne)?|going) (quiet|silent|cold|dark))\b/g, "!replied"],
  [/\b((who |that )?(have ?n'?t|has ?n'?t|have not|has not|never|not|did ?n'?t|yet to) (repl(y|ied)|respond(ed)?|answer(ed)?|written back|wrote back|got back( to \w+)?|heard( back)?( anything)?( from)?)|no (reply|answer|response)|(have ?n'?t|not|never) heard( back)? from|silent)\b/g, "!replied"],
  [/\b((who |that )?(have |has |'s )?(repl(ied|y back)|responded|answered|written back|wrote back|written in|got back( to \w+)?))\b/g, "replied"],
  [/\b(unpaid|((who |that )?(have ?n'?t|has ?n'?t|have not|has not|never|not|did ?n'?t|yet to) (paid|pay|bought|buy)( yet)?))\b/g, "!paid"],
  [/\b((who |that )?(have |has |'ve )?(paid|bought)( us)?|paying)\b/g, "paid"],
  [/\bpaused\b/g, "state:paused"],
  [/\b(done|finished|completed)(?! outside)\b/g, "state:done"],
  [/\b(stopped|dropped|killed)\b/g, "state:stopped"],
  [/\b(running|in progress|being worked on|under ?way|active)\b/g, "state:running"],
  [/\b(failed)\b/g, "state:failed"],
  [/\bbroken\b/g, "state:broke"],
  [/\bgot nothing\b/g, "!paid"],
  [/\bstill (testing|trying|being tried|being tested)\b|\b(i'?m|we'?re|we are|i am) (still )?(testing|trying)\b/g, "state:running"],
  [/\b((that |which )?(have ?n'?t|has ?n'?t|have not|has not|never|not) (yet )?(gone out|been sent|sent))( yet)?\b/g, "state:draft"],
  [/\bslipped\b/g, "late"],
  [/\b(not (yet )?(sent|gone out)|(waiting|yet) to go out|unsent)( yet)?\b/g, "state:draft"],
  [/\b(unproven|not (yet )?proven|(are|is) ?n'?t proven|without proof)\b/g, "state:unproven"],
  [/\bopen\b(?! (authority|receipts))/g, "state:open"],
  [/\bwaiting on (me|you)\b/g, "state:waiting-on-you"],
];
const AMOUNT = /\b(over|above|more than|at least|under|below|less than) \$ ?([\d,]+(?:\.\d+)?)\s?(k|m)?\b/g;
const WHEN: [RegExp, (m: RegExpExecArray) => string][] = [
  [/\b(in |from |over )?the (last|past) (\d{1,3}) days\b/g, (m) => `last${m[3]}`],
  [/\b(from |for |due |in )?today('s)?\b/g, () => "today"],
  [/\b(from |for |due |in )?this week('s)?\b/g, () => "week"],
  [/\b(from |for |due |in )?last week('s)?\b/g, () => "lastweek"],
  [/\b(from |for |due |in )?next week('s)?\b/g, () => "nextweek"],
  [/\b(from |for |due |in )?this month('s)?\b/g, () => "month"],
  [/\b(from |for |due |in )?last month('s)?\b/g, () => "lastmonth"],
  [/\b(from |for |due |in )?next month('s)?\b/g, () => "nextmonth"],
  [/\b(from |for |due |in )?next quarter('s)?\b/g, () => "nextquarter"],
  [/\b(from |for |due |in )?next year('s)?\b/g, () => "nextyear"],
  [/\b(from |for |due |in )?(this quarter|the quarter)('s)?\b/g, () => "quarter"],
  [/\b(from |for |due |in )?(this year|year to date|ytd)\b/g, () => "year"],
  [/\b(from |for |due |in )?q([1-4])\b/g, (m) => `q${m[2]}`],
];
const FORMS: [RegExp, Form][] = [
  [/\bside[ -]by[ -]side\b|\bcompare\b/g, "side"],
  [/\b(as |on |in )?(a )?(steps|kanban|columns|board)\b(?! of directors)/g, "steps"],
  [/\b(as |on )?(a )?(timeline|calendar)( of)?\b|\bover time\b|\bby date\b/g, "timeline"],
  [/\b(as |in )(a )?(document|doc|report|write[- ]?up)\b/g, "document"],
  [/\b(as |in )?(a )?(table|spreadsheet|grid|rows)\b/g, "table"],
  [/\b(as |in )?(a )?cards\b/g, "cards"],
  [/\b(as |in )?(a )?(chart|graph)\b/g, "chart"],
];
const EVERY = /\b((across |for |in |from )?(all|every|each)( of)?( (my|our|the))? (business(es)?|compan(y|ies)|products?)|across (the |my |our )?(businesses|companies|products)|across everything|everywhere|company[- ]wide|portfolio|(across|for) (all|each|every one) of them|across them all|across the board)\b/g;
const GROUP: [RegExp, string][] = [
  [/\b(grouped by|group(ed)?( them| it)? by|by|per|for each) (business|compan(y|ies)|product)\b/g, "business"],
  [/\b(grouped by|group(ed)?( them| it)? by|by) (state|status)\b/g, "state"],
  [/\b(grouped by|group(ed)?( them| it)? by|by) (owner|who|agent|whose)\b/g, "on"],
];
const ORDERS: [RegExp, "money" | "day", boolean][] = [
  [/\b((biggest|largest|highest|most)( (spend(ing)?|costs?|money|revenue|amounts?))? first|(sorted |ordered )?by (spend|cost))\b/g, "money", false],
  [/\b(biggest|largest|most expensive|(sorted |ordered )?by (money|amount|cost|size))\b/g, "money", false],
  [/\b(smallest|cheapest)\b/g, "money", true],
  [/\b(newest|latest|most recent|recent)\b/g, "day", false],
  [/\b(oldest|soonest|(sorted |ordered )?by (due date|deadline))\b/g, "day", true],
];
const STOP = new Set("a an the my our your their its his her me i we us you they them it this that these those of in on at to for from by with and or plus as is are was were be been being has have had who whom whose which what that's there here also just only all any every each some so then than too very more most about over under out up into one ones thing things everything anything someone somewhere please can could would should will let's lets need needs want wants like look looking yet still so far now new per versus vs side both together same where when how behind between inside off via run running plan planning room launch day days week weeks month months year years quarter date business businesses company companies product products beside next alongside we've i've you've we're i'm it's against along next but now quickly quick stuff thing first actually actualy said say says across them whats whos basically really kinda current currently right hey okay thanks thx wait sorry mean versus went gone theyre they're going did does lately recently gimme lemme wanna gotta check hide hiding except excluding exclude without other leave skip omit not don't no nope lot lots bit".split(" "));

const find = (re: RegExp, text: string): RegExpExecArray[] => [...text.matchAll(re)] as RegExpExecArray[];
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const cap = (s: string) => s.replace(/^./, (c) => c.toUpperCase());

const NAMES: Record<string, string> = {
  late: "overdue", replied: "who replied", "!replied": "not heard from", paid: "who paid", "!paid": "not paid",
  "way:in": "coming in", "way:out": "going out", "way:limit": "limits", "state:paused": "paused", "state:done": "done", "state:stopped": "stopped", "state:running": "running", "state:failed": "failed", "state:broke": "broken", "state:out": "sent", "state:draft": "not sent", "state:unproven": "not proven", "state:open": "open", "state:waiting-on-you": "waiting on you",
  "when:today": "today", "when:week": "this week", "when:lastweek": "last week", "when:nextweek": "next week", "when:month": "this month", "when:lastmonth": "last month", "when:quarter": "this quarter", "when:year": "this year", "when:q1": "in Q1", "when:q2": "in Q2", "when:q3": "in Q3", "when:q4": "in Q4",
};
const tagWords = (t: string): string => NAMES[t] ?? (t.startsWith("!") ? `not ${tagWords(t.slice(1))}` : t.startsWith("but:way:") ? `without ${t.slice(8) === "limit" ? "limits" : t.slice(8) === "in" ? "what came in" : "what went out"}` : t.startsWith("over:") ? `over $${Number(t.slice(5)).toLocaleString("en-US")}` : t.startsWith("under:") ? `under $${Number(t.slice(6)).toLocaleString("en-US")}` : t.startsWith("when:last") ? `in the last ${t.slice(9)} days` : t);
export const paneName = (k: PaneKind, tags: string[]): string => {
  if (k.kind === "money") {
    const way = tags.find((t) => t.startsWith("way:"));
    const base = way === "way:in" ? "Money in" : way === "way:out" ? "Money out" : way === "way:limit" ? "Money limits" : "Money";
    return [base, ...tags.filter((t) => t !== way).map(tagWords)].join(" ");
  }
  return [k.label, ...tags.map(tagWords)].join(" ");
};

const opposite = (tag: string): string => (tag.startsWith("!") ? tag.slice(1) : `!${tag}`);
// The condition a kind takes for a tag, or for leaving those out.
const takes = (k: PaneKind, tag: string): Where | null => {
  const had = k.takes[tag];
  if (had) return had;
  const not = tag.startsWith("!") ? k.takes[tag.slice(1)] : undefined;
  if (!not) return null;
  if (not.not !== undefined) return { field: not.field, is: not.not };
  if (not.field === "late") return { field: "late", is: "no" };
  return not.is === undefined ? null : { field: not.field, not: not.is };
};
// Words that turn what follows around, with what may stand between them and it.
const NOT = /\b(not|except|excluding|exclude|excluded|without|hide|hiding|skip|skipping|leave out|leaving out|omit|drop|other than|(everything|everyone|everybody|anyone|anything|all) but|but no|ignore|ignoring|don'?t (show|include|want)( me)?|isn'?t|aren'?t|non)[- ]*((for|the|any|that|which|who|whose|those|these|ones?|things?|are|is|been|being|have|has|currently|already|marked|anything|everything|out|with|people|persons|contacts|customers|leads|a|an|of)\b[- ]*)*$/;
const CORRECTS = /\b(no,? wait|wait,? no|actually no|no,? actually|i mean|scratch that|sorry,? (i )?mean(t)?|or rather)\b,?/g;

// `own`: the kinds of record these businesses were taught, beside everyone's.
export const readPanes = (text: string, businesses: readonly Named[] = [], own: readonly PaneKind[] = []): PanesSaid | null => {
  const all = [...own, ...PANE_KINDS];
  const says = text.replace(/\s+/g, " ").trim().replace(/[’]/g, "'");
  const names = new Set(businesses.flatMap((b) => `${b.name} ${b.space}`.toLowerCase().split(/[^a-z0-9]+/)));
  for (const k of own) for (const w of `${k.label} ${k.words[0]?.re.source ?? ""}`.toLowerCase().split(/[^a-z0-9]+/)) names.add(w);
  let low = respelled(says.toLowerCase().replace(/[.!]+$/, ""), names);
  const stop = (why: string): PanesSaid => ({ name: clip(cap(says), 80), panes: [], on: "", only: [], unread: [], refuses: why });
  if (/^(?:(?:please|can you|could you|oops|ok|okay|now|and|just|actually)[,!.]* )*(delete|erase|wipe|destroy|get rid of|remove all)\b/.test(low.trim())) return stop("Nothing was deleted: Cofork doesn't delete from a sentence. Show them, pick the ones you mean and put them away.");
  if (!low || low.length > 600 || ORDER.test(low) || WANTED.test(low) || TROUBLE.test(low)) return null;
  const laid = !low.endsWith("?") && BESIDE.test(low) && new Set([...all.filter((k) => k.words.some((w) => find(w.re, low).length)).map((k) => k.kind), ...LONG.filter((l) => find(l.re, low).length).map((l) => l.kind)]).size > 1;
  // "how much did we spend" is answered by the money itself.
  const spent = !low.endsWith("?") && /^how much (did|have|has|do|does|is) .*\b(spen[dt]|spending)\b/.test(low);
  // "How it's shared out" names a list; "how is it shared out" asks.
  const listed = !low.endsWith("?") && /^(how (?!(do|does|did|are|is|can|could|should|would|much|many|to)\b)|what( has| is|'?s)? )/.test(low) && PANE_KINDS.some((k) => ["share", "research"].includes(k.kind) && k.words.some((w) => find(w.re, low).length));
  if (QUESTION.test(low) && !laid && !spent && !listed) return null;
  // Drafts waiting for a yes haven't gone: that's what's asked of them, not the list of what waits.
  if (/\b(drafts?|e-?mails?|messages?|posts?|replies|copy)\b/.test(low)) low = low.replace(/\b(that |which )?(are |is )?(waiting|need(s|ing)?)( to be| for)? (approv(ed|al)|my (ok|okay|yes|approval))\b/g, (m) => "unsent".padEnd(m.length));
  // A paid invoice is money that came in.
  low = low.replace(/\b(paid invoices?|invoices? (that (were |have been )?)?paid)\b/g, (m) => "payments".padEnd(m.length));
  // "got a payment", "got an answer": what came of it, not a list of money or of replies.
  low = low.replace(/\bgot(ten)? (a |any )?(payments?|paid)\b/g, (m) => "paid".padEnd(m.length)).replace(/\bgot(ten)? (an |a |any )?(answers?|repl(y|ies)|response)\b/g, (m) => "replied".padEnd(m.length));
  // Nothing is deleted by saying so, and a list of the things isn't an answer to asking for that.
  if (/\b(people|persons?|contacts?|leads?|prospects?|customers?)\b/.test(low) && /\b(never|not|haven'?t|yet to)( (been|yet|ever))* (contact(ed)?|writ(e|ten) to|e-?mail(ed)?|messaged?|reach(ed)?( out)?( to)?|been in touch)\b/.test(low)) return stop("Nothing was made: people can't be filtered by never having been written to yet. Say “people who haven't replied” or “drafts not sent”.");
  const lacking = /\b(?:with no|without(?: any| a)?|that (?:have|has) no|missing(?: a| an)?) (money|budget|due date|date|deadline|owner|measure)\b/.exec(low);
  if (lacking && /\b(objectives?|goals?|targets?)\b/.test(low)) return stop(`Nothing was made: objectives can't be filtered by having no ${lacking[1]} yet. Say “objectives as a table” to see which have none.`);
  // What isn't about what to see.
  low = low.replace(/\b((don'?t|do not) send( anything)?|just (show|look)( me)?( them| it)?)\b/g, (m) => " ".repeat(m.length));
  let corrected = false;
  low = low.replace(CORRECTS, (m) => ((corrected = true), " ".repeat(m.length)));
  const whole = low;

  // What it's for, said ahead of what's in it: "a place to plan Q1: ...".
  let purpose = "";
  const colon = low.indexOf(":");
  if (colon > 0 && all.some((k) => k.words.some((w) => find(w.re, low.slice(colon + 1)).length))) {
    purpose = low.slice(0, colon);
    low = " ".repeat(colon + 1) + low.slice(colon + 1);
  }
  const frames = purpose ? [purpose] : [];
  // Each thing read is blanked, so no word is read twice and what's left is what wasn't.
  let left = low;
  const take = (m: { index: number; 0: string }) => {
    left = left.slice(0, m.index) + " ".repeat(m[0].length) + left.slice(m.index + m[0].length);
  };
  const forEach = (re: RegExp, on: (m: RegExpExecArray) => void) => {
    for (const m of find(re, left)) {
      on(m);
      take(m);
    }
  };

  // What a business calls its own things is read before a word for ours ("sealing companies").
  const mentions: Mention[] = [];
  for (const k of own) for (const w of k.words) forEach(w.re, (m) => mentions.push({ k, at: m.index, end: m.index + m[0].length, tags: [] }));
  const meant = meantBy(says, businesses);
  // "bakery businesses": every one with that word in its name.
  const kin: string[] = [];
  forEach(/\b([a-z]{3,}) (businesses|companies)\b/g, (m) => {
    const these = businesses.filter((b) => b.name.toLowerCase().split(/[^a-z0-9]+/).includes(m[1] as string));
    kin.push(...these.map((b) => b.space));
  });
  // Which businesses is read from all of it, what it's for included. "for each business" is both: all
  // of them, and one group a business.
  const everywhere = find(EVERY, whole).length > 0;
  forEach(EVERY, () => undefined);
  let group = find(EVERY, whole).some((m) => /\beach (business|company|product)\b/.test(m[0])) ? "business" : "";
  // Something being planned, and the months of it: what's planned is laid out, never filtered away.
  const planning = /\b(plan|planning)\b/.test(whole);
  const monthly = /\b(month by month|(each|every|per|by) month|monthly plan)\b/;
  const byMonth = monthly.test(whole);
  forEach(new RegExp(monthly.source, "g"), () => undefined);
  if (byMonth) forEach(/\bwhat (we'?ll |we |i )?(to )?do\b/g, () => undefined);
  for (const [re, by] of GROUP) forEach(re, () => { group = by; });
  for (const n of businesses.filter((b) => meant.named.includes(b.space)))
    for (const word of [n.name.toLowerCase(), n.space.toLowerCase(), ...meant.used.map((u) => u.toLowerCase())]) forEach(new RegExp(`(?<![a-z0-9])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}('s)?(?![a-z0-9])`, "g"), () => undefined);

  // How they're put in order comes off first: "biggest spend first" isn't about money as well.
  let order: { by: "money" | "day"; up: boolean } | undefined;
  for (const [re, by, up] of ORDERS) forEach(re, () => { order ??= { by, up }; });

  for (const l of LONG) forEach(l.re, (m) => mentions.push({ k: paneKind(l.kind) as PaneKind, at: m.index, end: m.index + m[0].length, tags: [...l.tags] }));

  // Kinds. The longer phrase wins where two overlap.
  const hits = all.flatMap((k) => k.words.flatMap((w) => find(w.re, left).map((m): Mention => ({ k, at: m.index, end: m.index + m[0].length, tags: [...(w.tags ?? [])] })))).sort((a, b) => b.end - b.at - (a.end - a.at) || a.at - b.at);
  for (const h of hits) if (!mentions.some((m) => h.at < m.end && m.at < h.end)) mentions.push(h);
  mentions.sort((a, b) => a.at - b.at);
  // "money in", "cash that came in", "money out": which way, said right after.
  for (const m of mentions)
    if (m.k.kind === "money" && !m.tags.length) {
      const next = /^\s*(that |which )?(has |have )?(came |coming |comes |going |goes |went |gone )?(in|out)\b/.exec(left.slice(m.end));
      if (next) {
        m.tags.push(`way:${next[4]}`);
        take({ index: m.end, 0: next[0] });
        // "money in and out" is both.
        const and = next[4] === "in" ? /^\s*and out\b/.exec(left.slice(m.end + next[0].length)) : null;
        if (and) {
          const at = m.end + next[0].length;
          mentions.push({ k: m.k, at, end: at + and[0].length, tags: ["way:out"] });
          take({ index: at, 0: and[0] });
        }
      }
    }
  mentions.sort((a, b) => a.at - b.at);

  // "customers and prospects" is all of them: the word that says who paid doesn't narrow the others.
  for (const [i, m] of mentions.entries()) {
    const next = mentions[i + 1];
    if (!next || m.k !== next.k || m.k.kind !== "person" || !/^\s*(and|&|,|or)\s*$/.test(low.slice(m.end, next.at))) continue;
    if (m.tags.length && !next.tags.length) m.tags = [];
    else if (next.tags.length && !m.tags.length) next.tags = [];
  }

  // Forms, before conditions: "board" and "timeline" aren't about anything.
  let form: Form | undefined;
  for (const [re, f] of FORMS) forEach(re, () => { form ??= f; });

  // Conditions, each given to the nearest thing that takes it.
  const said: (Found & { tag: string })[] = [];
  for (const [re, tag] of CONDITIONS)
    forEach(re, (m) => {
      // Words that already name a thing ("waiting on me") aren't a condition on another.
      if (!mentions.some((x) => m.index >= x.at && m.index + m[0].length <= x.end)) said.push({ tag, at: m.index, end: m.index + m[0].length });
    });
  forEach(AMOUNT, (m) => said.push({ tag: `${/over|above|more|least/.test(m[1] as string) ? "over" : "under"}:${Number((m[2] as string).replace(/,/g, "")) * (m[3] === "k" ? 1000 : m[3] === "m" ? 1_000_000 : 1)}`, at: m.index, end: m.index + m[0].length }));
  for (const [re, when] of WHEN) forEach(re, (m) => said.push({ tag: `when:${when(m)}`, at: m.index, end: m.index + m[0].length }));
  // "not paused", "except done", "hide the ones who paid": the condition is turned around, never applied
  // as if the word weren't there. A later one said as a correction takes the earlier one's place.
  said.sort((a, b) => a.at - b.at);
  for (const c of said) {
    const before = NOT.exec(low.slice(0, c.at));
    if (!before || !left.slice(before.index, before.index + (before[1] as string).length).trim()) continue;
    c.tag = opposite(c.tag);
    left = left.slice(0, before.index) + " ".repeat((before[1] as string).length) + left.slice(before.index + (before[1] as string).length);
    c.at = before.index;
  }
  // "people who paid and people who haven't": the same condition, the other way.
  const rest = /\b(who |that )(have ?n'?t|has ?n'?t|did ?n'?t|have not|did not)(?=\s*([,.;]|$))/.exec(left);
  const last = said.at(-1);
  if (rest && last) {
    said.push({ tag: opposite(last.tag), at: rest.index, end: rest.index + rest[0].length });
    left = left.slice(0, rest.index) + " ".repeat(rest[0].length) + left.slice(rest.index + rest[0].length);
  }
  if (corrected)
    for (let i = said.length - 1; i >= 0; i--) {
      const c = said[i] as (typeof said)[number];
      if (said.slice(i + 1).some((d) => d.tag === opposite(c.tag))) said.splice(i, 1);
    }
  // "the cash, not the people": a kind said to be left out isn't made.
  for (const m of [...mentions].reverse()) {
    const before = /\b((but )?not|hide|skip|leave out|no need for|drop) (the |any )?$/.exec(low.slice(0, m.at));
    if (!before || m.tags.length || !mentions.some((x) => x !== m && x.k !== m.k && x.at < m.at) || said.some((c) => c.at >= before.index && c.at < m.at)) continue;
    mentions.splice(mentions.indexOf(m), 1);
    left = left.slice(0, before.index) + " ".repeat(m.end - before.index) + left.slice(m.end);
  }
  // "money but not the limits": a way money goes, left out.
  for (const m of [...mentions]) {
    const way = m.tags.find((t) => t.startsWith("way:"));
    const before = way ? NOT.exec(low.slice(0, m.at)) : null;
    const to = before ? mentions.find((x) => x !== m && x.k === m.k && !x.tags.some((t) => t.startsWith("way:")) && x.at < m.at) : undefined;
    if (!before || !to) continue;
    to.tags.push(`but:${way}`);
    mentions.splice(mentions.indexOf(m), 1);
    left = left.slice(0, before.index) + " ".repeat(m.end - before.index) + left.slice(m.end);
  }
  // A condition that's also the word for the thing ("waiting on me", "in progress") is read on it.
  for (const m of mentions) {
    const words = low.slice(m.at, m.end);
    for (const [re, tag] of CONDITIONS) if (m.k.takes[tag] && new RegExp(re.source).test(words)) m.tags.push(tag);
  }
  const can = (m: Mention, tag: string): boolean =>
    tag.startsWith("over:") || tag.startsWith("under:") ? !!m.k.money : tag.startsWith("when:") ? !!m.k.day : !!takes(m.k, tag);
  const lost: string[] = [];
  // A time said for all of it, at the end or ahead of what it's for, is every pane's that has days.
  const spans: string[] = [];
  const PERIOD = /^(month|nextmonth|quarter|nextquarter|year|nextyear|q[1-4])$/;
  // A period said in what it's for is what's being planned.
  if (purpose)
    for (const [re, when] of WHEN)
      for (const m of find(re, purpose)) if (PERIOD.test(when(m))) spans.push(`@${when(m)}`);
  for (const c of [...said]) {
    if (!c.tag.startsWith("when:")) continue;
    const ends = !low.slice(c.end).trim();
    const trailing = ends && /,\s*(all |just |only )?$/.test(low.slice(0, c.at));
    const bothWays = ends && mentions.filter((m) => m.k.kind === "money" && m.tags.some((t) => t.startsWith("way:"))).length > 1;
    const planned = planning && PERIOD.test(c.tag.slice(5));
    if (planned) spans.push(`@${c.tag.slice(5)}`);
    else if (trailing || bothWays) for (const m of mentions) if (m.k.day && (trailing || m.k.kind === "money")) m.tags.push(c.tag);
    if (planned || trailing || bothWays) said.splice(said.indexOf(c), 1);
  }
  for (const c of said) {
    const near = mentions
      .filter((m) => can(m, c.tag))
      // After its noun it's about that one ("people who paid"); before, about the next ("overdue targets").
      .map((m) => ({ m, far: c.at >= m.end ? c.at - m.end : (m.at - c.end) * 1.5 + 2 }))
      .sort((a, b) => a.far - b.far)[0];
    if (near && near.far < 60) near.m.tags.push(c.tag);
    else {
      // Said of nothing that was named: the condition can name its own.
      const bare = c.tag.replace(/^!/, "");
      const kind = /^(replied|paid|state:waiting-on-you)$/.test(bare) ? "person" : /^(over|under):/.test(c.tag) ? "money" : bare === "late" || /^!?state:(done|paused)$/.test(c.tag) ? "goal" : c.tag === "state:draft" ? "copy" : c.tag === "state:unproven" ? "fact" : null;
      const k = kind ? paneKind(kind) : undefined;
      if (k) mentions.push({ k, at: c.at, end: c.end, tags: [c.tag] });
      else lost.push(low.slice(c.at, c.end).trim());
    }
  }
  if (!mentions.length) return null;
  mentions.sort((a, b) => a.at - b.at);

  // One pane a kind, or a kind for each way money goes. A bare mention joins the one that says more.
  const made: { k: PaneKind; tags: string[]; at: number }[] = [];
  for (const m of mentions) {
    const way = m.tags.find((t) => t.startsWith("way:"));
    const same = made.find((p) => p.k === m.k && (m.k.kind !== "money" || !way || !p.tags.some((t) => t.startsWith("way:")) || p.tags.includes(way)));
    if (same) same.tags = [...new Set([...same.tags, ...m.tags])];
    else made.push({ k: m.k, tags: [...new Set(m.tags)], at: m.at });
  }
  // A word's own leaning gives way to what was said of it: "unpaid customers" haven't paid. Both said of
  // one thing ("paid and unpaid people") is two panes, one of each.
  for (const p of [...made]) {
    for (const t of p.tags.filter((x) => p.tags.includes(`!${x}`))) {
      const both = said.some((c) => c.tag === t) && said.some((c) => c.tag === `!${t}`);
      if (both) {
        made.splice(made.indexOf(p) + 1, 0, { k: p.k, tags: p.tags.filter((x) => x !== t), at: p.at + 1 });
        p.tags = p.tags.filter((x) => x !== `!${t}`);
      } else p.tags = p.tags.filter((x) => x !== t);
    }
  }
  // "my offer" beside "copy" and the like are kept; a word that only describes another isn't a second pane.
  forEach(FRAME, (m) => frames.push(m[0]));
  const framed = frames.length > 0 || !!form || /\b(dashboard|workspace|view|screen|board|place|room)\b/.test(low);
  const blank = mentions.reduce((s, m) => s.slice(0, m.at) + " ".repeat(m.end - m.at) + s.slice(m.end), left);
  const unread = [...new Set([...blank.split(/[^a-z0-9$'/-]+/).map((w) => w.replace(/^['-]+|'s$|['-]+$/g, "")).filter((w) => w.length > 2 && !STOP.has(w) && !/^\$?[\d,.]+[km]?$/.test(w)), ...lost])];
  // Words left over are said. Only where they're most of it, and nothing asks to see anything, is it
  // about something else.
  if (!framed && unread.length > Math.max(3, 2 * made.length)) return null;
  // A word that leaves something out and was never used would be read as its opposite.
  const stray = find(/\b(not|except|excluding|exclude|without|hide|hiding|omit|leave out|other than|all but|everything but)\b/g, blank)[0];

  const many = kin.length ? [...new Set([...kin, ...meant.named])] : meant.named;
  const several = many.length > 1;
  const on = everywhere || several ? "*" : (many[0] ?? null);
  if (stray) return { name: clip(cap(says), 80), panes: [], on, only: [], unread: [], refuses: `Nothing was made: it couldn't be told what to leave out after “${stray[0]}”. Say it like “objectives that aren't done” or “people who haven't paid”.` };
  const lead = [...made].sort((a, b) => b.k.rank - a.k.rank || a.at - b.at)[0] as (typeof made)[number];
  // "money for each objective": the thing named after "for each" leads.
  const each = /\b(for each|for every|per|under each)\s+(\w+)/.exec(low);
  const led = (each && made.find((p) => p.k.words.some((w) => new RegExp(w.re.source).test(each[2] as string)))) || lead;
  const ids = new Map<string, number>();
  const room = widths(made.length);
  const ordered = [led, ...made.filter((p) => p !== led)];
  // Planned across businesses, each one's objectives stand under its name.
  if (planning && on === "*" && !group) group = "business";
  const panes = ordered.map((p, i): PaneSaid & { w: number } => {
    const n = (ids.get(p.k.kind) ?? 0) + 1;
    ids.set(p.k.kind, n);
    const where = p.tags.flatMap((t): Where[] => {
      if (t.startsWith("when:")) return within(p.k.day ?? "day", t.slice(5));
      if (t.startsWith("but:way:")) return [{ field: "way", not: t.slice(8) }];
      if (t.startsWith("over:")) return [{ field: p.k.money ?? "amount", over: Number(t.slice(5)) }];
      if (t.startsWith("under:")) return [{ field: p.k.money ?? "amount", under: Number(t.slice(6)) }];
      const w = takes(p.k, t);
      return w ? [w] : [];
    });
    const by = order?.by === "money" ? p.k.money : order?.by === "day" ? p.k.day : undefined;
    return {
      id: n === 1 ? paneId(p.k.kind) : `${paneId(p.k.kind)}-${n}`,
      kind: p.k.kind,
      name: paneName(p.k, p.tags),
      tags: p.tags,
      where,
      w: room[i] ?? 4,
      ...(group && !(group === "business" && p.k.kind === "business") ? { group } : {}),
      ...(by ? { order: { by, up: order?.up ?? false } } : {}),
      ...(form && p.k.kind !== "business" ? { as: form } : byMonth && p.k.kind === "goal" ? { as: "timeline" } : {}),
      ...(p.k.kind === "goal" && byMonth && spans[0] ? { span: spans[0] } : {}),
      ...(i > 0 && p.k !== led.k ? { follows: paneId(led.k.kind) } : {}),
    };
  });
  const about = /\b(?:to |for )?(plan(?:ning)?|run(?:ning)?|manag(?:e|ing)|review(?:ing)?|prep(?:ping)? for)\s+((?:(?!\bwith\b)[a-z0-9' ]){2,30})/.exec(purpose || low);
  const named = about && !all.some((k) => k.words.some((w) => new RegExp(w.re.source).test(about[2] as string))) ? says.slice(about.index + about[0].indexOf(about[1] as string), about.index + about[0].length) : "";
  return {
    name: clip(cap(named.trim() || panes.map((p, i) => (i ? p.name.replace(/^./, (c) => c.toLowerCase()) : p.name)).join(", ")), 80),
    panes,
    on,
    only: several ? many : [],
    // The purpose is a name, not something missed.
    unread: unread.filter((w) => !purpose.includes(w) && !named.toLowerCase().includes(w)),
  };
};

// The panes as surfaces of a workspace, and how they're narrowed.
export const surfacesOf = (p: PanesSaid): Surface[] =>
  p.panes.map((x) => {
    const where = [...x.where, ...(p.only.length ? [{ field: "business", in: p.only }] : [])];
    const space = p.on && p.on !== "*" ? p.on : p.on === "*" ? "*" : undefined;
    return {
      id: x.id,
      shows: x.kind === "business" ? "system" : "list",
      name: x.name,
      look: { kind: x.kind, ...(space ? { space } : {}), ...(where.length ? { where } : {}), ...(x.group ? { group: x.group } : {}), ...(x.order ? { order: x.order } : {}), limit: 200 },
      ...(x.as ? { as: x.as } : {}),
      ...(x.span ? { span: x.span } : {}),
      ...(x.follows ? { follows: x.follows } : {}),
      w: (x as PaneSaid & { w?: number }).w ?? 6,
      h: 6,
    };
  });
