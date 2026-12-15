// A panel that floats over the board without blocking it: the card editor and whatever the bar
// opens above itself. A non-modal dialog: it has a name, focus moves into it when it opens
// (unless you're typing somewhere else) and goes back where it came from when it closes, and
// it grows from where it was opened and fades on the way out. Render it inside AnimatePresence.
// The board's own keys keep working while one is open (it carries data-canvas-panel).

import { motion, useIsPresent, useReducedMotion, type TargetAndTransition } from "motion/react";
import type * as React from "react";
import { useEffect, useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/utils";

// Where it grows from: the bar below it, or the card to its left or right.
type Origin = "bottom" | "left" | "right" | "top";

// The person is typing in a field (or anything editable): keys belong to it, not the board.
export const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);

// A modal dialog (a sheet, a confirm) is open: the board's keys stand down. Panels don't count.
// One already closing (still fading out) doesn't count, so a key pressed right after it closes reaches the board.
// A toast (aria-modal="false") never counts: keys keep working while it shows.
export const modalOpen = () => Boolean(document.querySelector('[role="dialog"]:not([data-canvas-panel]):not([data-ending-style]):not([aria-modal="false"]), [role="alertdialog"]:not([data-ending-style])'));

const FROM: Record<Origin, { x: number; y: number; origin: string }> = {
  bottom: { x: 0, y: 8, origin: "50% 100%" },
  top: { x: 0, y: -8, origin: "50% 0%" },
  left: { x: -10, y: 0, origin: "0% 0%" },
  right: { x: 10, y: 0, origin: "100% 0%" },
};

const SPRING = { type: "spring", stiffness: 520, damping: 40, mass: 0.8 } as const;

export function FloatPanel({
  label,
  labelledBy,
  origin = "bottom",
  autoFocus = true,
  returnFocus,
  className,
  style,
  children,
}: {
  label?: string;
  labelledBy?: string;
  origin?: Origin;
  autoFocus?: boolean;
  // Where focus goes when it closes; by default, wherever it was when it opened.
  returnFocus?: () => HTMLElement | null;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const before = useRef<HTMLElement | null>(null);
  const present = useIsPresent();
  const reduce = useReducedMotion();
  const from = FROM[origin];

  // Only on open: later renders never move focus.
  const opened = useRef(false);
  useLayoutEffect(() => {
    if (opened.current) return;
    opened.current = true;
    const el = ref.current;
    const active = document.activeElement;
    before.current = active instanceof HTMLElement ? active : null;
    // Something inside already took focus (a new card's name), or you're typing elsewhere.
    if (!autoFocus || !el || el.contains(active) || typing(active)) return;
    el.focus({ preventScroll: true });
  });

  const back = useRef(returnFocus);
  useLayoutEffect(() => {
    back.current = returnFocus;
  });
  useEffect(() => {
    if (present) return;
    const el = ref.current;
    const active = document.activeElement;
    if (active && active !== document.body && !el?.contains(active)) return;
    const to = back.current?.() ?? before.current;
    if (to?.isConnected) to.focus({ preventScroll: true });
  }, [present]);

  const hidden: TargetAndTransition = reduce ? { opacity: 0 } : { opacity: 0, scale: 0.97, x: from.x, y: from.y };
  return (
    <motion.section
      ref={ref}
      role="dialog"
      aria-modal="false"
      aria-label={label}
      aria-labelledby={labelledBy}
      tabIndex={-1}
      data-canvas-panel
      // Over the board: the wheel scrolls it, and presses don't reach the canvas under it.
      data-bar
      data-scroll
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      initial={hidden}
      animate={{ opacity: 1, scale: 1, x: 0, y: 0 }}
      exit={{ ...hidden, transition: { duration: 0.12, ease: [0.23, 1, 0.32, 1] } }}
      transition={SPRING}
      style={{ transformOrigin: from.origin, ...style }}
      className={cn("rounded-panel bg-background shadow-float ring-1 ring-border outline-none", !present && "pointer-events-none", className)}
    >
      {children}
    </motion.section>
  );
}
