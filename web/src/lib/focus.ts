import type * as React from "react";
import { useEffect, useLayoutEffect, useRef } from "react";

// Where Tab can land inside a box (a sheet, the palette), and the opener focus goes back to.
// Pure apart from the DOM it's handed; the predicate takes a narrow shape so it's testable in node.

export const TABBABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [contenteditable]:not([contenteditable="false"]), [tabindex]:not([tabindex="-1"])';

// What the predicate needs to know about an element.
export type FocusCandidate = {
  tabIndex: number;
  disabled?: boolean;
  hidden: boolean;
  // Inside something screen readers skip (aria-hidden) or that can't be used (inert).
  ariaHidden: boolean;
  inert: boolean;
  // Base UI's focus guards: they hand focus on, they never hold it.
  guard: boolean;
  // Drawn on screen at a usable size: a visually hidden input (Base UI's switch and checkbox
  // carry one, 1px and clipped) can't hold focus where a person can see it.
  width: number;
  height: number;
};

export const canTab = (c: FocusCandidate): boolean => c.tabIndex >= 0 && !c.disabled && !c.hidden && !c.ariaHidden && !c.inert && !c.guard && c.width > 1 && c.height > 1;

const describe = (el: HTMLElement): FocusCandidate => {
  const r = el.getBoundingClientRect();
  return {
    tabIndex: el.tabIndex,
    disabled: el.matches(":disabled"),
    hidden: el.getClientRects().length === 0,
    ariaHidden: Boolean(el.closest('[aria-hidden="true"]')),
    inert: Boolean(el.closest("[inert]")),
    guard: el.hasAttribute("data-base-ui-focus-guard"),
    width: r.width,
    height: r.height,
  };
};

// Everything in the box Tab should visit, in document order.
export const tabbables = (box: HTMLElement): HTMLElement[] => [...box.querySelectorAll<HTMLElement>(TABBABLE)].filter((el) => canTab(describe(el)));

// The next stop for Tab (or Shift+Tab) from where focus is, wrapping round.
export const nextStop = (count: number, at: number, back: boolean): number => (at === -1 ? (back ? count - 1 : 0) : (at + (back ? -1 : 1) + count) % count);

// Where focus goes back to when something closes: what opened it, if that's still on the page.
export const stillThere = (el: Element | null): HTMLElement | null => (el instanceof HTMLElement && el.isConnected && el !== document.body ? el : null);

// What had focus when something opened, read before Base UI moves focus in, for its finalFocus.
// A sheet or the palette opened by a key or a link has no trigger, and focus fell to the page.
export function useOpener(open: boolean) {
  const opener = useRef<Element | null>(null);
  useLayoutEffect(() => {
    if (open) opener.current = document.activeElement;
  }, [open]);
  return opener;
}

// Whether the last thing the person did was a key, not a pointer: what they open with the
// keyboard takes focus, what they open with a click leaves it where they were working.
let keyed = false;
if (typeof window !== "undefined") {
  window.addEventListener("keydown", () => (keyed = true), true);
  window.addEventListener("pointerdown", () => (keyed = false), true);
}

// A panel that always stays on screen but shows different things (the right panel): when what it
// shows changes because of a key (Enter on a card, an item picked from the pill), focus moves into
// it; when it goes back to nothing, focus returns to what opened it.
export function usePanelFocus(showing: string | null, panel: React.RefObject<HTMLElement | null>) {
  const opener = useRef<Element | null>(null);
  const was = useRef(showing);
  useEffect(() => {
    if (was.current === showing) return;
    was.current = showing;
    const box = panel.current;
    const active = document.activeElement;
    if (!box) return;
    if (showing) {
      const typingElsewhere = active instanceof HTMLElement && (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.isContentEditable);
      if (!keyed || box.contains(active) || typingElsewhere) return;
      opener.current = active;
      box.focus({ preventScroll: true });
    } else if (!active || active === document.body || box.contains(active)) {
      stillThere(opener.current)?.focus({ preventScroll: true });
      opener.current = null;
    }
  }, [showing, panel]);
}
