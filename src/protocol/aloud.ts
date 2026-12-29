// The protocol by ear. `aloud` turns told words (words.ts) into words to say out loud. The rest is a
// conversation over look and say with no screen in it: what was heard becomes an intent, and an intent
// becomes something to say and at most one thing to do. Pure but for `converse`, the small loop that
// does them. Nothing here knows a kind of thing: it goes by what every thing carries.

import { newId, partsOfAddress, Refused, type Client } from "./client.ts";
import type { Address, Can, Look, Plan, Receipt, Seen, Statement, Thing } from "./types.ts";
import { placeOf, planWords, thingWords } from "./words.ts";

// ---- Words to say out loud ---------------------------------------------------------------------

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTH = "(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t|tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.?";
const WEEKDAYS: Record<string, string> = { Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday", Sun: "Sunday" };
const monthOf = (s: string) => MONTHS.find((m) => m.startsWith(s.slice(0, 3))) ?? s;
const nth = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
const daySaid = (y: number, m: number, d: number, now: Date) => `${MONTHS[m - 1] ?? ""} ${nth(d)}${y === now.getFullYear() ? "" : `, ${y}`}`;

const SHORT: [RegExp, string][] = [
  [/\be\.g\.,?/gi, "for example"],
  [/\bi\.e\.,?/gi, "that is"],
  [/\betc\./gi, "and so on"],
  [/\bvs\.?(?=\s)/gi, "versus"],
  [/\bapprox\.?(?=\s)/gi, "about"],
  [/\bw\/o\b/gi, "without"],
  [/\bw\/(?=\s)/gi, "with"],
  [/\bPRs\b/g, "pull requests"],
  [/\bPR\b/g, "pull request"],
  [/\bmin\.(?=\s)/gi, "minutes"],
  [/\s*&\s*/g, " and "],
  [/\s*(?:→|->)\s*/g, " to "],
  [/\s*(?:≥|>=)\s*/g, " at least "],
  [/\s*(?:≤|<=)\s*/g, " at most "],
  [/(?<=\S)\s+>\s+(?=\S)/g, " over "],
  [/(?<=\S)\s+<\s+(?=\S)/g, " under "],
  [/[~≈]\s*(?=\d)/g, "about "],
  [/✓|✔|✅/g, " yes, "],
  [/✗|✘|❌/g, " no, "],
];
const COINS: Record<string, [string, string, string]> = { $: ["dollar", "dollars", "cent"], "€": ["euro", "euros", "cent"], "£": ["pound", "pounds", "penny"] };
const SIZES: Record<string, string> = { k: "thousand", K: "thousand", m: "million", M: "million", B: "billion", bn: "billion" };
const PER: Record<string, string> = { mo: "month", month: "month", yr: "year", year: "year", wk: "week", week: "week", day: "day", d: "day", hr: "hour", hour: "hour", h: "hour", user: "user", seat: "seat" };
const FILE = "tsx?|jsx?|mjs|cjs|jsonl?|md|html?|css|ya?ml|toml|txt|csv|sql|py|rb|go|rs|sh|svg|png|jpe?g|pdf|lock|env|tract|db";
const letters = (s: string) => (/^(json|jsonl|toml|yaml|text|lock|env|tract|go)$/i.test(s) ? s : [...s.toUpperCase()].join(" "));
const names = (s: string) => {
  let plain = s;
  try {
    plain = decodeURIComponent(s);
  } catch {
    // Said as it's written.
  }
  return plain.replace(/[-_]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").trim();
};
const dots = (host: string) => host.replace(/^www\./, "").replace(/\./g, " dot ");
// "/prices" is what a page is called on the web, and "the prices page" what a person calls it.
const pageSaid = (path: string): string => {
  const [clean = "", query] = path.split(/[?#]/);
  const parts = clean.split("/").filter(Boolean);
  if (!parts.length) return "the home page";
  if (parts.at(-1) === "*") return `everything under ${parts.slice(0, -1).map(names).join(", ") || "the site"}`;
  return `the ${names(parts.at(-1) ?? "")} page${parts.length > 1 ? `, under ${parts.slice(0, -1).map(names).join(", ")},` : ""}${query ? ", with something after it" : ""}`;
};
const fileSaid = (path: string): string => {
  const parts = path.split("/").filter((p) => p && p !== "." && p !== "..");
  const [, stem = "", ext = ""] = /^(.*)\.(\w+)$/.exec(parts.at(-1) ?? "") ?? [];
  if (!stem && parts.length === 1) return `the ${letters(ext)} file`;
  return `the file ${stem ? `${names(stem.replace(/\./g, " dot "))} dot ${letters(ext)}` : letters(ext)}${parts.length > 1 ? `, in ${parts.slice(0, -1).map(names).join(", ")},` : ""}`;
};
// A path is a whole phrase out loud ("the prices page"), and what's written round it often has a piece
// of that already: "your /prices page", "the file README.md". Each piece is said once.
const fitted = (phrase: string, before: string, noun: string | undefined): string => {
  if (/\b(?:pages?|files?)\s+$/i.test(before)) return phrase.replace(/^the (?:file )?/, "").replace(/ page(?=,|$)/, "");
  const said = noun?.trim() === "pages" ? phrase.replace(/^everything under/, "the pages under") : phrase;
  return /\b(?:the|an?|your|our|my|their|his|her|its|this|that|each|every)\s+(?:(?:new|old|whole|main|same|live|current|other)\s+)?$/i.test(before) ? said.replace(/^(?:the|everything under(?= )) /, (m) => (m.startsWith("e") ? "pages under " : "")) : said;
};
const MARKS: Record<string, string> = { "{": "open brace", "}": "close brace", "(": "open paren", ")": "close paren", "[": "open bracket", "]": "close bracket", "<": "less than", ">": "greater than", "=": "equals", ";": "semicolon", ":": "colon", "/": "slash", "\\": "backslash", ".": "dot", ",": "comma", "|": "bar", "&": "and", "*": "star", "+": "plus", "-": "dash", "–": "dash", "—": "dash", "−": "minus", "_": "underscore", "#": "hash", "@": "at", "!": "bang", "?": "question mark", "…": "dot dot dot", '"': "quote", "“": "quote", "”": "end quote", "'": "single quote", "‘": "single quote", "’": "single quote", "`": "backtick", $: "dollar", "€": "euro", "£": "pound", "¢": "cent", "%": "percent", "^": "caret", "~": "tilde", "≥": "greater than or equal to", "≤": "less than or equal to", "≠": "not equal to", "≈": "about", "→": "arrow", "×": "times", "÷": "divided by", "±": "plus or minus", "°": "degrees", "•": "bullet", "·": "middle dot", "✓": "check mark", "✔": "check mark", "✅": "check mark", "✗": "cross", "✘": "cross", "❌": "cross", "©": "copyright", "®": "registered", "™": "trademark", "\uFFFD": "a mark that can't be read" };
// Any mark has something to say for itself, down to its number.
const markSaid = (c: string): string => MARKS[c] ?? (/[\p{L}\p{N}\p{M}]/u.test(c) ? c : /\p{Extended_Pictographic}/u.test(c) ? `emoji ${c}` : /\p{C}/u.test(c) ? "a hidden mark" : `the character ${[...(c.codePointAt(0) ?? 0).toString(16).toUpperCase()].join(" ")}`);
const ID = /\b(?:(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,}|(?=[A-Za-z]*\d)(?=\d*[A-Za-z])[A-Za-z0-9]{16,})\b/g;
const lettered = (s: string) => s.replace(ID, (m) => [...m].map((c) => (/[A-Z]/.test(c) ? `capital ${c}` : c)).join(" "));
const spelled = (code: string) => lettered(code).replace(/[^\p{L}\p{N}\p{M}\s]/gu, (c) => ` ${markSaid(c)} `).replace(/[^\S\n]+/g, " ").trim();

// ---- Every word and mark of it, for a yes to rest on. It's read once, left to right, and each piece
// is either put into words that mean the same or named, so there's no way for one to go missing: the
// last piece takes any character there is. A piece can pass (null), or take only the start of what it
// matched (the number).
type Piece = [RegExp, (m: RegExpExecArray, now: Date) => string | [string, number] | null];
const sayAll = (s: string) => ` ${s} `;
const PIECES: Piece[] = [
  [/[^\S\n]+/yu, () => " "],
  [/\n/yu, () => "\n"],
  // Already in words: code.
  [/\uE000\d+\uE001/yu, (m) => sayAll(m[0])],
  [/((?<![\p{L}\p{N})\]])[-−])?([$€£])(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?(?:(k|K|m|M|B|bn)|\s(thousand|million|billion))?(?:\/(mo|month|yr|year|wk|week|day|hr|hour|user|seat))?(?![\p{L}\p{N}]|[.,]\d)/yu, (m) => {
    const [, minus, coin = "", n = "", part, size, sized, per] = m;
    const [one, more, small] = COINS[coin] ?? ["", "", ""];
    const whole = n.replace(/,/g, "");
    const big = sized ?? (size ? SIZES[size] : "");
    const cents = part?.length === 2 ? Number(part) : 0;
    const smalls = `${cents} ${cents === 1 ? small : small === "penny" ? "pence" : `${small}s`}`;
    const said = big ? `${whole}${part ? `.${part}` : ""} ${big} ${more}` : part && part.length !== 2 ? `${whole}.${part} ${more}` : cents && whole === "0" ? smalls : `${whole} ${whole === "1" ? one : more}${cents ? ` and ${smalls}` : ""}`;
    return sayAll(`${minus ? "minus " : ""}${said}${per ? ` a ${PER[per] ?? per}` : ""}`);
  }],
  [/(?<![\p{L}\p{N}.-])(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])(?![\p{L}\p{N}]|[-.:/]\d)/yu, (m, now) => sayAll(daySaid(Number(m[1]), Number(m[2]), Number(m[3]), now))],
  [/(?<![\p{L}\p{N}])(Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec) (\d{1,2})(?![\p{L}\p{N}]|[-–.:/]\d)/yu, (m) => sayAll(`${monthOf(m[1] ?? "")} ${nth(Number(m[2]))}`)],
  // Paths, files, web and email addresses, names_like_this: every mark in them counts.
  [/[\p{L}\p{N}\p{M}._~:/?#@!$&*+=%\\^-]+/yu, (m) => {
    const all = m[0].replace(/[.,;:!?]+$/, "");
    return /[/\\@_]|[\p{L}\p{N}]\.\p{L}|^\.\p{L}/u.test(all) && !/^(?:e\.g|i\.e|a\.m|p\.m)$/i.test(all) ? [sayAll(spelled(all).replace(/ colon slash slash /g, ", ")), all.length] : null;
  }],
  [/(?<![\p{L}\p{N}])[A-Za-z0-9]{7,}(?![\p{L}\p{N}])/yu, (m) => ((s) => (s === m[0] ? null : sayAll(s)))(lettered(m[0]))],
  [/((?<![\p{L}\p{N})\]%])[-−])?(\d{1,3}(?:,\d{3})+(?:\.\d+)?(?![,\d])|\d+(?:[.:]\d+)*)(\s?%)?/yu, (m) => `${m[1] ? " minus " : ""}${(m[2] ?? "").replace(/,/g, "")}${m[3] ? " percent " : ""}`],
  [/>=|<=|!==?|===?|=>|->|~(?=\d)/yu, (m) => sayAll({ ">=": "greater than or equal to", "<=": "less than or equal to", "!=": "not equal to", "!==": "not equal to", "==": "equals equals", "===": "equals equals equals", "=>": "arrow", "->": "arrow", "~": "about" }[m[0]] ?? spelled(m[0]))],
  [/\p{L}[\p{L}\p{M}\p{N}]*(?:['’-][\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*/yu, (m) => m[0].replace(/’/g, "'")],
  // The end of a sentence or a clause is heard as the pause it is.
  [/(?<=\S)[.,;:!?]+(?=[\s"”'’)\]}*]|$)/yu, (m) => m[0]],
  [/[\s\S]/yu, (m) => sayAll(markSaid(m[0]))],
];
const every = (text: string, now: Date): string => {
  let out = "";
  for (let i = 0; i < text.length; ) {
    for (const [re, said] of PIECES) {
      re.lastIndex = i;
      const m = re.exec(text);
      const got = m && said(m, now);
      if (got === null) continue;
      out += typeof got === "string" ? got : got[0];
      i += typeof got === "string" ? (m?.[0].length ?? 1) : got[1];
      break;
    }
  }
  return out;
};

// Strict on purpose: a sentence taken for code would be left out.
const isCode = (l: string) => /[{};]\s*$|=>|[=!]==|^\s*<\/?[a-z][^>]*>|^\s*(?:const|let|var) [\w{[].*=|^\s*import .*["']|^\s*export (?:const|default|function|type|interface)\b|^\s*(?:function|def) \w+\(|^\s*(?:if|for|while) ?\(|^\s*[+-]{1,3}\s*[<{]|^\s*[\w.]+\([^)]*\)\s*$/.test(l);
const LONG_QUOTE = 40;

export interface Aloud {
  now?: Date;
  // Nothing held back: every word and every mark is said, code and addresses too. What a yes rests on.
  all?: boolean;
}
export interface Spoken {
  say: string;
  // What was left out and can be asked for ("read it all"), as it was written.
  held: { what: "code" | "quote"; words: string }[];
}
export const aloud = (text: string, o: Aloud = {}): Spoken => {
  const now = o.now ?? new Date();
  const held: Spoken["held"] = [];
  // What has been put into words is kept aside, so no later rule reads it as something else.
  const kept: string[] = [];
  const keep = (s: string) => `\uE000${kept.push(s) - 1}\uE001`;
  const code = (words: string) => {
    if (o.all) return keep(`Code: ${spelled(words)}. End of code.`);
    held.push({ what: "code", words });
    const n = words.split("\n").length;
    return keep(`There's code here, ${n === 1 ? "1 line" : `${n} lines`}. Say read it all to hear it.`);
  };
  // Newest first: something kept can hold something kept before it.
  const whole = (x: string) => kept.reduceRight((y, k, i) => y.replaceAll(`\uE000${i}\uE001`, () => k), x);
  let s = text.replace(/\r\n?/g, "\n").replace(/[\uE000\uE001]/g, "\uFFFD");
  if (!o.all) s = s.replace(/[^\P{Cc}\n]|\p{Bidi_Control}|\uFFFD/gu, " ");

  s = s.replace(/^\s*```([^\n]*)\n([\s\S]*?)(?:\n\s*```\s*$|$(?![\s\S]))/gm, (_, kind: string, c: string) => `\n${o.all && kind.trim() ? `${keep(`Marked ${spelled(kind)}.`)} ` : ""}${code(c)}\n`);
  const lines: string[] = [];
  for (let run: string[] = [], all = [...s.split("\n"), ""], i = 0; i < all.length; i++) {
    const l = all[i] ?? "";
    if (isCode(l) || (run.length && /^\s+\S/.test(l))) run.push(l);
    else {
      if (run.length) lines.push(code(run.join("\n")));
      run = [];
      lines.push(l);
    }
  }
  s = lines.join("\n");
  if (o.all) {
    const say = whole(every(s, now))
      .split("\n")
      .map((l) => l.replace(/\s+/g, " ").replace(/ ([.,;:!?])/g, "$1").trim())
      .filter(Boolean)
      .map((l) => (/[.!?:]$/.test(l) ? l : `${l}.`))
      .map((l) => l.replace(/(^|[.!?] )(\p{Ll})/gu, (_, b: string, c: string) => b + c.toUpperCase()))
      .join("\n");
    return { say, held };
  }
  s = s.replace(/`([^`\n]+)`/g, (_, c: string) => (/[{}();=<>]/.test(c) ? code(c) : c));

  s = s.replace(/“([^”]+)”|"([^"\n]+)"/g, (_, a?: string, b?: string) => {
    const q = (a ?? b ?? "").trim();
    const words = q.split(/\s+/);
    if (words.length <= LONG_QUOTE) return q;
    held.push({ what: "quote", words: q });
    return `A quote of ${words.length} words that starts: ${words.slice(0, 8).join(" ")}. Say read it all to hear the rest.`;
  });
  s = s.replace(/[’‘]/g, "'").replace(/[“”"]/g, "");

  // Web addresses, email, files, pages; then what only a program needs: addresses in Cofork, ids, digests.
  s = s.replace(/\bhttps?:\/\/([^\s/?#)\]]+)([^\s)\]]*)/gi, (_, host: string, rest: string) => {
    const tail = /[.,;:!?]+$/.exec(rest)?.[0] ?? "";
    const path = rest.slice(0, rest.length - tail.length);
    return keep(`${path.length > 1 ? "a page at " : ""}${dots(host.replace(/[.,;:!?]+$/, ""))}`) + tail;
  });
  s = s.replace(/\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, (m) => keep(m.replace("@", " at ").replace(/\./g, " dot ")));
  s = s.replace(new RegExp(`(?<![\\w%])(?!(?:Node|Next|Nuxt|Vue|Three)\\.js\\b)/?(?:[\\w.@-]+/)*[\\w.-]*\\.(?:${FILE})(?![\\w/])(\\s+files?\\b)?`, "g"), (m, noun: string | undefined, i: number, all: string) => keep(fitted(fileSaid(noun ? m.slice(0, -noun.length) : m), all.slice(0, i), noun)));
  s = s.replace(/(?<![\w/.])([a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,})((?:\/[\w%~.-]*[\w%~-])+)\/?/g, (_, host: string, path: string) => keep(`${path.split("/").filter(Boolean).map(names).join(", ")}, at ${dots(host)}`));
  s = s.replace(/(\s+(?:as|at)\s+|\s*:\s*|\s*[[(])?((?<![\w/.])(?:~|[a-z0-9][\w-]*)\/[a-z][\w-]*\/[^\s\])]*[^\s\]).,;:!?])([\])])?/gi, (_, before: string | undefined, a: string) => (before === undefined ? keep(a.startsWith("~") ? "something in Cofork" : `something in ${names(a.split("/")[0] ?? "")}`) : ""));
  s = s.replace(/\s*\[(?:~|everything)\](?=\s*$)/gm, "");
  s = s.replace(/(?:\b(?:version|id|digest|commit)\s+)?(?:\bsha256:[\w+/=-]+|\b[0-9a-f]{8}-[0-9a-f-]{27,}\b|\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,64}\b|\b(?=[\w-]*\d)(?=[\w-]*[a-z])(?=[\w-]*[A-Z])[\w-]{16,}={0,2})/g, "");
  s = s.replace(/^\s*\/\s*$/gm, () => keep(pageSaid("/")));
  s = s.replace(/(^|[\s(,])(\/(?:[\w%~*.-]+(?:\/[\w%~*.-]+)*\/?)(?:[?#][^\s,)]*)?)(\s+pages?\b)?(?=$|[\s),.;:!?])/gm, (_, before: string, p: string, noun: string | undefined, i: number, all: string) => {
    const tail = /[.]+$/.exec(p)?.[0] ?? "";
    return before + keep(fitted(pageSaid(p.slice(0, p.length - tail.length)), all.slice(0, i) + before, noun)) + tail;
  });
  s = s.replace(/\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}\b(?!\.)/g, (m) => (/^(?:e\.g|i\.e)$/.test(m) ? m : keep(dots(m))));
  s = s.replace(/(^|\s)#(\d+)\b/g, "$1number $2");

  for (const [from, to] of SHORT) s = s.replace(from, to);

  // Days, then times of day.
  s = s.replace(/\b(\d{4})-(\d\d)-(\d\d)(?:T(\d\d:\d\d)(?::\d\d(?:\.\d+)?)?(Z)?(?:[+-]\d\d:?\d\d)?)?\b/g, (m, y: string, mo: string, d: string, t?: string, z?: string) => (Number(mo) > 0 && Number(mo) < 13 && Number(d) > 0 && Number(d) < 32 ? `${keep(daySaid(Number(y), Number(mo), Number(d), now))}${t ? ` at ${t}${z ? " UTC" : ""}` : ""}` : m));
  s = s.replace(new RegExp(`\\b${MONTH} (\\d{1,2})(?:st|nd|rd|th)?(?:\\s*[-–]\\s*(\\d{1,2}))?(?:,? (\\d{4}))?\\b(?![:.]?\\d)`, "g"), (_, mo: string, d: string, to?: string, y?: string) => keep(`${monthOf(mo)} ${nth(Number(d))}${to ? ` to ${nth(Number(to))}` : ""}${y && Number(y) !== now.getFullYear() ? `, ${y}` : ""}`));
  s = s.replace(new RegExp(`\\b${MONTH} (\\d{4})\\b`, "g"), (_, mo: string, y: string) => keep(`${monthOf(mo)} ${y}`));
  s = s.replace(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\.?(?=,|\s+\uE000|\s+\d)/g, (_, d: string) => WEEKDAYS[d] ?? d);
  // "3:30-4:30pm" is an afternoon, both ends of it.
  s = s.replace(/\b(\d{1,2}(?::[0-5]\d)?)\s*[-–]\s*(\d{1,2}(?::[0-5]\d)?\s*([ap])\.?m\b)/gi, (_, a: string, b: string, half: string) => `${a}${half}m to ${b}`);
  s = s.replace(/\b(on|by|since|before|after|until|till|from) (1[0-2]|0?[1-9])\/(3[01]|[12]\d|0?[1-9])(?![\d/])/gi, (_, w: string, mo: string, d: string) => `${w} ${keep(daySaid(now.getFullYear(), Number(mo), Number(d), now))}`);
  s = s.replace(/(?<![\d-])(?:\d{3}-)?\d{3}-\d{4}(?![\d-])/g, (m) => keep([...m.replace(/-/g, ",")].join(" ").replace(/ ,/g, ",")));
  s = s.replace(/\b([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?(?:\s*([ap])(?:\.m\.|m\b))?/gi, (_, h: string, m: string, half?: string) => {
    const n = Number(h);
    return keep(`${n % 12 || 12}${m === "00" ? "" : `:${m}`} ${(half ? half.toLowerCase() === "p" : n > 11) ? "PM" : "AM"}`);
  });
  s = s.replace(/\b(\d{1,2})\s?([ap])(?:\.m\.|m\b)/gi, (_, h: string, half: string) => keep(`${h} ${half.toUpperCase()}M`));

  s = s.replace(/([$€£]\d[\d.,]*(?:[kKmMB]|bn)?)\s*[–-]\s*(?=[$€£]\d)/g, "$1 to ");
  // Money, shares and counts. The digits stay digits: every speech engine reads those well.
  s = s.replace(/(?<=\d),(?=\d{3}\b)/g, "");
  s = s.replace(/(\b(?:[Aa]n?|[Tt]he|[Yy]our|[Oo]ur|one|per)\s+)?([-−])?([$€£])(\d+)(?:\.(\d+))?(?:(k|K|m|M|B|bn)\b|\s(thousand|million|billion)\b)?(?:\s?\/\s?([a-z]+)\b)?(?=(\s+[a-z])|)/g, (_m, article: string | undefined, minus: string | undefined, coin: string, whole: string, part?: string, size?: string, sized?: string, per?: string, noun?: string) => {
    const [one, more, small] = COINS[coin] ?? ["", "", ""];
    const cents = part && part.length < 3 ? Number(part.padEnd(2, "0")) : 0;
    const smalls = (n: number) => `${n} ${n === 1 ? small : small === "penny" ? "pence" : `${small}s`}`;
    const each = per ? ` ${PER[per] ? `a ${PER[per]}` : `per ${per}`}` : "";
    const big = sized ?? (size ? (SIZES[size] ?? size) : "");
    const said = big || (part && part.length > 2) ? `${whole}${part ? `.${part}` : ""} ${big ? `${big} ` : ""}${more}` : article && noun && !cents && !per ? `${whole} ${one}` : whole === "0" && cents ? smalls(cents) : `${whole} ${whole === "1" ? one : more}${cents ? ` and ${smalls(cents)}` : ""}`;
    return `${article ?? ""}${minus ? "minus " : ""}${said}${each}`;
  });
  s = s.replace(/\s?%/g, " percent");
  s = s.replace(/(^|[\s(])[-−](?=\d)/gm, "$1minus ").replace(/(^|[\s(])\+(?=\d)/gm, "$1plus ");
  s = s.replace(/\b(\d+(?:\.\d+)?)(k|K|M|bn)\b/g, (_, n: string, z: string) => `${n} ${SIZES[z] ?? z}`);
  s = s.replace(/\b(\d+(?:\.\d+)?)x\b/g, "$1 times").replace(/(?<=\d)\s*[–-]\s*(?=\d)/g, " to ");
  s = s.replace(/(?<![\d/.])(\d{1,3})\/(\d{1,3})(?![\d/])/g, (m, a: string, b: string) => (Number(a) <= Number(b) ? `${a} out of ${b}` : m));

  // What's left is marks a voice would name or trip on.
  s = s
    .replace(/^\s*(?:[-*•·]|#{1,6}|>)\s+/gm, "")
    .replace(/\*\*|__|\*(?=\w)|(?<=\w)\*/g, "")
    .replace(/\p{Extended_Pictographic}\uFE0F?/gu, "")
    .replace(/(?<=\w)_(?=\w)/g, " ")
    .replace(/\s*[—–]\s*|\s+\/\s+/g, ", ")
    .replace(/\s+\(([^()]*)\)/g, ", $1,")
    .replace(/…/g, ".")
    .replace(/[[\]{}|<>]/g, " ");
  s = whole(s);
  const say = s
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").replace(/\s+([.,;:!?])/g, "$1").replace(/([,;:])(?:\s*[,;:])+/g, "$1").replace(/[,;:]+([.!?])/g, "$1").replace(/([.!?])[.,;](?=\s|$)/g, "$1").replace(/^[\s,;:.]+|[\s,;]+$/g, "").trim())
    .filter(Boolean)
    .map((l) => (/[.!?:]$/.test(l) ? l : `${l}.`))
    .map((l) => l.replace(/(^|[.!?] )(\p{Ll})/gu, (_, b: string, c: string) => b + c.toUpperCase()))
    .join("\n");
  return { say, held: held.map((h) => ({ ...h, words: whole(h.words) })) };
};

// ---- What somebody meant -------------------------------------------------------------------------

export type Intent =
  // Each is something a person says, never a kind of thing.
  | { is: "happened" | "why" | "more" | "next" | "back" | "waiting" | "all" | "yes" | "no" | "leave" | "again" | "stop" | "unclear" }
  | { is: "go"; to: string }
  | { is: "ask"; for: string };
// What a resolver may lean on: whether a yes or no was just asked for, and the names within reach.
export interface Hearing {
  asked: boolean;
  names: string[];
}
// Plug in an agent or a model here. It can't say yes for anyone: `respond` checks that for itself.
export type Resolve = (heard: string, h: Hearing) => Intent | Promise<Intent>;

const heardPlain = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}'?/\s-]/gu, " ").replace(/\s+/g, " ").trim();
// Whole answers only: every word has to belong to a yes, so "yeah no", "yes?" and "I guess" don't.
const YES = "yes|yeah|yep|yup|yes please|sure|absolutely|definitely|do it|do that|go ahead|go for it|please do|approve|approved|approve it|confirm|confirmed|i approve|i confirm|that's a yes|it's a yes|sounds good|of course";
const NO = "no|nope|nah|no thanks|no thank you|don't|don't do it|don't do that|do not|do not do it|no way|reject|reject it|decline|decline it|that's a no|it's a no|absolutely not|definitely not|please don't|turn it down";
const only = (list: string) => new RegExp(`^(?:(?:ok|okay|um|uh|well|oh)\\s+)?(?:${list})(?:\\s+(?:${list}|please|thanks|thank you))*$`);
const [YES_ONLY, NO_ONLY] = [only(YES), only(NO)];
export const isYes = (heard: string): boolean => YES_ONLY.test(heardPlain(heard));
export const isNo = (heard: string): boolean => NO_ONLY.test(heardPlain(heard));

const SOMEONE = "(?:(?:someone|somebody|anyone)(?: else)?|an? agent|the agent|one of (?:the|my) agents|claude|codex)";
const POLITE = /^(?:(?:hey|hi|ok|okay|um|uh|so|well|and|alright|all right|right|please|now|cofork|co fork|tract|actually|then|just|thanks|thank you)\s+)+/;
const ASK_US = /^(?:(?:can|could|would|will) you (?:please |just )?|i(?:'d| would) like (?:you )?to |i want (?:you )?to |let's |let me |tell me (?!more)|i need to )/;
const PATTERNS: [Exclude<Intent["is"], "go" | "ask" | "unclear" | "yes" | "no">, RegExp][] = [
  ["stop", /^(?:stop|stop (?:it|talking|there|reading|listening|now)|(?:be )?quiet|hush|shush|shut up|enough|that's enough|that's (?:all|it)(?: for now)?|i'm done|we're done|done|bye|goodbye|good night|cancel|never ?mind|pause|end|exit|quit)$/],
  ["leave", /^(?:leave it(?: for (?:now|later))?|not (?:now|yet|today)|(?:maybe )?later|come back to (?:it|that)|decide later|i'll (?:decide|think about it|do it) later|let me think(?: about (?:it|that))?|think about (?:it|that)|ask me later|hold off|wait|hold on|no wait|i(?:'m| am) not sure(?: yet)?)$/],
  ["again", /^(?:(?:say|read|repeat) (?:that|it) again|repeat(?: that| it)?|again|come again|once more|one more time|what was that|what did you say|pardon|sorry|what|i missed that|i didn't (?:catch|hear) that)\??$/],
  ["all", /^(?:read (?:it|that|this|me|out)?\s*(?:all|everything|out|out loud|to me|in full|aloud|the (?:whole|full|entire) (?:thing|plan|text|version|lot)|the plan|the code|the quote)(?: to me| out)?|read (?:it|that|this)|all of it|the (?:whole|full|entire) (?:thing|plan|text|version|lot)|in full|hear (?:it all|all of it|everything|the (?:whole|full) (?:thing|plan))|give me (?:all of it|the (?:whole|full) (?:thing|plan|text))|what does it (?:all )?say)$/],
  ["waiting", /^(?:(?:read|tell|show) me what's waiting(?: (?:on|for) me)?|(?:do i have |have i got )(?:anything|something) (?:waiting|to (?:approve|decide|answer|say yes to|do))|what(?:'s| is| else is|'s still| is still)? (?:waiting|pending|outstanding)(?: (?:on|for) me)?|what needs (?:me|my|a|an|deciding|answering|approving|approval).*|what do (?:you|they) need(?: from me)?|what do i (?:need|have) to (?:do|decide|answer|approve|say yes to|look at)|(?:is there |is |do you have |have you got )?(?:anything|something)(?: (?:is|else))? (?:waiting|pending|for me|need me|needs me|to (?:approve|decide|answer|say yes to)|i (?:need|have) to (?:do|decide|answer|approve))(?: (?:on|for) me)?|what's on my (?:plate|list|desk)|what's (?:for me|left for me|my move|on me)|show me what's waiting(?: (?:on|for) me)?|who needs me|decisions|the waiting list|waiting(?: (?:on|for) me)?)\??$/],
  ["happened", /^(?:(?:is there )?anything (?:new|happen(?:ed|ing)?|change[d]?)|what(?:'s| is) the (?:latest|news|story)|what(?:'s| has) been (?:happening|going on)|what(?:'s| has| is| have)? (?:happened|happening|new|changed|going on|up)(?: (?:today|yesterday|lately|recently|since(?: .*)?|overnight|this (?:week|morning|month)|last (?:night|week|month)|here|while i was (?:out|away|gone)))?|what (?:did i miss|have i missed|broke|moved)|(?:any|the|any more) (?:news|updates?|changes)|(?:give me |get me )?(?:the |an? )?(?:news|updates?|status|summary|overview|rundown|headlines?)|catch me up|(?:bring me up|get me up) to (?:speed|date)|fill me in|update me|brief me|how(?:'s| is| are|'re) (?:it|things|everything|we|that|this) (?:going|doing|looking)|how are things|how's everything|where (?:are we|do we stand|do things stand)|where am i|start (?:over|again))\??$/],
  ["why", /^(?:(?:but |and )?why\b(?! don't).*|how come\b.*|how so|what (?:caused|made|led to|explains|drove)\b.*|what(?:'s| is| was) (?:the (?:reason|cause|explanation)|behind|causing)\b.*|(?:the |any )?(?:reason|cause)s?|(?:can you )?explain(?: (?:that|it|this|why|yourself))?|because of what|what makes (?:you|it) (?:say|think|do) (?:that|so)|what's that (?:about|from|based on)|based on what)\??$/],
  ["next", /^(?:next(?: (?:one|thing|item|please|up))?|(?:the|go to the|on to the|read the|skip to the) next(?: (?:one|thing|item))?|skip(?: (?:it|this|that|this one|that one|ahead))?|move on|moving on|keep (?:going|reading)|carry on|continue|go on|what(?:'s| is) next|what else|another(?: one)?|and (?:then|after that)|forward|pass)\??$/],
  ["back", /^(?:(?:go |take me |head )?back(?: (?:up|out|one|to (?:where (?:i|we) (?:was|were)|the (?:last|previous) (?:one|place|thing)|before)))?|(?:the )?previous(?: (?:one|thing|item))?|(?:go |back )?up(?: (?:a level|one(?: level)?))?|(?:the )?(?:last|one) (?:one|before(?: that)?)|go up|return|undo that move|where (?:i|we) (?:was|were))$/],
  ["more", /^(?:(?:tell me |say |read |hear |give me |a (?:bit|little) )?(?:some |a (?:bit|little) )?more(?: (?:please|about (?:it|that|this)|on (?:it|that|this)|detail|details|info|information|of (?:it|that)))?|(?:the |any |any more |give me (?:the )?)?(?:details?|numbers|specifics)|go (?:deeper|further|into (?:it|detail|more detail))|elaborate|expand(?: on (?:it|that))?|what more|(?:is there|there's) (?:any )?more|dig in|in (?:more )?detail)\??$/],
];
const ASK = new RegExp(`^(?:ask|get|have|tell|let|send|find|put)\\s+${SOMEONE}\\s+(?:(?:to|on(?:to)?)\\s+)?(.+)$|^(?:can|could|would|should)\\s+${SOMEONE}\\s+(?:please\\s+)?(.+)$|^i(?:'d like| would like| want| need)\\s+${SOMEONE}\\s+to\\s+(.+)$|^${SOMEONE}\\s+(?:should|needs to|has to|ought to|must)\\s+(.+)$`, "i");
const GO = /^(?:go(?: over)? to|go into|go|take me(?: over)? to|take me into|jump to|jump into|switch(?: over)? to|move to|head(?: over)? to|open(?: up)?|bring up|pull up|show me|look at|look into|navigate to|let's see|see|find|what about|how about|how(?:'s| is) (.+) doing|what(?:'s| has)? (?:happened|happening|going on|new|changed) (?:to|with|at|in|on|for)|(?:tell me|more) about|get)\s+(.+?)\??$/i;

// Plain words, and no model: enough to get around, and it says "unclear" rather than guess.
export const plainWords = (heard: string): Intent => {
  if (isYes(heard)) return { is: "yes" };
  if (isNo(heard)) return { is: "no" };
  const all = heardPlain(heard).replace(/\s+(?:please|thanks|thank you|cofork|co fork|tract)(?=\??$)/, "");
  const polite = all.replace(POLITE, "");
  const said = polite.replace(ASK_US, "").replace(POLITE, "");
  // What's asked for is kept as it was said, capitals and all.
  const raw = heard.replace(/[’‘]/g, "'").trim().replace(/[.!?]+$/, "").replace(/\s+/g, " ").replace(new RegExp(POLITE.source, "i"), "").replace(/^(?:hey|ok|okay|please|cofork|co fork|tract),\s*/i, "");
  const ask = ASK.exec(raw) ?? ASK.exec(raw.replace(/^(?:can|could|would|will) you (?:please )?/i, ""));
  const wanted = ask?.slice(1).find((x) => x)?.trim();
  if (wanted) return { is: "ask", for: wanted.charAt(0).toUpperCase() + wanted.slice(1) };
  for (const words of new Set([all, polite, said])) for (const [is, re] of PATTERNS) if (re.test(words)) return { is };
  const placed = (s: string) => s.replace(/^(?:go |take me |head |get )?back to /, "go to ");
  const go = GO.exec(placed(polite)) ?? GO.exec(placed(said));
  const how = /^how(?:'s| is| are) (?:the )?(.+?) (?:doing|going|looking)\??$/i.exec(said)?.[1];
  const to = (how ?? go?.[2] ?? "").replace(/^(?:the|my|our)\s+/, "").trim();
  return to && !/^(?:it|that|this|there|ahead|for it)$/.test(to) ? { is: "go", to } : { is: "unclear" };
};

// ---- The conversation ----------------------------------------------------------------------------

export interface Asked {
  at: Address;
  name: string;
  plan: Plan;
  digest: string;
  // What was read last: the whole plan, or the one line that names what will happen after a yes or a no
  // and waits for the same word once more.
  is: "plan" | "yes" | "no";
  // It was spoken to its end. Until then no answer counts.
  heard: boolean;
}
export interface Talk {
  at: Address;
  seen: Seen | null;
  // Where it has been, for "back".
  been: Address[];
  // The things being gone through and the one it's on; -1 is the place itself.
  list: { kind: string; things: Thing[]; more: string | null; on: number };
  // How much of the one it's on has been told.
  told: "line" | "short" | "full";
  asked: Asked | null;
  // Why the look that's out was sent.
  after: { is: "happened" | "why" | "more" | "all" | "next" | "back" } | { is: "waiting"; wide: boolean } | { is: "find"; name: string; wide: boolean } | { is: "ask"; for: string; on: Address } | null;
  last: string;
}
export type Doing = { look: Look } | { want: Omit<Extract<Statement, { is: "want" }>, "id"> } | { answer: { space: string; at: Address; digest: string }; yes: boolean } | { stop: true };
export interface Step {
  talk: Talk;
  say: string;
  do: Doing | null;
}
export interface Manner {
  now?: Date;
  // Whether this client holds a person's key. Without one it says where to answer.
  answers: boolean;
}
export const startTalk = (at: Address = ""): Talk => ({ at, seen: null, been: [], list: { kind: "", things: [], more: null, on: -1 }, told: "line", asked: null, after: null, last: "" });

const same = (s: string) => aloud(s).say.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\b(?:the|a|an|page|file|of|to|in|my|our)\b/g, " ").replace(/\s+/g, " ").trim();
interface Near {
  to: Address;
  name: string;
}
const nearby = (t: Talk): Near[] => {
  const all: Near[] = [{ to: "", name: "Everything" }, ...(t.seen?.path ?? []), ...(t.seen?.groups ?? []).flatMap((g) => g.things.map((x) => ({ to: x.at, name: x.name }))), ...t.list.things.map((x) => ({ to: x.at, name: x.name })), ...(t.seen?.thing?.links ?? []), ...(t.list.things[t.list.on]?.links ?? [])];
  return all.filter((n, i) => all.findIndex((m) => m.to === n.to) === i);
};
export const hearingOf = (t: Talk): Hearing => ({ asked: t.asked !== null, names: nearby(t).map((n) => n.name) });
// The ones a spoken name could mean: exactly that name, or else every one with all of its words.
const named = (all: Near[], name: string): Near[] => {
  const want = same(name);
  if (!want) return [];
  const exact = all.filter((n) => same(n.name) === want || same(partsOfAddress(n.to).id || n.to) === want);
  return exact.length ? exact : all.filter((n) => ((words) => want.split(" ").every((w) => words.includes(w)))(same(n.name).split(" ")));
};

const itemOf = (t: Talk): Thing | null => t.list.things[t.list.on] ?? null;
const current = (t: Talk): Thing | null => itemOf(t) ?? t.seen?.thing ?? null;
const everyThing = (s: Seen): Thing[] => ((all) => all.filter((x, i) => all.findIndex((y) => y.at === x.at) === i))(s.groups.flatMap((g) => g.things));
// The act whose input is one line of words: what "ask someone to …" can fill in without a form.
export const actInWords = (cans: Can[]): { act: Can; field: string } | null => {
  for (const act of cans) {
    const { properties, required } = (act.input ?? {}) as { properties?: Record<string, { type?: unknown }>; required?: unknown };
    const must = Array.isArray(required) ? (required as unknown[]) : [];
    const [field] = must;
    if (must.length === 1 && typeof field === "string" && properties?.[field]?.type === "string") return { act, field };
  }
  return null;
};

const ANSWER_HOW = "Say yes, no, or leave it.";
const ELSEWHERE = "I can't answer for you from here. Say yes or no in Cofork, or in your own terminal.";
export const respond = (t: Talk, event: { heard: string; meant: Intent; looked?: true } | { seen: Seen } | { receipt: Receipt } | { spoken: true } | { failed: string }, m: Manner): Step => {
  const words = (s: string, all = false) => aloud(s, { ...(m.now ? { now: m.now } : {}), all }).say;
  const step = (talk: Partial<Talk>, say: string, doing: Doing | null = null): Step => ({ talk: { ...t, ...talk, last: say || t.last }, say, do: doing });
  const told = (x: Thing, length: Talk["told"], from = 0, s = t.seen) => words(thingWords(x, { length, ...(s ? { in: placeOf(s, x) } : {}), ...(m.now ? { now: m.now } : {}) }).slice(from).join("\n"));
  const look = (after: NonNullable<Talk["after"]>, q: Look, talk: Partial<Talk> = {}, say = ""): Step => step({ asked: null, ...talk, after }, say, { look: q });
  // The whole plan, every word of it, and only then the question.
  const readPlan = (at: Address, name: string, plan: Plan, digest: string, before: string, talk: Partial<Talk> = {}): Step => step({ ...talk, after: null, told: "full", asked: { at, name, plan, digest, is: "plan", heard: false } }, `${before}Here's all of it.\n${words(planWords(plan), true)}\n${m.answers ? `That's all of it. ${ANSWER_HOW}` : `That's all of it. ${ELSEWHERE}`}`);
  const item = (talk: Partial<Talk>, x: Thing, before = ""): Step => step({ ...talk, asked: null, after: null, told: "line" }, `${before}${told(x, "line", 0, talk.seen ?? t.seen)}${x.waits ? " Say read it all to hear what a yes covers." : ""}`);
  const place = (s: Seen, talk: Partial<Talk>): Step => {
    if (!s.thing) return step({ after: null }, "Nothing has changed.");
    const inside = s.groups.filter((g) => g.total).slice(0, 4).map((g) => `${g.label}, ${g.total}`);
    return step({ ...talk, at: s.thing.at, seen: s, asked: null, after: null, told: "line", list: { kind: "", things: everyThing(s), more: null, on: -1 } }, [told(s.thing, "line"), inside.length ? words(`Here: ${inside.join("; ")}.`) : ""].filter(Boolean).join(" "));
  };

  if ("failed" in event) return step({ after: null, asked: null }, words(event.failed));
  // Only what was heard to its last word can be said yes to: the client says when it has been.
  if ("spoken" in event) return { talk: t.asked ? { ...t, asked: { ...t.asked, heard: true } } : t, say: "", do: null };

  if ("receipt" in event) {
    const r = event.receipt;
    if (r.was === "waiting") return readPlan(r.at, words(r.plan.shows.split("\n")[0] ?? "").replace(/[.]$/, ""), r.plan, r.digest, "It's waiting for a yes. ");
    if (r.was === "stale") return r.now.waits ? readPlan(r.now.at, r.now.name, r.now.waits.plan, r.now.waits.digest, "It changed since I read it to you, so nothing was answered. ") : step({ asked: null }, `Nothing was answered. ${words(r.says)}`);
    return step({ asked: null }, r.was === "kept" ? "Kept." : r.was === "had" ? "That was already here." : words(r.says));
  }

  if ("seen" in event) {
    const s = event.seen;
    const after = t.after ?? { is: "happened" as const };
    switch (after.is) {
      case "happened":
        return place(s, {});
      case "back":
        return place(s, { been: t.been.slice(0, -1) });
      case "waiting": {
        const here = s.thing?.at ? s.thing.name : "";
        const open = s.groups.find((x) => x.things.some((y) => y.waits));
        // Some of what waits can't be answered from here (it's finished in Cofork), and still waits.
        const g = open ?? s.groups.find((x) => x.things.some((y) => y.at.includes("/") && y.state?.tone === "wait"));
        // "Nothing" has to be true wherever somebody is, so everything is looked at before it's said.
        if (!open && !after.wide) return look({ is: "waiting", wide: true }, { limit: 50 });
        const [first] = g?.things ?? [];
        if (!g || !first) return step({ after: null }, "Nothing is waiting for a yes.");
        const at = s.thing?.at ?? t.at;
        return item({ seen: s, at, been: at === t.at ? t.been : [...t.been, t.at], list: { kind: g.kind, things: g.things, more: g.more, on: 0 } }, first, `${open ? "" : "Nothing is waiting for a yes. Still open: "}${words(`${g.label}${here ? ` in ${here}` : ""}: ${g.total}.`)} ${g.total > 1 ? "First: " : ""}`);
      }
      case "next": {
        const g = s.groups.find((x) => x.kind === t.list.kind);
        const [first] = g?.things ?? [];
        return g && first ? item({ list: { kind: g.kind, things: [...t.list.things, ...g.things], more: g.more, on: t.list.things.length } }, first) : step({ after: null }, "That's the last one.");
      }
      case "why":
      case "more":
      case "all": {
        const x = s.thing;
        if (!x) return step({ after: null }, "Nothing has changed.");
        // The one it's on, now with everything known about it.
        const on = itemOf(t);
        const next: Talk = on?.at === x.at ? { ...t, list: { ...t.list, things: t.list.things.map((y) => (y.at === x.at ? x : y)) }, after: null } : { ...t, seen: s, after: null };
        return respond(next, { heard: "", meant: { is: after.is }, looked: true }, m);
      }
      case "find": {
        const all = nearby({ ...t, seen: s, list: { ...t.list, things: [] } });
        const hits = named(all, after.name);
        const [hit, other] = hits;
        if (hit && other) return step({ after: null }, words(`There's more than one: ${hits.slice(0, 4).map((h) => h.name).join("; ")}. Which?`));
        if (hit) return look({ is: "happened" }, { at: hit.to }, { been: [...t.been, t.at] });
        if (!after.wide) return look({ ...after, wide: true }, { text: same(after.name) });
        return step({ after: null }, words(`I can't find ${after.name}. You're still ${t.seen?.thing ? `at ${t.seen.thing.name}` : "where you were"}.`));
      }
      case "ask": {
        const can = actInWords(s.thing?.can ?? []);
        if (!s.thing || !can) return step({ after: null }, words(`Nobody can be asked from ${s.thing?.name ?? "here"}. Go to a product first, then ask.`));
        const space = partsOfAddress(s.thing.at).space;
        return step({ after: null }, "", { want: { space, is: "want", act: can.act.act, on: after.on || s.thing.at, input: { [can.field]: after.for } } });
      }
    }
  }

  const meant = event.meant;
  const x = current(t);
  // A list leaves out most of what a thing says, so the thing itself is looked at, once.
  const thin = itemOf(t) !== null && !event.looked && t.told === "line" && !x?.more && !x?.series && !x?.can;
  // A yes is only ever the person's own plain words, whatever a resolver made of them.
  const is = (meant.is === "yes" && !isYes(event.heard)) || (meant.is === "no" && !isNo(event.heard)) ? "unclear" : meant.is;
  if (t.asked && (is === "yes" || is === "no" || is === "unclear")) {
    const a = t.asked;
    if (!m.answers) return step({}, ELSEWHERE);
    const sure = (word: "yes" | "no"): Step => {
      const first = words(a.plan.shows.split("\n").find((l) => l.trim()) ?? a.name, true);
      const then = x?.can?.find((c) => c.act === a.plan.act)?.then;
      return step({ asked: { ...a, is: word, heard: false } }, word === "yes" ? `To be sure. You're saying yes to this: ${first}${then ? ` ${words(then, true)}` : ""} Say yes again and it happens.` : `To be sure. You're turning this down: ${first} Say no again, or leave it.`);
    };
    // Whatever is said next gets heard to its end, so a question cut short is dropped or asked whole again.
    if (is === "unclear" && !a.heard) return a.is === "plan" ? step({ asked: null }, "I didn't catch that. Say read it all to hear the plan again.") : sure(a.is);
    if (is === "unclear") return step({}, a.is === "plan" ? `I didn't catch a clear answer, so nothing has happened. ${ANSWER_HOW}` : `I need a plain ${a.is} for that, so nothing has happened. Say ${a.is}, or leave it.`);
    if (a.is === "plan") return a.heard ? sure(is) : readPlan(a.at, a.name, a.plan, a.digest, "You haven't heard all of it yet. ");
    if (a.is === is && !a.heard) return sure(is);
    if (a.is === is) return step({ asked: null, list: { ...t.list, things: t.list.things.filter((y) => y.at !== a.at), on: itemOf(t)?.at === a.at ? t.list.on - 1 : t.list.on } }, "", { answer: { space: partsOfAddress(a.at).space, at: a.at, digest: a.digest }, yes: is === "yes" });
    return step({ asked: null }, "All right. Nothing was answered, and it's still waiting.");
  }
  switch (meant.is) {
    case "stop":
      return step({ asked: null, after: null }, "", { stop: true });
    case "again":
      if (t.asked) return readPlan(t.asked.at, t.asked.name, t.asked.plan, t.asked.digest, "");
      return step({}, t.last || "I haven't said anything yet.");
    case "leave":
      return step({ asked: null }, t.asked ? "Left as it is. It's still waiting." : "All right.");
    case "happened":
      return look({ is: "happened" }, { at: t.at });
    case "waiting":
      return ((space) => look({ is: "waiting", wide: !space }, { at: encodeURIComponent(space), limit: 50 }))(partsOfAddress(t.at).space);
    case "why":
      if (!x) return look({ is: "why" }, { at: t.at });
      if (thin) return look({ is: "why" }, { at: x.at });
      return step({ asked: null, told: "short" }, x.more?.length ? words(x.more.join("\n")) : "Nothing more is known about that.");
    case "more": {
      if (!x) return look({ is: "more" }, { at: t.at });
      if (thin) return look({ is: "more" }, { at: x.at });
      if (t.asked?.heard) return step({}, `That's all there is on this one. ${ANSWER_HOW}`);
      if (x.waits) return readPlan(x.at, x.name, x.waits.plan, x.waits.digest, "");
      if (t.told === "full") return step({}, "That's all there is on this one.");
      const had = thingWords(x, { length: "line", ...(m.now ? { now: m.now } : {}) }).length;
      const short = told(x, "short", had);
      if (t.told === "line" && short) return step({ asked: null, told: "short" }, short);
      return step({ asked: null, told: "full" }, told(x, "full", thingWords(x, { length: "short", ...(m.now ? { now: m.now } : {}) }).length) || "That's all there is on this one.");
    }
    case "all": {
      if (!x) return look({ is: "all" }, { at: t.at });
      if (t.asked) return readPlan(t.asked.at, t.asked.name, t.asked.plan, t.asked.digest, "");
      if (x.waits) return readPlan(x.at, x.name, x.waits.plan, x.waits.digest, "");
      if (itemOf(t) && !event.looked && !x.series && !x.can) return look({ is: "all" }, { at: x.at });
      return step({ told: "full" }, words(thingWords(x, { length: "full", ...(m.now ? { now: m.now } : {}) }).join("\n"), true));
    }
    case "next": {
      if (!t.seen) return look({ is: "happened" }, { at: t.at });
      const next = t.list.things[t.list.on + 1];
      if (next) return item({ list: { ...t.list, on: t.list.on + 1 } }, next);
      if (t.list.more) return look({ is: "next" }, { at: t.at, kind: t.list.kind, after: t.list.more });
      return step({ asked: null }, t.list.things.length ? "That's the last one." : "There's nothing in here to go through.");
    }
    case "back": {
      if (t.list.on > 0) {
        const before = t.list.things[t.list.on - 1];
        if (before) return item({ list: { ...t.list, on: t.list.on - 1 } }, before);
      }
      if (t.list.on === 0) return look({ is: "happened" }, { at: t.at });
      const to = t.been.at(-1) ?? t.seen?.path.at(-1)?.to;
      return to === undefined ? step({}, "This is as far back as it goes.") : look({ is: "back" }, { at: to });
    }
    case "go": {
      const [hit, other] = named(nearby(t), meant.to);
      if (hit && !other) return look({ is: "happened" }, { at: hit.to }, { been: [...t.been, t.at] });
      if (hit && other) return step({ asked: null }, words(`There's more than one: ${named(nearby(t), meant.to).slice(0, 4).map((h) => h.name).join("; ")}. Which?`));
      return look({ is: "find", name: meant.to, wide: t.at === "" }, { at: t.at, text: same(meant.to) });
    }
    case "ask": {
      // Its product can be asked wherever this is; what it's on goes with the asking.
      const on = x?.at ?? t.at;
      // With one product there's no asking which.
      const products = (t.seen?.groups ?? []).flatMap((g) => g.things).filter((y) => y.at && y.at !== "~" && !y.at.includes("/"));
      const space = partsOfAddress(on).space || (products.length === 1 ? partsOfAddress(products[0]?.at ?? "").space : "");
      return !space || space === "~" ? step({ asked: null }, "Go to a product first, then ask.") : look({ is: "ask", for: meant.for, on }, { at: encodeURIComponent(space) });
    }
    case "yes":
    case "no":
      return step({}, x?.waits ? `I haven't read you all of it yet, so I can't take a ${meant.is}. Say read it all first.` : `Nothing I've read you needs a ${meant.is}.`);
    case "unclear":
      return step({}, `I didn't get that. You can say: what happened, why, more, next, back, what's waiting${t.at ? ", ask someone to do something" : ""}, or go to a name.`);
  }
};

// ---- The loop ------------------------------------------------------------------------------------

export interface Conversation {
  // What to say back to what was heard. Empty after "stop".
  hear(heard: string): Promise<string>;
  // Call this when the last words were spoken to their end, and not when somebody cut them short.
  spoken(): void;
  talk(): Talk;
}
export const converse = (client: Pick<Client, "look" | "say" | "answer">, o: Manner & { at?: Address; resolve?: Resolve }): Conversation => {
  let talk = startTalk(o.at);
  const run = async (first: Step): Promise<string> => {
    const said: string[] = [];
    let s = first;
    // Each thing done leads to words or to one more thing to do; a handful is the most there is.
    for (let i = 0; i < 6; i++) {
      talk = s.talk;
      if (s.say) said.push(s.say);
      if (!s.do || "stop" in s.do) break;
      try {
        if ("look" in s.do) s = respond(talk, { seen: await client.look(s.do.look) }, o);
        else if ("want" in s.do) {
          const [receipt] = await client.say({ ...s.do.want, id: newId() });
          s = respond(talk, receipt ? { receipt } : { failed: "Cofork gave no receipt." }, o);
        } else s = respond(talk, { receipt: await client.answer(s.do.answer, s.do.yes) }, o);
      } catch (e) {
        // An answer that got no reply may have arrived: saying it failed could be wrong.
        s = respond(talk, { failed: s.do && "answer" in s.do && !(e instanceof Refused) ? "I lost touch with Cofork before it told me what happened. Ask what's waiting, to see if that one still is." : `That didn't work. ${(e as Error).message}` }, o);
      }
    }
    return said.join(" ");
  };
  return {
    async hear(heard) {
      const meant = await (o.resolve ?? plainWords)(heard, hearingOf(talk));
      return run(respond(talk, { heard, meant }, o));
    },
    spoken() {
      talk = respond(talk, { spoken: true }, o).talk;
    },
    talk: () => talk,
  };
};
