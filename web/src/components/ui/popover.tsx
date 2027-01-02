// Base UI popover: a little more about one thing, beside it, with what can be done with it. Anything
// longer is a Sheet.
import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import type * as React from "react";
import { cn } from "@/lib/utils";

export function Popover({ name, trigger, children, className, align = "start", side = "bottom", open, onOpenChange }: { name: string; trigger: React.ReactElement; children: React.ReactNode; className?: string; align?: "start" | "center" | "end"; side?: "top" | "bottom"; open?: boolean; onOpenChange?: (open: boolean) => void }) {
  return (
    <PopoverPrimitive.Root {...(open === undefined ? {} : { open })} {...(onOpenChange ? { onOpenChange } : {})}>
      <PopoverPrimitive.Trigger render={trigger} />
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Positioner sideOffset={6} collisionPadding={8} align={align} side={side} className="z-popover">
          <PopoverPrimitive.Popup aria-label={name} className={cn("w-80 max-w-[calc(100vw-1rem)] origin-(--transform-origin) rounded-panel bg-background p-3 text-sm shadow-float outline-none transition duration-150 ease-out data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0", className)}>
            {children}
          </PopoverPrimitive.Popup>
        </PopoverPrimitive.Positioner>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
