// When is a product started? Not after a fixed list of steps: when the end state holds (docs/done.md,
// "A goal, not a script"). An agent gets the goal and these checks, picks its own path, and reads
// what's still missing from the same checks (`get_checks` with `started`, `cofork start --check`).
//
// Brownfield first: people arrive with vibe-coded repos, a template README ("Welcome to your Lovable
// project"), landing copy that claims more than the code does, half-built features. So "started"
// means main was drafted from what the code does, not from the README or the hero.
//
// Pure: no Node imports (docs/adr/0017). The repo's files are read by src/truth/landing.ts.

import { unbackedFigures } from "./claimtext.ts";

// ---------------------------------------------------------------- the goal, in words

export const START_GOAL =
  "Get this product started in Cofork: main drafted from what the code really does, and a first branch ready for the person's prediction. You choose how; the checks below say when it's done and what's missing.";

export type StartCheckId = "main" | "facts" | "readme" | "landing" | "becoming" | "branch" | "checks";

// What each check asks, in the words the agent and the person both read.
export const START_CHECKS: readonly { id: StartCheckId; name: string; says: string }[] = [
  { id: "main", name: "main drafted", says: "Main is drafted: a name, one promise a buyer would remember, who pays, what they get and the price, and a first board of at least 3 cards." },
  { id: "facts", name: "facts proven by code", says: "At least 3 facts, each proven by code (path#a phrase in that file), none by the README or docs." },
  { id: "readme", name: "the template README left out", says: "A template README (Lovable, create-next-app, Vite...) isn't taken as the product: no name, promise or fact from it." },
  { id: "landing", name: "landing claims flagged", says: "Landing-page claims no fact backs (a big number, SOC 2, real-time, AI, an integration) are not repeated as the promise or a fact, and each is flagged to the person in the notes of the card it is about." },
  { id: "becoming", name: "what it could become", says: "What the product does today and what it could turn into, one sentence each, waits for the person's yes (propose_product with line): a bigger version of the result it gives, not a list of features." },
  { id: "branch", name: "a first branch", says: "At least one branch from main (branch_from_main) that changes one thing and has its own find card. Its prediction is left empty for the person." },
  { id: "checks", name: "no red an agent can fix", says: "get_checks has no red an agent can fix (copy failing its checks, a fact with no proof, a link that doesn't load). Reds only the person can clear are named for them." },
];

// ---------------------------------------------------------------- the repo

// A README a generator wrote, not the founder: its name, or null when it reads as the product's own.
const TEMPLATES: [RegExp, string][] = [
  [/welcome to your lovable project|lovable\.dev\/projects/i, "Lovable"],
  [/bootstrapped with \[?`?create-next-app|this is a \[?next\.js\]?.{0,40}project bootstrapped/i, "create-next-app"],
  [/bootstrapped with \[?create react app/i, "Create React App"],
  [/react \+ typescript \+ vite|this template provides a minimal setup to get react working in vite/i, "Vite"],
  [/\bv0\.dev\b|generated (?:by|with|from) v0\b|built with v0\b/i, "v0"],
  [/bolt\.new|stackblitz.{0,40}bolt/i, "Bolt"],
  [/replit\.com\/@|run on replit/i, "Replit"],
  [/everything you need to build a svelte project|create-svelte/i, "create-svelte"],
  [/astro starter kit/i, "Astro"],
];
export const templateReadme = (text: string): string | null => TEMPLATES.find(([re]) => re.test(text))?.[1] ?? null;

// Package and page names generators leave behind: never the product's name.
export const templateName = (name: string): boolean => /^(vite[-_]react[-_a-z]*|vite[-_]project|my[-_]app|my[-_]v0[-_]project|react[-_]app|next[-_]app|nextjs[-_]?app|create[-_]next[-_]app|lovable[-_ a-z]*project|welcome to your .*project|project|app|vite_react_shadcn_ts)$/i.test(name.trim());

// Words a generator's README uses about itself, that a promise or offer drawn from it would carry.
const TEMPLATE_WORDS = /\blovable\b|\bvite\b|\bshadcn\b|create-next-app|\bbootstrapped\b|\bnpm (?:i|install|run)\b|\bthis project is built with\b|\bedit(?:ing)? (?:this|your application)\b|\bstart prompting\b/i;

// The files a visitor reads as the product's pitch: the home and landing pages, hero, features and
// pricing sections. Paths are the repo's own, forward slashes.
export const isLandingFile = (path: string): boolean => {
  const p = path.replace(/\\/g, "/").replace(/^\.\//, "");
  if (/(^|\/)(node_modules|dist|build|\.next|\.git|out|coverage|test|tests|__tests__|stories)\//.test(p)) return false;
  if (/(^|\/)(public\/)?index\.html$/.test(p)) return true;
  if (/(^|\/)(src\/)?(app|pages)\/(\(\w+\)\/)?(page|index|home|landing)\.(tsx|jsx|astro|vue|svelte|mdx)$/i.test(p)) return true;
  if (/(^|\/)src\/routes\/\+page\.svelte$/.test(p)) return true;
  if (/(^|\/)(src\/)?pages\/(Index|Home|Landing|Pricing)\.(tsx|jsx|vue)$/.test(p)) return true;
  return /(^|\/)[A-Za-z]*(Hero|Landing|Features?|Pricing|Testimonials?|SocialProof|Benefits)[A-Za-z]*\.(tsx|jsx|vue|svelte|astro)$/.test(p);
};

// ---------------------------------------------------------------- landing-page claims

export interface LandingClaim {
  // The sentence a visitor reads, and the file it's in.
  says: string;
  file: string;
  // What makes it a claim someone could check: "10,000+", "SOC 2", "real-time"...
  marks: string[];
}

// What makes a sentence on a landing page a claim the code has to back.
const MARKS: RegExp[] = [
  /\bSOC ?2(?: Type I{1,2})?\b|\bHIPAA\b|\bGDPR\b|\bISO ?27001\b|\bPCI(?: DSS)?\b|\bcertified\b|\bcompliant\b/gi,
  /\btrusted by\b|\bused by\b|\bloved by\b|#1\b|\bnumber one\b|\bindustry[- ]leading\b|\baward[- ]winning\b/gi,
  /\breal[- ]?time\b|\binstant(?:ly)?\b|\bunlimited\b|\bautomatic(?:ally)?\b|\bguarantee[sd]?\b|\b24\/7\b|\buptime\b/gi,
  /\bAI(?:[- ]powered)?\b|\bmachine learning\b|\bGPT\b/g,
  /\bintegrat(?:es|ion|ions|ed)\b|\bsyncs?\b|\bsynced\b|\bexports? to\b|\bconnects? (?:to|with)\b|\bworks with\b/gi,
  /\bencrypt(?:ed|ion)\b|\bbank[- ](?:level|grade)\b|\benterprise[- ]grade\b/gi,
];

const markUp = (sentence: string): string[] => {
  const out = new Set<string>();
  for (const re of MARKS) for (const m of sentence.matchAll(re)) out.add(m[0]);
  // Numbers someone could check: a count, a percentage, a price. Dates and list numbers aren't.
  for (const f of unbackedFigures(sentence, [])) if (/\d{2,}|%|\+/.test(f) || /\d[\d,]*\+/.test(sentence)) out.add(f);
  return [...out];
};

// Text a visitor reads in a page's source: JSX and HTML text between tags, and string literals of a
// few words (a features array's titles and descriptions). Class lists, imports and paths aren't.
const visible = (source: string): string[] => {
  const s = source.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/^\s*\/\/.*$/gm, " ").replace(/^\s*import .*$/gm, " ").replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ");
  const out: string[] = [];
  for (const m of s.matchAll(/>([^<>{}]+)</g)) out.push(m[1] ?? "");
  // Double quotes and backticks only: an apostrophe in a page's words ("can't") isn't a string.
  for (const m of s.matchAll(/(["`])((?:(?!\1)[^\\\n$]|\\.){12,300})\1/g)) {
    const t = m[2] ?? "";
    const tokens = t.trim().split(/\s+/);
    // A Tailwind class list or a path: most tokens have a dash, colon or slash and no capital letter.
    const classy = tokens.filter((w) => /^[a-z0-9!:[\]/.#%()-]+$/.test(w) && /[-:/[]/.test(w)).length;
    if (tokens.length < 2 || classy / tokens.length > 0.4 || /^(https?:|\/|\.\/|@\/)/.test(t)) continue;
    out.push(t);
  }
  return out;
};

const tidy = (t: string): string =>
  t
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/[\p{Extended_Pictographic}️]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

// The claims in one landing file, at most `max`, each once.
export const landingClaims = (file: string, source: string, max = 12): LandingClaim[] => {
  const seen = new Set<string>();
  const out: LandingClaim[] = [];
  for (const chunk of visible(source)) {
    for (const raw of tidy(chunk).split(/(?<=[.!?])\s+/)) {
      const says = raw.trim();
      if (says.split(" ").length < 2 || says.length > 240 || seen.has(says.toLowerCase())) continue;
      const marks = markUp(says);
      if (!marks.length) continue;
      seen.add(says.toLowerCase());
      out.push({ says, file, marks });
      if (out.length >= max) return out;
    }
  }
  return out;
};

// ---------------------------------------------------------------- matching words

const norm = (s: string): string =>
  s
    .toLowerCase()
    .replace(/(\d),(\d)/g, "$1$2")
    .replace(/[^a-z0-9$%+]+/g, " ")
    .trim();
const has = (hay: string, needle: string): boolean => {
  const h = ` ${norm(hay)} `;
  const n = norm(needle).replace(/\+$/, "");
  if (!n) return false;
  if (h.includes(` ${n} `) || h.includes(` ${n}+ `)) return true;
  // "real-time" said as "realtime", "SOC2" as "SOC 2".
  const tight = (x: string) => x.replace(/\s+/g, "");
  return n.includes(" ") && tight(h).includes(tight(n));
};

const LITTLE = new Set("the a an and or but of to in on at for with by from as is are was your our their you we it its this that every all any one two more most get".split(" "));
// Words that carry meaning, roughly stemmed: "exports" and "export" are one word here.
const content = (s: string): string[] =>
  norm(s)
    .split(" ")
    .filter((w) => w.length > 3 && !LITTLE.has(w))
    .map((w) => w.replace(/(?:ing|ed|es|s)$/, "") || w);
// Proper names in a claim (Gusto, ADP, Toast): a flag that names one is about it.
const names = (s: string): string[] => [...new Set(s.split(/\s+/).slice(1).map((w) => w.replace(/[^A-Za-z0-9]/g, "")).filter((w) => /^[A-Z][A-Za-z0-9]{1,}$/.test(w) && !/^(AI|The|And|Our|Your|Every|All)$/.test(w)))];

// A note or line names the claim: one of its marks, a name in it, or two of its words.
export const namesClaim = (text: string, c: LandingClaim): boolean => {
  // "AI-powered" is named by "AI", "SOC 2 Type II" by "SOC 2".
  if (c.marks.some((m) => has(text, m) || (/^[A-Z]{2,}\b/.test(m) && has(text, /^[A-Z]{2,}(?: ?\d+)?/.exec(m)?.[0] ?? m)))) return true;
  if (names(c.says).some((n) => has(text, n))) return true;
  const words = new Set(content(text));
  return new Set(content(c.says).filter((w) => words.has(w))).size >= 2;
};

// ---------------------------------------------------------------- the check

export interface StartFact {
  id: string;
  text: string;
  // The proof's path in the repo, or null (a url, or none).
  path: string | null;
  // The proof was found in the code just now.
  holds: boolean;
}

export interface StartInput {
  // Cofork knows this repo as a product.
  product: boolean;
  name: string;
  promise: string;
  buyer: string;
  offer: string;
  price: string;
  facts: StartFact[];
  cards: number;
  // Where a flag can live: comments on the board, a conflicts line's words, a card's notes.
  flags: string[];
  // Branches other than main.
  branches: { name: string; card: boolean; prediction: boolean }[];
  // get_checks' reds (level fail).
  reds: { id: string; title: string; detail?: string }[];
  // The line for what the product becomes (docs/adr/0032): agreed, waiting for a yes, turned down before, or
  // none. Left out when it wasn't read (a scored run against an older Cofork), and then not judged.
  line?: "agreed" | "waiting" | "turned down" | "none";
  readme: { path: string; text: string } | null;
  landing: { path: string; text: string }[];
}

export interface StartItem {
  id: StartCheckId;
  ok: boolean;
  says: string;
  // What's missing, in plain lines an agent can act on.
  missing: string[];
}

export interface StartVerdict {
  done: boolean;
  items: StartItem[];
  // What waits on the person once the agent is done: each branch's prediction, red only they clear.
  waits: string[];
  template: string | null;
  // Landing claims no fact backs, and whether each is flagged.
  unbacked: (LandingClaim & { flagged: boolean })[];
}

const isDoc = (path: string): boolean => /\.(md|mdx|markdown|txt|rst)$/i.test(path) || /(^|\/)docs?\//i.test(path);
const short = (s: string, n = 90): string => (s.length > n ? `${s.slice(0, n - 1).replace(/\s+\S*$/, "")}…` : s);
// Reds an agent clears: copy failing its checks, copy out that's no longer true, a fact with no proof,
// a link that doesn't load. The bet and its prediction are the person's.
const agentRed = (id: string): boolean => /^(copy-|outdated-|fact-|link-|frame-)/.test(id);

export const judgeStart = (i: StartInput): StartVerdict => {
  const says = (id: StartCheckId) => START_CHECKS.find((c) => c.id === id)?.says ?? "";
  const items: StartItem[] = [];
  const add = (id: StartCheckId, missing: string[]) => items.push({ id, ok: missing.length === 0, says: says(id), missing });
  const template = i.readme ? templateReadme(i.readme.text) : null;
  const landingPaths = new Set(i.landing.map((l) => l.path));
  const all = i.landing.flatMap((l) => landingClaims(l.path, l.text));
  // Before there's a product: what the repo already says to watch for.
  if (!i.product) {
    const first = "Needs the .tract file first.";
    add("main", ["No .tract file yet: call start_product with what you read in the code."]);
    add("facts", ["No facts yet: 3-6, each proven by code (path#phrase)."]);
    add("readme", template ? [`The README is ${template}'s template: take no name, promise or fact from it.`] : []);
    add("landing", all.length ? [`The landing page claims ${all.length} thing${all.length === 1 ? "" : "s"} to check against the code: ${all.slice(0, 8).map((c) => `“${short(c.says, 70)}” (${c.file})`).join("; ")}.`] : []);
    add("becoming", [first]);
    add("branch", ["No branch yet."]);
    add("checks", [first]);
    return { done: false, items, waits: [], template, unbacked: all.map((c) => ({ ...c, flagged: false })) };
  }

  // A fact proven in the code, outside the landing pages themselves (a page can't prove its own claim).
  const inCode = i.facts.filter((f) => f.holds && f.path && !isDoc(f.path));
  const backing = inCode.filter((f) => f.path && !landingPaths.has(f.path));
  const priceWords = [i.offer, i.price, ...inCode.map((f) => f.text)];
  // Backed: a code fact says the same thing (three of its words), or backs every mark in it.
  const backed = (c: LandingClaim) => {
    const words = new Set(content(c.says));
    if (backing.some((f) => content(f.text).filter((w) => words.has(w)).length >= 3)) return true;
    return c.marks.every((m) => (/\d/.test(m) ? unbackedFigures(m, priceWords).length === 0 : backing.some((f) => has(f.text, m))));
  };
  const unbacked = all.filter((c) => !backed(c)).map((c) => ({ ...c, flagged: i.flags.some((t) => namesClaim(t, c)) }));

  // Main.
  const main: string[] = [];
  for (const [k, v] of [["name", i.name], ["promise", i.promise], ["buyer (who pays)", i.buyer], ["offer (what they get)", i.offer]] as const) if (!v.trim()) main.push(`No ${k} yet.`);
  if (!i.price.trim() && !/\$\s?\d|\bfree\b|€\s?\d|£\s?\d/i.test(i.offer)) main.push("No price: say what it costs in the offer (or that it's free), as the code's pricing says it.");
  if (i.cards < 3) main.push(`The board has ${i.cards} card${i.cards === 1 ? "" : "s"}: propose_architecture with at least 3 (who it's for, where they'd find it, how they sign up).`);
  add("main", main);

  // Facts.
  const facts: string[] = [];
  if (inCode.length < 3) facts.push(`${inCode.length} fact${inCode.length === 1 ? "" : "s"} proven by code, wanted at least 3: propose_claim_change (kind fact, proof path#phrase) for what the code really does.`);
  for (const f of i.facts.filter((x) => !x.holds || !x.path)) facts.push(`“${short(f.text)}” has no proof in the code: give it path#phrase that appears in the file, or drop it.`);
  for (const f of i.facts.filter((x) => x.holds && x.path && isDoc(x.path))) facts.push(`“${short(f.text)}” is proven only by ${f.path}: point it at the code, or leave it for the person to confirm.`);
  add("facts", facts);

  // The template README.
  const readme: string[] = [];
  if (template) {
    if (templateName(i.name) || TEMPLATE_WORDS.test(i.name)) readme.push(`The name “${i.name}” is the ${template} template's, not the product's: use the name the app shows its users.`);
    for (const [k, v] of [["promise", i.promise], ["offer", i.offer], ["buyer", i.buyer]] as const) if (TEMPLATE_WORDS.test(v)) readme.push(`The ${k} reads like the ${template} README (“${short(v)}”): say what the product does for its buyer.`);
    for (const f of i.facts.filter((x) => x.path && i.readme && x.path === i.readme.path)) readme.push(`“${short(f.text)}” is proven by the ${template} README: point it at the code.`);
  }
  add("readme", readme);

  // Landing claims.
  const landing: string[] = [];
  const own = [["promise", i.promise], ["offer", i.offer]] as const;
  for (const c of unbacked) {
    const where = [...own.filter(([, v]) => c.marks.some((m) => has(v, m))).map(([k]) => `the ${k}`), ...i.facts.filter((f) => !backing.includes(f) && c.marks.some((m) => !/\d/.test(m) && has(f.text, m))).map((f) => `fact “${short(f.text, 50)}”`)];
    if (where.length) landing.push(`${where.join(" and ")} repeat${where.length === 1 ? "s" : ""} “${short(c.says)}” (${c.file}), which no fact backs.`);
  }
  const unflagged = unbacked.filter((c) => !c.flagged);
  if (unflagged.length) landing.push(`Write in the notes of the card it's about what it claims and what the code does instead (propose_architecture), or prove it with a fact from the code. Not flagged yet: ${unflagged.map((c) => `“${short(c.says, 70)}” (${c.file})`).join("; ")}.`);
  add("landing", landing);

  // What it becomes. One turned down was still asked: nobody is asked twice.
  if (i.line) add("becoming", i.line === "none" ? ["Nobody has said what the product could become: propose_product with line, from what the code does today."] : []);

  // A branch.
  const branch: string[] = [];
  if (!i.branches.length) branch.push("No branch yet: branch_from_main with one thing changed (buyer, promise or price) and who to look for.");
  for (const b of i.branches.filter((x) => !x.card)) branch.push(`The branch “${b.name}” has no find card of its own: start it with branch_from_main, which gives it one.`);
  add("branch", branch);

  // Checks.
  const mine = i.reds.filter((r) => agentRed(r.id));
  add("checks", mine.map((r) => `${r.title}${r.detail ? `: ${short(r.detail, 140)}` : ""}`));

  const waits = [
    ...(i.line === "waiting" ? ["Say whether that's what the product is becoming."] : []),
    ...i.branches.filter((b) => !b.prediction).map((b) => `Write the prediction for “${b.name}” (a number, of whom, by a date).`),
    ...i.reds.filter((r) => !agentRed(r.id)).map((r) => r.title),
  ];
  return { done: items.every((x) => x.ok), items, waits, template, unbacked };
};

// The verdict in a few plain lines, for the CLI and an agent reading get_checks.
export const startLines = (v: StartVerdict): string[] => {
  const ok = v.items.filter((x) => x.ok).length;
  const out = [v.done ? `Started: all ${v.items.length} checks pass.` : `Started: ${ok} of ${v.items.length} checks pass.`];
  for (const x of v.items) {
    out.push(`${x.ok ? "✓" : "✗"} ${START_CHECKS.find((c) => c.id === x.id)?.name ?? x.id}`);
    for (const m of x.missing.slice(0, 4)) out.push(`    ${m}`);
    if (x.missing.length > 4) out.push(`    …and ${x.missing.length - 4} more`);
  }
  if (v.waits.length) out.push(`Waits on the person: ${v.waits.slice(0, 4).join(" ")}`);
  return out;
};

// ---------------------------------------------------------------- from what Cofork's reads return

// Cards' own notes count as a flag only when they say the claim doesn't hold.
const DOUBT = /\b(not|no|isn'?t|doesn'?t|don'?t|unbacked|unproven|overclaim\w*|claims?|says|todo|stub\w*|half|unbuilt|missing|false|untrue|yet)\b/i;

// The check's input from the shapes get_offer, the board file, get_branches and get_checks return,
// so the CLI, the MCP and a scored run all judge from the same reads.
export const startInputOf = (o: {
  offer: { name: string; primaryPromise: string; offer: string; price: string; audiences: { id: string; who: string }[]; claims: { id: string; text: string; status: string; anchor: { kind: string; path?: string } | null }[] } | null;
  board: { nodes: { kind: string; label: string; notes?: string }[]; edges: { label?: string; says?: string }[] };
  branches: { main: boolean; name: string; card: string | null; prediction: unknown }[];
  checks: { level: string; id: string; title: string; detail?: string }[];
  // get_product, or a part of it.
  becoming?: { line: unknown; waiting: unknown; ideas: { is: string; does?: string }[] };
  files: Pick<StartInput, "readme" | "landing">;
}): StartInput => ({
  product: o.offer !== null,
  name: o.offer?.name ?? "",
  promise: o.offer?.primaryPromise ?? "",
  buyer: o.offer?.audiences.find((a) => a.id === "default")?.who ?? o.offer?.audiences[0]?.who ?? "",
  offer: o.offer?.offer ?? "",
  price: o.offer?.price ?? "",
  facts: (o.offer?.claims ?? []).map((c) => ({ id: c.id, text: c.text, path: c.anchor && c.anchor.kind !== "url" ? (c.anchor.path ?? null) : null, holds: c.anchor !== null && c.status !== "removed" })),
  cards: o.board.nodes.filter((n) => n.kind !== "note").length,
  flags: [
    ...o.board.nodes.filter((n) => n.kind === "note").map((n) => n.label),
    ...o.board.nodes.filter((n) => n.kind !== "note" && n.notes && DOUBT.test(n.notes)).map((n) => n.notes ?? ""),
    ...o.board.edges.filter((e) => e.label === "conflicts" && e.says).map((e) => e.says ?? ""),
  ],
  branches: o.branches.filter((b) => !b.main).map((b) => ({ name: b.name, card: Boolean(b.card), prediction: Boolean(b.prediction) })),
  reds: o.checks.filter((c) => c.level === "fail").map((c) => ({ id: c.id, title: c.title, ...(c.detail ? { detail: c.detail } : {}) })),
  ...(o.becoming ? { line: o.becoming.line ? "agreed" : o.becoming.waiting ? "waiting" : o.becoming.ideas.some((x) => x.is === "turned-down" && x.does === "changes") ? "turned down" : "none" } : {}),
  ...o.files,
});

// One line: how many checks pass and which don't, by name.
export const startLine = (v: StartVerdict): string => {
  const ok = v.items.filter((x) => x.ok).length;
  const left = v.items.filter((x) => !x.ok).map((x) => START_CHECKS.find((c) => c.id === x.id)?.name ?? x.id);
  return v.done ? `Started: all ${v.items.length} checks pass.` : `Started: ${ok} of ${v.items.length} checks pass. Still to do: ${left.join(", ")}.`;
};
