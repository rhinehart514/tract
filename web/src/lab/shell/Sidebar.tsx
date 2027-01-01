// Where you can go, always in the same place: what needs you, what's working, every business, and under
// the one you're in, what's in it. On a phone it comes over the screen from the side.

import { Activity, Columns3, FileText, Inbox, LayoutPanelLeft, Plus, Search, Settings, Target, Workflow, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { addressOf } from "@protocol/client.ts";
import { Tooltip } from "@/components/ui/tooltip";
import { inkOf } from "@/lib/ink";
import { cn } from "@/lib/utils";
import { hashOf, type Place } from "@/now/where";
import { askInput } from "./ctx";
import { standHash, useSpots, type Spot } from "./places";

const ICON: Record<Spot["is"], LucideIcon> = { goal: Target, flow: Workflow, workspace: LayoutPanelLeft };
const ROW = "flex h-7 w-full min-w-0 items-center gap-2 rounded-item px-2 text-left text-sm text-foreground/80 outline-none hover:bg-foreground/5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:h-11";
const HERE = "bg-foreground/7 font-medium text-foreground";

export const Square = ({ space, name, className }: { space: string; name: string; className?: string }) => (
  <span aria-hidden="true" className={cn("grid size-4 shrink-0 place-items-center rounded-sm text-xs leading-none font-semibold text-background", className)} style={{ background: inkOf(space) }}>{name.replace(/^(demo|the) /i, "").charAt(0).toUpperCase()}</span>
);

export interface SidebarProps {
  businesses: { space: string; name: string }[];
  place: Place;
  // What's on the line for what's going on: how many need a yes, and how many are at work.
  needs: number;
  live: number;
  ready: boolean;
  activity: boolean;
  onActivity: () => void;
  onFind: () => void;
  onSettings: () => void;
  onGone?: (() => void) | undefined;
}
export function Sidebar({ businesses, place, needs, live, ready, activity, onActivity, onFind, onSettings, onGone }: SidebarProps) {
  const spots = useSpots();
  const hash = window.location.hash;
  const link = (href: string, icon: ReactNode, label: string, current: boolean, more?: ReactNode, deep = false) => (
    <a href={href} onClick={onGone} aria-current={current ? "page" : undefined} className={cn(ROW, deep && "pl-7.5", current && HERE)}>
      {icon}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {more}
    </a>
  );
  const icon = (I: LucideIcon) => <I aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />;
  const all = !place.space && /[?&]at=env(%2F|\/)stand/.test(hash);
  const act = (what: () => void) => () => (onGone?.(), what());
  return (
    <nav aria-label="Places" className="flex h-full min-h-0 flex-col gap-4 p-2">
      <div className="flex h-8 shrink-0 items-center gap-0.5 pl-2 pointer-coarse:h-11">
        <span className="min-w-0 flex-1 truncate text-sm font-semibold">Cofork</span>
        <Tooltip label="Find anything" keys="⌘K"><button type="button" aria-label="Find anything" onClick={act(onFind)} className="grid size-7 place-items-center rounded-item text-muted-foreground outline-none hover:bg-foreground/5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:size-11"><Search aria-hidden="true" className="size-4" /></button></Tooltip>
        <Tooltip label="Start a business"><button type="button" aria-label="Start a business" onClick={act(() => askInput("New business: "))} className="grid size-7 place-items-center rounded-item text-muted-foreground outline-none hover:bg-foreground/5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:size-11"><Plus aria-hidden="true" className="size-4" /></button></Tooltip>
      </div>
      <div className="space-y-px">
        {link("#/", icon(Inbox), "Home", place.level === "portfolio" && !/[?&]at=/.test(hash))}
        <button type="button" aria-expanded={activity} onClick={act(onActivity)} className={cn(ROW, activity && HERE)}>
          {icon(Activity)}
          <span className="min-w-0 flex-1 truncate">Activity</span>
          <Counts needs={needs} live={live} ready={ready} />
        </button>
        {businesses.length > 1 && link(standHash(null), icon(Columns3), "Side by side", all)}
      </div>
      <div className="min-h-0 flex-1 space-y-px overflow-y-auto">
        <p className="px-2 pb-1 text-xs text-muted-foreground">Businesses</p>
        {businesses.map((b) => {
          const here = place.space === b.space;
          const mine = here ? spots.filter((s) => s.space === b.space) : [];
          const some = (is: Spot["is"], n: number) => mine.filter((s) => s.is === is).slice(0, n);
          return (
            <div key={b.space} className="space-y-px">
              {link(hashOf(b.space), <Square space={b.space} name={b.name} />, b.name, here && place.level === "business")}
              {here && (
                <>
                  {[...some("goal", 4), ...some("flow", 8), ...some("workspace", 6)].map((s) => <div key={s.at}>{link(hashOf(s.at), icon(ICON[s.is]), s.name, s.is === "goal" ? place.id === s.at : place.id === s.id && place.level === s.is, null, true)}</div>)}
                  {link(hashOf(addressOf(b.space, "flow", "new")), icon(Plus), mine.some((s) => s.is === "flow") ? "Draw another" : "Draw the first flow", place.level === "flow" && place.id === "new", null, true)}
                  {link(standHash(b.space), icon(FileText), "On record", place.level === "numbers", null, true)}
                </>
              )}
            </div>
          );
        })}
      </div>
      <button type="button" onClick={act(onSettings)} className={cn(ROW, "shrink-0")}>
        {icon(Settings)}
        <span className="flex-1">Settings</span>
      </button>
    </nav>
  );
}

// At work is a live dot, and what needs a yes is a number. Neither is ever shown as calm before it's read.
export function Counts({ needs, live, ready }: { needs: number; live: number; ready: boolean }) {
  return (
    <span className="flex shrink-0 items-center gap-2 text-xs tabular-nums">
      {live > 0 && <span className="flex items-center gap-1.5 text-muted-foreground"><span aria-hidden="true" className="lab-live size-1.5 rounded-full bg-claude" />{live}<span className="sr-only"> working</span></span>}
      {needs > 0 ? <span className="rounded-item bg-foreground/7 px-1.5 font-medium text-foreground">{needs}<span className="sr-only"> need you</span></span> : ready && live === 0 && <span className="sr-only">Quiet</span>}
    </span>
  );
}
