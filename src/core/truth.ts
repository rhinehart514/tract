// Reads a repo's gtm/ folder: the product's source of truth.
// gtm.md (frontmatter), claims.md, voice.md and plays/*.md are plain files so
// people and agents can read them without the app.

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { z } from "zod";
import { CHANNELS, type Claim, type Play, type Truth } from "./types.ts";

const frontmatter = (raw: string): { data: unknown; body: string } => {
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(raw);
  if (!m) return { data: {}, body: raw };
  return { data: parse(m[1] ?? "") ?? {}, body: (m[2] ?? "").trim() };
};

const GtmSchema = z.object({
  product: z.string().regex(/^[a-z0-9-]+$/, "product must be a lowercase slug"),
  name: z.string(),
  message: z.string(),
  pillars: z.array(z.string()).max(3),
  buyer: z.string(),
  disqualifiers: z.array(z.string()).default([]),
  offer: z.string(),
  kill: z.object({ min_sends: z.number().int().positive(), min_reply_rate: z.number().min(0).max(1) }),
});

const PlaySchema = z.object({
  id: z.string(),
  name: z.string(),
  trigger: z.string(),
  cta: z.string().default(""),
  // The move this lens usually calls for. Channels are plug-ins; see src/channels.
  move: z.enum(CHANNELS).default("email"),
  // Source types are plug-ins too (src/sources); unknown types are reported when Find runs.
  sources: z.array(z.object({ type: z.string(), query: z.string() })).default([]),
});

// claims.md lines look like: - key: text (source: path-or-url)
const CLAIM_LINE = /^-\s+([a-z0-9_-]+):\s+(.+?)\s+\(source:\s*(.+?)\)\s*$/i;

export const parseClaims = (raw: string): Claim[] =>
  raw
    .split("\n")
    .map((l) => CLAIM_LINE.exec(l.trim()))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => ({ key: m[1] ?? "", text: m[2] ?? "", source: m[3] ?? "" }));

// voice.md: bullets under "## Rules" and "## Avoid"
export const parseVoice = (raw: string): { rules: string[]; avoid: string[] } => {
  const out = { rules: [] as string[], avoid: [] as string[] };
  let section: "rules" | "avoid" | null = null;
  for (const line of raw.split("\n")) {
    const h = /^##\s+(.+)$/.exec(line.trim());
    if (h) {
      const t = (h[1] ?? "").toLowerCase();
      section = t.startsWith("rule") ? "rules" : t.startsWith("avoid") ? "avoid" : null;
      continue;
    }
    const b = /^-\s+(.+)$/.exec(line.trim());
    if (b && section) out[section].push((b[1] ?? "").replace(/^"|"$/g, ""));
  }
  return out;
};

const read = (p: string): string => (existsSync(p) ? readFileSync(p, "utf8") : "");

export class TruthError extends Error {}

export const loadTruth = (repoDir: string): Truth => {
  const dir = join(repoDir, "gtm");
  const gtmPath = join(dir, "gtm.md");
  if (!existsSync(gtmPath)) throw new TruthError(`No gtm/gtm.md in ${repoDir}. Run \`gtm init\` there first.`);

  const gtmRaw = read(gtmPath);
  const parsed = GtmSchema.safeParse(frontmatter(gtmRaw).data);
  if (!parsed.success) {
    throw new TruthError(`gtm/gtm.md is invalid: ${parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
  }
  const g = parsed.data;

  const claimsRaw = read(join(dir, "claims.md"));
  const voiceRaw = read(join(dir, "voice.md"));
  const playsDir = join(dir, "plays");
  const playFiles = existsSync(playsDir) ? readdirSync(playsDir).filter((f) => f.endsWith(".md")).sort() : [];
  const playRaws = playFiles.map((f) => read(join(playsDir, f)));

  const plays: Play[] = playRaws.map((raw, i) => {
    const fm = frontmatter(raw);
    const p = PlaySchema.safeParse(fm.data);
    if (!p.success) throw new TruthError(`gtm/plays/${playFiles[i]} is invalid: ${p.error.issues[0]?.message ?? "bad frontmatter"}`);
    return { ...p.data, body: fm.body };
  });

  // The version is a hash of every truth file, so any output can record exactly what it was fed.
  const version = createHash("sha256")
    .update([gtmRaw, claimsRaw, voiceRaw, ...playRaws].join("\u0000"))
    .digest("hex")
    .slice(0, 8);

  return {
    product: g.product,
    name: g.name,
    message: g.message,
    pillars: g.pillars,
    buyer: g.buyer,
    disqualifiers: g.disqualifiers,
    offer: g.offer,
    kill: { minSends: g.kill.min_sends, minReplyRate: g.kill.min_reply_rate },
    claims: parseClaims(claimsRaw),
    voice: parseVoice(voiceRaw),
    plays,
    version,
    dir,
  };
};
