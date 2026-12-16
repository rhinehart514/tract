// Desire paths: what agents did through Tract's tools that no one tool supports, read from their
// traces (src/core/traces.ts). A weekly read names one and proposes paving it. Nothing here changes
// anything: it proposes, and a person or an agent in a run decides. Pure: the CLI, `tract mcp` and the
// digest share it, and its tests need no store.
//
// What counts as a desire path, each with how often it was seen and in which runs:
// - the long way: the same three or more tools, one after another, in several runs: a job done in
//   steps that one call (or one argument) could do;
// - a misfit: one tool failing the same way again and again (arguments it doesn't take, things that
//   aren't there): a tool agents reach for that doesn't fit how they reach;
// - a workaround: a tool called right after another failed, in several runs: the way around it;
// - leaned on: one tool called many times in one run (calls that worked), in several runs: a job it
//   does one at a time;
// - unfinished: runs that stopped after the same tool without finishing (a failed last call, or a
//   scored job whose check failed).

import type { TraceRun, TraceStep } from "./traces.ts";

export type PathKind = "long_way" | "misfit" | "workaround" | "leaned_on" | "unfinished";

export interface DesirePath {
  kind: PathKind;
  // The tools it's about, in the order agents called them.
  tools: string[];
  // What agents were doing, in plain words.
  doing: string;
  // How many times it was seen (calls, errors or sequences) and in how many runs.
  n: number;
  runs: number;
  // Evidence: the runs it was seen in (ids, or the scored job), and a path or two as agents walked them.
  seenIn: string[];
  paths: string[];
  // The paving, in plain words: a new argument, a description fix, a merged step.
  pave: string;
  // How to prove the paving helped: the `pnpm runs` jobs to run again and what should move.
  check: string;
  // How strongly the traces point at it; the read is ranked by it.
  score: number;
}

export interface PathsRead {
  since: string | null;
  runs: number;
  steps: number;
  candidates: DesirePath[];
  // The one to propose this week: the strongest seen in at least two runs, or null.
  pick: DesirePath | null;
  // Tools no run reached for (said only once there are enough runs to mean something).
  unused: string[];
}

// A run as the read takes it: a trace, and when it came from `pnpm runs`, the job and whether its check passed.
export type PathRun = TraceRun & { scoredJob?: string; finished?: boolean };

// The steps Tract's own instructions ask for in every run (begin, end, look at what's in flight) and
// the reads of the traces themselves: the paved road, not a desire path.
const ROAD = new Set(["begin_run", "end_run", "get_in_flight", "show_working", "get_traces", "get_desire_paths"]);
// How many times one tool in one run counts as leaning on it.
export const LEAN = 4;
// Below this many runs, a tool nobody used says nothing.
const UNUSED_AFTER = 5;

const isRead = (t: string) => /^(get|list)_/.test(t);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const seq = (tools: string[]) => tools.join(" → ");
const andList = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1) ?? ""}`);
const label = (r: PathRun): string => {
  const id = r.run || "outside any run";
  return r.scoredJob ? `${id} (${r.scoredJob})` : id;
};

// The `pnpm runs` jobs these runs were, when they came from scored runs: the check reruns just those.
const jobsOf = (rs: PathRun[]): string[] => [...new Set(rs.map((r) => r.scoredJob?.split(" ").at(-1) ?? "").filter(Boolean))].sort();
const rerun = (rs: PathRun[], what: string, compare: string): string => {
  const jobs = jobsOf(rs);
  return `pnpm runs${jobs.length ? ` --job ${jobs.join(",")}` : ""} --compare ${compare}: ${what}, and every job still finishes.`;
};

// get_checks after a batch of changes is asked for too: part of the road when reading the long way.
const PRESCRIBED = new Set([...ROAD, "get_checks"]);

// A run's path without the paved road, repeats folded: the order agents reached for tools.
const walk = (steps: TraceStep[]): string[] => {
  const out: string[] = [];
  for (const s of steps) if (!PRESCRIBED.has(s.tool) && out.at(-1) !== s.tool) out.push(s.tool);
  return out;
};

const short = (steps: TraceStep[]): string => {
  const parts: string[] = [];
  let last = "";
  let n = 0;
  const flush = () => {
    if (last) parts.push(n > 1 ? `${last} ×${n}` : last);
  };
  for (const s of steps) {
    const t = `${s.tool}${s.error ? ` ✗ ${s.error}` : ""}`;
    if (t === last) n += 1;
    else {
      flush();
      last = t;
      n = 1;
    }
  }
  flush();
  const text = parts.join(" → ");
  return text.length > 160 ? `${text.slice(0, 157)}…` : text;
};

interface Seen {
  runs: Map<string, PathRun>;
  n: number;
}
const tally = (m: Map<string, Seen>, key: string, r: PathRun, by = 1) => {
  const s = m.get(key) ?? { runs: new Map(), n: 0 };
  s.runs.set(r.run || `~${r.startedAt}`, r);
  s.n += by;
  m.set(key, s);
};

// The read. `tools`: every tool's name, with the names of the arguments it takes when known (an
// argument an agent passed that isn't one of them is a guess the paving can name). `since`: only runs
// active since then. `compare`: the scored run the check compares against.
export const desirePaths = (all: PathRun[], tools: { name: string; args?: string[] }[], o: { since?: string | null; compare?: string } = {}): PathsRead => {
  const since = o.since ?? null;
  const runs = all.filter((r) => r.steps.length && (!since || (r.lastAt || r.startedAt) >= since));
  const compare = o.compare ?? "runs/<the latest>.json";
  const argsOf = new Map(tools.filter((t) => t.args).map((t) => [t.name, new Set(t.args)]));
  const out: DesirePath[] = [];
  const evidence = (s: Seen) => {
    const rs = [...s.runs.values()];
    return { rs, seenIn: rs.slice(0, 6).map(label), paths: rs.slice(0, 2).map((r) => short(r.steps)) };
  };

  // ---- the long way: the same three to five tools in a row, in several runs.
  const grams = new Map<string, Seen>();
  for (const r of runs) {
    const w = walk(r.steps);
    const mine = new Set<string>();
    for (let len = 3; len <= 5; len++)
      for (let i = 0; i + len <= w.length; i++) {
        const g = w.slice(i, i + len);
        // A loop (a tool coming back in the same stretch) is a retry, not a job.
        if (new Set(g).size === g.length) mine.add(g.join(" "));
      }
    for (const g of mine) tally(grams, g, r);
  }
  const repeated = [...grams].filter(([, s]) => s.runs.size >= 2);
  // Only the longest stretch seen in as many runs: a part of it says nothing more.
  const maximal = repeated.filter(([g, s]) => !repeated.some(([h, t]) => h !== g && h.length > g.length && ` ${h} `.includes(` ${g} `) && t.runs.size >= s.runs.size));
  for (const [g, s] of maximal) {
    const ts = g.split(" ");
    const { rs, seenIn, paths } = evidence(s);
    const last = ts.at(-1) ?? "";
    const before = ts.slice(0, -1);
    const lookups = before.filter(isRead);
    out.push({
      kind: "long_way",
      tools: ts,
      doing: `In ${s.runs.size} of ${plural(runs.length, "run")} agents called ${seq(ts)}, one after another.`,
      n: s.n,
      runs: s.runs.size,
      seenIn,
      paths,
      pave: ts.every(isRead)
        ? `A merged read: let ${ts[0]} return what ${andList(ts.slice(1))} return too (an \`include\` argument), so the job starts with one call instead of ${ts.length}.`
        : !isRead(last) && lookups.length === before.length
          ? `A merged step: let ${last} look up what ${andList(lookups)} ${lookups.length === 1 ? "gives" : "give"} it, so agents call it directly instead of walking ${ts.length} tools to it.`
          : `A merged step: one call that does ${andList(ts)} for this job, or ${ts.find((t) => !isRead(t)) ?? last}'s answer says the next step, so agents don't walk ${ts.length} tools for it.`,
      check: rerun(rs, `Tract calls per job fall by about ${ts.length - 1} on those jobs`, compare),
      score: s.runs.size * (ts.length - 1) * 1.5,
    });
  }

  // ---- misfits: one tool failing the same way, and the arguments agents guessed.
  const fails = new Map<string, Seen>();
  const guessedBy = new Map<string, Set<string>>();
  const okArgs = new Map<string, Set<string>>();
  for (const r of runs)
    for (const s of r.steps) {
      if (!s.error) {
        const k = okArgs.get(s.tool) ?? new Set<string>();
        for (const a of s.args) k.add(a);
        okArgs.set(s.tool, k);
      }
    }
  for (const r of runs)
    for (const s of r.steps) {
      if (!s.error || ROAD.has(s.tool)) continue;
      const key = `${s.tool} ${s.error}`;
      tally(fails, key, r);
      const guessed = guessedBy.get(key) ?? new Set<string>();
      guessedBy.set(key, guessed);
      const known = argsOf.get(s.tool) ?? okArgs.get(s.tool);
      if (known) for (const a of s.args) if (!known.has(a)) guessed.add(a);
    }
  for (const [key, s] of fails) {
    if (s.n < 2) continue;
    const [tool = "", code = ""] = key.split(" ");
    const { rs, seenIn, paths } = evidence(s);
    const guessed = [...(guessedBy.get(key) ?? [])].sort();
    const missing = code === "not_found" || /^(no|unknown)_/.test(code);
    const how = code === "invalid_args" ? "with arguments it doesn't take" : missing ? `for something that isn't there${code === "not_found" ? "" : ` (${code})`}` : `and it failed (${code})`;
    out.push({
      kind: "misfit",
      tools: [tool],
      doing: `Agents called ${tool} ${how} ${plural(s.n, "time")} in ${plural(s.runs.size, "run")}${guessed.length ? `, passing ${guessed.map((g) => `\`${g}\``).join(", ")}` : ""}.`,
      n: s.n,
      runs: s.runs.size,
      seenIn,
      paths,
      pave:
        code === "invalid_args"
          ? guessed.length
            ? `A new argument or a description fix: ${tool} takes ${guessed.map((g) => `\`${g}\``).join(", ")} as another name for the argument agents meant, or its description says which argument to use instead.`
            : `A description fix: ${tool}'s description says what each argument takes, with an example call, since agents got its arguments wrong ${plural(s.n, "time")}.`
          : missing
            ? `A description fix: ${tool} says where its ids come from, takes a name as well as an id, and its error lists the closest matches.`
            : `Read ${tool}'s failures (tract traces --run <id>) and make its error say what to do next.`,
      check: rerun(rs, `MCP errors on ${tool} fall to 0`, compare),
      score: s.n * 2 + s.runs.size,
    });
  }

  // ---- workarounds: a tool called right after another failed.
  const arounds = new Map<string, Seen>();
  for (const r of runs)
    for (let i = 0; i + 1 < r.steps.length; i++) {
      const a = r.steps[i];
      const b = r.steps[i + 1];
      if (!a?.error || !b || b.error || b.tool === a.tool || ROAD.has(b.tool)) continue;
      tally(arounds, `${a.tool} ${b.tool}`, r);
    }
  for (const [key, s] of arounds) {
    if (s.runs.size < 2) continue;
    const [a = "", b = ""] = key.split(" ");
    const { rs, seenIn, paths } = evidence(s);
    out.push({
      kind: "workaround",
      tools: [a, b],
      doing: `When ${a} failed, agents turned to ${b} instead, in ${plural(s.runs.size, "run")}.`,
      n: s.n,
      runs: s.runs.size,
      seenIn,
      paths,
      pave: `A description fix: ${a}'s error says to use ${b} in that case, or ${a} does what agents went to ${b} for.`,
      check: rerun(rs, `MCP errors on ${a} fall and ${b} is called first when it's the right tool`, compare),
      score: s.runs.size * 3,
    });
  }

  // ---- leaned on: one tool called many times in one run.
  const leaned = new Map<string, Seen>();
  for (const r of runs) {
    const per = new Map<string, number>();
    // Calls that worked: failed ones are a misfit's, not a job done one at a time.
    for (const s of r.steps) if (!ROAD.has(s.tool) && !s.error) per.set(s.tool, (per.get(s.tool) ?? 0) + 1);
    for (const [t, n] of per) if (n >= LEAN) tally(leaned, t, r, n);
  }
  for (const [tool, s] of leaned) {
    if (s.runs.size < 2) continue;
    const { rs, seenIn, paths } = evidence(s);
    const each = Math.round(s.n / s.runs.size);
    out.push({
      kind: "leaned_on",
      tools: [tool],
      doing: `Agents called ${tool} about ${each} times a run, in ${plural(s.runs.size, "run")}: a job it does one at a time.`,
      n: s.n,
      runs: s.runs.size,
      seenIn,
      paths,
      pave: isRead(tool) ? `A new argument: ${tool} takes a list (or none, for all of them), so one call answers what agents now ask ${each} times.` : `A new argument: ${tool} takes several at once, so one call does what agents now do in ${each}.`,
      check: rerun(rs, `calls to ${tool} fall from about ${each} a job to 1 or 2`, compare),
      score: s.runs.size * 2 + s.n / 5,
    });
  }

  // ---- unfinished: runs that stopped after the same tool without finishing.
  const stopped = new Map<string, Seen>();
  for (const r of runs) {
    const steps = r.steps.filter((s) => !ROAD.has(s.tool));
    const last = steps.at(-1);
    if (!last) continue;
    if (r.finished === false || last.error) tally(stopped, last.tool, r);
  }
  for (const [tool, s] of stopped) {
    if (s.runs.size < 2) continue;
    const { rs, seenIn, paths } = evidence(s);
    // Runs that only stopped on a failed call of a misfit say nothing the misfit doesn't.
    if (!rs.some((r) => r.finished === false) && out.some((c) => c.kind === "misfit" && c.tools[0] === tool)) continue;
    out.push({
      kind: "unfinished",
      tools: [tool],
      doing: `${plural(s.runs.size, "run")} stopped after ${tool} without finishing ${rs.some((r) => r.finished === false) ? "the job" : "(its last call failed)"}.`,
      n: s.n,
      runs: s.runs.size,
      seenIn,
      paths,
      pave: `A description fix: ${tool}'s answer says the next step (the tool to call, or what's still missing), so agents don't stop at it.`,
      check: rerun(rs, `those jobs finish`, compare),
      score: s.runs.size * 3,
    });
  }

  const order: PathKind[] = ["misfit", "workaround", "unfinished", "long_way", "leaned_on"];
  out.sort((a, b) => b.score - a.score || order.indexOf(a.kind) - order.indexOf(b.kind) || a.tools.join().localeCompare(b.tools.join()));
  const used = new Set(runs.flatMap((r) => r.steps.map((s) => s.tool)));
  return {
    since,
    runs: runs.length,
    steps: runs.reduce((a, r) => a + r.steps.length, 0),
    candidates: out,
    pick: out.find((p) => p.runs >= 2) ?? null,
    unused: runs.length >= UNUSED_AFTER ? tools.map((t) => t.name).filter((t) => !used.has(t) && !ROAD.has(t)).sort() : [],
  };
};

// The pick in one line, for the digest: "Desire path: agents called … (4 runs). tract paths says how to pave it."
export const pathsLine = (r: PathsRead): string | null => (r.pick ? `Desire path this week: ${r.pick.doing.replace(/\.$/, "")}. tract paths proposes how to pave it.` : null);
