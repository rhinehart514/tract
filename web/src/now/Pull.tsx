// What pages say about an idea, pulling on it from both sides: against on the left, for on the right,
// the way they sit on the scale. Only a page Tract opened and found the words on counts; the rest are
// kept underneath, saying why they don't.

import { useState } from "react";
import type { Address, Can, Thing } from "@protocol/types.ts";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { useList } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { text } from "./Track";
import { hashOf } from "./where";

const LINK = "underline decoration-border underline-offset-4 outline-none hover:decoration-foreground focus-visible:rounded-item focus-visible:ring-2 focus-visible:ring-foreground pointer-coarse:inline-block pointer-coarse:py-3";
const FEW = 4;

export function Pull({ at, given, total, pages, tick, wrong, onAct }: { at: Address; given: Thing[]; total: number; pages: { for: number; against: number }; tick: number; wrong: string; onAct: (on: Thing, c: Can) => void }) {
  const { list, error, retry } = useList(at, "evidence", total > 0 ? 4 : 0, tick);
  const all = list?.things ?? given;
  const counts = (way: string) => all.filter((e) => e.state?.id === way);
  const rest = all.filter((e) => e.state?.id !== "for" && e.state?.id !== "against");
  return (
    <section aria-label="What pages say" data-kind="evidence" className="space-y-8">
      {error && <p role="alert" className="text-sm">Couldn't read what pages say. {error.message} <button type="button" className={LINK} onClick={retry}>Try again</button></p>}
      {total > 0 && !all.length && !error ? <Skeleton className="h-40 w-full" /> : (
        <div className="grid gap-x-12 gap-y-10 md:grid-cols-2">
          <Column way="against" pages={pages.against} things={counts("against")} onAct={onAct}>
            {wrong && <p className="border-b border-scale py-4 text-sm"><span className="font-semibold">Wrong if</span> <span className="text-muted-foreground">{wrong}</span></p>}
          </Column>
          <Column way="for" pages={pages.for} things={counts("for")} onAct={onAct} />
        </div>
      )}
      {rest.length > 0 && (
        <div>
          <h3 className="pb-1 text-sm font-semibold">{rest.length} not counted</h3>
          <ul>{rest.map((e) => <Uncounted key={e.at} e={e} onAct={onAct} />)}</ul>
        </div>
      )}
    </section>
  );
}

function Column({ way, pages, things, onAct, children }: { way: "for" | "against"; pages: number; things: Thing[]; onAct: (on: Thing, c: Can) => void; children?: React.ReactNode }) {
  const [all, setAll] = useState(false);
  const ink = way === "for" ? "text-for" : "text-against";
  return (
    <div>
      <h3 className={cn("flex items-baseline gap-2 border-t-4 pt-2", things.length ? cn(ink, way === "for" ? "border-for" : "border-against") : "border-scale text-muted-foreground")}>
        <span className="figure-row">{pages}</span>
        <span className="title-row">{pages === 1 ? "page" : "pages"} {way}</span>
        {/* Two quotes from one page are still one page. */}
        {things.length > pages && <span className="text-xs text-muted-foreground">{things.length} quotes</span>}
      </h3>
      {children}
      {!things.length && <p className="py-4 text-sm text-muted-foreground">No page {way} it yet.</p>}
      <ul>
        {things.slice(0, all ? undefined : FEW).map((e) => (
          <li key={e.at} data-at={e.at} className="group/e border-b border-scale py-4">
            <a href={hashOf(e.at)} data-row="name" className="block text-[0.9375rem] leading-snug font-medium wrap-anywhere text-foreground underline-offset-4 outline-none hover:underline focus-visible:rounded-item focus-visible:ring-2 focus-visible:ring-foreground">{e.name}</a>
            <p className="pt-1 text-sm wrap-anywhere text-muted-foreground">{e.says}</p>
            <Foot e={e} onAct={onAct} />
          </li>
        ))}
      </ul>
      {!all && things.length > FEW && <Button size="sm" variant="ghost" className="mt-2 -ml-3.5 pointer-coarse:min-h-11" onClick={() => setAll(true)}>Show {things.length - FEW} more<span className="sr-only"> {way} it</span></Button>}
    </div>
  );
}

const Foot = ({ e, onAct }: { e: Thing; onAct: (on: Thing, c: Can) => void }) => (
  <p className="flex flex-wrap items-center gap-x-4 pt-1.5 text-xs text-muted-foreground">
    {e.open ? <a href={e.open.url} target="_blank" rel="noreferrer" aria-label={`${e.open.label}, in a new tab`} className={cn(LINK, "text-foreground")}>{text(e, "site") || e.open.label}</a> : text(e, "site")}
    {e.can?.map((c) => <button key={c.act} type="button" aria-label={`${c.label}: ${e.name}`} onClick={() => onAct(e, c)} className={cn(LINK, "decoration-transparent hover:text-foreground")}>{c.label}</button>)}
  </p>
);

const Uncounted = ({ e, onAct }: { e: Thing; onAct: (on: Thing, c: Can) => void }) => (
  <li data-at={e.at} className="border-t border-scale py-3">
    <p className="text-sm wrap-anywhere text-muted-foreground"><a href={hashOf(e.at)} data-row="name" className="underline-offset-4 outline-none hover:underline focus-visible:rounded-item focus-visible:ring-2 focus-visible:ring-foreground">{e.name}</a></p>
    <p className="pt-0.5 text-xs font-medium text-foreground">{e.state?.label}</p>
    <Foot e={e} onAct={onAct} />
  </li>
);
