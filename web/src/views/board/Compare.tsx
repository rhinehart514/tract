// Every GTM in the file side by side: what each bets, how far its test has got, how long it has
// left, and how much is on its board. Open one to work on it or make the call on it.

import { useState } from "react";
import type { PageInfo } from "@core/types.ts";
import { isAmount, paceDetail, paceOf, paceWords } from "@core/bet.ts";
import { oddsWords, sameDates } from "@core/chance.ts";
import { BetLine, daysTo, dueWords, paceTone } from "@/components/patterns/Bet";
import { Button } from "@/components/ui/button";
import { cn, plural } from "@/lib/utils";

const STAGE: Record<string, string> = { testing: "Testing", holding: "Holding", scaling: "Scaling", killed: "Killed" };

export function Compare({ pages, open, onOpen }: { pages: PageInfo[]; open: string; onOpen: (id: string) => void }) {
  const [now] = useState(() => Date.now());
  const today = new Date(now).toLocaleDateString("en-CA");
  const paceFor = (p: PageInfo) => (p.bet && p.bet.stage === "testing" ? paceOf({ n: p.bet.n ?? 0, of: p.bet.of, start: p.bet.start, by: p.bet.by, amount: isAmount({ pass: p.bet.pass }) }, today) : null);
  // The chance of passing leads the ranking (a test that passed is certain); one too early to say
  // ranks by how far along it is, below every one with odds.
  const rank = (p: PageInfo) => {
    const pace = paceFor(p);
    const of = p.bet?.of;
    if (!of) return -2;
    return pace?.chance ?? (p.bet?.n ?? 0) / of - 1;
  };
  const ranked = [...pages].sort((a, b) => rank(b) - rank(a));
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
                  <span className="font-medium text-foreground">{p.name}</span> · {b ? STAGE[b.stage] : "No bet yet"} · {plural(p.cards, "card")}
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
            <div className="flex items-end gap-3">
              <p className="min-w-0 flex-1 leading-none">
                <span className={cn("text-2xl font-medium tracking-tight tabular-nums", dead && "text-destructive")}>{b?.n ?? 0}</span>
                <span className="ml-1.5 text-sm text-muted-foreground tabular-nums">{b?.of ? `of ${b.of}` : "so far"}</span>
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
