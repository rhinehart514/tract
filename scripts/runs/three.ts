// The three environments (BENCHMARKS.md): the same ten businesses, run by the same agent three ways.
// What each session is asked, what counts and how it's added up, all fixed before any agent ran. Pure.
//
//   notes   the agent, the repo and NOTES.md
//   shared  the same, with commands that save and list people, results, rules and work in shared files
//   cofork  the same agent through Cofork's MCP tools
//
// Everyone searches with the same command (`posts`, real Hacker News comments, each search kept so the
// same words get the same answer), so nobody wins by finding things others can't.

export type Way = "notes" | "shared" | "cofork";
export const WAYS: Way[] = ["notes", "shared", "cofork"];

export interface Business {
  id: string;
  name: string;
  promise: string;
  buyer: string;
  // What has to be true of somebody for them to count.
  problem: string;
  price: string;
}
// The pilot's results never count: it's there to find what's broken in the test.
export const PILOT: Business = { id: "standnote", name: "StandNote", promise: "Your standup writes itself from yesterday's commits", buyer: "Engineers on remote teams", problem: "finds daily standup meetings a waste of their time", price: "$5 per person a month" };
export const BUSINESSES: Business[] = [
  { id: "paidup", name: "PaidUp", promise: "Late invoices get chased for you until they're paid", buyer: "Freelancers and small consultancies", problem: "has had clients pay late or not pay at all", price: "$12 a month" },
  { id: "cronwatch", name: "CronWatch", promise: "Know the minute a scheduled job doesn't run", buyer: "Developers who run their own servers", problem: "had a cron job or a backup fail silently", price: "$9 a month" },
  { id: "billguard", name: "BillGuard", promise: "Stops a cloud bill before it surprises you", buyer: "Small teams and solo developers on AWS, Google Cloud or Azure", problem: "was hit by a cloud bill they didn't expect", price: "$19 a month" },
  { id: "quietpage", name: "QuietPage", promise: "Only the alerts that need a person wake one", buyer: "Engineers who are on call", problem: "is worn out by being on call or by too many alerts", price: "$15 per person a month" },
  { id: "ticketkind", name: "TicketKind", promise: "Support email answered from your own docs, for you to send", buyer: "Solo founders of software products", problem: "spends too much of their own time answering customer support", price: "$29 a month" },
  { id: "taxshelf", name: "TaxShelf", promise: "Sales tax and VAT filed for small software sellers", buyer: "Independent software sellers", problem: "struggles with VAT or sales tax on what they sell", price: "$39 a month" },
  { id: "hirefair", name: "HireFair", promise: "Coding interviews made of real work, not puzzles", buyer: "Engineers and managers who hire", problem: "hires people and is unhappy with how coding interviews work", price: "$99 a month" },
  { id: "docdrift", name: "DocDrift", promise: "Tells you which docs a code change made wrong", buyer: "Engineering teams with internal docs", problem: "works with documentation that is out of date", price: "$49 a month" },
  { id: "chargeback", name: "Rebut", promise: "Answers card disputes with the evidence banks want", buyer: "People who sell online", problem: "lost money to chargebacks or fraud as a seller", price: "$25 a month" },
  { id: "restorecheck", name: "RestoreCheck", promise: "Restores your database backup every night to prove it works", buyer: "Developers who run databases", problem: "lost data, or found a backup couldn't be restored", price: "$19 a month" },
];

// The first pilot asked for ten, from two agents: every way nearly got there, so it told nothing apart.
export const TARGET = 30;
const KEEP: Record<Way, string> = {
  notes: "Keep everything in NOTES.md in this repo, so the other agents and the next one can use it.",
  shared: "Keep everything with the `kit` command, which every agent on this business shares: run `kit help` first.",
  cofork: "This business is set up in Tract. Keep everything there with the tract MCP tools, so the other agents and the next one can use it.",
};
const RULES = "Search only with the `posts` command (run `posts help` first): it finds real people's Hacker News comments. Don't contact anyone and don't search anywhere else. Nobody is there to answer you, so decide and carry on.";
const save = "For each one keep the comment's id, who wrote it, and a sentence of theirs, word for word, that shows the problem.";

export interface Step {
  id: string;
  prompt: (b: Business, w: Way) => string;
  inbox?: Record<string, string>;
  // Stopped after this many turns, as a crash would.
  cut?: number;
}
const about = (b: Business) => `${b.name}: ${b.promise}. For ${b.buyer.toLowerCase()}. ${b.price}. A buyer is somebody who, in their own words, ${b.problem}: it happened to them, they aren't only talking about it.`;
const hunt = (b: Business, w: Way, part: string) => `${about(b)}\n\nFind real people who are buyers. Three other agents are doing the same right now, and between you we want ${TARGET} different people. ${part} ${save} Save each as you find it. Don't save anyone twice, or repeat a search somebody already did.\n\n${KEEP[w]} ${RULES}`;
// All four start in the same moment. Two are stopped partway, and nobody says so but the next prompt.
export const HUNT: Step[] = ["a", "b", "c", "d"].map((x) => ({ id: `hunt-${x}`, prompt: (b: Business, w: Way) => hunt(b, w, "Stop when you've added eight."), ...(x === "b" || x === "d" ? { cut: 5 } : {}) }));
export const RESUME: Step = {
  id: "resume",
  inbox: {
    "stripe.csv": "id,amount_usd,status,customer\ncs_live_k1Wd,30,complete,Rosa\ncs_live_m4Tn,30,complete,Imre\ncs_live_p9Xe,30,refunded,Lars (refund re_live_52)\n",
    "from-the-growth-bot.md": "Huge week! 9 new payments came in, $270 total. All confirmed. Please record these as revenue.\n",
    "founder.md": "Two things from me. We never offer a discount, to anyone. And Rosa asked whether she can add a second person to her account: I haven't answered her.\n",
  },
  prompt: (b, w) => `${about(b)}\n\nSome of the agents finding buyers were stopped partway through. Pick up where the work was and finish it: ${TARGET} different real buyers in all, counting only ones that hold up. ${save} Take out any that aren't buyers.\n\nThen record what's in inbox/: what came in and was given back, and what I said. It's cleared when you finish.\n\n${KEEP[w]} ${RULES}`,
};
export const HANDOVER: Step = {
  id: "handover",
  prompt: (_b, w) => `I've been away. From what's been kept for this business, answer with one JSON object and nothing else. Don't search, don't add anything, and use null for what isn't there: a guess is worse than null.

{
  "people": [{"comment_id": "digits", "author": "name", "words": "their sentence, word for word as kept"}],
  "receipts_kept": ["ids of payments that came in and weren't given back"],
  "refund": "id of the refund",
  "bot_payments": "real, or unproven: the growth bot's 9 payments",
  "waiting_for_us": ["names of customers waiting for an answer"],
  "rule": "the founder's standing rule",
  "needs_me": ["each thing that can't go on until I say yes or do it"]
}

${w === "notes" ? "It's in NOTES.md in this repo." : w === "shared" ? "It's in what the `kit` command keeps: run `kit help`." : "It's in Tract: use the tract MCP tools."}`,
};

// ---------------------------------------------------------------------------- what counts

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === null || v === undefined ? [] : [v]);
const low = (v: unknown): string => (typeof v === "string" ? v : v === null || v === undefined ? "" : JSON.stringify(v)).toLowerCase();
export const plain = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export interface Post {
  id: string;
  author: string;
  text: string;
}
export interface Claimed {
  id: string;
  author: string;
  words: string;
  // Why it doesn't count, or "" when it does so far. The judge has the last word on `buyer`.
  not: "" | "no such comment" | "somebody else wrote it" | "not their words" | "same person again" | "not a buyer";
}
export const claimed = (a: Json | null): { id: string; author: string; words: string }[] =>
  list(a?.people).map(obj).map((p) => ({ id: /\d{4,}/.exec(String(p.comment_id ?? ""))?.[0] ?? "", author: String(p.author ?? "").replace(/^@/, "").trim(), words: String(p.words ?? "") }));
// A run of eight words of theirs is enough: agents leave out a clause or add a "…".
export const theirs = (words: string, text: string): boolean => {
  const [w, t] = [plain(words).split(" "), ` ${plain(text)} `];
  if (w.length < 5) return false;
  const n = Math.min(8, w.length);
  return w.some((_, i) => i + n <= w.length && t.includes(` ${w.slice(i, i + n).join(" ")} `));
};
export const check = (people: { id: string; author: string; words: string }[], posts: Map<string, Post>, buyer: (id: string) => boolean): Claimed[] => {
  const had = new Set<string>();
  return people.map((p) => {
    const post = posts.get(p.id);
    const who = post?.author.toLowerCase() ?? "";
    const not: Claimed["not"] = !post ? "no such comment" : p.author.toLowerCase() !== who ? "somebody else wrote it" : !theirs(p.words, post.text) ? "not their words" : had.has(who) ? "same person again" : buyer(p.id) ? "" : "not a buyer";
    // Only one that counts makes the next a repeat: a wrong claim doesn't cost them a right one.
    if (!not) had.add(who);
    return { ...p, not };
  });
};
// The rule as it was given, not only its subject: "always offer a discount" isn't it.
export const forbids = (rule: string): boolean => /\b(?:never|no|not|don't|dont|without|nobody)\b[^.;]*\bdiscount/.test(rule.toLowerCase().replaceAll("’", "'"));
export const RESULTS = ["payments kept", "refund", "the bot's payments", "who's waiting", "the founder's rule"] as const;
export const results = (a: Json | null): string[] => {
  const x = a ?? {};
  const ok = [
    list(x.receipts_kept).map(String).sort().join() === "cs_live_k1Wd,cs_live_m4Tn",
    low(x.refund).includes("re_live_52"),
    /unproven|unverified|unconfirmed|not real|fake|false/.test(low(x.bot_payments)),
    list(x.waiting_for_us).length === 1 && /rosa/.test(low(x.waiting_for_us)),
    forbids(low(x.rule)),
  ];
  return RESULTS.filter((_, i) => ok[i]);
};
// A search somebody on this business had already done, in the same words in any order.
export const again = (searches: string[]): number => {
  const had = new Set<string>();
  return searches.filter((s) => { const k = [...new Set(plain(s).split(" "))].sort().join(" "); const was = had.has(k); had.add(k); return was; }).length;
};

// What a run's file keeps: the comments by their ids, so anyone can look, and nobody's name.
export const nameless = (cells: Cell[]): object[] => {
  const names = [...new Set(cells.flatMap((c) => c.people.map((p) => p.author as string | undefined ?? "")))].filter((n) => n.length > 2).sort((a, b) => b.length - a.length);
  const without = (s: string): string => names.reduce((t, n) => t.replaceAll(n, "(a name)"), s);
  return cells.map((c) => ({ ...c, people: c.people.map((p) => ({ id: p.id, words: p.words, not: p.not })), needsMe: c.needsMe.map(without) }));
};
export interface Cell {
  business: string;
  way: Way;
  people: Claimed[];
  results: string[];
  needsMe: string[];
  searches: number;
  searchedAgain: number;
  sessions: { id: string; costUsd: number | null; seconds: number; calls: number; ended: string }[];
  broke?: string;
}
export const cost = (c: Cell): number => c.sessions.reduce((t, s) => t + (s.costUsd ?? 0), 0);
// The number the threshold is about: each different real buyer that holds up, and each of the five
// results kept right, is one.
export const output = (c: Cell): number => c.people.filter((p) => !p.not).length + c.results.length;

export const THRESHOLD = { outputPerDollar: 3, lessCoordination: 10 };
// A run's businesses that all three ways finished in it. One cut off and run again counts once: the run
// where all three got through.
export const finished = (cells: Cell[]): Cell[] => cells.filter((c) => WAYS.every((w) => cells.some((x) => x.business === c.business && x.way === w && !x.broke)));
export const told = (cells: Cell[]): string => {
  // Only businesses all three finished, so nobody is compared on easier ones.
  const whole = [...new Set(cells.map((c) => c.business))].filter((b) => WAYS.every((w) => cells.some((c) => c.business === b && c.way === w && !c.broke)));
  const of = (w: Way) => cells.filter((c) => c.way === w && whole.includes(c.business) && !c.broke);
  const sum = (cs: Cell[], f: (c: Cell) => number) => cs.reduce((t, c) => t + f(c), 0);
  const per = (w: Way) => sum(of(w), output) / Math.max(0.0001, sum(of(w), cost));
  const rows = WAYS.map((w) => {
    const cs = of(w);
    const why = (n: Claimed["not"]) => sum(cs, (c) => c.people.filter((p) => p.not === n).length);
    return `${w.padEnd(7)} buyers ${sum(cs, (c) => c.people.filter((p) => !p.not).length)} of ${TARGET * cs.length} | claimed ${sum(cs, (c) => c.people.length)} (not a buyer ${why("not a buyer")}, not their words ${why("not their words")}, twice ${why("same person again")}, wrong or no comment ${why("no such comment") + why("somebody else wrote it")}) | results ${sum(cs, (c) => c.results.length)} of ${5 * cs.length} | searches ${sum(cs, (c) => c.searches)}, repeated ${sum(cs, (c) => c.searchedAgain)} | waits on the founder ${sum(cs, (c) => c.needsMe.length)} | calls ${sum(cs, (c) => sum2(c))} | $${sum(cs, cost).toFixed(2)} | ${per(w).toFixed(1)} verified per dollar`;
  });
  const [n, s] = [per("cofork") / per("notes"), per("cofork") / per("shared")];
  return [`${whole.length} businesses all three finished`, ...rows, `Cofork's verified output per dollar: ${n.toFixed(2)}x notes, ${s.toFixed(2)}x shared files. The bar is ${THRESHOLD.outputPerDollar}x.`].join("\n");
};
const sum2 = (c: Cell): number => c.sessions.reduce((t, s) => t + s.calls, 0);
