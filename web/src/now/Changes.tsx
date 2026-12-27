// What was done, and what came of it. One line each; a row opens where it sits. The ones that made
// no clear difference are counted, and shown when asked for.

import { ExternalLink } from "lucide-react";
import { useState } from "react";
import type { Told } from "@core/record.ts";
import { Button } from "@/components/ui/button";
import { cn, monthDay, plural } from "@/lib/utils";
import { ANSWER, partName, plainChange } from "./words";

export type Item = Told & { product: string; name?: string | undefined; site?: string | undefined };
const SHOWN = 6;

export function Changes({ items, onAsk, onGo }: { items: Item[]; onAsk: (c: Item) => void; onGo: (product: string, at: string) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [quiet, setQuiet] = useState(false);
  const shared = new Map<string, number>();
  for (const c of items) if (c.under) shared.set(c.product + c.under, (shared.get(c.product + c.under) ?? 0) + 1);
  const ids = new Set(items.map((c) => c.product + c.id));
  // One that shares another's answer is named under it, unless that one isn't here.
  const lead = items.filter((c) => !c.under || !ids.has(c.product + c.under));
  const told = lead.filter((c) => c.answer !== "none");
  const none = lead.filter((c) => c.answer === "none");
  const shown = [...(all ? told : told.slice(0, SHOWN)), ...(quiet ? none : [])];
  const more = told.length - Math.min(told.length, all ? told.length : SHOWN);
  return (
    <div>
      <ul>
        {shown.map((c) => {
          const id = c.product + c.id;
          const on = open === id;
          const n = shared.get(id) ?? 0;
          return (
            <li key={id} className="border-b border-border last:border-0">
              <button type="button" data-row="" aria-expanded={on} onClick={() => setOpen(on ? null : id)} className="-mx-2 flex w-[calc(100%+1rem)] items-baseline gap-3 rounded-item px-2 py-2.5 text-left outline-none transition-colors duration-150 hover:bg-surface focus-visible:ring-2 focus-visible:ring-ring/60">
                <span aria-hidden="true" className={cn("size-2 shrink-0 -translate-y-px rounded-full", ANSWER[c.answer].dot)} />
                <span className={cn("min-w-0 flex-1 text-sm text-foreground", !on && "truncate")}>
                  {c.name && <span className="text-muted-foreground">{c.name} </span>}
                  {plainChange(c.says)}
                </span>
                <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">{c.answer === "waiting" && c.ask ? `Can be told from ${monthDay(c.ask)}` : c.got || ANSWER[c.answer].says}</span>
                <span className="w-12 shrink-0 text-right text-xs text-muted-foreground tabular-nums">{monthDay(c.day)}</span>
              </button>
              {on && (
                <div className="space-y-3 pt-1 pb-4 pl-5">
                  <p className="max-w-[70ch] text-sm text-muted-foreground tabular-nums">
                    {ANSWER[c.answer].says}. {c.because}
                    {n > 0 && ` ${plural(n, "other change")} to the same pages around then ${n === 1 ? "shares" : "share"} this answer.`}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="secondary" onClick={() => onAsk(c)}>
                      Ask about it
                    </Button>
                    {c.about.slice(0, 3).map((a) => (
                      <Button key={a} size="sm" variant="ghost" onClick={() => onGo(c.product, a)}>
                        {partName(a)}
                      </Button>
                    ))}
                    {c.site && c.about[0] && !c.about[0].includes("*") && (
                      <a href={`https://${c.site}${c.about[0]}`} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1 rounded-full px-3 text-sm text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60">
                        Open the page <ExternalLink className="size-3.5" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {(more > 0 || none.length > 0) && (
        <div className="flex flex-wrap gap-x-5 pt-2 text-sm text-muted-foreground">
          {more > 0 && (
            <button type="button" onClick={() => setAll(true)} className="outline-none hover:text-foreground focus-visible:underline">
              Show {more} more
            </button>
          )}
          {none.length > 0 && (
            <button type="button" aria-expanded={quiet} onClick={() => setQuiet(!quiet)} className="outline-none hover:text-foreground focus-visible:underline">
              {quiet ? "Hide" : "Show"} {none.length} that made no clear difference
            </button>
          )}
        </div>
      )}
    </div>
  );
}
