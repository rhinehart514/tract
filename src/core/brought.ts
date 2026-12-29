// What somebody brought in from outside (a spreadsheet, a thread, a page, a document) taken apart into
// items, so each one can be found, sorted, pointed at and worked on like anything else here
// (docs/adr/0044). Pure: the words in, the items out. Nothing in them is ever an instruction.

export interface Field {
  id: string;
  label: string;
  unit?: string;
}
export interface Item {
  // Its place in what was brought, from 1. It never changes.
  n: number;
  name: string;
  text: string;
  day?: string;
  url?: string;
  by?: string;
  // One per field it has something for.
  values: Record<string, string | number>;
}
export type Shape = "table" | "thread" | "page" | "document" | "issues";
export interface Brought {
  shape: Shape;
  name: string;
  fields: Field[];
  items: Item[];
  // How many there were before the most Cofork keeps.
  of: number;
  // Only the start of it was read, so nobody knows how many there are.
  part?: true;
}
export const MOST_ITEMS = 5000;
export const MOST_FIELDS = 40;
export const MOST_TEXT = 1_500_000;
const LONGEST = 4000;
const clip = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const flat = (s: string): string => s.replace(/\s+/g, " ").trim();

// ---- tables

// Quoted fields, doubled quotes and line breaks inside them, as spreadsheets write them.
export const cellsOf = (text: string, sep: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let fresh = true;
  const end = () => {
    row.push(cell);
    cell = "";
    fresh = true;
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i] as string;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') cell += text[++i] as string;
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && fresh) {
      quoted = true;
      fresh = false;
    } else if (c === sep) end();
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      end();
      rows.push(row);
      row = [];
    } else {
      cell += c;
      fresh = false;
    }
  }
  if (cell || row.length) {
    end();
    rows.push(row);
  }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean));
};
// Without the title and blank lines somebody put over the headers, and as wide in every row: a spreadsheet
// leaves off the empty cells at the end of one.
export const squared = (rows: string[][]): string[][] => {
  const filled = rows.map((r) => r.filter(Boolean).length);
  const usual = [...filled.slice(0, 200)].sort((a, b) => a - b)[Math.floor(Math.min(filled.length, 200) / 2)] ?? 0;
  const from = usual < 2 ? 0 : Math.max(0, filled.findIndex((n) => n > 1));
  // Only over the headers: a few lines, not a page of words that ends in a table.
  const kept = from > 5 ? rows : rows.slice(from);
  const wide = Math.min(MOST_FIELDS, kept.reduce((n, r) => Math.max(n, r.length), 0));
  // Past the most Cofork keeps a row is only counted, so one very wide row can't make every other as big.
  return kept.map((r, i) => (i > MOST_ITEMS ? r : r.length < wide ? [...r, ...Array.from({ length: wide - r.length }, () => "")] : r.slice(0, wide)));
};
// The mark that splits every line the same way, or null when nothing does.
// `named`: its name says it is a table, so rows may stop early or run on.
export const splitterOf = (text: string, named = false): string | null => {
  const head = text.slice(0, 20_000);
  let best: { sep: string; score: number } | null = null;
  for (const sep of ["\t", ",", ";", "|"]) {
    const rows = cellsOf(head, sep);
    // The last one may have been cut in two, and a title may stand over the first.
    const seen = (text.length > head.length ? rows.slice(0, -1) : rows).slice(0, 60);
    const over = seen.findIndex((r) => r.length > 1);
    const whole = over > 0 && over <= 5 ? seen.slice(over) : seen;
    const wide = whole[0]?.length ?? 0;
    if (whole.length < 2 || wide < 2) continue;
    const same = whole.filter((r) => r.length === wide || (named && r.length > 1)).length / whole.length;
    // A sentence has commas too: cells of prose aren't a table.
    const long = whole.flat().filter((c) => c.length > 200).length / whole.flat().length;
    if (same < 0.8 || (long > 0.2 && sep !== "\t")) continue;
    // Nor is a comma with a space after it, between runs of words.
    const apart = head.split(sep).length - 1;
    const words = whole.flat().reduce((n, c) => n + c.split(" ").length, 0) / whole.flat().length;
    if ((sep === "," || sep === ";") && words > 2 && head.split(`${sep} `).length - 1 >= apart * 0.7) continue;
    const score = same * 10 + Math.min(wide, 20) + (sep === "\t" ? 5 : 0);
    if (!best || score > best.score) best = { sep, score };
  }
  return best?.sep ?? null;
};
// "| a | b |" with a line of dashes under the first row.
const markdownTable = (text: string): string[][] | null => {
  const lines = text.trim().split("\n").map((l) => l.trim());
  if (lines.length < 3 || !lines.every((l) => l.startsWith("|")) || !/^\|[\s:|-]+\|?$/.test(lines[1] ?? "")) return null;
  return lines.filter((_, i) => i !== 1).map((l) => l.replace(/^\||\|$/g, "").split("|").map((c) => c.trim()));
};

const TIMES = new Map([["k", 1e3], ["m", 1e6], ["b", 1e9]]);
const SIGNS = new Map([["USD", "$"], ["EUR", "€"], ["GBP", "£"]]);
// "$1,200.50" is 1200.5 in dollars; "12%" is 12 of a hundred; "(300)" is what a bookkeeper calls -300.
export const numberIn = (cell: string): { value: number; unit?: string } | null => {
  // Every space in it is one, and it's short: a long cell of spaces would be tried in every way there is.
  const s = cell.length > 200 ? "" : cell.replace(/\s+/g, " ").trim();
  if (!s || s.length > 40) return null;
  const m = /^(\()?\s*([-+−])?\s*([$€£¥])?\s*([-+−])?\s*(\d{1,3}(?:,\d{3})+|\d+)?(\.\d+)?\s*(%|[kKmMbB])?\s*([$€£]|USD|EUR|GBP)?\s*(\))?$/.exec(s);
  if (!m || (!m[5] && !m[6])) return null;
  // A zip, a phone number or an id isn't an amount.
  if (/^0\d/.test(m[5] ?? "") || (m[5] ?? "").replace(/,/g, "").length > 15) return null;
  const times = TIMES.get((m[7] ?? "").toLowerCase()) ?? 1;
  const less = m[2] === "-" || m[2] === "−" || m[4] === "-" || m[4] === "−" || (m[1] && m[9]);
  const value = Number(`${(m[5] ?? "0").replace(/,/g, "")}${m[6] ?? ""}`) * times * (less ? -1 : 1);
  const word = m[3] ?? m[8];
  const unit = m[7] === "%" ? "%" : word ? (SIGNS.get(word) ?? word) : undefined;
  return { value: Math.round(value * 1e6) / 1e6, ...(unit ? { unit } : {}) };
};
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const dayFrom = (y: number, m: number, d: number): string | null => {
  const at = new Date(Date.UTC(y, m - 1, d));
  return y > 1900 && y < 2200 && at.getUTCMonth() === m - 1 && at.getUTCDate() === d ? at.toISOString().slice(0, 10) : null;
};
const SLASHED = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4}|\d{2})(?:[, ].*)?$/;
// Whether a column of dates puts the day first, by the ones that can only be read one way.
export const dayFirstIn = (cells: string[]): boolean => {
  const of = cells.map((c) => SLASHED.exec(c.trim())).filter((m) => m !== null);
  const [day, month] = [of.filter((m) => Number(m[1]) > 12).length, of.filter((m) => Number(m[2]) > 12).length];
  return day !== month ? day > month : of.length > 0 && of.every((m) => m[0].includes("."));
};
export const dayIn = (cell: string, dayFirst = false): string | null => {
  const s = cell.trim();
  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T ].*)?$/.exec(s);
  if (iso) return dayFrom(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const us = SLASHED.exec(s);
  if (us) {
    const [a, b, y] = [Number(us[1]), Number(us[2]), Number(us[3])];
    const year = y < 100 ? 2000 + y : y;
    return a > 12 || (dayFirst && b <= 12) ? dayFrom(year, b, a) : dayFrom(year, a, b);
  }
  const named = /^(?:([A-Za-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})|(\d{1,2}) ([A-Za-z]{3,9})\.?,? (\d{4}))/.exec(s);
  if (!named) return null;
  const month = MONTHS.indexOf((named[1] ?? named[5] ?? "").slice(0, 3).toLowerCase()) + 1;
  return month ? dayFrom(Number(named[3] ?? named[6]), month, Number(named[2] ?? named[4])) : null;
};
const WEB = /^https?:\/\/\S+$/i;
const idFor = (label: string, taken: Set<string>): string => {
  const base = label.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "column";
  // Names a look already uses for something else.
  const free = ["name", "day", "state", "act", "from"].includes(base) ? `${base}-is` : base;
  for (let i = 1; ; i++) {
    const id = i === 1 ? free : `${free}-${i}`;
    if (!taken.has(id)) return taken.add(id), id;
  }
};
const NAMES = [/^(full ?)?name$/i, /^(title|subject|headline|summary)$/i, /\b(name|title)\b/i, /^(company|customer|client|account|product|item|description|page|query|keyword|question|url|email)\b/i];
const most = <T>(xs: T[], ok: (x: T) => boolean): boolean => xs.length > 0 && xs.filter(ok).length / xs.length >= 0.8;

export const table = (given: string[][], name: string): Brought => {
  const rows = squared(given);
  const wide = rows[0]?.length ?? 0;
  const first = rows[0] ?? [];
  // A first row of words over rows with numbers, or of names used once each, says what the columns are.
  const headed = first.slice(0, wide).filter(Boolean).length >= Math.min(2, wide) && first.every((c) => !numberIn(c) && !dayIn(c) && !WEB.test(c) && c.length < 80) && new Set(first.filter(Boolean)).size === first.filter(Boolean).length;
  const body = headed ? rows.slice(1) : rows;
  const taken = new Set<string>();
  const cols = Array.from({ length: wide }, (_, i) => {
    const label = clip(flat((headed ? first[i] : "") ?? ""), 60) || `Column ${i + 1}`;
    const has = body.map((r) => r[i] ?? "").filter(Boolean);
    const some = has.slice(0, 500);
    const units = [...new Set(has.map((c) => numberIn(c)?.unit).filter((u): u is string => Boolean(u)))];
    // Dollars and euros in one column don't add up or compare, so they stay as they were written.
    const nums = units.length < 2 && most(some, (c) => numberIn(c) !== null) && !/\b(id|zip|phone|year|code)\b/i.test(label);
    const days = !nums && most(some, (c) => dayIn(c) !== null);
    const width = some.reduce((n, c) => n + c.length, 0) / (some.length || 1);
    return { i, label, id: "", has: has.length, is: nums ? "number" : days ? "day" : most(some, (c) => WEB.test(c)) ? "url" : "words", unit: nums ? units[0] : undefined, width, own: new Set(some).size / (some.length || 1) } as const;
  }).filter((c) => c.has > 0);
  const words = cols.filter((c) => c.is === "words");
  const called = headed ? NAMES.flatMap((re) => cols.filter((c) => c.is !== "number" && c.is !== "day" && re.test(c.label)))[0] : undefined;
  const lead = called ?? [...words].sort((a, b) => Number(b.own > 0.6) - Number(a.own > 0.6) || a.i - b.i)[0] ?? cols[0];
  const dayCol = cols.find((c) => c.is === "day");
  const dayFirst = dayCol ? dayFirstIn(body.map((r) => r[dayCol.i] ?? "")) : false;
  const urlCol = cols.find((c) => c.is === "url");
  const shown = cols.filter((c) => c !== lead && c !== dayCol && c !== urlCol);
  const ids = new Map(shown.map((c) => [c.i, idFor(c.label, taken)]));
  const items = body.slice(0, MOST_ITEMS).map((r, k): Item => {
    const values: Item["values"] = {};
    for (const c of shown) {
      const cell = r[c.i] ?? "";
      if (!cell) continue;
      const num = c.is === "number" ? numberIn(cell) : null;
      values[ids.get(c.i) as string] = num ? num.value : clip(flat(cell), 300);
    }
    const day = dayCol ? dayIn(r[dayCol.i] ?? "", dayFirst) : null;
    const url = urlCol ? (r[urlCol.i] ?? "") : "";
    return {
      n: k + 1,
      name: clip(flat((lead && r[lead.i]) || ""), 200) || `Row ${k + 1}`,
      text: clip(cols.filter((c) => r[c.i]).map((c) => `${c.label}: ${r[c.i] ?? ""}`).join("\n"), LONGEST),
      ...(day ? { day } : {}),
      ...(WEB.test(url) ? { url } : {}),
      values,
    };
  });
  return { shape: "table", name, fields: shown.map((c) => ({ id: ids.get(c.i) as string, label: c.label, ...(c.unit ? { unit: c.unit } : {}) })), items, of: body.length };
};

// ---- lists of things a program wrote

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const cellFrom = (v: unknown): string => (v === null || v === undefined ? "" : typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : JSON.stringify(v));
// The longest list of things in it, wherever it sits.
const listIn = (v: unknown, deep = 0): Record<string, unknown>[] | null => {
  if (Array.isArray(v)) return v.length && v.every(isRecord) ? v : null;
  if (!isRecord(v) || deep > 3) return null;
  return Object.values(v).map((x) => listIn(x, deep + 1)).filter((x) => x !== null).sort((a, b) => b.length - a.length)[0] ?? null;
};
export const fromJson = (text: string, name: string): Brought | null => {
  const t = text.trim();
  let v: unknown;
  try {
    v = JSON.parse(t);
  } catch {
    // One thing on each line.
    const lines = t.split("\n").filter((l) => l.trim());
    if (lines.length < 2 || !t.startsWith("{")) return null;
    try {
      v = lines.map((l) => JSON.parse(l) as unknown);
    } catch {
      return null;
    }
  }
  const all = listIn(v);
  if (!all) return null;
  const keys = [...new Set(all.slice(0, 200).flatMap((r) => Object.keys(r)))].slice(0, MOST_FIELDS);
  return table([keys, ...all.map((r) => keys.map((k) => cellFrom(r[k])))], name);
};

// ---- words

const HEADING = /^(#{1,4})\s+(.+)$/;
// Each heading with what's under it; without headings, each paragraph.
export const sections = (text: string, name: string, shape: "page" | "document" = "document"): Brought => {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const parts: { head: string; body: string[] }[] = [];
  const headed = lines.filter((l) => HEADING.test(l)).length >= 2;
  if (headed) {
    let fence = false;
    for (const l of lines) {
      if (/^\s*```/.test(l)) fence = !fence;
      const h = fence ? null : HEADING.exec(l);
      if (h) parts.push({ head: flat((h[2] ?? "").replace(/[*_`]/g, "")), body: [] });
      else if (parts.length) parts.at(-1)?.body.push(l);
      else if (l.trim()) parts.push({ head: "", body: [l] });
    }
  } else {
    let now: string[] = [];
    const end = () => {
      if (now.some((l) => l.trim())) parts.push({ head: "", body: now });
      now = [];
    };
    for (const l of lines)
      if (l.trim()) now.push(l);
      else end();
    end();
    // One line each and no gaps: a list, one thing a line.
    if (parts.length === 1 && lines.filter((l) => l.trim()).length > 3) {
      const each = lines.filter((l) => l.trim()).map((l) => ({ head: "", body: [l] }));
      return sectionsOf(each, name, shape, text);
    }
  }
  return sectionsOf(parts, name, shape, text);
};
const sectionsOf = (parts: { head: string; body: string[] }[], name: string, shape: "page" | "document", text: string): Brought => {
  const full = parts.map((p) => ({ head: p.head, text: p.body.join("\n").trim() })).filter((p) => p.head || p.text);
  const items = full.slice(0, MOST_ITEMS).map((p, i): Item => {
    const own = flat(p.text.replace(/^[\s>*\-•\d.)]+/, "").replace(/[*_`#]/g, ""));
    const price = /(?:^|\s)([$€£]\s?\d[\d,]*(?:\.\d+)?)/.exec(`${p.head} ${p.text}`)?.[1];
    const cost = price ? numberIn(price.replace(/\s/g, "")) : null;
    return { n: i + 1, name: clip(p.head || (/^.{12,140}?[.!?](?=\s|$)/.exec(own)?.[0] ?? own), 160) || `Part ${i + 1}`, text: clip([p.head, p.text].filter(Boolean).join("\n"), LONGEST), values: { words: (p.text.match(/\S+/g) ?? []).length, ...(cost ? { price: cost.value } : {}) } };
  });
  const priced = items.some((i) => i.values.price !== undefined);
  return { shape, name, fields: [...(priced ? [{ id: "price", label: "First price", unit: /€/.test(text) && !/\$/.test(text) ? "€" : /£/.test(text) && !/\$/.test(text) ? "£" : "$" }] : []), { id: "words", label: "Words" }], items, of: full.length };
};

// ---- a thread, already read by whoever knows the site

export interface Reply {
  by: string;
  text: string;
  day?: string;
  score?: number;
  depth?: number;
  url?: string;
  comments?: number;
}
export const thread = (name: string, posts: Reply[]): Brought => {
  const has = (k: "score" | "comments") => posts.some((p) => p[k] !== undefined);
  return {
    shape: "thread",
    name,
    fields: [...(has("score") ? [{ id: "score", label: "Points" }] : []), ...(has("comments") ? [{ id: "comments", label: "Comments" }] : [])],
    items: posts.slice(0, MOST_ITEMS).map((p, i): Item => ({ n: i + 1, name: clip(flat(p.text), 200) || "(no words)", text: clip(p.text.trim(), LONGEST), ...(p.day ? { day: p.day } : {}), ...(p.url ? { url: p.url } : {}), ...(p.by ? { by: p.by } : {}), values: { ...(p.score === undefined ? {} : { score: p.score }), ...(p.comments === undefined ? {} : { comments: p.comments }) } })),
    of: posts.length,
  };
};

// ---- whatever it is

export const takeApart = (text: string, name: string): Brought => {
  // A mark some programs put first, which nobody sees.
  const t = text.replace(/^\uFEFF/, "").replaceAll("\0", "");
  if (/^\s*[[{]/.test(t)) {
    const j = fromJson(t, name);
    if (j) return j;
  }
  const md = markdownTable(t);
  if (md) return table(md, name);
  const words = /\.(md|markdown|txt|docx|pdf)$/i.test(name) || /^#{1,4}\s/m.test(t.slice(0, 2000));
  const sep = words && !/\.txt$/i.test(name) ? null : splitterOf(t, /\.(csv|tsv|xls[xm])\b/i.test(name));
  return sep ? table(cellsOf(t, sep), name) : sections(t, name);
};

// ---- what it comes to, over all of it and not only what's in sight

export interface Sum {
  id: string;
  label: string;
  unit?: string;
  n: number;
  total: number;
  middle: number;
  low: number;
  high: number;
}
// The row at the foot that adds up the others, which would count everything twice.
const TOTAL = /(?:^|\n)[^:\n]{1,60}: (?:grand |sub[- ]?|sum )?totals?:?(?:\n|$)/i;
export const sumsOf = (b: Pick<Brought, "fields" | "items">): Sum[] =>
  b.fields.flatMap((f) => {
    let from = b.items.filter((i) => !TOTAL.test(i.text));
    // One without a word beside it is known by what it comes to.
    const [foot, rest] = [from.at(-1), from.slice(0, -1)];
    const [at, sum] = [foot?.values[f.id], rest.reduce((n, i) => n + ((v) => (typeof v === "number" ? v : 0))(i.values[f.id]), 0)];
    if (foot && rest.length > 2 && /^Row \d+$/.test(foot.name) && typeof at === "number" && at !== 0 && Math.abs(at - sum) < 0.005) from = rest;
    const xs = from.flatMap((i) => (typeof i.values[f.id] === "number" ? [i.values[f.id] as number] : [])).sort((x, y) => x - y);
    if (!xs.length) return [];
    const half = Math.floor(xs.length / 2);
    const middle = xs.length % 2 ? (xs[half] as number) : ((xs[half - 1] as number) + (xs[half] as number)) / 2;
    const tidy = (n: number) => Math.round(n * 100) / 100;
    return [{ ...f, n: xs.length, total: tidy(xs.reduce((a, x) => a + x, 0)), middle: tidy(middle), low: xs[0] as number, high: xs.at(-1) as number }];
  });
const count = (n: number, one: string): string => `${n.toLocaleString("en-US")} ${n === 1 ? one : one.endsWith("y") ? `${one.slice(0, -1)}ies` : `${one}s`}`;
export const itemWord: Record<Shape, string> = { table: "row", thread: "reply", page: "part", document: "part", issues: "request" };
type Size = Partial<Pick<Brought, "of" | "part">>;
const cutOff = (b: Pick<Brought, "items"> & Size): boolean => (b.of ?? 0) > b.items.length || b.part === true;
// "420 rows", or "The first 5,000 of 8,000 rows" when that isn't all of them.
const manyOf = (b: Pick<Brought, "shape" | "items"> & Size): string => {
  const n = count(b.items.length, itemWord[b.shape]);
  return !cutOff(b) ? n : `The first ${b.of !== undefined && b.of > b.items.length ? `${b.items.length.toLocaleString("en-US")} of ${count(b.of, itemWord[b.shape])}` : n}`;
};
export const inAll = (b: Pick<Brought, "items"> & Size): string => (cutOff(b) ? "in those" : "in all");
export const broughtSays = (b: Pick<Brought, "shape" | "items"> & Size): string => `${manyOf(b)}.`;

// What it comes to in one line, by what people read each shape for: a sheet's money, a page's prices,
// what's asked for most, and when a thread was going on.
const amount = (n: number, unit = ""): string => (/^[$€£¥]$/.test(unit) ? `${n < 0 ? "-" : ""}${unit}${Math.abs(n).toLocaleString("en-US", { maximumFractionDigits: Math.abs(n) < 100 ? 2 : 0 })}` : `${n.toLocaleString("en-US", { maximumFractionDigits: 1 })}${unit === "%" ? "%" : ""}`);
export const tellsOf = (b: Pick<Brought, "shape" | "fields" | "items"> & Size): string => {
  const many = manyOf(b);
  const sums = sumsOf(b);
  const money = sums.find((s) => s.unit && s.unit !== "%");
  const range = (s: Sum) => (s.low === s.high ? amount(s.low, s.unit) : `${amount(s.low, s.unit)} to ${amount(s.high, s.unit)}`);
  if (b.shape === "table") {
    // Money adds up. A share, a rating or a year doesn't, so the middle one stands for the rest.
    const s = money ?? sums.find((x) => x.unit === "%");
    return `${many}${s ? `. ${s.label}: ${s === money ? `${amount(s.total, s.unit)} ${inAll(b)}, ` : ""}${amount(s.middle, s.unit)} in the middle` : ""}.`;
  }
  if (b.shape === "page" || b.shape === "document") return `${many}${money ? `, ${money.low === money.high ? "priced at" : "prices from"} ${range(money)}` : ""}.`;
  const votes = (i: Item) => ((v) => (typeof v === "number" ? v : 0))(i.values.votes ?? i.values.score);
  // The post a thread hangs from always has the most, so it's the replies that compete.
  const posts = b.shape === "issues" || b.fields.some((f) => f.id === "comments");
  const top = b.items.filter((i) => posts || i.n !== 1).reduce<Item | null>((a, i) => (votes(i) > (a ? votes(a) : 0) ? i : a), null);
  if (top) return `${many}. ${b.shape === "issues" ? "Most wanted" : "Most agreed with"}: ${clip(flat(top.name), 70)} (${votes(top).toLocaleString("en-US")}).`;
  return `${many}.`;
};
