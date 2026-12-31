// The numbers an agent on this computer already came across can be read in. Shown until somebody has
// opened it once: after that they know it's there.

import { useState } from "react";
import { CopyLine } from "@/components/patterns/CopyLine";

const OVERHEARD = "tract:overheard";
export function Overheard() {
  const [seen] = useState(() => {
    try {
      return localStorage.getItem(OVERHEARD) !== null;
    } catch {
      return false;
    }
  });
  if (seen) return null;
  return (
    <details
      className="max-w-[68ch] text-sm text-muted-foreground"
      onToggle={(e) => {
        try {
          if (e.currentTarget.open) localStorage.setItem(OVERHEARD, "1");
        } catch {
          // A private window keeps nothing: it's offered again.
        }
      }}
    >
      <summary className="w-fit cursor-pointer rounded-item underline decoration-border underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-3">Read numbers your agents already found</summary>
      <div className="space-y-2 pt-2">
        <p className="text-xs">Reads Claude Code sessions on this computer. Nothing leaves it.</p>
        <CopyLine text="tract overhear --past" className="max-w-sm" />
      </div>
    </details>
  );
}
