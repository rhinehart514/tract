// A business drawn inside something else: a pane, or a workspace that's about part of it. The same parts
// in the same places as on its own screen (./Business.tsx), made to fit, with what's asked about lit.

import { useReducedMotion } from "motion/react";
import { useMemo, type CSSProperties } from "react";
import { addressOf } from "@protocol/client.ts";
import { folded } from "@core/operating.ts";
import { ErrorState } from "@/components/patterns/ErrorState";
import { Skeleton } from "@/components/patterns/Skeleton";
import { useWidth } from "@/environment/drawings/useWidth";
import { hashOf } from "@/now/where";
import { Lines } from "./Lines";
import { inkOf } from "@/lib/ink";
import { PartNode } from "./Parts";
import { arrange, PHONE } from "./places";
import { useModel } from "./useModel";

interface PictureProps {
  space: string;
  // Only the parts these steps are on are lit.
  steps?: string[] | undefined;
  picked?: string | null | undefined;
  // Without it, pressing a part opens the business on it.
  onPick?: ((id: string | null, name: string) => void) | undefined;
  // It says what holds it back unless something over it already does.
  quiet?: boolean;
}
const NARROW = 640;
const PAD = 20;

export function Picture({ space, steps, picked = null, onPick, quiet = false }: PictureProps) {
  const { model: m, error, retry } = useModel(space);
  const still = useReducedMotion() ?? false;
  const [ref, width] = useWidth();
  const narrow = width > 0 && width < NARROW;
  const drawn = useMemo(() => {
    if (!m) return null;
    const shown = folded(m);
    return { shown, where: arrange({ model: m, shown, view: null, phone: narrow }) };
  }, [m, narrow]);
  if (error) return <ErrorState message={`Can't read how it works: ${error.message}`} onRetry={retry} />;
  if (!m || !drawn) return <Skeleton className="h-64 w-full rounded-tile" />;
  const { shown, where } = drawn;
  const b = where.box;
  const z = narrow ? Math.min(1.1, width / PHONE) : Math.min(1, (width - PAD * 2) / b.w);
  const on = new Set(steps?.length ? shown.parts.filter((p) => p.steps.some((s) => steps.includes(s))).map((p) => p.id) : []);
  const holds = shown.into.get(m.holds.part) ?? m.holds.part;
  const ink: CSSProperties & { "--ink": string } = { "--ink": inkOf(space) };
  return (
    <div style={ink}>
      {!quiet && (
        <div className="px-1 pb-1">
          <p className="text-base leading-snug font-medium text-balance">{m.holds.says}</p>
          {m.holds.why[0] && <p className="max-w-2xl text-sm text-muted-foreground">{m.holds.why[0]}</p>}
        </div>
      )}
      <div ref={ref} role="group" aria-label={`${m.name}, how it runs`} className="canvas-fill relative w-full overflow-hidden rounded-tile" style={{ height: b.h * z + PAD * 2 }}>
        {width > 0 && (
          <div className="absolute top-0 left-0 origin-top-left" style={{ transform: `translate(${narrow ? (width - PHONE * z) / 2 : width / 2 - (b.x + b.w / 2) * z}px, ${PAD - b.y * z}px) scale(${z})` }}>
            <Lines lines={where.lines} picked={null} reached={null} still={still} />
            {[...where.parts].map(([id, slot]) => {
              const p = shown.parts.find((x) => x.id === id);
              return p && <PartNode key={id} p={p} m={m} slot={slot} lens="whole" projected={null} picked={picked === id} faint={on.size > 0 && !on.has(id)} holds={holds === id} ready={false} still onPick={() => (onPick ? onPick(picked === id ? null : id, p.name) : (window.location.hash = hashOf(addressOf(space, "part", p.of[0] ?? p.id))))} />;
            })}
          </div>
        )}
      </div>
    </div>
  );
}
