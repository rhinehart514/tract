// New boxes come onto the canvas one after another, so you see it being built rather than finding it
// done. What's there when you open it is just there.

import { useCallback, useEffect, useRef, useState } from "react";
import type { Flow } from "@core/flow.ts";

const EACH = 330;
const ALL = 3000;

export function useReveal(flow: Flow, from: "all" | "none"): { shown: ReadonlySet<string>; latest: string | null; building: boolean; show: (ids: string[]) => void } {
  const [shown, setShown] = useState<ReadonlySet<string>>(() => new Set(from === "all" ? flow.boxes.map((b) => b.id) : []));
  const [latest, setLatest] = useState<string | null>(null);
  const left = flow.boxes.filter((b) => !shown.has(b.id));
  const next = left[0]?.id ?? null;
  // Lines are still being written while these arrive: a new one never makes the next one wait longer.
  const now = useRef(left.map((b) => b.id));
  useEffect(() => {
    now.current = left.map((b) => b.id);
  });
  useEffect(() => {
    if (!next) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = window.setTimeout(() => {
      setShown((was) => new Set(still ? [...was, ...now.current] : [...was, next]));
      setLatest(next);
    }, still ? 0 : Math.min(EACH, ALL / now.current.length));
    return () => window.clearTimeout(t);
  }, [next]);
  // Put there by hand: it doesn't have to arrive.
  const show = useCallback((ids: string[]) => setShown((was) => new Set([...was, ...ids])), []);
  return { shown, latest, building: next !== null, show };
}
