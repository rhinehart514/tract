// Competing claims, each with what's on record for it on one side, against it on the other, and what
// nobody knows as an open outline. Touch a mark to read where it's from.

import { useState } from "react";
import { cn } from "@/lib/utils";
import { dataIn, FOCUSABLE, type DrawProps } from "./draw";
import { useWidth } from "./useWidth";

interface Source { says: string; at?: string; url?: string }
interface Claim { id: string; says: string; for: Source[]; against: Source[]; unknown: string[] }

export function Claims({ things, picked, onPick }: DrawProps) {
  const [open, setOpen] = useState<string | null>(null);
  const [ref, width] = useWidth();
  const narrow = width > 0 && width < 620;
  const marks = (claim: Claim, side: "for" | "against", list: Source[]) => (
    <div className={cn("flex flex-wrap items-center gap-1", side === "against" ? "" : narrow ? "" : "justify-end")}>
      {list.map((s, i) => {
        const key = `${claim.id}/${side}/${i}`;
        return <button key={key} type="button" aria-label={`${side === "for" ? "For" : "Against"}: ${s.says}`} aria-expanded={open === key} onClick={() => setOpen(open === key ? null : key)} className={cn("size-5 rounded-sm pointer-coarse:size-8", FOCUSABLE, side === "for" ? "lab-measured" : "border-2 border-foreground bg-background", open === key && "ring-2 ring-selection")} />;
      })}
      {!list.length && <span className="text-xs text-muted-foreground">{side === "for" ? "nothing for" : "nothing against"}</span>}
    </div>
  );
  return (
    <div ref={ref}>
      {!narrow && (
        <div className="grid grid-cols-[9rem_1fr_9rem] gap-4 pb-1 text-xs text-muted-foreground">
          <span className="text-right">For it</span>
          <span />
          <span>Against it</span>
        </div>
      )}
      <ul>
        {things.map((t) => {
          const c = dataIn<Claim>(t);
          if (!c) return null;
          const read = open?.startsWith(`${c.id}/`) ? (open.split("/")[1] === "for" ? c.for : c.against)[Number(open.split("/")[2])] : null;
          const on = picked.has(`${t.at}#`);
          const middle = (
            <div className={cn("min-w-0", !narrow && "border-x border-border px-4")}>
              <button type="button" aria-pressed={on} onClick={(e) => onPick(t.at, c.says, e.shiftKey || e.metaKey)} className={cn("rounded-item text-left text-base leading-snug", FOCUSABLE, on && "bg-selection/10 ring-2 ring-selection")}>{c.says}</button>
              {c.unknown.map((u) => <p key={u} className="lab-unknown mt-2 rounded-item px-2.5 py-1.5 text-sm text-muted-foreground">{u}</p>)}
              {read && (
                <p className="lab-rise mt-2 rounded-item bg-muted px-2.5 py-1.5 text-sm">
                  {read.says}
                  {read.url && <> <a className="underline underline-offset-4" href={read.url} target="_blank" rel="noreferrer">Source</a></>}
                </p>
              )}
            </div>
          );
          return (
            <li key={t.at} data-thing={t.at} className="border-t border-border py-4 first:border-t-0">
              {narrow ? (
                <>
                  {middle}
                  <div className="mt-2 flex justify-between gap-3">
                    {marks(c, "for", c.for)}
                    {marks(c, "against", c.against)}
                  </div>
                </>
              ) : (
                <div className="grid grid-cols-[9rem_1fr_9rem] items-start gap-4">
                  {marks(c, "for", c.for)}
                  {middle}
                  {marks(c, "against", c.against)}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
