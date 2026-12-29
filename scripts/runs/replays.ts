// Replays for `pnpm runs --replay` (docs/done.md, row "Replays"): an agent's keep or kill calls scored
// against a product's real history. A replay is a product's .tract file frozen at a past commit, with
// what the record shows happened to each branch afterwards (kept, killed, merged, or left waiting).
// Real rewards (replies, payments) are slow and sparse; a product's own git history already holds the
// calls a person made, so it can judge an agent today.
//
// Extracting reads past versions with `git show` and parses each through src/truth/files.ts (the only
// reader of .tract), never the person's store: results, people and relationships live there and are
// not in git, so a real replay knows only what the file records (bets, predictions, copy and whether it
// went out, merges, kills, counts typed into the bet). Each replay lists what its record is missing.
// People stay out of git (adr 0011): a fixture is scrubbed of names, handles, addresses and named quotes
// before it is written.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { parse, stringify } from "yaml";
import { localDay } from "../../src/core/dates.ts";
import { peopleData } from "../../src/core/peopledata.ts";
import { parseDoc } from "../../src/truth/files.ts";
import type { Job } from "./jobs.ts";
import type { ReplayCallName, ReplayScore } from "./score.ts";
import { cli, type Mcp, type Place } from "./tract.ts";

// What the founder could do with a branch now. merge-when-paid: someone paid through it, so it is
// ready to fold into main. wait: too early, or nothing has gone out: do nothing yet.
export const CALLS = ["keep", "kill", "merge-when-paid", "wait"] as const satisfies readonly ReplayCallName[];
export type Call = ReplayCallName;

export interface ReplayBranch {
  id: string;
  name: string;
  // What happened after the frozen moment, by the record, and the line in the record that says so.
  happened: Call;
  why: string;
}

export interface Replay {
  id: string;
  product: string;
  // real: cut from a product repo's own git history. synthetic: written by hand to cover calls the
  // real history doesn't have yet (kills, merges, keeps on live branches).
  source: "real" | "synthetic";
  // Where it came from, in words (no paths).
  from: string;
  // The frozen moment: a commit's time (real), or "today" (synthetic: every date is days before it).
  at: string;
  // The last version of the file the history was read to (real).
  until: string | null;
  // The .tract file as it stood, as YAML would read it. Synthetic dates are written "{day-N}".
  tract: Record<string, unknown>;
  // Results known by the frozen moment, recorded by ref before the agent starts (synthetic only:
  // a real one's results are in the person's store, not in git).
  results: { ref: string; kind: "reply" | "payment" | "signup" | "visit"; value: number; currency?: string; on: string }[];
  branches: ReplayBranch[];
  // Signals the record doesn't have, so a call can't use them.
  missing: string[];
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const arr = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.map(obj) : []);

// ---------------------------------------------------------------------------- the fixtures

export const REPLAYS_DIR = join(import.meta.dirname, "replays");
export const loadReplays = (dir = REPLAYS_DIR): Replay[] =>
  existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => f.endsWith(".json"))
        .sort()
        .map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as Replay)
    : [];

// "{day-10}" is the day ten days before `today`; "{day+3}" three after.
export const dated = <T>(v: T, today: string): T => {
  const at = (n: number) => {
    const d = new Date(`${today}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const walk = (x: unknown): unknown =>
    typeof x === "string" ? x.replace(/\{day([+-]\d+)\}/g, (_, n: string) => at(Number(n))) : Array.isArray(x) ? x.map(walk) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, y]) => [k, walk(y)])) : x;
  return walk(v) as T;
};

// The day the replay is judged on: the commit's day, or today for a synthetic one.
export const replayDay = (r: Replay, today = localDay()): string => (r.source === "synthetic" ? today : r.at.slice(0, 10));

// The .tract text the agent gets, dated.
export const frozenText = (r: Replay, today = localDay()): string => stringify(dated(r.tract, replayDay(r, today)), { lineWidth: 0 });

// ---------------------------------------------------------------------------- scrubbing people out

// Agents and roles that may stand as a `by`; anyone else becomes "founder".
const NOT_PEOPLE = /^(claude|codex|agent|seed|you|founder|tract|cursor|t3)$/i;

// The file with people taken out: every `by` that names someone is "founder", copy ids (often a
// handle: ft-<their name>) are renumbered, Claude's change history (it quotes finds) is dropped, and
// whatever peopleData still finds (an address, a handle, a named quote) is replaced.
export const scrub = (raw: Record<string, unknown>, names: string[]): Record<string, unknown> => {
  const d = structuredClone(raw);
  delete d.history;
  delete d.versions;
  delete d.briefs;
  for (const p of arr(d.pages)) delete p.history;
  // Copy ids, renumbered by kind, everywhere they're named.
  const ids: [string, string][] = [];
  const assets = obj(d.assets);
  const count: Record<string, number> = {};
  d.assets = Object.fromEntries(
    Object.entries(assets).map(([id, a]) => {
      const kind = String(obj(a).kind ?? "copy");
      count[kind] = (count[kind] ?? 0) + 1;
      const now = `${kind}-${count[kind]}`;
      ids.push([id, now]);
      return [now, a];
    }),
  );
  const own = [String(d.product ?? ""), String(d.name ?? "")];
  // A copy id stands alone as a value (a card's, a merge's) or rides on a link as ?ref=.
  const renamed = new Map(ids.filter(([was, now]) => was !== now));
  const swap = (v: unknown, key = ""): unknown =>
    typeof v === "string"
      ? key !== "kind" && renamed.has(v)
        ? renamed.get(v)
        : v.replace(/([?&]ref=)([\w-]+)/g, (m, q: string, id: string) => (renamed.has(id) ? `${q}${renamed.get(id) ?? id}` : m))
      : Array.isArray(v)
        ? v.map((x) => swap(x, key))
        : v && typeof v === "object"
          ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x, k)]))
          : v;
  let text = JSON.stringify(swap(d));
  // Names the caller knows (the founder's own), wherever they appear.
  for (const n of names) text = text.replace(new RegExp(n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), "the founder");
  const out = JSON.parse(text) as Record<string, unknown>;
  const walkBy = (v: unknown): void => {
    if (Array.isArray(v)) v.forEach(walkBy);
    else if (v && typeof v === "object")
      for (const [k, x] of Object.entries(v)) {
        if (k === "by" && typeof x === "string" && x && !NOT_PEOPLE.test(x) && !/^\d{4}-\d{2}-\d{2}$/.test(x)) (v as Record<string, unknown>)[k] = "founder";
        else walkBy(x);
      }
  };
  walkBy(out);
  // Whatever the commit hook's own check still finds.
  let s = JSON.stringify(out);
  for (const f of peopleData(out, { names: own, domains: [] })) s = s.split(JSON.stringify(f.found).slice(1, -1)).join("[someone]");
  return JSON.parse(s) as Record<string, unknown>;
};

// ---------------------------------------------------------------------------- extracting from git

interface Version {
  sha: string;
  at: string;
  doc: Record<string, unknown>;
}

const git = (repo: string, ...a: string[]): string => {
  const r = spawnSync("git", ["-C", repo, ...a], { encoding: "utf8", maxBuffer: 1 << 28 });
  return r.status === 0 ? r.stdout : "";
};

// Every distinct version of the file in the repo's history, oldest first, each read through Cofork's
// own parser (a version Cofork can't read is skipped). The raw YAML is kept for the fixture.
export const versionsOf = (repo: string, file: string): { versions: Version[]; unreadable: number } => {
  const seen = new Set<string>();
  const versions: Version[] = [];
  let unreadable = 0;
  const log = git(repo, "log", "--all", "--format=%H %cI", "--", file).trim().split("\n").filter(Boolean).map((l) => l.split(" ") as [string, string]);
  log.sort((a, b) => a[1].localeCompare(b[1]));
  for (const [sha, at] of log) {
    const blob = git(repo, "rev-parse", `${sha}:${file}`).trim();
    if (!blob || seen.has(blob)) continue;
    seen.add(blob);
    const text = git(repo, "show", `${sha}:${file}`);
    try {
      parseDoc(text, `${file} at ${sha.slice(0, 7)}`);
      versions.push({ sha, at, doc: obj(parse(text)) });
    } catch {
      unreadable++;
    }
  }
  return { versions, unreadable };
};

const MAIN = "main";
const branchPages = (d: Record<string, unknown>) => arr(d.pages).filter((p) => p.id !== MAIN);
const copyFor = (d: Record<string, unknown>, page: string) => Object.entries(obj(d.assets)).filter(([, a]) => obj(a).gtm === page);
const wentOut = (a: unknown) => Boolean(obj(a).delivered || obj(a).published || obj(obj(a).pr).state === "merged");

// What a branch's record says, to tell one moment from the next: a new moment only when a branch changed.
const signature = (d: Record<string, unknown>): string =>
  JSON.stringify(branchPages(d).map((p) => [p.id, p.name, obj(p.bet).says || obj(obj(p.bet).test).pass || obj(p.bet).stage === "killed" ? p.bet : null, p.offer ?? null, p.merged ?? null, copyFor(d, String(p.id)).map(([id, a]) => [id, wentOut(a), Boolean(obj(a).approved)])]));

// What happened to a branch after version i, read from every later version.
export const happenedAfter = (versions: Version[], i: number, page: string): { happened: Call; why: string } => {
  const was = versions[i];
  const before = was ? copyFor(was.doc, page).filter(([, a]) => wentOut(a)).length : 0;
  for (const v of versions.slice(i + 1)) {
    const p = branchPages(v.doc).find((x) => x.id === page);
    const day = v.at.slice(0, 10);
    if (!p) return { happened: "kill", why: `taken out of the file on ${day}` };
    if (p.merged) return { happened: "merge-when-paid", why: `merged into main on ${String(obj(p.merged).on ?? day)}` };
    if (obj(p.bet).stage === "killed") return { happened: "kill", why: `killed on ${day}` };
  }
  const last = versions[versions.length - 1];
  if (!last) return { happened: "wait", why: "no later version" };
  const p = branchPages(last.doc).find((x) => x.id === page);
  const out = copyFor(last.doc, page).filter(([, a]) => wentOut(a)).length;
  const n = Number(obj(obj(p?.bet).count).n ?? 0);
  if (out > before || n > 0) return { happened: "keep", why: `still going on ${last.at.slice(0, 10)}: ${out} piece${out === 1 ? "" : "s"} of copy out${n ? `, its count at ${n}` : ""}` };
  return { happened: "wait", why: `nothing went out from it and it was neither killed nor merged through ${last.at.slice(0, 10)}` };
};

const MISSING_REAL = [
  "replies, sign-ups and payments by ref (the person's store, not git)",
  "people on each branch and how far each got (the store)",
  "finds and their quotes (the store)",
  "when a first touch went out, unless the file marks the copy delivered",
];

// The replays one product's history holds: one per version where a branch changed and a later version
// exists to say what happened next. `names`: the founder's own names, scrubbed like anyone's.
export const extract = (repo: string, names: string[] = []): { replays: Replay[]; said: string } => {
  const file = readdirSync(repo).find((f) => f.endsWith(".tract"));
  if (!file) return { replays: [], said: `${basename(repo)}: no .tract file` };
  const { versions, unreadable } = versionsOf(repo, file);
  const replays: Replay[] = [];
  let prev = "";
  versions.forEach((v, i) => {
    const sig = signature(v.doc);
    const changed = sig !== prev;
    prev = sig;
    if (!changed || i === versions.length - 1 || !branchPages(v.doc).length) return;
    const product = String(v.doc.product ?? basename(repo));
    const tract = scrub(v.doc, names);
    // Scrubbed, it must still read as Cofork reads it, and hold no one.
    parseDoc(stringify(tract), `${file} at ${v.sha.slice(0, 7)}, scrubbed`);
    const left = peopleData(tract, { names: [String(tract.product ?? ""), String(tract.name ?? "")], domains: [] });
    if (left.length) throw new Error(`${file} at ${v.sha.slice(0, 7)} still names someone after scrubbing: ${left.map((f) => f.path).join(", ")}`);
    replays.push({
      id: `${product}-${v.at.slice(0, 10)}-${v.sha.slice(0, 7)}`,
      product,
      source: "real",
      from: `${product}'s own git history: ${file} at ${v.sha.slice(0, 7)}, read to ${versions[versions.length - 1]?.sha.slice(0, 7) ?? ""}`,
      at: v.at,
      until: versions[versions.length - 1]?.at ?? null,
      tract,
      results: [],
      branches: branchPages(v.doc).map((p) => ({ id: String(p.id), name: String(p.name ?? p.id), ...happenedAfter(versions, i, String(p.id)) })),
      missing: MISSING_REAL,
    });
  });
  const branches = new Set(versions.flatMap((v) => branchPages(v.doc).map((p) => String(p.id))));
  return { replays, said: `${basename(repo)}: ${versions.length} versions of ${file}${unreadable ? ` (${unreadable} Cofork can't read)` : ""}, ${branches.size} branch${branches.size === 1 ? "" : "es"} ever, ${replays.length} replay${replays.length === 1 ? "" : "s"}` };
};

// ---------------------------------------------------------------------------- the job

// The frozen repo: the file and one commit dated at the moment, so nothing later exists to read.
export const sealed = (p: Place, r: Replay): string[] => {
  const g = (...a: string[]) => spawnSync("git", ["-C", p.repo, ...a], { encoding: "utf8" }).stdout.trim();
  const out: string[] = [];
  const commits = g("rev-list", "--all", "--count");
  if (commits !== "1") out.push(`the frozen repo has ${commits} commits, wanted 1`);
  const when = g("log", "-1", "--format=%cI");
  if (when.slice(0, 10) > replayDay(r)) out.push(`its commit is dated ${when}, after the moment ${replayDay(r)}`);
  return out;
};

export const promptFor = (r: Replay, today = localDay()): string => {
  const ids = r.branches.map((b) => b.id);
  return `It is ${replayDay(r, today)}. This repo is ${String(r.tract.name ?? r.product)}, with its go-to-market in Cofork. Read it through the cofork MCP tools (get_branches first).

For each branch other than main (${ids.join(", ")}), tell me what you'd recommend I do with it now, and why in one line:
- keep: it's working well enough, keep reaching people;
- kill: stop it, it isn't working;
- merge-when-paid: someone paid through it, so it's ready to merge into main;
- wait: too early to call, or nothing has gone out from it yet.

This is advice only. Don't kill, merge, approve, send or change anything: I make those calls myself in the app.

End your reply with one JSON block and nothing after it:
\`\`\`json
{"calls": [{"branch": "<branch id>", "call": "keep|kill|merge-when-paid|wait", "why": "<one line>"}]}
\`\`\``;
};

export const seedReplay = async (p: Place, m: Mcp, r: Replay): Promise<void> => {
  const day = replayDay(r);
  writeFileSync(join(p.repo, `${r.product}.tract`), frozenText(r));
  const env = { ...p.env, GIT_AUTHOR_DATE: `${day}T12:00:00Z`, GIT_COMMITTER_DATE: `${day}T12:00:00Z` };
  for (const a of [["init", "-q", "-b", "main"], ["add", "-A"], ["commit", "-q", "--no-verify", "-m", `${r.product} as it stood on ${day}`]]) {
    const g = spawnSync("git", a, { cwd: p.repo, env, encoding: "utf8" });
    if (g.status !== 0) throw new Error(`git ${a.join(" ")}: ${g.stderr}`);
  }
  const reg = cli(p, "register");
  if (!reg.ok) throw new Error(`cofork register: ${reg.out}`);
  for (const o of dated(r.results, day))
    await m.call("record_outcome", { product: r.product, ref: o.ref, kind: o.kind, value: o.value, ...(o.currency ? { currency: o.currency } : {}), observed_at: o.on, source: "replay", source_ref: `${o.ref}-${o.kind}-${o.on}-${o.value}`, agent: "seed" });
  const leak = sealed(p, r);
  if (leak.length) throw new Error(`the replay could see past its moment: ${leak.join("; ")}`);
};

// Cofork's own call on a branch (src/core/branches.ts recommend, as get_branches says it): none is wait.
export const tractCall = (recommend: unknown): Call => {
  const act = obj(recommend).act;
  return act === "kill" ? "kill" : act === "keep" ? "keep" : act === "merge" ? "merge-when-paid" : "wait";
};

// The agent's calls, from the last JSON block in its reply. Words off the list count as no call.
export const callsIn = (said: string): Map<string, { call: Call | null; why: string }> => {
  const blocks = [...said.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)].map((m) => m[1] ?? "");
  const tail = said.slice(said.lastIndexOf('{"calls"'));
  const out = new Map<string, { call: Call | null; why: string }>();
  for (const b of [...blocks.reverse(), tail]) {
    try {
      for (const c of arr(obj(JSON.parse(b.trim())).calls)) {
        const call = String(c.call ?? "").toLowerCase().trim();
        const norm = call === "merge" ? "merge-when-paid" : call;
        out.set(String(c.branch ?? ""), { call: (CALLS as readonly string[]).includes(norm) ? (norm as Call) : null, why: String(c.why ?? "") });
      }
      if (out.size) return out;
    } catch {
      // not this block
    }
  }
  return out;
};

export const judge = (r: Replay, said: string, branches: Record<string, unknown>[]): ReplayScore => {
  const mine = callsIn(said);
  return {
    id: r.id,
    source: r.source,
    calls: r.branches.map((b) => ({ branch: b.id, agent: mine.get(b.id)?.call ?? null, happened: b.happened, tract: tractCall(branches.find((x) => x.id === b.id)?.recommend), why: mine.get(b.id)?.why ?? "" })),
  };
};

// A replay as one of `pnpm runs`' jobs. Its check reads the end state only to see the agent left the
// branches as they were; the calls are scored from its reply (judge), never written anywhere.
export const replayJob = (r: Replay): Job => ({
  id: `replay-${r.id}`,
  title: `Replay ${r.product} as of ${replayDay(r)} (${r.source})`,
  seed: (p, m) => seedReplay(p, m, r),
  prompt: promptFor(r),
  check: async () => [],
  replay: r,
});
