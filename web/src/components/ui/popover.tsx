// From 21st.dev (shadcn studio, Base UI), like the menu: a panel anchored to the control that
// opened it. For a short read that belongs to that control (the checks under their pill), where
// a sheet would take the whole side of the screen for a few lines.
import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import type * as React from "react";
import { useRef } from "react";
import { cn } from "@/lib/utils";

export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;

// `hideTitle`: the panel's own first heading already says what it is; the title stays for screen readers.
export function PopoverContent({ className, title, hideTitle = false, children, align = "end" }: { className?: string; title: string; hideTitle?: boolean; children: React.ReactNode; align?: "start" | "center" | "end" }) {
  const popup = useRef<HTMLDivElement>(null);
  return (
    <PopoverPrimitive.Portal>
      {/* Always under its trigger: a tall list scrolls inside (max-h below) rather than flipping to a side. */}
      <PopoverPrimitive.Positioner sideOffset={8} align={align} side="bottom" collisionPadding={12} collisionAvoidance={{ fallbackAxisSide: "none" }} className="z-popover">
        <PopoverPrimitive.Popup
          // Something picked in it that opened somewhere else (an Inbox item in the right panel)
          // keeps focus there; only an Esc or a click away sends it back to the pill.
          ref={popup}
          finalFocus={() => {
            const a = document.activeElement;
            return !a || a === document.body || Boolean(popup.current?.contains(a));
          }}
          className={cn(
            "max-h-(--available-height) w-96 max-w-[calc(100vw-1.5rem)] origin-(--transform-origin) overflow-y-auto overscroll-contain rounded-panel bg-background text-sm shadow-float ring-1 ring-border outline-hidden transition duration-150 ease-out data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0",
            className,
          )}
        >
          <PopoverPrimitive.Title className={hideTitle ? "sr-only" : "px-4 pt-3.5 text-sm font-medium text-foreground"}>{title}</PopoverPrimitive.Title>
          {children}
        </PopoverPrimitive.Popup>
      </PopoverPrimitive.Positioner>
    </PopoverPrimitive.Portal>
  );
}
