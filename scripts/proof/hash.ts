// The hash of everything frozen: `node scripts/proof/hash.ts`. It's written in docs/evaluation/proof.md.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

export const FROZEN = ["objectives.ts", "series.ts", "score.ts", "fetch.ts"];
export const frozenHash = (): string => FROZEN.reduce((h, f) => h.update(`${f}\n`).update(readFileSync(new URL(f, import.meta.url))), createHash("sha256")).digest("hex");
if (import.meta.main) console.log(frozenHash());
