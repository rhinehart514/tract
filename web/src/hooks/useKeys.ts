// A window key listener registered once, that always runs the latest handler. Re-registering it on
// every render (the usual useEffect without deps) loses keys: a key that makes something re-render
// mid-dispatch swaps the listener out, and the browser never calls the new one for that key.

import { useEffect, useRef } from "react";

export function useKeys(handler: (e: KeyboardEvent) => void, opts: { capture?: boolean; up?: (e: KeyboardEvent) => void } = {}) {
  const latest = useRef(handler);
  const latestUp = useRef(opts.up);
  useEffect(() => {
    latest.current = handler;
    latestUp.current = opts.up;
  });
  const capture = opts.capture ?? false;
  useEffect(() => {
    const down = (e: KeyboardEvent) => latest.current(e);
    const up = (e: KeyboardEvent) => latestUp.current?.(e);
    window.addEventListener("keydown", down, capture);
    window.addEventListener("keyup", up, capture);
    return () => {
      window.removeEventListener("keydown", down, capture);
      window.removeEventListener("keyup", up, capture);
    };
  }, [capture]);
}
