// A goal's ideas on the table: the one that stands up best nearest and biggest, the rest behind it, the
// ones with more against them than for them lying back, and what was put away in a pile at the end.

import { Plus, Search } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRef, useState } from "react";
import type { Address, Can, Thing } from "@protocol/types.ts";
import { Button } from "@/components/ui/button";
import { useMedia } from "@/hooks/useMedia";
import { cn, plural } from "@/lib/utils";
import { Go } from "../Detail";
import { NO_SLIPS, rank, workOn, type Idea, type Slips } from "./read";
import { Behind, Blank, Near, type Carry } from "./Slab";

// Being read: where things will lie, before what they are.
export const Laying = () => (
  <div aria-hidden="true" className="grid animate-pulse gap-8 xl:grid-cols-12">
    <div className="h-80 rounded-panel bg-foreground/5 xl:col-span-7" />
    <div className="hidden content-start gap-8 pt-10 xl:col-span-5 xl:grid">
      <div className="mr-10 h-32 rounded-panel bg-foreground/5" />
      <div className="ml-10 h-32 rounded-panel bg-foreground/5" />
    </div>
  </div>
);

const FAR = 12;
export function Table({ things, slips, goal, onAct, onLeave }: { things: Thing[]; slips: Map<Address, Slips>; goal: Thing; onAct: (on: Thing, c: Can) => void; onLeave: (at: Address) => void }) {
  const { ideas, away, why } = rank(things);
  // With a mouse, an idea can be carried to the tray. A finger scrolls instead; the idea itself offers it.
  const mouse = useMedia("(pointer: fine) and (min-width: 1024px)");
  const [held, setHeld] = useState<Idea | null>(null);
  const tray = useRef<HTMLDivElement>(null);
  const carry: Carry | undefined = mouse ? {
    onHold: setHeld,
    onDrop: (i, x, y) => {
      const r = tray.current?.getBoundingClientRect();
      const put = i.thing.can?.find((c) => c.act === "put-away");
      if (r && put && x > r.left && x < r.right && y > r.top && y < r.bottom) onAct(i.thing, put);
    },
  } : undefined;
  const looking = workOn(goal);
  // Nothing tells them apart: none is drawn as if something did.
  const lead = why || ideas.length === 1 ? ideas[0] : undefined;
  const rest = lead ? ideas.slice(1) : ideas;
  const beside = lead ? rest.slice(0, 2) : [];
  const behind = lead ? rest.slice(2) : rest;
  // Enough to choose from; the rest when you've been through these.
  const [all, setAll] = useState(false);
  const far = all || behind.length <= FAR + 2 ? behind : behind.slice(0, FAR);
  const of = (at: Address) => slips.get(at) ?? NO_SLIPS;
  if (!ideas.length) return <><Empty goal={goal} looking={looking} onAct={(c) => onAct(goal, c)} /><Away things={away.map((i) => i.thing)} /></>;
  return (
    <div className="space-y-8">
      <div className="grid items-start gap-x-8 gap-y-8 xl:grid-cols-12">
        {lead && <div className={cn("min-w-0", beside.length ? "xl:col-span-7" : "xl:col-span-8")}><Near i={lead} slips={of(lead.at)} why={why} carry={carry} onLeave={onLeave} /></div>}
        {beside.length > 0 && (
          <div className="grid min-w-0 items-start gap-8 md:grid-cols-2 xl:col-span-5 xl:grid-cols-1 xl:pt-10">
            {beside.map((i, n) => <div key={i.at} className={cn("min-w-0", n ? "xl:ml-10" : "xl:mr-10")}><Behind i={i} slips={of(i.at)} carry={carry} onLeave={onLeave} /></div>)}
            {looking && beside.length < 2 && <Blank work={looking} className="min-h-40" />}
          </div>
        )}
        {looking && !beside.length && <Blank work={looking} className="min-h-40 xl:col-span-4" />}
      </div>
      {!lead && <p className="text-sm text-muted-foreground">Nothing tells these apart yet. A page that backs one, or its sums, would.</p>}
      {(far.length > 0 || (looking && beside.length > 1)) && (
        <div className={cn("grid items-start gap-x-6 gap-y-7 md:grid-cols-2", far.length > 6 ? "lg:grid-cols-3 xl:grid-cols-4" : "xl:grid-cols-3")}>
          {far.map((i) => <Behind key={i.at} i={i} slips={of(i.at)} small={far.length > 6} carry={carry} onLeave={onLeave} />)}
          {looking && beside.length > 1 && <Blank work={looking} className="min-h-32" />}
        </div>
      )}
      {far.length < behind.length && <Button variant="outline" size="sm" className="bg-slab pointer-coarse:min-h-11" onClick={() => setAll(true)}>Show {behind.length - far.length} more<span className="sr-only"> ideas</span></Button>}
      <Away things={away.map((i) => i.thing)} />
      <AnimatePresence>
        {held && (
          <motion.div ref={tray} key="tray" data-tray="" aria-hidden="true" initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 40 }} className="fixed inset-x-0 bottom-0 z-raised grid h-40 place-items-end justify-center rounded-t-frame bg-ground pb-6 text-sm font-medium text-foreground shadow-tray lg:left-60">
            Let go here to put it away
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Empty({ goal, looking, onAct }: { goal: Thing; looking: Address | null; onAct: (c: Can) => void }) {
  const explore = goal.can?.find((c) => c.act === "explore");
  const add = goal.can?.find((c) => c.act === "idea");
  return (
    <div className="grid gap-8 xl:grid-cols-12">
      <Blank work={looking} className="flex min-h-80 flex-col items-start justify-end gap-5 p-6 sm:p-8 xl:col-span-7">
        {looking ? <p className="max-w-[44ch] text-sm text-muted-foreground">Each idea lands here as soon as it has pages for and against it.</p> : (
          <>
            {explore && <p className="max-w-[48ch] text-sm leading-relaxed text-muted-foreground">{explore.then}</p>}
            <div className="flex flex-wrap gap-2">
              {explore && <Button className="pointer-coarse:min-h-11" onClick={() => onAct(explore)}><Search aria-hidden="true" />{explore.label}</Button>}
              {add && <Button variant="outline" className="bg-slab pointer-coarse:min-h-11" onClick={() => onAct(add)}><Plus aria-hidden="true" />{add.label}</Button>}
            </div>
          </>
        )}
      </Blank>
      <div aria-hidden="true" className="hidden content-start gap-8 pt-10 xl:col-span-5 xl:grid">
        <Blank className="mr-10 h-32" />
        <Blank className="ml-10 h-32" />
      </div>
    </div>
  );
}

function Away({ things }: { things: Thing[] }) {
  const [open, setOpen] = useState(false);
  if (!things.length) return null;
  return (
    <div className="space-y-3">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="group flex min-h-11 items-center gap-3 rounded-item text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60">
        <span aria-hidden="true" className="relative h-6 w-9">
          {things.slice(0, 3).map((t, n) => <span key={t.at} className="absolute inset-0 rounded-[5px] border border-foreground/15 bg-slab-back" style={{ translate: `${n * 2}px ${n * -3}px`, zIndex: -n }} />)}
        </span>
        {plural(things.length, "idea")} put away
      </button>
      {open && (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {things.map((t) => (
            <li key={t.at} className="rounded-tile bg-slab-back p-4 text-sm">
              <Go to={t.at} className="font-medium text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/60">{t.name}</Go>
              {t.more?.[0] && <p className="pt-1 text-xs text-muted-foreground">{t.more[0]}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
