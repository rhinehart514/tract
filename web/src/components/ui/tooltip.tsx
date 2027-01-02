// Base UI tooltip: a short name for an icon or a cut-off line, with the key that does the
// same thing ("Note · N"). The one way to explain a control on hover or focus; never `title=`.
import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip";
import type * as React from "react";

export const TooltipProvider = TooltipPrimitive.Provider;

export function Tooltip({
  label,
  keys,
  disabled,
  side = "top",
  children,
}: {
  label: React.ReactNode;
  // The shortcut, shown after the label in a quieter tone.
  keys?: string;
  disabled?: boolean;
  side?: "top" | "right";
  // The trigger: any element that forwards its ref and props (a Button, a Base UI part, a span).
  children: React.ReactElement;
}) {
  return (
    <TooltipPrimitive.Root disabled={disabled}>
      <TooltipPrimitive.Trigger render={children} />
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Positioner side={side} sideOffset={8} className="z-popover">
          <TooltipPrimitive.Popup className="flex max-w-72 origin-(--transform-origin) items-center gap-2 rounded-item bg-foreground px-2 py-1 text-xs text-background transition duration-150 ease-out data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
            <span className="min-w-0">{label}</span>
            {keys && <kbd className="shrink-0 font-sans text-background/60">{keys}</kbd>}
          </TooltipPrimitive.Popup>
        </TooltipPrimitive.Positioner>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}
