import { useLayoutEffect, useRef } from "react";

// Where Tab can land inside a box (a sheet), and the opener focus goes back to.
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
// A sheet opened by a key or a link has no trigger, and focus fell to the page.
export function useOpener(open: boolean) {
  const opener = useRef<Element | null>(null);
  useLayoutEffect(() => {
    if (open) opener.current = document.activeElement;
  }, [open]);
  return opener;
}

// A modal dialog (a sheet, a confirm) is open: the screen's keys stand down. One already closing
// (still fading out) doesn't count, so a key pressed right after it closes reaches the screen. A
// toast (aria-modal="false") never counts.
export const modalOpen = () => Boolean(document.querySelector('[role="dialog"]:not([data-ending-style]):not([aria-modal="false"]), [role="alertdialog"]:not([data-ending-style])'));
