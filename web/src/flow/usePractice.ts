// Plays a practice run: each box lights up, does its bit, and hands on what it has along the lines. It
// stops wherever it would really stop for the person, and waits for them. Nothing here reaches anyone.

import { useCallback, useEffect, useRef, useState } from "react";
import { boxAt, filled, type Facts, type Flow } from "@core/flow.ts";
import { TRIP } from "./Canvas";
import { shapeOfRun, stagesOf } from "./practice";
import type { Tried } from "./try";

export interface Run {
  shape: string;
  text: string;
  done: boolean;
  // How many have got to each box so far.
  counts: Record<string, number>;
  busy: string[];
  waits: string[];
  moving: Record<string, { n: number; run: string }>;
  walked: string[];
  typed: Record<string, string>;
}
export interface Practice {
  run: Run | null;
  start: (flow: Flow, text: string, tried: Tried, row: Facts) => void;
  yes: (box?: string) => void;
  stop: () => void;
}
const NONE: Omit<Run, "shape" | "text"> = { done: false, counts: {}, busy: [], waits: [], moving: {}, walked: [], typed: {} };

export function usePractice({ onLook, onEnd }: { onLook: (ids: string[], stopped: boolean) => void; onEnd: () => void }): Practice {
  const [run, setRun] = useState<Run | null>(null);
  const turn = useRef(0);
  const gates = useRef(new Map<string, () => void>());
  const told = useRef({ onLook, onEnd });
  useEffect(() => {
    told.current = { onLook, onEnd };
  });
  const stop = useCallback(() => {
    turn.current++;
    gates.current.clear();
    setRun(null);
  }, []);
  useEffect(() => () => {
    turn.current++;
  }, []);
  const yes = useCallback((box?: string) => {
    for (const [id, go] of box ? [[box, gates.current.get(box)] as const] : [...gates.current]) {
      gates.current.delete(id);
      go?.();
    }
  }, []);

  const start = useCallback((flow: Flow, text: string, tried: Tried, row: Facts) => {
    const mine = ++turn.current;
    gates.current.clear();
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, still ? Math.min(ms, 20) : ms));
    const on = () => turn.current === mine;
    const put = (next: (r: Run) => Partial<Run>) => on() && setRun((r) => (r ? { ...r, ...next(r) } : r));
    setRun({ ...NONE, shape: shapeOfRun(flow), text });
    const at = async (id: string, asks: boolean) => {
      const b = boxAt(flow, id);
      const n = tried.reached[id] ?? 0;
      if (b?.says) {
        const words = filled(flow, b.says, row);
        for (let i = 1; i <= 22 && on(); i++) {
          put((r) => ({ counts: { ...r.counts, [id]: Math.max(1, Math.round((n * i) / 22)) }, typed: { ...r.typed, [id]: words.slice(0, Math.ceil((words.length * i) / 22)) } }));
          await wait(42);
        }
      } else
        for (let i = 1; i <= 6 && on(); i++) {
          put((r) => ({ counts: { ...r.counts, [id]: Math.round((n * i) / 6) } }));
          await wait(b?.kind === "wait" ? 90 : 55);
        }
      if (!asks || !on()) return;
      put((r) => ({ busy: r.busy.filter((x) => x !== id), waits: [...r.waits, id] }));
      told.current.onLook([id], true);
      await new Promise<void>((r) => gates.current.set(id, r));
      put((r) => ({ waits: r.waits.filter((x) => x !== id) }));
    };
    void (async () => {
      const stages = stagesOf(flow, tried);
      for (const [i, s] of stages.entries()) {
        const next = [...new Set(s.moves.map((m) => m.to))];
        told.current.onLook([...s.boxes.slice(0, 2), ...next.slice(0, 2)], false);
        put(() => ({ busy: s.boxes, moving: {} }));
        await wait(i ? 120 : 380);
        await Promise.all(s.boxes.map((id) => at(id, s.asks.includes(id))));
        if (!on()) return;
        put((r) => ({ busy: [], moving: Object.fromEntries(s.moves.map((m) => [m.key, { n: m.n, run: `${mine}.${i}` }])), walked: [...r.walked, ...s.moves.map((m) => m.key)] }));
        const most = Math.max(0, ...s.moves.map((m) => Math.min(TRIP.most, m.n)));
        if (most) await wait(TRIP.each + (most - 1) * TRIP.apart);
        if (!on()) return;
      }
      await wait(200);
      if (!on()) return;
      put(() => ({ done: true, moving: {}, counts: tried.reached, typed: {} }));
      told.current.onEnd();
    })();
  }, []);
  return { run, start, yes, stop };
}
