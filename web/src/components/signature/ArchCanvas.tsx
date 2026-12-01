// The signature component: the distribution architecture as a live map. Pan,
// zoom, drag to arrange, pull from a node's edge to connect, shift-click to
// select several. Overlays re-read the same map (built, proof, agents, gaps);
// on a branch, what it adds or changes is marked.

import { Maximize2, Minus, Plus, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import type { ArchEdge, ArchNode, Architecture } from "@core/types.ts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { kindLine, NodeGlyph, StatusMark } from "@/lib/arch";
import { cn } from "@/lib/utils";

export type Overlay = "map" | "built" | "proof" | "agents" | "gaps";
export const OVERLAYS: { value: Overlay; label: string }[] = [
  { value: "map", label: "Map" },
  { value: "built", label: "Built" },
  { value: "proof", label: "Proof" },
  { value: "agents", label: "Agents" },
  { value: "gaps", label: "Gaps" },
];

const W = 200;
const H = 68;
const PAD = 80;

type View = { x: number; y: number; k: number };
type Gesture =
  | { kind: "pan"; startX: number; startY: number; view: View; moved: boolean }
  | { kind: "drag"; id: string; startX: number; startY: number; dx: number; dy: number; moved: boolean }
  | { kind: "link"; from: string; x: number; y: number }
  | null;

const pos = (n: ArchNode): [number, number] => n.at ?? [0, 0];
const clampK = (k: number) => Math.min(1.6, Math.max(0.35, k));

// Why a node is a gap, in plain words, or null.
export const gapOf = (n: ArchNode, a: Architecture, evidence: Record<string, number[]>): string | null => {
  if (n.status === "idea") return "Not built";
  const out = a.edges.some((e) => e.from === n.id);
  const into = a.edges.some((e) => e.to === n.id);
  if (!out && !into) return "Not connected";
  if (!out && n.kind !== "conversion") return "Leads nowhere";
  if (n.kind === "surface" && !(evidence[n.id]?.length ?? 0)) return "No proof";
  return null;
};

export function ArchCanvas({
  arch,
  selected,
  onSelect,
  onChange,
  overlay,
  evidence,
  marks,
  fitKey,
}: {
  arch: Architecture;
  selected: string[];
  onSelect: (ids: string[]) => void;
  onChange: (a: Architecture) => void;
  overlay: Overlay;
  evidence: Record<string, number[]>;
  // What a branch did to each node, relative to production.
  marks: Record<string, "new" | "changed">;
  // Changing it refits the view (a product or branch switch).
  fitKey: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ x: 40, y: 40, k: 1 });
  const [g, setG] = useState<Gesture>(null);
  const [edgeSel, setEdgeSel] = useState<ArchEdge | null>(null);
  const [hover, setHover] = useState<string | null>(null);

  const byId = useMemo(() => new Map(arch.nodes.map((n) => [n.id, n])), [arch.nodes]);
  const at = (n: ArchNode): [number, number] => {
    const [x, y] = pos(n);
    return g?.kind === "drag" && g.id === n.id ? [x + g.dx, y + g.dy] : [x, y];
  };

  const fit = useCallback(() => {
    const el = box.current;
    if (!el || arch.nodes.length === 0) return;
    const xs = arch.nodes.map((n) => pos(n)[0]);
    const ys = arch.nodes.map((n) => pos(n)[1]);
    const minX = Math.min(...xs) - PAD;
    const minY = Math.min(...ys) - PAD;
    const w = Math.max(...xs) + W + PAD - minX;
    const h = Math.max(...ys) + H + PAD - minY;
    const k = clampK(Math.min(el.clientWidth / w, el.clientHeight / h, 1.1));
    setView({ k, x: (el.clientWidth - w * k) / 2 - minX * k, y: (el.clientHeight - h * k) / 2 - minY * k });
  }, [arch.nodes]);

  // Refit only when the map itself is swapped, never on an edit.
  const fitted = useRef("");
  useLayoutEffect(() => {
    if (fitted.current === fitKey || arch.nodes.length === 0) return;
    fitted.current = fitKey;
    fit();
  }, [fitKey, fit, arch.nodes.length]);

  // Wheel pans; pinch or ctrl/cmd-wheel zooms around the pointer. Needs a non-passive listener.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      setView((v) => {
        if (!e.ctrlKey && !e.metaKey) return { ...v, x: v.x - e.deltaX, y: v.y - e.deltaY };
        const k = clampK(v.k * Math.exp(-e.deltaY * 0.01));
        const px = e.clientX - r.left;
        const py = e.clientY - r.top;
        return { k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k };
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const zoomBy = (f: number) => {
    const el = box.current;
    if (!el) return;
    const px = el.clientWidth / 2;
    const py = el.clientHeight / 2;
    setView((v) => {
      const k = clampK(v.k * f);
      return { k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k };
    });
  };

  const toWorld = (clientX: number, clientY: number): [number, number] => {
    const r = box.current?.getBoundingClientRect();
    return [(clientX - (r?.left ?? 0) - view.x) / view.k, (clientY - (r?.top ?? 0) - view.y) / view.k];
  };

  const onBgDown = (e: RPointerEvent) => {
    if (e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setEdgeSel(null);
    setG({ kind: "pan", startX: e.clientX, startY: e.clientY, view, moved: false });
  };

  const onNodeDown = (e: RPointerEvent, n: ArchNode) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    box.current?.setPointerCapture(e.pointerId);
    setEdgeSel(null);
    if (e.shiftKey || e.metaKey) onSelect(selected.includes(n.id) ? selected.filter((x) => x !== n.id) : [...selected, n.id]);
    else if (!selected.includes(n.id)) onSelect([n.id]);
    setG({ kind: "drag", id: n.id, startX: e.clientX, startY: e.clientY, dx: 0, dy: 0, moved: false });
  };

  const onPortDown = (e: RPointerEvent, n: ArchNode) => {
    e.stopPropagation();
    box.current?.setPointerCapture(e.pointerId);
    const [x, y] = toWorld(e.clientX, e.clientY);
    setG({ kind: "link", from: n.id, x, y });
  };

  const onMove = (e: RPointerEvent) => {
    if (!g) return;
    if (g.kind === "pan") {
      const dx = e.clientX - g.startX;
      const dy = e.clientY - g.startY;
      setG({ ...g, moved: g.moved || Math.abs(dx) + Math.abs(dy) > 3 });
      setView({ ...g.view, x: g.view.x + dx, y: g.view.y + dy });
    } else if (g.kind === "drag") {
      const dx = (e.clientX - g.startX) / view.k;
      const dy = (e.clientY - g.startY) / view.k;
      setG({ ...g, dx, dy, moved: g.moved || Math.abs(dx) + Math.abs(dy) > 3 });
    } else {
      const [x, y] = toWorld(e.clientX, e.clientY);
      setG({ ...g, x, y });
      const over = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-node]")?.dataset.node ?? null;
      setHover(over && over !== g.from ? over : null);
    }
  };

  const onUp = () => {
    if (g?.kind === "pan" && !g.moved) onSelect([]);
    if (g?.kind === "drag" && g.moved) {
      // Snap to a 20px grid so maps stay tidy without guides.
      const snap = (v: number) => Math.round(v / 20) * 20;
      onChange({ ...arch, nodes: arch.nodes.map((n) => (n.id === g.id ? { ...n, at: [snap(pos(n)[0] + g.dx), snap(pos(n)[1] + g.dy)] } : n)) });
    }
    if (g?.kind === "link" && hover && !arch.edges.some((x) => x.from === g.from && x.to === hover)) {
      onChange({ ...arch, edges: [...arch.edges, { from: g.from, to: hover }] });
    }
    setHover(null);
    setG(null);
  };

  const sel = new Set(selected);
  const emph = (n: ArchNode): boolean => {
    switch (overlay) {
      case "built":
        return n.status !== "idea";
      case "proof":
        return (evidence[n.id]?.length ?? 0) > 0;
      case "agents":
        return Boolean(n.agentReadable);
      case "gaps":
        return gapOf(n, arch, evidence) !== null;
      default:
        return true;
    }
  };

  const edgePath = (e: ArchEdge): { d: string; mx: number; my: number } | null => {
    const a = byId.get(e.from);
    const b = byId.get(e.to);
    if (!a || !b) return null;
    const [ax, ay] = at(a);
    const [bx, by] = at(b);
    const sx = ax + W;
    const sy = ay + H / 2;
    const tx = bx;
    const ty = by + H / 2;
    const back = tx < sx;
    const dx = Math.max(60, Math.abs(tx - sx) / 2);
    // Edges that run backwards (a loop to its audience) swing below the map.
    const drop = back ? Math.max(ay, by) + H + 80 : 0;
    const c1y = back ? drop : sy;
    const c2y = back ? drop : ty;
    const d = `M${sx},${sy} C${sx + dx},${c1y} ${tx - dx},${c2y} ${tx},${ty}`;
    return { d, mx: (sx + 3 * (sx + dx) + 3 * (tx - dx) + tx) / 8, my: (sy + 3 * c1y + 3 * c2y + ty) / 8 };
  };

  const linkFrom = g?.kind === "link" ? byId.get(g.from) : undefined;

  return (
    <div
      ref={box}
      className={cn("canvas-grid relative min-h-0 min-w-0 flex-1 touch-none overflow-hidden select-none", g?.kind === "pan" && g.moved ? "cursor-grabbing" : "cursor-default")}
      style={{ backgroundPosition: `${view.x}px ${view.y}px`, backgroundSize: `${20 * view.k}px ${20 * view.k}px` }}
      onPointerDown={onBgDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      role="application"
      aria-label="Distribution map. Drag to move, scroll to pan, pinch or ctrl-scroll to zoom."
    >
      <div className="absolute top-0 left-0 origin-top-left" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}>
        <svg className="pointer-events-none absolute top-0 left-0 overflow-visible" width="1" height="1" aria-hidden="true">
          <defs>
            <marker id="arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L8,4 L0,8 z" className="fill-muted-foreground/60" />
            </marker>
            <marker id="arrow-hot" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L8,4 L0,8 z" className="fill-primary" />
            </marker>
          </defs>
          {arch.edges.map((e) => {
            const p = edgePath(e);
            if (!p) return null;
            const hot = sel.has(e.from) || sel.has(e.to) || (edgeSel?.from === e.from && edgeSel.to === e.to);
            const faded = overlay !== "map" && !(emph(byId.get(e.from) as ArchNode) && emph(byId.get(e.to) as ArchNode));
            return (
              <g key={`${e.from}>${e.to}`} className={cn("transition-opacity duration-150", faded && "opacity-25")}>
                <path d={p.d} fill="none" strokeWidth={14} className="pointer-events-auto cursor-pointer stroke-transparent" onPointerDown={(ev) => (ev.stopPropagation(), setEdgeSel(e), onSelect([]))} />
                <path d={p.d} fill="none" strokeWidth={hot ? 1.75 : 1.25} markerEnd={hot ? "url(#arrow-hot)" : "url(#arrow)"} className={cn(hot ? "edge-flow stroke-primary" : "stroke-muted-foreground/45")} />
                {e.label && (
                  <text x={p.mx} y={p.my - 6} textAnchor="middle" className={cn("text-xs", hot ? "fill-primary" : "fill-muted-foreground")}>
                    {e.label}
                  </text>
                )}
              </g>
            );
          })}
          {g?.kind === "link" && linkFrom && (
            <path d={`M${at(linkFrom)[0] + W},${at(linkFrom)[1] + H / 2} L${g.x},${g.y}`} fill="none" strokeWidth={1.5} strokeDasharray="4 4" className="stroke-primary" />
          )}
        </svg>

        {arch.nodes.map((n) => {
          const [x, y] = at(n);
          const isSel = sel.has(n.id);
          const ev = evidence[n.id]?.length ?? 0;
          const gap = overlay === "gaps" ? gapOf(n, arch, evidence) : null;
          const mark = marks[n.id];
          return (
            <div
              key={n.id}
              data-node={n.id}
              onPointerDown={(e) => onNodeDown(e, n)}
              className={cn(
                "group absolute flex w-50 cursor-grab flex-col justify-between rounded-xl bg-surface px-3 py-2.5 shadow-tile ring-1 transition-[opacity,box-shadow] duration-150 ease-out active:cursor-grabbing",
                n.status === "idea" ? "border border-dashed border-muted-foreground/40 ring-0" : "ring-border",
                isSel && "shadow-float ring-2 ring-primary",
                hover === n.id && "ring-2 ring-primary/60",
                !emph(n) && "opacity-35",
              )}
              style={{ transform: `translate(${x}px, ${y}px)`, height: H }}
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className={cn("grid size-6 shrink-0 place-items-center rounded-md", isSel ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground")}>
                  <NodeGlyph node={n} />
                </span>
                <span className="min-w-0 truncate text-sm font-medium text-foreground">{n.label}</span>
              </div>
              <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                <StatusMark status={n.status} />
                <span className="min-w-0 truncate">{gap ?? kindLine(n)}</span>
                <span className="ml-auto flex shrink-0 items-center gap-1">
                  {mark && <Badge variant={mark === "new" ? "accent" : "warning"}>{mark === "new" ? "New" : "Changed"}</Badge>}
                  {n.agentReadable && overlay === "agents" && <Badge variant="outline">agents</Badge>}
                  {ev > 0 && (overlay === "proof" || overlay === "map") && <span className="font-mono tabular-nums">{ev}</span>}
                </span>
              </div>
              <span
                aria-hidden="true"
                onPointerDown={(e) => onPortDown(e, n)}
                className="absolute top-1/2 -right-1.5 size-3 -translate-y-1/2 cursor-crosshair rounded-full bg-surface opacity-0 ring-1 ring-muted-foreground transition-opacity duration-150 group-hover:opacity-100 hover:bg-primary hover:ring-primary"
              />
            </div>
          );
        })}

        {edgeSel &&
          (() => {
            const p = edgePath(edgeSel);
            if (!p) return null;
            return (
              <div className="absolute" style={{ transform: `translate(${p.mx}px, ${p.my}px) translate(-50%, -50%)` }}>
                <Button
                  size="sm"
                  variant="outline"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => {
                    onChange({ ...arch, edges: arch.edges.filter((x) => !(x.from === edgeSel.from && x.to === edgeSel.to)) });
                    setEdgeSel(null);
                  }}
                >
                  <X /> Remove link
                </Button>
              </div>
            );
          })()}
      </div>

      <div className="absolute bottom-3 left-3 flex items-center gap-0.5 rounded-full bg-surface p-1 shadow-float ring-1 ring-border" onPointerDown={(e) => e.stopPropagation()}>
        <Button variant="ghost" size="icon" className="size-7" aria-label="Zoom out" onClick={() => zoomBy(0.8)}>
          <Minus />
        </Button>
        <span className="w-11 text-center font-mono text-xs text-muted-foreground tabular-nums">{Math.round(view.k * 100)}%</span>
        <Button variant="ghost" size="icon" className="size-7" aria-label="Zoom in" onClick={() => zoomBy(1.25)}>
          <Plus />
        </Button>
        <Button variant="ghost" size="icon" className="size-7" aria-label="Fit to view" onClick={fit}>
          <Maximize2 />
        </Button>
      </div>
    </div>
  );
}
