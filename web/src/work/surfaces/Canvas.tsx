// The exploration canvas: things and notes as small cards, joined by what grew from what. A person
// drags, joins and writes; an agent's new ideas glide in beside what they came from; both are the
// same small changes to one surface. Pans and zooms like a flow's canvas and the map.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as Press } from "react";
import { numberWords, valueText } from "@protocol/words.ts";
import type { Thing } from "@protocol/types.ts";
import { beside } from "@/flow/Canvas";
import { useGestures, type Point, type View } from "@/flow/camera";
import { cn } from "@/lib/utils";
import { pickKey, type Picked, type SurfaceProps } from "../types";
import { arrangeCanvas, fitView, TALL, WIDE, type Rect } from "./canvasLayout";
import { World, type Card, type Edge, type Handlers } from "./canvasWorld";

const NONE: ReadonlySet<string> = new Set();
const MOVES: Record<string, [number, number]> = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] };
const fresh = () => `n${Math.random().toString(36).slice(2, 9)}`;
// A note is as tall as its words: about 27 letters to a line, guessed low so nothing overlaps.
const noteHeight = (says: string) => Math.max(TALL, says.split("\n").reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 27)), 0) * 20 + 20);
// One number at most, and only one that says what it is by itself.
const numberOf = (t: Thing): string | undefined => {
  const v = t.values?.find((x) => typeof x.value === "number" && x.unit && !x.id.startsWith("sum-"));
  if (!v || typeof v.value !== "number") return undefined;
  return v.unit === "$" ? valueText({ ...v, over: undefined }) : v.unit === "%" ? `${numberWords(v.value)}%` : `${numberWords(v.value)} ${v.unit ?? ""}`;
};

export function Canvas(p: SurfaceProps) {
  const root = useRef<HTMLDivElement>(null);
  const hold = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View | null>(null);
  const [drag, setDrag] = useState<{ ids: ReadonlySet<string>; dx: number; dy: number } | null>(null);
  const [pull, setPull] = useState<{ from: string; to: Point } | null>(null);
  const [box, setBox] = useState<Rect | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [line, setLine] = useState<string | null>(null);
  // A note being written. A new one isn't kept until it says something.
  const [writing, setWriting] = useState<{ id: string; draft: string; at: [number, number] | null; from: string | null } | null>(null);
  const [within, setWithin] = useState(false);
  const room = { w: p.width, h: p.height };
  const active = p.active || p.full || within;

  const { notes, lines: drawn, place } = p.surface;
  const { cards, edges } = useMemo(() => {
    const here = new Set(p.things.map((t) => t.at));
    const edges: Edge[] = [];
    const parent = new Map<string, string>();
    for (const t of p.things) {
      for (const as of ["grew from", "for"]) {
        const l = t.links?.find((x) => x.as === as && here.has(x.to));
        if (!l) continue;
        edges.push({ id: `${l.to}>${t.at}`, a: l.to, b: t.at, own: false });
        parent.set(t.at, l.to);
        break;
      }
    }
    for (const l of drawn ?? []) {
      edges.push({ id: l.id, a: l.a, b: l.b, says: l.says, own: true });
      if (!parent.has(l.b)) parent.set(l.b, l.a);
    }
    const cards: Card[] = p.things.map((t) => ({ id: t.at, note: false, name: t.name, state: t.state, number: numberOf(t), h: TALL, parent: parent.get(t.at) }));
    for (const n of notes ?? []) cards.push({ id: n.id, note: true, name: n.says, h: noteHeight(n.says), parent: parent.get(n.id) });
    return { cards, edges };
  }, [p.things, notes, drawn]);
  // The note being made stands among the others before it's kept.
  const all = useMemo(() => {
    if (!writing?.at || cards.some((c) => c.id === writing.id)) return cards;
    return [...cards, { id: writing.id, note: true, name: writing.draft, h: noteHeight(writing.draft), parent: writing.from ?? undefined }];
  }, [cards, writing]);
  const settled = useMemo(() => arrangeCanvas(all, writing?.at ? { ...place, [writing.id]: writing.at } : (place ?? {})), [all, place, writing]);
  const at = useMemo(() => {
    if (!drag) return settled;
    const out = { ...settled };
    for (const id of drag.ids) {
      const w = settled[id];
      if (w) out[id] = [w[0] + drag.dx, w[1] + drag.dy];
    }
    return out;
  }, [settled, drag]);
  const rects = (): Rect[] => all.map((c) => ({ x: at[c.id]?.[0] ?? 0, y: at[c.id]?.[1] ?? 0, w: WIDE, h: c.h }));

  // Fitted once, when there's first something to see; after that the view is the person's.
  if (!view && all.length && p.width && p.height) setView(fitView(rects(), room, p.width < 500 ? 0.45 : 0.66));
  const v = view ?? { x: p.width / 2, y: p.height / 2, z: 1 };

  // Who has arrived since it was first drawn.
  const [known, setKnown] = useState<{ all: ReadonlySet<string>; fresh: ReadonlySet<string> }>({ all: NONE, fresh: NONE });
  if (cards.some((c) => !known.all.has(c.id))) setKnown({ all: new Set(cards.map((c) => c.id)), fresh: known.all.size ? new Set(cards.filter((c) => !known.all.has(c.id)).map((c) => c.id)) : NONE });

  const { now, pinching, local, apply, zoom, follow, finger } = useGestures(root, {
    view: v,
    onView: setView,
    min: 0.15,
    max: 1.6,
    onPinch: () => {
      setDrag(null);
      setPull(null);
      setBox(null);
    },
  });
  // Until somebody is in it, a wheel or a finger moves the page past it.
  useEffect(() => {
    const el = hold.current;
    if (!el || active) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) e.stopPropagation();
    };
    el.addEventListener("wheel", wheel, { capture: true });
    return () => el.removeEventListener("wheel", wheel, { capture: true });
  }, [active]);

  const world = (e: { clientX: number; clientY: number }): Point => {
    const l = local(e);
    return { x: (l.x - now.current.x) / now.current.z, y: (l.y - now.current.y) / now.current.z };
  };
  const picking = (c: Card): Picked => (c.note ? { at: p.at, part: `note:${c.id}`, name: c.name } : { at: c.id, name: c.name });
  const keyOf = useMemo(() => (c: Card) => pickKey(c.note ? { at: p.at, part: `note:${c.id}` } : { at: c.id }), [p.at]);
  const isPicked = (c: Card) => p.picked.has(keyOf(c));

  const dom = (id: string) => root.current?.querySelector<HTMLElement>(`[data-card="${CSS.escape(id)}"]`);
  // Brought into sight and given the keyboard, drawing it first if it was out of sight.
  const go = (id: string) => {
    const c = all.find((x) => x.id === id);
    const w = at[id];
    if (!c || !w) return;
    const view = now.current;
    const [left, top] = [w[0] * view.z + view.x, w[1] * view.z + view.y];
    const dx = left < 16 ? 16 - left : Math.min(0, p.width - 48 - (left + WIDE * view.z));
    const dy = top < 16 ? 16 - top : Math.min(0, p.height - 16 - (top + c.h * view.z));
    if (dx || dy) apply({ ...view, x: view.x + dx, y: view.y + dy });
    setFocus(id);
    requestAnimationFrame(() => dom(id)?.focus({ preventScroll: true }));
  };

  const write = (from: Card | null, where: Point) => {
    const id = fresh();
    setLine(null);
    setWriting({ id, draft: "", at: [Math.round(where.x), Math.round(where.y)], from: from?.id ?? null });
    setFocus(id);
  };
  const remove = (ids: string[]) => {
    const goneLines = (drawn ?? []).filter((l) => ids.includes(l.a) || ids.includes(l.b));
    p.change({
      notes: ids.map((id) => ({ id, says: "", gone: true })),
      ...(goneLines.length ? { lines: goneLines.map((l) => ({ id: l.id, gone: true })) } : {}),
      ...(ids.some((id) => place?.[id]) ? { place: Object.fromEntries(ids.map((id) => [id, null])) } : {}),
    });
  };
  const words = (id: string, says: string, done: boolean) => {
    const w = writing;
    if (!w || w.id !== id) return;
    const kept = (notes ?? []).find((n) => n.id === id);
    const text = says.trim();
    if (text && text !== kept?.says) {
      const extra = !kept && w.at ? { place: { [id]: w.at }, ...(w.from ? { lines: [{ id: `l${id}`, a: w.from, b: id }] } : {}) } : {};
      p.change({ notes: [{ id, says: text }], ...extra }, { key: `note:${id}` });
    }
    if (!done) return setWriting({ ...w, draft: says });
    if (!text && kept) remove([id]);
    setWriting(null);
  };

  const join = (a: string, b: string) => {
    if (a === b || edges.some((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a))) return;
    p.change({ lines: [{ id: `l${fresh()}`, a, b }] });
  };
  const move = (ids: string[], dx: number, dy: number, key: string) => {
    p.change({ place: Object.fromEntries(ids.flatMap((id) => ((w) => (w ? [[id, [Math.round(w[0] + dx), Math.round(w[1] + dy)]]] : []))(settled[id]))) }, { key });
  };

  const press = (e: Press) => {
    if (e.button !== 0 || (e.target instanceof Element && e.target.closest("[data-card],[data-line],button,textarea"))) return;
    root.current?.focus({ preventScroll: true });
    setLine(null);
    if (e.shiftKey) {
      e.preventDefault();
      const start = world(e);
      const to = (x: PointerEvent): Rect => ((w) => ({ x: Math.min(start.x, w.x), y: Math.min(start.y, w.y), w: Math.abs(w.x - start.x), h: Math.abs(w.y - start.y) }))(world(x));
      follow(
        e,
        (x) => setBox(to(x)),
        (x, far) => {
          setBox(null);
          if (!far) return;
          const r = to(x);
          const caught = all.filter((c) => ((w) => w && w[0] < r.x + r.w && w[0] + WIDE > r.x && w[1] < r.y + r.h && w[1] + c.h > r.y)(at[c.id]));
          for (const c of caught) if (!isPicked(c)) p.onPick(picking(c), true);
        },
      );
      return;
    }
    const from = { ...now.current };
    follow(
      e,
      (x) => apply({ ...from, x: from.x + x.clientX - e.clientX, y: from.y + x.clientY - e.clientY }),
      (_, far) => {
        if (!far && !pinching.current) p.onPick(null);
      },
    );
  };

  const down = (e: Press, c: Card) => {
    if (e.button !== 0 || (e.target instanceof HTMLElement && e.target.closest("textarea,button"))) return;
    const more = e.shiftKey || e.metaKey || e.ctrlKey;
    const was = isPicked(c);
    setLine(null);
    setFocus(c.id);
    dom(c.id)?.focus({ preventScroll: true });
    e.preventDefault();
    if (!was && !more) p.onPick(picking(c));
    // Dragging one of several picked takes them all.
    const ids = new Set(was ? all.filter(isPicked).map((x) => x.id) : [c.id]);
    const by = (x: PointerEvent) => ({ dx: (x.clientX - e.clientX) / now.current.z, dy: (x.clientY - e.clientY) / now.current.z });
    // A finger held still adds it to what's picked, as Shift does.
    let held = false;
    const timer = e.pointerType === "touch" ? window.setTimeout(() => ((held = true), p.onPick(picking(c), true)), 500) : 0;
    follow(
      e,
      (x) => {
        clearTimeout(timer);
        setDrag({ ids, ...by(x) });
      },
      (x, far) => {
        clearTimeout(timer);
        setDrag(null);
        if (pinching.current || held) return;
        if (far) {
          const d = by(x);
          move([...ids], d.dx, d.dy, `drag:${c.id}`);
        } else if (more) p.onPick(picking(c), true);
        else if (was && all.filter(isPicked).length > 1) p.onPick(picking(c));
      },
    );
  };
  const tug = (e: Press, c: Card) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    follow(
      e,
      (x) => setPull({ from: c.id, to: world(x) }),
      (x, far) => {
        setPull(null);
        if (!far || pinching.current) return;
        const over = document.elementFromPoint(x.clientX, x.clientY)?.closest<HTMLElement>("[data-card]")?.dataset.card;
        if (over) join(c.id, over);
        else write(c, { x: world(x).x, y: world(x).y - TALL / 2 });
      },
    );
  };

  const edit = (c: Card) => {
    if (c.note) setWriting({ id: c.id, draft: c.name, at: null, from: null });
    else p.onOpen(picking(c));
  };
  const keys = (e: KeyboardEvent<HTMLElement>, c: Card) => {
    if (e.target !== e.currentTarget) {
      if (e.key === "Escape" || (e.key === "Enter" && !e.shiftKey)) {
        e.preventDefault();
        e.stopPropagation();
        dom(c.id)?.focus();
      } else if (e.key === "Tab" && !e.shiftKey && writing) {
        e.preventDefault();
        const w = at[c.id] ?? [0, 0];
        words(c.id, writing.draft, true);
        if (writing.draft.trim()) write(c, { x: w[0] + WIDE + 56, y: w[1] });
      } else e.stopPropagation();
      return;
    }
    if (e.metaKey || e.ctrlKey) return;
    const done = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    const by = MOVES[e.key];
    const chosen = all.filter(isPicked);
    if (by && e.altKey) {
      done();
      const ids = (isPicked(c) ? chosen : [c]).map((x) => x.id);
      move(ids, by[0], by[1], `nudge:${c.id}`);
    } else if (by) {
      done();
      const to = beside(Object.fromEntries(all.map((x) => [x.id, { x: at[x.id]?.[0] ?? 0, y: at[x.id]?.[1] ?? 0 }])), c.id, e.key);
      const next = all.find((x) => x.id === to);
      if (!next) return;
      if (!e.shiftKey || !isPicked(next)) p.onPick(picking(next), e.shiftKey);
      go(next.id);
    } else if (e.key === "Enter") {
      done();
      edit(c);
    } else if (e.key === " ") {
      done();
      p.onPick(picking(c), true);
    } else if (e.key === "Tab" && !e.shiftKey) {
      done();
      const w = at[c.id] ?? [0, 0];
      // Under anything already hanging off this one.
      const under = edges.filter((x) => x.a === c.id).map((x) => (at[x.b]?.[1] ?? w[1]) + TALL + 12);
      write(c, { x: w[0] + WIDE + 56, y: Math.max(w[1], ...under) });
    } else if (e.key === "Backspace" || e.key === "Delete") {
      const gone = (isPicked(c) ? chosen : [c]).filter((x) => x.note);
      if (!gone.length) return;
      done();
      remove(gone.map((x) => x.id));
      p.onPick(null);
      root.current?.focus();
    }
  };
  const rootKeys = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.target instanceof HTMLTextAreaElement) return;
    const done = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    if (e.key === "0") {
      done();
      apply(fitView(rects(), room, 0.15));
    } else if (e.key === "+" || e.key === "=" || e.key === "-") {
      done();
      zoom({ x: p.width / 2, y: p.height / 2 }, e.key === "-" ? 0.8 : 1.25);
    } else if (e.key.toLowerCase() === "l") {
      const [a, ...rest] = all.filter(isPicked);
      if (!a || !rest.length) return;
      done();
      const added = rest.filter((b) => !edges.some((x) => (x.a === a.id && x.b === b.id) || (x.a === b.id && x.b === a.id)));
      if (added.length) p.change({ lines: added.map((b) => ({ id: `l${fresh()}`, a: a.id, b: b.id })) });
    } else if ((e.key === "Backspace" || e.key === "Delete") && line) {
      done();
      p.change({ lines: [{ id: line, gone: true }] });
      setLine(null);
    } else if (e.key === "Escape" && (line || all.some(isPicked))) {
      done();
      setLine(null);
      p.onPick(null);
    } else if (e.key.startsWith("Arrow") && e.target === e.currentTarget && all[0]) {
      done();
      go((all.find(isPicked) ?? all[0]).id);
    }
  };

  // What the cards call, kept in one place so they aren't redrawn for a new function.
  const on = useRef<Handlers>(null as unknown as Handlers);
  useEffect(() => {
    on.current = {
      down,
      pull: tug,
      double: edit,
      keys,
      focus: (e, c) => {
        if (e.target === e.currentTarget) setFocus(c.id);
      },
      words,
      line: (id) => {
        setLine(id);
        p.onPick(null);
        root.current?.focus({ preventScroll: true });
      },
      explore: (c) => void p.ask("explore", c.id),
    };
  });

  const detail = v.z >= 0.65 ? 2 : v.z >= 0.3 ? 1 : 0;
  // Rounded to large steps, so a pan redraws the cards only now and then.
  const step = 320;
  const [sx, sy] = [Math.floor(-v.x / v.z / step), Math.floor(-v.y / v.z / step)];
  const [sw, sh] = [Math.ceil(p.width / v.z / step) + 2, Math.ceil(p.height / v.z / step) + 2];
  const seen = useMemo(() => ({ x: (sx - 1) * step, y: (sy - 1) * step, w: (sw + 1) * step, h: (sh + 1) * step }), [sx, sy, sw, sh]);
  const lost = all.length > 0 && !rects().some((r) => r.x * v.z + v.x < p.width && (r.x + r.w) * v.z + v.x > 0 && r.y * v.z + v.y < p.height && (r.y + r.h) * v.z + v.y > 0);
  const pulled = pull ? at[pull.from] : undefined;

  return (
    <div ref={hold} className="relative overflow-hidden" style={{ width: p.width, height: p.height }}>
      <div
        ref={root}
        tabIndex={-1}
        role="application"
        aria-label={`${p.surface.name}: canvas, ${all.length} cards. Arrows walk them, Alt and arrows move one, Tab adds a note, 0 shows all.`}
        className={cn("absolute inset-0 overflow-hidden outline-none select-none", active ? "touch-none" : "touch-pan-y", "cursor-grab active:cursor-grabbing")}
        style={{ backgroundImage: "radial-gradient(var(--canvas-dot) 1px, transparent 1px)", backgroundSize: `${16 * v.z < 8 ? 64 * v.z : 16 * v.z}px ${16 * v.z < 8 ? 64 * v.z : 16 * v.z}px`, backgroundPosition: `${v.x}px ${v.y}px` }}
        onPointerDownCapture={finger}
        onPointerDown={press}
        onDoubleClick={(e) => {
          if (e.target instanceof Element && e.target.closest("[data-card],[data-line],button")) return;
          const w = world(e);
          write(null, { x: w.x - WIDE / 2, y: w.y - TALL / 2 });
        }}
        onKeyDown={rootKeys}
        onFocus={() => setWithin(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setWithin(false);
        }}
        // Focusing something off screen would scroll this instead of panning it.
        onScroll={(e) => e.currentTarget.scrollTo(0, 0)}
      >
        <div className="absolute top-0 left-0 origin-top-left" style={{ transform: `translate(${v.x}px, ${v.y}px) scale(${v.z})` }}>
          <World cards={all} edges={edges} at={at} seen={seen} detail={detail} picked={p.picked} keyOf={keyOf} focus={focus} editing={writing?.id ?? null} draft={writing?.draft ?? ""} line={line} fresh={known.fresh} dragging={drag?.ids ?? NONE} on={on} />
          {pull && pulled && (
            <svg className="pointer-events-none absolute top-0 left-0 size-px overflow-visible" aria-hidden="true">
              <path d={`M${pulled[0] + WIDE / 2} ${pulled[1] + TALL / 2}L${pull.to.x} ${pull.to.y}`} fill="none" strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeDasharray="5 5" className="stroke-selection" />
            </svg>
          )}
          {box && <div className="pointer-events-none absolute bg-selection/8 ring-1 ring-selection" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} />}
        </div>
      </div>
      {!all.length && <p className="pointer-events-none absolute inset-0 grid place-items-center px-6 text-center text-sm text-muted-foreground">{p.surface.look?.kind === "idea" ? "Ideas show here. Double-click for a note." : "Double-click for a note."}</p>}
      {lost && (
        <button type="button" onClick={() => apply(fitView(rects(), room, 0.15))} className="absolute right-3 bottom-3 rounded-item bg-background px-3 py-1.5 text-xs text-foreground shadow-card ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:min-h-11">
          Show all
        </button>
      )}
    </div>
  );
}
