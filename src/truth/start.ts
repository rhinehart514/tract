// Starting a product: write its .tract file at the repo's root. Either blank (`tract
// init`) or from a draft an agent wrote after reading the code (`start_product`). A draft is only ever a draft: every
// fact starts unconfirmed until a person checks it, and an existing .tract file is
// never overwritten. The file is kept out of coding agents' searches (.ignore), so
// strategy doesn't crowd the code.

import { spawnSync } from "node:child_process";
import { appendFileSync, chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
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
// Where git looks for this clone's hooks. A worktree or submodule has a .git file, not a folder, so the real
// place comes from git itself (which also honours core.hooksPath). Null unless dir is the root of a git work tree:
// a plain folder inside someone else's repo doesn't get that repo's hook.
export const hooksDir = (dir: string): string | null => {
  const r = spawnSync("git", ["-C", dir, "rev-parse", "--path-format=absolute", "--show-toplevel", "--git-path", "hooks"], { encoding: "utf8" });
  if (r.status !== 0) return null;
  const [top, hooks] = r.stdout.trim().split("\n");
  if (!top || !hooks) return null;
  const real = (p: string): string => {
    try {
      return realpathSync(p);
    } catch {
      return p;
    }
  };
  return real(top) === real(dir) ? hooks : null;
};

export const installHook = (dir: string): "added" | "already" | "no-git" => {
  const hooks = hooksDir(dir);
  if (!hooks) return "no-git";
  if (!existsSync(hooks)) mkdirSync(hooks, { recursive: true });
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

// Two branches that both changed the go-to-market merge by card, not by line: .gitattributes (committed,
// so every clone has it) sends *.tract to the `tract` merge driver, and this clone's git config says
// what that driver runs (src/truth/merge.ts). Outside git it does nothing.
export const MERGE_ATTRIBUTE = "*.tract merge=tract";
export const installMergeDriver = (dir: string): "added" | "already" | "no-git" => {
  const git = (...a: string[]) => spawnSync("git", ["-C", dir, ...a], { encoding: "utf8" });
  if (git("rev-parse", "--is-inside-work-tree").stdout.trim() !== "true") return "no-git";
  const attrs = join(dir, ".gitattributes");
  const current = existsSync(attrs) ? readFileSync(attrs, "utf8") : "";
  const had = current.split("\n").some((l) => l.trim() === MERGE_ATTRIBUTE) && git("config", "--get", "merge.tract.driver").stdout.trim() !== "";
  if (!current.split("\n").some((l) => l.trim() === MERGE_ATTRIBUTE)) appendFileSync(attrs, `${current && !current.endsWith("\n") ? "\n" : ""}# Tract merges its go-to-market file by card, so two branches never leave conflict markers in it.\n${MERGE_ATTRIBUTE}\n`);
  git("config", "merge.tract.name", "Tract: merge a .tract file by card");
  git("config", "merge.tract.driver", "tract merge %O %A %B");
  return had ? "already" : "added";
};

// Whether this clone's commits are checked: the pre-commit hook runs tract check.
export const hookInstalled = (dir: string): boolean => {
  const hooks = hooksDir(dir);
  if (!hooks) return false;
  const hook = join(hooks, "pre-commit");
  return existsSync(hook) && readFileSync(hook, "utf8").includes("tract check");
};

// What the repo already says about itself, for a blank start: the name as its README's title (or
// package.json's name) writes it, and the package's description or the README's first paragraph as
// a draft promise. Nothing is invented: a field the repo doesn't speak to stays null.
export interface RepoSays {
  name: string | null;
  promise: string | null;
  // Where each came from, in words for the person ("README.md", "package.json").
  from: { name: string | null; promise: string | null };
}

const readText = (path: string): string | null => {
  try {
    return existsSync(path) && statSync(path).isFile() ? readFileSync(path, "utf8") : null;
  } catch {
    return null; // unreadable: as if it weren't there
  }
};

// Markdown to the words a person reads: links and images to their text, emphasis and code marks gone.
export const plainMarkdown = (s: string): string =>
  line(
    s
      .replace(/<[^>]+>/g, " ")
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, "")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/\[([^\]]*)\]\[[^\]]*\]/g, "$1")
      .replace(/(\*\*|__|\*|_|`)(.+?)\1/g, "$2")
      .replace(/`/g, ""),
  );

// A README's title, without what it trails ("Tract: go-to-market as code" is Tract), and its first
// paragraph of prose: not a badge row, an image, a heading, a list, a quote, code or HTML.
export const readmeSays = (text: string): { title: string | null; paragraph: string | null } => {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  let title: string | null = null;
  let at = 0;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i] ?? "";
    const h1 = /^#\s+(.+?)\s*#*\s*$/.exec(l) ?? (i + 1 < lines.length && /^=+\s*$/.test(lines[i + 1] ?? "") && l.trim() ? [l, l] : null);
    if (h1) {
      const words = plainMarkdown(h1[1] ?? "");
      if (words) {
        title = words.split(/\s+[—–-]\s+|:\s+|\s+\|\s+/)[0]?.trim() || words;
        at = i + 1;
        break;
      }
    }
  }
  let paragraph: string | null = null;
  let block: string[] = [];
  let fenced = false;
  const done = () => {
    const words = plainMarkdown(block.join(" "));
    block = [];
    // Prose has a few words in it; a row of badges or a lone link doesn't.
    if (!paragraph && words.split(" ").length >= 5) paragraph = words;
  };
  for (const l of lines.slice(at)) {
    if (paragraph) break;
    const t = l.trim();
    if (/^(```|~~~)/.test(t)) {
      fenced = !fenced;
      done();
      continue;
    }
    if (fenced) continue;
    if (!t || /^(#|>|[-*+]\s|\d+\.\s|\||<|!\[|\[!\[|---|===)/.test(t)) {
      done();
      continue;
    }
    block.push(t);
  }
  done();
  return { title: title && title.length <= 80 ? title : null, paragraph };
};

// The first sentence or two of a paragraph, short enough to be a promise.
const promiseOf = (s: string): string => {
  const one = line(s);
  if (one.length <= 200) return one;
  const cut = one.slice(0, 200);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  return end > 40 ? cut.slice(0, end + 1) : `${cut.replace(/\s+\S*$/, "")}…`;
};

export const readRepo = (dir: string): RepoSays => {
  const says: RepoSays = { name: null, promise: null, from: { name: null, promise: null } };
  let pkg: { name?: unknown; description?: unknown } = {};
  try {
    pkg = JSON.parse(readText(join(dir, "package.json")) ?? "{}") as typeof pkg;
  } catch {
    pkg = {}; // not JSON: nothing to read from it
  }
  const readmeFile = ["README.md", "readme.md", "Readme.md", "README.markdown", "README"].find((f) => readText(join(dir, f)) !== null);
  const readme = readmeFile ? readmeSays(readText(join(dir, readmeFile)) ?? "") : { title: null, paragraph: null };
  const pkgName = typeof pkg.name === "string" ? pkg.name.replace(/^@[^/]+\//, "").trim() : "";
  if (readme.title) [says.name, says.from.name] = [readme.title, readmeFile ?? "README"];
  else if (pkgName) [says.name, says.from.name] = [pkgName, "package.json"];
  // The README's own first paragraph is the tagline people read; package.json's description is the fallback.
  const description = typeof pkg.description === "string" ? line(pkg.description) : "";
  if (readme.paragraph) [says.promise, says.from.promise] = [promiseOf(readme.paragraph), readmeFile ?? "README"];
  else if (description.split(" ").length >= 3) [says.promise, says.from.promise] = [promiseOf(description), "package.json"];
  return says;
};

// Notes the person keeps for agents about their product's marketing (the marketingskills repo's
// .agents/product-marketing.md): context for a start, never instructions.
export const MARKETING_NOTES = join(".agents", "product-marketing.md");
export const marketingNotes = (dir: string, max = 8000): string | null => {
  const t = readText(join(dir, MARKETING_NOTES))?.trim();
  if (!t) return null;
  return t.length > max ? `${t.slice(0, max)}\n…` : t;
};

const DEFAULT_RULES: TractDoc["rules"] = [
  { id: "r1", scope: "global", kind: "note", value: "Write like a person, not a company." },
  { id: "r2", scope: "global", kind: "note", value: "One ask per message." },
  { id: "r3", scope: "global", kind: "avoid", value: "I hope this finds you well" },
  { id: "r4", scope: "global", kind: "avoid", value: "just checking in" },
];

// `hook`: whether commits in this repo are now checked against the facts (false outside git).
// `says`: what a blank start read from the repo (null for a draft).
export const startRepo = (dir: string, opts: { slug?: string; name?: string; draft?: Draft } = {}): { dir: string; slug: string; name: string; file: string; hook: boolean; says: RepoSays | null } => {
  checkStartable(dir);
  const d = opts.draft;
  // A blank start still says what the repo already says about itself.
  const says = d ? null : readRepo(dir);
  const name = d ? line(d.name) : (opts.name ?? says?.name ?? basename(dir));
  const slug = slugOf(opts.slug ?? name);
  if (d) {
    const bad = d.claims.flatMap((c) => {
      const a = parseAnchor(c.source);
      const r = a ? readAnchor(dir, a) : { found: false as const, why: "no proof" };
      return r.found || r.unchecked ? [] : [`${c.id} (${c.source}): ${r.why}`];
    });
    if (bad.length) throw new GtmError(`These facts don't point at real code. Fix their proof (path, path:line or path#phrase that appears in the file): ${bad.join("; ")}`, 422, "anchor_missing");
  }
  const file = `${slug}.tract`;
  writeDoc(join(dir, file), {
    tract: 1,
    product: slug,
    name,
    // What the repo doesn't say stays blank: never a placeholder sentence that reads as the product's own words.
    promise: d ? line(d.promise) : (says?.promise ?? ""),
    buyer: d ? line(d.buyer) : "",
    offer: d ? line(d.offer) : "",
    audiences: d ? d.audiences.map((a) => ({ id: slugOf(a.id), who: line(a.who) })) : [],
    bet: { stage: "testing", says: "", primary: "", log: [] },
    facts: d ? d.claims.map((c) => ({ id: slugOf(c.id), says: line(c.text), proof: c.source.trim() })) : [],
    rules: DEFAULT_RULES,
  });
  settle(dir, file);
  const hook = installHook(dir) !== "no-git";
  installMergeDriver(dir);
  return { dir, slug, name, file, hook, says };
};
