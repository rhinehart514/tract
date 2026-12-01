import type * as React from "react";

// One sentence and at most one action.
export function EmptyState({ title, action }: { title: string; action?: React.ReactNode }) {
  return (
    <div className="flex h-full min-h-40 flex-col items-center justify-center gap-3 p-6 text-center">
      <p className="max-w-[65ch] text-sm text-muted-foreground">{title}</p>
      {action}
    </div>
  );
}
