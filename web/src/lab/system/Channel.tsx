// The instrument (docs/specs/business-lab.md): one channel from strangers to money. Solid where it's
// measured, hatched where someone guesses, an open outline where nobody knows; what's acting on each
// step under it, experiments forking off it, and an aim pulling back from the right in the one accent.
// Shapes are drawn by hand in SVG; every word and number is HTML on top, so it reads, tabs and scales.

import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import type { Acting, SystemData } from "@core/systemread.ts";
import { count } from "@core/system.ts";
import { shortDay } from "@core/dates.ts";
import { bandPath, decades, draggedShare, edgePath, nudged, tearPath, thick, type Frame } from "./geometry.ts";
import { betsOn, readable, shareWords, sourceOf, viewOf, type Link, type Station, type View } from "./model.ts";
import { toast } from "@/components/ui/toast";
import { say } from "./say.ts";
import { Source, type Told } from "./Source.tsx";

export interface ChannelProps {
  data: SystemData;
  steps?: string[] | undefined;
  size: "full" | "part";
  selected?: string | null | undefined;
  onSelect?: ((step: string | null) => void) | undefined;
  week?: string | null | undefined;
  // Asked to set or change the aim.
  onAim?: (() => void) | undefined;
  // What opens in place under the selected step, with the channel still in view.
  detail?: ReactNode;
  big?: boolean | undefined;
}

const NONE: Record<string, number> = {};
// What an unknown step is drawn at: an opening, not a count.
const UNKNOWN = 56;
const useWidth = () => {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
};

const OF_KIND: Record<Acting["is"], string> = { page: "page", change: "change", channel: "way in", offer: "offer", copy: "draft", version: "version", idea: "idea", person: "person", waiting: "", flow: "flow", experiment: "trying" };

export function Channel(p: ChannelProps) {
  const [ref, width] = useWidth();
  // A what-if belongs to the business it was tried on, and to now.
  const of = `${p.data.space} ${p.week ?? ""}`;
  const [tried, setTried] = useState<{ of: string; set: Record<string, number> }>({ of, set: NONE });
  const set = tried.of === of ? tried.set : NONE;
  const setSet = useCallback((next: (s: Record<string, number>) => Record<string, number>) => setTried((t) => ({ of, set: next(t.of === of ? t.set : NONE) })), [of]);
  const [dragging, setDragging] = useState(false);
  const [told, setTold] = useState<Told | null>(null);
  const [keeping, setKeeping] = useState(false);
  const full = p.size === "full";
  const vertical = width > 0 && width < 620;
  const view = useMemo(() => viewOf(p.data, { week: p.week ?? null, set, only: p.steps }), [p.data, p.week, set, p.steps]);
  const close = useCallback(() => setTold(null), []);
  const tell = (el: Element, t: Omit<Told, "x" | "y">) => {
    const a = el.getBoundingClientRect();
    const b = ref.current?.getBoundingClientRect();
    if (b) setTold({ ...t, x: a.left - b.left, y: a.bottom - b.top });
  };

  const change = useCallback((id: string, v: number) => setSet((s) => ({ ...s, [id]: v })), [setSet]);
  const keep = async () => {
    setKeeping(true);
    let ok = true;
    for (const [what, v] of Object.entries(set)) ok = (await say(p.data.space, "assume-step", { what, value: what === "price" ? Math.round(v) : Math.round(v * 10_000) / 100, why: "Set by dragging the channel" })) !== null && ok;
    setKeeping(false);
    if (!ok) return;
    setSet(() => NONE);
    // The way back: what was there before is said again, or the guess is taken away.
    const before = p.data.assumptions;
    const kept = Object.keys(set);
    const undo = async () => {
      let back = true;
      for (const what of kept) {
        const had = before.filter((a) => a.what === what).at(-1);
        const to = (v: number) => (what === "price" ? v : Math.round(v * 10_000) / 100);
        back = (await say(p.data.space, "assume-step", had ? { what, value: to(had.value), low: to(had.low), high: to(had.high), why: had.why } : { what, value: null })) !== null && back;
      }
      if (back) toast.show("Put back as it was.");
    };
    toast.show("Kept as your guess.", { label: "Undo", run: () => void undo() });
  };

  const [detailH, setDetailH] = useState(0);
  // Top to bottom, each row is as tall as its words turn out to be.
  const [rows, setRows] = useState("");
  const openAt = p.detail ? view.stations.findIndex((s) => s.id === p.selected) : -1;
  const reach = p.detail && openAt < 0;
  // The callback is new for each step opened, so it's measured afresh.
  const detail = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const ro = new ResizeObserver(() => setDetailH(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Measured again when a row's words reflow: a font arriving, a turned phone.
  useLayoutEffect(() => {
    if (!vertical) return;
    // The sentence first, then each step in order.
    const call = ref.current?.querySelector<HTMLElement>("[data-call]");
    const els = [...(ref.current?.querySelectorAll<HTMLElement>("[data-row]") ?? [])];
    const all = call ? [call, ...els] : els;
    const ro = new ResizeObserver(() => setRows([call?.offsetHeight ?? 0, ...els.map((el) => el.offsetHeight)].join(",")));
    for (const el of all) ro.observe(el);
    return () => ro.disconnect();
  });
  const layout = useMemo(() => (width ? (vertical ? tall(view, width, p.data, full, openAt, detailH, rows.split(",").map(Number)) : wide(view, width, p.data, full, Boolean(p.detail), p.big)) : null), [view, width, vertical, p.data, full, openAt, detailH, p.detail, rows, p.big]);
  const uid = useId().replace(/:/g, "");

  return (
    <div ref={ref} className="relative w-full min-w-0 select-none" data-channel={p.data.space}>
      {layout && (
        <>
          <Drawing layout={layout} view={view} data={p.data} uid={uid} still={!dragging} selected={p.selected ?? null} />
          <Words layout={layout} view={view} data={p.data} full={full} selected={p.selected ?? null} onSelect={p.onSelect} tell={tell} onDrag={change} onDragging={setDragging} set={set} onAim={p.onAim} />
          {told && <Source told={told} width={width} onClose={close} />}
          {p.detail && (
            <div ref={detail} className={vertical && !reach ? "absolute inset-x-0" : "relative mt-3"} style={vertical && !reach ? { top: layout.spots[openAt + 1]?.y !== undefined ? (layout.spots[openAt + 1]?.y ?? 0) - detailH - 12 : layout.end - detailH - 4 } : undefined}>
              {/* Where it opens from. */}
              {!vertical && openAt >= 0 && <span aria-hidden="true" className="absolute -top-1.5 size-3 rotate-45 rounded-[2px] bg-background" style={{ left: (layout.spots[openAt]?.x ?? 0) + 14 }} />}
              {p.detail}
            </div>
          )}
        </>
      )}
      {Object.keys(set).length > 0 && view.back && (
        <div role="status" className="relative z-bar mx-auto mt-2 flex w-fit max-w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-panel bg-background py-2 pr-2 pl-4 text-sm shadow-float">
          <span>You're trying numbers out. Nothing is kept yet.</span>
          <button type="button" disabled={keeping} onClick={() => void keep()} className="rounded-full bg-primary px-3 py-1.5 text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-2.5">
            Keep as my guess
          </button>
          <button type="button" onClick={() => setSet(() => NONE)} className="rounded-full px-3 py-1.5 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-2.5">
            Put back
          </button>
        </div>
      )}
    </div>
  );
}

// ---- where everything goes

interface Spot {
  // Along the flow.
  s: number;
  // Thickness drawn.
  t: number;
  // Words: a box.
  x: number;
  y: number;
  w: number;
}
interface Layout {
  vertical: boolean;
  width: number;
  height: number;
  frame: Frame;
  max: number;
  spots: Spot[];
  // The stub past the last step, toward the money and the aim.
  end: number;
  callout: { x: number; y: number; w: number } | null;
  aim: { x: number; y: number; w: number };
  acting: { y: number; x: number[] } | null;
  side: { frame: Frame; spots: Spot[]; max: number } | null;
  forks: { frame: number } | null;
}

const tOf = (st: Station, domain: number, max: number): number => (st.size === null ? Math.min(UNKNOWN, max * 0.3) : thick(st.size, domain, max));
const constraintAt = (view: View, data: SystemData): number => (view.week ? -1 : view.stations.findIndex((s) => s.id === data.constraint.step));

const wide = (view: View, width: number, data: SystemData, full: boolean, open: boolean, big = false): Layout => {
  const n = view.stations.length;
  const aimW = full ? Math.max(150, Math.min(196, width * 0.14)) : 0;
  const colW = (width - aimW - 8) / Math.max(1, n);
  // Nothing to size by: the outline needs no height, and what would light it up comes into view.
  const max = view.stations.every((s) => s.size === null) ? 96 : full ? Math.max(130, Math.min(216, colW * 0.92, window.innerHeight * 0.19)) : big ? 168 : 96;
  const at = constraintAt(view, data);
  const callW = Math.min(520, Math.max(320, colW * 2.2));
  const callH = full && at >= 0 ? (width < 900 ? 92 : 72) : 0;
  const top = callH + 68 + (view.stations.some((s) => s.wasSays) ? 32 : 0) + (view.back ? 18 : 0) + (view.stations.some((s) => s.number === null) ? 16 : 0);
  const forks = view.experiments.length ? 84 : 0;
  const c = top + forks + max / 2 + 6;
  const spots = view.stations.map((st, i): Spot => ({ s: 6 + colW * i + 3, t: tOf(st, view.domain, max), x: 6 + colW * i, y: callH + 4, w: colW - 12 }));
  const under = c + max / 2 + 14;
  const sideH = full && view.side && !open ? 56 : 0;
  const actingY = under + sideH;
  const most = Math.max(0, ...view.stations.map((s) => Math.min(2, s.acting.length) + (s.acting.length > 2 ? 0.5 : 0)));
  const height = full && !open ? actingY + (most ? most * 54 + 6 : 0) : c + max / 2 + 14;
  const side =
    full && view.side && !open
      ? {
          frame: { c: under + 24, vertical: false },
          max: 30,
          spots: view.side.stations.map((st, i): Spot => {
            // Lined up under the main steps, ending where it joins.
            const join = Math.max(0, view.stations.findIndex((s) => s.id === view.side?.joins));
            const k = Math.max(0, join - (view.side?.stations.length ?? 0)) + i;
            return { s: 6 + colW * k + 3, t: thick(st.size ?? 0, view.domain, 30) , x: 6 + colW * k, y: under + 38, w: colW - 12 };
          }),
        }
      : null;
  return {
    vertical: false,
    width,
    height,
    frame: { c, vertical: false },
    max,
    spots,
    end: full ? width - aimW + 4 : width - 6,
    callout: callH ? { x: Math.max(6, Math.min((spots[at]?.x ?? 6), width - callW - 6)), y: 0, w: callW } : null,
    aim: { x: width - aimW + 14, y: c - 46, w: aimW - 16 },
    acting: full && !open ? { y: actingY, x: spots.map((s) => s.x) } : null,
    side,
    forks: forks ? { frame: top + 14 } : null,
  };
};

const tall = (view: View, width: number, data: SystemData, full: boolean, open: number, openH: number, rows: number[]): Layout => {
  const max = Math.min(104, width * 0.27);
  const c = max / 2 + 12;
  const tx = max + 34;
  const at = constraintAt(view, data);
  let y = 12;
  let callout: Layout["callout"] = null;
  const [called = 0, ...tallRows] = rows;
  const spots = view.stations.map((st, i): Spot => {
    if (i === at && full) {
      callout = { x: tx, y: y + 8, w: width - tx - 4 };
      y += (called || 170) + 26;
    }
    const spot = { s: y + 4, t: tOf(st, view.domain, max), x: tx, y, w: width - tx - 4 };
    y += Math.max(104, (tallRows[i] || 108) + 18);
    if (i === open) y += openH + 20;
    return spot;
  });
  const end = y + 6;
  let side: Layout["side"] = null;
  const aimY = end + 8;
  y = aimY + (full ? 96 : 0);
  if (full && view.side) {
    side = { frame: { c: 28, vertical: true }, max: 30, spots: view.side.stations.map((st, i): Spot => ({ s: y + 24 + i * 58, t: thick(st.size ?? 0, view.domain, 30), x: 62, y: y + 14 + i * 58, w: width - 66 })) };
    y += 24 + view.side.stations.length * 58;
  }
  return { vertical: true, width, height: y + 4, frame: { c, vertical: true }, max, spots, end, callout, aim: { x: 0, y: aimY, w: width }, acting: null, side, forks: null };
};

// ---- the shapes

function Drawing({ layout: l, view, data, uid, still, selected }: { layout: Layout; view: View; data: SystemData; uid: string; still: boolean; selected: string | null }) {
  const f = l.frame;
  const at = constraintAt(view, data);
  const glide = still ? "[&_path]:transition-[d] [&_rect]:transition-all [&_path]:duration-300 [&_rect]:duration-300" : "";
  const broke = data.constraint.is === "broke";
  const pinched = data.constraint.is === "volume" || data.constraint.is === "weak";
  const bar = (spot: Spot) => (f.vertical ? { x: f.c - spot.t / 2, y: spot.s - 2.5, width: spot.t, height: 5 } : { x: spot.s - 2.5, y: f.c - spot.t / 2, width: 5, height: spot.t });
  const sel = view.stations.findIndex((s) => s.id === selected);
  const selSpot = sel >= 0 ? l.spots[sel] : null;

  return (
    <svg width={l.width} height={l.height} viewBox={`0 0 ${l.width} ${l.height}`} className={`absolute inset-x-0 top-0 overflow-visible ${glide}`} aria-hidden="true">
      <style>{`@media (prefers-reduced-motion: no-preference) { [data-channel] .drift { animation: drift 2.4s linear infinite; } } @keyframes drift { to { stroke-dashoffset: -28; } }`}</style>
      <defs>
        <pattern id={`${uid}-hatch`} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="7" stroke="var(--muted-foreground)" strokeWidth="1.4" opacity="0.55" />
        </pattern>
      </defs>
      {selSpot && (l.vertical ? <rect x={0} y={selSpot.y - 8} width={l.width} height={(l.spots[sel + 1]?.y ?? l.end) - selSpot.y - 4} rx={14} fill="var(--muted)" opacity={0.7} /> : <rect x={selSpot.x - 6} y={selSpot.y - 6} width={selSpot.w + 12} height={l.height - selSpot.y} rx={14} fill="var(--muted)" opacity={0.7} />)}

      {/* The channel between each pair of steps. */}
      {view.stations.map((b, i) => {
        const a = view.stations[i - 1];
        const A = l.spots[i - 1];
        const B = l.spots[i];
        if (!a || !A || !B) return null;
        const from = { s: A.s, t: A.t };
        const to = { s: B.s, t: B.t };
        const known = a.size !== null && b.size !== null;
        const solid = known && a.is === "measured" && b.is === "measured";
        const guess = known && !solid;
        const waist = pinched && i === at ? 0.55 : 0;
        return (
          <g key={b.id}>
            {solid && <path d={bandPath(f, from, to, waist)} fill="var(--foreground)" opacity={0.17} />}
            {guess && <path d={bandPath(f, from, to, waist)} fill={`url(#${uid}-hatch)`} opacity={0.7} />}
            {([1, -1] as const).map((side) => (
              <path key={side} d={edgePath(f, from, to, side, waist)} fill="none" stroke={solid ? "var(--foreground)" : "var(--muted-foreground)"} strokeWidth={solid ? 1.5 : 1.25} strokeDasharray={solid ? undefined : guess ? "6 4" : "2 5"} strokeLinecap="round" className={solid || guess ? undefined : "drift"} />
            ))}
          </g>
        );
      })}

      {/* Past the last step: on toward money. */}
      {(() => {
        const st = view.stations.at(-1);
        const sp = l.spots.at(-1);
        if (!st || !sp) return null;
        const from = { s: sp.s, t: sp.t };
        const to = { s: l.end - 6, t: sp.t };
        const solid = st.is === "measured";
        return (
          <g>
            {solid && <path d={bandPath(f, from, to)} fill="var(--foreground)" opacity={0.17} />}
            {([1, -1] as const).map((side) => (
              <path key={side} d={edgePath(f, from, to, side)} fill="none" stroke={solid ? "var(--foreground)" : "var(--muted-foreground)"} strokeWidth={1.25} strokeDasharray={solid ? undefined : "2 5"} strokeLinecap="round" />
            ))}
          </g>
        );
      })()}

      {/* Before it broke: what the channel was, as a faint line outside what it is. */}
      {view.stations.map((st, i) => {
        const sp = l.spots[i];
        if (!sp || st.was === null) return null;
        const t = thick(st.was, view.domain, l.max);
        const next = view.stations[i + 1];
        const nsp = l.spots[i + 1];
        const to = next?.was != null && nsp ? { s: nsp.s, t: thick(next.was, view.domain, l.max) } : { s: sp.s + (l.vertical ? 46 : sp.w * 0.5), t };
        return (
          <g key={st.id}>
            <path d={bandPath(f, { s: sp.s, t }, to)} fill="var(--destructive)" opacity={0.07} />
            {([1, -1] as const).map((side) => (
              <path key={side} d={edgePath(f, { s: sp.s, t }, to, side)} fill="none" stroke="var(--destructive)" strokeWidth={1.25} strokeDasharray="1 4" strokeLinecap="round" />
            ))}
          </g>
        );
      })}

      {/* What the aim needs, drawn back over what's there. */}
      {view.back &&
        view.stations.map((b, i) => {
          const a = view.stations[i - 1];
          const A = l.spots[i - 1];
          const B = l.spots[i];
          if (!a || !A || !B || a.need === null || b.need === null) return null;
          const from = { s: A.s, t: thick(a.need, view.domain, l.max) };
          const to = { s: B.s, t: thick(b.need, view.domain, l.max) };
          return (
            <g key={b.id}>
              <path d={bandPath(f, from, to)} fill="var(--selection)" opacity={0.1} />
              {([1, -1] as const).map((side) => (
                <path key={side} d={edgePath(f, from, to, side)} fill="none" stroke="var(--selection)" strokeWidth={1.75} strokeLinecap="round" />
              ))}
            </g>
          );
        })}
      {view.back &&
        (() => {
          const i = view.stations.findIndex((s) => s.id === data.aim?.step);
          const st = view.stations[i];
          const sp = l.spots[i];
          if (!st || !sp || st.need === null) return null;
          const t = thick(st.need, view.domain, l.max);
          const last = i === view.stations.length - 1;
          const from = { s: sp.s, t };
          const to = { s: last ? l.end - 6 : sp.s + 36, t };
          return (
            <g>
              {/* The pull: from the aim, back to the step it counts. */}
              {!last && !l.vertical && (
                <path d={`M ${l.end + 12} ${f.c + 30} C ${l.end - 20} ${f.c + l.max / 2 + 10}, ${l.end - 40} ${f.c + l.max / 2 + 10}, ${l.end - 90} ${f.c + l.max / 2 + 10} L ${sp.s + 24} ${f.c + l.max / 2 + 10} Q ${sp.s} ${f.c + l.max / 2 + 10} ${sp.s} ${f.c + t / 2 + 6} m -4 6 l 4 -6 l 4 6`} fill="none" stroke="var(--selection)" strokeWidth={1.25} strokeDasharray="5 4" strokeLinecap="round" strokeLinejoin="round" />
              )}
              <path d={bandPath(f, from, to)} fill="var(--selection)" opacity={0.1} />
              {([1, -1] as const).map((side) => (
                <path key={side} d={edgePath(f, from, to, side)} fill="none" stroke="var(--selection)" strokeWidth={1.75} strokeLinecap="round" />
              ))}
              <rect {...bar({ ...sp, t })} rx={2.5} fill="var(--selection)" />
            </g>
          );
        })()}

      {/* Each step's gauge: as tall as what's there. */}
      {view.stations.map((st, i) => {
        const sp = l.spots[i];
        if (!sp) return null;
        if (st.is === "measured") return <rect key={st.id} {...bar(sp)} rx={2.5} fill="var(--foreground)" />;
        if (st.is === "assumed") return <rect key={st.id} {...bar(sp)} rx={2.5} fill="var(--background)" stroke="var(--foreground)" strokeWidth={1.25} strokeDasharray="4 3" />;
        return <rect key={st.id} {...bar(sp)} rx={2.5} fill="var(--background)" stroke="var(--muted-foreground)" strokeWidth={1} strokeDasharray="2 3" />;
      })}

      {/* Where it's cut: at the step that broke, or where what's measured stops. */}
      {at >= 0 &&
        (broke || data.constraint.is === "dark") &&
        (() => {
          const sp = l.spots[at];
          if (!sp) return null;
          const prev = l.spots[at - 1];
          if (broke) return <path d={tearPath(f, sp.s + (l.vertical ? 34 : Math.min(120, sp.w * 0.45)), Math.max(sp.t * 0.8, 30))} fill="none" stroke="var(--destructive)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />;
          if (!prev) return null;
          const s = prev.s + Math.min(30, (sp.s - prev.s) * 0.25);
          return (
            <g>
              <path d={tearPath(f, s, prev.t, 8, 4)} fill="none" stroke="var(--foreground)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            </g>
          );
        })()}

      {/* The other way in, joining. */}
      {l.side && view.side && <Joining side={l.side} other={view.side} view={view} layout={l} />}

      {/* What's being tried, forking off its step. */}
      {l.forks &&
        betsOn(view.experiments).map((x, k) => {
          const i = view.stations.findIndex((s) => s.id === x.step);
          const A = l.spots[i - 1];
          const B = l.spots[i];
          const prev = view.stations[i - 1]?.size ?? null;
          if (!A || !B) return null;
          const lane = (l.forks?.frame ?? 0) + (k % 2) * 36;
          const band = (share: number) => (prev === null ? 4 : thick(prev * share, view.domain, l.max) * 0.34);
          const [lo, hi] = [band(x.low), band(x.high)];
          const sx = A.s + 4;
          const sy = f.c - A.t / 2;
          const mx = A.s + (B.s - A.s) * 0.55;
          const ex = B.s + B.w * 0.75;
          const came = x.came !== null ? band(x.came) : null;
          return (
            <g key={x.step}>
              <path d={`M ${sx} ${sy} C ${sx + 40} ${sy}, ${mx - 40} ${lane}, ${mx} ${lane} L ${ex} ${lane}`} fill="none" stroke="var(--foreground)" strokeWidth={1.25} strokeDasharray={x.came !== null ? undefined : "5 4"} />
              <rect x={mx} y={lane - hi / 2} width={ex - mx} height={Math.max(2, hi)} rx={3} fill="var(--foreground)" opacity={0.07} />
              <rect x={mx} y={lane - lo / 2} width={ex - mx} height={Math.max(2, lo)} rx={2} fill="var(--foreground)" opacity={0.09} />
              {came !== null && <rect x={ex - 3} y={lane - came / 2} width={5} height={Math.max(6, came)} rx={2.5} fill="var(--foreground)" />}
            </g>
          );
        })}
    </svg>
  );
}

function Joining({ side: s, other, view, layout: l }: { side: NonNullable<Layout["side"]>; other: NonNullable<View["side"]>; view: View; layout: Layout }) {
  const sf = s.frame;
  const last = s.spots.at(-1);
  const into = l.spots[view.stations.findIndex((x) => x.id === other.joins)];
  return (
    <g>
      {other.stations.map((st, i) => {
        const sp = s.spots[i];
        const nx = s.spots[i + 1];
        const next = other.stations[i + 1];
        if (!sp) return null;
        const open = !next?.size;
        const t = Math.max(sp.t, 3);
        return (
          <g key={st.id}>
            {nx && next && ([1, -1] as const).map((edge) => <path key={edge} d={edgePath(sf, { s: sp.s, t: sp.t }, { s: nx.s, t: nx.t }, edge)} fill="none" stroke="var(--muted-foreground)" strokeWidth={1.25} strokeDasharray={open ? "2 5" : undefined} strokeLinecap="round" />)}
            {!open && nx && <path d={bandPath(sf, { s: sp.s, t: sp.t }, { s: nx.s, t: nx.t })} fill="var(--foreground)" opacity={0.17} />}
            <rect {...(sf.vertical ? { x: sf.c - t / 2, y: sp.s - 2.5, width: t, height: 5 } : { x: sp.s - 2.5, y: sf.c - t / 2, width: 5, height: t })} rx={2} fill={st.size ? "var(--foreground)" : "var(--background)"} stroke={st.size ? "none" : "var(--muted-foreground)"} strokeDasharray={st.size ? undefined : "2 2"} />
          </g>
        );
      })}
      {!l.vertical && last && into && <path d={`M ${last.s + 4} ${sf.c} C ${into.s - 8} ${sf.c}, ${into.s} ${sf.c - 6}, ${into.s} ${l.frame.c + into.t / 2 + 2}`} fill="none" stroke="var(--muted-foreground)" strokeWidth={1.25} strokeDasharray="2 5" strokeLinecap="round" />}
    </g>
  );
}

// ---- the words

interface WordsProps {
  layout: Layout;
  view: View;
  data: SystemData;
  full: boolean;
  selected: string | null;
  onSelect?: ((step: string | null) => void) | undefined;
  tell: (el: Element, t: Omit<Told, "x" | "y">) => void;
  onDrag: (id: string, v: number) => void;
  onDragging: (v: boolean) => void;
  set: Record<string, number>;
  onAim?: (() => void) | undefined;
}

const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-ring/60";

function Words(p: WordsProps) {
  const { layout: l, view, data } = p;
  const at = constraintAt(view, data);
  const toggle = (id: string) => p.onSelect?.(p.selected === id ? null : id);
  const move = (e: KeyboardEvent<HTMLButtonElement>) => {
    const next = e.key === (l.vertical ? "ArrowDown" : "ArrowRight") ? 1 : e.key === (l.vertical ? "ArrowUp" : "ArrowLeft") ? -1 : 0;
    if (!next) return;
    const all = [...(e.currentTarget.closest("[data-channel]")?.querySelectorAll<HTMLButtonElement>("[data-step]") ?? [])];
    const to = all[all.indexOf(e.currentTarget) + next];
    if (to) {
      e.preventDefault();
      to.focus();
    }
  };
  const abs = (x: number, y: number, w?: number) => ({ left: x, top: y, ...(w ? { width: w } : {}) });
  const scale = decades(view.domain);

  return (
    <div className="relative" style={{ height: l.height }}>
      {l.callout && at >= 0 && (
        <div className="absolute" data-call={l.vertical ? "" : undefined} style={abs(l.callout.x, l.callout.y, l.callout.w)}>
          {/* The business's own screen says this in its heading; here it's only what would tell. */}
          {!p.full && (
            <p className={`${l.vertical ? "text-sm" : "text-base"} leading-snug font-medium text-balance`}>
              {data.constraint.is === "broke" && <span className="mr-2 inline-block size-2 rounded-full bg-destructive align-middle" aria-hidden="true" />}
              {data.constraint.says}
            </p>
          )}
          {data.constraint.wouldTell && <p className="mt-1 text-sm text-muted-foreground">{data.constraint.wouldTell}</p>}
        </div>
      )}

      {view.stations.map((st, i) => {
        const sp = l.spots[i];
        if (!sp) return null;
        const step = st.step;
        return (
          <div key={st.id} className="absolute" data-row={l.vertical ? "" : undefined} style={abs(sp.x, sp.y, sp.w)}>
            <button type="button" data-step={st.id} onKeyDown={move} onClick={() => toggle(st.id)} aria-pressed={p.selected === st.id} className={`block min-h-6 max-w-full truncate rounded-item text-left text-sm ${i === at ? "font-medium text-foreground" : "text-muted-foreground"} hover:text-foreground ${FOCUS} pointer-coarse:py-1`}>
              {st.label}
            </button>
            {st.number !== null ? (
              <button type="button" onClick={(e) => p.tell(e.currentTarget, { title: `${st.number} ${st.label.toLowerCase()}`, lines: view.week ? [`${step.number?.source ?? ""}, the week from ${shortDay(view.week)}`] : st.is === "assumed" ? [`A guess, not a count. ${st.unit}.`] : sourceOf(step) })} className={`block rounded-item text-left text-2xl font-medium tracking-tight tabular-nums ${st.is === "assumed" ? "text-muted-foreground" : ""} ${FOCUS}`}>
                {st.number}
              </button>
            ) : (
              <button type="button" onClick={(e) => p.tell(e.currentTarget, { title: view.week ? "Not kept for that week" : "Not measured", lines: view.week ? ["Only some numbers are kept week by week."] : sourceOf(step), action: !view.week && p.full ? <button type="button" onClick={() => p.onSelect?.(st.id)} className={`rounded-full bg-primary px-3 py-1.5 text-primary-foreground ${FOCUS}`}>Open this step</button> : undefined })} className={`block rounded-item text-left text-2xl tracking-tight text-muted-foreground/70 ${FOCUS}`}>
                {view.week && st.is === "unkept" ? "–" : "not known"}
              </button>
            )}
            <p className="line-clamp-2 text-xs text-muted-foreground">{st.unit || (step.connect && !view.week ? `needs ${step.connect}` : "")}</p>
            {st.wasSays && <p className={`text-xs text-balance ${st.fell ? "text-destructive" : "text-muted-foreground"}`}>{st.wasSays}</p>}
            {st.needSays !== null && view.back && (
              <p className="truncate text-xs font-medium text-selection-ink tabular-nums">
                {st.id === data.aim?.step ? "aim: " : "needs "}
                {st.needSays} a month
              </p>
            )}
            {l.vertical && p.full && st.acting.length > 0 && (
              <ul className="mt-2 space-y-1.5" aria-label={`Acting on ${st.label}`}>
                {st.acting.slice(0, 2).map((a) => (
                  <li key={a.at + a.name} className="min-w-0">
                    <ActingLine a={a} onOpen={() => p.onSelect?.(st.id)} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}

      {/* The share between two steps; the unmeasured ones are handles. */}
      {view.links.map((k, i) => {
        const A = l.spots[i - 1];
        const B = l.spots[i];
        const st = view.stations[i];
        if (!k || !A || !B || !st) return null;
        const s = (A.s + B.s) / 2;
        const x = l.vertical ? l.frame.c : s;
        const y = l.vertical ? Math.max(s, A.s + 34) : l.frame.c;
              const name = `Share reaching ${st.label}`;
        const tail = k.from === "needed" ? "needed" : k.from === "assumed" ? "guess" : "";
        const face = `rounded-full px-2.5 py-1 text-sm whitespace-nowrap tabular-nums shadow-card ${k.drag ? "bg-background text-selection-ink ring-1 ring-selection" : k.from === "measured" ? "bg-background" : k.from === "unknown" ? "bg-background text-muted-foreground" : "bg-background ring-1 ring-muted-foreground ring-dashed"}`;
        return (
          <div key={k.into} className="absolute -translate-x-1/2 -translate-y-1/2" style={abs(x, y)}>
            {k.drag && !view.week ? (
              <Handle label={name} face={face} value={k.share} vertical={l.vertical} onChange={(v) => p.onDrag(k.into, v)} onDragging={p.onDragging} text={k.share === null ? "?" : shareWords(k)} tail={tail} onTap={p.full ? () => p.onSelect?.(st.id) : undefined} />
            ) : (
              <button type="button" aria-label={`${name}: ${k.share === null ? "not known" : shareWords(k)}`} onClick={(e) => p.tell(e.currentTarget, shareTold(k, st, p.full ? () => p.onSelect?.(st.id) : undefined))} className={`${face} ${FOCUS} pointer-coarse:py-2`}>
                {k.share === null ? "?" : shareWords(k)}
                {tail ? <span className="ml-1 text-xs text-muted-foreground">{tail}</span> : null}
              </button>
            )}
          </div>
        );
      })}

      {/* The aim, pulling from the money end. */}
      {p.full && !view.week && (
        <div className="absolute" style={abs(l.aim.x, l.aim.y, l.aim.w)}>
          <AimBlock data={data} view={view} set={p.set} onAim={p.onAim} onDrag={p.onDrag} onDragging={p.onDragging} />
        </div>
      )}
      {view.week && p.full && (
        <p className="absolute text-sm text-muted-foreground" style={abs(l.aim.x, l.aim.y + 24, l.aim.w)}>
          As it was the week from {shortDay(view.week)}
        </p>
      )}

      {l.acting &&
        view.stations.map((st, i) =>
          st.acting.length ? (
            <ul key={st.id} className="absolute space-y-1.5" style={abs(l.acting?.x[i] ?? 0, l.acting?.y ?? 0, l.spots[i]?.w)} aria-label={`Acting on ${st.label}`}>
              {st.acting.slice(0, 2).map((a) => (
                <li key={a.at + a.name} className="min-w-0">
                  <ActingLine a={a} onOpen={() => p.onSelect?.(st.id)} />
                </li>
              ))}
              {st.acting.length > 2 && (
                <li>
                  <button type="button" onClick={() => p.onSelect?.(st.id)} className={`rounded-item text-xs text-muted-foreground underline decoration-border underline-offset-4 hover:text-foreground ${FOCUS}`}>
                    and {st.acting.length - 2} more
                  </button>
                </li>
              )}
            </ul>
          ) : null,
        )}
      {l.side &&
        view.side?.stations.map((st, i) => {
          const sp = l.side?.spots[i];
          if (!sp) return null;
          return (
            <button key={st.id} type="button" onClick={() => toggle(st.id)} data-step={st.id} onKeyDown={move} className={`absolute rounded-item text-left ${FOCUS}`} style={abs(sp.x, l.vertical ? sp.y : sp.y - 4, sp.w)}>
              <span className="block truncate text-xs text-muted-foreground">
                <span className="text-sm font-medium text-foreground tabular-nums">{st.number ?? "?"}</span> {st.label.toLowerCase()}
              </span>
            </button>
          );
        })}

      {l.forks &&
        betsOn(view.experiments).map((x, k) => {
          const i = view.stations.findIndex((s) => s.id === x.step);
          const A = l.spots[i - 1];
          const B = l.spots[i];
          if (!A || !B) return null;
          const lane = (l.forks?.frame ?? 0) + (k % 2) * 36;
          const mx = A.s + (B.s - A.s) * 0.55;
          const one = x.bets.length === 1 ? x.bets[0] : undefined;
          const range = `${Math.round(x.low * 100)} to ${Math.round(x.high * 100)}% expected`;
          const told = one
            ? { title: one.what, lines: [`Expected ${Math.round(one.low * 100)} to ${Math.round(one.high * 100)} in 100`, one.cameSays, one.worth.says, `${one.by}, ${shortDay(one.day)}`] }
            : { title: `${x.bets.length} bets on this step`, lines: x.bets.map((b) => `${b.what}: ${Math.round(b.low * 100)} to ${Math.round(b.high * 100)} in 100, ${b.came ? `${Math.round(b.came.value * 100)} came` : "not back"}`) };
          return (
            <button key={x.step} type="button" onClick={(e) => p.tell(e.currentTarget, told)} className={`absolute -translate-y-1/2 rounded-item bg-background px-2 py-0.5 text-left text-xs shadow-card ${FOCUS}`} style={{ ...abs(mx + 6, lane), maxWidth: Math.max(150, B.s + B.w - mx - 6) }}>
              <span className="block truncate font-medium">{one ? one.what : `${x.bets.length} bets`}</span>
              <span className="block truncate text-muted-foreground">
                {range}, {x.back ? (one ? `${Math.round((x.came ?? 0) * 100)}% came` : `${x.back} back`) : "not back"}
              </span>
            </button>
          );
        })}

      {p.full && !l.vertical && scale.length > 0 && view.stations.some((s) => s.size !== null) && (
        <p className="absolute text-xs text-muted-foreground" style={{ right: 0, top: l.frame.c + l.max / 2 - 2 }}>
          Height is how many, on a log scale
        </p>
      )}
      <p className="sr-only">
        {view.stations.map((s) => `${s.label}: ${s.number ?? "not measured"} ${s.unit}.`).join(" ")} {data.constraint.says}
      </p>
    </div>
  );
}

const shareTold = (k: Link, st: Station, open?: () => void): Omit<Told, "x" | "y"> => ({
  title: k.share === null ? `How many reach ${st.label.toLowerCase()} isn't known` : `${shareWords(k)} reach ${st.label.toLowerCase()}`,
  lines: [k.says, ...(st.step.rate?.enough ? [`Probably between ${Math.round(st.step.rate.low * 1000) / 10}% and ${Math.round(st.step.rate.high * 1000) / 10}%`] : [])],
  ...(open && k.from !== "measured" ? { action: <button type="button" onClick={open} className={`rounded-full bg-primary px-3 py-1.5 text-primary-foreground ${FOCUS}`}>Say your guess</button> } : {}),
});

function ActingLine({ a, onOpen }: { a: Acting; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className={`block w-full min-w-0 rounded-item text-left ${FOCUS}`}>
      <span className={`line-clamp-2 text-xs ${a.is === "waiting" && / fell /.test(a.name) ? "text-destructive" : "text-foreground"}`}>{readable(a.name)}</span>
      <span className="block truncate text-xs text-muted-foreground">
        {a.is === "page" || a.is === "experiment" || !OF_KIND[a.is] ? readable(a.says) : `${OF_KIND[a.is]} · ${readable(a.says)}`}
      </span>
    </button>
  );
}

// A number that moves under the hand: up or right raises it.
function Handle({ label, value, vertical, onChange, onDragging, text, tail, face, onTap }: { onTap?: (() => void) | undefined; label: string; value: number | null; vertical: boolean; onChange: (v: number) => void; onDragging: (v: boolean) => void; text: ReactNode; tail?: string; face: string }) {
  const start = useRef<{ p: number; v: number } | null>(null);
  const next = useRef<number | null>(null);
  const raf = useRef(0);
  const v = value ?? 0.05;
  const push = (to: number) => {
    next.current = to;
    raf.current ||= requestAnimationFrame(() => {
      raf.current = 0;
      if (next.current !== null) onChange(next.current);
    });
  };
  const down = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = { p: vertical ? e.clientX : e.clientY, v };
    onDragging(true);
  };
  const moved = (e: ReactPointerEvent) => {
    const s = start.current;
    if (!s) return;
    push(draggedShare(s.v, vertical ? e.clientX - s.p : s.p - e.clientY));
  };
  const up = (e: ReactPointerEvent) => {
    // A press that never moved is asking for the step, where the number can be typed.
    const s = start.current;
    if (s && Math.abs((vertical ? e.clientX : e.clientY) - s.p) < 4 && e.type === "pointerup") onTap?.();
    start.current = null;
    onDragging(false);
  };
  return (
    <button
      type="button"
      role="slider"
      aria-label={label}
      aria-orientation={vertical ? "horizontal" : "vertical"}
      aria-valuemin={0.1}
      aria-valuemax={100}
      aria-valuenow={Math.round(v * 1000) / 10}
      aria-valuetext={`${Math.round(v * 1000) / 10} in 100`}
      onPointerDown={down}
      onPointerMove={moved}
      onPointerUp={up}
      onPointerCancel={up}
      onKeyDown={(e) => {
        const by = e.key === "ArrowUp" || e.key === "ArrowRight" ? 1 : e.key === "ArrowDown" || e.key === "ArrowLeft" ? -1 : e.key === "PageUp" ? 5 : e.key === "PageDown" ? -5 : 0;
        if (!by) return;
        e.preventDefault();
        onChange(nudged(v, by));
      }}
      className={`${face} inline-flex touch-none items-center gap-1 ${vertical ? "cursor-ew-resize" : "cursor-ns-resize"} ${FOCUS} pointer-coarse:py-2`}
    >
      {vertical && <span aria-hidden="true">‹</span>}
      <span className="font-medium">{text}</span>
      {tail ? <span className="text-xs">{tail}</span> : null}
      {vertical ? <span aria-hidden="true">›</span> : <span aria-hidden="true" className="text-xs">↕</span>}
    </button>
  );
}

function AimBlock({ data, view, set, onAim, onDrag, onDragging }: { data: SystemData; view: View; set: Record<string, number>; onAim?: (() => void) | undefined; onDrag: (id: string, v: number) => void; onDragging: (v: boolean) => void }) {
  const aim = data.aim;
  const price = view.back?.handles.find((h) => h.id === "price");
  const base = useRef<{ p: number; v: number } | null>(null);
  const each = set.price ?? price?.value ?? null;
  if (!aim)
    return (
      <div>
        <button type="button" onClick={onAim} className={`rounded-full px-3.5 py-2 text-sm text-selection-ink ring-1 ring-selection/60 hover:bg-selection/5 ${FOCUS}`}>
          Set an aim
        </button>
        <p className="mt-2 text-xs text-muted-foreground">{data.otherAim && data.steps.some((s) => s.number) ? `“${data.otherAim}” isn't something a step counts.` : "What every step would have to be, worked back from it."}</p>
      </div>
    );
  return (
    <div>
      <p className="text-xs font-medium text-selection-ink">Aim</p>
      <button type="button" onClick={onAim} className={`block rounded-item text-left text-base leading-snug font-medium text-selection-ink ${FOCUS}`}>
        {aim.says}
      </button>
      {aim.date && <p className="text-xs text-muted-foreground">by {shortDay(aim.date)}</p>}
      {price && each !== null && (
        <button
          type="button"
          role="slider"
          aria-label="Price each buyer pays"
          aria-valuemin={Math.round(price.low)}
          aria-valuemax={Math.round(price.high * 2)}
          aria-valuenow={Math.round(each)}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            base.current = { p: e.clientY, v: each };
            onDragging(true);
          }}
          onPointerMove={(e) => base.current && onDrag("price", Math.max(1, Math.round(base.current.v * 10 ** ((base.current.p - e.clientY) / 300))))}
          onPointerUp={() => {
            base.current = null;
            onDragging(false);
          }}
          onKeyDown={(e) => {
            const by = e.key === "ArrowUp" || e.key === "ArrowRight" ? 1 : e.key === "ArrowDown" || e.key === "ArrowLeft" ? -1 : 0;
            if (!by) return;
            e.preventDefault();
            onDrag("price", Math.max(1, Math.round(each + by * Math.max(1, each * 0.05))));
          }}
          className={`mt-2 inline-flex cursor-ns-resize touch-none items-center gap-1 rounded-full bg-background px-2.5 py-1 text-sm whitespace-nowrap text-selection-ink tabular-nums ring-1 ring-selection ${FOCUS}`}
        >
          ${count(each)} each <span aria-hidden="true" className="text-xs">↕</span>
        </button>
      )}
      {view.back && view.back.rows.length === 0 && <p className="mt-1 text-xs text-muted-foreground">{view.back.says[0]}</p>}
    </div>
  );
}

