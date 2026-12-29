// Starting a product without hunting for a folder: Tract lists your repos from where
// you already work (the folders Claude Code has run in, your code folders), most recent
// first. Type to narrow, arrow keys to move, Enter or a click to start. Claude reads the
// repo, writes its .tract file and proposes the first board; nothing is confirmed until
// you check it. A repo that already has a .tract file just opens. After Caliper UI's
// command palette (21st.dev): one list, the highlight follows the keys.

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ErrorState } from "@/components/patterns/ErrorState";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CATCH_UP_ASKED, catchUpAsk } from "@core/asks.ts";
import type { Address } from "@protocol/types.ts";
import { api, type Repo } from "@/lib/api";
import { HOSTED } from "@/lib/hosted";
import { keys } from "@/lib/queries";
import { cn, tildeDir } from "@/lib/utils";
import { StartWords } from "./StartWords";

const since = (ms: number): string => {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 60) return `${Math.max(1, m)}m`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h}h` : `${Math.round(h / 24)}d`;
};

// Where the person is with go-to-market. Already selling: once the product exists, Claude also reads
// what's out there (the live site, where it has gone, who's asking, rivals, numbers from connected
// tools, copy already sent) onto the board. Fresh: the board is drafted from the code alone.
type Mode = "fresh" | "selling" | "words";
const MODES: { id: Mode; title: string; says: string }[] = [
  { id: "selling", title: "Already selling it", says: "Claude reads what's out there" },
  { id: "fresh", title: "Starting fresh", says: "Claude drafts it from the code" },
  { id: "words", title: "Nothing built yet", says: "Work out what's worth doing first" },
];

interface StartProps {
  first: boolean;
  onStarted: (product: string) => void;
  onWords: (to: Address) => void;
}
// Online there's no computer to look for a repo on: a business starts from words.
export const StartView = (p: StartProps) => (HOSTED ? <FromWords {...p} /> : <FromRepos {...p} />);

function FromWords({ first, onWords }: StartProps) {
  return (
    <div className={cn("mx-auto w-full max-w-2xl space-y-6 px-4", first ? "py-10 md:py-14" : "py-6")}>
      {first && <h2 className="text-2xl font-medium tracking-tight text-foreground">What are you working on?</h2>}
      <StartWords onStarted={onWords} />
    </div>
  );
}

function FromRepos({ first, onStarted: opened, onWords }: StartProps) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<Mode>("selling");
  // A product started here, already selling, gets its catch-up filed once.
  const caught = useRef(new Set<string>());
  const onStarted = (product: string, fresh = false) => {
    if (fresh && mode === "selling" && !caught.current.has(product)) {
      caught.current.add(product);
      api.request(product, [], catchUpAsk(), CATCH_UP_ASKED).catch(() => undefined);
    }
    opened(product);
  };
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
    if (run?.product && run.run?.status !== "running") onStarted(run.product, true);
    // onStarted reads the mode at the time; the run finishing is what this waits for.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run]);

  const choose = (r: { dir: string; tract: boolean; product: string | null }) => {
    if (running) return;
    setError(null);
    if (r.product) return onStarted(r.product);
    setBusyDir(r.dir);
    const go = r.tract
      ? api.register(r.dir).then((x) => onStarted(x.product, true))
      : api.start(r.dir).then((st) => {
          const dir = st.run?.dir ?? r.dir;
          qc.setQueryData(keys.start(dir), st);
          setStartDir(dir);
        });
    void go
      .catch((e: Error & { code?: string }) => {
        // No Claude Code here: offer a blank start instead of a dead end.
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
      .then((x) => onStarted(x.product, true), (e: Error) => setError(e.message))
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
      {/* In the sheet its title already says what this is; the whole screen needs its own. */}
      {first && (
        <div className="space-y-2">
          <h2 className="text-2xl font-medium tracking-tight text-foreground">What are you working on?</h2>
          <p className="max-w-[65ch] text-sm leading-relaxed text-muted-foreground">Say where you are. No code is needed.</p>
        </div>
      )}

      <div role="radiogroup" aria-label="Where you are with go-to-market" className="grid gap-2 sm:grid-cols-3">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={mode === m.id}
            disabled={running}
            onClick={() => setMode(m.id)}
            className={cn("flex flex-col items-start justify-start gap-1 rounded-panel bg-background p-3.5 text-left ring-1 transition-shadow duration-150 outline-none focus-visible:ring-2 focus-visible:ring-selection", mode === m.id ? "shadow-card ring-2 ring-foreground" : "ring-border hover:ring-foreground/30")}
          >
            <span className="block text-sm font-medium text-foreground">{m.title}</span>
            <span className="block text-xs leading-relaxed text-muted-foreground">{m.says}</span>
          </button>
        ))}
      </div>

      {running && run?.run && (
        <p className="flex items-center gap-2 rounded-panel bg-surface px-4 py-3 text-sm text-foreground ring-1 ring-border" aria-live="polite">
          <Loader2 className="size-4 shrink-0 animate-spin" />
          <span className="min-w-0 flex-1 truncate">
            {run.run.step}… <span className="text-muted-foreground">{tildeDir(run.run.dir)}</span>
          </span>
          <span className="shrink-0 text-muted-foreground">{run.run.branches ? "then people arrive" : "a minute or two"}</span>
        </p>
      )}
      {run?.hook && <p className="text-sm text-muted-foreground">Commits are now checked against your facts.</p>}
      {blankFor && error ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-tile bg-surface p-3.5 text-sm ring-1 ring-border">
          <span className="min-w-0 flex-1 text-foreground">Claude Code isn't on this computer, so Claude can't draft it. Start blank and fill it in yourself.</span>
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

      {mode === "words" && !running ? <StartWords onStarted={onWords} /> : (
      <>
      {error && !repos ? (
        <ErrorState message={error} onRetry={() => void load()} />
      ) : !repos ? (
        <div className="space-y-2" aria-busy="true" aria-label="Finding your repos">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-16 w-full rounded-panel" />
          ))}
        </div>
      ) : (
        <div className="overflow-hidden rounded-panel bg-background ring-1 ring-border">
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
                <ul id="repo-list" ref={list} role="listbox" aria-label="Your repos" className="max-h-[28rem] divide-y divide-border overflow-y-auto overscroll-contain">
                  {shown.map((r, i) => (
                    <li key={r.dir} role="option" aria-selected={i === at} onMouseEnter={() => setAt(i)}>
                      {/* The whole row picks it; what picking does shows on the row you're on. */}
                      <button type="button" onClick={() => choose(r)} disabled={running || busyDir === r.dir} aria-label={`${label(r)} ${r.name}`} className={cn("flex w-full items-center gap-3 px-4 py-2.5 text-left outline-none transition-colors duration-150 focus-visible:bg-muted", i === at && "bg-muted/60")}>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-foreground">{r.name}</span>
                          <span className="block truncate text-xs text-muted-foreground">{tildeDir(r.dir)}</span>
                        </span>
                        {i === at ? (
                          <span className="flex shrink-0 items-center gap-1.5 text-xs font-medium text-foreground">
                            {busyDir === r.dir && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
                            {label(r)} <kbd className="font-sans text-muted-foreground">↵</kbd>
                          </span>
                        ) : (
                          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{since(r.active)}</span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      )}

      <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
        <button type="button" onClick={() => setOther((v) => !v)} className="text-foreground outline-none hover:underline focus-visible:underline">
          {other ? "Back to the list" : "Somewhere else?"}
        </button>
      </p>
      </>
      )}
    </div>
  );
}
