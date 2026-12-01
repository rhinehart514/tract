// From 21st.dev (shadcn studio, Base UI).
import { Input as InputPrimitive } from "@base-ui/react/input";
import type * as React from "react";
import { cn } from "@/lib/utils";

export function Input({ className, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      data-slot="input"
      className={cn(
        "h-10 w-full min-w-0 rounded-xl bg-surface px-3.5 text-sm text-foreground shadow-tile ring-1 ring-border transition duration-150 outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50 aria-invalid:ring-destructive",
        className,
      )}
      {...props}
    />
  );
}
