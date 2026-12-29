// The proof page and badge: a product's facts, each with the code that proves it, and its bet's
// number, written into its own repo by `cofork proof` so a README can show them. Nothing is hosted:
// the files live next to the code they describe, and the commit that changes them is the person's.
// Pure: no Node, so the app could render the same thing.

import type { Anchor, Claim } from "./types.ts";

export interface ProofInput {
  name: string;
  // `line`: where a phrase proof sits in its file now, so the page links to the exact line it watches.
  facts: (Pick<Claim, "text" | "status" | "anchor"> & { line?: number })[];
  bet: { says: string; n: number | null; pass: string | null; by: string | null } | null;
  // The commit the facts were checked at, short.
  commit: string | null;
  today: string;
}

export const BADGE_FILE = "tract-proof.svg";
export const PAGE_FILE = "PROOF.md";

const proven = (f: Pick<Claim, "status" | "anchor">) => f.status === "verified" && f.anchor !== null;

// What a fact's check watches, named exactly: a page, a span of lines, the one line a phrase is on,
// or a whole file.
const where = (a: Anchor, line?: number): string => (a.kind === "url" ? a.url : a.kind === "lines" ? `${a.path}#L${a.from}-L${a.to}` : a.kind === "phrase" && line ? `${a.path}:${line}` : a.path);
const link = (a: Anchor, line?: number): string => (a.kind === "url" ? a.url : a.kind === "lines" ? `${a.path}#L${a.from}-L${a.to}` : a.kind === "phrase" && line ? `${a.path}#L${line}` : a.path);

// "5 of 6 facts proven by code", the badge's words and the page's first line.
export const proofLine = (p: Pick<ProofInput, "facts">): string => {
  const n = p.facts.filter(proven).length;
  return p.facts.length === n ? `${n} fact${n === 1 ? "" : "s"} proven by code` : `${n} of ${p.facts.length} facts proven by code`;
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// Verdana 11px, near enough: shields' widths without a font file.
const textWidth = (s: string) => Math.round([...s].reduce((w, ch) => w + (/[il.,:;|!' ]/.test(ch) ? 3.6 : /[mwMW]/.test(ch) ? 9.5 : /[A-Z0-9]/.test(ch) ? 7.4 : 6.4), 0)) + 12;

// A flat badge: "cofork" on the left, the proof line on the right, green when every fact holds.
export const proofBadge = (p: Pick<ProofInput, "facts">): string => {
  const left = "cofork";
  const right = proofLine(p);
  const all = p.facts.length > 0 && p.facts.every(proven);
  const lw = textWidth(left);
  const rw = textWidth(right);
  const w = lw + rw;
  const color = all ? "#2f9e44" : p.facts.some(proven) ? "#d9a400" : "#8a8f98";
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="20" role="img" aria-label="${esc(`${left}: ${right}`)}">`,
    `<title>${esc(`${left}: ${right}`)}</title>`,
    `<clipPath id="r"><rect width="${w}" height="20" rx="3"/></clipPath>`,
    `<g clip-path="url(#r)"><rect width="${lw}" height="20" fill="#24292f"/><rect x="${lw}" width="${rw}" height="20" fill="${color}"/></g>`,
    `<g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">`,
    `<text x="${lw / 2}" y="14">${esc(left)}</text><text x="${lw + rw / 2}" y="14">${esc(right)}</text>`,
    `</g></svg>`,
    "",
  ].join("");
};

const STATUS_WORD: Record<Claim["status"], string> = { verified: "proven", stale: "its code changed", removed: "its proof is gone", unverified: "not proven yet" };

// The page: what's true about the product, each fact beside the file that proves it.
export const proofPage = (p: ProofInput): string => {
  const lines = [`# ${p.name}: what's true, and the code that proves it`, "", `![${proofLine(p)}](./${BADGE_FILE})`, ""];
  if (p.bet?.says) {
    const n = p.bet.n === null ? "Not counted yet" : `${p.bet.n} so far`;
    lines.push(`**The bet:** ${p.bet.says}. ${p.bet.pass ? `${n}, against ${p.bet.pass}${p.bet.by ? ` by ${p.bet.by}` : ""}.` : ""}`.trim(), "");
  }
  lines.push("| Fact | Proof | |", "|---|---|---|");
  for (const f of p.facts) {
    const cell = f.anchor ? `[${where(f.anchor, f.line).replace(/\|/g, "\\|")}](${link(f.anchor, f.line)})` : "none yet";
    lines.push(`| ${f.text.replace(/\|/g, "\\|").replace(/\n/g, " ")} | ${cell} | ${proven(f) ? "✓" : STATUS_WORD[f.status]} |`);
  }
  lines.push("", `Checked ${p.today}${p.commit ? ` at ${p.commit}` : ""} by [Cofork](https://github.com/rhinehart514/cofork). A ✓ means the linked code still reads as it did when the fact was last checked. \`cofork check\` stops a commit that changes or removes that line (or those lines, or that file); it doesn't read the code around it, so a change elsewhere can still make a fact untrue. \`cofork proof\` writes this page again.`, "");
  return lines.join("\n");
};
