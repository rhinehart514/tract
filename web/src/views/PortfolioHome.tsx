// The portfolio home, where Tract opens: what to decide first across every product, then every
// product in a table. The decisions are the only place here that asks for a click, ranked by
// core/decide.ts (what each unblocks, how soon its bet ends), the same list and order as each
// product's Inbox, the phone deck and `tract status`. Each has one action: the Inbox's own
// person-only action, run here when it needs nothing else, or opened on its product's board.
// Until a bet has its first count, its row leads with its next decision, never a made-up number.

import { oddsWords } from "@core/chance.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileX, Plus, Settings } from "lucide-react";
import { useEffect, useState } from "react";
import { flatDecisions, type Decision } from "@core/decide.ts";
import type { PortfolioRow, ProductSummary } from "@core/types.ts";
import { perOf, startOf, targetOf } from "@core/bet.ts";
import { BetLine, daysTo } from "@/components/patterns/Bet";
import { ErrorState } from "@/components/patterns/ErrorState";
import { modalOpen, typing } from "@/components/patterns/FloatPanel";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { useKeys } from "@/hooks/useKeys";
import { useMedia } from "@/hooks/useMedia";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { holdDecision, isHeld, saidOf, useHeld } from "@/lib/held";
import { keys } from "@/lib/queries";
import { cn, monthDay, plural } from "@/lib/utils";
import { unquote } from "@core/claimtext.ts";
import { fullOf, mainOf, shortOf, vouches } from "./Gate";
import { PeopleSheet } from "./People";

// How many decisions show before "more": five on a wide screen, three on a phone.
const SHOWN_WIDE = 5;
// A group's open button says what it opens, in the group's own words: "48 products: check facts…"
// shows "Show the 48 products", "2 bets have never been counted" shows "Show the 2 bets".
const showWords = (d: Decision): string => {
  const m = /^(\d+) (.+?)(?=:| have| has| to | with| say| shipped| asked| may| waiting| closed| Claude| people| you)/.exec(d.title);
  return m ? `Show the ${m[1]} ${m[2]}` : `Show all ${d.group?.length ?? ""}`.trim();
};
const SHOWN_PHONE = 3;

// A title in quotes whose words already carry their own (“"She found…”) reads in one pair.
const requote = (t: string): string => {
  const m = /^\s*[“"](.*?)[”"]?\s*$/s.exec(t);
  return m && /^\s*[“"]/.test(t) ? `“${unquote(m[1] ?? "")}”` : t;
};


// The chance of passing in a word or two, or what stands in for it. Never a number nothing counted.
const chanceOf = (r: PortfolioRow): string => {
  const b = r.bet;
  if (!b) return "No bet yet";
  if (b.stage === "killed") return "Killed";
  if (b.stage === "scaling") return "Scaling";
  if (b.stage === "holding") return "Holding";
  if (r.uncounted) return "Too early";
  if (!r.pace) return "Too early";
  if (r.pace.verdict === "passed") return "Passed";
  if (r.pace.verdict === "over") return "Ended";
  if (r.pace.verdict === "early" || r.pace.chance === null) return "Too early";
  // The row's own chance, counted the way the bet card counts it (results by ref, weeks for a rate).
  return `${oddsWords(r.pace.chance).replace(/^about /, "")} chance`;
};

// The count the row stands at, when anything counted it.
const countOf = (r: PortfolioRow): number | null => (r.uncounted ? null : (r.primary?.value ?? r.counted?.n ?? r.bet?.count?.n ?? null));

// Where the bet ends, in words: "ends Jan 31 · 56 days".
const endsWords = (r: PortfolioRow): string => {
  const by = r.bet?.test?.by;
  if (!by) return "no date";
  // Counted the way the product's own bet card counts it, so both say the same number of days.
  const d = daysTo(by);
  return `ends ${monthDay(by)}${d === null ? "" : d < 0 ? ` · ${-d} days over` : d === 0 ? " · today" : ` · ${plural(d, "day")}`}`;
};

// The bet's own line toward its target: flat with no dot until something counts it.
function TowardTarget({ r }: { r: PortfolioRow }) {
  const b = r.bet;
  const of = targetOf(b?.test?.pass);
  const n = countOf(r);
  if (!b || b.stage === "killed" || !of || !b.test?.by) return <p className="text-xs text-muted-foreground">{b?.stage === "killed" ? "Killed" : !b ? "No bet yet" : "No pass mark yet"}</p>;
  return (
    <div className="space-y-1">
      {n === null ? (
        <div aria-hidden="true" className="relative h-3">
          <span className="absolute top-1/2 left-0 h-2.5 w-px -translate-y-1/2 bg-foreground" />
          <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-border" />
          <span className="absolute top-1/2 right-0 size-2.5 -translate-y-1/2 rounded-full bg-background ring-1 ring-foreground" />
        </div>
      ) : (
        <BetLine tally={b.tally ?? []} n={n} of={of} start={startOf(b)} by={b.test.by} height={24} />
      )}
      <p className="text-xs text-muted-foreground tabular-nums">
        {n === null ? "Not counted" : `${n.toLocaleString()} of ${of.toLocaleString()}${perOf({ pass: b.test?.pass, primary: b.primary, binding: b.binding }).per ? " a week" : ""}`} · {endsWords(r)}
      </p>
    </div>
  );
}

// How much of a product's go-to-market something measures: a bar and the steps, so a quiet product
// never reads as a fine one.
function Measured({ m }: { m: PortfolioRow["measured"] }) {
  if (!m?.of) return <p className="text-muted-foreground">No board yet</p>;
  return (
    <div className="space-y-1.5">
      <span className="block h-1 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <span className="block h-full rounded-full bg-foreground/70" style={{ width: `${(m.n / m.of) * 100}%` }} />
      </span>
      <p className={cn("text-xs tabular-nums", m.n ? "text-foreground" : "text-muted-foreground")}>{m.n ? `${m.n} of ${plural(m.of, "step")}` : m.of === 1 ? "Its 1 step isn’t measured yet" : `None of ${m.of} steps`}</p>
    </div>
  );
}

const resultsOf = (r: PortfolioRow): { line: string; sub: string | null } =>
  r.results ? { line: r.results, sub: r.pulled ? `Pulled ${monthDay(r.pulled)}` : "From your links" } : r.pulled ? { line: "Nothing came back", sub: `Pulled ${monthDay(r.pulled)}` } : { line: "Not pulled yet", sub: null };

export function PortfolioHome({ products: summaries, onOpen, onStart, onSettings }: { products: ProductSummary[]; onOpen: (product: string, act?: string) => void; onStart: () => void; onSettings: () => void }) {
  const wide = useMedia("(min-width: 768px)");
  const qc = useQueryClient();
  const query = useQuery({ queryKey: keys.portfolio, queryFn: api.portfolio });
  const [at, setAt] = useState(0);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The product whose people list is open.
  const [people, setPeople] = useState<{ product: string; name: string } | null>(null);
  // Groups opened to show what's inside, and the products the person left out of a group's one step.
  const [opened, setOpened] = useState<Set<string>>(new Set());
  const [leftOut, setLeftOut] = useState<Set<string>>(new Set());
  // The day's budget for agent work, while it's being changed.
  const [budgetDraft, setBudgetDraft] = useState<string | null>(null);

  // A decision held for its Undo leaves the list (and the count) at once, like in the product's Inbox.
  const held = useHeld();
  const decisions = (query.data?.decisions ?? []).flatMap((d): Decision[] => {
    if (!d.group) return isHeld(held, d.product, d.id) ? [] : [d];
    const group = d.group.filter((m) => !isHeld(held, m.product, m.id));
    return group.length ? [{ ...d, group }] : [];
  });
  // Every decision, groups opened: the count, and the table's order.
  const flat = flatDecisions(decisions);
  // Products in the order of their first decision, so the table reads like the list above it.
  const firstAt = (product: string) => {
    const i = flat.findIndex((d) => d.product === product);
    return i < 0 ? flat.length : i;
  };
  const rows = [...(query.data?.products ?? [])].sort((a, b) => firstAt(a.product) - firstAt(b.product));
  const shown = all ? decisions : decisions.slice(0, wide ? SHOWN_WIDE : SHOWN_PHONE);
  const cursor = Math.min(at, Math.max(shown.length - 1, 0));
  // Products Tract can't read (file gone or broken) aren't in the table's numbers; they still get a row.
  const broken = summaries.filter((p) => p.problem);
  const betOf = (product: string) => rows.find((r) => r.product === product)?.bet ?? null;
  // No agent can pick up an ask here: a step that only asks Claude opens the item in its Inbox instead.
  const noAgent = query.data?.runner === null;
  // A decision in a few words, the same words its product's Inbox and Start here use; a group keeps its own.
  const titleOf = (d: Decision) => requote(d.group ? d.title : shortOf(d, betOf(d.product)));
  // What shows under the title: an item that vouches for exact words shows them whole, so when the
  // title already is those words (wrapped, not cut), only its detail follows, never the title twice.
  const wholeTitle = (d: Decision) => !d.group && vouches(d) && shortOf(d, betOf(d.product)) === d.title;
  const detailOf = (d: Decision): string | null => (d.group || !vouches(d) ? null : wholeTitle(d) ? d.sub?.trim() || null : fullOf(d));
  // What waits on you in one product: the same items its Inbox lists and its pill counts.
  const waitingIn = (product: string) => flat.filter((d) => d.product === product && !isHeld(held, d.product, d.id)).length;

  // A decision acted on can change any product's list: read both again.
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: keys.portfolio });
    void qc.invalidateQueries({ queryKey: keys.state });
  };
  const toggle = (id: string) => setOpened((s) => (s.has(id) ? new Set([...s].filter((x) => x !== id)) : new Set([...s, id])));
  // The products a group's one step covers: all of them, less any the person unticked.
  const chosen = (d: Decision) => [...new Set((d.group ?? []).map((m) => m.product))].filter((p) => !leftOut.has(`${d.id}/${p}`));
  const run = (id: string, work: () => Promise<unknown>) => {
    setBusy(id);
    setError(null);
    work()
      .then(refresh, (e: Error) => setError(e.message))
      .finally(() => setBusy(null));
  };
  const act = (d: Decision) => {
    if (d.group) {
      // One safe step for every product chosen (setup only); anything else opens to be decided one by one.
      if (d.batch === "commit-check" && chosen(d).length) return run(d.id, () => api.commitCheckMany(chosen(d)));
      return toggle(d.id);
    }
    const main = mainOf(d, d.product, betOf(d.product), noAgent);
    if (!main?.run) return onOpen(d.product, d.id);
    setError(null);
    if (main.hold) return holdDecision(d.product, d.id, saidOf(main.label), main.run, refresh, (e) => setError(e.message));
    setBusy(d.id);
    setError(null);
    main
      .run()
      .then(refresh, (e: Error) => setError(e.message))
      .finally(() => setBusy(null));
  };

  // J and K (or the arrows) move; Enter acts on the one the cursor is on.
  useKeys((e) => {
    if (typing(e.target) || modalOpen() || e.metaKey || e.ctrlKey || e.altKey || !shown.length) return;
    const k = e.key;
    if (k === "j" || k === "ArrowDown") setAt(Math.min(cursor + 1, shown.length - 1));
    else if (k === "k" || k === "ArrowUp") setAt(Math.max(cursor - 1, 0));
    else if (k === "Enter" && !(e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement)) {
      const d = shown[cursor];
      if (d && busy === null) act(d);
    } else return;
    e.preventDefault();
  });
  useEffect(() => {
    document.title = "Portfolio – Tract";
  }, []);
  // The row under the cursor stays in view as it moves.
  useEffect(() => {
    document.querySelector(`[data-decision="${cursor}"]`)?.scrollIntoView({ block: "nearest" });
  }, [cursor]);

  if (query.error && !query.data) return <ErrorState message={`Can't read the portfolio: ${query.error.message}`} onRetry={() => void query.refetch()} />;

  const count = flat.length;
  const productCount = rows.length + broken.length;

  const header = (
    <header className="flex min-h-14 shrink-0 items-center gap-3 border-b border-border bg-background px-4 py-2 sm:px-6">
      <div className="min-w-0 flex-1">
        <h1 tabIndex={-1} className="truncate text-sm font-medium text-foreground outline-none">Portfolio</h1>
        {!wide && query.data && (
          <p className="text-xs text-pretty text-muted-foreground tabular-nums">
            {count} waiting on you<span className="hidden min-[380px]:inline"> · {plural(productCount, "product")}</span>
          </p>
        )}
      </div>
      {query.data?.budget &&
        (budgetDraft === null ? (
          <Tooltip label="One daily budget for every agent run across every product. Click to change it.">
            <button type="button" onClick={() => setBudgetDraft(String(query.data.budget.daily))} className="shrink-0 text-sm whitespace-nowrap text-muted-foreground tabular-nums outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection rounded-item">
              ${query.data.budget.spent.toFixed(2)} of ${query.data.budget.daily.toFixed(2)}
              <span className="hidden sm:inline"> today</span>
            </button>
          </Tooltip>
        ) : (
          <form
            className="flex items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              const v = Number(budgetDraft.replace(/^\$/, ""));
              if (!Number.isFinite(v) || v < 0) return setError("Say the daily budget in dollars.");
              run("budget", async () => {
                await api.setBudget(v);
                setBudgetDraft(null);
              });
            }}
          >
            <label htmlFor="daily-budget" className="text-sm text-muted-foreground">
              Daily budget $
            </label>
            <Input id="daily-budget" autoFocus inputMode="decimal" className="h-8 w-20 tabular-nums" value={budgetDraft} onChange={(e) => setBudgetDraft(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setBudgetDraft(null)} />
            <Button size="sm" type="submit" disabled={busy === "budget"}>
              Save
            </Button>
          </form>
        ))}
      <Tooltip label="Start another product">
        <Button variant="ghost" size="icon" className="size-8 rounded-tile" aria-label="Start another product" onClick={onStart}>
          <Plus />
        </Button>
      </Tooltip>
      <Tooltip label="Settings: tools Claude may read, you, and your rules">
        <Button variant="ghost" size="icon" className="size-8 rounded-tile text-muted-foreground" aria-label="Settings" onClick={onSettings}>
          <Settings />
        </Button>
      </Tooltip>
    </header>
  );

  if (!query.data)
    return (
      <div className="flex min-h-0 flex-1 flex-col bg-surface">
        {header}
        <div className="mx-auto w-full max-w-6xl space-y-4 px-4 py-8 sm:px-6" aria-busy="true" aria-label="Loading">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-72 w-full rounded-panel" />
          <Skeleton className="h-48 w-full rounded-panel" />
        </div>
      </div>
    );

  const more = decisions.length - shown.length;
  const decisionList = (
    <section aria-labelledby="decide-title" className="space-y-4">
      {wide && (
        <div className="space-y-1">
          <h2 id="decide-title" className="text-2xl font-medium tracking-tight text-foreground tabular-nums">
            {count ? `${plural(count, "thing")} waiting on you` : "Nothing waits on you"}
          </h2>
          {/* First things first is the order itself; J, K and Enter work without being told. */}
          {!count && <p className="text-sm text-muted-foreground">Every product is clear. New things land here first.</p>}
        </div>
      )}
      {!wide && (
        <h2 id="decide-title" className="sr-only">
          {count} waiting on you
        </h2>
      )}
      {count > 0 && (
        <ol aria-label="Decisions, first things first" className={wide ? "divide-y divide-border overflow-hidden rounded-panel bg-background ring-1 ring-border" : "space-y-3"}>
          {shown.map((d, i) => {
            const main = d.group ? null : mainOf(d, d.product, betOf(d.product), noAgent);
            const on = i === cursor;
            const isOpen = opened.has(d.id);
            const label = d.group ? (d.batch ? (chosen(d).length === new Set(d.group.map((m) => m.product)).size ? "Set it up for all" : `Set it up for ${plural(chosen(d).length, "product")}`) : isOpen ? "Hide them" : showWords(d)) : (main?.label ?? "Open");
            const button = (
              <Button
                size={wide ? "sm" : "default"}
                variant={on ? "default" : "secondary"}
                disabled={busy === d.id || (d.batch !== undefined && chosen(d).length === 0)}
                className={wide ? "shrink-0" : "w-full"}
                onClick={() => {
                  setAt(i);
                  act(d);
                }}
              >
                {label}
                {wide && on && (
                  <kbd aria-hidden="true" className="font-sans text-xs opacity-60">
                    ↵
                  </kbd>
                )}
              </Button>
            );
            // What's inside a group: each product's decision, with its own action, or a tick to leave it
            // out of the group's one step.
            // A one-step group: only which products, each with a tick, side by side.
            const inside = d.group && isOpen && d.batch ? (
              <ul aria-label={`Which products: ${d.title}`} className={cn("flex flex-wrap gap-x-5 gap-y-2", wide ? "col-span-3 -mx-5 -mb-3.5 mt-1 border-t border-border bg-surface px-5 py-3" : "rounded-tile p-3 ring-1 ring-border")}>
                {[...new Map(d.group.map((m) => [m.product, m.name])).entries()].map(([product, name]) => {
                  const key = `${d.id}/${product}`;
                  return (
                    <li key={product}>
                      <label className="flex items-center gap-2 text-sm text-foreground">
                        <input type="checkbox" checked={!leftOut.has(key)} onChange={() => setLeftOut((s) => (s.has(key) ? new Set([...s].filter((x) => x !== key)) : new Set([...s, key])))} className="size-4 accent-foreground" />
                        {name}
                      </label>
                    </li>
                  );
                })}
              </ul>
            ) : d.group && isOpen ? (
              <ul aria-label={`Inside: ${d.title}`} className={cn("divide-y divide-border", wide ? "col-span-3 -mx-5 -mb-3.5 mt-1 border-t border-border bg-surface" : "rounded-tile ring-1 ring-border")}>
                {d.group.map((m) => {
                  const mm = mainOf(m, m.product, betOf(m.product), noAgent);
                  const key = `${d.id}/${m.product}`;
                  return (
                    <li key={`${m.product}/${m.id}`} className={cn("flex items-center gap-3 py-2.5", wide ? "px-5" : "px-3")}>
                      {d.batch ? (
                        <input type="checkbox" aria-label={`Include ${m.name}`} checked={!leftOut.has(key)} onChange={() => setLeftOut((s) => (s.has(key) ? new Set([...s].filter((x) => x !== key)) : new Set([...s, key])))} className="size-4 accent-foreground" />
                      ) : null}
                      <button type="button" onClick={() => onOpen(m.product)} className="w-40 shrink-0 truncate text-left text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection rounded-item">
                        {m.name}
                      </button>
                      <p className={cn("min-w-0 flex-1 text-sm text-foreground", !vouches(m) && "truncate")}>{vouches(m) ? fullOf(m) : requote(shortOf(m, betOf(m.product)))}</p>
                      {!d.batch && (
                        <Button size="sm" variant="ghost" disabled={busy === key} onClick={() => (mm?.run ? (mm.hold ? holdDecision(m.product, m.id, saidOf(mm.label), mm.run, refresh, (e) => setError(e.message)) : run(key, mm.run)) : onOpen(m.product, m.id))}>
                          {mm?.label ?? "Open"}
                        </Button>
                      )}
                      {/* Sorting a find costs nothing; writing a reply runs Claude. Both stay one by one. */}
                      {m.kind === "find" && (m.ref?.signal !== undefined || m.ref?.signals) && (
                        <Button size="sm" variant="ghost" disabled={busy === key} onClick={() => holdDecision(m.product, m.id, saidOf("Not for us"), () => api.dismiss(m.ref?.signals ?? [m.ref?.signal ?? 0], "Not for us"), refresh, (e) => setError(e.message))}>
                          Not for us
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : null;
            const showInside = d.batch ? (
              <button type="button" onClick={() => toggle(d.id)} className="text-sm text-muted-foreground outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-selection rounded-item">
                {isOpen ? "Hide the list" : "Choose which"}
              </button>
            ) : null;
            return wide ? (
              <li key={`${d.product}/${d.id}`} data-decision={i} aria-current={on ? "true" : undefined} onMouseEnter={() => setAt(i)} className={cn("grid grid-cols-[9rem_minmax(0,1fr)_auto] items-center gap-4 px-5 py-3.5 transition-colors duration-150", on && "bg-selection/5")}>
                {d.group ? (
                  <span className="truncate text-sm text-muted-foreground tabular-nums">{d.name}</span>
                ) : (
                  <button type="button" onClick={() => onOpen(d.product)} className="truncate text-left text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection rounded-item">
                    {d.name}
                  </button>
                )}
                <div className="min-w-0">
                  <p className={cn("text-base font-medium text-foreground", wholeTitle(d) ? "text-pretty break-words" : "truncate")}>{titleOf(d)}</p>
                  {detailOf(d) && <p className="text-sm text-muted-foreground">{detailOf(d)}</p>}
                  {showInside}
                </div>
                {button}
                {inside}
              </li>
            ) : (
              <li key={`${d.product}/${d.id}`} data-decision={i} aria-current={on ? "true" : undefined} className={cn("space-y-3 rounded-panel bg-background p-4 ring-1", on ? "ring-2 ring-selection" : "ring-border")}>
                <div className="flex items-baseline gap-2 text-xs text-muted-foreground">
                  <button type="button" onClick={() => (d.group ? toggle(d.id) : onOpen(d.product))} className="min-w-0 flex-1 truncate text-left outline-none focus-visible:ring-2 focus-visible:ring-selection rounded-item">
                    {d.name}
                  </button>
                </div>
                <div className="space-y-1">
                  <p className="text-base font-medium break-words text-foreground">{titleOf(d)}</p>
                  {detailOf(d) && <p className="text-sm text-muted-foreground">{detailOf(d)}</p>}
                  {showInside}
                </div>
                {inside}
                {button}
              </li>
            );
          })}
        </ol>
      )}
      {(more > 0 || all) && decisions.length > (wide ? SHOWN_WIDE : SHOWN_PHONE) && (
        <button type="button" onClick={() => setAll((x) => !x)} className="px-1 text-sm font-medium text-foreground tabular-nums outline-none hover:underline focus-visible:ring-2 focus-visible:ring-selection rounded-item">
          {all ? "Show fewer" : `Show ${more} more`}
        </button>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );

  // A product whose bet nothing has counted, with no results: its target and results would both be empty.
  const quiet = (r: PortfolioRow) => (r.uncounted || !r.bet) && !r.results;
  const anyCounted = rows.some((r) => !quiet(r));
  const table = wide ? (
    <div className="overflow-x-auto rounded-panel bg-background ring-1 ring-border">
      <table className="w-full min-w-4xl text-left text-sm">
        <thead className="text-xs whitespace-nowrap text-muted-foreground">
          <tr className="border-b border-border">
            <th scope="col" className="px-5 py-3 font-normal">Product</th>
            <th scope="col" className="px-3 py-3 font-normal">Bet</th>
            <th scope="col" className="px-3 py-3 font-normal">Measured</th>
            {anyCounted ? (
              <>
                {/* Counted rows show how the bet is going; the rest, what's next. */}
                <th scope="col" className="px-3 py-3 font-normal">Where it stands</th>
                <th scope="col" className="px-5 py-3 font-normal">Last results</th>
              </>
            ) : (
              <th scope="col" colSpan={2} className="px-3 py-3 font-normal">Next</th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((r) => {
            const res = resultsOf(r);
            return (
              <tr key={r.product} onClick={() => onOpen(r.product)} className="cursor-pointer align-top transition-colors duration-150 hover:bg-muted/50">
                <th scope="row" className="px-5 py-4 font-normal whitespace-nowrap">
                  <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(r.product); }} className="text-left text-sm font-medium text-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-selection rounded-item">
                    {r.name}
                  </button>
                  {waitingIn(r.product) > 0 && <span className="block text-xs text-muted-foreground tabular-nums" aria-label={`${waitingIn(r.product)} waiting on you`}>{waitingIn(r.product)} waiting on you</span>}
                  {r.people && (
                    <button type="button" onClick={(e) => { e.stopPropagation(); setPeople({ product: r.product, name: r.name }); }} className="block text-left text-xs text-muted-foreground tabular-nums outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-selection rounded-item">
                      {r.people}
                    </button>
                  )}
                </th>
                {quiet(r) ? (
                  // Nothing counted yet: the target and the results would each say so. The row says what's next instead.
                  <>
                    <td className="max-w-80 px-3 py-4">
                      <p className={r.bet?.says ? "text-foreground" : "text-muted-foreground"}>{r.bet?.says || "No bet yet"}</p>
                      {r.bet?.test?.pass && <p className="text-xs text-muted-foreground">Passes at {r.bet.test.pass}</p>}
                    </td>
                    <td className="w-40 px-3 py-4">
                      <Measured m={r.measured} />
                    </td>
                    <td colSpan={2} className="px-3 py-4">
                      <div className="flex items-start gap-3">
                        <p className="min-w-0 flex-1 text-pretty text-foreground">{r.next ?? (r.bet?.says ? "Nothing has counted the bet yet" : "Write the bet")}</p>
                        <Button size="sm" variant="secondary" onClick={(e) => { e.stopPropagation(); onOpen(r.product); }} aria-label={`Open ${r.name}`}>
                          Open
                        </Button>
                      </div>
                    </td>
                  </>
                ) : r.bet ? (
                  <>
                    <td className="max-w-80 px-3 py-4">
                      <p className="text-foreground">{r.bet.says || "No bet yet"}</p>
                      {r.bet.test?.pass && <p className="text-xs text-muted-foreground">Passes at {r.bet.test.pass}</p>}
                    </td>
                    <td className="w-40 px-3 py-4">
                      <Measured m={r.measured} />
                    </td>
                    <td className="w-64 px-3 py-4">
                      <TowardTarget r={r} />
                      <p className="pt-1 text-xs text-foreground">{chanceOf(r)}</p>
                    </td>
                  </>
                ) : (
                  <>
                    <td className="px-3 py-4 text-muted-foreground">No bet yet</td>
                    <td className="w-40 px-3 py-4">
                      <Measured m={r.measured} />
                    </td>
                    <td className="px-3 py-4" />
                  </>
                )}
                {!quiet(r) && (
                  <>
                    <td className="px-5 py-4 whitespace-nowrap">
                      <p className={res.line === "Not pulled yet" || res.line === "Nothing came back" ? "text-muted-foreground" : "text-foreground"}>{res.line}</p>
                      {res.sub && <p className="text-xs text-muted-foreground">{res.sub}</p>}
                    </td>
                  </>
                )}
              </tr>
            );
          })}
          {broken.map((p) => (
            <tr key={p.id} onClick={() => onOpen(p.id)} className="cursor-pointer align-top hover:bg-muted/50">
              <th scope="row" className="px-5 py-4 font-normal">
                <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(p.id); }} className="text-left text-sm font-medium text-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-selection rounded-item">
                  {p.name}
                </button>
              </th>
              <td colSpan={4} className="px-3 py-4 text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <FileX className="size-3.5 text-warning-ink" aria-hidden="true" />
                  {p.missing ? "Its .tract file is gone. Open it to bring it back." : `Can't read its file: ${p.problem ?? ""}`}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <ul aria-label="Products" className="divide-y divide-border overflow-hidden rounded-panel bg-background ring-1 ring-border">
      {rows.map((r) => (
        <li key={r.product}>
          <button type="button" onClick={() => onOpen(r.product)} className="flex w-full items-center gap-3 px-4 py-3 text-left outline-none hover:bg-muted/50 focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-selection">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-base text-foreground">{r.name}</span>
              {waitingIn(r.product) > 0 && <span className="block text-xs text-muted-foreground tabular-nums">{waitingIn(r.product)} waiting on you</span>}
              <span className="block truncate text-sm text-muted-foreground">{r.bet?.test?.pass ? `${r.bet.test.pass}${r.bet.test.by ? ` by ${monthDay(r.bet.test.by)}` : ""}` : r.bet?.says || "No bet yet"}</span>
            </span>
            <span className="shrink-0 text-sm text-foreground">{chanceOf(r)}</span>
          </button>
          {r.people && (
            <button type="button" onClick={() => setPeople({ product: r.product, name: r.name })} className="-mt-2 block w-full px-4 pb-3 text-left text-xs text-muted-foreground tabular-nums outline-none hover:text-foreground focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-selection">
              {r.people}
            </button>
          )}
        </li>
      ))}
      {broken.map((p) => (
        <li key={p.id}>
          <button type="button" onClick={() => onOpen(p.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left outline-none hover:bg-muted/50 focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-selection">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-base text-foreground">{p.name}</span>
              <span className="block truncate text-sm text-muted-foreground">{p.missing ? "Its file is gone" : "Can't read its file"}</span>
            </span>
            <FileX className="size-4 shrink-0 text-warning-ink" aria-label="Lost its file" />
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-surface">
      {header}
      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className={cn("mx-auto w-full max-w-6xl px-4 sm:px-6", wide ? "space-y-12 py-12" : "space-y-6 py-4")}>
          {decisionList}
          <section aria-labelledby="products-title" className={wide ? "space-y-4" : "space-y-2"}>
            <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
              <h2 id="products-title" className={wide ? "text-base font-medium text-foreground" : "text-sm text-muted-foreground"}>
                Products
              </h2>
            </div>
            {table}
          </section>
        </div>
      </main>
      {people && <PeopleSheet product={people.product} name={people.name} open onOpenChange={(o) => !o && setPeople(null)} />}
    </div>
  );
}
