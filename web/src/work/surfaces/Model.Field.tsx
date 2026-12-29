// A value that's typed where it's shown: Enter or leaving it says it, Escape puts it back.

import { useState, type ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Field({ value, onSay, label, className, ...props }: { value: string; onSay: (v: string) => void; label: string; className?: string } & Omit<ComponentProps<"input">, "value" | "onChange">) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <input
      {...props}
      aria-label={label}
      value={typed ?? value}
      onChange={(e) => setTyped(e.target.value)}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={() => {
        if (typed !== null && typed !== value) onSay(typed);
        setTyped(null);
      }}
      onKeyDown={(e) => {
        // What's typed here is never a key of the workspace's.
        e.stopPropagation();
        if (e.key === "Enter") e.currentTarget.blur();
        else if (e.key === "Escape") {
          setTyped(null);
          requestAnimationFrame(() => (e.target as HTMLInputElement).blur());
        }
      }}
      className={cn("min-w-0 rounded-item bg-transparent px-1 py-0.5 tabular-nums outline-none hover:bg-muted focus:bg-muted focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:py-2", className)}
    />
  );
}
