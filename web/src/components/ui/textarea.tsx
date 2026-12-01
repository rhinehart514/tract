// From 21st.dev (shadcn studio).
import type * as React from "react";
import { cn } from "@/lib/utils";

export function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "field-sizing-content min-h-40 w-full rounded-2xl bg-surface px-4 py-3.5 text-base leading-relaxed text-foreground shadow-tile ring-1 ring-border transition duration-150 outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-60",
        className,
      )}
      {...props}
    />
  );
}
