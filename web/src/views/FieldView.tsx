// Today: the whole GTM map on one canvas. Every territory is a frame, you sit in
// the middle, finds land in the frame they belong to, and empty frames say what
// would fill them. Select finds anywhere and answer them with one draft.

import { Check, ChevronDown, ListChecks, Maximize2, Minus, Plus } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Entity, Move, Signal, State, Truth } from "@core/types.ts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ago } from "@/lib/api";
import { freshness } from "@/lib/cluster";
import { TERRITORIES, territoryOf, type Territory } from "@/lib/map";
import { cn } from "@/lib/utils";
import { ChannelGlyph, decode, factOf, Monogram, SourceGlyph, StrengthRing } from "@/lib/visual";
import { SelectionBar } from "./SelectionBar";
import { SignalInspector } from "./SignalInspector";

const FRAME_W = 400;
const GAP = 40;
const MIN_Z = 0.3;
const MAX_Z = 1.6;
const SHOWN = 5;

type View = { x: number; y: number; z: number };

// One find: who (monogram), what they said (quote), how strong (ring), one fact.
function Find({ s, entity: anyEntity, selected, onClick }: { s: Signal; entity?: Entity; selected: boolean; onClick: () => void }) {
  const entity = anyEntity && (anyEntity.kind === "person" || anyEntity.kind === "company") ? anyEntity : undefined;
  const strong = s.strength >= 60;
  const fact = factOf(s);
  const quote = decode(s.evidence).trim();
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      style={{ opacity: selected ? 1 : freshness(s) }}
      className={cn(
        "block w-full min-w-0 rounded-2xl bg-surface p-3 text-left shadow-tile ring-1 transition duration-150 ease-out outline-none hover:-translate-y-px hover:ring-muted-foreground/40 focus-visible:ring-2 focus-visible:ring-ring",
        selected ? "ring-2 ring-primary" : "ring-border",
      )}
    >
      <span className="flex min-w-0 items-center gap-2.5">
        {selected ? (
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
            <Check className="size-3.5" aria-hidden="true" />
          </span>
        ) : (
          <Monogram entity={entity} signal={s} />
        )}
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{entity ? entity.name : decode(s.title)}</span>
        <StrengthRing value={s.strength} />
      </span>
      {strong && quote && (
        <span className="mt-2.5 block rounded-xl bg-muted/60 px-3 py-2 text-sm text-muted-foreground">
          <span className="line-clamp-2">{quote}</span>
        </span>
      )}
      <span className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
        <span title={s.sourceName}>
          <SourceGlyph signal={s} className="size-3.5" />
        </span>
        <span className="font-mono tabular-nums">{ago(s.observedAt)}</span>
        {fact && (
          <Badge variant={fact.tone} className="ml-auto">
            {fact.text}
          </Badge>
        )}
      </span>
    </button>
  );
}

// A territory frame: name, count, a short hint, and its finds. Empty frames
// show what would fill them instead.
function Frame({
  t,
  finds,
  entities,
  selected,
  toggle,
  selectAll,
}: {
  t: Territory;
  finds: Signal[];
  entities: Map<number, Entity>;
  selected: Set<number>;
  toggle: (s: Signal) => void;
  selectAll: (list: Signal[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const shown = open ? finds : finds.slice(0, SHOWN);
  const empty = finds.length === 0;
  return (
    <section aria-label={t.name} className={cn("rounded-3xl p-3", empty ? "border-2 border-dashed border-border" : "bg-surface/40 ring-1 ring-border/70")}>
      <header className="flex items-start justify-between gap-3 px-1 pt-1 pb-3">
        <div className="min-w-0">
          <h3 className="flex items-baseline gap-2 text-base font-medium text-foreground">
            {t.name}
            {!empty && <span className="font-mono text-sm text-muted-foreground tabular-nums">{finds.length}</span>}
          </h3>
          <p className="truncate text-sm text-muted-foreground">{t.hint}</p>
        </div>
        {!empty && (
          <Button variant="ghost" size="icon" aria-label={`Select all in ${t.name}`} title="Select all" onClick={() => selectAll(finds)}>
            <ListChecks />
          </Button>
        )}
      </header>
      {empty ? (
        <p className="px-1 pb-2 text-sm text-muted-foreground">{t.fill}</p>
      ) : (
        <div className="space-y-2">
          {shown.map((s) => (
            <Find key={s.id} s={s} entity={entities.get(s.entityId ?? 0)} selected={selected.has(s.id)} onClick={() => toggle(s)} />
          ))}
          {finds.length > SHOWN && (
            <Button variant="ghost" size="sm" onClick={() => setOpen((o) => !o)}>
              <ChevronDown className={cn("transition-transform duration-150", open && "rotate-180")} />
              {open ? "Less" : `${finds.length - SHOWN} more`}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

// The middle of the map: what you sell, in your words, from gtm/.
function YouFrame({ truths, product }: { truths: Record<string, Truth>; product: string | null }) {
  const list = Object.values(truths).filter((t) => !product || t.product === product);
  return (
    <section aria-label="You" className="rounded-3xl bg-surface p-5 shadow-float ring-2 ring-primary/50">
      {list.length === 0 && <p className="text-sm text-muted-foreground">Loading…</p>}
      {list.map((t) => (
        <div key={t.product} className="not-first:mt-5 not-first:border-t not-first:border-border not-first:pt-5">
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <span className="size-2 rounded-full bg-primary" aria-hidden="true" />
            {t.name}
          </p>
          <p className="mt-2 text-lg leading-snug font-medium text-foreground">{t.message}</p>
          <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">For: {t.buyer}</p>
        </div>
      ))}
    </section>
  );
}

// Everything you've started: drafts, sent, replies.
function OutFrame({ moves, onOpenMove }: { moves: Move[]; onOpenMove: (id: number) => void }) {
  const drafts = moves.filter((m) => m.status === "draft" || m.status === "approved");
  const sent = moves.filter((m) => m.status === "sent");
  const won = moves.filter((m) => m.outcome === "replied" || m.outcome === "meeting" || m.outcome === "won" || m.outcome === "live");
  const recent = [...drafts, ...sent].slice(0, 4);
  return (
    <section aria-label="Out the door" className="rounded-3xl bg-surface/40 p-3 ring-1 ring-border/70">
      <header className="px-1 pt-1 pb-3">
        <h3 className="text-base font-medium text-foreground">Out the door</h3>
        <p className="text-sm text-muted-foreground">Drafts, sent, replies</p>
      </header>
      <div className="grid grid-cols-3 gap-2">
        {[
          ["Drafts", drafts.length],
          ["Sent", sent.length],
          ["Replies", won.length],
        ].map(([label, n]) => (
          <div key={label} className="rounded-2xl bg-surface px-3 py-2.5 shadow-tile ring-1 ring-border">
            <p className={cn("font-mono text-lg tabular-nums", label === "Replies" && Number(n) > 0 ? "text-success" : "text-foreground")}>{n}</p>
            <p className="text-sm text-muted-foreground">{label}</p>
          </div>
        ))}
      </div>
      {recent.length > 0 && (
        <ul className="mt-2 space-y-1">
          {recent.map((m) => (
            <li key={m.id}>
              <button type="button" onClick={() => onOpenMove(m.id)} className="flex w-full min-w-0 items-center gap-2.5 rounded-xl px-2 py-2 text-left text-sm transition-colors duration-150 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none">
                <ChannelGlyph channel={m.channel} className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate text-foreground">{m.title || m.subject || m.body.split("\n")[0] || "Untitled"}</span>
                <span className="shrink-0 text-muted-foreground">{m.status === "sent" ? "sent" : "draft"}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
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
  const moves = useMemo(() => state.moves.filter((m) => !product || m.product === product), [state.moves, product]);
  const entities = useMemo(() => new Map(state.entities.map((e) => [e.id, e])), [state.entities]);
  const byTerritory = useMemo(() => {
    const m = new Map<string, Signal[]>();
    for (const s of open) {
      const id = territoryOf(s.kind).id;
      m.set(id, [...(m.get(id) ?? []), s]);
    }
    for (const list of m.values()) list.sort((a, b) => b.strength - a.strength);
    return m;
  }, [open]);

  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [inspect, setInspect] = useState<number | null>(null);
  const [view, setView] = useState<View>({ x: 32, y: 24, z: 1 });
  const box = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);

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
  const selectAll = (list: Signal[]) =>
    setSelected((prev) => {
      const next = new Set(prev);
      const all = list.every((s) => next.has(s.id));
      for (const s of list) {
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

  const fit = useCallback(() => {
    const el = box.current;
    const w = world.current;
    if (!el || !w) return;
    // The whole map on screen, but never so small the frames can't be read.
    const z = Math.min(1, Math.max(0.5, Math.min((el.clientWidth - 64) / w.offsetWidth, (el.clientHeight - 48) / w.offsetHeight)));
    setView({ z, x: Math.max(32, (el.clientWidth - w.offsetWidth * z) / 2), y: 24 });
  }, []);

  // Open on the whole map.
  useLayoutEffect(() => {
    if (wide) fit();
  }, [wide, fit]);

  useEffect(() => {
    const el = box.current;
    if (!el || !wide) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
      else setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
    };
    // The canvas pans by transform only; undo any scroll the browser adds when focusing a card.
    const onScroll = () => {
      el.scrollTop = 0;
      el.scrollLeft = 0;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("scroll", onScroll);
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("scroll", onScroll);
    };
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

  const frame = (t: Territory) =>
    t.id === "you" ? (
      <YouFrame key="you" truths={truths} product={product} />
    ) : t.id === "out" ? (
      <OutFrame key="out" moves={moves} onOpenMove={onOpenMove} />
    ) : (
      <Frame key={t.id} t={t} finds={byTerritory.get(t.id) ?? []} entities={entities} selected={sel} toggle={toggle} selectAll={selectAll} />
    );

  if (!wide) {
    // Phones: the same frames, stacked, you first.
    const order = [TERRITORIES[4], ...TERRITORIES.filter((_, i) => i !== 4)].filter((t): t is Territory => Boolean(t));
    return (
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 pb-40">{order.map(frame)}</div>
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
          aria-label="GTM map. Drag to pan, Ctrl or Cmd and scroll to zoom."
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
          <div
            ref={world}
            className="absolute top-0 left-0 grid origin-top-left grid-cols-3 items-start"
            style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})`, width: 3 * FRAME_W + 2 * GAP, gap: GAP }}
          >
            {TERRITORIES.map(frame)}
          </div>

          <div className="absolute right-5 bottom-5 flex items-center gap-0.5 rounded-full bg-surface p-1 shadow-float ring-1 ring-border">
            <Button variant="ghost" size="icon" aria-label="Zoom out" onClick={() => zoomAt(0.8, (box.current?.clientWidth ?? 0) / 2, 200)}>
              <Minus />
            </Button>
            <span className="w-11 text-center font-mono text-sm text-muted-foreground tabular-nums">{Math.round(view.z * 100)}%</span>
            <Button variant="ghost" size="icon" aria-label="Zoom in" onClick={() => zoomAt(1.25, (box.current?.clientWidth ?? 0) / 2, 200)}>
              <Plus />
            </Button>
            <Button variant="ghost" size="icon" aria-label="Fit the map" onClick={fit}>
              <Maximize2 />
            </Button>
          </div>
        </div>
        {/* The action dock gets its own strip, so it never covers a card you meant to click. */}
        {bar && <div className="flex justify-center border-t border-border px-6 py-3">{bar}</div>}
      </div>

      {inspect !== null && (
        <aside aria-label="Find" className="min-h-0 w-96 shrink-0 overflow-y-auto border-l border-border bg-background">
          <SignalInspector id={inspect} onClose={() => setInspect(null)} onChanged={onRefresh} />
        </aside>
      )}
    </div>
  );
}
