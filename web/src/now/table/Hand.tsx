// An agent beside you: its cursor on the thing it's working on, saying what it's doing. It shows only
// while a piece of work is running, and moves only when the agent moves on to its next step.

import { motion } from "motion/react";
import type { Address } from "@protocol/types.ts";
import { agentColor } from "@/lib/faces";
import { placeQuery, useLook } from "@/lib/protocol";

// Where on the thing it rests, step by step: never over a name, a number or a button.
const SPOTS = [["62%", "44%"], ["34%", "56%"], ["72%", "62%"], ["48%", "38%"]] as const;

export function Hand({ work, radius = "var(--radius-panel)" }: { work: Address; radius?: string }) {
  const t = useLook(placeQuery(work)).seen?.thing;
  if (t?.state?.id !== "running") return null;
  const who = t.by?.name ?? "An agent";
  const name = /^claude( code)?$/i.test(who) ? "Claude" : who.charAt(0).toUpperCase() + who.slice(1);
  const color = agentColor(who);
  const [left, top] = SPOTS[(t.more?.length ?? 0) % SPOTS.length] ?? SPOTS[0];
  return (
    <div className="pointer-events-none absolute inset-0 z-card-drag">
      <span aria-hidden="true" className="absolute -inset-1.5 border-[1.5px] border-dashed" style={{ borderColor: color, borderRadius: `calc(${radius} + 6px)` }} />
      <motion.div initial={{ opacity: 0, left, top: "110%" }} animate={{ opacity: 1, left, top }} transition={{ type: "spring", stiffness: 90, damping: 18 }} className="absolute flex items-start">
        <svg width="20" height="20" viewBox="0 0 18 18" aria-hidden="true" className="shrink-0 drop-shadow-md">
          <path d="M2 1.5 L15 8 L9 9.5 L6.5 16 Z" className="stroke-white" style={{ fill: color }} strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
        <span role="status" className="mt-4 -ml-1.5 max-w-56 truncate rounded-slip px-1.5 py-0.5 text-xs font-medium text-white shadow-slip" style={{ background: color }}>
          {name} · {t.says.replace(/\.$/, "")}
        </span>
      </motion.div>
    </div>
  );
}
