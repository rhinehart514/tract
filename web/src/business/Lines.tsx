// What goes from one part to another: as wide as how much of it there is, with people moving along it.
// What nobody has counted is a dashed line with nothing on it.

import { motion } from "motion/react";
import { Fragment } from "react";
import { cn } from "@/lib/utils";
import { wordsOfLine } from "./Figs";
import { N } from "./Parts";
import type { Line } from "./places";

const MOVES = new Set(["brings", "passes", "pays", "tells", "finds", "has", "makes"]);
export function Lines({ lines, picked, reached, still }: { lines: Line[]; picked: string | null; reached: readonly string[] | null; still: boolean }) {
  const most = Math.max(1, ...lines.filter((l) => l.tie.n.unit === "people").map((l) => l.tie.n.v ?? 0));
  const wide = (l: Line): number => (l.tie.n.v === null || !MOVES.has(l.tie.is) ? 1.5 : l.tie.is === "makes" || l.tie.n.v === 0 ? 2 : l.tie.n.unit === "people" ? 4 + Math.sqrt(l.tie.n.v / most) * 18 : 14);
  const on = (l: Line) => (picked ? l.tie.a === picked || l.tie.b === picked : reached ? reached.includes(l.tie.a) && reached.includes(l.tie.b) : true);
  const key = (l: Line) => `${l.tie.a} ${l.tie.b} ${l.tie.is}`;
  return (
    <motion.div aria-hidden="true" className="pointer-events-none absolute top-0 left-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: still ? 0 : 0.1 } }} transition={{ duration: still ? 0 : 0.35, delay: still ? 0 : 0.35 }}>
      <svg className="absolute top-0 left-0 size-px overflow-visible" fill="none">
        {lines.map((l) => {
          const open = l.tie.n.v === null || l.tie.n.v === 0 || !MOVES.has(l.tie.is);
          const blue = reached !== null && on(l);
          return <path key={key(l)} d={l.d} strokeWidth={wide(l)} strokeLinecap="round" strokeDasharray={open ? "2 7" : undefined} opacity={on(l) ? 1 : 0.25} className={blue ? "stroke-selection/30" : open ? "stroke-muted-foreground/60" : "stroke-(--ink)/15"} />;
        })}
      </svg>
      {lines.map((l) => {
        const n = l.tie.n.v ?? 0;
        const label = wordsOfLine(l.tie.n.v, l.tie.is, l.tie.n.unit);
        const dots = MOVES.has(l.tie.is) && l.tie.is !== "makes" && n > 0 ? Math.max(1, Math.min(9, Math.round(Math.sqrt(n)))) : 0;
        const lasts = Math.max(3.5, l.length / 48);
        return (
          <Fragment key={key(l)}>
            {!still && on(l) && Array.from({ length: dots }, (_, i) => <span key={i} className={cn("biz-go absolute top-0 left-0 size-1.5 rounded-full", reached ? "bg-selection" : "bg-(--ink)")} style={{ offsetPath: `path("${l.d}")`, animationDuration: `${lasts}s`, animationDelay: `${-((i + (i % 3) * 0.22) / dots) * lasts}s` }} />)}
            {label && on(l) && n > 0 && l.tie.is !== "makes" && (
              <span className="absolute -translate-1/2 rounded-full bg-background px-2 py-0.5 text-xs font-medium whitespace-nowrap shadow-card" style={{ left: l.mid.x, top: l.mid.y }}>
                {l.tie.n.unit === "people" || l.tie.n.unit === "sales" ? label : <N n={l.tie.n} />}
              </span>
            )}
          </Fragment>
        );
      })}
    </motion.div>
  );
}
