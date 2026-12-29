// The frame around every place: the rail on the left, folded away by "[" or a drawer on a phone, and
// whatever the address says beside it. The places are a workspace (work/Workspace) and Now.

import { PanelLeft } from "lucide-react";
import { useCallback, useEffect, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { useKeys } from "@/hooks/useKeys";
import { useMedia } from "@/hooks/useMedia";
import { modalOpen } from "@/lib/focus";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { Tooltip } from "@/components/ui/tooltip";
import { Rail } from "@/now/Rail";

const FOLDED = "tract:rail";
const SKIP = "sr-only z-popover focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:rounded-full focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:text-primary-foreground";
const skipTo = (what: string) => (e: MouseEvent) => {
  e.preventDefault();
  document.querySelector<HTMLElement>(what)?.focus();
};
const folded = (): boolean => {
  try {
    return localStorage.getItem(FOLDED) === "0";
  } catch {
    return false;
  }
};

export interface Frame {
  menu: ReactNode;
  rail: () => void;
  onTick: (tick: number) => void;
  // One thing fills the screen: the rail steps aside, and comes back after.
  onFocus: (on: boolean) => void;
}

export function Shell({ at, hash, onStart, onSettings, children }: { at: string; hash: string; onStart: () => void; onSettings: () => void; children: (f: Frame) => ReactNode }) {
  const wide = useMedia("(min-width: 1024px)");
  const [shut, setShut] = useState(folded);
  const [drawer, setDrawer] = useState(false);
  const [tick, setTick] = useState(0);
  const [focused, setFocused] = useState(false);
  const docked = wide && !shut && !focused;
  const toggle = useCallback(() => {
    if (!wide) return setDrawer((o) => !o);
    if (focused) return setFocused(false);
    setShut((was) => {
      try {
        localStorage.setItem(FOLDED, was ? "1" : "0");
      } catch {
        // Kept for this page only.
      }
      return !was;
    });
  }, [wide, focused]);
  // Somewhere else: the drawer has done its job.
  const [was, setWas] = useState(hash);
  if (was !== hash) {
    setWas(hash);
    setDrawer(false);
  }
  useKeys((e) => {
    if (e.key !== "[" || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || modalOpen()) return;
    if (e.target instanceof HTMLElement && e.target.closest("input,textarea,select,[contenteditable]")) return;
    e.preventDefault();
    toggle();
  });
  useEffect(() => {
    document.documentElement.style.setProperty("--rail", docked ? "15rem" : "0px");
    return () => void document.documentElement.style.removeProperty("--rail");
  }, [docked]);

  const rail = <Rail at={at} hash={hash} tick={tick} onStart={onStart} onSettings={onSettings} onFold={toggle} />;
  const button = <Button variant="ghost" size="icon" className="size-8 shrink-0 pointer-coarse:size-11" aria-label="Show the rail" onClick={toggle}><PanelLeft /></Button>;
  // On a phone there's no pointer to explain it to, and a label left hanging covers the screen.
  const menu = docked ? null : wide ? <Tooltip label="Show the rail" keys="[">{button}</Tooltip> : button;
  const vars: CSSProperties & Record<`--${string}`, string> = { "--rail": docked ? "15rem" : "0px" };
  return (
    <div className="flex min-h-0 flex-1" style={vars}>
      {/* Ahead of the rail, so the first Tab can pass it by. */}
      <a href="#main" onClick={skipTo("#main h1, header h1")} className={SKIP}>Skip to what's here</a>
      <a href="#box" onClick={skipTo('#box [role="combobox"], #box textarea, #box input')} className={SKIP}>Skip to find or ask</a>
      {docked && rail}
      {!wide && (
        <Sheet open={drawer} onOpenChange={setDrawer} title="Businesses" className="right-auto left-0 max-w-72">
          {rail}
        </Sheet>
      )}
      {children({ menu, rail: toggle, onTick: setTick, onFocus: setFocused })}
    </div>
  );
}
