// What a page says, read from the text of its code: its headline, a line under it, its main button and a
// price. It draws a page small without opening it, in its own words. What's worked out as the page runs
// isn't here, so a page with nothing written in it has no words, and nothing is made up for it. Pure.

export interface PageWords {
  head: string;
  line: string;
  button: string;
  price: string;
}
export const NO_WORDS: PageWords = { head: "", line: "", button: "", price: "" };

const ENTITY: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", mdash: ", ", ndash: "–", hellip: "…", middot: "·", copy: "©" };
// What's between two tags, as it's read: no tags, no code, and nothing when most of it was code.
const plain = (s: string): string => {
  const text = s
    .replace(/\{\s*(["'`])([^"'`{}$]*)\1\s*\}/g, "$2")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, " ")
    .replace(/<br\s*\/?>/g, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&([a-z]+);/g, (all, n: string) => ENTITY[n] ?? all)
    .replace(/&#(x?)([0-9a-f]+);/gi, (_, x: string, n: string) => String.fromCodePoint(Math.min(0x10ffff, parseInt(n, x ? 16 : 10) || 32)))
    .replace(/\s+/g, " ")
    .trim();
  // A name filled in as the page runs leaves a hole, and half a sentence isn't what anybody reads.
  return /[{}]|=>/.test(text) ? "" : text.replace(/\s+([.,!?])/g, "$1");
};
const clip = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1).replace(/\s+\S*$/, "")}…` : s);
const first = (text: string, tag: string, from = 3): string => {
  for (const m of text.matchAll(new RegExp(`<(${tag})\\b(?:[^>"'{]|"[^"]*"|'[^']*'|\\{[^}]*\\})*>([\\s\\S]{1,600}?)</\\1>`, "g"))) {
    const said = plain(m[2] ?? "");
    if (said.length >= from && /[A-Za-zÀ-ɏ]/.test(said)) return said;
  }
  return "";
};
const given = (text: string, names: string): string => plain(new RegExp(`\\b(?:${names})\\s*[=:]\\s*\\{?\\s*(["'\`])((?:(?!\\1)[^\\\\\\n$]|\\\\.){3,160})\\1`).exec(text)?.[2]?.replace(/\\(.)/g, "$1") ?? "");

export const wordsOn = (text: string): PageWords => {
  const meta = /\bmetadata\b[^=]*=\s*\{([\s\S]{0,900}?)\n\}/.exec(text)?.[1] ?? "";
  const body = text.replace(/\bmetadata\b[^=]*=\s*\{[\s\S]{0,900}?\n\}/, "");
  const head = first(body, "h1") || given(body, "headline|heading") || first(body, "h2") || given(meta, "title");
  return {
    head: clip(head, 90),
    line: clip(first(body, "p", 12) || given(body, "subheading|subtitle|tagline") || given(meta, "description"), 140),
    button: clip(first(body, "Button|button", 2) || "", 32),
    price: /(?:^|[>"'`\s])(\$\d{1,5}(?:\.\d\d)?(?:\s?\/\s?(?:mo|month|year|yr))?)(?=[<"'`\s.,/])/.exec(body)?.[1] ?? "",
  };
};
// The page's own words first, then what the pieces it's made of say.
export const wordsFrom = (pieces: readonly PageWords[]): PageWords => {
  const pick = (k: keyof PageWords): string => pieces.find((p) => p[k])?.[k] ?? "";
  return { head: pick("head"), line: pick("line"), button: pick("button"), price: pick("price") };
};
