// Many of one thing, each kind drawn for what it's read for: pages as who arrives and where they're
// lost, drafts as words to read, everything else as a plain dated list.

import { useState } from "react";
import type { Thing } from "@protocol/types.ts";
import { cn } from "@/lib/utils";
import { count, FOCUSABLE, SMALL, shortDay, type DrawProps } from "./draw";

const value = (t: Thing, id: string): number => {
  const v = t.values?.find((x) => x.id === id)?.value;
  return typeof v === "number" ? v : 0;
};

export function Pages({ things, picked, onPick }: DrawProps) {
  const [by, setBy] = useState<"views" | "rate">("views");
  const rows = things.map((t) => ({ t, views: value(t, "views"), clicks: value(t, "clicks"), rate: value(t, "views") ? value(t, "clicks") / value(t, "views") : 0 })).sort((a, b) => (by === "views" ? b.views - a.views : a.rate - b.rate));
  const top = Math.max(1, ...rows.map((r) => r.views));
  const [all, setAll] = useState(false);
  return (
    <div>
      <div className="mb-2 flex gap-3 text-sm">
        {([["views", "Most shown"], ["rate", "Loses most"]] as const).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={by === id} onClick={() => setBy(id)} className={cn("rounded-item", FOCUSABLE, by === id ? "font-medium" : "text-muted-foreground")}>{label}</button>
        ))}
      </div>
      <ul>
        {rows.slice(0, all ? 40 : 5).map(({ t, views, clicks, rate }) => {
          const on = picked.has(`${t.at}#`);
          return (
            <li key={t.at} data-thing={t.at}>
              <button type="button" aria-pressed={on} onClick={(e) => onPick(t.at, t.name, e.shiftKey || e.metaKey)} className={cn("block w-full rounded-item px-1 py-1.5 text-left hover:bg-surface", FOCUSABLE, on && "bg-selection/8 ring-2 ring-selection")}>
                <span className="flex items-baseline gap-3 text-sm">
                  <span className="min-w-0 flex-1 truncate">{t.name}</span>
                  <span className="shrink-0 text-muted-foreground tabular-nums">{count(clicks)} of {count(views)} a day clicked</span>
                  <span className="w-12 shrink-0 text-right font-medium tabular-nums">{(rate * 100).toPrecision(2)}%</span>
                </span>
                <span className="mt-1 block h-2 rounded-sm bg-foreground/10" style={{ width: `${Math.max(2, (views / top) * 100)}%` }}>
                  <span className="lab-measured block h-full rounded-sm" style={{ width: `${Math.min(100, Math.max(0.8, rate * 100))}%` }} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {!all && rows.length > 5 && <button type="button" className={cn(SMALL, "mt-2")} onClick={() => setAll(true)}>Show all {rows.length}</button>}
    </div>
  );
}

export function Drafts({ things, picked, onPick }: DrawProps) {
  const [open, setOpen] = useState<string | null>(null);
  const read = things.find((t) => t.at === open) ?? things[0];
  const words = read ? [read.says, ...(read.more ?? [])].filter(Boolean).join("\n\n") : "";
  if (!read) return <p className="text-sm text-muted-foreground">Nothing is drafted.</p>;
  return (
    <div className="grid gap-4 sm:grid-cols-[14rem_1fr]">
      <ul className="max-h-72 overflow-y-auto">
        {things.map((t) => (
          <li key={t.at}>
            <button type="button" aria-pressed={t.at === read.at} onClick={() => { setOpen(t.at); onPick(t.at, t.name); }} className={cn("block w-full rounded-item px-2 py-1.5 text-left text-sm", FOCUSABLE, t.at === read.at ? "bg-muted font-medium" : "hover:bg-surface", picked.has(`${t.at}#`) && "ring-2 ring-selection")}>
              <span className="block truncate">{t.name}</span>
              <span className="block text-xs font-normal text-muted-foreground">{t.state?.label}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="min-w-0 sm:border-l sm:border-border sm:pl-5">
        <p className="text-base font-medium">{read.name}</p>
        {words ? <p className="mt-2 max-h-64 overflow-y-auto text-sm leading-relaxed whitespace-pre-wrap">{words}</p> : <p className="lab-unknown mt-2 rounded-item px-3 py-6 text-sm text-muted-foreground">No words are kept with this one yet.</p>}
        <div className="mt-3 flex gap-2">
          {words && <button type="button" className={SMALL} onClick={() => void navigator.clipboard.writeText(words)}>Copy</button>}
          <span className="self-center text-xs text-muted-foreground">You send it, unless you've given authority for a connected tool to.</span>
        </div>
      </div>
    </div>
  );
}

export function Rows({ things, picked, onPick }: DrawProps) {
  const [all, setAll] = useState(false);
  const shown = all ? things : things.slice(0, 6);
  return (
    <div>
      <ul>
        {shown.map((t) => (
          <li key={t.at} data-thing={t.at} className="border-t border-border first:border-t-0">
            <button type="button" aria-pressed={picked.has(`${t.at}#`)} onClick={(e) => onPick(t.at, t.name, e.shiftKey || e.metaKey)} className={cn("flex w-full items-baseline gap-3 rounded-item px-1 py-2 text-left text-sm hover:bg-surface", FOCUSABLE, picked.has(`${t.at}#`) && "bg-selection/8 ring-2 ring-selection")}>
              {t.day && <span className="w-14 shrink-0 text-muted-foreground tabular-nums">{shortDay(t.day)}</span>}
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2">{t.name}</span>
                {t.says && t.says !== t.name && <span className="line-clamp-1 text-muted-foreground">{t.says}</span>}
              </span>
              {t.state && <span className="shrink-0 text-muted-foreground">{t.state.label}</span>}
            </button>
          </li>
        ))}
      </ul>
      {things.length > shown.length && <button type="button" className={cn(SMALL, "mt-2")} onClick={() => setAll(true)}>Show all {things.length}</button>}
      {!things.length && <p className="text-sm text-muted-foreground">Nothing here yet.</p>}
    </div>
  );
}
