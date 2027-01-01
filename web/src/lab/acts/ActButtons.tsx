// What can be done with one thing, by name. Each opens the one form, which says what will happen.

import type { Address, Can } from "@protocol/types.ts";
import { cn } from "@/lib/utils";
import { act, offered } from "./open.ts";

const BUTTON = "rounded-item px-3.5 py-2 text-sm ring-1 ring-border outline-none hover:bg-background focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-3";

export function ActButtons({ on, can, name, small = false, className }: { on: Address; can: Can[] | undefined; name?: string; small?: boolean; className?: string }) {
  const list = offered(can);
  if (!list.length) return null;
  return (
    <p role="group" aria-label={name ? `What you can do with ${name}` : "What you can do"} className={cn("flex flex-wrap gap-2", className)}>
      {list.map((c) => (
        <button key={c.act} type="button" onClick={() => act(on, c)} className={cn(BUTTON, small && "px-3 py-1.5")}>
          {c.label}
        </button>
      ))}
    </p>
  );
}
