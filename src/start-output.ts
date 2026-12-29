// What `cofork start` says: a short result a founder understands (what it found, the app link, one next
// step with the words to paste) and a plain disclosure of what it changed. Each rule it wrote and each
// step it took stay behind --verbose. Also the awkward starts (no git, an empty folder, a read-only repo)
// that end in a plain fix, and the one place an unexpected error becomes a sentence instead of a stack.

import { spawnSync } from "node:child_process";
import { accessSync, constants, existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { templateReadme } from "./core/started.ts";
import { parseDoc } from "./truth/files.ts";
import type { Offer } from "./core/types.ts";

const README_NAMES = ["README.md", "readme.md", "Readme.md", "README.markdown", "README"];
const readIf = (path: string): string | null => {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null; // not there
  }
};

// ---------------------------------------------------------------- before it writes anything

export interface Preflight {
  // Why it can't start here, with the fix. Nothing was written.
  stop: string | null;
  // Things the person should know that don't stop it, each with the fix.
  notes: string[];
}

const gitTop = (dir: string): string | null => {
  const r = spawnSync("git", ["-C", dir, "rev-parse", "--show-toplevel"], { encoding: "utf8" });
  return r.status === 0 && r.stdout.trim() ? r.stdout.trim() : null;
};

const writable = (path: string): boolean => {
  try {
    accessSync(path, constants.W_OK);
    return true;
  } catch {
    return false;
  }
};

// Why a .tract file can't be read, in a sentence with the fix. Nothing has been written when this is said.
const unreadable = (dir: string, files: string[]): string | null => {
  if (files.length > 1) return `This folder has ${files.length} .tract files (${files.join(", ")}). Cofork keeps one per repo: move the extras out, then run cofork start again.`;
  const file = files[0];
  if (!file) return null;
  try {
    parseDoc(readFileSync(join(dir, file), "utf8"), file);
    return null;
  } catch (e) {
    const why = (e instanceof Error ? e.message : String(e)).split("\n")[0]?.replace(/^.*?\.tract:? /, "").replace(/^.*?isn't valid YAML: /, "not valid YAML: ") ?? "";
    const first = why.split("; ")[0] ?? why;
    const more = why.split("; ").length - 1;
    return `${file} can't be read (${first.replace(/[:.]$/, "")}${more > 0 ? `, and ${more} more problem${more === 1 ? "" : "s"}` : ""}). Nothing was changed. Fix that line, or move the file aside (mv ${file} ${file}.bak) and run cofork start again for a fresh one.`;
  }
};

export const preflight = (dir: string): Preflight => {
  const names = readdirSync(dir).filter((f) => f !== ".git" && f !== ".DS_Store");
  if (dir === homedir() || dir === "/") return { stop: `${dir} is not a product's repo. Open a terminal in the product's folder (cd path/to/your/product), then run cofork start.`, notes: [] };
  if (!writable(dir)) return { stop: `Cofork can't write in ${dir}: the folder is read-only. Make it writable (chmod u+w "${dir}") or start from a copy you own, then run cofork start again.`, notes: [] };
  if (!names.length) return { stop: `${dir} is empty, so there is nothing to read. Put the product's code and README here (or cd into the folder that has them), then run cofork start.`, notes: [] };
  const gitDir = join(dir, ".git");
  // The commit check lives in .git/hooks: when .git can't be written, say so before anything is written.
  if (existsSync(gitDir) && statSync(gitDir).isDirectory() && !(writable(gitDir) && (!existsSync(join(gitDir, "hooks")) || writable(join(gitDir, "hooks"))))) {
    return { stop: `Cofork can't write in ${gitDir} (it is read-only), and the commit check lives there. Make it writable (chmod -R u+w "${gitDir}"), then run cofork start again. Nothing was changed.`, notes: [] };
  }
  const bad = unreadable(dir, names.filter((f) => f.endsWith(".tract")));
  if (bad) return { stop: bad, notes: [] };
  const notes: string[] = [];
  if (!existsSync(gitDir)) {
    const top = gitTop(dir);
    if (top) notes.push(`This folder is inside the git repo at ${top}, so the commit check and sharing through git are off here. Run cofork start from ${top} to turn them on. Don't run git init here: it would nest a second repo inside yours.`);
    else notes.push("This folder isn't a git repo, so the commit check and sharing through git are off. Run `git init` and then `cofork start` again to turn them on.");
  }
  // A product already written down has its name and promise: what the repo lacks no longer matters.
  if (names.some((f) => f.endsWith(".tract"))) return { stop: null, notes };
  const readme = README_NAMES.map((n) => readIf(join(dir, n))).find((t): t is string => t !== null);
  if (readme === undefined && !existsSync(join(dir, "package.json"))) notes.push("There is no README or package.json to read, so the product is named after its folder and the promise is blank. Write both in the .tract file or ask your agent to.");
  else if (readme !== undefined) {
    const template = templateReadme(readme);
    if (template) notes.push(`The README is ${template}'s template, so Cofork ignored it. Write the promise in the .tract file or ask your agent to.`);
  }
  return { stop: null, notes };
};

// ---------------------------------------------------------------- what it changed

// The files a start can write in the repo, and the clone's own git setting for the merge rule.
const WATCHED = [".mcp.json", ".gitattributes", ".claude/settings.json", ".ignore", "AGENTS.md", ".git/hooks/pre-commit"];

export interface Snapshot {
  files: Map<string, string | null>;
  mergeRule: string;
}

const mergeRuleOf = (dir: string): string => (existsSync(join(dir, ".git")) ? (spawnSync("git", ["-C", dir, "config", "--local", "merge.tract.driver"], { encoding: "utf8" }).stdout ?? "").trim() : "");

export const snapshotRepo = (dir: string): Snapshot => {
  const tracts = readdirSync(dir).filter((f) => f.endsWith(".tract"));
  return { files: new Map([...tracts, ...WATCHED].map((f) => [f, readIf(join(dir, f))])), mergeRule: mergeRuleOf(dir) };
};

// What changed since the snapshot, as phrases for one line: "pagewatch.tract (new)".
export const repoChanges = (dir: string, before: Snapshot, o: { denyRules?: number } = {}): string[] => {
  const now = snapshotRepo(dir);
  const changes: string[] = [];
  for (const [file, text] of now.files) {
    const was = before.files.get(file) ?? null;
    if (text === null || text === was) continue;
    const extra = file === ".claude/settings.json" && o.denyRules ? `, ${o.denyRules} deny rules: agents can't confirm facts, merge, or edit the .tract file` : "";
    changes.push(`${file} (${was === null ? "new" : "edited"}${extra})`);
  }
  if (now.mergeRule && !before.mergeRule) changes.push("git merge rule (this clone's config)");
  return changes;
};

// ---------------------------------------------------------------- what it says

// The digest line start gets from src/digest.ts, as a machine change (or the warning it is).
export const digestChange = (line: string | null): { change: string | null; warning: string | null } => {
  if (!line) return { change: null, warning: null };
  if (line.startsWith("!")) return { change: null, warning: line };
  // Nothing changed, but it says so, and how to turn it on.
  if (line.includes("left off")) return { change: null, warning: line };
  return { change: "morning digest turned on, 8:30 each day (cofork digest --off stops it)", warning: null };
};

export interface Report {
  offer: Pick<Offer, "name" | "primaryPromise" | "offer" | "price" | "audiences" | "claims">;
  link: string;
  inRepo: string[];
  onMachine: string[];
  notes: string[];
}

export const foundLines = (r: Report): string[] => {
  const o = r.offer;
  const facts = o.claims.length ? `${o.claims.length} tied to code, ${o.claims.filter((c) => c.status === "verified").length} confirmed by you` : "none yet";
  const sells = [o.offer, o.price && !o.offer.includes(o.price) ? o.price : ""].filter(Boolean).join(" · ");
  const rows: [string, string][] = [
    ["Promise", o.primaryPromise || "not written yet"],
    ["Buyer", o.audiences[0]?.who || "not written yet"],
    ["Offer", sells || "not written yet"],
    ["Facts", facts],
    ["App", r.link],
  ];
  return [`${o.name} is set up.`, ...rows.map(([k, v]) => `  ${k.padEnd(9)}${v}`)];
};

export const changedLines = (r: Report): string[] => [
  r.inRepo.length ? `Changed in this repo: ${r.inRepo.join(", ")}.` : "Nothing changed in this repo.",
  ...(r.onMachine.length ? [`Changed on this machine: ${r.onMachine.join("; ")}.`] : []),
  ...r.notes.map((n) => `Note: ${n}`),
];

// The one next step, for the person's situation.
export interface Situation {
  // Claude drafted the board in this run: the person's step is the board.
  drafted: boolean;
  // The product's facts, and how many still wait for the person's yes.
  facts: { all: number; waiting: number };
  // Claude is drafting it right now (another run started it): wait, then the board.
  drafting?: boolean;
  // Claude Code is installed (so the step is to open it, not to install it).
  claude: boolean;
  // Codex: null when it isn't installed, else whether it has the cofork MCP.
  codex: boolean | null;
  // The repo gives Claude Code the cofork MCP itself (.mcp.json), so no `cofork setup` is needed there.
  repoMcp: boolean;
}

export const nextStep = (s: Situation): string[] => {
  if (s.drafted && !s.facts.waiting) return [`Next: open the app and take the first thing under "Waiting on you".${s.facts.all ? "" : " No fact is written yet: ask your agent for what the code proves."}`];
  if (s.drafted) return ["Next: open the app, read each fact beside its proof in your code, and confirm the ones that are true. Nothing counts until you do."];
  if (s.drafting) return ["Next: Claude is still drafting. Open the app in a few minutes: what it drafted waits there for you to keep or undo."];
  if (s.codex !== null) {
    return [`Next: ${s.codex ? "paste this into Codex" : "run `cofork setup` (it adds Cofork to Codex), then paste this into Codex"}, in this folder:`, "  Set up Cofork for this product: call get_checks with started: true on the cofork MCP, and do what it says is missing."];
  }
  const open = `open it in this folder and paste:`;
  return [s.claude ? `Next: ${s.repoMcp ? "" : "run `cofork setup`, "}open Claude Code in this folder and paste:` : `Next: install Claude Code (claude.com/claude-code), ${s.repoMcp ? "" : "run `cofork setup`, "}${open}`, "  /mcp__cofork__start"];
};

// ---------------------------------------------------------------- an error as a sentence

const ERRNO: Record<string, string> = {
  EACCES: "permission denied",
  EPERM: "permission denied",
  EROFS: "the folder is read-only",
  ENOSPC: "the disk is full",
};

// The sentence for a file error with a known fix, or null.
export const errnoSentence = (e: unknown): string | null => {
  if (e && typeof e === "object" && "code" in e && typeof e.code === "string" && e.code in ERRNO) {
    const path = "path" in e && typeof e.path === "string" ? e.path : "a file";
    return `Cofork couldn't write ${path}: ${ERRNO[e.code]}. Fix that (for a read-only folder: chmod u+w), then run the command again.`;
  }
  return null;
};

// The sentence for an error nobody planned for.
export const plainError = (e: unknown): string => {
  const known = errnoSentence(e);
  if (known) return known;
  const message = e instanceof Error ? e.message : String(e);
  return `${message.split("\n")[0]}\nThat one is Cofork's bug, not yours. TRACT_DEBUG=1 prints the trace to send us.`;
};
