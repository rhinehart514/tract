// The frame, after libraries.dev's cards: a soft outer frame holding an inner panel,
// hairline rings and no shadow. Use it for any group of rows or a block of fields.
// Slots: an optional mono label above, the panel's content. One level only: never nest frames.
import type * as React from "react";
import { cn } from "@/lib/utils";

export function Frame({ label, aside, className, children }: { label?: string; aside?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <section className={cn("min-w-0 space-y-2", className)}>
      {(label || aside) && (
        <div className="flex items-center justify-between gap-3 px-1">
          {label && <h3 className="text-sm text-muted-foreground">{label}</h3>}
          {aside}
        </div>
      )}
      <div className="rounded-frame bg-surface/60 p-1.5 ring-1 ring-border">
        <div className="overflow-hidden rounded-panel bg-background ring-1 ring-border">{children}</div>
      </div>
    </section>
  );
}
