// The proof page and badge: a product's facts, each with the code that proves it, and its bet's
// number, written into its own repo by `tract proof` so a README can show them. Nothing is hosted:
// the files live next to the code they describe, and the commit that changes them is the person's.
// Pure: no Node, so the app could render the same thing.

import type { Anchor, Claim } from "./types.ts";

export interface ProofInput {
  name: string;
  facts: Pick<Claim, "text" | "status" | "anchor">[];
  bet: { says: string; n: number | null; pass: string | null; by: string | null } | null;
  // The commit the facts were checked at, short.
  commit: string | null;
  today: string;
}

export const BADGE_FILE = "tract-proof.svg";
export const PAGE_FILE = "PROOF.md";

const proven = (f: Pick<Claim, "status" | "anchor">) => f.status === "verified" && f.anchor !== null;

// An event's proof, plainly: "signup_completed, sent in src/app/onboarding.tsx:42", or that nothing sends it.
export const eventWords = (a: Extract<Anchor, { kind: "event" }>): string => (a.file ? `${a.event}, sent in ${a.file}` : `${a.event}, which no code sends`);
// "src/app/onboarding.tsx:42" as a link to that line.
const lineLink = (file: string): string => file.replace(/:(\d+)$/, "#L$1");

const where = (a: Anchor): string => (a.kind === "url" ? a.url : a.kind === "lines" ? `${a.path}#L${a.from}-L${a.to}` : a.kind === "route" ? a.file || a.route : a.kind === "stripe" ? `Stripe ${a.price}` : a.kind === "event" ? eventWords(a) : a.path);
const link = (a: Anchor): string => (a.kind === "url" ? a.url : a.kind === "lines" ? `${a.path}#L${a.from}-L${a.to}` : a.kind === "route" ? a.file : a.kind === "stripe" ? "" : a.kind === "event" ? lineLink(a.file) : a.path);

// "5 of 6 facts proven by code", the badge's words and the page's first line.
export const proofLine = (p: Pick<ProofInput, "facts">): string => {
  const n = p.facts.filter(proven).length;
  return p.facts.length === n ? `${n} fact${n === 1 ? "" : "s"} proven by code` : `${n} of ${p.facts.length} facts proven by code`;
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// Verdana 11px, near enough: shields' widths without a font file.
const textWidth = (s: string) => Math.round([...s].reduce((w, ch) => w + (/[il.,:;|!' ]/.test(ch) ? 3.6 : /[mwMW]/.test(ch) ? 9.5 : /[A-Z0-9]/.test(ch) ? 7.4 : 6.4), 0)) + 12;

// A flat badge: "tract" on the left, the proof line on the right, green when every fact holds.
export const proofBadge = (p: Pick<ProofInput, "facts">): string => {
  const left = "tract";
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
    const cell = f.anchor ? (link(f.anchor) ? `[${where(f.anchor).replace(/\|/g, "\\|")}](${link(f.anchor)})` : where(f.anchor).replace(/\|/g, "\\|")) : "none yet";
    lines.push(`| ${f.text.replace(/\|/g, "\\|").replace(/\n/g, " ")} | ${cell} | ${proven(f) ? "✓" : STATUS_WORD[f.status]} |`);
  }
  lines.push("", `Checked ${p.today}${p.commit ? ` at ${p.commit}` : ""} by [Tract](https://github.com/rhinehart514/tract). \`tract check\` stops a commit that makes one of these untrue; \`tract proof\` writes this page again.`, "");
  return lines.join("\n");
};
