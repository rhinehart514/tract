// The canvas: every card on one pannable, zoomable board.
// Columns are stages (Found to Replied), rows are products. A card opens in a
// drawer beside the board, so the board never moves out from under you.
// Drag the background to pan; pinch or Ctrl/Cmd + scroll to zoom; scroll to pan.

import { Maximize2, Minus, Plus, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Card, Lane, State, Truth } from "@core/types.ts";
import { EmptyState } from "@/components/patterns/EmptyState";
import { Button } from "@/components/ui/button";
import { ago, api, type DetailWithChecks } from "@/lib/api";
import { cn } from "@/lib/utils";
import { CardPane } from "./CardPane";

const COLUMNS: { lane: Lane; label: string }[] = [
  { lane: "found", label: "Found" },
  { lane: "writing", label: "Writing" },
  { lane: "approved", label: "Approved" },
  { lane: "sent", label: "Sent" },
  { lane: "replied", label: "Replied" },
];
const COL_W = 288;
const GAP = 56;
const MIN_Z = 0.3;
const MAX_Z = 1.5;

type View = { x: number; y: number; z: number };

export function CanvasView({ state, product, truths, onRefresh }: { state: State; product: string | null; truths: Record<string, Truth>; onRefresh: () => void }) {
  const products = useMemo(() => state.products.filter((p) => !product || p.id === product), [state.products, product]);
  const versions = useMemo(() => Object.fromEntries(state.products.map((p) => [p.id, p.truthVersion])), [state.products]);
  const byCell = useMemo(() => {
    const m = new Map<string, Card[]>();
    for (const c of state.cards) {
      const k = `${c.product}:${c.lane}`;
      m.set(k, [...(m.get(k) ?? []), c]);
    }
    return m;
  }, [state.cards]);

  const [view, setView] = useState<View>({ x: 32, y: 24, z: 1 });
  const [selected, setSelected] = useState<number | null>(null);
  const [detail, setDetail] = useState<DetailWithChecks | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);

  const load = useCallback((id: number) => {
    setLoading(true);
    setError(null);
    api
      .card(id)
      .then(setDetail)
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  const open = (id: number) => {
    setSelected(id);
    setDetail(null);
    load(id);
  };
  const close = useCallback(() => {
    setSelected(null);
    setDetail(null);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !(e.target as HTMLElement).closest("input, textarea")) close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  // Zoom around a point so what's under the cursor stays under the cursor.
  const zoomAt = useCallback((factor: number, cx: number, cy: number) => {
    setView((v) => {
      const z = Math.min(MAX_Z, Math.max(MIN_Z, v.z * factor));
      return { z, x: cx - ((cx - v.x) * z) / v.z, y: cy - ((cy - v.y) * z) / v.z };
    });
  }, []);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
      else setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  const fit = useCallback(() => {
    const el = box.current;
    const w = world.current;
    if (!el || !w) return;
    // Fit the stages across the screen; long columns scroll, they don't shrink everything.
    const z = Math.min(MAX_Z, Math.max(MIN_Z, Math.min((el.clientWidth - 64) / w.offsetWidth, 1)));
    setView({ z, x: (el.clientWidth - w.offsetWidth * z) / 2, y: 24 });
  }, []);

  const onChange = (d: DetailWithChecks) => {
    setDetail(d);
    onRefresh();
  };

  if (!state.cards.some((c) => !product || c.product === product)) {
    return <EmptyState title="The board is empty. Run Find, or have an agent add signals through the MCP." />;
  }

  const compact = view.z < 0.65;

  return (
    <div className="relative flex min-h-0 min-w-0 flex-1">
      <div
        ref={box}
        role="application"
        aria-label="Board. Drag to pan, Ctrl or Cmd and scroll to zoom."
        className="relative min-h-0 min-w-0 flex-1 cursor-grab touch-none overflow-hidden bg-background select-none active:cursor-grabbing"
        style={{ backgroundImage: "radial-gradient(circle, var(--border) 1px, transparent 1px)", backgroundSize: `${24 * view.z}px ${24 * view.z}px`, backgroundPosition: `${view.x}px ${view.y}px` }}
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest("button, a")) return;
          drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (d) setView((v) => ({ ...v, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y }));
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
      >
        <div ref={world} className="absolute top-0 left-0 origin-top-left" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
          <div className="flex" style={{ gap: GAP, paddingLeft: 160 }}>
            {COLUMNS.map((c) => (
              <div key={c.lane} className="text-sm font-medium text-muted-foreground" style={{ width: COL_W }}>
                {c.label}
              </div>
            ))}
          </div>

          {products.map((p) => (
            <section key={p.id} aria-label={p.name} className="mt-4 flex border-t border-border pt-4" style={{ gap: GAP }}>
              <div className="w-26 shrink-0 pt-1">
                <p className="text-sm font-medium text-foreground">{p.name}</p>
                <p className="font-mono text-sm text-muted-foreground tabular-nums">gtm/ {p.truthVersion}</p>
                {p.counts.closed > 0 && <p className="mt-1 text-sm text-muted-foreground">{p.counts.closed} closed</p>}
              </div>
              {COLUMNS.map((col) => {
                const list = (byCell.get(`${p.id}:${col.lane}`) ?? []).slice(0, 60);
                return (
                  <div key={col.lane} className="space-y-2" style={{ width: COL_W }}>
                    {list.length === 0 && <div className="rounded-md border border-dashed border-border px-3 py-4 text-center text-sm text-muted-foreground">Nothing</div>}
                    {list.map((card) => {
                      const score = Math.round((card.fit * 2 + card.urgency) / 3);
                      const stale = ["found", "writing", "approved"].includes(card.lane) && card.truthVersion !== versions[card.product];
                      return (
                        <button
                          key={card.id}
                          type="button"
                          onClick={() => open(card.id)}
                          className={cn(
                            "block w-full rounded-md border bg-surface text-left transition-colors duration-150 outline-none hover:border-muted-foreground focus-visible:ring-2 focus-visible:ring-ring",
                            card.id === selected ? "border-primary ring-1 ring-primary" : "border-border",
                            compact ? "px-3 py-2" : "px-3 py-2.5",
                          )}
                        >
                          <span className="flex items-start gap-2">
                            <span className={cn("font-mono text-sm tabular-nums", score >= 70 ? "text-primary" : "text-muted-foreground")}>{score}</span>
                            <span className={cn("min-w-0 flex-1 text-sm text-foreground", compact ? "truncate" : "line-clamp-2")}>{card.title}</span>
                          </span>
                          {!compact && (
                            <span className="mt-1.5 flex items-center gap-2 pl-7 text-sm text-muted-foreground">
                              <span className="truncate">{card.kind === "signal" ? card.sourceName : `${card.kind} · ${card.sourceName}`}</span>
                              <span className="shrink-0 font-mono tabular-nums">{ago(card.createdAt)}</span>
                              {stale && <span className="shrink-0 text-warning">stale</span>}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </section>
          ))}
        </div>

        <div className="absolute bottom-4 left-4 flex items-center gap-1 rounded-md border border-border bg-surface p-1">
          <Button variant="ghost" size="icon" aria-label="Zoom out" onClick={() => zoomAt(0.8, (box.current?.clientWidth ?? 0) / 2, 200)}>
            <Minus />
          </Button>
          <span className="w-12 text-center font-mono text-sm text-muted-foreground tabular-nums">{Math.round(view.z * 100)}%</span>
          <Button variant="ghost" size="icon" aria-label="Zoom in" onClick={() => zoomAt(1.25, (box.current?.clientWidth ?? 0) / 2, 200)}>
            <Plus />
          </Button>
          <Button variant="ghost" size="icon" aria-label="Fit board" onClick={fit}>
            <Maximize2 />
          </Button>
        </div>
      </div>

      {selected !== null && (
        <aside aria-label="Card" className="absolute inset-y-0 right-0 z-10 flex w-full max-w-3xl flex-col border-l border-border bg-background">
          <div className="flex justify-end px-3 pt-3">
            <Button variant="ghost" size="icon" aria-label="Close card" onClick={close}>
              <X />
            </Button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <CardPane
              detail={detail}
              truth={detail ? (truths[detail.card.product] ?? null) : null}
              loading={loading}
              error={error}
              onRetry={() => load(selected)}
              onChange={onChange}
              onBack={close}
            />
          </div>
        </aside>
      )}
    </div>
  );
}
