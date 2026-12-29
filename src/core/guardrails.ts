// What only the person does, on every surface an agent can reach (docs/adr/0001): no MCP tool, CLI
// command run by an agent, API call or hand edit approves, confirms, sends, kills or merges.
//
// What this can and can't do, plainly. An agent runs as the person, in their shell, with their files.
// Nothing here is a lock it can't pick: it can unset an environment variable, write the .tract file with
// another program, or read the app's launch key from the served page. What these rules do:
//   - the CLI refuses a person-only command when it runs inside a known agent harness (harnessOf), and
//     says which command to ask the person to run, so an agent following instructions stops and asks;
//   - the harness itself is told not to run those commands or edit .tract files (claudeDeny), where the
//     harness has project rules (Claude Code's .claude/settings.json);
//   - an approval Cofork didn't record (src/truth/yeses.ts) doesn't count, so a hand-written one can't be
//     sent or published;
//   - an approval over the API from something that isn't a browser is recorded and flagged in Activity.
// Together they turn "an agent quietly said yes" into "an agent broke a rule on purpose, and it shows".
//
// Pure: no Node imports (src/core). The CLI passes process.env in.

// Environment variables a harness sets in the shells its agent runs, each confirmed in the harness's
// docs or source, or seen in a run (checked 2026-12-16). A person's own terminal sets none of them.
export const HARNESS_VARS: readonly { name: string; harness: string; source: string }[] = [
  { name: "CLAUDECODE", harness: "Claude Code", source: "set to 1 in Claude Code's Bash tool (seen in a run)" },
  { name: "CLAUDE_CODE_ENTRYPOINT", harness: "Claude Code", source: "seen in a run (cli, sdk-ts, t3-code)" },
  { name: "CLAUDE_CODE_SESSION_ID", harness: "Claude Code", source: "seen in a run; src/mcp/thread.ts reads it" },
  { name: "T3CODE_THREAD_ID", harness: "T3 Code", source: "seen in a run; src/mcp/thread.ts reads it" },
  { name: "CODEX_SANDBOX", harness: "Codex", source: "github.com/openai/codex codex-rs/core/src/spawn.rs (seatbelt on macOS)" },
  { name: "CODEX_SANDBOX_NETWORK_DISABLED", harness: "Codex", source: "github.com/openai/codex codex-rs/core/src/spawn.rs" },
  { name: "CODEX_THREAD_ID", harness: "Codex", source: "github.com/openai/codex codex-rs/core/src/exec_env.rs" },
  { name: "CURSOR_AGENT", harness: "Cursor", source: "cursor.com/docs/agent/terminal" },
  { name: "GEMINI_CLI", harness: "Gemini CLI", source: "geminicli.com/docs/tools/shell" },
  { name: "AI_AGENT", harness: "an AI agent", source: "seen in a run (claude-code_…_agent)" },
];

// The harness this process runs inside, by name, or null in the person's own terminal.
export const harnessOf = (env: Record<string, string | undefined>): string | null => HARNESS_VARS.find((v) => (env[v.name] ?? "").trim() !== "")?.harness ?? null;

// The environment without any harness's marks: what a person's own terminal looks like. Tests that
// play the person use it; an agent can do the same, which is why this isn't the only rule.
export const withoutHarness = (env: Record<string, string | undefined>): Record<string, string> =>
  Object.fromEntries(Object.entries(env).filter((e): e is [string, string] => e[1] !== undefined && !HARNESS_VARS.some((v) => v.name === e[0])));

// A person-only command: what saying yes there does, in plain words.
// `instead`: what an agent can do toward it itself.
export type PersonOnly = { what: string; instead?: string };

const plain = (args: string[]): string[] => args.filter((a) => !a.startsWith("--"));

// Whether `cofork <cmd> <args>` records a person's yes (approves, confirms, merges, resumes, shares,
// spends). Reading and listing never do.
export const personOnly = (cmd: string, args: string[]): PersonOnly | null => {
  const words = plain(args);
  if (cmd === "facts" || cmd === "claims") {
    if (words[0] === "confirm") return { what: "Confirming a fact" };
    if (words[0] === "add") return { what: "Adding a fact" };
    if (words[0] === "move") return { what: "Moving a fact's proof" };
    if (words[0] === "drop") return { what: "Dropping a fact" };
    return null;
  }
  if (cmd === "answer") return { what: "Answering what's waiting" };
  if (cmd === "key" && words.length) return { what: "Making or ending a key" };
  if (cmd === "merge") return { what: "Merging a branch into main" };
  if (cmd === "promote") return { what: args.includes("--drop") ? "Dropping what a dev build wrote" : "Putting what a dev build wrote into the real .tract file" };
  if (cmd === "communities" && words[0] === "resume") return { what: "Resuming a paused community" };
  if (cmd === "shipped" && words.length) return { what: "Saying what shipped" };
  if (cmd === "share" && (words.length || args.includes("--off"))) return { what: "Sharing people between products" };
  if (cmd === "budget" && words.length) return { what: "Setting the daily budget" };
  if (cmd === "subjects" && words[0] === "merge") return { what: "Merging two subjects" };
  // These start a paid agent run.
  if ((cmd === "change" || cmd === "changes") && args.includes("--start")) return { what: "Starting a change an agent proposed" };
  if (cmd === "change" && words.length) return { what: "Starting a paid run to change the product", instead: "You can ask for it with say (want the act code) on the cofork MCP; it waits for them." };
  if (cmd === "build" && words.length) return { what: "Starting a paid run to build what people asked for", instead: "You can ask for it with say (want the act build-ask and its theme) on the cofork MCP; it waits for them." };
  return null;
};

// One word as a shell reads it.
export const shellWord = (w: string): string => (/^[\w@%+=:,./-]+$/.test(w) ? w : `'${w.replace(/'/g, `'\\''`)}'`);

// What the CLI says when an agent runs a person-only command.
export const refusal = (p: PersonOnly, harness: string, cmd: string, args: string[]): string =>
  `${p.what} is the person's call, and this is running inside ${harness}. --yes doesn't change that. Ask the person to run it in their own terminal:\n  ${["cofork", cmd, ...args].map(shellWord).join(" ")}${p.instead ? `\n${p.instead}` : ""}`;

// Claude Code project rules (.claude/settings.json, permissions.deny): the person-only commands, and
// editing any .tract file by hand. `Edit(...)` covers every file-writing tool (Write too); a Bash rule
// matches the command as the agent writes it, so `sh -c '…'` or another path to cofork gets past it.
// Format checked against code.claude.com/docs/en/permissions, 2026-12-16.
const YES_COMMANDS = [
  "facts confirm *",
  "facts add *",
  "facts move *",
  "facts drop *",
  "claims confirm *",
  "merge *",
  "communities resume *",
  "shipped *",
  "share *",
  "budget *",
  "subjects merge *",
  "changes --start *",
  "change *",
  "build *",
];
// Both names of the command: one installed before the rename still answers to `tract`.
export const CLAUDE_DENY: readonly string[] = ["Edit(**/*.tract)", ...["cofork", "tract"].flatMap((name) => YES_COMMANDS.map((c) => `Bash(${name} ${c})`))];

// Merges Cofork's deny rules into a Claude Code settings object, keeping everything already there.
// `added`: the rules that weren't there yet. Throws on settings that aren't an object.
export const withClaudeDeny = (settings: unknown, deny: readonly string[] = CLAUDE_DENY): { settings: Record<string, unknown>; added: string[] } => {
  if (settings === null || typeof settings !== "object" || Array.isArray(settings)) throw new Error("isn't a JSON object");
  const s = settings as Record<string, unknown>;
  const perms = s.permissions ?? {};
  if (perms === null || typeof perms !== "object" || Array.isArray(perms)) throw new Error("its permissions aren't a JSON object");
  const p = perms as Record<string, unknown>;
  const had: unknown = p.deny ?? [];
  if (!Array.isArray(had)) throw new Error("its permissions.deny isn't a list");
  const list = had as unknown[];
  const added = deny.filter((d) => !list.includes(d));
  return { settings: { ...s, permissions: { ...p, deny: [...list, ...added] } }, added };
};
