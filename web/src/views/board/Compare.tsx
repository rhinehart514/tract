// Every GTM in the file side by side: what each bets, how far its test has got, how long it has
// left, and how much is on its board. Open one to work on it or make the call on it.

import { useState } from "react";
import type { PageInfo } from "@core/types.ts";
import { paceOf, paceWords } from "@core/bet.ts";
import { daysTo, dueWords, PaceLine, paceTone, Ring } from "@/components/patterns/Bet";
import { Button } from "@/components/ui/button";
import { cn, plural } from "@/lib/utils";

const STAGE: Record<string, string> = { testing: "Testing", holding: "Holding", scaling: "Scaling", killed: "Killed" };

export function Compare({ pages, open, onOpen }: { pages: PageInfo[]; open: string; onOpen: (id: string) => void }) {
  const [now] = useState(() => Date.now());
  const today = new Date(now).toLocaleDateString("en-CA");
  const paceFor = (p: PageInfo) => (p.bet && p.bet.stage === "testing" ? paceOf({ n: p.bet.n ?? 0, of: p.bet.of, start: p.bet.start, by: p.bet.by }, today) : null);
  // Where each lands by its date at the rate so far leads the ranking, then how far along it is:
  // a GTM with momentum beats one that started early and stalled.
  const share = (p: PageInfo) => {
    const pace = paceFor(p);
    const of = p.bet?.of;
    if (!of) return -1;
    return pace?.projected != null ? pace.projected / of : (p.bet?.n ?? 0) / of;
  };
  const ranked = [...pages].sort((a, b) => share(b) - share(a));
  return (
    <div className="grid gap-3 p-4 sm:grid-cols-2">
      {ranked.map((p, i) => {
        const b = p.bet;
        const days = daysTo(b?.by ?? "", now);
        const dead = b?.stage === "killed";
        const pace = paceFor(p);
        return (
          <section key={p.id} aria-label={p.name} className={cn("flex flex-col gap-4 rounded-[18px] bg-background p-4 shadow-card ring-1", p.id === open ? "ring-selection" : "ring-border/60")}>
            <header className="flex items-start gap-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{p.name}</span>
                <span className="block text-xs text-muted-foreground">
                  {b ? STAGE[b.stage] : "No bet yet"} · {plural(p.cards, "card")}{p.id === open ? " · open" : ""}
                </span>
              </span>
              {i === 0 && b?.of && !dead && ranked.length > 1 && <span className="rounded-full bg-success/12 px-2 py-0.5 text-[11px] font-medium text-success">Best pace</span>}
            </header>
            <div className="flex items-center gap-3">
              <Ring value={b?.of ? (b.n ?? 0) / b.of : 0} size={64} stroke={6} tone={dead ? "dead" : "ink"} label={b?.of ? `${b.n ?? 0} of ${b.of}` : "No target"}>
                <span className="text-center leading-none">
                  <span className="block text-lg font-semibold tabular-nums">{b?.n ?? 0}</span>
                  <span className="block text-[10px] text-muted-foreground">{b?.of ? `of ${b.of}` : "—"}</span>
                </span>
              </Ring>
              <span className="min-w-0 flex-1 space-y-1">
                <span className="block text-sm leading-snug">{b?.says || "Nothing written yet."}</span>
                {b?.pass && <span className="block text-xs text-muted-foreground">Stop if fewer than {b.pass}</span>}
              </span>
            </div>
            {pace && (
              <div className="space-y-1.5">
                {b?.of && b.by && b.tally.length > 0 && <PaceLine tally={b.tally} n={b.n ?? 0} of={b.of} start={b.start} by={b.by} className="h-10" />}
                <p className={cn("text-xs leading-relaxed", paceTone(pace.verdict))}>{paceWords(pace)}</p>
              </div>
            )}
            <footer className="mt-auto flex items-center gap-2">
              <span className={cn("text-xs", days !== null && days <= 7 && !dead ? "text-warning" : "text-muted-foreground")}>{dead ? "Killed" : dueWords(days) || "No date"}</span>
              <Button size="sm" variant={p.id === open ? "outline" : "default"} className="ml-auto" onClick={() => onOpen(p.id)}>
                {p.id === open ? "Back to it" : "Open"}
              </Button>
            </footer>
          </section>
        );
      })}
    </div>
  );
}
