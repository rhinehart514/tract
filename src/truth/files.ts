// Reading and writing the committed gtm/ folder. Everything here is plain text a
// person can open and an agent can read without the app.
//
//   gtm/gtm.md        the offer: one promise, audiences, safety, market, kill line
//   gtm/claims.md     - id: text (source: anchor)
//   gtm/claims.lock   fingerprints of each anchor when a person last confirmed it
//   gtm/rules.yaml    strategy rules (voice.md's Avoid and Rules are read as legacy rules)
//   gtm/plays/*.md    plays

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse, stringify } from "yaml";
import { z } from "zod";
import { TruthError } from "../shared/errors.ts";
import { CHANNELS, RULE_KINDS, type Audience, type Play, type Safety, type StrategyRule } from "../core/types.ts";

const read = (p: string): string => (existsSync(p) ? readFileSync(p, "utf8") : "");

const frontmatter = (raw: string): { data: unknown; body: string } => {
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(raw);
  return m ? { data: parse(m[1] ?? "") ?? {}, body: (m[2] ?? "").trim() } : { data: {}, body: raw };
};

const OfferFile = z.object({
  product: z.string().regex(/^[a-z0-9-]+$/, "product must be a lowercase slug"),
  name: z.string(),
  // The invariant: one primary promise. A list here is a second promise.
  message: z.string({ error: "message must be one sentence: an offer has exactly one primary promise" }),
  pillars: z.array(z.string()).max(3).default([]),
  buyer: z.string(),
  audiences: z.array(z.object({ id: z.string().regex(/^[a-z0-9-]+$/), who: z.string() })).default([]),
  disqualifiers: z.array(z.string()).default([]),
  offer: z.string(),
  kill: z.object({ min_sends: z.number().int().positive(), min_reply_rate: z.number().min(0).max(1) }),
  safety: z.object({ email_per_day: z.number().int().positive().default(30), cooldown_days: z.number().int().nonnegative().default(7), hours: z.tuple([z.number().min(0).max(24), z.number().min(0).max(24)]).default([0, 24]) }).default({ email_per_day: 30, cooldown_days: 7, hours: [0, 24] }),
  market: z.array(z.url()).default([]),
});

const PlayFile = z.object({
  id: z.string(),
  name: z.string(),
  trigger: z.string(),
  cta: z.string().default(""),
  move: z.enum(CHANNELS).default("email"),
  sources: z.array(z.object({ type: z.string(), query: z.string() })).default([]),
});

const RuleFile = z.array(
  z.object({
    id: z.string(),
    scope: z.string().regex(/^(global|audience:[a-z0-9-]+|channel:[a-z]+)$/),
    kind: z.enum(RULE_KINDS),
    value: z.union([z.string(), z.number()]).transform(String),
    source: z.enum(["human", "signal"]).default("human"),
    version: z.number().int().positive().default(1),
  }),
);

export interface RawClaim {
  id: string;
  text: string;
  source: string | null;
}

export interface LockEntry {
  fingerprint: string;
  excerpt: string;
  confirmedAt: string;
}

export interface TruthFiles {
  dir: string;
  repo: string;
  product: string;
  name: string;
  message: string;
  pillars: string[];
  audiences: Audience[];
  disqualifiers: string[];
  offer: string;
  kill: { minSends: number; minReplyRate: number };
  safety: Safety;
  market: string[];
  claims: RawClaim[];
  lock: Record<string, LockEntry>;
  rules: StrategyRule[];
  plays: Play[];
  version: string;
}

// - id: text (source: anchor)    the source is optional
const CLAIM_LINE = /^-\s+([a-z0-9_.-]+):\s+(.+?)(?:\s+\(source:\s*(.+?)\))?\s*$/i;

export const parseClaims = (raw: string): RawClaim[] =>
  raw
    .split("\n")
    .map((l) => CLAIM_LINE.exec(l.trim()))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => ({ id: (m[1] ?? "").toLowerCase(), text: m[2] ?? "", source: m[3] ?? null }));

// voice.md's "## Avoid" and "## Rules" bullets, read as global rules.
const legacyVoiceRules = (raw: string): StrategyRule[] => {
  const out: StrategyRule[] = [];
  let section: "avoid" | "note" | null = null;
  for (const line of raw.split("\n")) {
    const h = /^##\s+(.+)$/.exec(line.trim());
    if (h) {
      const t = (h[1] ?? "").toLowerCase();
      section = t.startsWith("avoid") ? "avoid" : t.startsWith("rule") ? "note" : null;
      continue;
    }
    const b = /^-\s+(.+)$/.exec(line.trim());
    if (b && section) out.push({ id: `voice-${section}-${out.length + 1}`, scope: "global", kind: section, value: (b[1] ?? "").replace(/^"|"$/g, ""), source: "human", version: 1 });
  }
  return out;
};

export const readTruth = (repo: string): TruthFiles => {
  const dir = join(repo, "gtm");
  const gtmRaw = read(join(dir, "gtm.md"));
  if (!gtmRaw) throw new TruthError(`No gtm/gtm.md in ${repo}. Run \`gtm init\` there first.`);
  const parsed = OfferFile.safeParse(frontmatter(gtmRaw).data);
  if (!parsed.success) throw new TruthError(`gtm/gtm.md: ${parsed.error.issues.map((i) => `${i.path.join(".") || "file"} ${i.message}`).join("; ")}`);
  const g = parsed.data;

  const claimsRaw = read(join(dir, "claims.md"));
  const voiceRaw = read(join(dir, "voice.md"));
  const rulesRaw = read(join(dir, "rules.yaml"));
  const playsDir = join(dir, "plays");
  const playFiles = existsSync(playsDir) ? readdirSync(playsDir).filter((f) => f.endsWith(".md")).sort() : [];
  const playRaws = playFiles.map((f) => read(join(playsDir, f)));

  const plays: Play[] = playRaws.map((raw, i) => {
    const fm = frontmatter(raw);
    const p = PlayFile.safeParse(fm.data);
    if (!p.success) throw new TruthError(`gtm/plays/${playFiles[i]}: ${p.error.issues[0]?.message ?? "bad frontmatter"}`);
    return { ...p.data, body: fm.body };
  });

  const fileRules = rulesRaw ? RuleFile.safeParse(parse(rulesRaw) ?? []) : { success: true as const, data: [] };
  if (!fileRules.success) throw new TruthError(`gtm/rules.yaml: ${fileRules.error.issues[0]?.message ?? "invalid"}`);
  const rules = [...legacyVoiceRules(voiceRaw).filter((l) => !fileRules.data.some((r) => r.value === l.value && r.kind === l.kind)), ...(fileRules.data as StrategyRule[])];

  let lock: Record<string, LockEntry> = {};
  const lockRaw = read(join(dir, "claims.lock"));
  if (lockRaw) {
    try {
      lock = JSON.parse(lockRaw) as Record<string, LockEntry>;
    } catch {
      throw new TruthError("gtm/claims.lock is not valid JSON. Delete it and confirm claims again.");
    }
  }

  // The version covers everything a person writes. The lock is left out on
  // purpose: confirming a claim must not make every open signal look old.
  const version = createHash("sha256").update([gtmRaw, claimsRaw, voiceRaw, rulesRaw, ...playRaws].join("\u0000")).digest("hex").slice(0, 8);

  const audiences: Audience[] = [{ id: "default", who: g.buyer }, ...g.audiences.filter((a) => a.id !== "default")];
  return {
    dir,
    repo,
    product: g.product,
    name: g.name,
    message: g.message,
    pillars: g.pillars,
    audiences,
    disqualifiers: g.disqualifiers,
    offer: g.offer,
    kill: { minSends: g.kill.min_sends, minReplyRate: g.kill.min_reply_rate },
    safety: { emailPerDay: g.safety.email_per_day, cooldownDays: g.safety.cooldown_days, hours: g.safety.hours },
    market: g.market,
    claims: parseClaims(claimsRaw),
    lock,
    rules,
    plays,
    version,
  };
};

export const writeLock = (t: TruthFiles, lock: Record<string, LockEntry>): void => {
  const sorted = Object.fromEntries(Object.entries(lock).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(join(t.dir, "claims.lock"), `${JSON.stringify(sorted, null, 2)}\n`);
};

// Only rules from rules.yaml are written back; legacy voice rules stay in voice.md.
export const writeRules = (t: TruthFiles, rules: StrategyRule[]): void => {
  const own = rules.filter((r) => !r.id.startsWith("voice-"));
  writeFileSync(join(t.dir, "rules.yaml"), `# Strategy rules. Agents propose; only a person commits.\n${stringify(own)}`);
};

// Accepted offer changes rewrite only the named frontmatter fields of gtm.md.
export const writeOfferFields = (t: TruthFiles, fields: Partial<{ message: string; buyer: string; offer: string }>): void => {
  const path = join(t.dir, "gtm.md");
  const raw = read(path);
  const fm = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(raw);
  if (!fm) throw new TruthError("gtm/gtm.md has no frontmatter.");
  const data = (parse(fm[1] ?? "") ?? {}) as Record<string, unknown>;
  for (const [k, v] of Object.entries(fields)) if (typeof v === "string" && v.trim()) data[k] = v.trim();
  writeFileSync(path, `---\n${stringify(data)}---\n${fm[2] ? `\n${fm[2].trim()}\n` : ""}`);
};
