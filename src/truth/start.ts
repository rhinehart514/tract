// Starting a product: write its .tract file at the repo's root. Either blank (`tract
// init`) or from a draft an agent wrote after reading the code (`start_product`). A draft is only ever a draft: every
// fact starts unconfirmed until a person checks it, and an existing .tract file is
// never overwritten. The file is kept out of coding agents' searches (.ignore), so
// strategy doesn't crowd the code.

import { appendFileSync, chmodSync, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, isAbsolute, join } from "node:path";
import { GtmError } from "../shared/errors.ts";
import { parseAnchor, readAnchor } from "./anchors.ts";
import { writeDoc, type TractDoc } from "./files.ts";

export interface Draft {
  name: string;
  // The one sentence every page, email and listing should say.
  promise: string;
  buyer: string;
  offer: string;
  audiences: { id: string; who: string }[];
  // Each fact is tied to where it is true in the repo: path, path:12 or path#phrase.
  claims: { id: string; text: string; source: string }[];
}

export const slugOf = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-|-$/g, "") || "product";

// One line of text: no line breaks, trimmed.
const line = (s: string): string => s.replace(/\s+/g, " ").trim();

const hasTract = (dir: string): boolean => readdirSync(dir).some((f) => f.endsWith(".tract"));

// A path as a person types it: a leading ~ is their home folder. Trailing slashes go.
export const expandHome = (raw: string): string => {
  const p = raw.trim();
  const full = p === "~" ? homedir() : p.startsWith("~/") ? join(homedir(), p.slice(2)) : p;
  return full.length > 1 ? full.replace(/\/+$/, "") || "/" : full;
};

// A repo can be started when it's a real folder without a .tract file yet.
export const checkStartable = (dir: string): void => {
  if (!isAbsolute(dir)) throw new GtmError("Give the repo's full path, starting with /.", 400, "invalid");
  if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new GtmError(`No folder at ${dir}.`, 404, "no_dir");
  if (hasTract(dir)) throw new GtmError("This repo already has a .tract file. Open its board instead.", 409, "exists");
};

// Coding agents skip the file; an agent guide says where strategy lives.
const settle = (dir: string, file: string): void => {
  const ignore = join(dir, ".ignore");
  const current = existsSync(ignore) ? readFileSync(ignore, "utf8") : "";
  if (!current.split("\n").includes("*.tract")) appendFileSync(ignore, `${current && !current.endsWith("\n") ? "\n" : ""}# Go-to-market strategy: open it with Tract, not while coding.\n*.tract\n`);
  const agents = join(dir, "AGENTS.md");
  if (!existsSync(agents)) return;
  const pointer = `This product's go-to-market lives in \`${file}\`. Leave it alone while coding; change it through the tract MCP.`;
  const text = readFileSync(agents, "utf8")
    .split("\n")
    .filter((l) => !l.startsWith("GTM truth (offer, claims, rules) lives in `gtm/`"))
    .join("\n")
    .trimEnd();
  if (!text.includes(file)) writeFileSync(agents, `${text}\n\n${pointer}\n`);
};

// Run tract check before every commit, so a change that makes a fact untrue can't slip in.
// Local to this clone (git doesn't commit hooks); an existing hook keeps its own steps.
// Checks what's being committed. Without tract on PATH it says so instead of passing quietly.
const HOOK = `if command -v tract >/dev/null 2>&1; then tract check --staged || exit 1; else echo "tract isn't installed, so this commit's facts weren't checked." >&2; fi`;
const OLD_HOOK = "if command -v tract >/dev/null 2>&1; then tract check || exit 1; fi";
export const installHook = (dir: string): "added" | "already" | "no-git" => {
  const hooks = join(dir, ".git", "hooks");
  if (!existsSync(hooks) || !statSync(hooks).isDirectory()) return "no-git";
  const hook = join(hooks, "pre-commit");
  const current = existsSync(hook) ? readFileSync(hook, "utf8") : "";
  // A hook from before --staged is brought up to date in place.
  if (current.includes(OLD_HOOK)) {
    writeFileSync(hook, current.replace(OLD_HOOK, HOOK));
    return "added";
  }
  if (current.includes("tract check")) return "already";
  writeFileSync(hook, `${current ? current.trimEnd() : "#!/bin/sh"}\n\n# Tract: block commits that make a fact untrue.\n${HOOK}\n`);
  chmodSync(hook, 0o755);
  return "added";
};

// Whether this clone's commits are checked: the pre-commit hook runs tract check.
export const hookInstalled = (dir: string): boolean => {
  const hook = join(dir, ".git", "hooks", "pre-commit");
  return existsSync(hook) && readFileSync(hook, "utf8").includes("tract check");
};

const DEFAULT_RULES: TractDoc["rules"] = [
  { id: "r1", scope: "global", kind: "note", value: "Write like a person, not a company." },
  { id: "r2", scope: "global", kind: "note", value: "One ask per message." },
  { id: "r3", scope: "global", kind: "avoid", value: "I hope this finds you well" },
  { id: "r4", scope: "global", kind: "avoid", value: "just checking in" },
];

// `hook`: whether commits in this repo are now checked against the facts (false outside git).
export const startRepo = (dir: string, opts: { slug?: string; name?: string; draft?: Draft } = {}): { dir: string; slug: string; file: string; hook: boolean } => {
  checkStartable(dir);
  const d = opts.draft;
  const slug = slugOf(opts.slug ?? d?.name ?? basename(dir));
  if (d) {
    const bad = d.claims.flatMap((c) => {
      const a = parseAnchor(c.source);
      const r = a ? readAnchor(dir, a) : { found: false as const, why: "no proof" };
      return r.found ? [] : [`${c.id} (${c.source}): ${r.why}`];
    });
    if (bad.length) throw new GtmError(`These facts don't point at real code. Fix their proof (path, path:line or path#phrase that appears in the file): ${bad.join("; ")}`, 422, "anchor_missing");
  }
  const file = `${slug}.tract`;
  writeDoc(join(dir, file), {
    tract: 1,
    product: slug,
    name: d ? line(d.name) : (opts.name ?? basename(dir)),
    promise: d ? line(d.promise) : "Replace with the one thing you want every buyer to remember.",
    buyer: d ? line(d.buyer) : "Who pays, in one line: role, size, situation.",
    offer: d ? line(d.offer) : "What they get and what it costs.",
    audiences: d ? d.audiences.map((a) => ({ id: slugOf(a.id), who: line(a.who) })) : [],
    bet: { stage: "testing", says: "", primary: "", log: [] },
    facts: d ? d.claims.map((c) => ({ id: slugOf(c.id), says: line(c.text), proof: c.source.trim() })) : [],
    rules: DEFAULT_RULES,
  });
  settle(dir, file);
  const hook = installHook(dir) !== "no-git";
  return { dir, slug, file, hook };
};

// One-time move from the old gtm/ folder into a .tract file. Git keeps the old files' history.
