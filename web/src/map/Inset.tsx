// The map of one business, at the top of its own page: the same picture, holding still so the page
// scrolls past it. Pressing a loop or a person goes into the map there.

import { useEffect, useMemo, useRef, useState } from "react";
import { useMapData } from "./data";
import { arrange, around, fit, PHONE, WIDE } from "./place";
import { Scene } from "./Scene";

const NONE: ReadonlySet<string> = new Set();

export default function MapInset({ space }: { space: string }) {
  const data = useMapData(space);
  const phone = typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches;
  const shape = phone ? PHONE : WIDE;
  const root = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  // Oldest first, as the map itself orders them.
  const loops = useMemo(() => [...data.loops].reverse().sort((a, b) => a.day.localeCompare(b.day)), [data.loops]);
  const placed = useMemo(() => arrange([space], loops, {}, shape), [space, loops, shape]);
  const all = around([...placed.areas.values()]);
  const h = Math.min(phone ? 420 : 460, Math.max(220, (all.h / all.w) * w));
  const view = fit(all, { w, h, top: 8, foot: 8 }, 0.62);
  const waits = useMemo(() => new Map(loops.map((l) => [l.at, data.waits.filter((x) => x.loop === l.at).length])), [loops, data.waits]);
  const shown = data.ready && loops.length > 0;
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const r = new ResizeObserver(() => setW(el.clientWidth));
    r.observe(el);
    return () => r.disconnect();
  }, [shown]);
  const go = (at: string) => void (window.location.hash = `#/map?at=${encodeURIComponent(at)}`);
  // With no loop yet there's nothing to draw, and the page says what it knows instead.
  if (!shown) return null;
  return (
    <section aria-label="Its map" className="space-y-1">
      <div ref={root} className="canvas-fill relative overflow-hidden rounded-panel ring-1 ring-border" style={{ height: h }}>
        {w > 0 && (
          <Scene businesses={data.businesses} loops={loops} feeding={data.feeding} people={data.people} waits={waits} news={null} placed={placed} shape={shape} view={view} room={{ w, h }} selected={NONE} person={null} tried={null} onLoop={go} onKeys={(e, at) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), go(at))} />
        )}
      </div>
      <a href="#/map" className="inline-block rounded-item text-sm underline decoration-border underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-3">
        Open the map
      </a>
    </section>
  );
}
