// A person on screen. Tract never fetches a photo or shows initials: each name gets its own small
// dithered tile, two colours blended through a 4x4 Bayer grid, so the same person is recognisable in a
// list, a draft and a result. People are the only thing in the app drawn this way.

import { cn } from "@/lib/utils";

const CELLS = 16;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const COLORS = 8;

const hash = (s: string): number => {
  let h = 2166136261;
  for (const c of s.trim().toLowerCase()) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  // Mixed once more, so names a letter apart don't land on the same tile.
  h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
  return (h ^ (h >>> 13)) >>> 0;
};

// The cells that take the second colour: a ramp across the tile at the name's own angle, dithered.
const drawn = new Map<string, { color: number; path: string }>();
const faceOf = (name: string) => {
  const was = drawn.get(name);
  if (was) return was;
  const h = hash(name);
  const angle = (((h >>> 8) % 16) / 16) * Math.PI * 2;
  const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
  let path = "";
  for (let y = 0; y < CELLS; y++)
    for (let x = 0; x < CELLS; x++) {
      const t = 0.5 + (((x + 0.5) / CELLS - 0.5) * dx + ((y + 0.5) / CELLS - 0.5) * dy) * 0.95;
      if (t > ((BAYER[(y % 4) * 4 + (x % 4)] ?? 0) + 0.5) / 16) path += `M${x} ${y}h1v1h-1z`;
    }
  const face = { color: (h % COLORS) + 1, path };
  drawn.set(name, face);
  return face;
};

const SIZE = { sm: "size-5 rounded-[6px]", md: "size-8 rounded-[10px]" } as const;

export function Face({ name, size = "md", className }: { name: string; size?: keyof typeof SIZE; className?: string }) {
  const { color, path } = faceOf(name);
  return (
    <svg viewBox={`0 0 ${CELLS} ${CELLS}`} shapeRendering="crispEdges" aria-hidden="true" data-slot="face" className={cn("shrink-0 overflow-hidden", SIZE[size], className)} style={{ background: `var(--face-${color}-light)`, color: `var(--face-${color})` }}>
      <path d={path} fill="currentColor" />
    </svg>
  );
}

// Several people at once, overlapping, and how many more there are.
export function Faces({ names, max = 5 }: { names: string[]; max?: number }) {
  if (!names.length) return null;
  return (
    <span className="flex items-center" aria-hidden="true">
      {names.slice(0, max).map((n, i) => (
        <Face key={`${i}-${n}`} name={n} size="sm" className={cn("ring-2 ring-surface", i > 0 && "-ml-1.5")} />
      ))}
      {names.length > max && <span className="ml-1 text-xs text-muted-foreground tabular-nums">+{names.length - max}</span>}
    </span>
  );
}
