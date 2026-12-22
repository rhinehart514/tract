// Main and its branches side by side (adr 0023): what each bets, what it offers (its own promise, price
// and groups of buyers, or the product's), who is on it and how far they got, its prediction against
// what came back, and what Tract would do. Open one to work on it; merge one someone paid on into main.

import { mainOf, suggestPrediction, type Branch } from "@core/branches.ts";
import { ownVsMain } from "@core/offers.ts";
import { localDay } from "@core/dates.ts";
import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import type { PageInfo } from "@core/types.ts";
import { isAmount, paceDetail, paceOf, paceWords } from "@core/bet.ts";
import { oddsWords, sameDates } from "@core/chance.ts";
import { BetLine, daysTo, dueWords, paceTone } from "@/components/patterns/Bet";
import { Button } from "@/components/ui/button";
import { cn, plural } from "@/lib/utils";

const STAGE: Record<string, string> = { testing: "Testing", holding: "Holding", scaling: "Scaling", killed: "Killed" };

export function Compare({
  pages,
  open,
  onOpen,
  product,
  groups = [],
  onChanged,
}: {
  pages: PageInfo[];
  open: string;
  onOpen: (id: string) => void;
  // To change a GTM's offer in place: the product, its groups of buyers, and what to do after.
  product?: string;
  groups?: { id: string; name: string }[];
  onChanged?: () => void;
}) {
  const [now] = useState(() => Date.now());
  const today = localDay(now);
  // Each branch's people, checks and verdict, read from the server (people data stays on this machine).
  const [branches, setBranches] = useState<Branch[]>([]);
  const [mergeError, setMergeError] = useState<string | null>(null);
  useEffect(() => {
    if (!product) return;
    let live = true;
    api.branches(product).then((r) => live && setBranches(r.branches), () => undefined);
    return () => {
      live = false;
    };
  }, [product, pages]);
  // While a branch is still finding its people, read again every few seconds so they arrive here.
  const finding = branches.some((b) => b.finding && (!b.finding.last || b.finding.last.status === "open" || b.finding.last.status === "running"));
  useEffect(() => {
    if (!product || !finding) return;
    const t = setInterval(() => {
      api.branches(product).then((r) => setBranches(r.branches), () => undefined);
    }, 5000);
    return () => clearInterval(t);
  }, [product, finding]);
  const predict = (id: string, p: { says: string; test: { by: string; pass: string } }) =>
    product
      ? api.writePrediction(product, id, p).then((r) => {
          setBranches(r.branches);
          onChanged?.();
        })
      : Promise.resolve();
  // The count: what came back through the branch's own copy and people when its prediction names a
  // kind (payments, sign-ups, replies), else the bet's own count.
  const shown = (p: PageInfo): number => {
    const br = branches.find((x) => x.id === p.id);
    return br?.prediction?.counts ? Math.max(br.n, p.bet?.n ?? 0) : (p.bet?.n ?? 0);
  };
  const merge = (id: string) => {
    if (!product) return;
    api.mergeBranch(product, id).then(
      (r) => {
        setBranches(r.branches);
        setMergeError(null);
        onChanged?.();
      },
      (e: Error) => setMergeError(e.message),
    );
  };
  const paceFor = (p: PageInfo) => (p.bet && p.bet.stage === "testing" ? paceOf({ n: shown(p), of: p.bet.of, start: p.bet.start ?? branches.find((x) => x.id === p.id)?.since ?? null, by: p.bet.by, amount: isAmount({ pass: p.bet.pass }), per: p.bet.per ?? null, weeks: p.bet.n !== null || shown(p) ? [shown(p)] : [] }, today) : null);
  // The chance of passing leads the ranking (a test that passed is certain); one too early to say
  // ranks by how far along it is, below every one with odds.
  const rank = (p: PageInfo) => {
    const pace = paceFor(p);
    const of = p.bet?.of;
    if (!of) return -2;
    return pace?.chance ?? (p.bet?.n ?? 0) / of - 1;
  };
  // Main first, then the branches by their chance.
  const isMain = (p: PageInfo) => branches.find((x) => x.id === p.id)?.main ?? false;
  // Main's page, whose offer a branch's own fields are read against.
  const mainPage = pages.find((p) => p.id === mainOf(pages)) ?? null;
  const ranked = [...pages].sort((a, b) => Number(isMain(b)) - Number(isMain(a)) || rank(b) - rank(a));
  // Two GTMs' chances only compare head to head when their tests ran over the same dates: a week
  // in December and a week in January see different buyers. Otherwise no winner is named.
  const live = ranked.filter((p) => p.bet?.stage === "testing" && p.bet.of && paceFor(p)?.chance != null);
  const headToHead = live.length > 1 && sameDates(live.map((p) => ({ start: p.bet?.start ?? null, by: p.bet?.by ?? "" })));
  // Named only when it reads better than the runner-up: two GTMs both at "1 in 50" have no best.
  const words = live.slice(0, 2).map((p) => oddsWords(paceFor(p)?.chance ?? 0));
  const best = headToHead && words[0] !== words[1] ? live[0]?.id : null;
  // "6 in 10", when the test has odds to give.
  const odds = (pace: ReturnType<typeof paceFor>): string | null => (pace?.chance != null && !pace.amount && pace.verdict !== "passed" && pace.verdict !== "over" ? oddsWords(pace.chance).replace(/^about /, "") : null);
  return (
    <div className="grid gap-3 p-4 sm:grid-cols-2">
      {mergeError && (
        <p role="alert" className="text-xs text-destructive sm:col-span-2">
          {mergeError}
        </p>
      )}
      {live.length > 1 && !headToHead && <p className="text-xs text-muted-foreground sm:col-span-2">These tests ran over different dates, so their chances don't compare head to head.</p>}
      {ranked.map((p) => {
        const b = p.bet;
        const days = daysTo(b?.by ?? "", now);
        const dead = b?.stage === "killed";
        const pace = paceFor(p);
        return (
          <section key={p.id} aria-label={p.name} className={cn("flex flex-col gap-4 rounded-panel bg-background p-4 shadow-card ring-1", p.id === open ? "ring-selection" : "ring-border/60")}>
            <header className="space-y-1">
              <div className="flex items-baseline gap-2 text-xs text-muted-foreground">
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-medium text-foreground">{p.name}</span>
                  {branches.find((x) => x.id === p.id)?.main && p.name.trim().toLowerCase() !== "main" ? " · main" : ""} · {b ? STAGE[b.stage] : "No prediction yet"} · {plural(p.cards, "card")}
                </span>
                {p.id === best && (
                  <span className="flex shrink-0 items-center gap-1.5 text-foreground">
                    <span className="size-1.5 rounded-full bg-success" aria-hidden="true" />
                    Best chance
                  </span>
                )}
              </div>
              <p className="text-sm leading-snug font-medium">{b?.says || "Nothing written yet."}</p>
              {b?.pass && <p className="text-xs text-muted-foreground">Stop if fewer than {b.pass}</p>}
            </header>
            <OfferBlock page={p} main={mainPage} product={product} groups={groups} onChanged={onChanged} />
            {(() => {
              const br = branches.find((x) => x.id === p.id);
              return br ? <BranchBlock branch={br} onMerge={() => merge(p.id)} onPredict={(x) => predict(p.id, x)} /> : null;
            })()}
            <div className="flex items-end gap-3">
              <p className="min-w-0 flex-1 leading-none">
                <span className={cn("text-2xl font-medium tracking-tight tabular-nums", dead && "text-destructive")}>{shown(p)}</span>
                <span className="ml-1.5 text-sm text-muted-foreground tabular-nums">{b?.of ? `of ${b.of}${b.per ? " a week" : ""}` : "so far"}</span>
              </p>
              {odds(pace) && (
                <p className="text-right leading-tight">
                  <span className="block text-sm font-medium tabular-nums">{odds(pace)}</span>
                  <span className="text-xs text-muted-foreground">chance of passing</span>
                </p>
              )}
            </div>
            {pace && (
              <div className="space-y-1.5">
                {b?.of && b.by && <BetLine tally={b.tally} n={b.n ?? 0} of={b.of} start={b.start} by={b.by} likely={pace.likely} height={48} />}
                <p className={cn("text-xs leading-relaxed", odds(pace) ? "text-muted-foreground" : paceTone(pace.verdict))}>{odds(pace) ? (paceDetail(pace) ?? paceWords(pace)) : paceWords(pace)}</p>
              </div>
            )}
            <footer className="mt-auto flex items-center gap-2">
              <span className={cn("text-xs", days !== null && days <= 7 && !dead ? "text-warning" : "text-muted-foreground")}>{dead ? "Killed" : dueWords(days) || "No date"}</span>
              {/* One solid button on the screen: opening the best chance, when it isn't the one you're on. */}
              <Button size="sm" variant={p.id === best && p.id !== open ? "default" : "outline"} className="ml-auto" onClick={() => onOpen(p.id)}>
                {p.id === open ? "Back to it" : "Open"}
              </Button>
            </footer>
          </section>
        );
      })}
    </div>
  );
}

// Who it sells to, short: two groups by name, then how many more.
export const groupsLine = (groups: { who: string }[]): string => {
  const names = groups.map((g) => (g.who.length > 40 ? `${g.who.slice(0, 39).trim()}…` : g.who));
  return names.length > 2 ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} more` : names.join(", ");
};

// What a GTM offers: its own promise, price and groups of buyers where it sets them, the product's
// where it doesn't. Changing it here changes only this GTM.
function OfferBlock({ page, main, product, groups, onChanged }: { page: PageInfo; main: PageInfo | null; product?: string; groups: { id: string; name: string }[]; onChanged?: () => void }) {
  const o = page.offer;
  // Its own fields, as the label and the highlight read them: only those that differ from main's.
  const differs = ownVsMain(o, main && main.id !== page.id ? main.offer : null);
  const [editing, setEditing] = useState(false);
  // Each field holds only what this GTM sets; left empty, the product's shows through.
  const [promise, setPromise] = useState(o.own.includes("promise") ? o.promise : "");
  const [price, setPrice] = useState(o.own.includes("price") ? o.price : "");
  const [line, setLine] = useState(o.own.includes("offer") ? o.offer : "");
  const [chosen, setChosen] = useState<string[]>(o.own.includes("audiences") ? o.audiences.map((a) => a.id) : []);
  const [error, setError] = useState<string | null>(null);
  const own = (f: (typeof o.own)[number]) => differs.includes(f);
  const theirs = differs.length ? `Its own ${differs.map((f) => ({ promise: "promise", price: "price", offer: "offer line", audiences: "buyers" })[f]).join(", ").replace(/, ([^,]*)$/, " and $1")}` : "The product's offer";
  const save = () => {
    if (!product) return;
    // A field left as the product's says stays the product's; clearing one takes it back.
    api.setGtmOffer(product, page.id, { message: promise.trim(), price: price.trim(), offer: line.trim(), audiences: chosen }).then(
      () => {
        setEditing(false);
        setError(null);
        onChanged?.();
      },
      (e: Error) => setError(e.message),
    );
  };
  if (editing)
    return (
      <form
        aria-label={`Offer for ${page.name}`}
        className="space-y-2.5 border-t border-border pt-3"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <label className="block space-y-1">
          <span className="text-xs text-muted-foreground">Promise</span>
          <Input value={promise} maxLength={600} placeholder={o.own.includes("promise") ? "" : o.promise} onChange={(e) => setPromise(e.target.value)} />
        </label>
        <label className="block space-y-1">
          <span className="text-xs text-muted-foreground">Price</span>
          <Input value={price} maxLength={200} placeholder={(!o.own.includes("price") && o.price) || "$49 a month"} onChange={(e) => setPrice(e.target.value)} />
        </label>
        <label className="block space-y-1">
          <span className="text-xs text-muted-foreground">Offer line</span>
          <Textarea value={line} maxLength={600} className="min-h-16" placeholder={o.own.includes("offer") ? "" : o.offer} onChange={(e) => setLine(e.target.value)} />
        </label>
        {groups.length > 0 && (
          <fieldset className="space-y-1">
            <legend className="text-xs text-muted-foreground">Sells to (none picked: the product's buyers)</legend>
            <div className="flex flex-wrap gap-1.5">
              {groups.map((g) => {
                const on = chosen.includes(g.id);
                return (
                  <button
                    key={g.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setChosen((c) => (on ? c.filter((x) => x !== g.id) : [...c, g.id]))}
                    className={cn("rounded-tile px-2 py-1 text-xs ring-1 transition-colors", on ? "bg-foreground text-background ring-foreground" : "text-muted-foreground ring-border hover:text-foreground")}
                  >
                    {g.name}
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
        <div className="flex gap-1.5">
          <Button size="sm" type="submit">
            Save for this branch
          </Button>
          <Button size="sm" variant="ghost" type="button" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">Left empty, a field stays the product's. Copy on this branch is checked against this offer, and {"{price}"} in its words becomes this price.</p>
      </form>
    );
  return (
    <div className="space-y-1.5 border-t border-border pt-3">
      <div className="flex items-baseline gap-2 text-xs text-muted-foreground">
        <span className="min-w-0 flex-1 truncate">{theirs}</span>
        {product && (
          <button type="button" className="shrink-0 underline-offset-2 hover:text-foreground hover:underline" onClick={() => setEditing(true)}>
            Change
          </button>
        )}
      </div>
      <p className={cn("text-sm leading-snug", own("promise") ? "text-foreground" : "text-muted-foreground")}>“{o.promise}”</p>
      <p className="text-xs text-muted-foreground">
        <span className={cn("tabular-nums", own("price") && "text-foreground")}>{o.price || "No price yet"}</span>
        {o.audiences.length > 0 && <span className={cn(own("audiences") && "text-foreground")}> · {groupsLine(o.audiences)}</span>}
      </p>
    </div>
  );
}

const STEPS: [keyof Branch["stages"], string][] = [
  ["asked", "Asked"],
  ["told", "Told"],
  ["tried", "Tried"],
  ["paid", "Paid"],
];

// Who is on a branch and how far they got, its prediction against what came back, and what Tract
// would do. Merging is the person's call, offered only once someone paid.
function BranchBlock({ branch: b, onMerge, onPredict }: { branch: Branch; onMerge: () => void; onPredict: (p: { says: string; test: { by: string; pass: string } }) => Promise<void> }) {
  const tone = b.verdict.tone === "behind" ? "text-warning" : b.verdict.tone === "ahead" ? "text-success" : "text-muted-foreground";
  // A new branch with no one on it yet: what finding them is doing, not a row of zeros.
  const empty = !b.main && b.people === 0 && b.found === 0;
  return (
    <div className="space-y-2 border-t border-border pt-3" aria-label={`People on ${b.name}`}>
      {empty ? (
        <FindingLine branch={b} />
      ) : (
        <div className="grid grid-cols-4 gap-1.5">
          {STEPS.map(([k, label]) => (
            <p key={k} className="rounded-item bg-surface px-2 py-1.5 leading-tight">
              <span className="block text-sm font-medium tabular-nums">{b.stages[k]}</span>
              <span className="text-xs text-muted-foreground">{label}</span>
            </p>
          ))}
        </div>
      )}
      {b.quotes.length > 0 && <Quotes branch={b} />}
      {!b.main && !b.prediction && b.status !== "merged" && b.status !== "killed" ? <Prediction branch={b} onSave={onPredict} /> : !b.main && <p className={cn("text-xs leading-relaxed", tone)}>{b.verdict.says}</p>}
      {b.recommend && (
        <div className="flex items-center gap-2">
          <p className="min-w-0 flex-1 text-xs leading-relaxed text-muted-foreground">
            <span className="text-foreground">Tract would {b.recommend.act}.</span> {b.recommend.why}
          </p>
          {b.mergeable && (
            <Button size="sm" onClick={onMerge}>
              Merge into main
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

// Where finding a new branch's people has got, from its last run: honest words, never zeros.
function FindingLine({ branch: b }: { branch: Branch }) {
  const last = b.finding?.last ?? null;
  const going = !!b.finding && (!last || last.status === "open" || last.status === "running");
  const says = !b.finding ? "No one on it yet. Give a card a rule for who to find." : going ? (last?.status === "running" ? "Claude is reading posts" : "About to start") : last?.status === "failed" ? `Didn't finish: ${last.said || "no reason given"}` : `No one yet${last?.said ? `: ${last.said}` : "."}`;
  return (
    <p className="flex items-center gap-2 text-xs text-muted-foreground" aria-live="polite">
      {going && <span className="size-1.5 shrink-0 animate-pulse rounded-full bg-selection" aria-hidden="true" />}
      <span className="shrink-0 text-foreground">{going ? "Finding people…" : last?.status === "failed" ? "Finding stopped" : "Nobody found"}</span>
      <span className="min-w-0 truncate">{says}</span>
    </p>
  );
}

// The people on a branch in their own words, each linked to where they said it.
function Quotes({ branch: b }: { branch: Branch }) {
  return (
    <div className="space-y-1.5">
      <p className="text-xs text-muted-foreground">
        {plural(b.found, "person", "people")} found{b.finding?.last?.status === "running" ? " · more arriving" : ""}
      </p>
      <ul className="space-y-1.5">
        {b.quotes.map((q) => (
          <li key={q.id} className="text-xs leading-snug">
            <span className="line-clamp-2 text-foreground">“{(q.quote || q.title).replace(/\s+/g, " ").trim().replace(/^["“'‘]+|["”'’]+$/g, "")}”</span>
            {q.url ? (
              <a href={q.url} target="_blank" rel="noreferrer" className="text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
                {q.source}
              </a>
            ) : (
              <span className="text-muted-foreground">{q.source}</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

// A pass line as its number and what it counts: "6 replies from owners" is 6 of "replies from owners".
// Words that don't start with a number stay whole, so nothing already written is lost.
const splitPass = (pass: string): [string, string] => {
  const m = /^\s*([$€£]?\d[\d,.]*[%+]?)\s+(.*)$/.exec(pass);
  return m ? [m[1] ?? "", m[2] ?? ""] : /^\s*[$€£]?\d[\d,.]*[%+]?\s*$/.test(pass) ? [pass.trim(), ""] : ["", pass.trim()];
};

// A branch with no prediction gets one to start from: a number, of whom, by a date. It's the
// person's to keep or change; nothing is written until they press Save. A half-written one starts
// from what it already says. `lead`: it's the next thing to do on its screen, so Save is the solid button. The one form a prediction is first written in, wherever it's asked for.
export function Prediction({ branch: b, draft = null, className, lead = false, onSave }: { branch: Pick<Branch, "name" | "offer">; draft?: { says: string; pass: string; by: string } | null; className?: string; lead?: boolean; onSave: (p: { says: string; test: { by: string; pass: string } }) => Promise<void> }) {
  const [now] = useState(() => new Date());
  const half = draft && (draft.says || draft.pass || draft.by) ? { says: draft.says, test: { pass: draft.pass, by: draft.by } } : null;
  const whole = !!half && !!half.test.pass && !!half.test.by;
  const start = half ?? suggestPrediction(b.offer, now);
  const [says, setSays] = useState(start?.says ?? "");
  const [[many, what], setPass] = useState(() => splitPass(start?.test.pass ?? ""));
  const pass = [many, what.trim()].filter(Boolean).join(" ");
  const [by, setBy] = useState(start?.test.by ?? "");
  const [error, setError] = useState<string | null>(null);
  const save = () => {
    setError(null);
    // The sentence is optional: with none, the prediction says its number.
    onSave({ says: says.trim() || pass, test: { by, pass } }).catch((e: Error) => setError(e.message));
  };
  return (
    <form
      aria-label={`Prediction for ${b.name}`}
      data-prediction-form
      className={cn("@container space-y-2 rounded-tile bg-surface p-2.5", className)}
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <p className="text-xs text-muted-foreground">{whole ? "Change it, then save." : half ? "Half written. Fill in what's missing and save." : start ? "This is Tract's guess. Change it to yours, then save. It's scored on its date." : "Write what you expect before anything goes out."}</p>
      {/* The number and what it counts are what gets scored, so they lead; with room it all reads as one
          line. The sentence is for whoever reads it later. */}
      <div className="flex flex-wrap items-end gap-x-1.5 gap-y-2">
        <label className="block w-18 shrink-0 space-y-1">
          <span className="block text-xs font-medium text-foreground">How many</span>
          {/* Only the number: what it counts has its own field, so typing the whole line can't say it twice. */}
          <Input inputMode="numeric" value={many} maxLength={12} placeholder="2" className="tabular-nums" onChange={(e) => setPass([e.target.value.replace(/[^\d.,$€£%+]/g, ""), what])} />
        </label>
        <label className="block min-w-40 flex-1 space-y-1">
          <span className="block text-xs font-medium text-foreground">Of what</span>
          <Input value={what} maxLength={180} placeholder="paying customers" onChange={(e) => setPass([many, e.target.value])} />
        </label>
        <label className="block w-36 shrink-0 space-y-1">
          <span className="block text-xs text-muted-foreground">By</span>
          <Input type="date" value={by} onChange={(e) => setBy(e.target.value)} />
        </label>
        <label className="block min-w-52 flex-1 space-y-1">
          <span className="block text-xs text-muted-foreground">What has to be true (optional)</span>
          <Input value={says} maxLength={200} placeholder="They pay $20 a month for this" onChange={(e) => setSays(e.target.value)} />
        </label>
        <Button size="sm" variant={lead ? "default" : "outline"} type="submit" className="mb-1" disabled={!pass || !by}>
          Save
        </Button>
      </div>
      {pass && !/\d/.test(pass) && <p className="text-xs text-muted-foreground">Say how many, or there's nothing to score.</p>}
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
