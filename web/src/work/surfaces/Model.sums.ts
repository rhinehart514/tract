// The slow sums, asked of the worker one at a time, the latest first.

import { useEffect, useRef, useState } from "react";
import type { Work, Worked } from "./Model.worker";

let inline: Promise<typeof import("./Model.worker")> | null = null;
export function useWorked(w: Work | null): Worked | null {
  const [out, setOut] = useState<Worked | null>(null);
  const box = useRef<{ worker: Worker | null; busy: boolean; next: Work | null }>({ worker: null, busy: false, next: null });
  useEffect(() => {
    const b = box.current;
    if (typeof Worker !== "undefined") {
      const worker = new Worker(new URL("./Model.worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = (e: MessageEvent<Worked | null>) => {
        if (e.data) setOut(e.data);
        b.busy = false;
        if (b.next) {
          b.busy = true;
          worker.postMessage(b.next);
          b.next = null;
        }
      };
      b.worker = worker;
    }
    return () => {
      b.worker?.terminate();
      b.worker = null;
      b.busy = false;
    };
  }, []);
  const key = w ? JSON.stringify(w) : "";
  useEffect(() => {
    if (!key) return;
    const work = JSON.parse(key) as Work;
    const b = box.current;
    if (!b.worker) {
      // No workers here: in an idle moment instead.
      const t = window.setTimeout(() => void (inline ??= import("./Model.worker")).then((m) => setOut(m.work(work))), 120);
      return () => window.clearTimeout(t);
    }
    if (b.busy) b.next = work;
    else {
      b.busy = true;
      b.worker.postMessage(work);
    }
  }, [key]);
  return out;
}
