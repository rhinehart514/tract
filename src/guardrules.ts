// `cofork guard` (and `cofork start`): tell the agent harnesses in a repo what's the person's call, in
// each harness's own project rules, so the harness stops the agent before Cofork has to.
//
// Claude Code: .claude/settings.json, permissions.deny (src/core/guardrails.ts CLAUDE_DENY). Merged into
// what's there; a file that isn't valid JSON is left alone and said so. Codex, Cursor and the rest
// have no project rule that denies one shell command, so for them the CLI's own refusal is the rule.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CLAUDE_DENY, withClaudeDeny } from "./core/guardrails.ts";

export type GuardResult = { file: string; added: string[] } | { file: string; error: string };

export const writeClaudeGuard = (repo: string): GuardResult => {
  const dir = join(repo, ".claude");
  const file = join(dir, "settings.json");
  let had: unknown = {};
  if (existsSync(file)) {
    try {
      had = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      return { file, error: "isn't valid JSON, so Cofork left it alone" };
    }
  }
  try {
    const { settings, added } = withClaudeDeny(had);
    if (!added.length) return { file, added };
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, `${JSON.stringify(settings, null, 2)}\n`);
    return { file, added };
  } catch (e) {
    return { file, error: `${e instanceof Error ? e.message : String(e)}, so Cofork left it alone` };
  }
};

// What was written, in lines for the terminal.
export const guardLines = (r: GuardResult): string[] => {
  if ("error" in r) return [`! ${r.file} ${r.error}. To keep agents from saying yes for you, add these to its permissions.deny yourself:`, ...CLAUDE_DENY.map((d) => `    ${d}`)];
  if (!r.added.length) return [`✓ Claude Code already has rules against saying yes for you here (${r.file})`];
  return [`✓ Told Claude Code not to say yes for you here: added ${r.added.length} rules to ${r.file}`, ...r.added.map((a) => `    deny ${a}`)];
};
