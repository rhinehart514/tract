// What's on this computer that could be a business (docs/adr/0062): the likeliest three, each already
// drawn, with the one thing between it and money, and the rest folded under them. It's the first thing
// anybody new sees, and where a project begun since is looked at. Nothing is asked before there's
// something to recognize, and every guess says which file it came from.

import { Check, ChevronRight, CircleDashed, Plus } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { agoWords, drawnAs, historyWords, ROAD, roadOf, SIGN_WORD, signWords, SORT_WORD, type Sign, type SignIs } from "@core/found.ts";
import { localDay } from "@core/dates.ts";
import { Drawn } from "@/business/Picture";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { useKeys } from "@/hooks/useKeys";
import { useMedia } from "@/hooks/useMedia";
import { askInput, note } from "@/lab/shell/ctx";
import { modalOpen } from "@/lib/focus";
import { cn, tildeDir } from "@/lib/utils";
import { foundHash, hashOf } from "@/now/where";
import { bringIn, foundOf, leaveOut, useFound, type Project } from "./useFound";

const TOP = 3;
const ROW = "flex w-full items-start gap-2.5 rounded-item px-2 py-2 text-left text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:py-2.5";

// How far along the way to money it is: a filled stop for each thing that's there.
export const Road = ({ signs }: { signs: Sign[] }) => (
  <span aria-hidden="true" className="flex h-5 shrink-0 items-center">
    {ROAD.map((r, i) => {
      const has = signs.some((s) => s.is === r);
      return (
        <span key={r} className="flex items-center">
          {i > 0 && <span className="h-px w-1.5 bg-border" />}
          <span className={cn("size-2 rounded-full", has ? "bg-foreground/75" : "border border-dashed border-muted-foreground")} />
        </span>
      );
    })}
  </span>
);

function Fold({ label, n, children }: { label: string; n: number; children: ReactNode }) {
  return (
    <details className="group">
      <summary className={cn(ROW, "cursor-default list-none text-muted-foreground [&::-webkit-details-marker]:hidden")}>
        <ChevronRight aria-hidden="true" className="mt-0.5 size-4 shrink-0 transition-transform group-open:rotate-90 motion-reduce:transition-none" />
        {label}<span className="tabular-nums">{n}</span>
      </summary>
      {children}
    </details>
  );
}

export function FoundScreen({ first = false, id }: { first?: boolean; id: string | null }) {
  const { all, ready, error, again } = useFound();
  // Said no to just now: gone at once, and back if it couldn't be kept.
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  // The first time there's nowhere else to be, so looking at another one doesn't leave Home.
  const [chosen, setChosen] = useState<string | null>(null);
  const wide = useMedia("(min-width: 768px)");
  const here = useMemo(() => foundOf(all).filter((p) => !gone.has(p.id)), [all, gone]);
  const top = here.filter((p) => p.likely).slice(0, TOP).sort((a, b) => roadOf(b.signs) - roadOf(a.signs));
  const rest = here.filter((p) => !top.includes(p));
  const left = all.filter((p) => p.state === "left-out");
  const open = all.find((p) => p.id === (chosen ?? id) && !gone.has(p.id)) ?? top[0] ?? null;
  const today = localDay();
  useEffect(() => {
    document.title = first ? "Cofork" : "On this computer · Cofork";
  }, [first]);

  const go = (p: Project) => {
    if (first) setChosen(p.id);
    else {
      window.history.replaceState(null, "", foundHash(p.id));
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    }
    document.getElementById("main")?.scrollTo(0, 0);
  };
  const take = (p: Project) => {
    if (busy) return;
    setBusy(true);
    bringIn(p).then(
      (space) => (note(`${p.name} is in.`), window.location.assign(hashOf(space))),
      (e: Error) => (note(`${e.message} Nothing was done.`, true), again()),
    ).finally(() => setBusy(false));
  };
  const drop = (p: Project, back = false) => {
    if (!back) {
      setGone((was) => new Set([...was, p.id]));
      const next = here[here.indexOf(p) + 1] ?? here[0];
      if (next && next !== p) go(next);
    }
    leaveOut(p, back).then(again, (e: Error) => (setGone((was) => new Set([...was].filter((x) => x !== p.id))), note(e.message, true)));
    if (back) setGone((was) => new Set([...was].filter((x) => x !== p.id)));
  };
  useKeys((e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || !open || modalOpen() || (e.target as HTMLElement).closest("input,textarea,select,[contenteditable],[role=dialog]")) return;
    const list = open.likely && top.includes(open) ? top : here;
    const to = e.key === "j" ? list[list.indexOf(open) + 1] : e.key === "k" ? list[list.indexOf(open) - 1] : undefined;
    if (to) go(to);
  });

  const row = (p: Project) => (
    <li key={p.id}>
      <button type="button" aria-current={p === open ? "true" : undefined} onClick={() => go(p)} className={cn(ROW, p === open && "bg-muted")}>
        <span className="min-w-0 flex-1">
          <span className="flex gap-3"><span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>{p.state === "new" && <span className="shrink-0 text-muted-foreground">New</span>}<Road signs={p.signs} /></span>
          <span className="line-clamp-2 text-muted-foreground">{p.missing.says}</span>
        </span>
      </button>
    </li>
  );
  const nothing = ready && !here.length;
  const head = (
    <header className="space-y-0.5 px-4 pt-4 pb-3">
      <h1 className="text-base font-medium text-balance">{error ? "Your projects can't be read" : !ready ? "Looking at what you've built" : nothing ? (first ? "What are you working on?" : "Everything here is in already") : top.length > 1 ? `${["", "One", "Two", "Three"][top.length]} of your projects, closest to money first` : top.length ? "One of your projects looks close to money" : "Your projects on this computer"}</h1>
      <p role="status" className="text-sm text-muted-foreground">{error ? error.message : nothing ? (first ? "Give a web address, the folder its code is in, or a sentence. It's drawn in front of you, with what nobody counts left open." : "A project you begin from now on turns up here.") : "Read from files on this computer. No chat, password or account was opened."}</p>
      {error && <Button variant="secondary" className="mt-2 pointer-coarse:min-h-11" onClick={again}>Try again</Button>}
      {nothing && first && <Button className="mt-4 pointer-coarse:min-h-11" onClick={() => askInput("New business: ")}>Start one</Button>}
    </header>
  );
  if (nothing && !left.length) return <div className="mx-auto w-full max-w-2xl pt-10 md:px-4">{head}</div>;
  const best = top.length > 0 && <ul className={cn("space-y-px", !wide && "px-2 pb-5")}>{top.map(row)}</ul>;
  const list = (
    <nav aria-label="Projects on this computer" className="space-y-3 px-2 pb-6">
      {wide && best}
      <div>
        {rest.length > 0 && (top.length ? <Fold label="More on this computer" n={rest.length}><ul className="space-y-px">{rest.map(row)}</ul></Fold> : <ul className="space-y-px">{rest.map(row)}</ul>)}
        {left.length > 0 && (
          <Fold label="Not a business" n={left.length}>
            <ul className="space-y-px">{left.map((p) => <li key={p.id} className="flex items-center gap-2 px-2 py-1 text-sm"><span className="min-w-0 flex-1 truncate">{p.name}</span><Button variant="ghost" size="sm" className="pointer-coarse:min-h-11" onClick={() => drop(p, true)}>Put back</Button></li>)}</ul>
          </Fold>
        )}
        {ready && <button type="button" onClick={() => askInput("New business: ")} className={cn(ROW, "text-muted-foreground")}><Plus aria-hidden="true" className="mt-0.5 size-4 shrink-0" />Start something else</button>}
      </div>
    </nav>
  );
  const shown = open && <One key={open.id} p={open} today={today} busy={busy} onTake={() => take(open)} onDrop={() => drop(open)} />;
  return (
    <div className="flex h-full min-h-0 max-md:block max-md:h-auto">
      {wide && <div className="w-80 shrink-0 overflow-y-auto border-r border-border lg:w-88">{head}{list}</div>}
      {!wide && head}
      {!wide && best}
      <div className="min-w-0 flex-1 md:overflow-y-auto">
        <div className="mx-auto w-full max-w-3xl px-4 pb-6 md:px-8 md:pt-6">{ready ? shown : !error && <Skeleton className="h-96 rounded-panel" />}</div>
      </div>
      {!wide && list}
    </div>
  );
}

// Each thing there is, and each there isn't, with the file that says so.
const ALSO: SignIs[] = ["accounts", "email"];
function One({ p, today, busy, onTake, onDrop }: { p: Project; today: string; busy: boolean; onTake: () => void; onDrop: () => void }) {
  const model = useMemo(() => drawnAs(p, today), [p, today]);
  const signs = [...ROAD.map((is) => ({ is, s: p.signs.find((x) => x.is === is) })), ...ALSO.flatMap((is) => ((s) => (s ? [{ is, s }] : []))(p.signs.find((x) => x.is === is)))];
  const most = Math.max(1, ...(p.history?.weeks ?? []));
  return (
    <section aria-label={p.name} className="space-y-4">
      <div className="space-y-1 px-1">
        <p className="text-sm text-muted-foreground">{p.name} · {SORT_WORD[p.sort]}</p>
        <h2 className="text-2xl font-medium tracking-tight text-balance">{p.missing.says}</h2>
        {p.missing.is !== "none" && <p className="text-base text-muted-foreground">Next: {p.missing.next.charAt(0).toLowerCase() + p.missing.next.slice(1)}.</p>}
      </div>
      <Drawn model={model} space={p.space} quiet plain />
      <div className="space-y-3 px-1">
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy} className="min-w-24 pointer-coarse:min-h-11" onClick={onTake}>{busy ? "Bringing it in" : "Bring it in"}</Button>
          {p.state !== "left-out" && <Button variant="secondary" disabled={busy} className="pointer-coarse:min-h-11" onClick={onDrop}>Not a business</Button>}
        </div>
        <p className="max-w-2xl text-sm wrap-anywhere whitespace-pre-line text-muted-foreground">{p.shows.replace(p.dir, tildeDir(p.dir)).replace(/\n\n/g, "\n")}</p>
      </div>
      <dl className="divide-y divide-border border-y border-border text-sm">
        {signs.map(({ is, s }) => (
          <div key={is} className="flex items-baseline gap-2.5 px-1 py-2">
            {s ? <Check aria-hidden="true" className="size-4 shrink-0 self-center text-success" /> : <CircleDashed aria-hidden="true" className="size-4 shrink-0 self-center text-muted-foreground" />}
            <dt className={cn("w-28 shrink-0", !s && "text-muted-foreground")}>{SIGN_WORD[is]}</dt>
            <dd className="flex min-w-0 flex-1 flex-wrap gap-x-3">
              <span className={cn("min-w-0 flex-1 wrap-anywhere", !s && "text-muted-foreground")}>{s ? signWords(s) : "Not found"}</span>
              {s && <span className="text-muted-foreground wrap-anywhere max-sm:w-full sm:max-w-1/2 sm:text-right">{s.from}</span>}
            </dd>
          </div>
        ))}
        {p.promise && (
          <div className="flex items-baseline gap-2.5 px-1 py-2">
            <Check aria-hidden="true" className="size-4 shrink-0 self-center text-success" />
            <dt className="w-28 shrink-0">Says it does</dt>
            <dd className="flex min-w-0 flex-1 flex-wrap gap-x-3"><span className="min-w-0 flex-1 wrap-anywhere">{p.promise}</span><span className="text-muted-foreground wrap-anywhere max-sm:w-full sm:max-w-1/3 sm:text-right">{p.promiseFrom}</span></dd>
          </div>
        )}
      </dl>
      <div className="flex items-end gap-4 px-1 text-sm text-muted-foreground">
        {p.history && p.history.weeks.some(Boolean) && (
          <span role="img" aria-label="Changes each week, over the last twelve" className="flex h-8 shrink-0 items-end gap-0.5">
            {p.history.weeks.map((n, i) => <span key={i} className={cn("w-1.5 rounded-xs", n ? "bg-foreground/60" : "bg-border")} style={{ height: n ? `${Math.max(12, (n / most) * 100)}%` : 2 }} />)}
          </span>
        )}
        <p className="min-w-0 wrap-anywhere">{p.history ? `${historyWords(p.history)}. Last change ${agoWords(p.day, today)}.` : `Last change ${agoWords(p.day, today)}.`} {[p.dir, ...p.also].map(tildeDir).join(" and ")}</p>
      </div>
    </section>
  );
}
