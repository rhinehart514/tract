// What each kind of box looks like: a soft coloured tile with one plain icon. The same tile is the box
// itself when you see all of it, and sits in its corner up close, so you never lose which is which.

import { AppWindow, Bot, CalendarClock, CircleDollarSign, Clock, GitFork, Hand, List, PenLine, Search, Split, StickyNote, Tag, Target, Users, Zap, type LucideIcon } from "lucide-react";
import { LISTED, tends, type Box, type BoxKind, type Flow } from "@core/flow.ts";
import { isClock } from "@core/signals.ts";
import { createElement } from "react";
import { brandsOn } from "@core/brands.ts";
import { cn } from "@/lib/utils";
import { Logo } from "@/logos/Logo";

// What a box is called, its tile, and its dot where there's no room for one.
export const KINDS: Record<BoxKind, { says: string; dot: string; icon: LucideIcon }> = {
  signal: { says: "Happens", dot: "bg-(--area-experiments)", icon: Zap },
  people: { says: "People", dot: "bg-(--area-intelligence)", icon: Users },
  if: { says: "If", dot: "bg-(--area-distribution)", icon: GitFork },
  agent: { says: "Agent", dot: "bg-(--area-strategy)", icon: Bot },
  wait: { says: "Wait", dot: "bg-(--area-portfolio)", icon: Clock },
  yes: { says: "Your yes", dot: "bg-(--area-customer)", icon: Hand },
  page: { says: "Page", dot: "bg-(--area-intelligence)", icon: AppWindow },
  split: { says: "Test", dot: "bg-(--area-creative)", icon: Split },
  price: { says: "Price", dot: "bg-(--area-creative)", icon: Tag },
  money: { says: "Money", dot: "bg-(--area-revenue)", icon: CircleDollarSign },
  goal: { says: "Goal", dot: "bg-(--area-revenue)", icon: Target },
  note: { says: "Note", dot: "bg-(--area-operations)", icon: StickyNote },
};
// A rule in plain words. What's kept in the drawing is what it was written as.
export const ruleSays = (rule: string): string => rule.replace(/^tries over (\d+)$/i, (_, n: string) => `after ${Number(n) + 1} tries`);
const WRITES = /\b(write|draft|reply|letter|email|nudge|message|follow[ -]?up|answer)\b/i;
export const iconOf = (b: Box, f: Flow): LucideIcon => {
  if (b.kind === "signal") return b.sort === LISTED ? List : isClock(b.sort ?? "") ? CalendarClock : Zap;
  if (b.kind === "agent") return b.says || WRITES.test(b.job ?? "") ? PenLine : tends(f, b.id) ? Search : Bot;
  return KINDS[b.kind].icon;
};

export function Mark({ box, flow, big, className }: { box: Box; flow: Flow; big?: boolean; className?: string }) {
  // A box that names an outside tool wears its logo: you see where somebody comes from, and through what.
  const [brand] = brandsOn(box);
  return (
    <span aria-hidden="true" data-logo={brand} className={cn("grid shrink-0 place-items-center text-foreground", KINDS[box.kind].dot, big ? "size-full rounded-3xl" : "size-8 rounded-item", className)}>
      {brand ? <span className={cn("grid place-items-center bg-background", big ? "size-16 rounded-panel" : "size-6 rounded-sm")}><Logo brand={brand} className={big ? "size-9" : "size-4"} /></span> : createElement(iconOf(box, flow), { className: big ? "size-9" : "size-4", strokeWidth: big ? 1.6 : 1.8 })}
    </span>
  );
}

// A box seen from far off: what it is, what it's called, and how many got there.
export function Tile({ box, flow, count, down, zoom }: { box: Box; flow: Flow; count: number | null; down: boolean; zoom: number }) {
  return (
    <>
      <Mark box={box} flow={flow} big />
      {count !== null && (
        <span key={count} className="absolute -top-2.5 -right-2.5 grid h-8 min-w-8 place-items-center rounded-full bg-primary px-2 text-base font-medium text-primary-foreground tabular-nums">
          {count.toLocaleString()}
        </span>
      )}
      {/* The same size to read however far out it's seen from. */}
      <span
        style={{ fontSize: Math.min(26, 14 / zoom) }}
        className={cn("pointer-events-none absolute line-clamp-3 font-medium leading-tight text-foreground", down ? "top-1/2 left-[calc(100%+1rem)] w-44 -translate-y-1/2 text-left" : "top-[calc(100%+0.5rem)] left-1/2 w-32 -translate-x-1/2 text-center")}
      >
        {box.kind === "price" && box.val !== null ? `$${box.val.toLocaleString()} ${box.title.charAt(0).toLowerCase()}${box.title.slice(1)}` : box.title}
      </span>
    </>
  );
}
