// An idea as an object on the table. What it stands on is its evidence: one sheet for each page Tract
// found backing it, so a guess lies flat. Its slips stick out from under it, for on the left and against
// on the right. The nearest one says it all; the ones behind say what tells them apart.

import { motion } from "motion/react";
import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { money, workOut } from "@core/ideas.ts";
import type { Address } from "@protocol/types.ts";
import { prefetch } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { Shape } from "../Tone";
import { hashOf } from "../where";
import { Hand } from "./Hand";
import type { Idea, Slips } from "./read";
import { Ends, Stack, type Way } from "./Slip";

// One sheet for each page, edge on, as many as can be told apart.
type Vars = CSSProperties & Record<`--${string}`, string>;
export const sheets = (pages: number): Vars => {
  const n = Math.min(pages, 5);
  const edges = Array.from({ length: n }, (_, i) => `0 ${i * 4 + 3}px 0 -0.5px var(--slab), 0 ${i * 4 + 4}px 0 -0.5px var(--slab-side)`);
  return n ? { "--stack": edges.join(", ") } : {};
};

export const SETTLE = { type: "spring", stiffness: 260, damping: 30 } as const;

// A sum of guesses is underlined like something pencilled in, and has no cents: they'd claim more than
// anyone knows. The inspector has it to the cent.
export const roughly = (n: number): string => money(Math.abs(n) < 10 ? n : Math.round(n));
export const Guess = ({ n, className }: { n: number; className?: string }) => (
  <span className={cn("underline decoration-dashed decoration-1 tabular-nums underline-offset-[0.2em]", n < 0 ? "text-destructive decoration-destructive/50" : "text-foreground decoration-foreground/35", className)}>{roughly(n)}</span>
);
export const Tag = ({ children, className }: { children: string; className?: string }) => (
  <span className={cn("inline-flex items-center gap-2 rounded-[6px] bg-foreground py-1.5 pr-3 pl-2 text-sm font-medium whitespace-nowrap text-background shadow-slip", className)}>
    <span aria-hidden="true" className="size-2 rounded-full bg-ground shadow-tray" />
    <span className="sr-only">Price: </span>
    {children}
  </span>
);

// Picked up and carried: how an idea is put away by hand. It goes back where it was unless it's let go
// over the tray, and a carried idea isn't opened by the same press.
export interface Carry {
  onHold: (i: Idea | null) => void;
  onDrop: (i: Idea, x: number, y: number) => void;
}
function Thing({ i, carry, children }: { i: Idea; carry?: Carry | undefined; children: ReactNode }) {
  const [held, setHeld] = useState(false);
  const moved = useRef(false);
  return (
    <motion.article
      // Moved, never stretched: words that change width while you read them aren't paper.
      layout="position"
      layoutId={i.at}
      transition={SETTLE}
      data-at={i.at}
      drag={carry !== undefined}
      dragSnapToOrigin
      dragMomentum={false}
      whileDrag={{ scale: 1.02, rotate: 1.2 }}
      onDragStart={() => { moved.current = true; setHeld(true); carry?.onHold(i); }}
      onDragEnd={(_, d) => { carry?.onDrop(i, d.point.x - window.scrollX, d.point.y - window.scrollY); setHeld(false); carry?.onHold(null); window.setTimeout(() => (moved.current = false), 0); }}
      onClickCapture={(e) => { if (moved.current) { e.preventDefault(); e.stopPropagation(); } }}
      className={cn("picks-up relative min-w-0", held && "z-card-drag")}
    >
      {children}
    </motion.article>
  );
}

const Name = ({ i, onLeave, className }: { i: Idea; onLeave: (at: Address) => void; className: string }) => (
  <h2 className={className}>
    {/* The whole object opens it; the name is what's announced. */}
    <a href={hashOf(i.at)} draggable={false} data-row="name" onPointerEnter={() => prefetch(i.at)} onPointerDown={() => prefetch(i.at)} onFocus={() => prefetch(i.at)} onClick={() => onLeave(i.at)} className="wrap-anywhere outline-none after:absolute after:inset-0 after:rounded-panel focus-visible:after:ring-2 focus-visible:after:ring-selection">{i.thing.name}</a>
  </h2>
);
const Doing = ({ i }: { i: Idea }) => {
  const s = i.thing.state;
  return s && ["tried", "working"].includes(s.id) ? <p className={cn("flex items-center gap-1 text-xs font-medium", s.tone === "good" ? "text-success" : "text-foreground")}><Shape tone={s.tone} />{s.label}</p> : null;
};
const range = (i: Idea) => (i.sums && i.sums.buy > 0 ? [i.sums.buy / 2, Math.min(100, i.sums.buy * 2)].map((buy) => workOut({ ...(i.sums ?? { people: 0, price: 0, cost: 0 }), buy }).left) : null);

export function Near({ i, slips, why, carry, onLeave }: { i: Idea; slips: Slips; why: string | null; carry?: Carry | undefined; onLeave: (at: Address) => void }) {
  const r = range(i);
  const any = slips.for.length + slips.against.length > 0;
  return (
    <Thing i={i} carry={carry}>
      <div className="slab relative z-raised rounded-panel" data-lift="near" style={sheets(i.for)}>
        {i.price && <Tag className="absolute -top-3.5 right-6">{i.price}</Tag>}
        <div className={cn("space-y-6 p-6 sm:p-9", any && "pb-16 sm:pb-22")}>
          <div className="space-y-2">
            {why && <p className="text-sm text-muted-foreground">{why}</p>}
            <Name i={i} onLeave={onLeave} className="max-w-[24ch] text-name font-medium tracking-tight text-balance text-foreground" />
            <Doing i={i} />
          </div>
          {i.left !== null ? (
            <div className="flex flex-wrap items-end gap-x-5 gap-y-2">
              <p className="text-figure font-medium tracking-tighter max-sm:text-6xl"><Guess n={i.left} /></p>
              <p className="pb-0.5 text-sm text-muted-foreground tabular-nums">
                {i.left < 0 ? "lost" : "left"} in the first month, if the guesses hold
                {r && <span className="block">{roughly(r[0] ?? 0)} if half as many buy, {roughly(r[1] ?? 0)} if twice</span>}
              </p>
            </div>
          ) : <p className="text-sm text-muted-foreground">Nobody has done the sums yet.</p>}
          {/* On a phone what stands for and against it comes sooner; this is a tap away. */}
          <p className={cn("line-clamp-3 max-w-[52ch] text-sm leading-relaxed text-foreground", any && "max-sm:hidden")}>{i.thing.says}</p>
        </div>
      </div>
      {any && (
        <div className="relative z-raised -mt-10 grid items-start gap-x-5 gap-y-4 px-4 pb-3 sm:-mt-12 sm:grid-cols-2 sm:px-8">
          <Stack key={`f${slips.for.length}`} way="for" slips={slips.for} about={i.thing.name} />
          <Stack key={`a${slips.against.length}`} way="against" slips={slips.against} about={i.thing.name} />
        </div>
      )}
      {i.work && <Hand work={i.work} />}
    </Thing>
  );
}

export function Behind({ i, slips, small = false, carry, onLeave }: { i: Idea; slips: Slips; small?: boolean; carry?: Carry | undefined; onLeave: (at: Address) => void }) {
  const all: { way: Way; slip: Slips["for"][number] }[] = [...slips.for.map((slip) => ({ way: "for" as const, slip })), ...slips.against.map((slip) => ({ way: "against" as const, slip }))];
  // It speaks the side that decided it, until you pull another.
  const [pulled, setPulled] = useState("");
  const top = all.find((x) => x.slip.at === pulled) ?? all.find((x) => x.way === (i.back ? "against" : "for")) ?? all[0];
  return (
    <Thing i={i} carry={carry}>
      <div className="slab relative z-raised rounded-panel" data-lift={i.back || !i.for ? "flat" : "rest"} data-back={i.back ? "" : undefined} style={sheets(i.for)}>
        <div className={cn("space-y-3 p-5", all.length > 0 && "pb-6")}>
          <div className="flex items-start gap-4">
            <div className="min-w-0 flex-1 space-y-1.5">
              <Name i={i} onLeave={onLeave} className="line-clamp-3 text-sm font-medium text-balance text-foreground" />
              <Doing i={i} />
            </div>
            <p className="text-right">
              {i.left !== null ? <Guess n={i.left} className="text-xl font-medium tracking-tight" /> : <span className="text-xs text-muted-foreground">No sums yet</span>}
              {i.price && <span className="block pt-1 text-xs whitespace-nowrap text-muted-foreground">{i.price}</span>}
            </p>
          </div>
          {top ? <p className="line-clamp-2 min-h-10 text-sm wrap-anywhere text-foreground">{top.slip.says}</p> : !small && <p className="line-clamp-2 text-sm text-muted-foreground">{i.thing.says}</p>}
        </div>
      </div>
      {top && <Ends all={all} picked={top.slip.at} onPick={setPulled} />}
      {i.work && <Hand work={i.work} />}
    </Thing>
  );
}

// Where the next one will land: the shape of an idea with nothing in it.
export const Blank = ({ children, work, className }: { children?: ReactNode; work?: Address | null; className?: string }) => (
  <div className={cn("relative rounded-panel p-6", !work && "border border-dashed border-foreground/25", className)}>
    {children}
    {work && <Hand work={work} />}
  </div>
);
