// The board as a free canvas, the way a design tool works: put anything anywhere. Pan with
// the wheel, space-drag or H; zoom with ⌘-wheel or pinch; Shift+1 fits it all,
// Shift+2 fits what's selected. Click selects, Shift-click adds, dragging on empty canvas
// draws a box that selects what it touches, ⌘A selects everything. Drag moves the whole
// selection; arrows nudge it (Shift for 10). Backspace deletes. Tools on the bar (and their
// keys) place new cards and sticky notes where you click; double-click empty canvas for a
// comment. Lines between cards are drawn from what the cards point at (wires: a value to the copy
// that names it, a fact to the copy that cites it, copy to the number that counts it); nobody
// draws them by hand. Dragging snaps to other cards' left and top edges, with a 1px guide; hold
// Alt to place freely.
// Cards render as the page renders them (renderCard). The card that's open gets its editor
// right beside it (open), so nothing opens in another place. The page's bar sits bottom
// centre and holds the tools (bar); a lens dims every card it doesn't name (dim).
// Motion: cards glide when they move without your hand (Tidy, Claude's board arriving), new
// ones rise in, deleted ones fade out, and fit and zoom ease instead of snapping. Reduced
// motion turns all of that into plain jumps.

import { tidy as tidyBoard } from "@core/layout.ts";
import { Toolbar } from "@base-ui/react/toolbar";
import { animate, AnimatePresence, motion, MotionConfig, useIsPresent, useReducedMotion, type AnimationPlaybackControls } from "motion/react";
import { MousePointer2, Plus, StickyNote } from "lucide-react";
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type PointerEvent as RPointerEvent, type ReactNode, type Ref } from "react";
import { faceName } from "@core/facename.ts";
import { frameOf as frameAt, type FrameId, type Wire, type WireKind } from "@core/cards.ts";
import { NODE_KINDS, type ArchNode, type BoardFrame, type NodeKind } from "@core/types.ts";
import { FloatPanel, modalOpen, typing } from "@/components/patterns/FloatPanel";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Tooltip } from "@/components/ui/tooltip";
import { cn, plural } from "@/lib/utils";
import { useKeys } from "@/hooks/useKeys";
import { unquote } from "@core/claimtext.ts";

// w: its width on the board, when it isn't the standard card's (a page with its screenshot).
// `pinned`: a person put it there by hand, so Tidy leaves it where it is.
// `frame`: a copy card's frame (its size, for Tidy); `on`: what a comment is on (Tidy keeps it beside it).
type FreeItem = { id: string; label: string; kind: NodeKind; at: [number, number]; w?: number; pinned?: boolean; frame?: FrameId; on?: string };
// The frame a card sits in, by its corner.
const frameOf = (at: [number, number] | undefined, frames: BoardFrame[]): BoardFrame | null => (at ? frameAt({ frames }, at) : null);
type Tool = { t: "move" } | { t: "hand" } | { t: "place"; kind: NodeKind };

type View = { x: number; y: number; k: number };
type Gesture =
  | null
  | { kind: "pan"; sx: number; sy: number; view: View }
  // gx, gy: the snap guide lines showing while you drag, in board coordinates.
  | { kind: "move"; ids: string[]; sx: number; sy: number; dx: number; dy: number; moved: boolean; additive: boolean; id: string; gx: number | null; gy: number | null }
  | { kind: "box"; x0: number; y0: number; x1: number; y1: number; base: string[] }
  // A frame dragged by its name: it carries the cards inside it.
  | { kind: "frame"; id: string; cards: string[]; sx: number; sy: number; dx: number; dy: number; moved: boolean }
  // A frame pulled wider or taller by its corner: what it holds changes with it.
  | { kind: "resize"; id: string; sx: number; sy: number; dw: number; dh: number };

const CARD_W = 260;
// What the page can ask the canvas to do from its bar or its commands.
export type CanvasHandle = { tidy: () => void; fit: () => void; place: (kind: NodeKind) => void; frame: () => void; focus: (id: string) => void; focusFrame: (id: string) => boolean; showFrames: (ids: string[]) => boolean; overview: () => void; zoom: () => number; renameFrame: (id: string) => void };
// What was right-clicked: a card, a frame, or the empty board at a point.
export type ContextTarget = { kind: "card"; id: string } | { kind: "frame"; id: string } | { kind: "board"; at: [number, number] };
// One plain, calm line per kind of wire: a value to the copy that uses it (solid), a fact to what it
// proves (dashed), copy to the number that counts it (dotted). Each starts at a small dot and ends at a
// small arrow, so which way it reads needs no legend; hovering a wire says its kind in a word and rings
// both its cards. A comment hangs off what it's on by a faint line.
const WIRE_STYLE: Record<WireKind, { stroke: string; fill: string; dash?: string; says: string }> = {
  uses: { stroke: "stroke-muted-foreground/45", fill: "fill-muted-foreground/45", says: "uses" },
  proves: { stroke: "stroke-muted-foreground/45", fill: "fill-muted-foreground/45", dash: "5 4", says: "proves" },
  counts: { stroke: "stroke-muted-foreground/55", fill: "fill-muted-foreground/55", dash: "0.5 4", says: "counts" },
};
const wireKey = (w: Wire) => `${w.kind}:${w.from}->${w.to}`;
// Below this zoom the board reads as its frames: each one's totals, and thick arrows between them.
// Below this the board shows each frame as its totals. Low enough that "fit everything" on a
// tidied board with roomy lanes still shows the cards.
const FAR = 0.3;
// Below this zoom a card's own text drops under about 11px, so each card shows just its name and
// its number, drawn at screen size. Fit goes as far out as it needs to show the whole board.
const READABLE = 0.75;
const FIT_MIN = 0.25;
// Room around cards inside a frame, and above it for its name.
const FRAME_PAD = 20;
// The editor beside a card: its width, and the gap to the card.
const EDITOR_W = 384;
const EDITOR_GAP = 14;
// Room the bar takes at the foot when it's just the bar; it grows with what stacks above it.
const BAR_ROOM = 92;
// Tidy's lane width, and how close (on screen) a dragged card's edge must come to snap.
// Lanes far enough apart that a link between them reads as a link, not a seam.
const COL = CARD_W + 128;
const SNAP_PX = 6;
// How long the arrow keys rest before a burst of nudges is sent as one move.
const NUDGE_REST = 250;
// Cards glide on a soft spring; your own drags and nudges follow the hand exactly.
const GLIDE = { type: "spring", stiffness: 260, damping: 30, mass: 0.9 } as const;
const HAND = { duration: 0 } as const;
const wOf = (it: { w?: number } | undefined): number => it?.w ?? CARD_W;
const clampK = (k: number) => Math.min(2, Math.max(0.25, k));
// A card's face zoomed out: a picture (a page's screenshot, a site's share image) or a logo, and
// one line under the name: its number with its recent shape, or what a buyer said.
// Its shape says what kind of thing it is before its name is read: a person is a pill, what someone
// said is a speech bubble, a promise is a bold statement, a page has its picture. Without a picture or
// logo, its kind's icon.
export type CardFace = { image?: string | null; logo?: string | null; line?: string | null; quote?: string | null; spark?: number[] | null; down?: boolean; shape?: "pill" | "bubble" | "statement" | "page" | null; icon?: ComponentType<{ className?: string }> | null; running?: boolean };
// Room between stacked cards, as Tidy leaves it.
const FLOW_GAP = 28;
// A zoomed-out card's face, on screen: wide enough for a short name, tall enough for three lines.
const FACE_W = 168;
const FACE_H = 52;
// Does a card at x share a column with one at x2?
const sameColumn = (x: number, x2: number) => Math.abs(x - x2) < CARD_W;

// Cards that grew (copy under them, a longer name) push the cards under them in the same column
// down, on screen only: stacked cards never overlap, and nothing is written until a card is moved.
// Until the cards are measured, they show where they were put.
export const flow = <T extends { id: string; at: [number, number]; w?: number }>(items: T[], heights: Record<string, number>): T[] => {
  if (!Object.keys(heights).length) return items;
  const placed: { x: number; y: number; h: number; w: number }[] = [];
  const at = new Map<string, number>();
  for (const it of [...items].sort((a, b) => a.at[1] - b.at[1] || a.at[0] - b.at[0])) {
    const h = heights[it.id] ?? 0;
    let y = it.at[1];
    for (let moved = true; moved; ) {
      moved = false;
      for (const p of placed) {
        if (p.x < it.at[0] + wOf(it) && it.at[0] < p.x + p.w && p.y < y + Math.max(h, 1) && y < p.y + p.h + FLOW_GAP) {
          y = p.y + p.h + FLOW_GAP;
          moved = true;
        }
      }
    }
    placed.push({ x: it.at[0], y, h, w: wOf(it) });
    at.set(it.id, y);
  }
  return items.map((it) => (at.get(it.id) === it.at[1] ? it : { ...it, at: [it.at[0], at.get(it.id) ?? it.at[1]] }));
};

// For each card, the board to its right before the next card that sits level with it, and under it
// before the next card in its column: the room a zoomed-out face can grow into.
const roomOf = (items: { id: string; at: [number, number] }[], heights: Record<string, number>): Map<string, { w: number; h: number }> => {
  const out = new Map<string, { w: number; h: number }>();
  for (const a of items) {
    const ah = heights[a.id] ?? 72;
    let w = Infinity;
    let h = Infinity;
    for (const b of items) {
      if (b === a) continue;
      const bh = heights[b.id] ?? 72;
      // Level with it, to its right (a face only grows right and down).
      if (b.at[0] > a.at[0] && b.at[1] < a.at[1] + Math.max(ah, FACE_H * 2) && a.at[1] < b.at[1] + bh) w = Math.min(w, b.at[0] - a.at[0]);
      if (b.at[1] > a.at[1] && sameColumn(a.at[0], b.at[0])) h = Math.min(h, b.at[1] - a.at[1]);
    }
    out.set(a.id, { w, h });
  }
  return out;
};
const lerp = (a: View, b: View, t: number): View => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, k: a.k + (b.k - a.k) * t });

export function FreeCanvas({
  items: stored,
  wires = [],
  selected,
  fitKey,
  focus,
  kinds,
  renderCard,
  onSelect,
  onMove,
  onCreate,
  onDelete,
  onOpen,
  onTap,
  frames = [],
  onFrames,
  onTidy,
  pins = {},
  onPin,
  ghosts = null,
  claude = null,
  frameSummary,
  figureOf,
  faceOf,
  flags = {},
  compactCorner,
  touched = {},
  hoverBar,
  flashes = {},
  selectionBar,
  onContext,
  onZoomChange,
  open = null,
  dim = null,
  handle,
  bar,
  faces = true,
  editable = true,
  fitTop = 96,
  frameExtra,
  frameNote,
  onView,
  start = null,
}: {
  items: FreeItem[];
  // The lines the board draws, from what the cards point at (core/cards.ts wiresOf).
  wires?: Wire[];
  selected: string[];
  // Changing it fits the view again (another product).
  fitKey: string;
  // A card to centre when the board opens (a link to it).
  focus: { id: string } | null;
  // What the card tool can place, with its name.
  kinds: { kind: NodeKind; label: string }[];
  renderCard: (id: string) => ReactNode;
  onSelect: (ids: string[]) => void;
  onMove: (to: Record<string, [number, number]>) => void;
  onCreate: (kind: NodeKind, at: [number, number]) => void;
  onDelete: (ids: string[]) => void;
  // Double-click on a card: edit it in place (a note) or open it.
  onOpen: (id: string) => void;
  // A plain click on a card (not a drag, not with Shift): where a board of widgets opens the card's detail.
  onTap?: (id: string) => void;
  // The frames you've drawn, and a change to them: with the cards that move along, so it saves as one edit.
  frames?: BoardFrame[];
  onFrames?: (frames: BoardFrame[], moves: Record<string, [number, number]>) => void;
  // Tidy as one step to undo: where every card went, and the frames it grew. Cards it moves stay unpinned.
  onTidy?: (frames: BoardFrame[], moves: Record<string, [number, number]>) => void;
  // What waits on you, pinned to the card it's about: how many, and what a pin opens.
  pins?: Record<string, number>;
  onPin?: (id: string) => void;
  // Claude's cards waiting for your keep: drawn faded until you keep them.
  ghosts?: Set<string> | null;
  // Claude at work, as a cursor: on the cards it's working on, or the middle of the view.
  claude?: { on: string[]; label: string; color?: string } | null;
  // A card's number ("41 sign-ups"), shown under its name when zoomed out too far to read the card.
  figureOf?: (id: string) => string | null;
  // A frame's totals for the zoomed-out view ("412 visits · 3 sign-ups").
  frameSummary?: (cardIds: string[]) => string;
  // What a card shows of itself when zoomed out past reading: its picture or logo, its number
  // and line, or the buyer's words. Without it the face is the name and figureOf.
  faceOf?: (id: string) => CardFace | null;
  // What's wrong with a card, pinned to its corner: a red or amber dot with its words on hover.
  flags?: Record<string, { level: "fail" | "warn"; text: string }>;
  // What sits in a card's corner when it's zoomed out to its compact face (the card itself draws it otherwise).
  compactCorner?: (id: string) => ReactNode;
  // Cards an agent touched a moment ago, in that agent's colour.
  touched?: Record<string, { who: string; color: string }>;
  // The one or two things to do with a card, floated over it while the pointer is on it.
  hoverBar?: (id: string) => ReactNode;
  // A number that just rose on a card, shown floating up off it ("+3 visits"); a dot also runs
  // in along the links that lead to it, so you see which way the result came.
  flashes?: Record<string, string>;
  // The bar that floats over what's selected: its actions, drawn at screen size above the selection.
  selectionBar?: (ids: string[]) => ReactNode;
  // A right-click, with what was under the pointer and where, in window coordinates.
  onContext?: (target: ContextTarget, x: number, y: number) => void;
  // Zoom moved past the overview line (frames as their totals), for the page's hint.
  onZoomChange?: (k: number) => void;
  // The open editor: beside its card, or docked at the top right when it belongs to no card.
  // label names it for screen readers.
  open?: { card: string | null; label: string; content: ReactNode } | null;
  // A lens: only these cards stay bright.
  dim?: Set<string> | null;
  handle?: Ref<CanvasHandle>;
  // The page's bar, given the tools to put in it.
  bar?: (tools: ReactNode) => ReactNode;
  // false: cards keep their own face at every zoom (a canvas of pages, read zoomed out).
  faces?: boolean;
  // false: a canvas of things that already exist (pages, rivals): arrange and select them, but
  // nothing is placed, linked or tidied here.
  editable?: boolean;
  // Room fit leaves at the top for what floats there.
  fitTop?: number;
  // What a frame shows inside itself beyond its name (a race's arms and verdict), in board units.
  // `ls`: how much to scale a label so it reads at screen size at this zoom.
  frameExtra?: (f: BoardFrame, ls: number) => ReactNode;
  // A line after a frame's name: a kind of customer's visits and sign-ups, or the day it was cut.
  frameNote?: (f: BoardFrame) => string | null;
  // The part of the board in view, in board units, as it changes (get_view reads it).
  onView?: (v: { x: number; y: number; w: number; h: number; zoom: number }) => void;
  // Open at this view (board units and zoom) instead of fitting: a picture of someone's view.
  start?: { x: number; y: number; zoom: number } | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ x: 40, y: 40, k: 1 });
  const reduce = useReducedMotion();
  // The view eases to where fit and zoom send it; any hand on the canvas stops that at once.
  const viewNow = useRef(view);
  useLayoutEffect(() => {
    viewNow.current = view;
  });
  useEffect(() => {
    const el = box.current;
    if (!onView || !el?.clientWidth) return;
    onView({ x: -view.x / view.k, y: -view.y / view.k, w: el.clientWidth / view.k, h: el.clientHeight / view.k, zoom: view.k });
  }, [view, onView]);
  const flight = useRef<AnimationPlaybackControls | null>(null);
  const stopView = () => {
    flight.current?.stop();
    flight.current = null;
  };
  // Where the view is heading: quick zoom presses step on from there, not from mid-ease.
  const heading = useRef<View | null>(null);
  const goTo = useCallback(
    (to: View, instant = false) => {
      flight.current?.stop();
      heading.current = to;
      if (instant || reduce) return setView(to);
      const from = viewNow.current;
      flight.current = animate(0, 1, { duration: 0.38, ease: [0.2, 0.8, 0.2, 1], onUpdate: (t) => setView(lerp(from, to, t)) });
    },
    [reduce],
  );
  const [tool, setTool] = useState<Tool>({ t: "move" });
  const [space, setSpace] = useState(false);
  const [g, setG] = useState<Gesture>(null);
  // The frame picked by its name (Backspace removes it, its cards stay), and the one being renamed.
  const [pickedFrame, setPickedFrame] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  // Arrow nudges, as where each nudged card is going. Every keypress adds to the newest
  // position here, not to a render that may lag behind, so no step is lost. A burst is sent
  // as one move once the keys rest, so it undoes in one go; the cards show here until the
  // board catches up.
  const [nudge, setNudge] = useState<ReadonlyMap<string, [number, number]> | null>(null);
  const nudging = useRef<{ to: Map<string, [number, number]>; unsent: boolean; timer: number } | null>(null);
  const [heights, setHeights] = useState<Record<string, number>>({});
  // Where each card shows: where it was put, pushed down past any card above it that grew.
  const items = useMemo(() => flow(stored, heights), [stored, heights]);
  // Zoomed out, how much room each card's name has on the board before the next card over or under.
  // A zoomed-out face also stays inside its section's frame, so the lanes stay readable as lanes.
  const room = useMemo(() => {
    const out = roomOf(items, heights);
    for (const it of items) {
      const f = frameOf(it.at, frames);
      const r = out.get(it.id);
      if (f && r) r.w = Math.min(r.w, f.at[0] + f.size[0] - it.at[0] - FRAME_PAD / 2);
    }
    return out;
  }, [items, heights, frames]);
  // The card under the pointer: its wires come forward and its hover bar shows.
  const [pointerOn, setPointerOn] = useState<string | null>(null);
  // The wire under the pointer: it comes forward, says its kind, and rings the cards at both ends.
  const [wireOn, setWireOn] = useState<string | null>(null);
  const leaving = useRef<number | null>(null);
  const enterCard = (id: string) => {
    if (leaving.current) window.clearTimeout(leaving.current);
    setPointerOn(id);
  };
  // A short grace, so the pointer can travel from the card up to its hover bar.
  const leaveCard = () => {
    if (leaving.current) window.clearTimeout(leaving.current);
    leaving.current = window.setTimeout(() => setPointerOn(null), 140);
  };
  const dragged = useRef(false);
  const [size, setSize] = useState({ w: 0, h: 0 });
  // The selection bar's own width, so it can stay inside the visible canvas.
  const [barW, setBarW] = useState(0);
  const measureBar = useCallback((el: HTMLDivElement | null) => {
    if (el && el.offsetWidth !== barW) setBarW(el.offsetWidth);
  }, [barW]);
  const barBox = useRef<HTMLDivElement>(null);
  const [barRoom, setBarRoom] = useState(BAR_ROOM);
  useEffect(() => {
    const el = box.current;
    const b = barBox.current;
    if (!el || !b) return;
    // The editor stops above the bar and whatever is stacked on it (Claude's line, the queue).
    const ro = new ResizeObserver(() => {
      setSize({ w: el.clientWidth, h: el.clientHeight });
      setBarRoom(Math.max(BAR_ROOM, b.offsetHeight + 28));
    });
    ro.observe(el);
    ro.observe(b);
    return () => ro.disconnect();
  }, []);
  const sel = new Set(selected);

  // Each card's height, for links and box selection.
  const measure = useCallback(() => {
    const el = box.current;
    if (!el) return;
    const next: Record<string, number> = {};
    for (const c of el.querySelectorAll<HTMLElement>("[data-card]")) next[c.dataset.card ?? ""] = c.offsetHeight;
    setHeights((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
  }, []);
  useLayoutEffect(measure);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(measure);
    for (const c of el.querySelectorAll("[data-card]")) ro.observe(c);
    return () => ro.disconnect();
  });

  // Where a card is now, with any drag or nudge in progress applied.
  const offset = (id: string): [number, number] => (g?.kind === "move" && g.moved && g.ids.includes(id) ? [g.dx, g.dy] : g?.kind === "frame" && g.moved && g.cards.includes(id) ? [g.dx, g.dy] : [0, 0]);
  const rect = (it: FreeItem) => {
    const [dx, dy] = offset(it.id);
    const [x, y] = nudge?.get(it.id) ?? it.at;
    return { x: x + dx, y: y + dy, w: wOf(it), h: heights[it.id] ?? 72 };
  };

  // Fit a set of cards in view, never zooming past 100%.
  const fitTo = useCallback(
    (list: FreeItem[], instant = false, at: { x: number; y: number; zoom: number } | null = null) => {
      const el = box.current;
      if (!el || !list.length) return;
      // A given view (a picture of someone's) instead of everything.
      if (at) return goTo({ k: at.zoom, x: -at.x * at.zoom, y: -at.y * at.zoom }, instant);
      const xs = list.map((i) => i.at[0]);
      const ys = list.map((i) => i.at[1]);
      const x0 = Math.min(...xs);
      const y0 = Math.min(...ys);
      const x1 = Math.max(...list.map((i) => i.at[0] + wOf(i)));
      const y1 = Math.max(...list.map((i) => i.at[1] + (heights[i.id] ?? 120)));
      const w = el.clientWidth;
      // Room above for what floats at the top, and below for the bar and what stacks on it.
      const top = fitTop;
      const room = el.clientHeight - top - barRoom;
      // Small enough to see everything; below READABLE the cards switch to their name and number.
      // With frames drawn, never so far out that the frames turn into their totals: a long lane
      // runs past the foot of the view and scrolls instead (the overview stays a choice, ⌘ −).
      const floor = frames.length ? FAR + 0.03 : FIT_MIN;
      const k = clampK(Math.max(floor, Math.min(1, (w - 96) / (x1 - x0), room / (y1 - y0))));
      goTo({ k, x: Math.max(24, (w - (x1 - x0) * k) / 2) - x0 * k, y: top + Math.max(0, (room - (y1 - y0) * k) / 2) - y0 * k }, instant);
    },
    [heights, goTo, barRoom, fitTop, frames.length],
  );
  // Tidy (core/layout.ts): each frame's cards packed inside it by their real size, the cards outside
  // every frame packed to the right. A card a person placed by hand stays where they put it.
  const tidy = () => {
    // Only cards: a board widget keeps the place it has.
    const board = { nodes: items.filter((it) => (NODE_KINDS as readonly string[]).includes(it.kind)).map((it): ArchNode => ({ id: it.id, kind: it.kind, label: "", at: it.at, ...(it.frame ? { frame: it.frame } : {}), ...(it.on ? { on: it.on } : {}) })), frames };
    const { at, frames: grown } = tidyBoard(board, new Set(items.filter((it) => it.pinned).map((it) => it.id)));
    // Then the whole board in view, once it has drawn where it now sits.
    const placed = items.map((it) => ({ ...it, at: at[it.id] ?? it.at }));
    requestAnimationFrame(() => requestAnimationFrame(() => fitTo(placed)));
    if (onTidy) return onTidy(grown, at);
    if (!onFrames || JSON.stringify(grown) === JSON.stringify(frames)) return onMove(at);
    onFrames(grown, at);
  };

  // Frame what's selected: a new frame around it, named so you can rename it.
  // When the selected cards are spread out with other cards between them, the frame would take those in
  // too: the selected cards are gathered into a new frame of their own, right of the board, instead.
  const frameSelection = () => {
    const list = items.filter((i) => sel.has(i.id));
    if (!list.length || !onFrames) return;
    const rs = list.map(rect);
    let x0 = Math.min(...rs.map((r) => r.x)) - FRAME_PAD;
    let y0 = Math.min(...rs.map((r) => r.y)) - FRAME_PAD;
    let x1 = Math.max(...rs.map((r) => r.x + r.w)) + FRAME_PAD;
    let y1 = Math.max(...rs.map((r) => r.y + r.h)) + FRAME_PAD;
    const others = items.filter((i) => !sel.has(i.id)).map(rect);
    const moves: Record<string, [number, number]> = {};
    if (others.some((r) => r.x < x1 && r.x + r.w > x0 && r.y < y1 && r.y + r.h > y0)) {
      const gap = 28;
      const right = Math.max(...items.map((i) => rect(i)).map((r) => r.x + r.w), ...frames.map((f) => f.at[0] + f.size[0]));
      x0 = Math.round(right + 120);
      y0 = Math.round(Math.min(...rs.map((r) => r.y)) - FRAME_PAD);
      const across = Math.min(3, list.length);
      let x = x0 + FRAME_PAD;
      let y = y0 + FRAME_PAD;
      let rowH = 0;
      x1 = x;
      list.forEach((it, i) => {
        const r = rect(it);
        if (i > 0 && i % across === 0) {
          x = x0 + FRAME_PAD;
          y += rowH + gap;
          rowH = 0;
        }
        moves[it.id] = [Math.round(x), Math.round(y)];
        x += r.w + gap;
        x1 = Math.max(x1, x - gap);
        rowH = Math.max(rowH, r.h);
      });
      x1 += FRAME_PAD;
      y1 = y + rowH + FRAME_PAD;
    }
    let n = frames.length + 1;
    while (frames.some((f) => f.id === `frame-${n}`)) n++;
    const id = `frame-${n}`;
    onFrames([...frames, { id, label: `Frame ${n}`, at: [Math.round(x0), Math.round(y0)], size: [Math.round(x1 - x0), Math.round(y1 - y0)] }], moves);
    setRenaming(id);
    // Gathered somewhere new: follow them there once the frame is on the board.
    if (Object.keys(moves).length) setFollow(id);
  };

  // Bring one card to the middle at full size (the catch-up pass walks the board this way).
  const focusCard = (id: string) => {
    const el = box.current;
    const it = items.find((i) => i.id === id);
    if (!el || !it) return;
    goTo({ k: 1, x: el.clientWidth / 2 - it.at[0] - wOf(it) / 2, y: el.clientHeight / 2.6 - it.at[1] });
  };
  // A frame to bring into view as soon as it's on the board (cards just gathered into it).
  const [follow, setFollow] = useState<string | null>(null);
  useEffect(() => {
    if (!follow) return;
    const f = frames.find((x) => x.id === follow);
    const el = box.current;
    if (!f || !el) return;
    const room = el.clientHeight - fitTop - barRoom;
    const k = clampK(Math.min(1, (el.clientWidth - 160) / f.size[0], (room - 60) / (f.size[1] + 40)));
    goTo({ k, x: (el.clientWidth - f.size[0] * k) / 2 - f.at[0] * k, y: fitTop + Math.max(30, (room - f.size[1] * k) / 2) - f.at[1] * k });
    setFollow(null);
  }, [follow, frames, fitTop, barRoom, goTo]);
  // Bring a frame into the middle of the view, as big as fits (never past 100%), and select it. False
  // when the frame isn't on the board yet (a fork that's still landing).
  const focusFrame = (id: string): boolean => {
    const el = box.current;
    const f = frames.find((x) => x.id === id);
    if (!el || !f) return false;
    const room = el.clientHeight - fitTop - barRoom;
    const k = clampK(Math.min(1, (el.clientWidth - 160) / f.size[0], (room - 60) / (f.size[1] + 40)));
    goTo({ k, x: (el.clientWidth - f.size[0] * k) / 2 - f.at[0] * k, y: fitTop + Math.max(30, (room - f.size[1] * k) / 2) - f.at[1] * k });
    setPickedFrame(id);
    return true;
  };
  // Bring a few frames into view together, as big as fits (never past 100%), selecting none. False when
  // none of them is on the board yet.
  const showFrames = (ids: string[]): boolean => {
    const el = box.current;
    const fs = frames.filter((x) => ids.includes(x.id));
    if (!el || !fs.length) return false;
    const x0 = Math.min(...fs.map((f) => f.at[0]));
    const y0 = Math.min(...fs.map((f) => f.at[1]));
    const x1 = Math.max(...fs.map((f) => f.at[0] + f.size[0]));
    const y1 = Math.max(...fs.map((f) => f.at[1] + f.size[1]));
    const room = el.clientHeight - fitTop - barRoom;
    // Never so far out that the cards switch to their compact faces: reading them is the point.
    const k = clampK(Math.max(READABLE, Math.min(1, (el.clientWidth - 120) / (x1 - x0), (room - 60) / (y1 - y0 + 40))));
    goTo({ k, x: Math.max(60, (el.clientWidth - (x1 - x0) * k) / 2) - x0 * k, y: fitTop + Math.max(30, (room - (y1 - y0) * k) / 2) - y0 * k });
    return true;
  };
  // The overview: zoomed out far enough that each frame reads as its totals.
  const overview = () => {
    const el = box.current;
    if (!el) return;
    const xs = frames.length ? frames.flatMap((f) => [f.at[0], f.at[0] + f.size[0]]) : items.flatMap((i) => [i.at[0], i.at[0] + wOf(i)]);
    const ys = frames.length ? frames.flatMap((f) => [f.at[1], f.at[1] + f.size[1]]) : items.flatMap((i) => [i.at[1], i.at[1] + 120]);
    if (!xs.length) return;
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const k = clampK(Math.min(FAR - 0.05, (el.clientWidth - 96) / (x1 - x0), (el.clientHeight - 200) / (y1 - y0)));
    goTo({ k, x: (el.clientWidth - (x1 - x0) * k) / 2 - x0 * k, y: Math.max(80, (el.clientHeight - (y1 - y0) * k) / 2) - y0 * k });
  };
  useImperativeHandle(handle, () => ({ tidy, fit: () => fitTo(items), place: (kind) => setTool({ t: "place", kind }), frame: frameSelection, focus: focusCard, focusFrame, showFrames, overview, zoom: () => viewNow.current.k, renameFrame: (id) => setRenaming(id) }));
  const lastK = useRef(view.k);
  useEffect(() => {
    if ((lastK.current < FAR) !== (view.k < FAR)) onZoomChange?.(view.k);
    lastK.current = view.k;
  }, [view.k, onZoomChange]);

  // Opening a card brings it, and the editor beside it, into view.
  const openCard = open?.card ? items.find((i) => i.id === open.card) : undefined;
  const openId = openCard?.id ?? null;
  // Only when another card opens; moving the view after that is yours.
  const itemsNow = useRef(items);
  useLayoutEffect(() => {
    itemsNow.current = items;
  });
  useEffect(() => {
    const el = box.current;
    if (!openId || !el) return;
    const it = itemsNow.current.find((i) => i.id === openId);
    if (!it) return;
    const v = viewNow.current;
    const sx = v.x + it.at[0] * v.k;
    const sy = v.y + it.at[1] * v.k;
    const right = sx + wOf(it) * v.k + EDITOR_GAP + EDITOR_W <= el.clientWidth - 16;
    const left = sx - EDITOR_GAP - EDITOR_W >= 16;
    let x = v.x;
    let y = v.y;
    if (!right && !left) x += el.clientWidth - 16 - EDITOR_W - EDITOR_GAP - wOf(it) * v.k - sx;
    if (sx < 16) x += 16 - sx;
    if (sy < 96 || sy > el.clientHeight - 200) y += el.clientHeight / 3 - sy;
    if (x !== v.x || y !== v.y) goTo({ ...v, x, y });
  }, [openId, goTo]);

  // Opening a board fits it all in view, or, from a link to one card, centres that card.
  const fitted = useRef("");
  useLayoutEffect(() => {
    const el = box.current;
    if (fitted.current === fitKey || !items.length || !el?.clientWidth) return;
    fitted.current = fitKey;
    const it = focus ? items.find((i) => i.id === focus.id) : undefined;
    if (it) goTo({ k: 1, x: el.clientWidth / 2 - it.at[0] - wOf(it) / 2, y: el.clientHeight / 3 - it.at[1] }, true);
    else fitTo(items, true, start);
  }, [fitKey, items, focus, fitTo, goTo, start]);

  // Cards that move without your hand (Tidy, Claude's board) glide; their links fade out for
  // the trip and come back where the cards land. hand: the cards your last drag or nudge moved.
  const [hand, setHand] = useState<ReadonlySet<string>>(() => new Set());
  const where = items.map((i) => `${i.id}@${i.at[0]},${i.at[1]}`).join("|");
  // Where the board put the cards, before any card that grew pushed others down: only a move
  // the board made ends a burst of nudges, never a card changing height.
  const put = stored.map((i) => `${i.id}@${i.at[0]},${i.at[1]}`).join("|");
  const [track, setTrack] = useState(() => ({ where, at: new Map(items.map((i) => [i.id, `${i.at[0]},${i.at[1]}`])), glides: 0 }));
  if (where !== track.where) {
    const at = new Map(items.map((i) => [i.id, `${i.at[0]},${i.at[1]}`]));
    const glide = !reduce && [...at].some(([id, p]) => track.at.has(id) && track.at.get(id) !== p && !hand.has(id));
    setTrack({ where, at, glides: track.glides + (glide ? 1 : 0) });
    if (hand.size) setHand(new Set());
  }
  const [landed, setLanded] = useState(0);
  const gliding = track.glides !== landed;
  useEffect(() => {
    if (!gliding) return;
    const t = setTimeout(() => setLanded(track.glides), 480);
    return () => clearTimeout(t);
  }, [gliding, track.glides]);


  // Send the nudges waiting, as one move.
  const sendNudges = () => {
    const n = nudging.current;
    if (!n?.unsent) return;
    window.clearTimeout(n.timer);
    n.unsent = false;
    setHand(new Set(n.to.keys()));
    onMove(Object.fromEntries(n.to));
  };
  const nudgeBy = (ids: string[], dx: number, dy: number) => {
    const n = nudging.current ?? { to: new Map<string, [number, number]>(), unsent: false, timer: 0 };
    nudging.current = n;
    for (const id of ids) {
      const it = itemsNow.current.find((i) => i.id === id);
      const [x, y] = n.to.get(id) ?? it?.at ?? [0, 0];
      if (it) n.to.set(id, [x + dx, y + dy]);
    }
    n.unsent = true;
    window.clearTimeout(n.timer);
    n.timer = window.setTimeout(sendNudges, NUDGE_REST);
    setNudge(new Map(n.to));
  };
  // Once a burst is sent, the board's own positions take over as soon as they arrive (or
  // whatever the server kept, if it refused the move).
  useEffect(() => {
    const n = nudging.current;
    if (!n || n.unsent) return;
    nudging.current = null;
    setNudge(null);
  }, [put]);
  // Leaving the board sends what's waiting.
  const sendNow = useRef(sendNudges);
  useLayoutEffect(() => {
    sendNow.current = sendNudges;
  });
  useEffect(() => () => sendNow.current(), []);

  // Wheel pans; pinch or ⌘/ctrl-wheel zooms around the pointer.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest("[data-scroll]")) return;
      e.preventDefault();
      stopView();
      const r = el.getBoundingClientRect();
      heading.current = null;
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

  // Zoom around the middle of the window, easing there.
  const zoomTo = (target: number) => {
    const el = box.current;
    if (!el) return;
    const px = el.clientWidth / 2;
    const py = el.clientHeight / 2;
    const v = flight.current ? viewNow.current : view;
    const k = clampK(target);
    goTo({ k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k });
  };
  // From where the view is going, even mid-ease: quick presses each step further, not the same step again.
  const zoomBy = (f: number) => zoomTo((heading.current ?? view).k * f);

  const toWorld = (cx: number, cy: number): [number, number] => {
    const r = box.current?.getBoundingClientRect();
    return [(cx - (r?.left ?? 0) - view.x) / view.k, (cy - (r?.top ?? 0) - view.y) / view.k];
  };

  // Keys, as in a design tool. Ignored while typing or while a dialog is open.
  useKeys(
    (e: KeyboardEvent) => {
      if (typing(e.target) || modalOpen()) return;
      // Anything but another nudge (an undo, a delete) acts on the board with the nudges in.
      if (!e.key.startsWith("Arrow")) sendNudges();
      const k = e.key.toLowerCase();
      const mod = e.metaKey || e.ctrlKey;
      if (e.key === " " && !space) {
        e.preventDefault();
        setSpace(true);
      } else if (mod && k === "a") {
        e.preventDefault();
        onSelect(items.map((i) => i.id));
      } else if (mod && (k === "=" || k === "+")) {
        e.preventDefault();
        zoomBy(1.2);
      } else if (mod && k === "-") {
        e.preventDefault();
        zoomBy(1 / 1.2);
      } else if (mod) return;
      else if (e.shiftKey && e.code === "Digit1") fitTo(items);
      else if (e.shiftKey && e.code === "Digit2") fitTo(items.filter((i) => sel.has(i.id)));
      else if (k === "v") setTool({ t: "move" });
      else if (k === "h") setTool({ t: "hand" });
      else if (k === "n" && editable) setTool({ t: "place", kind: "note" });
      else if (k === "c" && editable) setTool({ t: "place", kind: kinds[0]?.kind ?? "note" });
      else if (k === "f" && selected.length && onFrames) {
        e.preventDefault();
        frameSelection();
      } else if ((e.key === "Backspace" || e.key === "Delete") && pickedFrame && onFrames) {
        e.preventDefault();
        onFrames(frames.filter((f) => f.id !== pickedFrame), {});
        setPickedFrame(null);
      }
      else if ((e.key === "Backspace" || e.key === "Delete") && selected.length) {
        e.preventDefault();
        onDelete(selected);
      } else if (e.altKey && e.key.startsWith("Arrow") && items.length) {
        // Alt+arrow: to the nearest card that way, from the selection (or the middle of the view).
        e.preventDefault();
        const from = items.find((i) => i.id === selected[0]);
        const el = box.current;
        const ox = from ? from.at[0] + wOf(from) / 2 : el ? (el.clientWidth / 2 - view.x) / view.k : 0;
        const oy = from ? from.at[1] + 30 : el ? (el.clientHeight / 2 - view.y) / view.k : 0;
        const [ux, uy] = e.key === "ArrowLeft" ? [-1, 0] : e.key === "ArrowRight" ? [1, 0] : e.key === "ArrowUp" ? [0, -1] : [0, 1];
        let best: FreeItem | null = null;
        let score = Infinity;
        for (const it of items) {
          if (it.id === from?.id) continue;
          const dx = it.at[0] + wOf(it) / 2 - ox;
          const dy = it.at[1] + 30 - oy;
          const along = dx * ux + dy * uy;
          if (along <= 4) continue;
          const across = Math.abs(dx * uy - dy * ux);
          const s2 = along + across * 2.5;
          if (s2 < score) {
            score = s2;
            best = it;
          }
        }
        if (best) {
          onSelect([best.id]);
          const sx = view.x + best.at[0] * view.k;
          const sy = view.y + best.at[1] * view.k;
          if (el && (sx < 40 || sy < 60 || sx > el.clientWidth - 300 || sy > el.clientHeight - 200)) focusCard(best.id);
        }
      } else if (e.key.startsWith("Arrow") && selected.length) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const [dx, dy] = e.key === "ArrowLeft" ? [-step, 0] : e.key === "ArrowRight" ? [step, 0] : e.key === "ArrowUp" ? [0, -step] : [0, step];
        nudgeBy(selected, dx, dy);
      } else if (e.key === "Escape") {
        setTool({ t: "move" });
      }
    },
    { up: (e) => e.key === " " && setSpace(false) },
  );

  const panning = tool.t === "hand" || space;

  const onBgDown = (e: RPointerEvent) => {
    // Menus opened from a card render in a portal: React still bubbles their events here.
    if (!box.current?.contains(e.target as Node)) return;
    if (e.button === 1 || (e.button === 0 && panning)) {
      stopView();
      box.current.setPointerCapture(e.pointerId);
      setG({ kind: "pan", sx: e.clientX, sy: e.clientY, view });
      return;
    }
    if (e.button !== 0 || (e.target as HTMLElement).closest("button, a, input, textarea, [data-card], [data-bar]")) return;
    setPickedFrame(null);
    const [x, y] = toWorld(e.clientX, e.clientY);
    if (tool.t === "place") {
      // Keep the browser from moving focus on this press, so a new note's text box keeps it.
      e.preventDefault();
      onCreate(tool.kind, [Math.round(x), Math.round(y)]);
      setTool({ t: "move" });
      return;
    }
    box.current.setPointerCapture(e.pointerId);
    setG({ kind: "box", x0: x, y0: y, x1: x, y1: y, base: e.shiftKey ? selected : [] });
  };

  const onCardDown = (e: RPointerEvent, id: string) => {
    if (panning) return;
    const btn = (e.target as HTMLElement).closest("button, a, input, textarea");
    if (e.button !== 0 || (btn && btn !== e.currentTarget.querySelector("button"))) return;
    e.stopPropagation();
    // Dragging an unselected card moves just it; a selected one moves the whole selection.
    const ids = sel.has(id) ? selected : [id];
    setG({ kind: "move", ids, id, sx: e.clientX, sy: e.clientY, dx: 0, dy: 0, moved: false, additive: e.shiftKey, gx: null, gy: null });
  };

  const onMovePtr = (e: RPointerEvent) => {
    if (!g) return;
    // No button held means the press ended somewhere we didn't hear it: nothing drags without one.
    if (e.buttons === 0) {
      setG(null);
      return;
    }
    if (g.kind === "pan") {
      heading.current = null;
      setView({ ...g.view, x: g.view.x + e.clientX - g.sx, y: g.view.y + e.clientY - g.sy });
    }
    else if (g.kind === "move") {
      let dx = (e.clientX - g.sx) / view.k;
      let dy = (e.clientY - g.sy) / view.k;
      const moved = g.moved || Math.abs(dx) + Math.abs(dy) > 4 / view.k;
      if (moved && !g.moved) box.current?.setPointerCapture(e.pointerId);
      // Snap the card under the pointer to the nearest edge or lane in reach (Alt: no snapping).
      let gx: number | null = null;
      let gy: number | null = null;
      const lead = items.find((i) => i.id === g.id);
      if (moved && lead && !e.altKey) {
        const reach = SNAP_PX / view.k;
        const still = items.filter((i) => !g.ids.includes(i.id));
        const xs = still.map((i) => i.at[0]);
        const ys = still.map((i) => i.at[1]);
        const near = (want: number, list: number[]) => list.reduce<number | null>((best, v) => (Math.abs(v - want) <= reach && (best === null || Math.abs(v - want) < Math.abs(best - want)) ? v : best), null);
        const sx = near(lead.at[0] + dx, xs);
        const sy = near(lead.at[1] + dy, ys);
        if (sx !== null) {
          dx = sx - lead.at[0];
          gx = sx;
        }
        if (sy !== null) {
          dy = sy - lead.at[1];
          gy = sy;
        }
      }
      setG({ ...g, dx, dy, moved, gx, gy });
    } else if (g.kind === "resize") {
      box.current?.setPointerCapture(e.pointerId);
      setG({ ...g, dw: (e.clientX - g.sx) / view.k, dh: (e.clientY - g.sy) / view.k });
    } else if (g.kind === "frame") {
      const dx = (e.clientX - g.sx) / view.k;
      const dy = (e.clientY - g.sy) / view.k;
      const moved = g.moved || Math.abs(dx) + Math.abs(dy) > 4 / view.k;
      if (moved && !g.moved) box.current?.setPointerCapture(e.pointerId);
      setG({ ...g, dx, dy, moved });
    } else if (g.kind === "box") {
      const [x, y] = toWorld(e.clientX, e.clientY);
      setG({ ...g, x1: x, y1: y });
    }
  };

  const onUp = () => {
    if (g?.kind === "resize" && onFrames && (Math.abs(g.dw) > 2 || Math.abs(g.dh) > 2))
      onFrames(frames.map((f) => (f.id === g.id ? { ...f, size: [Math.max(200, Math.round(f.size[0] + g.dw)), Math.max(160, Math.round(f.size[1] + g.dh))] } : f)), {});
    if (g?.kind === "frame" && g.moved && onFrames) {
      const dx = Math.round(g.dx);
      const dy = Math.round(g.dy);
      onFrames(
        frames.map((f) => (f.id === g.id ? { ...f, at: [f.at[0] + dx, f.at[1] + dy] } : f)),
        Object.fromEntries(items.filter((i) => g.cards.includes(i.id)).map((i) => [i.id, [i.at[0] + dx, i.at[1] + dy] as [number, number]])),
      );
    }
    if (g?.kind === "move") {
      if (g.moved) {
        dragged.current = true;
        setTimeout(() => (dragged.current = false), 0);
        setHand(new Set(g.ids));
        onMove(Object.fromEntries(items.filter((i) => g.ids.includes(i.id)).map((i) => [i.id, [Math.round(i.at[0] + g.dx), Math.round(i.at[1] + g.dy)] as [number, number]])));
        if (!sel.has(g.id)) onSelect([g.id]);
      } else if (g.additive) onSelect(sel.has(g.id) ? selected.filter((x) => x !== g.id) : [...selected, g.id]);
      else {
        onSelect([g.id]);
        onTap?.(g.id);
      }
    }
    if (g?.kind === "box") {
      const [x0, x1] = [Math.min(g.x0, g.x1), Math.max(g.x0, g.x1)];
      const [y0, y1] = [Math.min(g.y0, g.y1), Math.max(g.y0, g.y1)];
      // A click on empty canvas clears the selection; a box selects what it touches.
      if (x1 - x0 < 3 && y1 - y0 < 3) onSelect(g.base);
      else {
        const hit = items.filter((i) => {
          const r = rect(i);
          return r.x < x1 && r.x + r.w > x0 && r.y < y1 && r.y + r.h > y0;
        });
        onSelect([...new Set([...g.base, ...hit.map((i) => i.id)])]);
      }
    }
    setG(null);
  };

  // Wires leave a card's right edge and enter the next one's left edge; backwards ones arc over.
  const byId = new Map(items.map((i) => [i.id, i]));
  type WirePath = { d: string; mx: number; my: number; a: [number, number]; b: [number, number]; dir: "left" | "right" | "down" };
  const path = (e: { from: string; to: string }): WirePath | null => {
    const ai = byId.get(e.from);
    const bi = byId.get(e.to);
    if (!ai || !bi) return null;
    const a = rect(ai);
    const b = rect(bi);
    const ay = a.y + Math.min(28, a.h / 2);
    const by = b.y + Math.min(28, b.h / 2);
    // Two cards in the same lane: the link bows out to the right of them, never through the stack.
    if (Math.abs(b.x - a.x) < a.w) {
      const sx = Math.max(a.x, b.x) + a.w;
      const out = 28 + Math.min(40, Math.abs(by - ay) / 8);
      return { d: `M${a.x + a.w},${ay} C${sx + out},${ay} ${sx + out},${by} ${b.x + b.w},${by}`, mx: sx + out * 0.75, my: (ay + by) / 2, a: [a.x + a.w, ay], b: [b.x + b.w, by], dir: "left" };
    }
    if (b.x >= a.x + a.w) {
      const sx = a.x + a.w;
      const dx = Math.max(40, (b.x - sx) / 2);
      return { d: `M${sx},${ay} C${sx + dx},${ay} ${b.x - dx},${by} ${b.x},${by}`, mx: (sx + b.x) / 2, my: (ay + by) / 2, a: [sx, ay], b: [b.x, by], dir: "right" };
    }
    const sx = a.x + a.w / 2;
    const tx = b.x + b.w / 2;
    const top = Math.min(a.y, b.y) - 48;
    return { d: `M${sx},${a.y} C${sx},${top} ${tx},${top} ${tx},${b.y}`, mx: (sx + tx) / 2, my: top + 12, a: [sx, a.y], b: [tx, b.y], dir: "down" };
  };
  const marquee = g?.kind === "box" ? { x: Math.min(g.x0, g.x1), y: Math.min(g.y0, g.y1), w: Math.abs(g.x1 - g.x0), h: Math.abs(g.y1 - g.y0) } : null;
  const toolKind = tool.t === "place" ? tool.kind : null;

  // The tools: select, place a card or a note, and the zoom, whose menu also fits and tidies.
  const tools = (
    <Toolbar.Root aria-label="Tools" className="flex shrink-0 items-center gap-0.5">
      <ToolButton on={tool.t === "move" && !space} label="Select and move" keys="V" onClick={() => setTool({ t: "move" })}>
        <MousePointer2 />
      </ToolButton>
      {editable && (<>
      <Menu>
        <Tooltip label="Card" keys="C">
          <Toolbar.Button render={<MenuTrigger render={<Button variant={toolKind && toolKind !== "note" ? "default" : "ghost"} size="icon" className="size-8 rounded-tile" aria-label="Place a card (C)" />} />}>
            <Plus />
          </Toolbar.Button>
        </Tooltip>
        <MenuContent side="top" align="start">
          {kinds.map((k) => (
            <MenuItem key={k.kind} onClick={() => setTool({ t: "place", kind: k.kind })}>
              {k.label}
            </MenuItem>
          ))}
        </MenuContent>
      </Menu>
      <ToolButton on={toolKind === "note"} label="Note" keys="N" onClick={() => setTool({ t: "place", kind: "note" })}>
        <StickyNote />
      </ToolButton>
      </>)}
      <Menu>
        <Tooltip label="Zoom and fit">
          <Toolbar.Button render={<MenuTrigger render={<Button variant="ghost" size="sm" className="h-8 w-12 rounded-tile px-0 text-xs font-normal tabular-nums" />} />} aria-label={`Zoom ${Math.round(view.k * 100)}%`}>
            {Math.round(view.k * 100)}%
          </Toolbar.Button>
        </Tooltip>
        <MenuContent side="top" align="start">
          <MenuItem onClick={() => fitTo(items)}>
            Fit everything <kbd className="ml-auto font-sans text-xs text-muted-foreground">⇧1</kbd>
          </MenuItem>
          <MenuItem disabled={!selected.length} onClick={() => fitTo(items.filter((i) => sel.has(i.id)))}>
            Fit the selection <kbd className="ml-auto font-sans text-xs text-muted-foreground">⇧2</kbd>
          </MenuItem>
          <MenuItem onClick={() => zoomTo(1)}>Zoom to 100%</MenuItem>
          <MenuItem disabled={!frames.length} onClick={overview}>
            Overview: each frame's totals
          </MenuItem>
          {editable && <MenuSeparator />}
          {editable && <MenuItem onClick={tidy}>Tidy into frames</MenuItem>}
        </MenuContent>
      </Menu>
    </Toolbar.Root>
  );

  const far = view.k < FAR && frames.length > 0;
  const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const litOf = (e: Wire) => wireOn === wireKey(e) || sel.has(e.from) || sel.has(e.to) || (pointerOn !== null && !g && (e.from === pointerOn || e.to === pointerOn));
  // The cards at the other end of every wire that's lit: ringed softly, so both ends read as one.
  const linked = new Set(far || g ? [] : wires.filter(litOf).flatMap((w) => [w.from, w.to]));
  const compact = faces && view.k < READABLE;
  // Where Claude's cursor sits: on the first card it's working on, else the middle of the view.
  // A card's box as drawn: zoomed out, its face is drawn at screen size and can run wider than its box.
  const drawn = (i: FreeItem) => {
    const r = rect(i);
    return faces && view.k < READABLE ? { ...r, w: Math.max(r.w, (FACE_W + 34) / view.k) } : r;
  };
  // Whether a bar over [x, x + w) sitting on top of `top` would cover a card that isn't one of `mine`.
  const barBlocked = (x: number, top: number, w: number, mine: ReadonlySet<string>): boolean => {
    const h = 48 / view.k;
    return items.some((i) => {
      if (mine.has(i.id)) return false;
      const r = drawn(i);
      return r.x < x + w && r.x + r.w > x && r.y < top && r.y + r.h > top - h;
    });
  };
  // The hover bar goes under its card when a card sits just above it.
  const hovered = pointerOn ? byId.get(pointerOn) : undefined;
  // Above the card when that's clear, else beside it on the right, else below.
  const hoverPlace: "above" | "side" | "below" = hovered
    ? (() => {
        const r = drawn(hovered);
        const mine = new Set([hovered.id]);
        if (!barBlocked(r.x + r.w / 2 - 90 / view.k, r.y, 180 / view.k, mine)) return "above";
        if (!barBlocked(r.x + r.w + 8 / view.k, r.y + 44 / view.k, 180 / view.k, mine)) return "side";
        return "below";
      })()
    : "above";
  const claudeAt = (() => {
    if (!claude) return null;
    const it = claude.on.map((id) => byId.get(id)).find(Boolean);
    if (it) {
      // Outside the card's top left corner, pointing at it, its name tag to the left: never over its words,
      // however wide the card draws when zoomed out.
      const r = rect(it);
      return { x: r.x + 2, y: r.y + 2 };
    }
    return { x: (size.w / 2 - view.x) / view.k, y: (size.h / 2.5 - view.y) / view.k };
  })();

  // The visible board, in board coordinates: where a snap guide line starts and ends.
  const seen = { x: -view.x / view.k, y: -view.y / view.k, w: size.w / view.k, h: size.h / view.k };
  const guides = g?.kind === "move" && g.moved ? g : null;
  const openRect = openCard ? rect(openCard) : null;
  const editorSide: "left" | "right" | "top" = !openRect ? "top" : view.x + (openRect.x + openRect.w) * view.k + EDITOR_GAP + EDITOR_W <= size.w - 16 ? "left" : "right";

  return (
    <MotionConfig reducedMotion="user">
      <div
        ref={box}
        onPointerDown={onBgDown}
        onContextMenu={(e) => {
          if (!onContext) return;
          const t = e.target as HTMLElement;
          if (t.closest("input, textarea, [data-bar]")) return;
          e.preventDefault();
          const card = t.closest<HTMLElement>("[data-card]")?.dataset.card;
          const frame = t.closest<HTMLElement>("[data-frame]")?.dataset.frame;
          if (card) {
            if (!sel.has(card)) onSelect([card]);
            onContext({ kind: "card", id: card }, e.clientX, e.clientY);
          } else if (frame) onContext({ kind: "frame", id: frame }, e.clientX, e.clientY);
          else {
            const [x, y] = toWorld(e.clientX, e.clientY);
            onContext({ kind: "board", at: [Math.round(x), Math.round(y)] }, e.clientX, e.clientY);
          }
        }}
        onPointerMove={onMovePtr}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onDoubleClick={(e) => {
          const card = (e.target as HTMLElement).closest<HTMLElement>("[data-card]");
          if (card && !(e.target as HTMLElement).closest("textarea, input")) return onOpen(card.dataset.card ?? "");
          if ((e.target as HTMLElement).closest("[data-card], [data-bar], button") || !editable) return;
          const [x, y] = toWorld(e.clientX, e.clientY);
          e.preventDefault();
          onCreate("note", [Math.round(x), Math.round(y)]);
        }}
        onClickCapture={(e) => {
          // The canvas already selected on pointer up; a mouse click on a card's own face does
          // nothing more (the keyboard's Enter still opens it). Buttons inside a card still work.
          const card = (e.target as HTMLElement).closest<HTMLElement>("[data-card]");
          // A button marked data-inner (a sentence on a page, a card's own action) is never the face.
          const face = card?.querySelector("button:not([data-inner])");
          if (dragged.current || (e.detail > 0 && face && (e.target as HTMLElement).closest("button") === face)) {
            dragged.current = false;
            e.stopPropagation();
            e.preventDefault();
          }
        }}
        aria-label="The board. V to select and move, H or space to pan, N for a comment, C for a card, Shift+1 to fit, ⌘A to select all, Backspace to delete."
        className={cn("canvas-fill relative z-canvas h-full w-full touch-none overflow-hidden select-none", panning ? (g?.kind === "pan" ? "cursor-grabbing" : "cursor-grab") : toolKind ? "cursor-crosshair" : "cursor-default")}
        style={{ backgroundPosition: `${view.x}px ${view.y}px`, backgroundSize: `${16 * view.k}px ${16 * view.k}px` }}
      >
        <div className="absolute top-0 left-0 origin-top-left" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`, ["--board-k" as string]: view.k }}>
          {frames.map((f) => {
            const moving = g?.kind === "frame" && g.id === f.id && g.moved ? [g.dx, g.dy] : [0, 0];
            const x = f.at[0] + (moving[0] ?? 0);
            const y = f.at[1] + (moving[1] ?? 0);
            const on = pickedFrame === f.id;
            const grow = g?.kind === "resize" && g.id === f.id ? [g.dw, g.dh] : [0, 0];
            const fw = Math.max(200, f.size[0] + (grow[0] ?? 0));
            const fh = Math.max(160, f.size[1] + (grow[1] ?? 0));
            // Headings read at screen size, down to a point: far out, a region's name shrinks with it
            // rather than taking over the region.
            const ls = 1 / Math.min(1, Math.max(view.k, 0.45));
            return (
              <div key={f.id} className="absolute" style={{ left: x, top: y, width: fw, height: fh }}>
                {/* A frame is a dashed outline with its name above it. */}
                <div aria-hidden="true" className={cn("absolute inset-0 rounded-[14px] border bg-background/35", on ? "border-selection" : "border-dashed border-(--frame-line)", f.cut && "opacity-50")} />
                {frameExtra?.(f, ls)}
                {!items.some((i) => frameOf(i.at, [f])) && (
                  <span className="pointer-events-none absolute inset-0 grid place-items-center text-xs text-muted-foreground">Drag cards in, or press C here</span>
                )}
                {renaming === f.id ? (
                  <input
                    autoFocus
                    defaultValue={f.label}
                    aria-label="Frame name"
                    onFocus={(e) => e.currentTarget.select()}
                    onPointerDown={(e) => e.stopPropagation()}
                    onBlur={(e) => {
                      const v = e.currentTarget.value.trim();
                      if (v && v !== f.label) onFrames?.(frames.map((x2) => (x2.id === f.id ? { ...x2, label: v } : x2)), {});
                      setRenaming(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                      if (e.key === "Escape") setRenaming(null);
                    }}
                    // Reads at screen size however far out you are, like the name it replaces.
                    style={{ transform: `scale(${ls})` }}
                    className="absolute bottom-full left-0 mb-1.5 h-8 w-72 origin-bottom-left rounded-item bg-background px-2 text-sm text-foreground shadow-float ring-2 ring-selection outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    data-frame={f.id}
                    aria-pressed={on}
                    aria-label={`Frame ${f.label}. Drag to move it with its cards, double-click to rename.`}
                    onPointerDown={(e) => {
                      if (panning || e.button !== 0) return;
                      e.stopPropagation();
                      setPickedFrame(f.id);
                      const inside = items.filter((i) => frameOf(i.at, [f])?.id === f.id).map((i) => i.id);
                      setG({ kind: "frame", id: f.id, cards: inside, sx: e.clientX, sy: e.clientY, dx: 0, dy: 0, moved: false });
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      setRenaming(f.id);
                    }}
                    className={cn(
                      "absolute flex cursor-grab flex-wrap items-baseline gap-x-1.5 rounded-[6px] px-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-selection",
                      // A frame's name sits above it, top left.
                      "bottom-full left-0 mb-1.5 origin-bottom-left truncate text-xs",
                      on ? "bg-selection text-background" : "text-muted-foreground hover:text-foreground",
                    )}
                    // The frame's name reads at screen size however far out you are.
                    style={{ transform: `scale(${ls})`, maxWidth: `${f.size[0] / ls}px` }}
                  >
                    <span className="font-medium">{f.label}</span>
                    {frameNote?.(f) && <span data-frame-note className="font-normal tabular-nums opacity-80">· {frameNote(f)}</span>}
                  </button>
                )}
              </div>
            );
          })}
          <svg className={cn("pointer-events-none absolute top-0 left-0 overflow-visible transition-opacity duration-200", gliding && "opacity-0")} width="1" height="1" aria-hidden="true">
            {wires.map((w) => {
              const p = path(w);
              if (!p) return null;
              const key = wireKey(w);
              const lit = litOf(w);
              const st = WIRE_STYLE[w.kind];
              // Line widths, dots and arrows keep their size on screen at any zoom.
              const u = 1 / Math.max(view.k, 0.5);
              const sw = (w.kind === "counts" ? 1.75 : 1) * (lit ? 1.4 : 1) * u;
              const [bx, by] = p.b;
              const h = 5 * u;
              // The arrow points along the way the wire enters its card.
              const arrow = p.dir === "right" ? `M${bx - h},${by - h * 0.6} L${bx},${by} L${bx - h},${by + h * 0.6}` : p.dir === "left" ? `M${bx + h},${by - h * 0.6} L${bx},${by} L${bx + h},${by + h * 0.6}` : `M${bx - h * 0.6},${by - h} L${bx},${by} L${bx + h * 0.6},${by - h}`;
              const ink = lit ? "stroke-selection/75" : st.stroke;
              // Every wire is a hairline until a card it touches, or the wire itself, is under the pointer or selected.
              return (
                <g key={key} data-wire={w.kind} data-line={`${w.from}->${w.to}`} data-lit={lit || undefined} className={cn(far && "hidden")}>
                  <path d={p.d} fill="none" strokeWidth={sw} strokeDasharray={st.dash?.split(" ").map((n) => Number(n) * (w.kind === "counts" ? 1 : u)).join(" ")} strokeLinecap="round" className={cn("transition-[stroke] duration-150", ink)} />
                  <circle cx={p.a[0]} cy={p.a[1]} r={2.25 * u} className={cn("transition-[fill] duration-150", lit ? "fill-selection/75" : st.fill)} />
                  <path d={arrow} fill="none" strokeWidth={sw * 1.1} strokeLinecap="round" strokeLinejoin="round" className={cn("transition-[stroke] duration-150", ink)} />
                  {/* A wide, unseen line to hover: the wire itself lights up and says what it is. */}
                  {!g && <path d={p.d} fill="none" stroke="transparent" strokeWidth={12 * u} style={{ pointerEvents: "stroke" }} onPointerEnter={() => setWireOn(key)} onPointerLeave={() => setWireOn((was) => (was === key ? null : was))} />}
                </g>
              );
            })}
            {/* A comment hangs off what it's on by a faint line. */}
            {items.map((it) => {
              if (it.kind !== "note" || !it.on || !byId.has(it.on)) return null;
              const p = path({ from: it.on, to: it.id });
              if (!p) return null;
              return <path key={`on-${it.id}`} d={p.d} fill="none" strokeWidth={1 / Math.max(view.k, 0.5)} strokeDasharray="2 4" className={cn(far && "hidden", "stroke-muted-foreground/25")} />;
            })}
            {/* A result just landed: a dot runs in along each wire that leads to its card. */}
            {!far &&
              !reduced &&
              wires.map((e) => {
                const f = flashes[e.to];
                const p = f ? path(e) : null;
                if (!f || !p) return null;
                return (
                  <circle key={`run-${wireKey(e)}-${f}`} r={5 / Math.max(view.k, 0.5)} className="fill-success" opacity="0">
                    <animateMotion dur="1.4s" path={p.d} fill="freeze" calcMode="spline" keyTimes="0;1" keySplines="0.4 0 0.2 1" />
                    <animate attributeName="opacity" dur="1.6s" values="0;1;1;0" keyTimes="0;0.1;0.85;1" fill="freeze" />
                  </circle>
                );
              })}
          </svg>
          {/* The hovered wire says its kind in one word at its middle, at screen size. */}
          {!far &&
            !g &&
            (() => {
              const w = wires.find((x) => wireKey(x) === wireOn);
              const p = w ? path(w) : null;
              if (!w || !p) return null;
              return (
                <span role="status" className="pointer-events-none absolute z-card-drag rounded-full bg-background px-1.5 py-0.5 text-[11px] whitespace-nowrap text-muted-foreground shadow-card" style={{ left: p.mx, top: p.my, transform: `translate(-50%, -50%) scale(${1 / view.k})` }}>
                  {WIRE_STYLE[w.kind].says}
                </span>
              );
            })()}
          {/* Each frame's corner, above the links so a link running past never takes the grab. Pull
              it to make the frame hold more of the board, or less. */}
          {editable &&
            onFrames &&
            frames.map((f) => {
              const grow = g?.kind === "resize" && g.id === f.id ? [g.dw, g.dh] : [0, 0];
              const moving = g?.kind === "frame" && g.id === f.id && g.moved ? [g.dx, g.dy] : [0, 0];
              const right = f.at[0] + (moving[0] ?? 0) + Math.max(200, f.size[0] + (grow[0] ?? 0));
              const bottom = f.at[1] + (moving[1] ?? 0) + Math.max(160, f.size[1] + (grow[1] ?? 0));
              const hs = 1 / Math.min(1, Math.max(view.k, 0.3));
              return (
                <span
                  key={f.id}
                  aria-hidden="true"
                  onPointerDown={(e) => {
                    if (e.button !== 0) return;
                    e.stopPropagation();
                    setG({ kind: "resize", id: f.id, sx: e.clientX, sy: e.clientY, dw: 0, dh: 0 });
                  }}
                  className="absolute grid size-6 cursor-nwse-resize place-items-center rounded-full text-muted-foreground/50 hover:bg-foreground/10 hover:text-foreground"
                  style={{ left: right - 28 * hs, top: bottom - 28 * hs, transform: `scale(${hs})`, transformOrigin: "top left" }}
                >
                  <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
                    <path d="M17 8v9H8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  </svg>
                </span>
              );
            })}

          {/* Zoomed out: each frame is its totals. */}
          {far &&
            (() => {
              const inFrame = new Map(items.map((i) => [i.id, frameOf(i.at, frames)?.id ?? null]));
              return (
                <>
                  {frames.map((f) => {
                    const ids = items.filter((i) => inFrame.get(i.id) === f.id).map((i) => i.id);
                    return (
                      <div key={`sum-${f.id}`} className="pointer-events-none absolute flex flex-col items-center justify-center gap-3 rounded-[28px] bg-background/90 p-8 text-center shadow-card" style={{ left: f.at[0], top: f.at[1], width: f.size[0], height: f.size[1] }}>
                        <span className="text-[44px] leading-tight font-semibold tracking-tight text-foreground">{f.label}</span>
                        <span className="text-[28px] text-muted-foreground tabular-nums">{frameSummary?.(ids) || plural(ids.length, "card")}</span>
                      </div>
                    );
                  })}
                </>
              );
            })()}

          {/* Snap guides: 1px on screen whatever the zoom. */}
          {guides?.gx != null && <div aria-hidden="true" className="pointer-events-none absolute z-card-drag bg-foreground/50" style={{ left: guides.gx, top: seen.y, width: 1 / view.k, height: seen.h }} />}
          {guides?.gy != null && <div aria-hidden="true" className="pointer-events-none absolute z-card-drag bg-foreground/50" style={{ top: guides.gy, left: seen.x, height: 1 / view.k, width: seen.w }} />}

          <AnimatePresence key={fitKey} initial={false}>
            {items.map((it) => {
              if (far && frameOf(it.at, frames)) return null;
              const r = rect(it);
              const on = sel.has(it.id);
              const held = g?.kind === "move" && g.moved && g.ids.includes(it.id);
              return (
                <CardShell
                  key={it.id}
                  id={it.id}
                  x={r.x}
                  y={r.y}
                  w={r.w}
                  held={held}
                  className={cn(held ? "z-card-drag" : on && "z-card-selected")}
                  face={cn(held && "opacity-90", dim && !dim.has(it.id) && "opacity-25", ghosts?.has(it.id) && !on && "opacity-55 saturate-50", frameOf(it.at, frames)?.cut && !on && "opacity-45")}
                  onPointerDown={(e) => onCardDown(e, it.id)}
                  onPointerEnter={() => enterCard(it.id)}
                  onPointerLeave={leaveCard}
                >
                  {compact ? (
                    <>
                      {/* The card stays (its size, its button, its name for assistive tech); its face shows at screen size on top. */}
                      <div className="opacity-0">{renderCard(it.id)}</div>
                      <CompactFace label={it.label} figure={figureOf?.(it.id) ?? null} face={faceOf?.(it.id) ?? null} k={view.k} w={r.w} h={r.h} room={room.get(it.id) ?? null} on={on} note={it.kind === "note"} />
                      {compactCorner?.(it.id)}
                    </>
                  ) : (
                    renderCard(it.id)
                  )}
                  {linked.has(it.id) && !on && <span aria-hidden="true" data-linked className="pointer-events-none absolute -inset-[3px] rounded-[17px] ring-1 ring-selection/45" />}
                  {touched[it.id] && (
                    // An agent touched this a moment ago: its colour, faintly, and its name.
                    <span aria-hidden="true" className="pointer-events-none absolute -inset-1 rounded-[22px] ring-2" style={{ ["--tw-ring-color" as string]: `color-mix(in oklch, ${touched[it.id]?.color} 55%, transparent)`, boxShadow: `0 0 24px color-mix(in oklch, ${touched[it.id]?.color} 30%, transparent)` }}>
                      <span className="absolute -bottom-2.5 left-3 origin-top-left rounded-full px-1.5 py-px text-[10px] font-medium whitespace-nowrap text-background" style={{ background: touched[it.id]?.color, transform: `scale(${1 / Math.max(view.k, 0.4)})` }}>
                        {touched[it.id]?.who}
                      </span>
                    </span>
                  )}
                  {flags[it.id] && !pins[it.id] && (
                    <Tooltip label={flags[it.id]?.text ?? ""}>
                      <span
                        role="img"
                        aria-label={flags[it.id]?.text}
                        className={cn("absolute -top-1.5 -left-1.5 z-raised size-3.5 origin-center rounded-full ring-2 ring-background", flags[it.id]?.level === "fail" ? "bg-destructive" : "bg-warning")}
                        style={{ transform: `scale(${1 / Math.max(view.k, 0.5)})` }}
                      />
                    </Tooltip>
                  )}
                  <AnimatePresence>
                    {flashes[it.id] && (
                      <motion.span
                        key={flashes[it.id]}
                        role="status"
                        initial={{ opacity: 0, y: 6, scale: 0.9 }}
                        animate={{ opacity: 1, y: -18, scale: 1 }}
                        exit={{ opacity: 0, y: -30 }}
                        transition={{ type: "spring", stiffness: 260, damping: 18 }}
                        className="pointer-events-none absolute -top-3 left-3 z-raised"
                      >
                        {/* Screen size on its own layer: the motion above owns this element's scale. */}
                        <span className="block origin-bottom-left rounded-full bg-success px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-background shadow-card" style={{ transform: `scale(${1 / Math.max(view.k, 0.4)})` }}>
                          {flashes[it.id]}
                        </span>
                      </motion.span>
                    )}
                  </AnimatePresence>
                  {pins[it.id] ? (
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onPin?.(it.id);
                      }}
                      aria-label={`${pins[it.id]} waiting on you about “${unquote(it.label)}”`}
                      className="absolute -top-3 -right-3 z-raised grid size-7 place-items-center rounded-[14px_14px_14px_4px] bg-foreground text-xs font-semibold text-background shadow-card outline-none transition-transform duration-150 hover:scale-110 focus-visible:ring-2 focus-visible:ring-selection"
                    >
                      {pins[it.id]}
                    </button>
                  ) : null}
                </CardShell>
              );
            })}
          </AnimatePresence>

          <AnimatePresence>
            {claude && claudeAt && (
              <motion.div
                key="claude-cursor"
                aria-live="polite"
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1, x: claudeAt.x, y: claudeAt.y }}
                exit={{ opacity: 0, scale: 0.8 }}
                transition={{ type: "spring", stiffness: 160, damping: 22 }}
                className="pointer-events-none absolute top-0 left-0 z-card-drag"
              >
                {/* Screen size at any zoom: the counter-scale sits on its own layer, because the
                    motion above owns this element's scale for the pop in and out. */}
                <span className="flex origin-top-left flex-row-reverse items-end" style={{ transform: `scale(${1 / Math.max(view.k, 0.3)}) translate(-100%, -100%)` }}>
                  <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" className="rotate-180 drop-shadow-sm">
                    <path d="M2 1.5 L15 8 L9 9.5 L6.5 16 Z" className="stroke-background" style={{ fill: claude.color ?? "var(--claude)" }} strokeWidth="1.5" strokeLinejoin="round" />
                  </svg>
                  <span className="mb-3 -mr-1 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-background shadow-card" style={{ background: claude.color ?? "var(--claude)" }}>{claude.label}</span>
                </span>
              </motion.div>
            )}
          </AnimatePresence>

          {selectionBar && selected.length > 0 && !g && !far && (() => {
            const rs = items.filter((i) => sel.has(i.id)).map(rect);
            if (!rs.length) return null;
            const y = Math.min(...rs.map((r) => r.y));
            const left = Math.min(...rs.map((r) => r.x));
            const right = Math.max(...rs.map((r) => r.x + r.w));
            // Centred over the selection, kept inside what's on screen.
            const half = (barW / 2 + 8) / view.k;
            const x = Math.max(-view.x / view.k + half, Math.min((size.w - view.x) / view.k - half, (left + right) / 2));
            // Above the selection; when a frame's name sits just above it, above the name instead.
            const under = frames.filter((f) => f.at[0] < right && f.at[0] + f.size[0] > left && f.at[1] <= y && y - f.at[1] < 56 / view.k);
            const top = under.length ? Math.min(y, ...under.map((f) => f.at[1] - 26)) : y;
            // A card just above would sit under the bar: then beside the selection on the right, else below it.
            const bottom = Math.max(...rs.map((r) => r.y + r.h));
            const drawnRight = Math.max(...items.filter((i) => sel.has(i.id)).map((i) => drawn(i)).map((r) => r.x + r.w));
            const at = !barBlocked(x - half, top, half * 2, sel) ? "above" : !barBlocked(drawnRight + 12 / view.k, y + 44 / view.k, half * 2, sel) ? "side" : "below";
            const style =
              at === "side"
                ? { left: drawnRight, top: y, transform: `translate(${12 / view.k}px, 0) scale(${1 / view.k})`, transformOrigin: "0% 0%" }
                : { left: x, top: at === "below" ? bottom : top, transform: at === "below" ? `translate(-50%, ${12 / view.k}px) scale(${1 / view.k})` : `translate(-50%, calc(-100% - ${12 / view.k}px)) scale(${1 / view.k})`, transformOrigin: at === "below" ? "50% 0%" : "50% 100%" };
            return (
              <div ref={measureBar} data-bar className="absolute z-card-drag" style={style} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
                {selectionBar(selected)}
              </div>
            );
          })()}

          {hoverBar && pointerOn && !sel.has(pointerOn) && !g && !far && (() => {
            const it = byId.get(pointerOn);
            if (!it) return null;
            const r = rect(it);
            const content = hoverBar(pointerOn);
            if (!content) return null;
            const at = hoverPlace;
            return (
              <div
                data-bar
                className="absolute z-card-drag"
                style={
                  at === "side"
                    ? { left: drawn(it).x + drawn(it).w, top: r.y, transform: `translate(${8 / view.k}px, 0) scale(${1 / view.k})`, transformOrigin: "0% 0%" }
                    : { left: r.x + r.w / 2, top: at === "below" ? r.y + r.h : r.y, transform: at === "below" ? `translate(-50%, ${6 / view.k}px) scale(${1 / view.k})` : `translate(-50%, calc(-100% - ${6 / view.k}px)) scale(${1 / view.k})`, transformOrigin: at === "below" ? "50% 0%" : "50% 100%" }
                }
                onPointerEnter={() => enterCard(pointerOn)}
                onPointerLeave={leaveCard}
                onPointerDown={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
              >
                {content}
              </div>
            );
          })()}

          {marquee && <div className="pointer-events-none absolute rounded-item bg-selection/5 ring-1 ring-selection" style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h }} />}

        </div>

        {items.length === 0 && <p className="pointer-events-none absolute inset-x-0 top-1/3 text-center text-sm text-muted-foreground">Empty canvas. C for a card, N for a comment.</p>}

        <AnimatePresence>
          {open && (
            <Editor key={open.card ?? "dock"} label={open.label} card={openRect} cardId={open.card} side={editorSide} view={view} size={size} barRoom={barRoom}>
              {open.content}
            </Editor>
          )}
        </AnimatePresence>

        <div ref={barBox} data-bar className="absolute bottom-4 left-1/2 z-bar w-[min(760px,calc(100%-2rem))] -translate-x-1/2" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
          {bar ? bar(tools) : tools}
        </div>
      </div>
    </MotionConfig>
  );
}

// One card's place on the board. It glides to where it's put (Tidy, Claude), follows your hand
// exactly while you drag it, rises in when it's new and fades out when it's deleted.
// className goes on the moving shell (stacking); face on the card inside (dimming, rings), so
// motion's own opacity never fights a lens.
function CardShell({ id, x, y, w, held, className, face, onPointerDown, onPointerEnter, onPointerLeave, children }: { id: string; x: number; y: number; w: number; held: boolean; className?: string; face?: string; onPointerDown: (e: RPointerEvent) => void; onPointerEnter?: () => void; onPointerLeave?: () => void; children: ReactNode }) {
  const present = useIsPresent();
  return (
    <motion.div
      data-card={present ? id : undefined}
      onPointerDown={present ? onPointerDown : undefined}
      onPointerEnter={present ? onPointerEnter : undefined}
      onPointerLeave={present ? onPointerLeave : undefined}
      initial={{ opacity: 0, scale: 0.98, x, y: y + 8 }}
      animate={{ opacity: 1, scale: 1, x, y }}
      exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.16, ease: "easeIn" } }}
      transition={held ? HAND : { ...GLIDE, opacity: { duration: 0.2 } }}
      className={cn("group absolute top-0 left-0", !present && "pointer-events-none", className)}
      style={{ width: w }}
    >
      <div className={cn("relative transition-opacity duration-200", face)}>{children}</div>
    </motion.div>
  );
}

// A card zoomed out past reading: its name, and its number when there's room for a second line,
// set at screen size so the text stays legible however far out. The face may grow past the card's
// own box into the empty board beside and under it (never onto the next card), so a short name
// reads whole and a longer one wraps to two lines.
// `note`: a person's comment keeps its warm paper at every zoom, as it has up close.
function CompactFace({ label, figure, face, k, w, h, room, on, note = false }: { label: string; figure: string | null; face: CardFace | null; k: number; w: number; h: number; room: { w: number; h: number } | null; on: boolean; note?: boolean }) {
  // On screen: at least the card's own box (a copy card is as wide as its frame, so its badge stays on its corner); at most a readable width and three 16px lines, within
  // the room it has. In between, as big as the name needs. A picture or logo sits to the left.
  const pic = face?.image ?? face?.logo ?? null;
  const min = w * k;
  const maxW = Math.max(min, Math.min(FACE_W + (pic ? 34 : 0), (room?.w ?? COL) * k - 12));
  const maxH = Math.max(h * k, Math.min(FACE_H, (room?.h ?? Infinity) * k - 6));
  const lines = Math.max(1, Math.floor((maxH - 4) / 16));
  const line = face?.quote ? `“${face.quote}”` : (face?.line ?? figure);
  const nameLines = line && lines >= 2 ? lines - 1 : lines;
  const shape = face?.shape ?? null;
  const Icon = face?.icon ?? null;
  const round = shape === "pill" ? "rounded-full" : "rounded-[8px]";
  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute top-0 left-0 z-raised overflow-hidden shadow-card",
        note ? "bg-(--note) text-(--note-ink)" : "bg-background",
        note ? "rounded-[4px_4px_4px_14px]" : shape === "pill" ? "rounded-[999px]" : shape === "bubble" ? "rounded-[14px_14px_14px_4px]" : shape === "statement" ? "rounded-[6px] border-l-[3px] border-foreground" : "rounded-panel",
        on && "ring-2 ring-selection",
      )}
    >
      {/* zoom, not a transform, so the face's box follows the name at screen size. */}
      <div className={cn("flex w-max items-center gap-2 py-0.5", shape === "pill" ? "pr-3 pl-1" : "px-2")} style={{ zoom: 1 / k, minWidth: min, maxWidth: maxW, minHeight: h * k, maxHeight: maxH }}>
        {face?.image ? (
          <img src={face.image} alt="" draggable={false} className={cn("size-7 shrink-0 object-cover object-top ring-1 ring-border", shape === "pill" ? "rounded-full" : "rounded-[6px]")} />
        ) : face?.logo ? (
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-background ring-1 ring-border">
            <img src={face.logo} alt="" draggable={false} className="size-4" />
          </span>
        ) : Icon ? (
          <span className={cn("grid size-7 shrink-0 place-items-center bg-muted text-muted-foreground", round)}>
            <Icon className="size-3.5" />
          </span>
        ) : null}
        {face?.running && <span title="Claude fills it" className="absolute top-1 right-1 size-1.5 animate-pulse rounded-full bg-claude" />}
        <span className="flex min-w-0 flex-col justify-center">
          <span className={cn("block text-xs leading-4 text-foreground", shape === "statement" ? "font-semibold" : shape === "bubble" ? "italic" : "font-medium", nameLines >= 3 ? "line-clamp-3" : nameLines === 2 ? "line-clamp-2" : "truncate")}>{shape === "bubble" ? `“${unquote(faceName(label))}”` : faceName(label)}</span>
          {line && lines >= 2 && (
            <span className={cn("flex items-center gap-1.5 text-xs leading-4 tabular-nums", face?.down ? "text-destructive" : "text-muted-foreground", face?.quote && "italic")}>
              <span className="truncate">{line}</span>
              {face?.spark && face.spark.length > 1 && <Spark values={face.spark} />}
            </span>
          )}
        </span>
      </div>
    </div>
  );
}

// A number's recent shape, small enough to sit beside it.
function Spark({ values }: { values: number[] }) {
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 32},${10 - ((v - lo) / (hi - lo || 1)) * 9}`).join(" ");
  return (
    <svg width="32" height="11" viewBox="0 0 32 11" aria-hidden="true" className="shrink-0">
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.25" />
    </svg>
  );
}

function ToolButton({ on, label, keys, onClick, children }: { on: boolean; label: string; keys?: string; onClick: () => void; children: ReactNode }) {
  return (
    <Tooltip label={label} keys={keys}>
      <Toolbar.Button render={<Button variant={on ? "default" : "ghost"} size="icon" className="size-8 rounded-tile" />} aria-label={keys ? `${label} (${keys})` : label} aria-pressed={on} onClick={onClick}>
        {children}
      </Toolbar.Button>
    </Tooltip>
  );
}

// The open card's editor, beside the card on whichever side has room, following it as the
// view moves (it's placed from the same view state as the cards, so it never lags a pan).
// Without a card it docks at the top right. It grows out of its card and fades away; focus
// moves into it on open and back to the card's face when it closes.
//
// Why not a Base UI Popover on a virtual anchor: floating-ui re-measures a virtual anchor
// only on scroll and resize, so the editor would trail a pan or a zoom by a frame or more,
// and Popover's dismiss-on-outside-press fights the canvas, where pressing outside is how you
// pick the next card. Placing it ourselves keeps it glued; FloatPanel supplies the dialog
// semantics, the focus handling and the motion.
function Editor({
  label,
  card,
  cardId,
  side,
  view,
  size,
  barRoom,
  children,
}: {
  barRoom: number;
  label: string;
  card: { x: number; y: number; w: number; h: number } | null;
  cardId: string | null;
  side: "left" | "right" | "top";
  view: View;
  size: { w: number; h: number };
  children: ReactNode;
}) {
  let left = size.w - EDITOR_W - 16;
  let top = 16;
  if (card) {
    const sx = view.x + card.x * view.k;
    const right = sx + card.w * view.k + EDITOR_GAP;
    left = right + EDITOR_W <= size.w - 16 ? right : Math.max(16, sx - EDITOR_GAP - EDITOR_W);
    top = Math.min(Math.max(16, view.y + card.y * view.k - 8), Math.max(16, size.h - barRoom - 320));
  }
  return (
    <FloatPanel
      label={label}
      origin={side}
      returnFocus={() => (cardId ? document.querySelector<HTMLElement>(`[data-card="${CSS.escape(cardId)}"] button`) : null)}
      className="absolute z-editor flex flex-col overflow-y-auto overscroll-contain"
      style={{ left, top, width: EDITOR_W, maxHeight: Math.max(240, size.h - top - barRoom) }}
    >
      {children}
    </FloatPanel>
  );
}
