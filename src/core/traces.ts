// Traces: the path an agent walked through Cofork's tools in one run, in order. A step is one tool
// call: which tool, when, how long, whether it worked (or its error's code), and the names of the
// arguments it was given, never their values, because values can hold people's words. Everything
// here is worked out from those steps; nothing leaves the machine.

export interface TraceStep {
  tool: string;
  at: string;
  ms: number;
  // null when the call worked; otherwise the error's code ("invalid_args", "not_found", "error").
  error: string | null;
  args: string[];
}

export interface TraceRun {
  // The run's id, or "" for calls made outside any run.
  run: string;
  product: string;
  // What the run was for: begin_run's words from the agent, or what the person asked in the app.
  job: string;
  harness: string;
  thread: string;
  branch: string;
  startedAt: string;
  lastAt: string;
  // Time spent inside tools, added up.
  ms: number;
  steps: TraceStep[];
}

export interface TraceSummary {
  runs: number;
  steps: number;
  errors: number;
  // The most common paths: two and three tools called one after another, with how often.
  pairs: { path: string[]; n: number }[];
  triples: { path: string[]; n: number }[];
  // Tools no run used.
  unused: string[];
}

// A run's steps as a short path: repeats fold into "×3", errors are marked.
// get_branches → get_checks ×3 → propose_claim_change ✗ not_found
export const compressPath = (steps: TraceStep[]): string => {
  const parts: { tool: string; error: string | null; n: number }[] = [];
  for (const s of steps) {
    const last = parts.at(-1);
    if (last && last.tool === s.tool && last.error === s.error) last.n += 1;
    else parts.push({ tool: s.tool, error: s.error, n: 1 });
  }
  return parts.map((p) => `${p.tool}${p.n > 1 ? ` ×${p.n}` : ""}${p.error ? ` ✗ ${p.error}` : ""}`).join(" → ");
};

// How long, in words a person reads at a glance: 840ms, 4.2s, 3m 10s.
export const duration = (ms: number): string => {
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const m = Math.floor(ms / 60_000);
  return `${m}m ${Math.round((ms % 60_000) / 1000)}s`;
};

const top = (counts: Map<string, number>, limit: number): { path: string[]; n: number }[] =>
  [...counts]
    .filter(([, n]) => n > 1)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([k, n]) => ({ path: k.split(" "), n }));

// Across runs: the paths agents take most, and the tools none of them reached for. A path counts
// once per place it appears; a tool called twice in a row is one step of the path, so a retry loop
// doesn't drown out the rest. Only paths seen more than once are listed.
export const summarize = (runs: TraceRun[], tools: string[], limit = 5): TraceSummary => {
  const pairs = new Map<string, number>();
  const triples = new Map<string, number>();
  const used = new Set<string>();
  let steps = 0;
  let errors = 0;
  for (const r of runs) {
    const path: string[] = [];
    for (const s of r.steps) {
      used.add(s.tool);
      steps += 1;
      if (s.error) errors += 1;
      if (path.at(-1) !== s.tool) path.push(s.tool);
    }
    for (let i = 0; i + 1 < path.length; i++) {
      const k = `${path[i]} ${path[i + 1]}`;
      pairs.set(k, (pairs.get(k) ?? 0) + 1);
    }
    for (let i = 0; i + 2 < path.length; i++) {
      const k = `${path[i]} ${path[i + 1]} ${path[i + 2]}`;
      triples.set(k, (triples.get(k) ?? 0) + 1);
    }
  }
  return { runs: runs.length, steps, errors, pairs: top(pairs, limit), triples: top(triples, limit), unused: tools.filter((t) => !used.has(t)).sort() };
};
