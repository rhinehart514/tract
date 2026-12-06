// A window key listener registered once, that always runs the latest handler. Re-registering it on
// every render (the usual useEffect without deps) loses keys: a key that makes something re-render
// mid-dispatch swaps the listener out, and the browser never calls the new one for that key.

import { useEffect, useRef } from "react";

// The person is typing in a field (or anything editable): keys belong to it, not the board.
export const typing = (t: EventTarget | null): boolean => t instanceof HTMLElement && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);

// A modal dialog (a sheet, ⌘K, a confirm) is open: the board's keys stand down. The side panel
// doesn't count (data-canvas-panel), nor one still fading out, nor a toast (aria-modal="false").
export const modalOpen = (): boolean => Boolean(document.querySelector('[role="dialog"]:not([data-canvas-panel]):not([data-ending-style]):not([aria-modal="false"]), [role="alertdialog"]:not([data-ending-style])'));

// Any modifier but Shift.
export const modded = (e: KeyboardEvent): boolean => e.metaKey || e.ctrlKey || e.altKey;

export function useKeys(handler: (e: KeyboardEvent) => void, opts: { capture?: boolean; up?: (e: KeyboardEvent) => void } = {}): void {
  const latest = useRef(handler);
  const latestUp = useRef(opts.up);
  useEffect(() => {
    latest.current = handler;
    latestUp.current = opts.up;
  });
  const capture = opts.capture ?? false;
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      latest.current(e);
    };
    const up = (e: KeyboardEvent) => latestUp.current?.(e);
    window.addEventListener("keydown", down, capture);
    window.addEventListener("keyup", up, capture);
    return () => {
      window.removeEventListener("keydown", down, capture);
      window.removeEventListener("keyup", up, capture);
    };
  }, [capture]);
}
