// Opening a product after a while: what happened since you last looked, one thing at a time. Each
// step brings its card to the middle of the board and offers its one action; → or Enter moves on,
// ← goes back, Esc finishes. When it's done (or skipped), you're on the board.

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useKeys } from "@/hooks/useKeys";
import { modalOpen, typing } from "@/components/patterns/FloatPanel";
import { Button } from "@/components/ui/button";

export type CatchUpStep = { id: string; card: string | null; kicker: string; body: ReactNode };

const SEEN = (product: string) => `tract:seen:${product}`;
// How long away counts as "a while": shorter than this, opening the product goes straight to the board.
const AWAY_MS = 60 * 60 * 1000;
// How long on the board counts as having looked: less than this (a reload, a glance) and leaving
// doesn't move "last seen", so the catch-up still waits for you.
export const LOOKED_MS = 20 * 1000;

export const lastSeen = (product: string): number => Number(localStorage.getItem(SEEN(product)) ?? 0);
export const markSeen = (product: string) => localStorage.setItem(SEEN(product), String(Date.now()));
export const awayLongEnough = (product: string, now: number) => now - lastSeen(product) > AWAY_MS;

export const sinceWords = (ms: number): string => {
  if (!ms) return "Since you started";
  const days = Math.floor((Date.now() - ms) / 86_400_000);
  if (days < 1) return "Since earlier today";
  if (days === 1) return "Since yesterday";
  if (days < 7) return `Since ${new Date(ms).toLocaleDateString(undefined, { weekday: "long" })}`;
  return `Since ${new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
};

export function CatchUp({ product, steps, onFocus, onDone }: { product: string; steps: CatchUpStep[]; onFocus: (card: string | null) => void; onDone: () => void }) {
  const [at, setAt] = useState(0);
  const [from] = useState(() => lastSeen(product));
  const reduce = useReducedMotion();
  const step = steps[Math.min(at, steps.length - 1)];
  const finish = () => {
    markSeen(product);
    onDone();
  };
  const go = (d: number) => {
    const next = at + d;
    if (next >= steps.length) return finish();
    setAt(Math.max(0, next));
  };
  useEffect(() => {
    onFocus(step?.card ?? null);
  }, [step, onFocus]);
  // Registered once (useKeys): the board re-renders on Escape, and a listener swapped mid-key never hears it.
  useKeys(
    (e: KeyboardEvent) => {
      if (typing(e.target) || modalOpen()) return;
      if (e.key === "ArrowRight" || (e.key === "Enter" && !(e.target as HTMLElement).closest("button"))) {
        e.preventDefault();
        e.stopPropagation();
        go(1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        e.stopPropagation();
        go(-1);
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        finish();
      }
    },
    { capture: true },
  );
  if (!step) return null;
  return (
    <section aria-label="Catch up" className="pointer-events-auto w-[min(480px,calc(100vw-2rem))] overflow-hidden rounded-panel bg-background shadow-float ring-1 ring-border">
      <header className="flex items-center gap-2 border-b border-border px-4 py-2.5">
        <h2 className="text-sm font-semibold">{sinceWords(from)}</h2>
        <span className="text-xs text-muted-foreground tabular-nums">
          {at + 1} of {steps.length}
        </span>
        <span className="ml-auto flex gap-0.5" aria-hidden="true">
          {steps.map((s, i) => (
            <span key={s.id} className={i === at ? "h-1 w-4 rounded-full bg-foreground" : i < at ? "h-1 w-1.5 rounded-full bg-foreground/40" : "h-1 w-1.5 rounded-full bg-border"} />
          ))}
        </span>
        <Button variant="ghost" size="icon" className="size-7" aria-label="Skip to the board" onClick={finish}>
          <X />
        </Button>
      </header>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div key={step.id} initial={reduce ? { opacity: 0 } : { opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={reduce ? { opacity: 0 } : { opacity: 0, x: -24 }} transition={{ type: "spring", stiffness: 420, damping: 38 }} className="space-y-2 px-4 py-3.5">
          <p className="text-xs font-medium text-muted-foreground">{step.kicker}</p>
          {step.body}
        </motion.div>
      </AnimatePresence>
      <footer className="flex items-center gap-2 border-t border-border px-3 py-2">
        <Button variant="ghost" size="sm" disabled={at === 0} onClick={() => go(-1)}>
          <ArrowLeft className="rtl:-scale-x-100" /> Back
        </Button>
        <span className="flex-1 text-center text-xs text-muted-foreground">← → to move · Esc to finish</span>
        <Button size="sm" onClick={() => go(1)}>
          {at + 1 === steps.length ? "Done" : "Next"} <ArrowRight className="rtl:-scale-x-100" />
        </Button>
      </footer>
    </section>
  );
}
