// The product's own site, told from the places elsewhere that its cards point at. Pure.

import type { ArchNode } from "./types.ts";

const hostOf = (url: string | undefined): string | null => (url ? (/^https?:\/\/(?:www\.)?([^/:?#]+)/i.exec(url)?.[1]?.toLowerCase() ?? null) : null);

// The host most of the product's pages share.
export const ownHostOf = (nodes: ArchNode[]): string | null => {
  const count = new Map<string, number>();
  for (const n of nodes) {
    const h = n.kind === "surface" ? hostOf(n.url) : null;
    if (h) count.set(h, (count.get(h) ?? 0) + 1);
  }
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
};
