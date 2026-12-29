// You across every product: the one buyer they share, where you post, and your
// voice, in ~/.tract/you.tract. Each product's .tract file says what it's betting on;
// this is what the bets have in common.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { parse, stringify } from "yaml";
import { z } from "zod";
import type { You } from "../core/types.ts";
import { TruthError } from "../shared/errors.ts";

const YouSchema = z.object({
  tract: z.literal(1).default(1),
  name: z.string().default(""),
  buyer: z.string().default(""),
  channels: z.array(z.string()).default([]),
  communities: z.array(z.string()).default([]),
  voice: z.array(z.string()).default([]),
});

export const youPath = (): string => process.env.TRACT_YOU ?? join(homedir(), ".tract", "you.tract");

export const readYou = (path = youPath()): You => {
  if (!existsSync(path)) return { name: "", buyer: "", channels: [], communities: [], voice: [] };
  const r = YouSchema.safeParse(parse(readFileSync(path, "utf8")) ?? {});
  if (!r.success) throw new TruthError(`${path}: ${r.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
  const { name, buyer, channels, communities, voice } = r.data;
  return { name, buyer, channels, communities, voice };
};

export const writeYou = (you: You, path = youPath()): You => {
  mkdirSync(dirname(path), { recursive: true });
  const clean = YouSchema.parse({ tract: 1, ...you });
  writeFileSync(path, `# You, across every product: the buyer they share, where you post, your voice. Kept by Cofork.\n${stringify(clean, { lineWidth: 0 })}`);
  return readYou(path);
};
