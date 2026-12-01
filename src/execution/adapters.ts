// Outbound adapters: the only way anything leaves gtm, and only for an item in
// an approved batch. Claims are rendered and links carry the frame's ref.
//
//   handoff  gives a person a ready compose window or copy; they press send.
//   repo     writes the approved page or hero into the product repo's gtm/outbox/.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CHANNEL_DEFS, type Delivery, type FrameText } from "../core/channels.ts";
import { renderCitations } from "../core/claimtext.ts";
import { tagLinks } from "../core/ref.ts";
import type { Claim, Frame } from "../core/types.ts";

// The text exactly as it will reach the world.
export const outgoing = (f: Frame, claims: Claim[]): FrameText => {
  const out = (s: string) => tagLinks(renderCitations(s, claims), f.ref);
  return { to: f.to, subject: renderCitations(f.subject, claims), title: renderCitations(f.title, claims), body: out(f.body) };
};

export const handoff = (f: Frame, claims: Claim[], sourceUrl: string | null): Delivery[] => CHANNEL_DEFS[f.channel].deliveries(outgoing(f, claims), sourceUrl);

export const writeToRepo = (gtmDir: string, f: Frame, claims: Claim[]): string => {
  const t = outgoing(f, claims);
  const dir = join(gtmDir, "outbox");
  mkdirSync(dir, { recursive: true });
  const slug = (t.title || `${f.channel}-${f.ref}`).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
  const file = join(dir, `${f.channel}-${slug}.md`);
  writeFileSync(file, `<!-- gtm ${f.ref}: approved ${f.approvedAt ?? ""} -->\n# ${t.title}\n\n${t.body.trim()}\n`);
  return file;
};
