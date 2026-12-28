// A slip: words cut from a page Tract opened and found them on. They're tucked under the idea they're
// about, for it on the left and against it on the right, and there's one for each page.

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import type { Thing } from "@protocol/types.ts";
import { cn } from "@/lib/utils";
import { Shape } from "../Tone";
import { said } from "./read";

const WAY = { for: { label: "For it", tone: "good", ink: "text-success" }, against: { label: "Against it", tone: "bad", ink: "text-destructive" } } as const;
export type Way = keyof typeof WAY;

export const Which = ({ way, children }: { way: Way; children?: string }) => (
  <span className={cn("inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap", WAY[way].ink)}>
    <Shape tone={WAY[way].tone} />
    {children ?? WAY[way].label}
  </span>
);

// The slips on one side of an idea, the first on top. Turn them over to read the next.
export function Stack({ way, slips, about }: { way: Way; slips: Thing[]; about: string }) {
  const [i, setI] = useState(0);
  const at = i % Math.max(1, slips.length);
  const top = slips[at];
  if (!top) return null;
  const next = () => setI(at + 1);
  return (
    <div className="relative">
      {slips.slice(1, 4).map((s, n) => <span key={s.at} aria-hidden="true" className="absolute inset-0 rounded-slip bg-slab shadow-slip" style={{ translate: `${(n + 1) * 5}px ${(n + 1) * 6}px`, zIndex: -n }} />)}
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.figure key={top.at} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: way === "for" ? -40 : 40 }} transition={{ type: "spring", stiffness: 320, damping: 32 }} className="relative z-raised flex min-h-32 flex-col rounded-slip bg-slab p-4 shadow-slip">
          <Which way={way} />
          <blockquote className="line-clamp-4 pt-1.5 text-lede leading-snug font-medium wrap-anywhere text-foreground">{top.says}</blockquote>
          <div className="flex-1 pt-1.5 pb-3"><p className="line-clamp-2 text-xs wrap-anywhere text-muted-foreground">{top.name}</p></div>
          <figcaption className="flex min-h-5 items-center gap-3 text-xs text-muted-foreground">
            <span className="min-w-0 flex-1 truncate">{said(top, "site")}</span>
            {slips.length > 1 && (
              <button type="button" onClick={next} aria-label={`Next page ${way} ${about}`} className="relative rounded-item text-foreground tabular-nums underline decoration-border underline-offset-4 outline-none after:absolute after:-inset-3 hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:after:-inset-4">
                {at + 1} of {slips.length}
              </button>
            )}
          </figcaption>
        </motion.figure>
      </AnimatePresence>
    </div>
  );
}

// The same slips where there's less room: their ends sticking out from under, each with its site's name.
export function Ends({ all, picked, onPick }: { all: { way: Way; slip: Thing }[]; picked: string; onPick: (at: string) => void }) {
  return (
    <ul className="flex gap-1.5 px-4">
      {all.map(({ way, slip }) => (
        <li key={slip.at} className={cn("min-w-9 flex-initial transition-transform duration-200", slip.at === picked ? "translate-y-1.5" : "hover:translate-y-0.5")}>
          <button type="button" aria-pressed={slip.at === picked} aria-label={`${WAY[way].label}: ${said(slip, "site")}`} onPointerEnter={(e) => e.pointerType === "mouse" && onPick(slip.at)} onFocus={() => onPick(slip.at)} onClick={() => onPick(slip.at)} className="relative -mt-3 flex h-9 w-full items-end gap-1 rounded-slip bg-slab px-2 pb-1 text-xs text-foreground shadow-slip outline-none after:absolute after:-inset-x-0.5 after:-inset-y-1 focus-visible:ring-2 focus-visible:ring-ring/60">
            <Shape tone={WAY[way].tone} className="mb-0.5" />
            <span className="truncate">{said(slip, "site")}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
