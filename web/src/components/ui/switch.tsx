// Base UI switch: an on/off with keyboard support and a visible focus ring.
import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { cn } from "@/lib/utils";

export function Switch({ className, ...props }: SwitchPrimitive.Root.Props) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full bg-control-edge/35 p-0.5 ring-1 ring-control-edge transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring/60 data-checked:bg-primary data-checked:ring-primary data-disabled:cursor-not-allowed data-disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className="size-4 rounded-full bg-background transition-transform duration-150 ease-out data-checked:translate-x-4 rtl:data-checked:-translate-x-4" />
    </SwitchPrimitive.Root>
  );
}
