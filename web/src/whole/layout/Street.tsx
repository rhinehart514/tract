// People going past the pages: as wide at each page as its visits, with a dot for some of them. It only
// says how many looked at each page; who went from one to the next isn't known, so it's never said.

import { useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";
import { shortDay } from "@core/dates.ts";
import type { Piece } from "@core/picture.ts";
import type { Facts } from "@core/picturefacts.ts";
import { Tooltip } from "@/components/ui/tooltip";
import { num } from "../usePicture";

interface StreetProps {
  pages: readonly Piece[];
  facts: Readonly<Record<string, Facts>>;
  // Whether anything reads visits here at all.
  known: boolean;
  down?: boolean;
  onConnect: () => void;
}
export function Street({ pages, facts, known, down = false, onConnect }: StreetProps) {
  const v = pages.map((p) => facts[p.key]?.visits?.value ?? 0);
  const first = pages.map((p) => facts[p.key]?.visits).find(Boolean);
  const top = Math.max(1, ...v);
  // Half its width at each page, out of 50.
  const half = v.map((n) => (known ? 4 + Math.sqrt(n / top) * 42 : 3));
  const at = (i: number) => ((i + 0.5) / pages.length) * 1000;
  const xy = (along: number, across: number) => (down ? `${across} ${along}` : `${along} ${across}`);
  const points = [[0, half[0] ?? 4], ...half.map((h, i) => [at(i), h]), [1000, half.at(-1) ?? 4]] as [number, number][];
  const side = (sign: 1 | -1, ps: [number, number][]) => ps.map(([x, h], i) => {
    const was = ps[i - 1];
    if (!was) return "";
    const mid = (was[0] + x) / 2;
    return `C${xy(mid, 50 + sign * was[1])} ${xy(mid, 50 + sign * h)} ${xy(x, 50 + sign * h)}`;
  }).join("");
  const back = [...points].reverse();
  const path = `M${xy(0, 50 - (points[0]?.[1] ?? 4))}${side(-1, points)}L${xy(1000, 50 + (back[0]?.[1] ?? 4))}${side(1, back)}Z`;
  return (
    <div role="group" aria-label={known ? `Visits to each page${first ? ` in ${first.days} days, from ${first.from}` : ""}` : "Visits"} data-known={known ? "yes" : "no"} className={down ? "wp-street wp-street-down" : "wp-street"}>
      <svg viewBox={down ? "0 0 100 1000" : "0 0 1000 100"} preserveAspectRatio="none" aria-hidden="true"><path d={path} vectorEffect="non-scaling-stroke" /></svg>
      {known && <Walking v={v} half={half} down={down} />}
      {known ? pages.map((p, i) => {
        const f = facts[p.key]?.visits;
        return (
          <Tooltip key={p.key} label={f ? `${p.name}: ${num(f.value)} ${f.what} in ${f.days} days, through ${shortDay(f.through)}, from ${f.from}` : `${p.name}: nothing counted`}>
            <span style={{ [down ? "top" : "left"]: `${at(i) / 10}%`, [down ? "left" : "top"]: "50%" }} className="absolute -translate-1/2 rounded-item bg-background px-1.5 py-0.5 text-xs font-medium whitespace-nowrap tabular-nums ring-1 ring-border">
              {f ? num(f.value) : "–"}{!down && i === 0 && f && <span className="font-normal text-muted-foreground"> {f.what}</span>}
            </span>
          </Tooltip>
        );
      }) : !down && (
        <button type="button" onClick={onConnect} className="absolute top-1/2 left-1/2 -translate-1/2 rounded-item bg-background px-2.5 py-1 text-sm whitespace-nowrap ring-1 ring-border outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection">
          <span className="text-muted-foreground">Who comes isn’t known.</span> Connect visits
        </button>
      )}
    </div>
  );
}

interface Dot { x: number; y: number; to: number; v: number; a: number }
const MOST = 70;
function Walking({ v, half, down }: { v: number[]; half: number[]; down: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const still = useReducedMotion();
  const said = JSON.stringify([v, half]);
  useEffect(() => {
    const c = ref.current;
    const [counts, widths] = JSON.parse(said) as [number[], number[]];
    const total = counts.reduce((a, b) => a + b, 0);
    if (!c || still || !total) return;
    const ink = getComputedStyle(c).getPropertyValue("--ink").trim() || getComputedStyle(c).color;
    const n = counts.length;
    // Each one is at a page, as often as that page is looked at, and goes on a little way.
    const born = (): Dot => {
      let r = Math.random() * total;
      const i = Math.max(0, counts.findIndex((x) => (r -= x) < 0));
      const from = (i + Math.random() * 0.5) / n;
      return { x: from, y: Math.random() * 1.3 - 0.65, to: from + 0.6 / n, v: (0.00008 + Math.random() * 0.00007) * (7 / Math.max(n, 3)), a: 0 };
    };
    const dots = Array.from({ length: Math.min(MOST, Math.ceil(Math.sqrt(total) * 1.6)) }, () => ((d) => ({ ...d, x: d.x + Math.random() * (d.to - d.x), a: Math.random() }))(born()));
    let frame = 0;
    let was = performance.now();
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const ms = Math.min(50, now - was);
      was = now;
      const [w, h, d] = [c.clientWidth, c.clientHeight, window.devicePixelRatio || 1];
      if (c.width !== Math.round(w * d)) [c.width, c.height] = [Math.round(w * d), Math.round(h * d)];
      const g = c.getContext("2d");
      if (!g) return;
      g.setTransform(d, 0, 0, d, 0, 0);
      g.clearRect(0, 0, w, h);
      g.fillStyle = ink;
      dots.forEach((o, i) => {
        o.x += o.v * ms;
        o.a = o.x < o.to ? Math.min(1, o.a + ms / 500) : o.a - ms / 500;
        if (o.a <= 0 || o.x > 1) return void (dots[i] = born());
        const at = Math.min(n - 1, Math.max(0, Math.floor(o.x * n)));
        const [along, across] = down ? [h, w] : [w, h];
        const y = across / 2 + o.y * ((widths[at] ?? 4) / 100) * across;
        g.globalAlpha = Math.max(0, o.a) * 0.85;
        g.beginPath();
        if (down) g.arc(y, o.x * along, 2, 0, 7);
        else g.arc(o.x * along, y, 2.2, 0, 7);
        g.fill();
      });
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [said, still, down]);
  return <canvas ref={ref} aria-hidden="true" />;
}
