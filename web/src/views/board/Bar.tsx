// What floats over the canvas, above the tools: a panel that grows from the foot (Above) and a
// one-line message (AboveLine). Commands are what ⌘K lists; BAR_INPUT is the ask box's id, so
// "/" on a phone (and Claude's actions) can focus it.

import { motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";
import { FloatPanel } from "@/components/patterns/FloatPanel";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export type Command = { id: string; label: string; keys?: string; run: () => void };

export const BAR_INPUT = "bar-ask";

export function Above({ id, title, onClose, children, actions }: { id: string; title: ReactNode; onClose: () => void; children: ReactNode; actions?: ReactNode }) {
  const heading = `above-${id}`;
  return (
    <FloatPanel labelledBy={heading} origin="bottom" className="flex max-h-[min(60vh,560px)] flex-col overflow-hidden">
      <header className="flex h-11 shrink-0 items-center gap-2 pr-1.5 pl-4">
        <h2 id={heading} className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
          {title}
        </h2>
        {actions}
        <Tooltip label="Close" keys="Esc">
          <Button variant="ghost" size="sm" className="h-8" onClick={onClose}>
            Close
          </Button>
        </Tooltip>
      </header>
      <div className={cn("min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-4 pb-4")}>{children}</div>
    </FloatPanel>
  );
}

// A one-line notice stacked above the bar (an error, Claude's last change).
export function AboveLine({ children, tone = "quiet", className }: { children: ReactNode; tone?: "quiet" | "error"; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      layout="position"
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
      exit={{ opacity: 0, transition: { duration: 0.12, ease: [0.23, 1, 0.32, 1] } }}
      role={tone === "error" ? "alert" : "status"}
      className={cn("flex max-w-full min-w-0 items-center gap-1 self-start rounded-panel bg-background py-1 pr-1 pl-3.5 text-sm ring-1 ring-border", tone === "error" ? "text-destructive" : "text-muted-foreground", className)}
    >
      {children}
    </motion.div>
  );
}
