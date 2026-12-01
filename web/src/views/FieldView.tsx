// The Field: every open signal on one pannable, zoomable canvas, grouped into
// clusters by theme. Size is strength, brightness is freshness. Select signals
// (or a whole cluster) and respond with one move. On phones it's a scrolling list.

import { Check, Maximize2, Minus, Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Entity, Signal, State, Truth } from "@core/types.ts";
import { EmptyState } from "@/components/patterns/EmptyState";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ago } from "@/lib/api";
import { clusterSignals, freshness, type Cluster } from "@/lib/cluster";
import { cn } from "@/lib/utils";
import { ChannelGlyph, decode, factOf, Monogram, SourceGlyph, StrengthRing } from "@/lib/visual";
import { SelectionBar } from "./SelectionBar";
import { SignalInspector } from "./SignalInspector";

const COL_W = 340;
const GAP = 32;
const MIN_Z = 0.3;
const MAX_Z = 1.6;

type View = { x: number; y: number; z: number };

// A signal card: who or what (monogram), what they said (a quoted line of
// evidence), how strong (ring) and one fact. Stronger signals get a bigger card.
function SignalTile({ s, entity: anyEntity, selected, onClick }: { s: Signal; entity?: Entity; selected: boolean; onClick: () => void }) {
  // Lead with the person or company; for directories and queries the finding is the headline.
  const entity = anyEntity && (anyEntity.kind === "person" || anyEntity.kind === "company") ? anyEntity : undefined;
  const size = s.strength >= 70 ? "lg" : s.strength >= 40 ? "md" : "sm";
  const fact = factOf(s);
  const quote = decode(s.evidence).trim();
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      style={{ opacity: selected ? 1 : freshness(s) }}
      className={cn(
        "block w-full min-w-0 rounded-2xl bg-surface text-left shadow-tile ring-1 transition duration-150 ease-out outline-none hover:-translate-y-px hover:ring-muted-foreground/40 focus-visible:ring-2 focus-visible:ring-ring",
        selected ? "ring-2 ring-primary" : "ring-border",
        size === "sm" ? "px-2.5 py-2" : "p-3",
      )}
    >
      <span className="flex min-w-0 items-start gap-2.5">
        {selected ? (
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
            <Check className="size-3.5" aria-hidden="true" />
          </span>
        ) : (
          <Monogram entity={entity} signal={s} />
        )}
        <span className="min-w-0 flex-1">
          <span className="flex items-start justify-between gap-2">
            <span className={cn("min-w-0 text-sm text-foreground", size === "lg" ? "line-clamp-2 font-medium" : "truncate")}>{entity && size !== "sm" ? entity.name : decode(s.title)}</span>
            <StrengthRing value={s.strength} size={size === "sm" ? 16 : 20} />
          </span>
          {size !== "sm" && entity && <span className="mt-0.5 block truncate text-sm text-muted-foreground">{decode(s.title).replace(`${entity.name} on `, "on ")}</span>}
        </span>
      </span>
      {size !== "sm" && quote && (
        <span className="mt-3 block rounded-xl bg-muted/60 px-3 py-2 text-sm text-muted-foreground">
          <span className={cn("block", size === "lg" ? "line-clamp-3" : "line-clamp-2")}>{quote}</span>
        </span>
      )}
      {size !== "sm" && (
        <span className="mt-2.5 flex items-center gap-2 text-sm text-muted-foreground">
          <SourceGlyph signal={s} className="size-3.5 shrink-0" />
          <span className="truncate">{s.sourceName}</span>
          <span className="shrink-0 font-mono tabular-nums">{ago(s.observedAt)}</span>
          {fact && (
            <Badge variant={fact.tone} className="ml-auto">
              {fact.text}
            </Badge>
          )}
        </span>
      )}
    </button>
  );
}

// A cluster's face: what it's about, how strong its signals are (one bar each),
// who is in it, and the move its shape suggests.
function ClusterBox({
  c,
  entities,
  selected,
  toggle,
  selectAll,
  showProduct,
}: {
  c: Cluster;
  entities: Map<number, Entity>;
  selected: Set<number>;
  toggle: (s: Signal) => void;
  selectAll: (c: Cluster) => void;
  showProduct: boolean;
}) {
  const all = c.signals.every((s) => selected.has(s.id));
  const people = [...new Map(c.signals.filter((s) => s.entityId !== null).map((s) => [s.entityId, s])).values()].slice(0, 5);
  return (
    <section aria-label={c.label} className="mb-8 break-inside-avoid rounded-3xl bg-surface/40 p-3 ring-1 ring-border/70">
      <header className="mb-3 space-y-2.5 px-1 pt-1">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="truncate text-base font-medium text-foreground">{c.label}</h3>
            <p className="mt-0.5 text-sm text-muted-foreground">
              <span className="font-mono tabular-nums">{c.signals.length}</span> signal{c.signals.length === 1 ? "" : "s"}
              {showProduct && ` · ${c.product}`}
              {!c.tagged && " · untagged"}
            </p>
          </div>
          <span title={c.why} className="flex shrink-0 items-center gap-1.5 rounded-full bg-primary/15 px-2.5 py-1 text-sm text-primary">
            <ChannelGlyph channel={c.suggest} className="size-3.5" />
            {c.suggest}
          </span>
        </div>
        <div className="flex items-end justify-between gap-3">
          <span className="flex h-6 items-end gap-0.5" aria-label={`Strengths ${c.signals.map((s) => s.strength).join(", ")}`}>
            {c.signals.slice(0, 28).map((s) => (
              <span key={s.id} style={{ height: `${Math.max(12, s.strength)}%` }} className={cn("w-1 rounded-full", s.strength >= 70 ? "bg-primary" : s.strength >= 40 ? "bg-foreground/60" : "bg-muted-foreground/40")} />
            ))}
          </span>
          {people.length > 1 && (
            <span className="flex">
              {people.map((s, i) => (
                <Monogram key={s.id} entity={entities.get(s.entityId ?? 0)} signal={s} small className={cn("size-6 ring-2 ring-background", i > 0 && "-ml-1.5")} />
              ))}
            </span>
          )}
        </div>
      </header>
      <div className="space-y-2">
        {c.signals.slice(0, 40).map((s) => (
          <SignalTile key={s.id} s={s} entity={entities.get(s.entityId ?? 0)} selected={selected.has(s.id)} onClick={() => toggle(s)} />
        ))}
        {c.signals.length > 40 && <p className="px-1 text-sm text-muted-foreground">{c.signals.length - 40} weaker signals hidden</p>}
      </div>
      <Button variant="ghost" size="sm" className="mt-2.5" onClick={() => selectAll(c)}>
        {all ? "Unselect cluster" : "Select cluster"}
      </Button>
    </section>
  );
}

export function FieldView({
  state,
  product,
  truths,
  wide,
  onRefresh,
  onOpenMove,
}: {
  state: State;
  product: string | null;
  truths: Record<string, Truth>;
  wide: boolean;
  onRefresh: () => void;
  onOpenMove: (id: number) => void;
}) {
  const open = useMemo(() => state.signals.filter((s) => s.status === "open" && (!product || s.product === product)), [state.signals, product]);
  const clusters = useMemo(() => clusterSignals(open, truths), [open, truths]);
  const entities = useMemo(() => new Map(state.entities.map((e) => [e.id, e])), [state.entities]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [inspect, setInspect] = useState<number | null>(null);
  const [view, setView] = useState<View>({ x: 32, y: 24, z: 1 });
  const box = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);

  // Drop selections that are no longer open (answered or dismissed elsewhere).
  const openIds = useMemo(() => new Set(open.map((s) => s.id)), [open]);
  const sel = useMemo(() => new Set([...selected].filter((id) => openIds.has(id))), [selected, openIds]);
  const selectedSignals = useMemo(() => open.filter((s) => sel.has(s.id)), [open, sel]);

  const toggle = (s: Signal) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(s.id)) next.delete(s.id);
      else next.add(s.id);
      return next;
    });
    setInspect(s.id);
  };
  const selectAll = (c: Cluster) =>
    setSelected((prev) => {
      const next = new Set(prev);
      const all = c.signals.every((s) => next.has(s.id));
      for (const s of c.signals) {
        if (all) next.delete(s.id);
        else next.add(s.id);
      }
      return next;
    });

  const zoomAt = useCallback((factor: number, cx: number, cy: number) => {
    setView((v) => {
      const z = Math.min(MAX_Z, Math.max(MIN_Z, v.z * factor));
      return { z, x: cx - ((cx - v.x) * z) / v.z, y: cy - ((cy - v.y) * z) / v.z };
    });
  }, []);

  useEffect(() => {
    const el = box.current;
    if (!el || !wide) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
      else setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt, wide]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea")) return;
      if (e.key === "Escape") {
        setInspect(null);
        setSelected(new Set());
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const fit = useCallback(() => {
    const el = box.current;
    const w = world.current;
    if (!el || !w) return;
    const z = Math.min(1, Math.max(MIN_Z, (el.clientWidth - 64) / w.offsetWidth));
    setView({ z, x: Math.max(32, (el.clientWidth - w.offsetWidth * z) / 2), y: 24 });
  }, []);

  const answered = state.signals.filter((s) => s.status === "answered" && (!product || s.product === product)).length;

  if (open.length === 0) {
    return <EmptyState title={answered ? `Nothing open. ${answered} signals answered.` : "No signals yet. Run Find, or have an agent add them through the MCP."} />;
  }

  const showProduct = !product && state.products.length > 1;
  const cols = Math.max(1, Math.min(4, clusters.length));
  const bar =
    selectedSignals.length > 0 ? (
      <SelectionBar
        selected={selectedSignals}
        channels={state.channels}
        truths={truths}
        onRespond={(id) => {
          setSelected(new Set());
          onOpenMove(id);
        }}
        onClear={() => setSelected(new Set())}
        onChanged={onRefresh}
      />
    ) : null;

  if (!wide) {
    return (
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto p-4 pb-40">
          {clusters.map((c) => (
            <ClusterBox key={c.key} c={c} entities={entities} selected={sel} toggle={toggle} selectAll={selectAll} showProduct={showProduct} />
          ))}
        </div>
        {bar && <div className="absolute inset-x-0 bottom-0 p-3">{bar}</div>}
        {inspect !== null && (
          <div className="absolute inset-0 z-20 overflow-y-auto bg-background">
            <SignalInspector id={inspect} onClose={() => setInspect(null)} onChanged={onRefresh} />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div
        ref={box}
        role="application"
        aria-label="Signal field. Drag to pan, Ctrl or Cmd and scroll to zoom."
        className="relative min-h-0 min-w-0 flex-1 cursor-grab touch-none overflow-hidden bg-background select-none active:cursor-grabbing"
        style={{ backgroundImage: "radial-gradient(circle, var(--border) 1px, transparent 1.5px)", backgroundSize: `${28 * view.z}px ${28 * view.z}px`, backgroundPosition: `${view.x}px ${view.y}px` }}
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest("button, a, input, form")) return;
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
        <div ref={world} className="absolute top-0 left-0 origin-top-left" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})`, width: cols * COL_W + (cols - 1) * GAP, columnCount: cols, columnGap: GAP }}>
          {clusters.map((c) => (
            <ClusterBox key={c.key} c={c} entities={entities} selected={sel} toggle={toggle} selectAll={selectAll} showProduct={showProduct} />
          ))}
        </div>

        <div className="absolute right-5 bottom-5 flex items-center gap-0.5 rounded-full bg-surface p-1 shadow-float ring-1 ring-border">
          <Button variant="ghost" size="icon" aria-label="Zoom out" onClick={() => zoomAt(0.8, (box.current?.clientWidth ?? 0) / 2, 200)}>
            <Minus />
          </Button>
          <span className="w-11 text-center font-mono text-sm text-muted-foreground tabular-nums">{Math.round(view.z * 100)}%</span>
          <Button variant="ghost" size="icon" aria-label="Zoom in" onClick={() => zoomAt(1.25, (box.current?.clientWidth ?? 0) / 2, 200)}>
            <Plus />
          </Button>
          <Button variant="ghost" size="icon" aria-label="Fit" onClick={fit}>
            <Maximize2 />
          </Button>
        </div>
      </div>
      {/* The action dock gets its own strip, so it never covers a card you meant to click. */}
      {bar && <div className="flex justify-center border-t border-border px-6 py-3">{bar}</div>}
      </div>

      {inspect !== null && (
        <aside aria-label="Signal" className="min-h-0 w-96 shrink-0 overflow-y-auto border-l border-border bg-background">
          <SignalInspector id={inspect} onClose={() => setInspect(null)} onChanged={onRefresh} />
        </aside>
      )}
    </div>
  );
}
