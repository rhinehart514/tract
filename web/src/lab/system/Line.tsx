// The system as one thin line, on columns shared by every business so that where each one breaks
// lines up by eye: solid where measured, dotted where not, red where it broke.

import { useLayoutEffect, useRef, useState } from "react";
import type { SystemData } from "@core/systemread.ts";
import type { Role } from "@core/system.ts";
import { bandPath, edgePath, thick } from "./geometry.ts";
import { viewOf } from "./model.ts";

const COLUMNS: Role[][] = [["shown"], ["visit"], ["try", "join"], ["ask"], ["pay"], ["stay"]];
const H = 40;

export function Line({ data, selected, onSelect }: { data: SystemData; selected?: string | null | undefined; onSelect?: ((step: string | null) => void) | undefined }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const view = viewOf(data);
  const col = width / COLUMNS.length;
  const f = { c: H / 2, vertical: false };
  const spots = view.stations.flatMap((st) => {
    const k = COLUMNS.findIndex((r) => r.includes(st.step.role));
    return k < 0 ? [] : [{ st, s: col * k + col / 2, t: st.size === null ? 8 : thick(st.size, view.domain, H - 6) }];
  });
  return (
    <div ref={ref} className="relative w-full" style={{ height: H }} data-line={data.space}>
      {width > 0 && (
        <svg width={width} height={H} aria-hidden="true">
          {spots.map((b, i) => {
            const a = spots[i - 1];
            if (!a) return null;
            const solid = a.st.is === "measured" && b.st.is === "measured";
            return (
              <g key={b.st.id}>
                {solid && <path d={bandPath(f, a, b)} fill="var(--foreground)" opacity={0.14} />}
                {([1, -1] as const).map((side) => (
                  <path key={side} d={edgePath(f, a, b, side)} fill="none" stroke={solid ? "var(--foreground)" : "var(--muted-foreground)"} strokeWidth={1} strokeDasharray={solid ? undefined : "1 4"} strokeLinecap="round" />
                ))}
              </g>
            );
          })}
          {spots.map((x) => (
            <rect key={x.st.id} x={x.s - 2} y={(H - x.t) / 2} width={4} height={x.t} rx={2} fill={x.st.id === data.constraint.step && data.constraint.is === "broke" ? "var(--destructive)" : x.st.is === "measured" ? "var(--foreground)" : "var(--background)"} stroke={x.st.is === "measured" ? "none" : "var(--muted-foreground)"} strokeDasharray={x.st.is === "measured" ? undefined : "2 2"} />
          ))}
        </svg>
      )}
      {spots.map((x) => (
        <button key={x.st.id} type="button" aria-pressed={selected === x.st.id} aria-label={`${data.name}, ${x.st.label}: ${x.st.number ?? "not measured"}`} onClick={() => onSelect?.(x.st.id)} className="absolute top-0 h-full -translate-x-1/2 rounded-item outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/60 aria-pressed:bg-muted/70" style={{ left: x.s, width: Math.min(col, 44) }} />
      ))}
    </div>
  );
}
