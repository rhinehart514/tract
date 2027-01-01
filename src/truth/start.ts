// Starting a product: write its .tract file at the repo's root. Either blank (`tract
// init`) or from a draft an agent wrote after reading the code (`start_product`). A draft is only ever a draft: every
// fact starts unconfirmed until a person checks it, and an existing .tract file is
// never overwritten. The file is kept out of coding agents' searches (.ignore), so
// strategy doesn't crowd the code.

import { execFileSync } from "node:child_process";
import { appendFileSync, chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { templateName, templateReadme } from "../core/started.ts";
import { oneLine as line } from "../core/text.ts";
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
// Checks what's being committed, with the install that wrote the hook (another `tract` on PATH may
// be a different build with different data); after a Node upgrade, that install with the node on
// PATH; when the install is gone, whatever `tract` is on PATH; with none it says so instead of
// passing quietly.
const BIN = fileURLToPath(new URL("../../bin/tract.mjs", import.meta.url));
const sh = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`;
export const hookLine = (node = process.execPath, bin = BIN): string =>
  `if [ -x ${sh(node)} ] && [ -f ${sh(bin)} ]; then ${sh(node)} ${sh(bin)} check --staged || exit 1; elif [ -f ${sh(bin)} ] && command -v node >/dev/null 2>&1; then node ${sh(bin)} check --staged || exit 1; elif command -v tract >/dev/null 2>&1; then tract check --staged || exit 1; else echo "tract isn't installed, so this commit's facts weren't checked." >&2; fi`;
// Lines earlier versions (or another install) wrote: brought up to date in place.
const OLD_HOOKS = ["if command -v tract >/dev/null 2>&1; then tract check || exit 1; fi", `if command -v tract >/dev/null 2>&1; then tract check --staged || exit 1; else echo "tract isn't installed, so this commit's facts weren't checked." >&2; fi`];
const ours = (l: string): boolean => OLD_HOOKS.includes(l) || (l.startsWith("if [ -x ") && l.includes(" check --staged || exit 1; elif command -v tract "));
export const installHook = (dir: string): "added" | "already" | "no-git" => {
  const hooks = join(dir, ".git", "hooks");
  if (!existsSync(hooks) || !statSync(hooks).isDirectory()) return "no-git";
  const hook = join(hooks, "pre-commit");
  const current = existsSync(hook) ? readFileSync(hook, "utf8") : "";
  const line = hookLine();
  const lines = current.split("\n");
  if (lines.includes(line)) return "already";
  if (lines.some(ours)) {
    writeFileSync(hook, lines.map((l) => (ours(l) ? line : l)).join("\n"));
    return "added";
  }
  // A hook of the person's own that already runs tract check is left alone.
  if (current.includes("tract check")) return "already";
  writeFileSync(hook, `${current ? current.trimEnd() : "#!/bin/sh"}\n\n# Tract: block commits that make a fact untrue.\n${line}\n`);
  chmodSync(hook, 0o755);
  return "added";
};

// Whether this is a hosted workspace's own process, where there are no programs and no git (src/hosted/cells.ts).
export const online = (): boolean => process.env.COFORK_BOX !== undefined;
// Whether this clone's commits are checked: the pre-commit hook runs tract check.
export const hookInstalled = (dir: string): boolean => {
  const hook = join(dir, ".git", "hooks", "pre-commit");
  return existsSync(hook) && readFileSync(hook, "utf8").includes("tract check");
};

// What the repo already says about itself, for a blank start: the name as its README's title (or
// package.json's name) writes it, and the package's description or the README's first paragraph as
// a draft promise. Nothing is invented: a field the repo doesn't speak to stays null.
export interface RepoSays {
  name: string | null;
  promise: string | null;
  // A price the README states ("$4/month") and the sentence it's in, as a draft offer.
  price?: string;
  offer?: string;
  // Where each came from, in words for the person ("README.md", "package.json").
  from: { name: string | null; promise: string | null; offer?: string };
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
  let inCode = false;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i] ?? "";
    // "# Install it" inside a block of commands is a comment, not its title.
    if (/^\s*(```|~~~)/.test(l)) inCode = !inCode;
    if (inCode) continue;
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

// A price with its period ("$4/month", "$12 per seat a month", "$99/year") and the sentence that
// states it, the first one outside code. A bare "$5" could be anything, so it needs its period.
const PRICE = /\$\s?\d[\d,]*(?:\.\d{1,2})?\s*(?:\/\s*|a\s+|an\s+|per\s+)(?:month|mo|year|yr|week|seat|user|family|team)\b(?:\s*(?:\/\s*|a\s+|per\s+)(?:month|mo|year|yr|family|seat|user|team)\b)?/i;
export const readmePrice = (text: string): { price: string; sentence: string } | null => {
  let fenced = false;
  for (const l of text.replace(/\r\n?/g, "\n").split("\n")) {
    const t = l.trim();
    if (/^(```|~~~)/.test(t)) {
      fenced = !fenced;
      continue;
    }
    if (fenced || t.startsWith("#") || t.startsWith("<")) continue;
    const words = plainMarkdown(t.replace(/^([-*+]|\d+\.)\s+/, ""));
    const m = PRICE.exec(words);
    if (!m) continue;
    const sentence = words.split(/(?<=[.!?])\s+/).find((x) => PRICE.test(x)) ?? words;
    return { price: m[0].replace(/\s+/g, " ").trim(), sentence: promiseOf(sentence) };
  }
  return null;
};

// The first sentence or two of a paragraph, short enough to be a promise.
const promiseOf = (s: string): string => {
  const one = line(s);
  if (one.length <= 200) return one;
  const cut = one.slice(0, 200);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  return end > 40 ? cut.slice(0, end + 1) : `${cut.replace(/\s+\S*$/, "")}…`;
};

// The home page's <title>, when a person wrote it: not a generator's ("v0 App", "Vite + React + TS").
const pageTitle = (dir: string): string | null => {
  for (const f of ["index.html", "public/index.html"]) {
    const m = /<title>([^<]{2,80})<\/title>/i.exec(readText(join(dir, f)) ?? "");
    const t = m?.[1]?.trim();
    if (t && !templateName(t) && !/^(vite|react|v0|next(\.js)?|lovable|create)\b|\b(app|project)$/i.test(t)) return t;
  }
  return null;
};

export const readRepo = (dir: string): RepoSays => {
  const says: RepoSays = { name: null, promise: null, from: { name: null, promise: null } };
  let pkg: { name?: unknown; description?: unknown } = {};
  try {
    pkg = JSON.parse(readText(join(dir, "package.json")) ?? "{}") as typeof pkg;
  } catch {
    pkg = {}; // not JSON: nothing to read from it
  }
  // A README a generator wrote ("Welcome to your Lovable project") says nothing about the product, and
  // neither does the package name it left ("vite_react_shadcn_ts"): the page's own title comes next.
  const found = ["README.md", "readme.md", "Readme.md", "README.markdown", "README"].find((f) => readText(join(dir, f)) !== null);
  const readmeFile = found && !templateReadme(readText(join(dir, found)) ?? "") ? found : undefined;
  const readme = readmeFile ? readmeSays(readText(join(dir, readmeFile)) ?? "") : { title: null, paragraph: null };
  const raw = typeof pkg.name === "string" ? pkg.name.replace(/^@[^/]+\//, "").trim() : "";
  const pkgName = raw && !templateName(raw) ? raw : "";
  const title = pageTitle(dir);
  if (readme.title) [says.name, says.from.name] = [readme.title, readmeFile ?? "README"];
  else if (pkgName) [says.name, says.from.name] = [pkgName, "package.json"];
  else if (title) [says.name, says.from.name] = [title, "index.html"];
  const description = typeof pkg.description === "string" ? line(pkg.description) : "";
  if (description.split(" ").length >= 3) [says.promise, says.from.promise] = [promiseOf(description), "package.json"];
  else if (readme.paragraph) [says.promise, says.from.promise] = [promiseOf(readme.paragraph), readmeFile ?? "README"];
  const priced = readmeFile ? readmePrice(readText(join(dir, readmeFile)) ?? "") : null;
  // The sentence is the offer only when it says more than the price ("$4/month per family." is just the price).
  const more = priced ? priced.sentence.replace(priced.price, " ").replace(/[^\p{L}\p{N}+]+/gu, " ").trim().split(" ").filter(Boolean).length >= 3 : false;
  if (priced) Object.assign(says, { price: priced.price, ...(more ? { offer: priced.sentence } : {}), from: { ...says.from, offer: readmeFile ?? "README" } });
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
export const startRepo = (dir: string, opts: { slug?: string; name?: string; draft?: Draft; about?: string; found?: { promise: string; price: string; who: string } } = {}): { dir: string; slug: string; name: string; file: string; hook: boolean; says: RepoSays | null } => {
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
    // What the repo doesn't say stays empty: hints belong in the app's empty fields, never in the
    // file, where agents and `tract context` would read them as the product's words.
    promise: d ? line(d.promise) : line(opts.found?.promise ?? "") || (says?.promise ?? ""),
    buyer: d ? line(d.buyer) : "",
    offer: d ? line(d.offer) : opts.about ? line(opts.about) : (says?.offer ?? ""),
    ...(((p) => (p ? { price: p } : {}))(says?.price ?? line(opts.found?.price ?? ""))),
    audiences: d ? d.audiences.map((a) => ({ id: slugOf(a.id), who: line(a.who) })) : opts.found?.who ? [{ id: slugOf(opts.found.who), who: line(opts.found.who) }] : [],
    bet: { stage: "testing", says: "", primary: "", log: [] },
    facts: d ? d.claims.map((c) => ({ id: slugOf(c.id), says: line(c.text), proof: c.source.trim() })) : [],
    rules: DEFAULT_RULES,
  });
  settle(dir, file);
  const hook = installHook(dir) !== "no-git";
  return { dir, slug, name, file, hook, says };
};

// A business with no code yet: a folder of its own, under git like any other, holding only its .tract
// file and a README with its name. Never one that's there already, and never the id of a product Tract
// knows: that would take its place. TRACT_FOLDER says where they go; otherwise ~/Tract.
// `about`: what it is, in the person's own words.
export const startFolder = (name: string, taken: string[], about?: string, root = process.env.TRACT_FOLDER ?? join(homedir(), "Tract")): string => {
  const base = slugOf(name).slice(0, 50);
  let slug = base;
  for (let n = 2; taken.includes(slug) || existsSync(join(root, slug)); n++) slug = `${base}-${n}`;
  const dir = join(root, slug);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "README.md"), `# ${line(name)}\n`);
  try {
    execFileSync("git", ["init", "-q"], { cwd: dir, stdio: "ignore" });
  } catch {
    // No git here: it's still a folder, and `git init` in it later is all it takes.
  }
  startRepo(dir, { slug, name: line(name), ...(about ? { about } : {}) });
  return dir;
};
