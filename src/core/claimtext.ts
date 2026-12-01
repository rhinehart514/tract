// How text relates to claims. Agents cite claims as {claim.id}; people write
// plain figures. Either way, every figure must map to a claim, and every claim a
// frame uses must be verified before the frame can be staged.

import type { Claim, ClaimUse } from "./types.ts";

const CITE = /\{([a-z0-9_.-]+)\}/gi;
const FIGURE = /\$?\d[\d,]*(?:\.\d+)?%?(?:\/\w+)?/g;

// Replace {claim.id} with the claim's text. Unknown ids stay visible so a check catches them.
export const renderCitations = (text: string, claims: Claim[]): string => text.replace(CITE, (m, id: string) => claims.find((c) => c.id === id)?.text ?? m);

export const citedIds = (text: string): string[] => [...new Set([...text.matchAll(CITE)].map((m) => m[1] ?? ""))].filter(Boolean);

// Claims a text uses, by citation or by repeating a claim's figure.
export const claimsUsed = (text: string, claims: Claim[]): ClaimUse[] => {
  const uses = new Map<string, ClaimUse>();
  for (const id of citedIds(text)) {
    const c = claims.find((x) => x.id === id);
    if (c) uses.set(id, { claimId: id, status: c.status, how: "cited" });
  }
  const rendered = renderCitations(text, claims);
  for (const f of rendered.match(FIGURE) ?? []) {
    const c = claims.find((x) => x.text.includes(f));
    if (c && !uses.has(c.id)) uses.set(c.id, { claimId: c.id, status: c.status, how: "matched" });
  }
  return [...uses.values()];
};

// Figures no claim and no evidence backs. Evidence (what the buyer said) counts as backing.
export const unbackedFigures = (text: string, backing: string[]): string[] => {
  const joined = backing.join(" ");
  return [...new Set(text.match(FIGURE) ?? [])].filter((f) => !joined.includes(f.replace(/,/g, "")) && !joined.includes(f));
};

export const unknownCitations = (text: string, claims: Claim[]): string[] => citedIds(text).filter((id) => !claims.some((c) => c.id === id));
