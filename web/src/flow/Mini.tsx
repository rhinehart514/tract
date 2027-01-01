// A drawing small enough to sit in a card: the same tiles and lines as the canvas, to look at and not to
// touch. A change that isn't in yet is dashed, so it's plain what a yes would add.

import { useCallback, useMemo, useState } from "react";
import { linkKey, type Flow } from "@core/flow.ts";
import { cn } from "@/lib/utils";
import { pathFor, ROUND } from "./Canvas";
import { layout, TILE, tileGaps } from "./layout";
import { Tile } from "./looks";
import { readPlaces } from "./places";

// How far its name reaches under a tile, by how it breaks at this size (Tile, in looks.tsx).
const under = (title: string, zoom: number): number => {
  const size = Math.min(26, 14 / zoom);
  return 12 + Math.min(3, Math.ceil((title.length * size * 0.56) / 128)) * size * 1.25;
};
// Where a box was put is where its card is. Tiles are smaller, so they sit closer together.
const CLOSER = { x: 0.46, y: 0.95 };

export interface Fresh {
  boxes: ReadonlySet<string>;
  links: ReadonlySet<string>;
}
// What's in this one and wasn't in that one.
export const newIn = (now: Flow, was: Flow): Fresh => {
  const boxes = new Set(was.boxes.map((b) => b.id));
  const links = new Set(was.links.map(linkKey));
  return { boxes: new Set(now.boxes.filter((b) => !boxes.has(b.id)).map((b) => b.id)), links: new Set(now.links.map(linkKey).filter((k) => !links.has(k))) };
};

interface MiniProps {
  flow: Flow;
  // Its text, which is where the places boxes were put by hand are kept.
  text: string;
  fresh?: Fresh | undefined;
  drops?: readonly string[] | undefined;
  // Seen from close enough to read these and what they touch.
  near?: readonly string[] | undefined;
  counts?: Record<string, number> | undefined;
  label: string;
  className?: string;
}

export function Mini({ flow, text, fresh, drops, near, counts, label, className }: MiniProps) {
  const [room, setRoom] = useState({ w: 0, h: 0 });
  const measure = useCallback((el: HTMLDivElement | null) => {
    if (!el) return undefined;
    const r = new ResizeObserver(() => setRoom((was) => (was.w === el.clientWidth && was.h === el.clientHeight ? was : { w: el.clientWidth, h: el.clientHeight })));
    r.observe(el);
    return () => r.disconnect();
  }, []);
  const at = useMemo(() => {
    const places = Object.fromEntries(Object.entries(readPlaces(text)).map(([id, p]) => [id, { x: p.x * CLOSER.x, y: p.y * CLOSER.y }]));
    return layout(flow, Object.fromEntries(flow.boxes.map((b) => [b.id, { w: TILE, h: TILE }])), "LR", places, tileGaps("LR"));
  }, [flow, text]);
  const rect = (id: string) => ({ ...(at[id] ?? { x: 0, y: 0 }), w: TILE, h: TILE });
  const title = (id: string) => flow.boxes.find((b) => b.id === id)?.title ?? "";
  const back = flow.links.some((l) => !l.tie && rect(l.b).x < rect(l.a).x);
  const touches = (id: string) => near?.includes(id) || flow.links.some((l) => (l.a === id && near?.includes(l.b)) || (l.b === id && near?.includes(l.a)));
  const seen = near?.length ? flow.boxes.filter((b) => touches(b.id)) : flow.boxes;
  const view = (() => {
    const rs = seen.map((b) => rect(b.id));
    if (!rs.length || !room.w) return { x: 0, y: 0, z: 0 };
    const x0 = Math.min(...rs.map((r) => r.x)) - 34;
    const y0 = Math.min(...rs.map((r) => r.y)) - 20;
    const x1 = Math.max(...rs.map((r) => r.x)) + TILE + 34;
    const y1 = Math.max(...rs.map((r) => r.y)) + TILE + (back ? ROUND + 84 : 84);
    const z = Math.min(0.9, room.w / (x1 - x0), room.h / (y1 - y0));
    return { x: room.w / 2 - ((x0 + x1) / 2) * z, y: room.h / 2 - ((y0 + y1) / 2) * z, z };
  })();
  return (
    <div ref={measure} role="img" aria-label={label} className={cn("pointer-events-none relative overflow-hidden rounded-tile select-none", className)}>
      <div aria-hidden="true" className="canvas-fill absolute inset-0" />
      {view.z > 0 && (
        <div aria-hidden="true" className="absolute top-0 left-0 origin-top-left" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
          <svg className="absolute top-0 left-0 size-px overflow-visible">
            {flow.links.map((l) => {
              const added = fresh?.links.has(linkKey(l));
              const { d } = pathFor(rect(l.a), rect(l.b), "LR", l.tie, [under(title(l.a), view.z), under(title(l.b), view.z)]);
              return <path key={linkKey(l)} d={d} fill="none" strokeLinecap="round" strokeWidth={added ? 4 : 2.5} strokeDasharray={l.tie ? "1 8" : added ? "2 9" : undefined} className={added ? "stroke-selection" : "stroke-(--frame-line)"} />;
            })}
          </svg>
          {flow.boxes.map((b) => (
            <div
              key={b.id}
              style={{ left: rect(b.id).x, top: rect(b.id).y, width: TILE, height: TILE }}
              className={cn("absolute rounded-3xl bg-background shadow-card", fresh?.boxes.has(b.id) && "outline-3 outline-offset-4 outline-selection outline-dashed", drops?.includes(b.id) && "opacity-30")}
            >
              <Tile box={b} flow={flow} count={counts?.[b.id] ?? null} down={false} zoom={view.z} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
