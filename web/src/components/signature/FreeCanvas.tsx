// The board as a free canvas, the way a design tool works: put anything anywhere. Pan with the
// wheel, space-drag or H; zoom with ⌘-wheel, pinch or ⌘ + and −; Shift+1 fits it all. Click
// selects, Shift-click adds, dragging on empty canvas box-selects, ⌘A selects everything. Drag
// moves the selection; arrows nudge it (Shift for 10), a burst saved as one move. Backspace
// deletes. C and N place a card or a note where you click; double-click empty canvas for a note.
// Pull from a card's edge dot to another card to link them; click a link, or L to step through
// the selection's links, to remove it. F frames the selection; drag a frame by its name to move
// it with its cards, double-click the name to rename it. Cards glide when they move without your
// hand (Tidy, Claude's board); reduced motion turns that into plain jumps.

import { AnimatePresence, MotionConfig } from "motion/react";
import { useEffectEvent, useImperativeHandle, useLayoutEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode, type Ref } from "react";
import { frameOf } from "@core/shapes.ts";
import type { ArchEdge, BoardFrame, NodeKind } from "@core/types.ts";
import { modalOpen, typing, useKeys } from "@/hooks/useKeys";
import { cn } from "@/lib/utils";
import { ARROWS, boundsOf, boxOf, CARD_W, frameAround, linkPath, sameEdge, tidyLayout, type FreeItem, type Lanes, type Rect } from "./canvas";
import { CardShell, ClaudeCursor, CompactFace, READABLE, Edges, Frames, LinkPopup, Tools, type Picked, type Tool } from "./CanvasParts";
import { useGestures, useMeasure, useNudge, useView, type Gesture } from "./useCanvas";

// What the page can ask the canvas to do from its keys and ⌘K.
export type CanvasHandle = { tidy: () => void; fit: () => void; place: (kind: NodeKind) => void; frame: () => void; focus: (id: string) => void };

export type CanvasProps = Lanes & {
  items: FreeItem[];
  edges: ArchEdge[];
  frames: BoardFrame[];
  selected: string[];
  // Changing it fits the view again (another product or GTM); `focus` centres one card instead.
  fitKey: string;
  focus: string | null;
  // What the card tool can place, with its name.
  kinds: { kind: NodeKind; label: string }[];
  renderCard: (id: string) => ReactNode;
  // A card's number ("41 sign-ups"), shown under its name when zoomed out too far to read the card.
  figureOf: (id: string) => string | null;
  onSelect: (ids: string[]) => void;
  onMove: (to: Record<string, [number, number]>) => void;
  onCreate: (kind: NodeKind, at: [number, number]) => void;
  onDelete: (ids: string[]) => void;
  // Double-click on a card: edit it where it sits.
  onOpen: (id: string) => void;
  onLink: (from: string, to: string) => void;
  onUnlink: (e: ArchEdge) => void;
  // Frames change as one list, with any cards that moved along, so it saves as one edit.
  onFrames: (frames: BoardFrame[], moves: Record<string, [number, number]>) => void;
  // Claude's unkept cards, drawn faded; Claude at work, as a cursor on the cards it's on.
  ghosts: ReadonlySet<string>;
  claude: { on: string[]; label: string } | null;
  handle: Ref<CanvasHandle>;
  // The page's bar at the foot, given the tools to put in it.
  bar: (tools: ReactNode) => ReactNode;
};

const NONE: Picked = { kind: "none" };

// Where a gesture in progress carries a card or a frame.
const carried = (g: Gesture | null, id: string, frame = false): [number, number] => {
  if (g?.kind === "move" && g.moved && !frame && g.ids.includes(id)) return [g.dx, g.dy];
  if (g?.kind === "frame" && g.moved && (frame ? g.id === id : g.cards.includes(id))) return [g.dx, g.dy];
  return [0, 0];
};

export function FreeCanvas(p: CanvasProps) {
  const box = useRef<HTMLDivElement>(null);
  const v = useView(box);
  const { heightOf, size } = useMeasure(box);
  const [tool, setTool] = useState<Tool>({ t: "move" });
  const [space, setSpace] = useState(false);
  const [picked, setPicked] = useState<Picked>(NONE);
  const [renaming, setRenaming] = useState<string | null>(null);
  const nudge = useNudge(p.items, p.onMove);
  const sel = new Set(p.selected);
  const base = (it: FreeItem): Rect => ({ x: it.at[0], y: it.at[1], w: CARD_W, h: heightOf(it.id) });
  const gest = useGestures({ ...p, box, view: v.view, setView: v.setView, stopView: v.stop, toWorld: v.toWorld, rectOf: base });
  const rectOf = (it: FreeItem): Rect => {
    const [dx, dy] = carried(gest.g, it.id);
    const [x, y] = nudge.at(it.id) ?? it.at;
    return { ...base(it), x: x + dx, y: y + dy };
  };
  const byId = new Map(p.items.map((i) => [i.id, i]));
  const act = useActions(p, { v, rectOf, setRenaming, sel });
  useImperativeHandle(p.handle, () => ({ ...act, place: (kind) => setTool({ t: "place", kind }) }));
  useFitOnOpen(p, (b, instant) => v.fit(b, instant), (at) => v.center(at, true));
  useBoardKeys(p, { act, sel, picked, setPicked, setTool, space, setSpace, nudge, zoom: v.zoomTo, k: v.view.k });
  const ptr = usePointer(p, { box, v, gest, tool, setTool, panning: tool.t === "hand" || space, setPicked, sel });

  const g = gest.g;
  const pickedEdge = picked.kind === "link" ? picked.edge : null;
  return (
    <MotionConfig reducedMotion="user">
      <div
        ref={box}
        onPointerDown={ptr.bgDown}
        onPointerMove={gest.move}
        onPointerUp={gest.up}
        onPointerCancel={gest.up}
        onDoubleClick={ptr.dblClick}
        onClickCapture={(e) => {
          // The canvas already selected on pointer up; a click after a drag does nothing more.
          if (!gest.justDragged.current) return;
          e.stopPropagation();
          e.preventDefault();
        }}
        aria-label="The board. V to select and move, H or space to pan, N for a note, C for a card, Shift+1 to fit, ⌘A to select all, L to pick a link, Backspace to delete."
        className={cn("canvas-fill relative z-canvas h-full w-full touch-none overflow-hidden select-none", ptr.cursor)}
        style={{ backgroundPosition: `${v.view.x}px ${v.view.y}px`, backgroundSize: `${16 * v.view.k}px ${16 * v.view.k}px` }}
      >
        <div className="absolute top-0 left-0 origin-top-left" style={{ transform: `translate(${v.view.x}px, ${v.view.y}px) scale(${v.view.k})` }}>
          <Frames frames={p.frames} items={p.items} picked={picked} renaming={renaming} offset={(id) => carried(g, id, true)} onDown={ptr.frameDown} onRename={setRenaming} onRenamed={(id, label) => p.onFrames(p.frames.map((f) => (f.id === id ? { ...f, label } : f)), {})} />
          <Edges edges={p.edges} rect={(id) => rectOr(byId.get(id), rectOf)} sel={sel} picked={pickedEdge} drawing={drawingOf(g, byId, rectOf)} onPick={(edge) => setPicked({ kind: "link", edge })} />
          <AnimatePresence key={p.fitKey} initial={false}>
            {p.items.map((it) => {
              const held = g?.kind === "move" && g.moved && g.ids.includes(it.id);
              const on = sel.has(it.id);
              return (
                <CardShell key={it.id} it={it} r={rectOf(it)} held={held} on={on} className={cn(on && "z-card-selected", held && "z-card-drag")} face={cn(held && "opacity-90", gest.hover === it.id && "rounded-panel ring-2 ring-selection", p.ghosts.has(it.id) && !on && "opacity-55 saturate-50")} onDown={(e) => ptr.cardDown(e, it.id)} onPort={(e) => ptr.portDown(e, it.id)}>
                  {v.view.k < READABLE ? <Compact it={it} p={p} k={v.view.k} h={heightOf(it.id)} on={on} /> : p.renderCard(it.id)}
                </CardShell>
              );
            })}
          </AnimatePresence>
          <ClaudeCursor at={claudeAt(p.claude, byId, rectOf, { view: v.view, size })} label={p.claude?.label ?? ""} k={v.view.k} />
          <Marquee g={g} />
          {pickedEdge && (
            <LinkPopup
              at={pathMid(pickedEdge, byId, rectOf)}
              k={v.view.k}
              onRemove={() => {
                p.onUnlink(pickedEdge);
                setPicked(NONE);
              }}
            />
          )}
        </div>
        {p.items.length === 0 && <p className="pointer-events-none absolute inset-x-0 top-1/3 text-center text-sm text-muted-foreground">Empty canvas. C for a card, N for a note.</p>}
        <div data-bar className="absolute bottom-4 left-1/2 z-bar w-[min(760px,calc(100%-2rem))] -translate-x-1/2" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
          {p.bar(<Tools tool={tool} space={space} kinds={p.kinds} k={v.view.k} onTool={setTool} zoom={{ fit: act.fit, actual: () => v.zoomTo(1), tidy: act.tidy }} />)}
        </div>
      </div>
    </MotionConfig>
  );
}

function Compact({ it, p, k, h, on }: { it: FreeItem; p: CanvasProps; k: number; h: number; on: boolean }) {
  return (
    <>
      <div className="opacity-0">{p.renderCard(it.id)}</div>
      <CompactFace label={it.label} figure={p.figureOf(it.id)} k={k} h={h} on={on} />
    </>
  );
}

// The link being drawn, from its card to the pointer.
const drawingOf = (g: Gesture | null, byId: Map<string, FreeItem>, rectOf: (it: FreeItem) => Rect) => {
  const from = g?.kind === "link" ? byId.get(g.from) : undefined;
  return from && g?.kind === "link" ? { from: rectOf(from), x: g.x, y: g.y } : null;
};

// The box you drag on empty canvas to select what it touches.
function Marquee({ g }: { g: Gesture | null }) {
  if (g?.kind !== "box") return null;
  const b = boxOf(g.x0, g.y0, g.x1, g.y1);
  return <div className="pointer-events-none absolute rounded-item bg-selection/5 ring-1 ring-selection" style={{ left: b.x0, top: b.y0, width: b.x1 - b.x0, height: b.y1 - b.y0 }} />;
}

const rectOr = (it: FreeItem | undefined, rectOf: (it: FreeItem) => Rect): Rect | null => (it ? rectOf(it) : null);

const pathMid = (e: ArchEdge, byId: Map<string, FreeItem>, rectOf: (it: FreeItem) => Rect) => {
  const a = byId.get(e.from);
  const b = byId.get(e.to);
  if (!a || !b) return { x: 0, y: 0 };
  const m = linkPath(rectOf(a), rectOf(b));
  return { x: m.mx, y: m.my };
};

// Where Claude's cursor sits: on the first card it's working on, else the middle of the view.
const claudeAt = (claude: CanvasProps["claude"], byId: Map<string, FreeItem>, rectOf: (it: FreeItem) => Rect, at: { view: { x: number; y: number; k: number }; size: { w: number; h: number } }) => {
  if (!claude) return null;
  const it = claude.on.map((id) => byId.get(id)).find(Boolean);
  if (!it) return { x: (at.size.w / 2 - at.view.x) / at.view.k, y: (at.size.h / 2.5 - at.view.y) / at.view.k };
  const r = rectOf(it);
  return { x: r.x + r.w - 18, y: r.y + 22 };
};

type View = ReturnType<typeof useView>;

// Fit, frame, tidy: what the tools, the keys and the page's handle do to the board.
function useActions(p: CanvasProps, { v, rectOf, setRenaming, sel }: { v: View; rectOf: (it: FreeItem) => Rect; setRenaming: (id: string) => void; sel: ReadonlySet<string> }) {
  const fitTo = (list: FreeItem[]) => {
    if (list.length) v.fit(boundsOf(list.map(rectOf)));
  };
  const chosen = () => p.items.filter((i) => sel.has(i.id));
  return {
    fit: () => fitTo(p.items),
    tidy: () => {
      const t = tidyLayout(p.items, (id) => rectOf(p.items.find((i) => i.id === id) ?? { id, label: "", kind: "note", at: [0, 0] }).h, p, p.frames);
      p.onFrames(t.frames, t.moves);
    },
    frame: () => {
      const list = chosen();
      if (!list.length) return;
      const f = frameAround(list.map(rectOf), p.frames);
      p.onFrames([...p.frames, f], {});
      setRenaming(f.id);
    },
    focus: (id: string) => {
      const it = p.items.find((i) => i.id === id);
      if (it) v.center(it.at);
    },
  };
}

// Opening a board fits it all in view, or, from a link to one card, centres that card. Only when
// the board itself changes (fitKey); moving the view after that is yours.
function useFitOnOpen(p: CanvasProps, fit: (b: ReturnType<typeof boundsOf>, instant: boolean) => void, center: (at: [number, number]) => void) {
  const fitted = useRef("");
  const open = useEffectEvent(() => {
    if (fitted.current === p.fitKey || !p.items.length) return;
    fitted.current = p.fitKey;
    const it = p.items.find((i) => i.id === p.focus);
    if (it) center(it.at);
    else fit(boundsOf(p.items.map((i) => ({ x: i.at[0], y: i.at[1], w: CARD_W, h: 120 }))), true);
  });
  const n = p.items.length;
  useLayoutEffect(() => {
    open();
  }, [p.fitKey, n]);
}

type KeyCtx = { act: ReturnType<typeof useActions>; sel: ReadonlySet<string>; picked: Picked; setPicked: (x: Picked) => void; setTool: (t: Tool) => void; space: boolean; setSpace: (on: boolean) => void; nudge: ReturnType<typeof useNudge>; zoom: (k: number) => void; k: number };

// Keys, as in a design tool. Ignored while typing or while a dialog is open.
function useBoardKeys(p: CanvasProps, c: KeyCtx) {
  const remove = () => {
    if (c.picked.kind === "frame") p.onFrames(p.frames.filter((f) => f.id !== (c.picked.kind === "frame" ? c.picked.id : "")), {});
    else if (c.picked.kind === "link") p.onUnlink(c.picked.edge);
    else if (p.selected.length) p.onDelete(p.selected);
    c.setPicked(NONE);
  };
  // Step through the links touching the selection.
  const nextLink = () => {
    const touching = p.edges.filter((x) => c.sel.has(x.from) || c.sel.has(x.to));
    const cur = c.picked.kind === "link" ? c.picked.edge : null;
    const at = cur ? touching.findIndex((x) => sameEdge(x, cur)) : -1;
    const edge = touching[(at + 1) % touching.length];
    if (edge) c.setPicked({ kind: "link", edge });
  };
  const plain: Record<string, () => void> = {
    v: () => c.setTool({ t: "move" }),
    h: () => c.setTool({ t: "hand" }),
    n: () => c.setTool({ t: "place", kind: "note" }),
    c: () => c.setTool({ t: "place", kind: p.kinds[0]?.kind ?? "audience" }),
    f: c.act.frame,
    l: nextLink,
    backspace: remove,
    delete: remove,
    "shift+Digit1": c.act.fit,
  };
  const withMod: Record<string, () => void> = { a: () => p.onSelect(p.items.map((i) => i.id)), "=": () => c.zoom(c.k * 1.2), "+": () => c.zoom(c.k * 1.2), "-": () => c.zoom(c.k / 1.2) };
  const handlerFor = (e: KeyboardEvent): (() => void) | undefined => {
    if (e.key === " ") return c.space ? undefined : () => c.setSpace(true);
    if (e.altKey) return undefined;
    if (e.metaKey || e.ctrlKey) return withMod[e.key.toLowerCase()];
    const step = ARROWS[e.key];
    const by = e.shiftKey ? 10 : 1;
    if (step) return p.selected.length ? () => c.nudge.nudgeBy(p.selected, step[0] * by, step[1] * by) : undefined;
    return plain[e.shiftKey && e.code.startsWith("Digit") ? `shift+${e.code}` : e.key.toLowerCase()];
  };
  useKeys(
    (e) => {
      if (typing(e.target) || modalOpen()) return;
      // Anything but another nudge (an undo, a delete) acts on the board with the nudges in.
      if (!e.key.startsWith("Arrow")) c.nudge.send();
      if (e.key === "Escape") {
        c.setPicked(NONE);
        c.setTool({ t: "move" });
        return;
      }
      const run = handlerFor(e);
      if (!run) return;
      e.preventDefault();
      run();
    },
    { up: (e) => e.key === " " && c.setSpace(false) },
  );
}

type PointerCtx = { box: React.RefObject<HTMLDivElement | null>; v: View; gest: ReturnType<typeof useGestures>; tool: Tool; setTool: (t: Tool) => void; panning: boolean; setPicked: (x: Picked) => void; sel: ReadonlySet<string> };

// Where a press starts a gesture: the empty board (pan, place, box-select), a card (drag), its
// edge dot (link), a frame's name (drag the frame).
function usePointer(p: CanvasProps, c: PointerCtx) {
  const at = (e: { clientX: number; clientY: number }): [number, number] => {
    const [x, y] = c.v.toWorld(e.clientX, e.clientY);
    return [Math.round(x), Math.round(y)];
  };
  const drag = (e: RPointerEvent) => ({ sx: e.clientX, sy: e.clientY, dx: 0, dy: 0, moved: false });
  const placing = c.tool.t === "place" ? "cursor-crosshair" : "cursor-default";
  const grab = c.gest.g?.kind === "pan" ? "cursor-grabbing" : "cursor-grab";
  return {
    cursor: c.panning ? grab : placing,
    bgDown: (e: RPointerEvent) => {
      // Menus opened from the bar render in a portal: React still bubbles their events here.
      if (!(e.target instanceof Element) || !c.box.current?.contains(e.target)) return;
      if (e.button === 1 || (e.button === 0 && c.panning)) {
        c.gest.start(e, { kind: "pan", sx: e.clientX, sy: e.clientY, view: c.v.view });
        return;
      }
      if (e.button !== 0 || e.target.closest("button, a, input, textarea, [data-card], [data-bar]")) return;
      c.setPicked(NONE);
      const [x, y] = at(e);
      if (c.tool.t !== "place") {
        c.gest.start(e, { kind: "box", x0: x, y0: y, x1: x, y1: y, base: e.shiftKey ? p.selected : [] });
        return;
      }
      // Keep the browser from moving focus on this press, so a new note's text box keeps it.
      e.preventDefault();
      p.onCreate(c.tool.kind, [x, y]);
      c.setTool({ t: "move" });
    },
    cardDown: (e: RPointerEvent, id: string) => {
      const btn = e.target instanceof Element ? e.target.closest("button, a, input, textarea") : null;
      if (c.panning || e.button !== 0 || (btn && btn !== e.currentTarget.querySelector("button"))) return;
      e.stopPropagation();
      c.setPicked(NONE);
      // Dragging an unselected card moves just it; a selected one moves the whole selection.
      c.gest.start(e, { kind: "move", ids: c.sel.has(id) ? p.selected : [id], id, additive: e.shiftKey, ...drag(e) });
    },
    portDown: (e: RPointerEvent, id: string) => {
      e.stopPropagation();
      const [x, y] = c.v.toWorld(e.clientX, e.clientY);
      c.gest.start(e, { kind: "link", from: id, x, y });
    },
    frameDown: (e: RPointerEvent, f: BoardFrame) => {
      if (c.panning || e.button !== 0) return;
      e.stopPropagation();
      c.setPicked({ kind: "frame", id: f.id });
      c.gest.start(e, { kind: "frame", id: f.id, cards: p.items.filter((i) => frameOf(i.at, [f])?.id === f.id).map((i) => i.id), ...drag(e) });
    },
    dblClick: (e: React.MouseEvent) => {
      if (!(e.target instanceof Element)) return;
      const card = e.target.closest<HTMLElement>("[data-card]");
      if (card && !e.target.closest("textarea, input")) p.onOpen(card.dataset.card ?? "");
      if (e.target.closest("[data-card], [data-bar], button")) return;
      e.preventDefault();
      p.onCreate("note", at(e));
    },
  };
}
