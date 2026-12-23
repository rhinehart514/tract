// On a phone, what waits on you is a deck: one item at a time on a card, the next ones peeking
// behind it. Swipe (or the arrows) to move between them; each card has its own actions. After the
// swipeable Card Stack on 21st.dev. "See all" shows the plain list.

import { AnimatePresence, motion, useReducedMotion, type PanInfo } from "motion/react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import type { Bet, GateItem } from "@core/types.ts";
import { Button } from "@/components/ui/button";
import { Gate, type GateActions } from "../Gate";
import { Cleared } from "./Panels";

export function InboxDeck({ product, items, cleared, bet, actions, onChanged, jump }: { cleared: GateItem | null; product: string; items: GateItem[]; bet: Bet | null; actions: GateActions; onChanged: () => void; jump: { id: string } | null }) {
  const [at, setAt] = useState(0);
  const [dir, setDir] = useState(1);
  const [list, setList] = useState(false);
  const reduce = useReducedMotion();
  // Something else on the page asked for one item (the Product view's Decide): bring it to the front.
  const [jumped, setJumped] = useState(jump);
  if (jump !== jumped) {
    setJumped(jump);
    const to = items.findIndex((t) => t.id === jump?.id);
    if (to >= 0) {
      setList(false);
      setAt(to);
    }
  }
  if (items.length === 0)
    return (
      <>
        <p className="rounded-panel px-4 py-5 text-sm text-muted-foreground ring-1 ring-border">All clear. Nothing waits on you.</p>
        <Cleared item={cleared} />
      </>
    );
  const i = Math.min(at, items.length - 1);
  const item = items[i];
  const go = (d: number) => {
    setDir(d);
    setAt((i + d + items.length) % items.length);
  };
  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (Math.abs(info.offset.x) > 80 || Math.abs(info.velocity.x) > 500) go(info.offset.x < 0 ? 1 : -1);
  };
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 px-1">
        <h2 className="flex-1 text-sm font-medium text-muted-foreground">
          Waiting on you · {items.length}
        </h2>
        <button type="button" onClick={() => setList((x) => !x)} className="text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:underline">
          {list ? "One at a time" : "See all"}
        </button>
      </div>
      {list ? (
        <Gate product={product} items={items} bet={bet} onChanged={onChanged} actions={actions} />
      ) : (
        <>
          <div className="relative">
            {items.length > 2 && <div aria-hidden="true" className="absolute inset-x-6 -bottom-3 h-8 rounded-[22px] bg-background opacity-50 shadow-card" />}
            {items.length > 1 && <div aria-hidden="true" className="absolute inset-x-3 -bottom-1.5 h-8 rounded-[22px] bg-background opacity-80 shadow-card" />}
            <AnimatePresence mode="popLayout" initial={false} custom={dir}>
              <motion.div
                key={item?.id}
                custom={dir}
                drag={reduce ? false : "x"}
                dragConstraints={{ left: 0, right: 0 }}
                dragElastic={0.6}
                onDragEnd={onDragEnd}
                initial={reduce ? { opacity: 0 } : { opacity: 0, x: 40 * dir, rotate: 2 * dir }}
                animate={{ opacity: 1, x: 0, rotate: 0 }}
                exit={reduce ? { opacity: 0 } : { opacity: 0, x: -60 * dir, rotate: -3 * dir }}
                transition={{ type: "spring", stiffness: 420, damping: 36 }}
                className="relative rounded-[22px] bg-background p-5 shadow-card ring-1 ring-border/60 touch-pan-y"
              >
                {item && <Gate flat product={product} items={[item]} bet={bet} onChanged={onChanged} actions={actions} />}
              </motion.div>
            </AnimatePresence>
          </div>
          {items.length > 1 && (
            <div className="flex items-center justify-center gap-3 pt-2">
              <Button variant="outline" size="icon" className="size-10" aria-label="Previous" onClick={() => go(-1)}>
                <ChevronLeft />
              </Button>
              <span className="min-w-16 text-center text-sm text-muted-foreground tabular-nums">
                {i + 1} of {items.length}
              </span>
              <Button variant="outline" size="icon" className="size-10" aria-label="Next" onClick={() => go(1)}>
                <ChevronRight />
              </Button>
            </div>
          )}
        </>
      )}
      <Cleared item={cleared} />
    </div>
  );
}
