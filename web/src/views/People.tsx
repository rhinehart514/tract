// Where people stand with one product: a quiet list, grouped by stage (asked, told, tried, paid, left).
// Each person is one row: their name, the latest thing in their thread, and one flag (waiting on you,
// a promise due or late, no answer yet). Opened, their one thread across every channel: what they
// said (with the link), what went to them, what came back, and what you promised. Derived on the
// server each time (core/relationships.ts, core/thread.ts); nothing here is typed in or saved, except
// a result told in one sentence at the top (core/said.ts).

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, ChevronRight, CornerDownLeft } from "@/components/ui/icons";
import { useState } from "react";
import { RELATIONSHIP_STAGES, type Relationship, type RelationshipStage, type ThreadEntry } from "@core/relationships.ts";
import { SAID_WORDS, type SaidAsk, type SaidChoice, type SaidKind } from "@core/said.ts";
import { peopleCount, type AskChain } from "@core/ship.ts";
import { ErrorState } from "@/components/patterns/ErrorState";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { Face } from "@/components/ui/face";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { api } from "@/lib/api";
import { cn, monthDay } from "@/lib/utils";
import { keys } from "@/lib/queries";

const STAGE_WORDS: Record<RelationshipStage, string> = { asked: "Asked", told: "Told", tried: "Tried it", paid: "Paid", left: "Left" };
const SIDE_WORDS: Record<ThreadEntry["side"], string> = { said: "Said", sent: "Sent", back: "Back" };

// The one flag a row carries, most pressing first: they wait on you, a promise is late, they haven't
// answered in a day, a promise is due.
type Flag = { tone: "warn" | "quiet"; words: string };
const daysSince = (on: string) => Math.max(1, Math.floor((Date.now() - Date.parse(on.length > 10 ? on : `${on}T00:00:00`)) / 86_400_000));
const flagOf = (r: Relationship): Flag | null => {
  const late = r.promises.find((p) => p.late);
  const due = r.promises.find((p) => !p.late);
  if (r.waiting?.on === "you") return { tone: "warn", words: "Waiting on you" };
  if (late) return { tone: "warn", words: `Promised ${monthDay(late.due)}` };
  if (r.waiting?.on === "them") return { tone: "quiet", words: `No answer · ${daysSince(r.waiting.since)}d` };
  if (due) return { tone: "quiet", words: `Due ${monthDay(due.due)}` };
  return null;
};

function FlagChip({ f }: { f: Flag }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
      <span aria-hidden="true" className={cn("size-1.5 rounded-full", f.tone === "warn" ? "bg-warning" : "bg-muted-foreground/50")} />
      <span className={f.tone === "warn" ? "text-foreground" : undefined}>{f.words}</span>
    </span>
  );
}

function Person({ r }: { r: Relationship }) {
  const latest = r.thread.at(-1);
  const flag = flagOf(r);
  return (
    <li>
      <details className="group">
        <summary className="flex cursor-pointer list-none items-start gap-3 px-4 py-2.5 outline-none hover:bg-muted/50 focus-visible:bg-muted md:px-5 [&::-webkit-details-marker]:hidden">
          <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 self-center text-muted-foreground transition-transform duration-150 group-open:rotate-90" />
          <Face name={r.entity.name} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm text-foreground">
              {r.entity.name}
              {r.entity.org && <span className="text-muted-foreground"> · {r.entity.org}</span>}
            </span>
            <span className="block truncate text-xs text-muted-foreground">{latest ? (latest.side === "back" ? latest.what : `${SIDE_WORDS[latest.side]} ${latest.what}`) : r.steps.at(-1)?.what}</span>
          </span>
          {flag ? <FlagChip f={flag} /> : <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{r.quiet ? `Quiet since ${monthDay(r.last)}` : monthDay(r.last)}</span>}
        </summary>
        <ol aria-label={`What happened with ${r.entity.name}`} className="space-y-1 pt-0.5 pr-4 pb-3 pl-21.5 md:pr-5 md:pl-22.5">
          {r.entity.email && <li className="text-xs text-muted-foreground">{r.entity.email}</li>}
          {r.thread.map((t, i) => (
            <li key={i} className="flex gap-3 text-xs">
              <span className="w-12 shrink-0 text-muted-foreground tabular-nums">{monthDay(t.on)}</span>
              <span className={cn("w-9 shrink-0", t.side === "sent" ? "text-muted-foreground" : "text-foreground")}>{SIDE_WORDS[t.side]}</span>
              <span className="min-w-0 flex-1 break-words text-foreground">
                {t.what}
                {t.link && (
                  <a href={t.link} target="_blank" rel="noreferrer noopener" aria-label="Where they said it" className="ml-1 inline-flex align-[-2px] text-muted-foreground hover:text-foreground">
                    <ArrowUpRight className="size-3.5" />
                  </a>
                )}
              </span>
            </li>
          ))}
          {r.promises.map((p, i) => (
            <li key={`p${i}`} className="flex gap-3 text-xs">
              <span className={cn("w-12 shrink-0 tabular-nums", p.late ? "text-warning" : "text-muted-foreground")}>{monthDay(p.due)}</span>
              <span className="w-9 shrink-0 text-foreground">{p.late ? "Late" : "Due"}</span>
              <span className="min-w-0 flex-1 break-words text-muted-foreground">“{p.says}”</span>
            </li>
          ))}
        </ol>
      </details>
    </li>
  );
}

// A result in one sentence: "Dee replied", "Sam paid $49". Unclear, it asks one question with its
// choices, and the pick goes back with the same sentence.
function SaidInput({ product }: { product: string }) {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [choice, setChoice] = useState<SaidChoice>({});
  const [ask, setAsk] = useState<SaidAsk | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const said = useMutation({
    mutationFn: (c: SaidChoice) => api.said(product, text, c),
    onSuccess: (r) => {
      if ("ask" in r) {
        setAsk(r.ask);
        return;
      }
      const o = r.recorded.outcome;
      setDone(`${SAID_WORDS[r.recorded.kind]}${o.currency ? ` of ${o.currency === "USD" ? "$" : ""}${o.value}${o.currency === "USD" ? "" : ` ${o.currency}`}` : ""} from ${r.recorded.who.name} · ${o.ref}`);
      setText("");
      setChoice({});
      setAsk(null);
      void qc.invalidateQueries({ queryKey: keys.people(product) });
    },
  });
  const pick = (value: string) => {
    if (!ask) return;
    const next: SaidChoice = { ...choice, ...(ask.field === "who" ? { who: Number(value) } : ask.field === "kind" ? { kind: value as SaidKind } : { ref: value }) };
    setChoice(next);
    said.mutate(next);
  };
  return (
    <div className="px-4 pt-4 md:px-5">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim() || said.isPending) return;
          setDone(null);
          setAsk(null);
          setChoice({});
          said.mutate({});
        }}
        className="relative"
      >
        <Input
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (ask) setAsk(null);
          }}
          aria-label="What came back"
          placeholder="Dee replied, wants a call Thursday"
          className="pr-9"
        />
        <CornerDownLeft aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
      </form>
      {ask && (
        <div role="group" aria-label={ask.question} className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs text-foreground">{ask.question}</span>
          {ask.options.map((o) => (
            <Button key={o.value} variant="outline" size="sm" className="h-7 px-3 text-xs" disabled={said.isPending} onClick={() => pick(o.value)}>
              {o.label}
            </Button>
          ))}
        </div>
      )}
      {said.error && <p className="mt-2 text-xs text-destructive">{said.error.message}</p>}
      {done && !ask && <p className="mt-2 text-xs text-muted-foreground">Recorded: {done}</p>}
    </div>
  );
}

// Where an ask has got, in a few words: nothing yet, being built, a pull request to merge, or shipped
// with the replies waiting.
const chainWords = (t: AskChain): string | null => {
  const c = t.change;
  if (!c) return null;
  if (c.status === "proposed") return "Proposed. Build it to start";
  if (c.status === "running") return "Claude is building it";
  if (c.status === "waiting") return "Built. Waiting on your merge";
  if (c.status === "failed") return "Couldn't build it";
  if (c.status === "closed") return "Closed without merging";
  if (c.status === "merged") {
    const waiting = t.replies.reduce((n, r) => n + (r.state === "sent" ? 0 : r.waiting), 0);
    if (!t.replies.length) return "Shipped";
    return waiting ? `Shipped. ${waiting === 1 ? "1 reply waits" : `${waiting} replies wait`} for your yes` : "Shipped. Everyone's told";
  }
  return null;
};
const canBuild = (t: AskChain): boolean => !t.change || ["proposed", "failed", "closed"].includes(t.change.status);

// What people asked for, by theme, with the one move on each: build it. Its merge drafts "it shipped"
// to exactly these people (docs/done.md step 10). The first buildable ask holds the sheet's solid pill.
function Asks({ product, asks }: { product: string; asks: AskChain[] }) {
  const qc = useQueryClient();
  const build = useMutation({
    mutationFn: (theme: string) => api.buildAsk(product, theme),
    onSettled: () => void qc.invalidateQueries({ queryKey: keys.people(product) }),
  });
  if (!asks.length) return null;
  const first = asks.find(canBuild)?.theme;
  return (
    <section aria-labelledby="people-asks" className="pt-4">
      <h3 id="people-asks" className="px-4 pb-1 text-xs font-medium text-muted-foreground tabular-nums md:px-5">
        Asked for · {asks.length}
      </h3>
      <ul className="divide-y divide-border border-y border-border">
        {asks.map((t) => {
          const said = t.askers[0]?.words[0]?.said;
          const state = chainWords(t);
          const busy = build.isPending && build.variables === t.theme;
          return (
            <li key={t.theme} className="flex items-start gap-3 px-4 py-3 md:px-5">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-foreground">
                  {t.theme}
                  <span className="text-muted-foreground"> · {peopleCount(t.askers.length)}</span>
                </span>
                {said && <span className="block truncate text-xs text-muted-foreground">“{said}”</span>}
                {state && <span className="block truncate text-xs text-foreground">{state}</span>}
                {build.error && build.variables === t.theme && (
                  <span role="alert" className="block text-xs text-destructive">
                    {build.error.message}
                  </span>
                )}
              </span>
              {canBuild(t) ? (
                <Button size="sm" variant={t.theme === first ? "default" : "outline"} disabled={busy} aria-label={`Build ${t.theme}`} onClick={() => build.mutate(t.theme)}>
                  {busy ? "Starting…" : t.change && t.change.status !== "proposed" ? "Try again" : "Build it"}
                </Button>
              ) : t.change?.status === "waiting" && t.change.url ? (
                <Button size="sm" variant="ghost" nativeButton={false} render={<a href={t.change.url} target="_blank" rel="noopener noreferrer" />}>
                  Open the PR
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function PeopleSheet({ product, name, open, onOpenChange }: { product: string; name: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const query = useQuery({ queryKey: keys.people(product), queryFn: () => api.people(product), enabled: open });
  const rels = query.data?.relationships ?? [];
  const onYou = rels.filter((r) => r.waiting?.on === "you").length;
  const noAnswer = rels.filter((r) => r.waiting?.on === "them").length;
  const due = rels.reduce((n, r) => n + r.promises.length, 0);
  const line = [onYou ? `${onYou} waiting on you` : "", noAnswer ? `${noAnswer} no answer` : "", due ? `${due} promised` : ""].filter(Boolean).join(" · ");
  // Within a stage, whoever waits on you first, then the rest by their flag, then the most recent.
  const weight = (r: Relationship) => (r.waiting?.on === "you" ? 0 : r.promises.some((p) => p.late) ? 1 : r.waiting ? 2 : r.promises.length ? 3 : 4);
  const asks = query.data?.asks ?? [];
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={`People · ${name}`} className="max-w-xl">
      <div className="min-h-0 flex-1 overflow-y-auto">
        {query.error && !query.data ? (
          <ErrorState message={`Can't read who's here: ${query.error.message}`} onRetry={() => void query.refetch()} />
        ) : !query.data ? (
          <div className="space-y-3 p-5" aria-busy="true" aria-label="Loading">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : !rels.length ? (
          <p className="p-5 text-sm text-muted-foreground">Nobody yet. A find with a person on it, a reply that goes to them, or a payment a tool ties to them starts one.</p>
        ) : (
          <>
            <SaidInput product={product} />
            {line && <p className="px-4 pt-3 text-xs text-muted-foreground tabular-nums md:px-5">{line}</p>}
            <Asks product={product} asks={asks} />
            {RELATIONSHIP_STAGES.map((stage) => {
              const here = rels.filter((r) => r.stage === stage).sort((a, b) => weight(a) - weight(b));
              if (!here.length) return null;
              return (
                <section key={stage} aria-labelledby={`people-${stage}`} className="pt-4">
                  <h3 id={`people-${stage}`} className="px-4 pb-1 text-xs font-medium text-muted-foreground tabular-nums md:px-5">
                    {STAGE_WORDS[stage]} · {here.length}
                  </h3>
                  <ul className="divide-y divide-border border-y border-border">
                    {here.map((r) => (
                      <Person key={r.entity.id} r={r} />
                    ))}
                  </ul>
                </section>
              );
            })}
          </>
        )}
      </div>
    </Sheet>
  );
}
