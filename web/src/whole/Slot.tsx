// Room in the bar over everything for what the place below wants kept there.

import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";

let at: HTMLElement | null = null;
const subs = new Set<() => void>();
const here = (el: HTMLElement | null) => {
  at = el;
  for (const f of subs) f();
};
const follow = (f: () => void) => (subs.add(f), () => void subs.delete(f));
export const Slot = () => <div ref={here} className="flex shrink-0 items-center gap-0.5" />;
export function InBar({ children }: { children: ReactNode }) {
  const bar = useSyncExternalStore(follow, () => at);
  return bar && createPortal(children, bar);
}
