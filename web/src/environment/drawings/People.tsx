// Who has the problem, each with why they fit in their own words. Along the top is where they've got
// to: the empty places are the work that's left.

import { useState } from "react";
import type { Thing } from "@protocol/types.ts";
import { cn } from "@/lib/utils";
import { FOCUSABLE, SMALL, shortDay, type DrawProps } from "./draw";
import { askInput, setHere } from "../../lab/shell/ctx";
import { useWidth } from "./useWidth";

const STAGES: [string, string, string[]][] = [
  ["found", "Found", []],
  ["told", "Written to", ["told", "tried", "paid", "left", "waiting-on-you"]],
  ["answered", "Answered", ["tried", "paid", "waiting-on-you"]],
  ["tried", "Tried it", ["tried", "paid"]],
  ["paid", "Paid", ["paid"]],
];
const quoteOf = (s: string) => /“([^”]*)”?/.exec(s)?.[1] ?? s.replace(/^Said [A-Z][a-z]+ \d+: /, "");
const linkOf = (t: Thing) => /\((?:[^,()]+, )?(https?:\/\/[^)\s]+)\)/.exec((t.more ?? []).join(" "))?.[1];

export function People({ surface, things, total, picked, onPick }: DrawProps) {
  const [stage, setStage] = useState("found");
  const [all, setAll] = useState(false);
  const [ref, width] = useWidth();
  const columns = width > 880 ? 3 : width > 520 ? 2 : 1;
  const inStage = (id: string) => {
    const states = STAGES.find((s) => s[0] === id)?.[2] ?? [];
    return states.length ? things.filter((t) => states.includes(t.state?.id ?? "")) : things;
  };
  const list = inStage(stage);
  const found = Number(/^([\d,]+) (?:on file|people found|person found)/.exec(surface.says ?? "")?.[1]?.replace(/,/g, "") ?? 0) || total || things.length;
  const shown = all ? list : list.slice(0, columns * 3);
  const chosen = list.filter((t) => picked.has(`${t.at}#`));
  const pickShown = () => {
    setHere({ selection: shown.map((t) => ({ at: t.at, name: t.name })) });
    askInput();
  };
  return (
    <div ref={ref} className="space-y-4">
      {surface.id !== "brief" && (
        <div role="tablist" aria-label="Where they've got to" className="flex overflow-x-auto">
          {STAGES.map(([id, label]) => {
            // More can be found than are brought here: the count is the record's.
            const n = id === "found" ? found : inStage(id).length;
            return (
              <button key={id} type="button" role="tab" aria-selected={stage === id} onClick={() => setStage(id)} className={cn("min-w-24 flex-1 border-t-4 pt-1.5 text-left", FOCUSABLE, n ? "border-foreground" : "border-dashed border-border", stage === id ? "bg-muted/60" : "hover:bg-muted/40")}>
                <span className="block text-2xl font-medium tracking-tight tabular-nums">{n}</span>
                <span className="block text-sm text-muted-foreground">{label}</span>
              </button>
            );
          })}
        </div>
      )}
      {!list.length && <p className="text-sm text-muted-foreground">Nobody is marked here yet. Writing to someone is yours; mark it and they move along.</p>}
      <ul className="grid gap-x-6" style={{ gridTemplateColumns: `repeat(${surface.id === "brief" ? Math.min(2, columns) : columns}, minmax(0, 1fr))` }}>
        {shown.map((t) => {
          const why = surface.why?.[t.at] ?? t.says;
          const on = picked.has(`${t.at}#`);
          const link = linkOf(t);
          return (
            <li key={t.at} data-thing={t.at} className={cn("border-t border-border py-3", on && "-mx-2 rounded-tile border-transparent bg-selection/8 px-2 ring-2 ring-selection")}>
              <button type="button" aria-pressed={on} onClick={(e) => onPick(t.at, t.name, e.shiftKey || e.metaKey)} className={cn("block w-full rounded-item text-left", FOCUSABLE)}>
                <span className={cn("block text-sm leading-relaxed wrap-anywhere text-foreground", surface.id === "brief" ? "" : "line-clamp-4")}>{surface.id === "brief" ? why : quoteOf(why)}</span>
              </button>
              <p className="mt-1.5 flex items-baseline gap-2 text-xs text-muted-foreground">
                <span className="min-w-0 truncate">{t.name}</span>
                {t.day && <span className="shrink-0">{shortDay(t.day)}</span>}
                {t.state && t.state.id !== "asked" && <span className="shrink-0 text-foreground">{t.state.label}</span>}
                {link && <a href={link} target="_blank" rel="noreferrer" className="ml-auto shrink-0 underline underline-offset-4">Source</a>}
              </p>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap gap-2">
        {list.length > shown.length && <button type="button" className={SMALL} onClick={() => setAll(true)}>Show all {list.length}</button>}
        {surface.id !== "brief" && shown.length > 1 && !chosen.length && <button type="button" className={SMALL} onClick={pickShown}>Ask about these {shown.length}</button>}
      </div>
    </div>
  );
}
