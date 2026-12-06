// Starting a product without hunting for a folder: Tract lists your repos from where you
// already work (the folders Claude Code has run in, your code folders), most recent first. Type
// to narrow, arrow keys to move, Enter or a click to start. Claude reads the repo, writes its
// .tract file and proposes the first board. A repo that already has a .tract file just opens.
// Without Claude Code on this computer, a repo starts blank instead.

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ErrorState } from "@/components/patterns/ErrorState";
import { IconTile, ListRow } from "@/components/patterns/ListRow";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, ApiError, type Repo, type StartState } from "@/lib/api";
import { keys } from "@/lib/queries";
import { ago } from "@/lib/utils";

const short = (dir: string): string => dir.replace(/^\/Users\/[^/]+/, "~");
type Choice = Pick<Repo, "dir" | "tract" | "product">;

// What starting a repo says: Claude reading it, a failure, or no Claude Code here (start blank).
type Problem = { kind: "none" } | { kind: "error"; message: string } | { kind: "no-runner"; dir: string };

const runProblem = (run: StartState | null): string | null => {
  if (run?.run?.status === "failed") return run.run.error;
  if (run?.run?.status === "done" && !run.product) return `Claude finished without starting it: ${run.run.step}`;
  return null;
};

function useStart(onStarted: (product: string) => void) {
  const qc = useQueryClient();
  const [problem, setProblem] = useState<Problem>({ kind: "none" });
  const [busyDir, setBusyDir] = useState<string | null>(null);
  // The repo being started. Its progress arrives as the server reports it (useLiveEvents).
  const [startDir, setStartDir] = useState<string | null>(null);
  const startQuery = useQuery({ queryKey: keys.start(startDir ?? ""), queryFn: () => api.startState(startDir ?? ""), enabled: startDir !== null });
  const run = startDir ? (startQuery.data ?? null) : null;
  const running = run?.run?.status === "running";
  // Once the product exists, open it.
  useEffect(() => {
    if (run?.product && !running) onStarted(run.product);
  }, [run, running, onStarted]);
  const go = (dir: string, work: () => Promise<void>) => {
    setBusyDir(dir);
    setProblem({ kind: "none" });
    work()
      .catch((e: unknown) => setProblem(e instanceof ApiError && e.code === "no_runner" ? { kind: "no-runner", dir } : { kind: "error", message: e instanceof Error ? e.message : String(e) }))
      .finally(() => setBusyDir(null));
  };
  const choose = (r: Choice) => {
    if (running) return;
    if (r.product) {
      onStarted(r.product);
      return;
    }
    if (r.tract) go(r.dir, () => api.register(r.dir).then((x) => onStarted(x.product)));
    else
      go(r.dir, () =>
        api.start(r.dir).then((st) => {
          const dir = st.run?.dir ?? r.dir;
          qc.setQueryData(keys.start(dir), st);
          setStartDir(dir);
        }),
      );
  };
  const blank = (dir: string) => go(dir, () => api.startBlank(dir).then((x) => onStarted(x.product)));
  const failed = runProblem(run) ?? (problem.kind === "error" ? problem.message : null);
  return { run, running, busyDir, problem, failed, choose, blank };
}

export function StartView({ first, onStarted }: { first: boolean; onStarted: (product: string) => void }) {
  const s = useStart(onStarted);
  const [other, setOther] = useState(false);
  return (
    <div className="mx-auto w-full max-w-2xl space-y-6 px-4 py-10 md:py-14">
      <div className="space-y-2">
        <p className="text-xs text-muted-foreground">{first ? "Start" : "Another product"}</p>
        <h2 className="text-2xl font-medium tracking-tight text-foreground">What are you working on?</h2>
        <p className="max-w-[65ch] text-sm leading-relaxed text-muted-foreground">Pick a repo. Claude drafts its go-to-market from the code.</p>
      </div>
      {s.running && s.run?.run && (
        <p className="flex items-center gap-2 rounded-panel bg-surface px-4 py-3 text-sm text-foreground ring-1 ring-border" aria-live="polite">
          <Loader2 className="size-4 shrink-0 animate-spin" />
          <span className="min-w-0 flex-1 truncate">
            {s.run.run.step} in {short(s.run.run.dir)}…
          </span>
          <span className="shrink-0 text-muted-foreground">a minute or two</span>
        </p>
      )}
      {s.run?.hook && <p className="text-sm text-muted-foreground">Commits are now checked against your facts.</p>}
      {s.problem.kind === "no-runner" && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-tile bg-surface p-3.5 text-sm ring-1 ring-border">
          <span className="min-w-0 flex-1 text-foreground">Claude Code isn't on this computer, so Claude can't draft it. Start with a blank board and fill it in yourself.</span>
          <Button size="sm" disabled={s.busyDir !== null} onClick={() => s.problem.kind === "no-runner" && s.blank(s.problem.dir)}>
            Start blank
          </Button>
        </div>
      )}
      {s.failed && (
        <p role="alert" className="text-sm text-destructive">
          {s.failed}
        </p>
      )}
      <section className="space-y-2">
        <div className="flex items-center justify-end px-1">
          <button type="button" onClick={() => setOther((v) => !v)} className="text-xs text-muted-foreground hover:text-foreground">
            {other ? "Back to the list" : "Somewhere else?"}
          </button>
        </div>
        <div className="overflow-hidden rounded-panel bg-background ring-1 ring-border">{other ? <OtherPath disabled={s.running} onStart={(dir) => s.choose({ dir, tract: false, product: null })} /> : <Repos busyDir={s.busyDir} disabled={s.running} onChoose={s.choose} />}</div>
      </section>
      <p className="text-sm text-muted-foreground">
        Or, in Claude Code inside the repo, type <span className="font-mono text-foreground">/mcp__tract__start</span>.
      </p>
    </div>
  );
}

function OtherPath({ disabled, onStart }: { disabled: boolean; onStart: (dir: string) => void }) {
  const [path, setPath] = useState("");
  return (
    <form
      className="flex gap-2 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        onStart(path.trim());
      }}
    >
      <Input autoFocus aria-label="The repo's folder" placeholder="/Users/you/code/your-product" value={path} onChange={(e) => setPath(e.target.value)} className="font-mono" />
      <Button type="submit" disabled={!path.trim() || disabled}>
        Start
      </Button>
    </form>
  );
}

const ACTION = (r: Repo): string => {
  if (r.product) return "Open";
  return r.tract ? "Add" : "Start";
};

// Your repos, newest first: type to filter, arrows to move, Enter to start.
function Repos({ busyDir, disabled, onChoose }: { busyDir: string | null; disabled: boolean; onChoose: (r: Repo) => void }) {
  const query = useQuery({ queryKey: keys.repos, queryFn: api.repos });
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const repos = query.data;
  if (query.error && !repos) return <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />;
  if (!repos) return <Skeleton className="m-3 h-40 rounded-tile" />;
  const t = q.trim().toLowerCase();
  const shown = repos.filter((r) => !t || r.name.toLowerCase().includes(t) || r.dir.toLowerCase().includes(t));
  const onKey = (e: React.KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    const cur = shown[at];
    if (step) {
      e.preventDefault();
      const next = Math.max(0, Math.min(shown.length - 1, at + step));
      setAt(next);
      list.current?.children[next]?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter" && cur) {
      e.preventDefault();
      onChoose(cur);
    }
  };
  return (
    <>
      <div className="border-b border-border p-2">
        <input
          autoFocus
          aria-label="Find a repo"
          aria-controls="repo-list"
          placeholder={`Find a repo · ${repos.length} here, most recent first`}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setAt(0);
          }}
          onKeyDown={onKey}
          className="h-10 w-full bg-transparent px-2 text-sm text-foreground outline-none placeholder:text-muted-foreground"
        />
      </div>
      {shown.length === 0 && <p className="px-4 py-6 text-sm text-muted-foreground">No repo matches. Use Somewhere else.</p>}
      <ul id="repo-list" ref={list} role="listbox" aria-label="Your repos" className="max-h-96 divide-y divide-border overflow-y-auto empty:hidden">
        {shown.map((r, i) => (
          <li key={r.dir} role="option" aria-selected={i === at} onMouseEnter={() => setAt(i)}>
            <ListRow
              active={i === at}
              tile={<IconTile strong={Boolean(r.product)}>{r.name.slice(0, 1).toUpperCase()}</IconTile>}
              title={r.name}
              sub={short(r.dir)}
              meta={ago(new Date(r.active).toISOString())}
              action={
                <Button size="sm" variant={i === at ? "default" : "outline"} onClick={() => onChoose(r)} disabled={disabled || busyDir === r.dir}>
                  {busyDir === r.dir && <Loader2 className="animate-spin" />}
                  {ACTION(r)} <ArrowRight />
                </Button>
              }
            />
          </li>
        ))}
      </ul>
    </>
  );
}
