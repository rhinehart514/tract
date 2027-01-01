// A flow: what should happen when something happens, drawn as boxes and links and kept as Mermaid
// flowchart text (docs/adr/0040). This is the one place that reads it, writes it, checks it and says
// what comes next. Trying a flow on made-up people and running it on real ones both go by `next`, so
// what was tried is what runs. Pure: the app and the server share it.

import { isTracts, SORT, SORTS } from "./signals.ts";

export const BOXES = {
  signal: "Something that happened starts here",
  people: "Who there is, and how many",
  if: "Goes different ways",
  agent: "Someone does the work",
  wait: "Gives it a few days",
  yes: "Stops until you say so",
  page: "Something they see",
  split: "Tries two ways",
  price: "What it costs",
  money: "What comes in",
  goal: "What it's for",
  note: "Just words",
} as const;
export type BoxKind = keyof typeof BOXES;
export const isBoxKind = (s: string): s is BoxKind => Object.hasOwn(BOXES, s);
// The number a kind carries when nobody gave one. Kinds not here carry none.
const NUMBERS: Partial<Record<BoxKind, number>> = { people: 100, wait: 3, split: 50, price: 100, goal: 10 };

export const WHENS = ["as they come", "every morning", "when I say"] as const;
export type When = (typeof WHENS)[number];

export interface Box {
  id: string;
  kind: BoxKind;
  title: string;
  val: number | null;
  // signal: which kind of thing that happened. "asked", "fell", "citewatch.example/cited".
  sort?: string;
  // agent: what it does, when, and whether a person sees it before it goes on.
  job?: string;
  when?: When;
  asks?: boolean;
  // signal: the list it starts with, by the id it was brought in under.
  holds?: string;
  // agent: how its words go, with blanks: {name}, any column of the list, or a price box's id, so changing
  // the price changes the letter.
  says?: string;
}
export interface Link {
  a: string;
  b: string;
  // Of 100, how many are expected to go this way; null when nobody said.
  rate: number | null;
  guess: boolean;
  // Out of an `if`: when to go this way.
  rule: string | null;
  // Dotted: an agent that looks after a box, off the path.
  tie: boolean;
}
export interface Flow {
  dir: "LR" | "TD";
  boxes: Box[];
  links: Link[];
}
export const MOST_BOXES = 60;
export const MOST_TEXT = 12_000;
export const MOST_SAYS = 2000;
// The sort of a box that starts with a list, instead of waiting for something to happen.
export const LISTED = "row";

export class FlowError extends Error {
  readonly line: number;
  constructor(line: number, says: string) {
    super(line ? `Line ${line}: ${says}` : says);
    this.line = line;
  }
}

// ---- text ------------------------------------------------------------------------------------

const clean = (s: string): string => s.replace(/[ \t\r\n\f\v]+/g, " ").trim();
// What would end a label early, or be taken for something else, is written as Mermaid's own codes and
// read back, so a title says what its writer typed.
const code = (c: string): string => `#${c.codePointAt(0) ?? 0};`;
const esc = (s: string): string => clean(s).replace(/#(?=\w+;)|<(?=[a-z/!])|["[\]{}|`]/gi, (c) => (c === '"' ? "#quot;" : code(c)));
const NAMED: Record<string, string> = { quot: '"', amp: "&", lt: "<", gt: ">", apos: "'", nbsp: " " };
// Line breaks and other controls become a space; what turns text round or can't be seen is dropped.
const seen = (s: string): string => s.replace(/[\p{Cc}\u2028\u2029]+/gu, " ").replace(/[\p{Bidi_Control}\u200B\u2060-\u2064\uFEFF\u{E0000}-\u{E007F}]/gu, "");
// A code can stand for a line break or a mark that turns text round, and what a person reads before a
// yes has to be what's there.
const unesc = (s: string): string => seen(s.replace(/#(?:(\d{1,7})|(quot|amp|lt|gt|apos|nbsp));/g, (all, n: string | undefined, name: string | undefined) => (name ? (NAMED[name] ?? all) : Number(n) <= 0x10ffff ? String.fromCodePoint(Number(n)) : all)));
// A share is written after the rule, so a rule's own closing % is written as a code.
const inRule = (s: string): string => esc(clean(s).replace(/>=\s*(?=\$?\d)/g, "at least ").replace(/<=\s*(?=\$?\d)/g, "at most ").replace(/>\s*(?=\$?\d)/g, "over ").replace(/<\s*(?=\$?\d)/g, "under ")).replace(/%$/, code("%"));
// Slashes part an agent's words from each other, so one inside them is written as a code.
const part = (s: string): string => esc(s).replace(/\//g, code("/"));
const plain = (n: number): string => String(Math.round(n * 100) / 100);
// Words Mermaid keeps for itself.
const TAKEN = /^(end|call|href|click|style|class|classdef|linkstyle|default|graph|subgraph|flowchart|interpolate|direction)$/i;
export const safeId = (id: string): string => (TAKEN.test(id) ? `${id}1` : id);

const labelOf = (b: Box): string => {
  if (b.kind === "agent") return `agent: ${[b.title || "Helper", b.job || "Do this step", b.when ?? WHENS[0], b.asks === false ? "on its own" : "asks first"].map(part).join(" / ")}`;
  if (b.kind === "signal") return `signal: ${part(b.title)}${b.sort ? ` / ${esc(b.sort)}` : ""}`;
  return `${b.kind}: ${esc(b.title)}${b.val === null ? "" : `, ${plain(b.val)}`}`;
};
const boxText = (b: Box): string => (b.kind === "agent" ? `[["${labelOf(b)}"]]` : b.kind === "if" ? `{"${labelOf(b)}"}` : b.kind === "signal" ? `(["${labelOf(b)}"])` : `["${labelOf(b)}"]`);
const linkText = (l: Link): string => {
  if (l.tie) return `${l.a} -.- ${l.b}`;
  const rate = l.rate === null || (l.rule === null && l.rate === 100) ? "" : `${l.guess ? "~" : ""}${plain(l.rate)}%`;
  const says = l.rule === null ? rate : `"${[inRule(l.rule) || "otherwise", rate].filter(Boolean).join(", ")}"`;
  return `${l.a} -->${says ? `|${says}|` : ""} ${l.b}`;
};
// What a box holds and how its words go are comment lines, like where it sits: every other reader of
// Mermaid leaves them be.
const inside = (b: Box): string[] => [...(b.holds ? [`  %% holds ${b.id} ${b.holds}`] : []), ...(b.says ? [`  %% says ${b.id} ${JSON.stringify(b.says)}`] : [])];
export const writeFlow = (f: Flow): string => [`flowchart ${f.dir}`, ...f.boxes.map((b) => `  ${b.id}${boxText(b)}`), ...f.links.map((l) => `  ${linkText(l)}`), ...f.boxes.flatMap(inside)].join("\n");
const HOLDS = /^%%\s*holds\s+(\S+)\s+([a-z0-9][a-z0-9-]{0,79})$/;
const SAYS = /^%%\s*says\s+(\S+)\s+(".*")$/;
export const letter = (s: string): string => s.split("\n").map((l) => seen(l).trimEnd()).join("\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, MOST_SAYS);
const saysIn = (json: string): string => {
  try {
    const says: unknown = JSON.parse(json);
    return typeof says === "string" ? letter(says) : "";
  } catch {
    // A line nobody can read is only a comment.
    return "";
  }
};

// Read before the codes are turned back into characters, so a slash that was typed stays put.
const agentOf = (s: string): Pick<Box, "title" | "job" | "when" | "asks"> => {
  const [name, job, when, how] = s.split(/\s\/(?=\s)|\s\/$/.test(s) ? /(?<=^|\s)\/(?=\s|$)/ : "/").map((x) => unesc(x.trim()));
  // Only the plain "on its own" lets it go on unseen: anything unclear asks first.
  return { title: name || "Helper", job: job || "Do this step", when: WHENS.find((w) => w.toLowerCase() === when?.toLowerCase()) ?? WHENS[0], asks: !/^(?:on (?:its|their|his|her) own|without asking)\b/i.test(how ?? "") };
};
const signalOf = (says: string): Pick<Box, "title" | "sort"> => {
  const i = says.lastIndexOf(" / ");
  const tail = i < 0 ? "" : unesc(says.slice(i + 3).trim());
  // What isn't a sort is part of the title: "Someone asks about A / B testing".
  const sort = SORT.test(tail) ? tail : Object.hasOwn(SORTS, tail.toLowerCase()) ? tail.toLowerCase() : "";
  return sort ? { title: unesc(says.slice(0, i).trim()), sort } : { title: unesc(says) };
};
// "Kit, 295", "Give them time, 2 weeks", or only the number.
const numbered = (kind: BoxKind, says: string, base: number): Pick<Box, "title" | "val"> => {
  const NUM = String.raw`\$?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k\b)?\s*(%|days?|weeks?)?`;
  const value = (n: string, k: string | undefined, unit: string | undefined) => Number(n.replace(/,/g, "")) * (k ? 1000 : 1) * (kind === "wait" && /^week/i.test(unit ?? "") ? 7 : 1);
  const alone = new RegExp(`^${NUM}$`, "i").exec(says);
  const after = alone ? null : new RegExp(String.raw`^(.*?),\s*${NUM}$`, "is").exec(says);
  if (after?.[2]) return { title: unesc((after[1] ?? "").trim()), val: value(after[2], after[3], after[4]) };
  // "$89 a month": the amount wherever it's written, and the rest is what it's called.
  const priced = kind === "price" && !alone ? /\$\s?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)(k\b)?/i.exec(says) : null;
  if (priced?.[1]) return { title: unesc(`${says.slice(0, priced.index)} ${says.slice(priced.index + priced[0].length)}`.replace(/^[\s/:,-]+|[\s/:,-]+$/g, "").replace(/\s+/g, " ")).replace(/^./, (c) => c.toUpperCase()) || "Price", val: value(priced[1], priced[2], undefined) };
  const only = alone ?? (kind === "wait" ? /(\d+)\s*()(days?|weeks?)\b/i.exec(says) : null);
  return { title: unesc(says), val: only?.[1] ? value(only[1], only[2], only[3]) : base };
};
const boxOf = (id: string, label: string, diamond: boolean): Box => {
  const m = /^(\w+)\s*:\s*(.*)$/s.exec(label);
  const word = m?.[1]?.toLowerCase() ?? "";
  // "claude: …" is how an agent was first written: a writer, unless it says otherwise.
  const named = word === "claude" ? "agent" : word;
  const kind: BoxKind = isBoxKind(named) ? named : diamond ? "if" : "note";
  const says = (isBoxKind(named) ? (m?.[2] ?? "") : label).trim();
  if (kind === "agent") return { id, kind, val: null, ...agentOf(word === "claude" ? `Writer / ${says}` : says) };
  if (kind === "signal") return { id, kind, val: null, ...signalOf(says) };
  const base = NUMBERS[kind];
  if (base === undefined) return { id, kind, title: unesc(says), val: null };
  return { id, kind, ...numbered(kind, says, base) };
};

// Longest openers first, so "([" isn't read as "(".
const SHAPES: [string, string][] = [["(((", ")))"], ["([", "])"], ["((", "))"], ["[[", "]]"], ["[(", ")]"], ["{{", "}}"], ["[", "]"], ["(", ")"], ["{", "}"], [">", "]"]];
const ID = /^[\p{L}_][\p{L}\p{M}\p{N}_]*(?:-[\p{L}\p{N}_]+)*/u;
// One box as written: its id, and its words when this is where they're given. Null when it isn't finished.
const nodeAt = (rest: string): { id: string; label: string | null; diamond: boolean; length: number } | null => {
  const id = ID.exec(rest)?.[0];
  if (!id) return null;
  let at = id.length;
  let label: string | null = null;
  let diamond = false;
  const gap = () => (at += /^\s*/.exec(rest.slice(at))?.[0].length ?? 0);
  gap();
  const shape = SHAPES.find(([open]) => rest.startsWith(open, at));
  if (shape) {
    const [open, close] = shape;
    at += open.length;
    gap();
    diamond = open.startsWith("{");
    // Quoted words may hold anything, brackets too.
    const quoted = /^"([^"]*)"\s*/.exec(rest.slice(at));
    if (quoted && rest.startsWith(close, at + quoted[0].length)) {
      label = quoted[1] ?? "";
      at += quoted[0].length + close.length;
    } else {
      const end = rest.indexOf(close, at);
      if (end < 0) return null;
      label = rest.slice(at, end).trim().replace(/^[/\\](.*)[/\\]$/, "$1");
      at = end + close.length;
    }
    label = label.replace(/<br\s*\/?>/gi, " ").replace(/^`(.*)`$/s, "$1");
  }
  at += /^\s*(?::::[\w-]+)?\s*/.exec(rest.slice(at))?.[0].length ?? 0;
  return { id: safeId(id), label, diamond, length: at };
};
// "-->", "---", "==>", "--o", "-.->", or with its words in the middle: "-- yes -->".
const ARROW = /^(?:(?:--|==|-\.)\s+(.+?)\s+(?:-{2,}[>ox]|={2,}>|\.+->|-{3,})|(-\.+-(?!>))|<?-\.+->|<?-{2,}[>ox]|<?={2,}[>ox]|-{3,}|={3,})\s*(?:\|\s*(?:"([^"]*)"|([^|]*?))\s*\|)?\s*/;
const SKIP = /^(?:%%|```|(?:classDef|class|style|linkStyle|click|direction)\s|subgraph\b|end$|accTitle\b|accDescr\b|title:|---$)/;
// Pasted in by mistake: say so, rather than draw its words as boxes.
const OTHER = /^(?:sequenceDiagram|classDiagram|stateDiagram(?:-v2)?|erDiagram|gantt|pie|mindmap|journey|gitGraph|timeline)\b/;
// The share on a link, taken from the end of what it says, or from the start: "~20%", "has a website, 60%".
const shareIn = (text: string): { says: string; rate: number | null; guess: boolean } => {
  const m = /(?:^|,\s*|\s+(?=~))(~)?\s*(\d+(?:\.\d+)?)\s*%$/.exec(text) ?? /^(~)?\s*(\d+(?:\.\d+)?)\s*%(?:,\s*|$)/.exec(text) ?? /(?<!\b(?:over|above|under|below|than|least|most|to|is|are)|[<>=])\s+(~)?(\d+(?:\.\d+)?)\s*%$/i.exec(text);
  if (!m?.[2]) return { says: text, rate: null, guess: false };
  return { says: (text.slice(0, m.index) + text.slice(m.index + m[0].length)).trim(), rate: Math.min(100, Number(m[2])), guess: m[1] === "~" };
};

// Reads any plain Mermaid flowchart. A box with no kind is a note, and a diamond with none is an `if`.
export const readFlow = (text: string): Flow => {
  if (text.length > MOST_TEXT) throw new FlowError(0, `That's more than ${MOST_TEXT} characters. Make two flows of it.`);
  const boxes = new Map<string, Box>();
  const links: (Omit<Link, "rule"> & { says: string })[] = [];
  const held: { id: string; holds?: string; says?: string }[] = [];
  let dir: Flow["dir"] = "LR";
  text.split("\n").forEach((raw, i) => {
    const line = i + 1;
    let rest = raw.trim().replace(/;$/, "");
    const holds = HOLDS.exec(rest);
    const says = SAYS.exec(rest);
    if (holds?.[1] && holds[2]) held.push({ id: safeId(holds[1]), holds: holds[2] });
    if (says?.[1] && says[2]) held.push({ id: safeId(says[1]), says: saysIn(says[2]) });
    if (!rest || SKIP.test(rest)) return;
    if (OTHER.test(rest)) throw new FlowError(line, "this is another kind of drawing. It has to start with “flowchart”.");
    const head = /^(?:flowchart|graph)(?:\s+(LR|RL|TD|TB|BT))?\s*(?:;|$)/i.exec(rest);
    if (head) {
      dir = /^(TD|TB|BT)$/i.test(head[1] ?? "LR") ? "TD" : "LR";
      rest = rest.slice(head[0].length).trim();
    }
    // The boxes a link is coming from, and the link; "a & b" names several at once.
    let before: string[] = [];
    let by: Omit<(typeof links)[number], "a" | "b"> | null = null;
    while (rest) {
      const here: string[] = [];
      for (;;) {
        const m = nodeAt(rest);
        if (!m) throw new FlowError(line, "this isn't finished yet.");
        rest = rest.slice(m.length);
        if (m.label !== null) boxes.set(m.id, boxOf(m.id, clean(m.label), m.diamond));
        else if (!boxes.has(m.id)) boxes.set(m.id, { id: m.id, kind: "note", title: m.id, val: null });
        here.push(m.id);
        if (!rest.startsWith("&")) break;
        rest = rest.slice(1).trim();
      }
      if (by) {
        const l = by;
        for (const a of before)
          for (const b of here) {
            if (a === b) throw new FlowError(line, `${a} leads to itself.`);
            if (!links.some((x) => x.a === a && x.b === b && x.says === l.says && x.tie === l.tie)) links.push({ a, b, ...l });
          }
      }
      before = here;
      by = null;
      if (!rest) break;
      // More than one statement on a line.
      if (rest.startsWith(";")) {
        rest = rest.slice(1).trim();
        before = [];
        continue;
      }
      const w = ARROW.exec(rest);
      if (!w) throw new FlowError(line, "use --> to join two boxes.");
      const { says, rate, guess } = shareIn(clean(w[3] ?? w[4] ?? w[1] ?? ""));
      by = { tie: w[2] !== undefined, rate, guess, says: unesc(says) };
      rest = rest.slice(w[0].length);
      if (!rest) throw new FlowError(line, "what does it lead to?");
    }
  });
  for (const x of held) {
    const b = boxes.get(x.id);
    if (b?.kind === "signal" && b.sort === LISTED && x.holds) b.holds = x.holds;
    if (b?.kind === "agent" && x.says) b.says = x.says;
  }
  if (boxes.size > MOST_BOXES) throw new FlowError(0, `That's more than ${MOST_BOXES} boxes. Make two flows of it.`);
  return {
    dir,
    boxes: [...boxes.values()],
    links: links.map(({ says, ...l }) => {
      if (l.tie) return { ...l, rate: null, guess: false, rule: null };
      if (boxes.get(l.a)?.kind === "if") return { ...l, rule: says || "otherwise" };
      return { ...l, rate: l.rate ?? 100, rule: null };
    }),
  };
};

// As much of a drawing as is written so far, while somebody is still writing it: whole lines only. A line
// naming a box whose own line hasn't come waits for it, so nothing is drawn as one thing and turns into another.
export const soFar = (text: string): Flow => {
  const kept: string[] = [];
  let f: Flow = { dir: "LR", boxes: [], links: [] };
  const take = (line: string): boolean => {
    try {
      const more = readFlow([...kept, line].join("\n"));
      if (more.boxes.some((b) => b.kind === "note" && b.title === b.id)) return false;
      f = more;
      kept.push(line);
      return true;
    } catch {
      return false;
    }
  };
  text.split("\n").slice(0, -1).filter((l) => !take(l)).forEach(take);
  return f;
};

// What a blank in somebody's words stands for: a price by its box, or a column of the row they're about.
// One nobody can fill is left showing.
const BLANK = /\{([\p{L}_][\p{L}\p{N} _-]{0,59})\}/gu;
const loose = (k: string): string => k.toLowerCase().replace(/[\s_-]/g, "");
export const dollars = (n: number): string => `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
export const filled = (f: Flow, says: string, row: Facts = {}): string =>
  says.replace(BLANK, (all: string, key: string) => {
    const b = boxAt(f, key);
    if (b && b.val !== null) return b.kind === "price" ? dollars(b.val) : String(b.val);
    const v = Object.entries(row).find(([k]) => loose(k) === loose(key))?.[1];
    return v === undefined || v === "" ? all : String(v);
  });

// ---- rules -----------------------------------------------------------------------------------

export type Fact = string | number | boolean;
export type Facts = Record<string, Fact>;
export type Rule =
  | { is: "else" }
  // Exact: it names a fact.
  | { is: "same"; fact: string; to: string }
  | { is: "differs"; fact: string; to: string }
  | { is: "over" | "under"; fact: string; than: number; or: boolean }
  // Needs judgement: true or not of what they said.
  | { is: "judge"; says: string };

const ELSE = /^(?:else|otherwise|if not|not|neither|anything else|any other case|in any other case|everyone else|everybody else|anyone else|anybody else|all others|the others|the rest|none of (?:these|those|the above)|default)$/;
// The things someone can have done, and every way of saying each.
const DONE: Record<string, string> = {
  replied: "replied|reply|replies|a reply|an answer|answer|answers|answered|respond|responds|responded|response|a response|write back|writes back|wrote back|written back|get back|gets back|got back|message back|messaged back|email back|emailed back|got a reply|got an answer|heard back",
  paid: "paid|pay|pays|paid up|payment|a payment|buy|buys|bought|purchase|purchases|purchased|a purchase|made a purchase",
  opened: "opened|open|opens",
  clicked: "clicked|click|clicks",
  "signed up": "signed up|sign up|signs up|signup|signed-up|a signup",
  booked: "booked|book|books|a booking|booking|booked a call|book a call|books a call",
  visited: "visited|visit|visits",
  called: "called|call|calls",
  subscribed: "subscribed|subscribe|subscribes",
  unsubscribed: "unsubscribed|unsubscribe|unsubscribes",
  cancelled: "cancelled|canceled|cancel|cancels",
  bounced: "bounced|bounce|bounces",
  referred: "referred|refer|refers",
  installed: "installed|install|installs|an install",
  donated: "donated|donate|donates|donation|a donation",
  listed: "listed|a listing",
};
const VERBS = new Map(Object.entries(DONE).flatMap(([as, all]) => all.split("|").map((said): [string, string] => [said, as])));
const doneOf = (s: string): string | null => {
  const t = s.replace(/^(?:(?:has|have|had|did|does|do|was|were|is|are|been|already|just|actually|ever|they|we)\s+)+/, "").replace(/(?:\s+(?:yet|already|at all|to us|us|it|me|them|(?:after|in|within) (?:a |an |\d+ )?(?:days?|weeks?|while)))+$/, "");
  return VERBS.get(t) ?? VERBS.get(t.replace(/^(?:an?|any|even|the)\s+/, "")) ?? null;
};
const bare = (s: string): string => s.replace(/^(?:an?|any|the)\s+/, "");
export const factName = (s: string): string => {
  const f = bare(bare(s.toLowerCase().replace(/^(?:they|the|their|it|its|an?|any)\s+/, "")).replace(/^(?:have|has|had)\s+/, "")).replace(/^number of\s+/, "").replace(/\s+/g, " ").trim();
  if (/^(?:tries|try|tried|times|times tried|attempts)$/.test(f)) return "tries";
  return doneOf(f) ?? f;
};
// What only reading their words can settle.
const FEELS = /interest|\bkeen\b|excited|\bsound|\bseem|happy|angry|annoyed|upset|frustrat|\brude\b|\bsure\b|unsure|curious|complain|worried|confused|\bbusy\b|\blater\b|\bmaybe\b|competitor|thank|\blikes?\b|\blove|\bhates?\b|\basks?\b|asked|asking|\bwants?\b|mention|\bsays?\b|\bsaid\b/;
const JUDGING = /^(?:(?:is|are)\s+)?(?:sounds?|seems?|looks?|asks?|asked|asking|says?|said|mentions?|mentioned|wants?|wanted)\b/;
const SILENCE = /^(?:(?:we(?:'ve)? )?(?:heard|hear|got|get) (?:nothing|no reply|no answer)(?: back)?|(?:nobody|no one) (?:replied|answered|wrote back)|(?:said|says) nothing|nothing(?: back)?(?: yet)?|silence|silent|(?:went|gone|goes|stays|stayed) (?:quiet|silent)|quiet|ghosted(?: us| me)?|no word(?: back)?)$/;
const OVER = ">=|>|over|above|more than|at least";
const OPS = `${OVER}|<=|<|under|below|less than|fewer than|at most|up to`;
const NUMBERED = new RegExp(String.raw`^(.*?)\s*(?:\b(?:is|are|of)\s+)?(?:(?<![a-z])(${OPS}))\s*(\$)?(\d+(?:\.\d+)?)\s*(k\b)?\s*(.*)$`);
const COUNTS: Record<string, string> = { two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", ten: "10", second: "2", third: "3", fourth: "4", fifth: "5" };
// The many ways of writing an amount or a count, brought down to "at least 3 tries" and the like.
const counted = (s: string): string =>
  s
    .replace(/(\d),(?=\d{3}\b)/g, "$1")
    .replace(/≥/g, ">=")
    .replace(/≤/g, "<=")
    .replace(/\btwice\b/g, "2 times")
    .replace(/\bonce\b/g, "1 times")
    .replace(/\b(two|three|four|five|six|seven|eight|nine|ten)\b/g, (w) => COUNTS[w] ?? w)
    .replace(/\bone(?= (?:times|tries|or more))/g, "1")
    .replace(/\bno more than\b/g, "at most")
    .replace(/\bno (?:less|fewer) than\b/g, "at least")
    .replace(/(\$?\d+(?:\.\d+)?k?)((?: [a-z]+)?) (?:or|and) (?:more|up|higher|over)\b/g, "at least $1$2")
    .replace(/(\$?\d+(?:\.\d+)?k?)((?: [a-z]+)?) (?:or) (?:less|fewer|under|lower)\b/g, "at most $1$2")
    .replace(/(\$?\d+(?:\.\d+)?k?)\+/g, "at least $1")
    .replace(/\b(?:(second|third|fourth|fifth)|([2-5])(?:nd|rd|th)) (?:time|try|go|attempt)(?: around)?\b/g, (_, w: string | undefined, n: string | undefined) => `at least ${n ?? COUNTS[w ?? ""]} tries`)
    .replace(new RegExp(`^(?:we(?:'ve)? )?(?:have |has )?(?:already )?tried (?=(?:${OPS})\\b)`), "")
    .replace(/^(?:(?:(?:we(?:'ve)? )?(?:have |has )?(?:already )?tried|after) (\d+)(?: (?:tries|times|attempts))?|(\d+) (?:tries|times|attempts))(?: already)?$/, (_, a: string | undefined, b: string | undefined) => `at least ${a ?? b} tries`);
export const ruleOf = (words: string, question = ""): Rule => {
  const typed = words.trim().toLowerCase().replace(/[’‘]/g, "'").replace(/[.!?]+$/, "").replace(/\s+/g, " ").replace(/^(?:if|when)\s+/, "");
  const s = counted(typed.replace(/^(?:they've|they're|they|someone|the person|he|she)\s+/, ""));
  const judge: Rule = { is: "judge", says: words.trim() };
  const same = (fact: string, to: string): Rule => ({ is: "same", fact, to });
  if (!s || ELSE.test(s) || ELSE.test(typed)) return { is: "else" };
  if (SILENCE.test(s)) return same("replied", "no");
  if (/without (?:buying|paying|purchasing)/.test(s)) return same("paid", "no");
  // The box's own question, with the words that only make it one taken off.
  const asked = question.toLowerCase().replace(/\?/g, "").trim();
  if (/^(?:yes|no|true|false)$/.test(s)) return same((doneOf(asked) ?? factName(asked.replace(/^(?:do|does|did|have|has|is|are)\s+/, ""))) || "yes", /^(?:yes|true)$/.test(s) ? "yes" : "no");
  if (JUDGING.test(s)) return judge;
  let m = NUMBERED.exec(s);
  if (m?.[2] && m[4]) {
    const [, before = "", op = "", dollar, n, k, after = ""] = m;
    const noun = factName(before || (dollar || /^(?:an?|per|each)\b/.test(after) ? "" : after));
    const money = /^(?:spend|spends|spent|pay|pays|paid|amount|payment|bill|order|total|dollars?|usd|bucks)\b/.test(noun);
    const counting = /^(?:tries|times|attempts)\b/.test(noun);
    const unnamed = dollar ? "amount" : factName(asked.replace(/^(?:how (?:much|many))\s+/, "")) || "amount";
    return { is: new RegExp(`^(?:${OVER})$`).test(op) ? "over" : "under", fact: counting ? "tries" : money ? "amount" : noun || unnamed, than: Number(n) * (k ? 1000 : 1), or: /=|at least|at most|up to/.test(op) };
  }
  const did = doneOf(s);
  if (did) return same(did, "yes");
  m = /^(has not|have not|had not|did not|does not|do not|has never|have never|has no|have no|hasn't|haven't|hadn't|didn't|doesn't|don't|isn't|aren't|wasn't|without|never|not|no)\s+(.+)$/.exec(s);
  if (m?.[1] && m[2]) {
    const no = doneOf(m[2]);
    if (no) return same(no, "no");
    // "no website", "doesn't have a website". Anything else not done ("didn't like it") takes reading.
    const owned = m[2].replace(/^(?:have|has|had|got)\s+(?:got\s+)?/, "");
    const thing = bare(owned);
    const has = /^(?:has no|have no|no|without)$/.test(m[1]) || owned !== m[2];
    return has && !FEELS.test(thing) && thing.split(" ").length < 4 ? same(factName(thing), "no") : judge;
  }
  if (FEELS.test(s)) return judge;
  // "it is urgent" and "price is too high" are opinions, not facts.
  const fact = (subject: string, value: string) => subject.split(" ").length < 4 && !/^(?:this|that|it|there|what|who)$/.test(subject) && !/^(?:too|very|so|really|quite|a bit|kind of|not)\b/.test(value);
  m = /^(.+?)\s*(?:!=|≠|\bis (?:anything but|something other than|other than|not)\b|\bisn't\b|\bare not\b|\baren't\b)\s*(.+)$/.exec(s);
  if (m?.[1] && m[2]) return fact(m[1], m[2]) ? { is: "differs", fact: factName(m[1]), to: m[2] } : judge;
  m = /^(.+?)\s*(?:==?|\bis\b|\bare\b)\s*(.+)$/.exec(s);
  if (m?.[1] && m[2]) return fact(m[1], m[2]) ? same(factName(m[1]), m[2]) : judge;
  m = /^(?:has got|have got|has|have|with|got)\s+(.+)$/.exec(s);
  if (m?.[1] && bare(m[1]).split(" ").length < 4) return same(factName(bare(m[1])), "yes");
  return judge;
};
const wordOf = (v: Fact | undefined): string => (v === undefined || v === false || v === "" ? "no" : v === true ? "yes" : String(v).toLowerCase());
// Whether an exact rule holds. A number nobody knows isn't over or under anything.
export const holds = (r: Exclude<Rule, { is: "else" } | { is: "judge" }>, facts: Facts): boolean => {
  // A program's "jobs_a_month" or "jobsAMonth" is the rule's "jobs a month".
  const key = (k: string) => k.toLowerCase().replace(/[\s_-]/g, "");
  const v = facts[r.fact] ?? Object.entries(facts).find(([k]) => key(k) === key(r.fact))?.[1];
  if (r.is === "same") return wordOf(v) === r.to || (r.to === "yes" && v !== undefined && !["no", "0"].includes(wordOf(v)) && typeof v !== "boolean");
  if (r.is === "differs") return wordOf(v) !== r.to;
  const n = typeof v === "number" ? v : typeof v === "string" && v.replace(/[$,\s]/g, "") ? Number(v.replace(/[$,]/g, "")) : NaN;
  return !Number.isNaN(n) && ((r.or && n === r.than) || (r.is === "over" ? n > r.than : n < r.than));
};

// What a goal counts, from its own words: the ones who paid, the money, the ones who replied, or only
// how many got to it.
export const goalCounts = (title: string): "money" | "paying" | "replies" | "reached" => {
  const s = title.toLowerCase();
  if (/\$|\b(revenue|mrr|dollars|money|earn\w*)\b/.test(s)) return "money";
  if (/\b(paying|paid|pays?|payments?|buyers?|buy|buys|bought|customers?|sales?|sold|purchases?)\b/.test(s)) return "paying";
  if (/\b(repl\w*|answers?|answered|respond\w*|responses?|(write|writes|wrote|written) back|hear back|heard back)\b/.test(s)) return "replies";
  return "reached";
};

// ---- shape -----------------------------------------------------------------------------------

export const boxAt = (f: Flow, id: string): Box | undefined => f.boxes.find((b) => b.id === id);
export const outs = (f: Flow, id: string): Link[] => f.links.filter((l) => l.a === id && !l.tie);
export const tends = (f: Flow, id: string): string | null => f.links.find((l) => l.a === id && l.tie)?.b ?? null;
export const linkKey = (l: Link): string => `${l.a}>${l.b}>${l.rule ?? ""}`;
// Of 100, how many are expected this way: its own number, or a share of what the others leave.
export const shareOf = (f: Flow, l: Link): { rate: number; guess: boolean } => {
  if (l.rate !== null) return { rate: l.rate, guess: l.guess };
  const beside = outs(f, l.a);
  return { rate: Math.max(0, 100 - beside.reduce((n, x) => n + (x.rate ?? 0), 0)) / Math.max(1, beside.filter((x) => x.rate === null).length), guess: true };
};
// The links that go back to an earlier box.
export const goesBack = (f: Flow): Set<Link> => {
  const seen = new Map<string, 1 | 2>();
  const back = new Set<Link>();
  const walk = (id: string): void => {
    seen.set(id, 1);
    for (const l of outs(f, id)) {
      if (seen.get(l.b) === 1) back.add(l);
      else if (!seen.has(l.b)) walk(l.b);
    }
    seen.set(id, 2);
  };
  const into = new Set(f.links.filter((l) => !l.tie).map((l) => l.b));
  for (const b of [...f.boxes.filter((x) => !into.has(x.id)), ...f.boxes]) if (!seen.has(b.id)) walk(b.id);
  return back;
};

// ---- what comes next -------------------------------------------------------------------------

// One signal, or one made-up person, on its way.
export interface Walker {
  at: string;
  // When it got to this box, in ms.
  since: number;
  facts: Facts;
  // How many times it has been to each box, this one counted.
  visits: Record<string, number>;
  // What this box asked for is done: the work handed back (and seen, when it asks first), or the yes given.
  ready: boolean;
  // Something came back from them since it got here.
  heard: boolean;
  // For a rule that takes judgement: the words of the ones judged true here; null when nobody has yet.
  judged: string[] | null;
  // 0 to 100, its own for each box it's at: which side of a test.
  roll: number;
  // Words a person said yes to and hasn't posted yet. `wake`: the one they were handed back on.
  post?: { words: string; wake: number; url?: string; who?: string };
  // What a person has posted to them, so it's never offered again.
  posted?: { words: string; on: string }[];
  // Money came back through this one's own link. What started it doesn't count.
  paidBack?: boolean;
  // The links it has gone along, "a>b", so what really went each way can be counted.
  took?: string[];
  // Set when another loop started it: how many times it has been passed on, the names on the links of
  // those before it (a result on its own counts for them too), and whether it's about somebody.
  up?: { hops: number; refs: string[]; person: boolean };
}
export type Next =
  | { do: "go"; link: Link }
  | { do: "wait"; until: number }
  | { do: "wake"; box: Box }
  | { do: "yes"; box: Box }
  | { do: "judge"; box: Box; says: string[] }
  // Up to them: nobody can be moved on, only seen to have gone.
  | { do: "theirs"; links: Link[] }
  | { do: "end"; why: "arrived" | "no rule fits" | "going in circles" | "box is gone" };

const DAY = 86_400_000;
export const CIRCLES = 8;
export const next = (f: Flow, w: Walker, now: number, morning: (after: number) => number = (t) => t + DAY): Next => {
  const box = boxAt(f, w.at);
  if (!box) return { do: "end", why: "box is gone" };
  if ((w.visits[box.id] ?? 0) > CIRCLES) return { do: "end", why: "going in circles" };
  const out = outs(f, box.id);
  if (box.kind === "wait") {
    const until = w.since + (box.val ?? 0) * DAY;
    if (now < until && !w.heard) return { do: "wait", until };
  }
  if (box.kind === "agent" && !w.ready) {
    if (box.when === "every morning") {
      const until = morning(w.since);
      if (now < until) return { do: "wait", until };
    }
    return { do: "wake", box };
  }
  if (box.kind === "yes" && !w.ready) return { do: "yes", box };
  if (!out.length) return { do: "end", why: "arrived" };
  if (box.kind === "if") {
    const facts: Facts = { ...w.facts, tries: w.visits[box.id] ?? 0 };
    // Paying is answering: where a box doesn't ask about money, someone who paid has replied, so they're
    // never chased as if they'd said nothing. Where it does ask, each rule goes by its own fact.
    const asksMoney = out.some((l) => ((r) => r.is !== "else" && r.is !== "judge" && (r.fact === "paid" || r.fact === "amount"))(ruleOf(l.rule ?? "", box.title)));
    if (w.paidBack && !asksMoney) facts.replied = true;
    let last: Link | null = null;
    for (const l of out) {
      const r = ruleOf(l.rule ?? "", box.title);
      if (r.is === "else") last ??= l;
      else if (r.is === "judge") {
        // There's nothing to judge until they've said something, or a list says something of them.
        if (!facts.said && !facts.row) continue;
        if (w.judged === null) return { do: "judge", box, says: out.flatMap((x) => ((y) => (y.is === "judge" ? [y.says] : []))(ruleOf(x.rule ?? "", box.title))) };
        if (w.judged.includes(r.says)) return { do: "go", link: l };
      } else if (holds(r, facts)) return { do: "go", link: l };
    }
    return last ? { do: "go", link: last } : { do: "end", why: "no rule fits" };
  }
  if (box.kind === "split" && out.length > 1) {
    const second = out[1];
    const first = out[0];
    if (first && second) return { do: "go", link: w.roll < (box.val ?? 50) ? second : first };
  }
  const sure = out.find((l) => l.rate === 100);
  return sure ? { do: "go", link: sure } : { do: "theirs", links: out };
};
export const walk = (w: Walker, to: string, now: number, roll: number): Walker => ({ ...w, at: to, since: now, visits: { ...w.visits, [to]: (w.visits[to] ?? 0) + 1 }, ready: false, heard: false, judged: null, roll });
export const setOff = (at: string, facts: Facts, now: number, roll: number): Walker => ({ at, since: now, facts, visits: { [at]: 1 }, ready: false, heard: false, judged: null, roll });

// ---- what's wrong with it --------------------------------------------------------------------

export interface Trouble {
  box: string | null;
  says: string;
  // It can't be turned on like this.
  stops: boolean;
}
export const troubles = (f: Flow): Trouble[] => {
  const out: Trouble[] = [];
  // A signal box that something leads to says that it happened; the others are what starts the flow.
  const led = new Set(f.links.filter((l) => !l.tie).map((l) => l.b));
  const signals = f.boxes.filter((b) => b.kind === "signal" && !led.has(b.id));
  for (const b of f.boxes.filter((x) => x.kind === "signal" && led.has(x.id))) {
    if (!b.sort) out.push({ box: b.id, says: `“${b.title}” doesn't say which signal it means.`, stops: true });
    else if (isTracts(b.sort)) out.push({ box: b.id, says: `“${b.title}” can't say “${b.sort}”: only what really came back can. Use a word of your own.`, stops: true });
    else if (signals.some((x) => x.sort?.toLowerCase() === b.sort?.toLowerCase())) out.push({ box: b.id, says: `“${b.title}” would start this same flow again.`, stops: true });
  }
  if (!signals.length) out.push({ box: null, says: "Nothing starts it. Add a signal: what has to happen first.", stops: true });
  for (const b of signals) {
    if (!b.sort) out.push({ box: b.id, says: `“${b.title}” doesn't say which signal it means.`, stops: true });
    if (b.sort === LISTED && !b.holds) out.push({ box: b.id, says: `“${b.title}” has nobody on it yet. Give it a list.`, stops: true });
    if (!outs(f, b.id).length) out.push({ box: b.id, says: `Nothing happens after “${b.title}”.`, stops: true });
  }
  for (const b of f.boxes) {
    const o = outs(f, b.id);
    if (b.kind === "if") {
      if (!o.length) out.push({ box: b.id, says: `“${b.title}” doesn't lead anywhere.`, stops: true });
      else if (!o.some((l) => ruleOf(l.rule ?? "", b.title).is === "else")) out.push({ box: b.id, says: `“${b.title}” needs an “otherwise”, for whoever fits none of its rules.`, stops: false });
    }
    if (b.kind === "split" && o.length !== 2) out.push({ box: b.id, says: `“${b.title}” tries two ways, so it needs two links out.`, stops: true });
  }
  // Two lists are two starts. The same one twice isn't.
  const starts = (b: Box) => `${b.sort?.toLowerCase() ?? ""} ${b.sort === LISTED ? (b.holds ?? b.id) : ""}`;
  for (const [i, b] of signals.entries())
    if (b.sort && signals.findIndex((x) => starts(x) === starts(b)) < i) out.push({ box: b.id, says: `“${b.title}” starts on the same signal as another box, so only the first one is used.`, stops: false });
  // A loop nobody can leave: every way out of the boxes on it stays on it.
  const back = goesBack(f);
  for (const l of back) {
    const on = new Set<string>([l.b]);
    const reach = (from: string): Set<string> => {
      const seen = new Set<string>();
      const todo = [from];
      for (let id = todo.pop(); id !== undefined; id = todo.pop()) if (!seen.has(id)) { seen.add(id); todo.push(...outs(f, id).map((x) => x.b)); }
      return seen;
    };
    for (const id of reach(l.b)) if (reach(id).has(l.b)) on.add(id);
    if (![...on].some((id) => outs(f, id).some((x) => !on.has(x.b)))) out.push({ box: l.b, says: `Nobody can leave the loop at “${boxAt(f, l.b)?.title ?? l.b}”. Add a way out, like “tries over 2”.`, stops: true });
  }
  return out;
};

// What would stop it that drawing again can fix. A list is the person's to give.
export const mendable = (f: Flow): string[] => troubles(f).filter((t) => t.stops && !(t.box !== null && boxAt(f, t.box)?.sort === LISTED && !boxAt(f, t.box)?.holds)).map((t) => t.says);

// ---- in words --------------------------------------------------------------------------------

// Every box and link said plainly: what a person reads before they turn it on.
export const flowWords = (f: Flow): string[] => {
  const name = (id: string) => `“${boxAt(f, id)?.title ?? id}”`;
  const does = (b: Box): string => {
    switch (b.kind) {
      case "signal": return b.sort === LISTED ? `For each one on your list: ${b.title}${b.holds ? ` (${b.holds})` : ""}` : `${f.links.some((l) => l.b === b.id && !l.tie) ? "Say this happened, for other flows to start from" : "When this happens"}: ${b.title}${b.sort ? ` (${b.sort})` : ""}`;
      case "agent": return `${b.title} (an agent): ${b.job ?? ""}, ${b.when ?? WHENS[0]}, ${b.asks === false ? "without showing you first" : "and shows you before it goes on"}${b.says ? `. Its words: “${clean(filled(f, b.says))}”` : ""}`;
      case "wait": return `Wait up to ${b.val ?? 0} ${b.val === 1 ? "day" : "days"}: ${b.title}`;
      case "yes": return `Stop for your yes: ${b.title}`;
      case "if": return `Decide: ${b.title}`;
      case "split": return `Try two ways: ${b.title}, ${b.val ?? 50}% to the second`;
      case "people": return `People: ${b.title}, about ${b.val ?? 0} a month`;
      case "price": return `Price: ${b.title}, $${b.val ?? 0}`;
      case "goal": return `Goal: ${b.title}, ${b.val ?? 0}`;
      case "money": return `Money: ${b.title}`;
      case "page": return `Page: ${b.title}`;
      case "note": return `Note: ${b.title}`;
    }
  };
  return f.boxes.map((b) => {
    const o = outs(f, b.id);
    const to = tends(f, b.id);
    if (b.kind === "if") return `${does(b)}. ${o.map((l) => `${ruleOf(l.rule ?? "", b.title).is === "else" ? "Otherwise" : `If ${l.rule ?? ""}`}: ${name(l.b)}`).join("; ")}.`;
    return `${does(b)}.${to ? ` It looks after ${name(to)}.` : ""}${o.length ? ` Then ${o.map((l) => name(l.b)).join(" or ")}.` : ""}`;
  });
};
