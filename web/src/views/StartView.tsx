// Starting a product without hunting for a folder: Tract lists your repos from where
// you already work (the folders Claude Code has run in, your code folders), most recent
// first. Type to narrow, arrow keys to move, Enter or a click to start. Claude reads the
// repo, writes its .tract file and proposes the first board; nothing is confirmed until
// you check it. A repo that already has a .tract file just opens. After Caliper UI's
// command palette (21st.dev): one list, the highlight follows the keys.

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Loader2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ErrorState } from "@/components/patterns/ErrorState";
import { Frame } from "@/components/patterns/Frame";
import { IconTile, ListRow } from "@/components/patterns/ListRow";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, type Repo } from "@/lib/api";
import { keys } from "@/lib/queries";
import { cn } from "@/lib/utils";

const since = (ms: number): string => {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 60) return `${Math.max(1, m)}m`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h}h` : `${Math.round(h / 24)}d`;
};
const short = (dir: string): string => dir.replace(/^\/Users\/[^/]+/, "~");

export function StartView({ first, onStarted }: { first: boolean; onStarted: (product: string) => void }) {
  const qc = useQueryClient();
  const reposQuery = useQuery({ queryKey: keys.repos, queryFn: api.repos });
  const repos = reposQuery.data ?? null;
  const [failure, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  // The repo being started. Its progress arrives as the server reports it (useLiveEvents).
  const [startDir, setStartDir] = useState<string | null>(null);
  const startQuery = useQuery({ queryKey: keys.start(startDir ?? ""), queryFn: () => api.startState(startDir ?? ""), enabled: startDir !== null });
  const run = startDir ? (startQuery.data ?? null) : null;
  const [busyDir, setBusyDir] = useState<string | null>(null);
  const [other, setOther] = useState(false);
  const [path, setPath] = useState("");
  const list = useRef<HTMLUListElement>(null);
  const error = failure ?? reposQuery.error?.message ?? startQuery.error?.message ?? null;
  const load = () => reposQuery.refetch();

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (repos ?? []).filter((r) => !t || r.name.toLowerCase().includes(t) || r.dir.toLowerCase().includes(t));
  }, [repos, q]);
  const running = run?.run?.status === "running";

  // Once the product exists, open it.
  useEffect(() => {
    if (run?.product && run.run?.status !== "running") onStarted(run.product);
  }, [run, onStarted]);

  const choose = (r: { dir: string; tract: boolean; product: string | null }) => {
    if (running) return;
    setError(null);
    if (r.product) return onStarted(r.product);
    setBusyDir(r.dir);
    const go = r.tract
      ? api.register(r.dir).then((x) => onStarted(x.product))
      : api.start(r.dir).then((st) => {
          const dir = st.run?.dir ?? r.dir;
          qc.setQueryData(keys.start(dir), st);
          setStartDir(dir);
        });
    void go
      .catch((e: Error & { code?: string }) => {
        // No Claude Code here: offer the blank board instead of a dead end.
        if (e.code === "no_runner") setBlankFor(r.dir);
        setError(e.message);
      })
      .finally(() => setBusyDir(null));
  };
  const [blankFor, setBlankFor] = useState<string | null>(null);
  const startBlank = (dir: string) => {
    setBusyDir(dir);
    setError(null);
    void api
      .startBlank(dir)
      .then((x) => onStarted(x.product), (e: Error) => setError(e.message))
      .finally(() => setBusyDir(null));
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = Math.max(0, Math.min(shown.length - 1, at + (e.key === "ArrowDown" ? 1 : -1)));
      setAt(next);
      list.current?.children[next]?.scrollIntoView({ block: "nearest" });
    }
    if (e.key === "Enter" && shown[at]) {
      e.preventDefault();
      choose(shown[at]);
    }
  };

  const label = (r: Repo) => (r.product ? "Open" : r.tract ? "Add" : "Start");
  const failed = run?.run?.status === "failed" ? run.run.error : null;
  const noProduct = run?.run?.status === "done" && !run.product ? run.run.step : null;

  return (
    <div className={cn("mx-auto w-full max-w-2xl space-y-6 px-4", first ? "py-10 md:py-14" : "py-6")}>
      <div className="space-y-2">
        {/* In the sheet its title already says what this is; the whole screen needs its own. */}
        {first && <h2 className="text-2xl font-medium tracking-tight text-foreground">What are you working on?</h2>}
        <p className="max-w-[65ch] text-sm leading-relaxed text-muted-foreground">
          Pick a repo. Claude drafts its go-to-market from the code.
        </p>
      </div>

      {running && run?.run && (
        <p className="flex items-center gap-2 rounded-panel bg-surface px-4 py-3 text-sm text-foreground ring-1 ring-border" aria-live="polite">
          <Loader2 className="size-4 shrink-0 animate-spin" />
          <span className="min-w-0 flex-1 truncate">
            {run.run.step} in {short(run.run.dir)}…
          </span>
          <span className="shrink-0 text-muted-foreground">a minute or two</span>
        </p>
      )}
      {run?.hook && <p className="text-sm text-muted-foreground">Commits are now checked against your facts.</p>}
      {blankFor && error ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-tile bg-surface p-3.5 text-sm ring-1 ring-border">
          <span className="min-w-0 flex-1 text-foreground">Claude Code isn't on this computer, so Claude can't draft it. Start with a blank board and fill it in yourself.</span>
          <Button size="sm" disabled={busyDir !== null} onClick={() => startBlank(blankFor)}>
            Start blank
          </Button>
        </div>
      ) : (
        (error || failed || noProduct) && (
          <p role="alert" className="text-sm text-destructive">
            {error ?? failed ?? `Claude finished without starting it: ${noProduct}`}
          </p>
        )
      )}

      {error && !repos ? (
        <ErrorState message={error} onRetry={() => void load()} />
      ) : !repos ? (
        <div className="space-y-2" aria-busy="true" aria-label="Finding your repos">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-16 w-full rounded-panel" />
          ))}
        </div>
      ) : (
        <Frame
          label={repos.length ? `${repos.length} repos, most recent first` : "Your repos"}
          aside={
            <button type="button" onClick={() => setOther((v) => !v)} className="text-xs text-muted-foreground hover:text-foreground">
              {other ? "Back to the list" : "Somewhere else?"}
            </button>
          }
        >
          {other ? (
            <form
              className="flex gap-2 p-3"
              onSubmit={(e) => {
                e.preventDefault();
                choose({ dir: path.trim(), tract: false, product: null });
              }}
            >
              <Input autoFocus aria-label="The repo's folder" placeholder="/Users/you/code/your-product" value={path} onChange={(e) => setPath(e.target.value)} className="font-mono" />
              <Button type="submit" disabled={!path.trim() || running}>
                Start
              </Button>
            </form>
          ) : (
            <>
              <div className="border-b border-border p-2">
                <input
                  autoFocus
                  aria-label="Find a repo"
                  aria-controls="repo-list"
                  placeholder="Find a repo"
                  value={q}
                  onChange={(e) => {
                    setQ(e.target.value);
                    setAt(0);
                  }}
                  onKeyDown={onKey}
                  className="h-10 w-full bg-transparent px-2 text-sm text-foreground outline-none placeholder:text-muted-foreground"
                />
              </div>
              {shown.length === 0 ? (
                <p className="px-4 py-6 text-sm text-muted-foreground">{repos.length ? "No repo matches. Try another name, or use Somewhere else." : "No git repos found in your usual folders. Use Somewhere else."}</p>
              ) : (
                <ul id="repo-list" ref={list} role="listbox" aria-label="Your repos" className="max-h-96 divide-y divide-border overflow-y-auto">
                  {shown.map((r, i) => (
                    <li key={r.dir} role="option" aria-selected={i === at} onMouseEnter={() => setAt(i)}>
                      <ListRow
                        active={i === at}
                        tile={<IconTile strong={Boolean(r.product)}>{r.name.slice(0, 1).toUpperCase()}</IconTile>}
                        title={r.name}
                        sub={short(r.dir)}
                        meta={<span>{since(r.active)}</span>}
                        action={
                          <Button size="sm" variant={i === at ? "default" : "outline"} onClick={() => choose(r)} disabled={running || busyDir === r.dir}>
                            {busyDir === r.dir ? <Loader2 className="animate-spin" /> : null}
                            {label(r)} <ArrowRight />
                          </Button>
                        }
                      />
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </Frame>
      )}

      <p className="text-sm text-muted-foreground">
        Or, in Claude Code inside the repo, type <span className="font-mono text-foreground">/mcp__tract__start</span>.
      </p>
    </div>
  );
}
