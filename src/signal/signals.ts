// Signals: things observed in the world, with evidence, each in one product.

import type { EvidenceKind } from "../core/evidence.ts";
import type { Signal, SignalKind } from "../core/types.ts";
import { json, num, numOrNull, str, strOrNull, type Row } from "../shared/sql.ts";
import type { EntityInput } from "./entities.ts";

export interface SignalInput {
  product: string;
  kind?: SignalKind;
  title: string;
  evidence?: string;
  whyNow?: string;
  sourceName?: string;
  sourceUrl?: string;
  play?: string;
  strength?: number;
  observedAt?: string;
  themes?: string[];
  entity?: EntityInput;
}

export const toSignal = (r: Row): Signal => ({
  id: num(r.id),
  product: str(r.product),
  kind: str(r.kind) as SignalKind,
  title: str(r.title),
  evidence: str(r.evidence),
  whyNow: str(r.why_now),
  sourceName: str(r.source_name),
  sourceUrl: strOrNull(r.source_url),
  play: strOrNull(r.play),
  strength: num(r.strength),
  observedAt: str(r.observed_at),
  themes: json<string[]>(r.themes, []),
  entityId: numOrNull(r.entity_id),
  status: str(r.status) as Signal["status"],
  truthVersion: str(r.truth_version),
  createdAt: str(r.created_at),
  evidenceId: numOrNull(r.evidence_id),
  untrusted: true,
});

// What kind of evidence a signal's words are.
export const evidenceKindOf = (kind: SignalKind | undefined, sourceUrl?: string): EvidenceKind => {
  if (kind === "surface") return "page";
  if (kind === "person" || kind === "inbound" || kind === "community") return sourceUrl && /\/\/(?:www\.)?(?:x\.com|twitter\.com|bsky\.app|news\.ycombinator\.com|reddit\.com|linkedin\.com|threads\.net|mastodon\.)/i.test(sourceUrl) ? "post" : "quote";
  return "other";
};

export const cleanThemes = (t: string[] = []): string[] => [...new Set(t.map((x) => x.trim().toLowerCase()).filter(Boolean))].slice(0, 6);
export const clamp = (v: number | undefined, d: number): number => Math.max(0, Math.min(100, Math.round(v ?? d)));
