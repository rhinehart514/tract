// The picture itself, at whatever distance: businesses as light areas, loops as cards that open into
// their boxes as you get closer, lines where one starts another, and a dot for each person on the way.
// Drawn in screen pixels, so words stay their own size however far out you are.

import { memo, useEffect, useLayoutEffect, useMemo, useRef, type KeyboardEvent, type PointerEvent as Press } from "react";
import { boxAt, ruleOf } from "@core/flow.ts";
import { pathFor } from "@/flow/Canvas";
import type { Point } from "@/flow/camera";
import { KINDS, tagOf } from "@/flow/Card";
import { WIDTH } from "@/flow/layout";
import type { Tried } from "@/flow/try";
import { cn } from "@/lib/utils";
import type { View } from "@/flow/camera";
import { needOf, stateWord, type Business, type Feeding, type Loop, type Person } from "./model";
import { BOX_H, detailOf, HEAD, inside, onScreen, seen, spots, type Detail, type Inside, type Placed, type Rect, type Shape, type Spot } from "./place";
import type { TriedAll } from "./tryall";

export interface SceneProps {
  businesses: Business[];
  loops: Loop[];
  feeding: Feeding[];
  people: Person[];
  // How many wait for a yes in each loop, and since the day picked, who moved.
  waits: Map<string, number>;
  news: Map<string, { in: number; won: number }> | null;
  placed: Placed;
  shape: Shape;
  view: View;
  room: { w: number; h: number };
  selected: ReadonlySet<string>;
  person: string | null;
  // Made-up people, when trying: how far along.
  tried: { all: TriedAll; frame: number } | null;
  onLoop?: (at: string, add: boolean) => void;
  onBusiness?: (space: string) => void;
  onHold?: (e: Press, space: string) => void;
  onKeys?: (e: KeyboardEvent, at: string) => void;
  // Where the dots are now, for whoever wants to know which one was pressed.
  onSpots?: (spots: Spot[]) => void;
}

const dot = (l: Loop): string => (l.state === "on" || l.state === "changed" ? "bg-success" : l.state === "ended" ? "bg-destructive" : "bg-border");

const Mini = memo(function Mini({ loop, i, z, tried }: { loop: Loop; i: Inside; z: number; tried: { at: Record<string, number>; all: Tried } | null }) {
  const k = i.s * z;
  const f = loop.flow;
  const rect = (id: string) => ({ x: i.dx * z + (i.at[id]?.x ?? 0) * k, y: i.dy * z + (i.at[id]?.y ?? 0) * k, w: (boxAt(f, id)?.kind === "if" ? 264 : WIDTH) * k, h: BOX_H * k });
  const wide = WIDTH * k;
  return (
    <>
      <svg className="pointer-events-none absolute top-0 left-0 size-px overflow-visible" aria-hidden="true">
        {f.links.map((l, n) =>
          i.at[l.a] && i.at[l.b] ? <path key={n} d={pathFor(rect(l.a), rect(l.b), i.dir, l.tie).d} fill="none" strokeWidth={1.5} strokeDasharray={l.tie ? "1 5" : l.guess ? "4 4" : undefined} className="stroke-(--frame-line)" /> : null,
        )}
      </svg>
      {f.boxes.map((b) => {
        const r = rect(b.id);
        const leaking = loop.leak?.box === b.id;
        const n = tried ? (tried.at[b.id] ?? 0) : 0;
        const race = loop.races[b.id];
        const rule = b.kind === "if" ? f.links.filter((l) => l.a === b.id && !l.tie).map((l) => (l.rule && ruleOf(l.rule, b.title).is !== "else" ? l.rule : "else")) : [];
        return (
          <div key={b.id} style={{ left: r.x, top: r.y, width: r.w, height: r.h }} className={cn("absolute overflow-hidden rounded-tile bg-background shadow-card", leaking && "ring-2 ring-destructive")}>
            {wide >= 56 && (
              <div className={cn("space-y-0.5 pt-1.5", wide < 110 ? "px-1.5" : "px-2")}>
                {r.h >= 44 && wide >= 110 && (
                  <p className="flex items-center gap-1 text-xs text-muted-foreground">
                    <span className={cn("size-1.5 shrink-0 rounded-full", b.kind === "agent" ? tagOf(b.title) : KINDS[b.kind].dot)} />
                    <span className="truncate">{b.kind === "agent" ? b.title : KINDS[b.kind].says}</span>
                  </p>
                )}
                {/* Small, it takes two lines rather than lose its words to one. */}
                <p className={cn("text-xs font-medium", wide < 110 ? "leading-tight" : "truncate", wide < 110 && (r.h >= 56 ? "line-clamp-3" : "line-clamp-2"))}>{b.kind === "agent" ? b.job : b.title}</p>
                {r.h >= 70 && (leaking || race || rule.length > 0) && <p className={cn("truncate text-xs", leaking ? "text-destructive" : "text-muted-foreground")}>{leaking ? loop.leak?.says.replace(/ at “.*”$/, " here") : (race ?? rule.join(" / "))}</p>}
              </div>
            )}
            {n > 0 && <span className="absolute right-1 bottom-1 rounded-full bg-selection px-1.5 text-xs font-medium text-primary-foreground tabular-nums">{n}</span>}
          </div>
        );
      })}
    </>
  );
});

const LoopCard = memo(function LoopCard({ loop, detail, waits, news, i, z, tried }: { loop: Loop; detail: Detail; waits: number; news: { in: number; won: number } | null; i: Inside; z: number; tried: { at: Record<string, number>; all: Tried } | null }) {
  const need = tried ? null : needOf(loop, waits);
  const counts = tried
    ? `${Object.values(tried.all.frames[0]?.at ?? {}).reduce((n, x) => n + x, 0)} made up`
    : news
      ? `${news.in} new · ${news.won} ${loop.wonAs}`
      : `${loop.in} in · ${loop.won} ${loop.wonAs}`;
  if (detail === "mark")
    return (
      <span className="grid size-full place-items-center" aria-hidden="true">
        <span className={cn("size-1.5 rounded-full", need?.bad ? "bg-destructive" : waits ? "bg-warning" : dot(loop))} />
      </span>
    );
  return (
    <>
      <span className={cn("flex min-w-0 items-center gap-1.5", detail === "name" ? "px-2 pt-1" : "px-3 pt-2.5")}>
        <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", need?.bad && detail !== "boxes" ? "bg-destructive" : waits ? "bg-warning" : dot(loop))} />
        <span className={cn("min-w-0 flex-1 font-medium", detail === "name" ? "truncate text-xs" : detail === "card" && need ? "line-clamp-2 text-xs leading-tight" : "line-clamp-2 text-sm leading-snug")}>{loop.name}</span>
        {detail !== "name" && <span className="shrink-0 text-xs text-muted-foreground">{stateWord[loop.state]}</span>}
      </span>
      {detail === "card" && (
        <span className="block space-y-0.5 px-3 pt-1">
          <span className="block truncate text-sm text-foreground tabular-nums">{counts}</span>
          {need && <span className={cn("line-clamp-2 text-xs", need.bad ? "text-destructive" : "text-muted-foreground")}>{need.says}</span>}
        </span>
      )}
      {detail === "boxes" && (
        <>
          <span className="block truncate px-3 text-xs text-muted-foreground tabular-nums">
            {counts}
            {need ? ` · ${need.says}` : ""}
          </span>
          <Mini loop={loop} i={i} z={z} tried={tried} />
        </>
      )}
    </>
  );
});

const say = (l: Loop, waits: number): string => `${l.name}: ${stateWord[l.state]}, ${l.in} in, ${l.won} ${l.wonAs}${needOf(l, waits) ? `, ${needOf(l, waits)?.says}` : ""}`;

// A line from one loop to another goes by the sides that face each other, so it crosses as little as it can.
export const feedPath = (a: Rect, b: Rect): { d: string; mid: Point } => {
  const across = b.x >= a.x + a.w ? 1 : b.x + b.w <= a.x ? -1 : 0;
  const from = across ? { x: across > 0 ? a.x + a.w : a.x, y: a.y + a.h / 2 } : { x: a.x + a.w / 2, y: b.y > a.y ? a.y + a.h : a.y };
  const to = across ? { x: across > 0 ? b.x : b.x + b.w, y: b.y + b.h / 2 } : { x: b.x + b.w / 2, y: b.y > a.y ? b.y : b.y + b.h };
  const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  const c = across ? [mid.x, from.y, mid.x, to.y] : [from.x, mid.y, to.x, mid.y];
  return { d: `M${from.x} ${from.y}C${c.join(" ")} ${to.x} ${to.y}`, mid };
};

export function Scene(p: SceneProps) {
  const { view, room, placed } = p;
  const insides = useMemo(() => new Map(p.loops.map((l) => [l.at, inside(l.flow, l.text, p.shape.cell)])), [p.loops, p.shape]);
  const rects = new Map<string, Rect>();
  for (const [at, r] of placed.cells) rects.set(at, onScreen(r, view));
  const tried = (at: string) => {
    const t = p.tried?.all.loops.get(at);
    if (!p.tried || !t) return null;
    const n = p.tried.frame - (p.tried.all.from.get(at) ?? 0);
    return { at: n < 0 ? {} : (t.frames[Math.min(n, t.frames.length - 1)]?.at ?? {}), all: t };
  };
  const lines = p.feeding.flatMap((f) => {
    const a = rects.get(f.from);
    const b = rects.get(f.to);
    if (!a || !b) return [];
    const box: Rect = { x: Math.min(a.x, b.x) - 80, y: Math.min(a.y, b.y) - 80, w: Math.max(a.x + a.w, b.x + b.w) - Math.min(a.x, b.x) + 160, h: Math.max(a.y + a.h, b.y + b.h) - Math.min(a.y, b.y) + 160 };
    if (!seen(box, room)) return [];
    const sent = p.tried?.all.sent.find((s) => s.from === f.from && s.to === f.to && s.at <= (p.tried?.frame ?? 0));
    return [{ ...f, sent: sent?.n ?? 0, ...feedPath(a, b), show: a.w >= 150 }];
  });

  return (
    <>
      {p.businesses.map((b) => {
        const world = placed.areas.get(b.space);
        if (!world) return null;
        const r = onScreen(world, view);
        if (!seen(r, room)) return null;
        const empty = !p.loops.some((l) => l.space === b.space);
        return (
          <section key={b.space} aria-label={b.name} data-area={b.space} style={{ left: r.x, top: r.y, width: r.w, height: r.h }} className={cn("absolute rounded-panel bg-background/55 ring-1 ring-border", p.selected.has(b.space) && "ring-2 ring-selection")}>
            <h2 className="flex min-w-0 items-baseline gap-2 overflow-hidden whitespace-nowrap" style={{ padding: `${Math.max(0, Math.min(14, (HEAD * view.z - 20) / 2))}px ${Math.min(16, r.w / 24)}px 0` }}>
              {p.onBusiness ? (
                <button
                  type="button"
                  data-still
                  onPointerDown={(e) => p.onHold?.(e, b.space)}
                  onClick={() => p.onBusiness?.(b.space)}
                  className={cn("min-w-0 cursor-grab truncate rounded-item text-left font-medium outline-none focus-visible:ring-2 focus-visible:ring-selection", r.w < 140 ? "text-xs" : "text-sm")}
                >
                  {b.name}
                </button>
              ) : (
                <span className="truncate text-sm font-medium">{b.name}</span>
              )}
              {r.w >= 110 && <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{b.earned || (empty && r.w >= 220 ? "No loops yet" : "")}</span>}
            </h2>
          </section>
        );
      })}
      <svg className="pointer-events-none absolute inset-0 size-full overflow-visible" aria-hidden="true">
        {lines.map((l) => (
          <path key={`${l.from}>${l.to}`} data-feed d={l.d} fill="none" strokeLinecap="round" strokeWidth={1.5 + Math.min(5, Math.log2(1 + l.n))} className={l.sent ? "stroke-selection" : "stroke-(--frame-line)"} />
        ))}
      </svg>
      {p.loops.map((l) => {
        const r = rects.get(l.at);
        if (!r || !seen(r, room)) return null;
        const detail = detailOf(r.w, r.h);
        const i = insides.get(l.at) as Inside;
        const body = <LoopCard loop={l} detail={detail} waits={p.waits.get(l.at) ?? 0} news={p.news ? (p.news.get(l.at) ?? { in: 0, won: 0 }) : null} i={i} z={detail === "boxes" ? view.z : 0} tried={tried(l.at)} />;
        return (
          <div
            key={l.at}
            data-loop={l.at}
            role={p.onLoop ? "button" : undefined}
            tabIndex={p.onLoop ? 0 : undefined}
            // Close enough to read, what's written on it is its name; further off it's said for it.
            aria-label={detail === "card" || detail === "boxes" ? undefined : say(l, p.waits.get(l.at) ?? 0)}
            aria-pressed={p.onLoop ? p.selected.has(l.at) : undefined}
            onClick={(e) => p.onLoop?.(l.at, e.shiftKey || e.metaKey || e.ctrlKey)}
            onKeyDown={(e) => p.onKeys?.(e, l.at)}
            style={{ left: r.x, top: r.y, width: r.w, height: r.h }}
            className={cn(
              "absolute block overflow-hidden text-left outline-none focus-visible:ring-2 focus-visible:ring-selection",
              detail === "boxes" ? "rounded-panel bg-canvas/40 ring-1 ring-border" : "rounded-tile bg-background shadow-card",
              detail === "mark" && "rounded-item",
              p.onLoop && "cursor-pointer",
              p.selected.has(l.at) && "ring-2 ring-selection",
            )}
          >
            {body}
          </div>
        );
      })}
      {lines.map((l) =>
        l.show && (l.n > 0 || l.sent) ? (
          <span key={`n${l.from}>${l.to}`} aria-hidden="true" style={{ left: l.mid.x, top: l.mid.y }} className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-background px-2 text-xs font-medium tabular-nums shadow-card ring-1 ring-border">
            {l.sent ? `${l.sent} made up` : l.n}
          </span>
        ) : null,
      )}
      <Dots {...p} insides={insides} rects={rects} />
    </>
  );
}

const MOVE = 900;
// One canvas for every dot, since a few thousand elements wouldn't keep up. A dot moves only when the
// person it stands for has.
function Dots(p: SceneProps & { insides: Map<string, Inside>; rects: Map<string, Rect> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const byLoop = useMemo(() => Map.groupBy(p.people.filter((x) => x.state !== "done" && x.state !== "stopped"), (x) => x.loop), [p.people]);
  const byId = useMemo(() => new Map(p.people.map((x) => [x.at, x])), [p.people]);
  // Where each dot was last drawn, on the map itself, and the ones on their way.
  const last = useRef(new Map<string, { x: number; y: number; box: string; loop: string }>());
  const moving = useRef(new Map<string, { x: number; y: number; from: number }>());
  const frame = useRef(0);
  const draw = useRef<() => void>(() => undefined);

  useLayoutEffect(() => {
    draw.current = () => {
      const el = ref.current;
      const ctx = el?.getContext("2d");
      if (!el || !ctx) return;
      const scale = window.devicePixelRatio || 1;
      const w = Math.round(p.room.w * scale);
      const h = Math.round(p.room.h * scale);
      if (el.width !== w || el.height !== h) Object.assign(el, { width: w, height: h });
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.clearRect(0, 0, p.room.w, p.room.h);
      if (p.tried) {
        p.onSpots?.([]);
        return;
      }
      const css = getComputedStyle(el);
      const colour = (name: string) => css.getPropertyValue(name);
      const [ink, warn, agent, ring, quiet] = [colour("--foreground"), colour("--warning"), colour("--claude"), colour("--selection"), colour("--muted-foreground")];
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const now = performance.now();
      const out: Spot[] = [];
      ctx.font = `12px ${css.fontFamily}`;
      ctx.textBaseline = "middle";
      for (const [loop, people] of byLoop) {
        const r = p.rects.get(loop);
        const i = p.insides.get(loop);
        if (!r || !i || !seen(r, p.room)) continue;
        const placed = spots(people, r, i, p.view.z);
        const radius = r.w >= 430 ? 3.5 : r.w >= 150 ? 3 : 2;
        for (const s of placed.spots) {
          const who = byId.get(s.person);
          const move = moving.current.get(s.person);
          let { x, y } = s;
          if (move) {
            const t = still ? 1 : Math.min(1, (now - move.from) / MOVE);
            const e = t * t * (3 - 2 * t);
            x = p.view.x + move.x * p.view.z + (s.x - p.view.x - move.x * p.view.z) * e;
            y = p.view.y + move.y * p.view.z + (s.y - p.view.y - move.y * p.view.z) * e;
            if (t >= 1) moving.current.delete(s.person);
          }
          last.current.set(s.person, { x: (s.x - p.view.x) / p.view.z, y: (s.y - p.view.y) / p.view.z, box: who?.box ?? "", loop });
          ctx.fillStyle = who?.state === "person" ? warn : who?.state === "agent" ? agent : ink;
          ctx.beginPath();
          ctx.arc(x, y, radius, 0, Math.PI * 2);
          ctx.fill();
          if (p.person === s.person) {
            ctx.strokeStyle = ring;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(x, y, radius + 3, 0, Math.PI * 2);
            ctx.stroke();
          }
          out.push({ person: s.person, x, y });
        }
        ctx.fillStyle = quiet;
        for (const m of placed.more) if (r.w >= 60) ctx.fillText(`+${m.n}`, m.x, m.y);
      }
      p.onSpots?.(out);
      cancelAnimationFrame(frame.current);
      if (moving.current.size) frame.current = requestAnimationFrame(() => draw.current());
    };
    draw.current();
  });

  // Someone who is at another box than where they were last drawn, or came from the loop before.
  useLayoutEffect(() => {
    const now = performance.now();
    for (const person of p.people) {
      const was = last.current.get(person.at);
      if (was) {
        if (was.box !== person.box || was.loop !== person.loop) moving.current.set(person.at, { x: was.x, y: was.y, from: now });
        continue;
      }
      if (!last.current.size) continue;
      const before = p.feeding.filter((f) => f.to === person.loop).flatMap((f) => p.people.filter((o) => o.loop === f.from && o.name === person.name));
      const from = before[0] ? last.current.get(before[0].at) : undefined;
      if (from) moving.current.set(person.at, { x: from.x, y: from.y, from: now });
    }
    draw.current();
  }, [p.people]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  return <canvas ref={ref} data-dots aria-hidden="true" className="pointer-events-none absolute inset-0 size-full" />;
}
