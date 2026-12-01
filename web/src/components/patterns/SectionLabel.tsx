import type * as React from "react";

// Quiet group heading for lists and rails. Sentence case, never all caps.
export function SectionLabel({ children, count }: { children: React.ReactNode; count?: number }) {
  return (
    <div className="flex items-center justify-between px-4 pt-4 pb-1.5 text-sm font-medium text-muted-foreground">
      <span>{children}</span>
      {count !== undefined && <span className="font-mono tabular-nums">{count}</span>}
    </div>
  );
}
