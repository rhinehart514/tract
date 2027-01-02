// The places, as narrow as they go: every product, each one with a dot when it waits on you, the agents, and
// finding anything. The full list with names is one press away ([).

import { Bot, LayoutGrid, Search, Settings } from "lucide-react";
import type { ReactNode } from "react";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { hashOf, type Place } from "@/now/where";
import { Square, type SidebarProps } from "./Sidebar";

const SPOT = "relative grid size-9 shrink-0 place-items-center rounded-tile text-muted-foreground outline-none hover:bg-foreground/5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection";
const HERE = "bg-foreground/7 text-foreground";

export function Rail({ businesses, place, needs, live, waits, onFind, onSettings }: Omit<SidebarProps, "onGone" | "ready"> & { place: Place; waits: readonly string[] }) {
  const at = window.location.hash;
  const link = (href: string, label: string, here: boolean, icon: ReactNode, keys?: string) => (
    <Tooltip key={href} label={label} {...(keys ? { keys } : {})} side="right"><a href={href} aria-label={label} aria-current={here ? "page" : undefined} className={cn(SPOT, here && HERE)}>{icon}</a></Tooltip>
  );
  const button = (label: string, icon: ReactNode, run: () => void, keys?: string) => (
    <Tooltip label={label} {...(keys ? { keys } : {})} side="right"><button type="button" aria-label={label} onClick={run} className={SPOT}>{icon}</button></Tooltip>
  );
  return (
    <nav aria-label="Places" className="flex h-full min-h-0 flex-col items-center gap-1 pb-2">
      <div data-bar="" className="h-2 w-full shrink-0 in-data-[mac=window]:h-10" />
      {link("#/", needs ? `Every product. ${needs} waiting for you` : "Every product", place.level === "portfolio" && !/[?&]at=/.test(at), <LayoutGrid aria-hidden="true" className="size-4" />, "G H")}
      <div className="flex min-h-0 flex-1 flex-col items-center gap-1 overflow-y-auto py-1">
        {businesses.map((b) => {
          const n = waits.filter((w) => w === b.space).length;
          return link(hashOf(b.space), n ? `${b.name}. ${n} waiting for you` : b.name, place.space === b.space, <><Square space={b.space} name={b.name} className="size-6 rounded-item text-sm" />{n > 0 && <span aria-hidden="true" className="absolute top-0.5 right-0.5 size-2 rounded-full bg-foreground ring-2 ring-frame" />}</>);
        })}
      </div>
      {link("#/agents", live ? `Agents. ${live} working` : "Agents", place.level === "agents", <><Bot aria-hidden="true" className="size-4" />{live > 0 && <span aria-hidden="true" className="lab-live absolute top-1.5 right-1.5 size-1.5 rounded-full bg-claude" />}</>, "G A")}
      {button("Find anything", <Search aria-hidden="true" className="size-4" />, onFind, "⌘K")}
      {button("Settings", <Settings aria-hidden="true" className="size-4" />, onSettings)}
    </nav>
  );
}
