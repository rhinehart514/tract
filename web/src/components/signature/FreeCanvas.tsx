// The board as a free canvas, the way a design tool works: put anything anywhere. Pan with
// the wheel, space-drag or H; zoom with ⌘-wheel or pinch; Shift+1 fits it all,
// Shift+2 fits what's selected. Click selects, Shift-click adds, dragging on empty canvas
// draws a box that selects what it touches, ⌘A selects everything. Drag moves the whole
// selection; arrows nudge it (Shift for 10). Backspace deletes. Tools on the bar (and their
// keys) place new cards and sticky notes where you click; double-click empty canvas for a
// note. Pull from a card's edge to another card to link them (the dot shows on hover and on
// the selected card, for touch), or tap the dot (Enter on it) and pick the other card; click a link, or L to step through the selection's links,
// then Backspace to remove it. Dragging snaps to other cards' left and top edges and to the
// lane columns, with a 1px guide; hold Alt to place freely.
// Cards render as the page renders them (renderCard). The card that's open gets its editor
// right beside it (open), so nothing opens in another place. The page's bar sits bottom
// centre and holds the tools (bar); a lens dims every card it doesn't name (dim).
// Motion: cards glide when they move without your hand (Tidy, Claude's board arriving), new
// ones rise in, deleted ones fade out, and fit eases in briefly; ⌘+ and ⌘− zoom at once, and
// your own drags, frame drags and nudges follow the hand. Reduced motion turns all of that
// into plain jumps.

import { bento } from "@core/layout.ts";
import { Toolbar } from "@base-ui/react/toolbar";
import { animate, AnimatePresence, motion, MotionConfig, useIsPresent, useReducedMotion, type AnimationPlaybackControls } from "motion/react";
import { CircleX, MousePointer2, Plus, StickyNote, TriangleAlert, X } from "lucide-react";
import { useCallback, useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type PointerEvent as RPointerEvent, type ReactNode, type Ref } from "react";
import { faceName, frameOf } from "@core/shapes.ts";
import type { Area, ArchEdge, BoardFrame, NodeKind } from "@core/types.ts";
import { FloatPanel, modalOpen, typing } from "@/components/patterns/FloatPanel";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Tooltip } from "@/components/ui/tooltip";
import { cn, plural } from "@/lib/utils";
import { useKeys } from "@/hooks/useKeys";
import { isSingleKey, singleKeysOn } from "@/lib/boardview";
import { unquote } from "@core/claimtext.ts";

// w: its width on the board, when it isn't the standard card's (a page with its screenshot).
type FreeItem = { id: string; label: string; kind: NodeKind; at: [number, number]; w?: number };
type Tool = { t: "move" } | { t: "hand" } | { t: "place"; kind: NodeKind };

type View = { x: number; y: number; k: number };
type Gesture =
  | null
  | { kind: "pan"; sx: number; sy: number; view: View }
  // gx, gy: the snap guide lines showing while you drag, in board coordinates.
  | { kind: "move"; ids: string[]; sx: number; sy: number; dx: number; dy: number; moved: boolean; additive: boolean; id: string; gx: number | null; gy: number | null }
  | { kind: "box"; x0: number; y0: number; x1: number; y1: number; base: string[] }
  // x0, y0: where the pull started, so a tap on the dot (no pull) picks the other card next instead.
  | { kind: "link"; from: string; x: number; y: number; x0: number; y0: number }
  // A frame dragged by its name: it carries the cards inside it.
  | { kind: "frame"; id: string; cards: string[]; sx: number; sy: number; dx: number; dy: number; moved: boolean }
  // A frame pulled wider or taller by its corner: what it holds changes with it.
  | { kind: "resize"; id: string; sx: number; sy: number; dw: number; dh: number };

const CARD_W = 260;
// What the page can ask the canvas to do from its bar or its commands. link: start linking from a
// card; the next card clicked, or focused and Entered, is the other end (Esc cancels). false when
// it can't (no such card, or a board where nothing is linked). pickedFrame: the frame picked by its
// name (a click, or Enter on it), for the page's commands; selectFrameCards selects what's inside a
// frame and returns those cards.
export type CanvasHandle = { tidy: () => void; fit: () => void; place: (kind: NodeKind) => void; frame: () => void; focus: (id: string) => void; overview: () => void; zoom: () => number; renameFrame: (id: string) => void; link: (from: string) => boolean; pickedFrame: () => string | null; selectFrameCards: (id: string) => string[] };
// What was right-clicked: a card, a link, a frame, or the empty board at a point.
export type ContextTarget = { kind: "card"; id: string } | { kind: "link"; edge: ArchEdge } | { kind: "frame"; id: string } | { kind: "board"; at: [number, number] };
// A link's kind: what moves along it. Stored as the link's label.
export const LINK_KINDS = ["finds", "tries", "pays"] as const;
// Lines that say what two things mean to each other (src/core/types.ts LINE_KINDS), drawn in their
// own colour whether or not they're in play. Claude's comment hangs off its card by an "about" line.
const MEANING: Record<string, string> = { conflicts: "stroke-destructive/80", opening: "stroke-success/80", backs: "stroke-muted-foreground/45", because: "stroke-muted-foreground/35", about: "stroke-claude/35" };
// Below this zoom the board reads as its frames: each one's totals, and thick arrows between them.
// Below this the board shows each frame as its totals. Low enough that "fit everything" on a
// tidied board with roomy lanes still shows the cards.
const FAR = 0.3;
// Below this zoom a card's own text drops under about 11px, so each card shows just its name and
// its number, drawn at screen size. Fit goes as far out as it needs to show the whole board.
const READABLE = 0.75;
const FIT_MIN = 0.25;
// The board opens whole only if that keeps cards at least this big; otherwise on one section.
const OPEN_MIN = 0.5;
// Room around cards inside a frame, and above it for its name.
const FRAME_PAD = 20;
// Room Tidy leaves above a group inside a section for the group's heading, which reads at screen size.
const GROUP_HEAD = 52;
// How wide Tidy makes a section at least: room for a card's zoomed-out face, which is wider than the
// card itself once the board is fit to the screen.
// How wide Tidy makes each card's place in a cluster, at least: room for its zoomed-out face.
const CELL_MIN = 400;
// Room Tidy leaves at the top of a section's frame for its band: how it's doing, at screen size.
const SECTION_HEAD = 190;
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
// Fit and focus move the view on a short ease-out; zoom keys and exits use the same curve.
const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const wOf = (it: { w?: number } | undefined): number => it?.w ?? CARD_W;
const clampK = (k: number) => Math.min(2, Math.max(0.25, k));
export const edgeKey = (e: ArchEdge) => `${e.from}->${e.to}`;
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
type Box = { x: number; y: number; w: number; h: number };
const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const lerp = (a: View, b: View, t: number): View => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, k: a.k + (b.k - a.k) * t });

export function FreeCanvas({
  items: stored,
  edges,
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
  onLink,
  onUnlink,
  laneOf,
  laneTitle = () => "",
  laneArea,
  sectionOf = (f: BoardFrame) => (f.id.startsWith("lane-") ? Number(f.id.slice(5)) : null),
  laneHead,
  groupTitle,
  frames = [],
  onFrames,
  pins = {},
  onPin,
  ghosts = null,
  ghostLines = null,
  claude = null,
  linkNote,
  onLinkKind,
  frameSummary,
  figureOf,
  faceOf,
  flags = {},
  touched = {},
  hoverBar,
  litPath = null,
  flashes = {},
  selectionBar,
  onContext,
  onZoomChange,
  onPickFrame,
  open = null,
  dim = null,
  handle,
  bar,
  faces = true,
  editable = true,
  fitTop = 96,
}: {
  items: FreeItem[];
  edges: ArchEdge[];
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
  onLink: (from: string, to: string) => void;
  onUnlink: (e: ArchEdge) => void;
  // Where Tidy puts a kind: its lane (left to right) and its place within the lane.
  laneOf: (kind: NodeKind) => [number, number];
  // What Tidy names each lane's frame.
  laneTitle?: (lane: number) => string;
  // A section's area (its pastel), kept on its frame so a renamed or redrawn frame stays that section.
  laneArea?: (lane: number) => Area | undefined;
  // Which section a frame is, if any: a frame is a region, and the cards inside it are that section's.
  sectionOf?: (f: BoardFrame) => number | null;
  // A section's heading under its name (the question it answers, its pastel dot), and the heading of
  // each group inside it ("People", "Rivals"), shown where a section holds more than one.
  // `stats`: how it's doing in a few words, `measured`: how many of its cards something measures, of
  // how many; the band they make at the top of its frame opens the section (`onOpen`).
  laneHead?: (lane: number) => { question: string; dot: string; stats?: string; measured?: [number, number]; onOpen?: () => void } | null;
  groupTitle?: (lane: number, group: number) => string | null;
  // The frames you've drawn, and a change to them: with the cards that move along, so it saves as one edit.
  frames?: BoardFrame[];
  onFrames?: (frames: BoardFrame[], moves: Record<string, [number, number]>) => void;
  // What waits on you, pinned to the card it's about: how many, and what a pin opens.
  pins?: Record<string, number>;
  onPin?: (id: string) => void;
  // Claude's cards waiting for your keep: drawn faded until you keep them.
  ghosts?: Set<string> | null;
  // Lines Claude drew that wait for your keep (from->to): drawn faded, like its cards.
  ghostLines?: Set<string> | null;
  // Claude at work, as a cursor: on the cards it's working on, or the middle of the view.
  claude?: { on: string[]; label: string; color?: string } | null;
  // A card's number ("41 sign-ups"), shown under its name when zoomed out too far to read the card.
  figureOf?: (id: string) => string | null;
  // What a link carries in numbers ("4.2%"), and setting what kind of link it is.
  linkNote?: (e: ArchEdge) => string | null;
  onLinkKind?: (e: ArchEdge, kind: string | null) => void;
  // A frame's totals for the zoomed-out view ("412 visits · 3 sign-ups").
  frameSummary?: (cardIds: string[]) => string;
  // What a card shows of itself when zoomed out past reading: its picture or logo, its number
  // and line, or the buyer's words. Without it the face is the name and figureOf.
  faceOf?: (id: string) => CardFace | null;
  // What's wrong with a card, pinned to its corner: a crossed circle (failing) or a triangle (to look
  // at), named with its words, which also show on hover.
  flags?: Record<string, { level: "fail" | "warn"; text: string }>;
  // Cards an agent touched a moment ago, in that agent's colour.
  touched?: Record<string, { who: string; color: string }>;
  // The one or two things to do with a card, floated over it while the pointer is on it.
  hoverBar?: (id: string) => ReactNode;
  // A path drawn through the board (a buyer's route): these links stay lit with what they carry.
  litPath?: Set<string> | null;
  // A number that just rose on a card, shown floating up off it ("+3 visits"); a dot also runs
  // in along the links that lead to it, so you see which way the result came.
  flashes?: Record<string, string>;
  // The bar that floats over what's selected: its actions, drawn at screen size above the selection.
  selectionBar?: (ids: string[]) => ReactNode;
  // A right-click, with what was under the pointer and where, in window coordinates.
  onContext?: (target: ContextTarget, x: number, y: number) => void;
  // Zoom moved past the overview line (frames as their totals), for the page's hint.
  onZoomChange?: (k: number) => void;
  // The frame picked by its name changed (null: none), so the page's commands can act on it.
  onPickFrame?: (frame: BoardFrame | null) => void;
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
}) {
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ x: 40, y: 40, k: 1 });
  const reduce = useReducedMotion();
  // The view eases to where fit and zoom send it; any hand on the canvas stops that at once.
  const viewNow = useRef(view);
  useLayoutEffect(() => {
    viewNow.current = view;
  });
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
      flight.current = animate(0, 1, { duration: 0.22, ease: EASE_OUT, onUpdate: (t) => setView(lerp(from, to, t)) });
    },
    [reduce],
  );
  const [tool, setTool] = useState<Tool>({ t: "move" });
  const [space, setSpace] = useState(false);
  const [g, setG] = useState<Gesture>(null);
  // The frame picked by its name (Backspace removes it, its cards stay), and the one being renamed.
  const [pickedFrame, setPickedFrame] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  // Picking a card puts the frame down, so the arrow keys move what you picked last.
  const selKey = selected.join("|");
  const [lastSel, setLastSel] = useState(selKey);
  if (selKey !== lastSel) {
    setLastSel(selKey);
    if (selected.length) setPickedFrame(null);
  }
  // A frame moved by the arrow keys, with its cards: where each is going, from where the burst began.
  // Sent as one edit once the keys rest, like card nudges.
  const [frameNudge, setFrameNudge] = useState<{ id: string; at: [number, number]; to: ReadonlyMap<string, [number, number]> } | null>(null);
  const frameNudging = useRef<{ id: string; base: [number, number]; from: Map<string, [number, number]>; dx: number; dy: number; unsent: boolean; timer: number } | null>(null);
  const renameDone = useRef<string | null>(null);
  const pickedOne = pickedFrame ? (frames.find((f) => f.id === pickedFrame) ?? null) : null;
  useEffect(() => onPickFrame?.(pickedOne), [pickedOne, onPickFrame]);
  const descId = useId();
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
  const [hover, setHover] = useState<string | null>(null);
  // The card under the pointer (not while dragging a link): its links come forward and its hover bar shows.
  const [pointerOn, setPointerOn] = useState<string | null>(null);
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
  const [picked, setPicked] = useState<ArchEdge | null>(null);
  // Linking without a drag: the card a link starts from, waiting for the card it goes to. Started
  // from the edge dot (Enter, or a tap) or the page's command; the next card picked ends it.
  const [linkFrom, setLinkFrom] = useState<string | null>(null);
  // The press that picked the other end: its click must not also open that card.
  const linkTap = useRef(false);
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
    const [x, y] = nudge?.get(it.id) ?? frameNudge?.to.get(it.id) ?? it.at;
    return { x: x + dx, y: y + dy, w: wOf(it), h: heights[it.id] ?? 72 };
  };

  // Fit a set of cards in view, never zooming past 100%. With `withFrames`, the frames' top and left
  // edges count too, so a section's name never opens under the top bar or past the left edge; the
  // zoom is still set by the cards, so the board opens readable rather than shrunk to its frames.
  const fitTo = useCallback(
    (list: FreeItem[], instant = false, withFrames = false) => {
      const el = box.current;
      if (!el || !list.length) return;
      const near = withFrames ? frames.filter((f) => list.some((i) => i.at[0] >= f.at[0] && i.at[1] >= f.at[1] && i.at[0] <= f.at[0] + f.size[0] && i.at[1] <= f.at[1] + f.size[1])) : [];
      const x0 = Math.min(...list.map((i) => i.at[0]), ...near.map((f) => f.at[0]));
      const y0 = Math.min(...list.map((i) => i.at[1]), ...near.map((f) => f.at[1]));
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
    [heights, goTo, barRoom, fitTop, frames],
  );
  // Tidy: the board as a bento (core/layout.ts). A card already inside a section's region stays in
  // that section, whatever its kind; the rest go where their kind belongs. Each region is a loose
  // cluster of its groups, and the regions pack into rows.
  const tidy = () => {
    const { at, sections } = bento(
      items.map((it) => {
        const f = frameOf(it.at, frames);
        const own = laneOf(it.kind);
        const held = f ? (sectionOf(f) ?? null) : null;
        // Each card gets room for its zoomed-out face, which is wider than the card once the board is fit.
        return { id: it.id, col: held ?? own[0], group: held !== null && held !== own[0] ? 99 : own[1], w: Math.max(wOf(it), CELL_MIN), h: heights[it.id] ?? 80, y: it.at[1] };
      }),
      { pad: FRAME_PAD + 8, groupHead: GROUP_HEAD, groupGap: 64, sectionHead: laneHead ? SECTION_HEAD : 0, gap: 72, cardGap: 36, stagger: 40, aspect: 2.4 },
    );
    // Then the whole diagram in view, once the board has drawn it where it now sits.
    const placed = items.map((it) => ({ ...it, at: at[it.id] ?? it.at }));
    requestAnimationFrame(() => requestAnimationFrame(() => fitTo(placed)));
    if (!onFrames) return onMove(at);
    // Each section gets a frame named for it; frames you drew yourself stay as they are.
    // Each section's region is its frame: the one that already is that section keeps its name and
    // place in the list, else a new one named for it. Frames that aren't a section stay as they are.
    const regions = sections.map((sc): BoardFrame => {
      const was = frames.find((f) => sectionOf(f) === sc.col);
      const area = laneArea?.(sc.col);
      return { id: was?.id ?? `lane-${sc.col}`, label: was?.label ?? (laneTitle(sc.col) || "Section"), at: [Math.round(sc.x), Math.round(sc.y)], size: [Math.round(sc.w), Math.round(sc.h)], ...(area ? { area } : {}) };
    });
    onFrames([...frames.filter((f) => sectionOf(f) === null), ...regions], at);
  };

  // Frame what's selected: a new frame around it, named so you can rename it.
  const frameSelection = () => {
    const list = items.filter((i) => sel.has(i.id));
    if (!list.length || !onFrames) return;
    const rs = list.map(rect);
    const x0 = Math.min(...rs.map((r) => r.x)) - FRAME_PAD;
    const y0 = Math.min(...rs.map((r) => r.y)) - FRAME_PAD;
    const x1 = Math.max(...rs.map((r) => r.x + r.w)) + FRAME_PAD;
    const y1 = Math.max(...rs.map((r) => r.y + r.h)) + FRAME_PAD;
    let n = frames.length + 1;
    while (frames.some((f) => f.id === `frame-${n}`)) n++;
    const id = `frame-${n}`;
    onFrames([...frames, { id, label: `Frame ${n}`, at: [Math.round(x0), Math.round(y0)], size: [Math.round(x1 - x0), Math.round(y1 - y0)] }], {});
    setRenaming(id);
  };

  // Bring one card to the middle at full size (the catch-up pass walks the board this way).
  const focusCard = (id: string) => {
    const el = box.current;
    const it = items.find((i) => i.id === id);
    if (!el || !it) return;
    goTo({ k: 1, x: el.clientWidth / 2 - it.at[0] - wOf(it) / 2, y: el.clientHeight / 2.6 - it.at[1] });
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
  useImperativeHandle(handle, () => ({ tidy, fit: () => fitTo(items, false, true), place: (kind) => setTool({ t: "place", kind }), frame: frameSelection, focus: focusCard, overview, zoom: () => viewNow.current.k, renameFrame: (id) => setRenaming(id), link: (from) => {
    if (!editable || !items.some((i) => i.id === from)) return false;
    setLinkFrom(from);
    return true;
  }, pickedFrame: () => pickedFrame, selectFrameCards: (id) => {
    const f = frames.find((x) => x.id === id);
    const ids = f ? items.filter((i) => frameOf(i.at, [f])?.id === id).map((i) => i.id) : [];
    if (ids.length) onSelect(ids);
    return ids;
  } }));
  const finishLink = (to: string) => {
    if (linkFrom && to !== linkFrom && !edges.some((x) => x.from === linkFrom && x.to === to)) onLink(linkFrom, to);
    setLinkFrom(null);
  };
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

  // A board too big to read whole opens on one section, at a zoom where names read: the one with
  // the most waiting on you, else the first. Shift+1 still fits everything.
  const opening = useCallback((el: HTMLDivElement) => {
    if (!frames.length) return items;
    const x0 = Math.min(...items.map((i) => i.at[0]));
    const x1 = Math.max(...items.map((i) => i.at[0] + wOf(i)));
    const y0 = Math.min(...items.map((i) => i.at[1]));
    const y1 = Math.max(...items.map((i) => i.at[1] + (heights[i.id] ?? 120)));
    if (Math.min((el.clientWidth - 96) / (x1 - x0), (el.clientHeight - fitTop - barRoom) / (y1 - y0)) >= OPEN_MIN) return items;
    const inside = (f: (typeof frames)[number]) => items.filter((i) => i.at[0] >= f.at[0] && i.at[1] >= f.at[1] && i.at[0] <= f.at[0] + f.size[0] && i.at[1] <= f.at[1] + f.size[1]);
    const held = frames.map((f) => ({ f, cards: inside(f) })).filter((x) => x.cards.length > 0);
    if (!held.length) return items;
    const waiting = (x: (typeof held)[number]) => x.cards.reduce((n, i) => n + (pins[i.id] ?? 0), 0);
    const first = [...held].sort((a, b) => waiting(b) - waiting(a) || a.f.at[1] - b.f.at[1] || a.f.at[0] - b.f.at[0])[0];
    return first?.cards ?? items;
  }, [frames, items, heights, fitTop, barRoom, pins]);
  // Opening a board fits it all in view, or, from a link to one card, centres that card.
  const fitted = useRef("");
  useLayoutEffect(() => {
    const el = box.current;
    if (fitted.current === fitKey || !items.length || !el?.clientWidth) return;
    fitted.current = fitKey;
    const it = focus ? items.find((i) => i.id === focus.id) : undefined;
    if (it) goTo({ k: 1, x: el.clientWidth / 2 - it.at[0] - wOf(it) / 2, y: el.clientHeight / 3 - it.at[1] }, true);
    else fitTo(opening(el), true, true);
  }, [fitKey, items, focus, fitTo, goTo, opening]);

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

  // The arrow keys on a picked frame: it moves with the cards inside it, as a drag by its name does.
  const framesNow = useRef(frames);
  useLayoutEffect(() => {
    framesNow.current = frames;
  });
  const sendFrameNudge = () => {
    const n = frameNudging.current;
    if (!n?.unsent || !onFrames) return;
    window.clearTimeout(n.timer);
    n.unsent = false;
    setHand(new Set(n.from.keys()));
    onFrames(
      framesNow.current.map((f) => (f.id === n.id ? { ...f, at: [n.base[0] + n.dx, n.base[1] + n.dy] } : f)),
      Object.fromEntries([...n.from].map(([id, [x, y]]) => [id, [x + n.dx, y + n.dy] as [number, number]])),
    );
  };
  const sendFrameNow = useRef(sendFrameNudge);
  useLayoutEffect(() => {
    sendFrameNow.current = sendFrameNudge;
  });
  const nudgeFrame = (id: string, dx: number, dy: number) => {
    const f = frames.find((x) => x.id === id);
    if (!f) return;
    let n = frameNudging.current;
    if (n && n.id !== id) {
      sendFrameNudge();
      n = null;
    }
    if (!n) {
      const from = new Map(itemsNow.current.filter((i) => frameOf(i.at, [f])?.id === id).map((i) => [i.id, i.at] as const));
      n = { id, base: f.at, from, dx: 0, dy: 0, unsent: false, timer: 0 };
      frameNudging.current = n;
    }
    n.dx += dx;
    n.dy += dy;
    n.unsent = true;
    window.clearTimeout(n.timer);
    n.timer = window.setTimeout(() => sendFrameNow.current(), NUDGE_REST);
    const { base, from } = n;
    setFrameNudge({ id, at: [base[0] + n.dx, base[1] + n.dy], to: new Map([...from].map(([c, [x, y]]) => [c, [x + n.dx, y + n.dy] as [number, number]])) });
  };
  // Where the board put the frames: once they arrive, they take over from the burst.
  const framesAt = frames.map((f) => `${f.id}@${f.at[0]},${f.at[1]}`).join("|");
  useEffect(() => {
    const n = frameNudging.current;
    if (!n || n.unsent) return;
    frameNudging.current = null;
    setFrameNudge(null);
  }, [framesAt, put]);
  useEffect(() => () => sendFrameNow.current(), []);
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
  const zoomTo = (target: number, instant = false) => {
    const el = box.current;
    if (!el) return;
    const px = el.clientWidth / 2;
    const py = el.clientHeight / 2;
    const v = flight.current ? viewNow.current : view;
    const k = clampK(target);
    goTo({ k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k }, instant);
  };
  // ⌘+ and ⌘− step at once, the way a design tool's zoom keys do. From where the view is going, even
  // mid-ease: quick presses each step further, not the same step again.
  const zoomBy = (f: number) => zoomTo((heading.current ?? view).k * f, true);

  const toWorld = (cx: number, cy: number): [number, number] => {
    const r = box.current?.getBoundingClientRect();
    return [(cx - (r?.left ?? 0) - view.x) / view.k, (cy - (r?.top ?? 0) - view.y) / view.k];
  };

  // Keys, as in a design tool. Ignored while typing or while a dialog is open.
  useKeys(
    (e: KeyboardEvent) => {
      if (typing(e.target) || modalOpen()) return;
      // Single keys (V, N, Shift+1) can be turned off in settings; ⌘ keys, Escape, arrows and space stay.
      if (e.key !== " " && isSingleKey(e) && !singleKeysOn()) return;
      // Anything but another nudge (an undo, a delete) acts on the board with the nudges in.
      if (!e.key.startsWith("Arrow")) {
        sendNudges();
        sendFrameNudge();
      }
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
      // From the keyboard, fit lands at once; the fit button eases.
      else if (e.shiftKey && e.code === "Digit1") fitTo(items, true, true);
      else if (e.shiftKey && e.code === "Digit2") fitTo(items.filter((i) => sel.has(i.id)), true);
      else if (k === "v") setTool({ t: "move" });
      else if (k === "h") setTool({ t: "hand" });
      else if (k === "n" && editable) setTool({ t: "place", kind: "note" });
      else if (k === "c" && editable) setTool({ t: "place", kind: kinds[0]?.kind ?? "audience" });
      else if (k === "f" && selected.length && onFrames) {
        e.preventDefault();
        frameSelection();
      } else if ((e.key === "Backspace" || e.key === "Delete") && pickedFrame && onFrames) {
        e.preventDefault();
        onFrames(frames.filter((f) => f.id !== pickedFrame), {});
        setPickedFrame(null);
      }
      else if (k === "l") {
        // Step through the links touching the selection; Backspace then removes the picked one.
        const touching = edges.filter((x) => sel.has(x.from) || sel.has(x.to));
        if (!touching.length) return;
        const at = picked ? touching.findIndex((x) => edgeKey(x) === edgeKey(picked)) : -1;
        setPicked(touching[(at + 1) % touching.length] ?? null);
      }
      else if ((e.key === "Backspace" || e.key === "Delete") && picked) {
        e.preventDefault();
        onUnlink(picked);
        setPicked(null);
      } else if ((e.key === "Backspace" || e.key === "Delete") && selected.length) {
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
      } else if (e.key.startsWith("Arrow") && pickedFrame && onFrames && editable) {
        // A picked frame moves with its cards, following the hand (Shift for 10).
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const [dx, dy] = e.key === "ArrowLeft" ? [-step, 0] : e.key === "ArrowRight" ? [step, 0] : e.key === "ArrowUp" ? [0, -step] : [0, step];
        nudgeFrame(pickedFrame, dx, dy);
      } else if (e.key.startsWith("Arrow") && selected.length) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const [dx, dy] = e.key === "ArrowLeft" ? [-step, 0] : e.key === "ArrowRight" ? [step, 0] : e.key === "ArrowUp" ? [0, -step] : [0, step];
        nudgeBy(selected, dx, dy);
      } else if (e.key === "Escape") {
        setLinkFrom(null);
        setPicked(null);
        setPickedFrame(null);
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
    // Picking the other end of a link: empty board cancels it.
    if (linkFrom) return setLinkFrom(null);
    setPicked(null);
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
    if (linkFrom && e.button === 0) {
      e.stopPropagation();
      linkTap.current = true;
      finishLink(id);
      return;
    }
    const btn = (e.target as HTMLElement).closest("button, a, input, textarea");
    if (e.button !== 0 || (btn && btn !== e.currentTarget.querySelector("button"))) return;
    e.stopPropagation();
    setPicked(null);
    setPickedFrame(null);
    // Dragging an unselected card moves just it; a selected one moves the whole selection.
    const ids = sel.has(id) ? selected : [id];
    setG({ kind: "move", ids, id, sx: e.clientX, sy: e.clientY, dx: 0, dy: 0, moved: false, additive: e.shiftKey, gx: null, gy: null });
  };

  const onPortDown = (e: RPointerEvent, id: string) => {
    e.stopPropagation();
    box.current?.setPointerCapture(e.pointerId);
    const [x, y] = toWorld(e.clientX, e.clientY);
    setG({ kind: "link", from: id, x, y, x0: x, y0: y });
  };

  const onMovePtr = (e: RPointerEvent) => {
    if (!g) return;
    // No button held means the press ended somewhere we didn't hear it: nothing drags without one.
    if (e.buttons === 0) {
      setG(null);
      setHover(null);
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
    } else {
      const [x, y] = toWorld(e.clientX, e.clientY);
      setG({ ...g, x, y });
      const over = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-card]")?.dataset.card ?? null;
      setHover(over && over !== g.from ? over : null);
    }
  };

  const onUp = () => {
    if (g?.kind === "resize" && onFrames && (Math.abs(g.dw) > 2 || Math.abs(g.dh) > 2))
      onFrames(frames.map((f) => (f.id === g.id ? { ...f, size: [Math.max(200, Math.round(f.size[0] + g.dw)), Math.max(160, Math.round(f.size[1] + g.dh))] } : f)), {});
    if (g?.kind === "frame" && g.moved && onFrames) {
      const dx = Math.round(g.dx);
      const dy = Math.round(g.dy);
      setHand(new Set(g.cards));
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
    if (g?.kind === "link" && hover && !edges.some((x) => x.from === g.from && x.to === hover)) onLink(g.from, hover);
    // A tap on the dot, not a pull: the next card picked is the other end.
    else if (g?.kind === "link" && !hover && Math.abs(g.x - g.x0) + Math.abs(g.y - g.y0) < 4 / view.k) setLinkFrom(g.from);
    if (linkTap.current) {
      linkTap.current = false;
      dragged.current = true;
      setTimeout(() => (dragged.current = false), 0);
    }
    setHover(null);
    setG(null);
  };

  // Links leave a card's right edge and enter the next one's left edge; backwards ones arc over.
  const byId = new Map(items.map((i) => [i.id, i]));
  const path = (e: ArchEdge): { d: string; mx: number; my: number } | null => {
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
      return { d: `M${a.x + a.w},${ay} C${sx + out},${ay} ${sx + out},${by} ${b.x + b.w},${by}`, mx: sx + out * 0.75, my: (ay + by) / 2 };
    }
    if (b.x >= a.x + a.w) {
      const sx = a.x + a.w;
      const dx = Math.max(40, (b.x - sx) / 2);
      return { d: `M${sx},${ay} C${sx + dx},${ay} ${b.x - dx},${by} ${b.x},${by}`, mx: (sx + b.x) / 2, my: (ay + by) / 2 };
    }
    const sx = a.x + a.w / 2;
    const tx = b.x + b.w / 2;
    const top = Math.min(a.y, b.y) - 48;
    return { d: `M${sx},${a.y} C${sx},${top} ${tx},${top} ${tx},${b.y}`, mx: (sx + tx) / 2, my: top + 12 };
  };
  const linking = g?.kind === "link" ? byId.get(g.from) : undefined;
  const pickedPath = picked ? path(picked) : null;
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
          <MenuItem onClick={() => fitTo(items, false, true)}>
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
  // At rest the board draws no links (pen.dev draws objects, not connectors): a selected card draws
  // its own links, the pointer previews them, and Follow path (P) lights a buyer's whole route.
  const litOf = (e: ArchEdge) => sel.has(e.from) || sel.has(e.to) || (pointerOn !== null && !g && (e.from === pointerOn || e.to === pointerOn)) || Boolean(litPath?.has(edgeKey(e)));
  const anyLit = sel.size > 0 || (pointerOn !== null && !g) || Boolean(litPath?.size);
  const compact = faces && view.k < READABLE;
  // What a card covers on the board as drawn: zoomed out, its face at screen size, within its room.
  const faceBox = (it: FreeItem): Box => {
    const r = rect(it);
    if (!compact) return r;
    const rm = room.get(it.id);
    return { x: r.x, y: r.y, w: Math.max(r.w, Math.min((FACE_W + 34) / view.k, rm?.w ?? Infinity)), h: Math.max(r.h, Math.min(FACE_H / view.k, rm?.h ?? Infinity)) };
  };
  // A frame as drawn: where it is with a drag or the arrow keys in progress, pulled by its corner, and
  // grown to hold the cards that belong to it with room to spare, so a card that grew (or was pushed
  // down by one above it) never spills out of its region. On screen only: the file keeps its size.
  const drawnFrame = (f: BoardFrame) => {
    const moving = g?.kind === "frame" && g.id === f.id && g.moved ? [g.dx, g.dy] : [0, 0];
    const base = frameNudge?.id === f.id ? frameNudge.at : f.at;
    const x = base[0] + (moving[0] ?? 0);
    const y = base[1] + (moving[1] ?? 0);
    const grow = g?.kind === "resize" && g.id === f.id ? [g.dw, g.dh] : [0, 0];
    let w = Math.max(200, f.size[0] + (grow[0] ?? 0));
    let h = Math.max(160, f.size[1] + (grow[1] ?? 0));
    for (const it of stored) {
      if (frameOf(it.at, [f])?.id !== f.id) continue;
      const shown = byId.get(it.id);
      if (!shown) continue;
      const r = rect(shown);
      w = Math.max(w, r.x + r.w + 24 - x);
      h = Math.max(h, r.y + r.h + 24 - y);
    }
    return { x, y, w, h };
  };
  // Where Claude's cursor sits: on the first card it's working on, else the middle of the view.
  const claudeAt = (() => {
    if (!claude) return null;
    const it = claude.on.map((id) => byId.get(id)).find(Boolean);
    if (it) {
      const r = rect(it);
      // At the card's lower left, as pen.dev parks a collaborator on the object's corner: the left
      // edge holds at any zoom, where a zoomed-out face is wider than the card's own width.
      return { x: r.x + 8, y: r.y + r.h - 10 };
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
          else if (picked) onContext({ kind: "link", edge: picked }, e.clientX, e.clientY);
          else {
            const [x, y] = toWorld(e.clientX, e.clientY);
            onContext({ kind: "board", at: [Math.round(x), Math.round(y)] }, e.clientX, e.clientY);
          }
        }}
        onKeyDownCapture={(e) => {
          // Tab from the selected card goes to its toolbar (Ask Claude, Follow…), which is drawn after
          // every card; Tab past the toolbar's last button comes back to the card after it.
          if (e.key === "Tab" && !e.altKey && !e.metaKey && !e.ctrlKey) {
            const t = e.target as HTMLElement;
            const bar = box.current?.querySelector<HTMLElement>("[data-bar]");
            const inBar = bar?.contains(t);
            const here = t.closest<HTMLElement>("[data-card]");
            const stops = (el: Element | null | undefined) => [...(el?.querySelectorAll<HTMLElement>("button:not([disabled]), [href], input, [tabindex]:not([tabindex='-1'])") ?? [])];
            if (bar && !e.shiftKey && here && here.dataset.card === selected[selected.length - 1] && !t.closest("[data-port]")) {
              const first = stops(bar)[0];
              if (first) {
                e.preventDefault();
                first.focus();
                return;
              }
            }
            if (bar && inBar) {
              const list = stops(bar);
              const card = box.current?.querySelector<HTMLElement>(`[data-card="${CSS.escape(selected[selected.length - 1] ?? "")}"]`);
              const cards = [...(box.current?.querySelectorAll<HTMLElement>("[data-card]") ?? [])];
              const after = card ? cards[cards.indexOf(card) + 1] : undefined;
              const target = e.shiftKey ? (t === list[0] ? stops(card)[0] : null) : t === list[list.length - 1] ? stops(after)[0] : null;
              if (target) {
                e.preventDefault();
                target.focus();
                return;
              }
            }
          }
          // Picking the other end of a link from the keyboard: Enter or Space on a card ends it there.
          if (!linkFrom || (e.key !== "Enter" && e.key !== " ")) return;
          const t = e.target as HTMLElement;
          const card = t.closest<HTMLElement>("[data-card]")?.dataset.card;
          if (!card || t.closest("[data-port], input, textarea")) return;
          e.preventDefault();
          e.stopPropagation();
          finishLink(card);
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
        aria-label="The board. V to select and move, H or space to pan, N for a note, C for a card, Shift+1 to fit, ⌘A to select all, L to pick a link, Backspace to delete."
        className={cn("canvas-fill relative z-canvas h-full w-full touch-none overflow-hidden select-none", panning ? (g?.kind === "pan" ? "cursor-grabbing" : "cursor-grab") : toolKind || linkFrom ? "cursor-crosshair" : "cursor-default")}
        style={{ backgroundPosition: `${view.x}px ${view.y}px`, backgroundSize: `${16 * view.k}px ${16 * view.k}px` }}
      >
        <div className="absolute top-0 left-0 origin-top-left" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}>
          {frames.map((f) => {
            const { x, y, w: fw, h: fh } = drawnFrame(f);
            const on = pickedFrame === f.id;
            // A section Tidy laid out: its heading says what it answers and how much is in it, and each
            // group in it gets its own heading over its top card.
            const lane = sectionOf(f);
            const head = lane !== null ? (laneHead?.(lane) ?? null) : null;
            const inside = items.filter((i) => frameOf(i.at, [f])?.id === f.id);
            const groups = new Map<number, { x: number; y: number; n: number }>();
            if (lane !== null)
              for (const i of inside) {
                const [c, gi] = laneOf(i.kind);
                if (c !== lane) continue;
                const p = groups.get(gi);
                groups.set(gi, p ? { x: Math.min(p.x, i.at[0]), y: Math.min(p.y, i.at[1]), n: p.n + 1 } : { x: i.at[0], y: i.at[1], n: 1 });
              }
            // Headings read at screen size, down to a point: far out, a region's name shrinks with it
            // rather than taking over the region.
            const ls = 1 / Math.min(1, Math.max(view.k, 0.45));
            return (
              <div key={f.id} className="absolute" style={{ left: x, top: y, width: fw, height: fh }}>
                {/* A section is a soft region, faintly its own colour; any other frame is a dashed outline. */}
                <div
                  aria-hidden="true"
                  className={cn("absolute inset-0 border", lane !== null ? "rounded-frame" : "rounded-tile bg-background/35", on ? "border-selection" : lane !== null ? "border-transparent" : "border-dashed border-(--frame-line)")}
                  style={lane !== null ? { background: `color-mix(in oklab, var(--area-${f.area ?? laneArea?.(lane) ?? "portfolio"}) 16%, var(--canvas, transparent))` } : undefined}
                />
                {head?.stats && (
                  // How the section is doing, and how much of it is measured: opens the section. Only once
                  // something is measured; an empty bar on every section says nothing.
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      head.onOpen?.();
                    }}
                    aria-label={`${f.label}: ${head.stats}. Open the section.`}
                    className="absolute left-4 z-raised origin-top-left rounded-item px-1.5 py-1 text-left outline-none hover:bg-background/60 focus-visible:ring-2 focus-visible:ring-selection"
                    // Under the section's name, inside its region.
                    style={{ top: 16 + 50 * ls, transform: `scale(${ls})`, width: `${(fw - 40) / ls}px` }}
                  >
                    <span className="block truncate text-sm font-medium text-foreground tabular-nums">{head.stats}</span>
                    {head.measured && head.measured[0] > 0 && (
                      <span className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
                        <span className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
                          <span className="block h-full rounded-full bg-foreground/70" style={{ width: `${(head.measured[0] / head.measured[1]) * 100}%` }} />
                        </span>
                        {head.measured[0]}/{head.measured[1]} measured
                      </span>
                    )}
                  </button>
                )}
                {groups.size > 1 &&
                  (() => {
                    // Each heading takes its own room above its group's top card. Cards placed by hand
                    // can leave no room there (another group's card sits on that spot), so a heading
                    // that would land on a card, or on another heading, isn't drawn.
                    const taken: Box[] = [];
                    return [...groups].map(([gi, gp]) => {
                    const title = groupTitle?.(lane ?? 0, gi);
                    if (!title) return null;
                    const lh = 16 * ls;
                    const spot = { x: gp.x, y: gp.y - 6 - lh, w: (title.length + String(gp.n).length + 1) * 7 * ls, h: lh };
                    if (items.some((i) => overlaps(spot, faceBox(i))) || taken.some((b) => overlaps(spot, b))) return null;
                    taken.push(spot);
                    return (
                      <span
                        key={gi}
                        aria-hidden="true"
                        className="pointer-events-none absolute origin-bottom-left text-xs font-medium whitespace-nowrap text-muted-foreground"
                        style={{ left: gp.x - f.at[0], top: gp.y - f.at[1] - 6, transform: `translateY(-100%) scale(${ls})` }}
                      >
                        {title} <span className="font-normal tabular-nums">{gp.n}</span>
                      </span>
                    );
                    });
                  })()}
                {!items.some((i) => frameOf(i.at, [f])) && (
                  // Reads at screen size, like the headings, however far out you are.
                  <span className="pointer-events-none absolute inset-0 grid place-items-center">
                    <span className="text-xs whitespace-nowrap text-muted-foreground" style={{ transform: `scale(${ls})` }}>
                      Drag cards in, or press C here
                    </span>
                  </span>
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
                      // Back to the frame's name afterwards, so the keyboard carries on from there.
                      if (e.key === "Enter" || e.key === "Escape") renameDone.current = f.id;
                      if (e.key === "Enter") e.currentTarget.blur();
                      if (e.key === "Escape") setRenaming(null);
                    }}
                    className="absolute -top-6 left-0 h-5 w-56 rounded-item bg-background px-1 text-xs text-foreground ring-1 ring-selection outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    data-frame={f.id}
                    aria-pressed={on}
                    aria-label={`Frame ${f.label}, ${plural(inside.length, "card")}`}
                    aria-describedby={`${descId}-${f.id}`}
                    ref={(el) => {
                      if (el && renameDone.current === f.id) {
                        renameDone.current = null;
                        el.focus();
                      }
                    }}
                    onKeyDown={(e) => {
                      // Enter or Space picks it, as a click does; F2, or Enter once it's picked, renames it.
                      const rename = e.key === "F2" || (e.key === "Enter" && on);
                      if (!rename && e.key !== "Enter" && e.key !== " ") return;
                      e.preventDefault();
                      // The board's own keys (space to pan) don't also take it.
                      e.stopPropagation();
                      setPicked(null);
                      setPickedFrame(f.id);
                      if (rename && onFrames) setRenaming(f.id);
                    }}
                    onPointerDown={(e) => {
                      if (panning || e.button !== 0) return;
                      e.stopPropagation();
                      setPicked(null);
                      setPickedFrame(f.id);
                      const inside = items.filter((i) => frameOf(i.at, [f])?.id === f.id).map((i) => i.id);
                      setG({ kind: "frame", id: f.id, cards: inside, sx: e.clientX, sy: e.clientY, dx: 0, dy: 0, moved: false });
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      setRenaming(f.id);
                    }}
                    className={cn(
                      // Above the cards, on its own ground, so a big card never covers a section's name.
                      "absolute z-raised flex cursor-grab flex-wrap items-baseline gap-x-1.5 rounded-item px-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-selection",
                      // A section's name sits inside its region, top left; any other frame's sits above it.
                      head ? "top-4 left-5 origin-top-left" : "bottom-full left-0 mb-1.5 origin-bottom-left",
                      !head && "truncate",
                      head ? "text-base" : "text-xs",
                      on ? "bg-selection-ink text-background" : head ? "bg-background/90 text-foreground" : "text-muted-foreground hover:text-foreground",
                    )}
                    // The frame's name reads at screen size however far out you are.
                    style={{ transform: `scale(${ls})`, maxWidth: `${(head ? fw - 40 : f.size[0]) / ls}px` }}
                  >
                    {head && <span aria-hidden="true" className={cn("size-2 shrink-0 self-center rounded-full", head.dot)} />}
                    <span className="font-medium">{f.label}</span>
                    {head && <span className={cn("tabular-nums", on ? "text-background/80" : "text-muted-foreground")}>{inside.length}</span>}
                    {head && <span className={cn("basis-full truncate text-sm", on ? "text-background/80" : "text-muted-foreground")}>{head.question}</span>}
                  </button>
                )}
                <span id={`${descId}-${f.id}`} hidden>
                  {[head?.question, onFrames && editable ? "Enter to pick, F2 to rename, arrow keys to move" : "Enter to pick"].filter(Boolean).join(". ")}
                </span>
              </div>
            );
          })}
          <svg className={cn("pointer-events-none absolute top-0 left-0 overflow-visible transition-opacity duration-200", gliding && "opacity-0")} width="1" height="1" aria-hidden="true">
            {edges.map((e) => {
              const p = path(e);
              if (!p) return null;
              const on = picked && edgeKey(picked) === edgeKey(e);
              const lit = litOf(e);
              const ghost = ghostLines?.has(`${e.from}->${e.to}`);
              // No link is drawn until it's in play: a selected card's own links, under the pointer, or
              // picked. A conflict or an opening Claude flagged stays: that's the point of drawing it.
              if (!on && !lit && e.label !== "conflicts" && e.label !== "opening") return null;
              return (
                <g key={edgeKey(e)} className={cn(far && "hidden", ghost && "opacity-45")}>
                  <path d={p.d} fill="none" strokeWidth={(on ? 2.5 : lit ? 2 : MEANING[e.label ?? ""] ? 1.6 : 1) / Math.max(view.k, 0.5)} strokeDasharray={e.label === "tries" || e.label === "opening" ? "5 4" : e.label === "backs" || e.label === "about" ? "2 4" : undefined} className={cn("transition-[stroke,opacity] duration-150", on || lit ? "stroke-selection" : MEANING[e.label ?? ""] ?? (anyLit ? "stroke-muted-foreground/10" : "stroke-muted-foreground/25"))} />
                  <path
                    d={p.d}
                    fill="none"
                    strokeWidth={14}
                    className="pointer-events-auto cursor-pointer stroke-transparent"
                    onPointerDown={(ev) => {
                      ev.stopPropagation();
                      setPicked(e);
                    }}
                    onContextMenu={(ev) => {
                      if (!onContext) return;
                      ev.preventDefault();
                      ev.stopPropagation();
                      setPicked(e);
                      onContext({ kind: "link", edge: e }, ev.clientX, ev.clientY);
                    }}
                  />
                </g>
              );
            })}
            {linking && g?.kind === "link" && <path d={`M${rect(linking).x + rect(linking).w},${rect(linking).y + 28} L${g.x},${g.y}`} fill="none" strokeWidth={1.5} strokeDasharray="5 4" className="stroke-foreground" />}
            {/* A result just landed: a dot runs in along each link that leads to its card. */}
            {!far &&
              !reduced &&
              edges.map((e) => {
                const f = flashes[e.to];
                const p = f ? path(e) : null;
                if (!f || !p) return null;
                return (
                  <circle key={`run-${edgeKey(e)}-${f}`} r={5 / Math.max(view.k, 0.5)} className="fill-success" opacity="0">
                    <animateMotion dur="1.4s" path={p.d} fill="freeze" calcMode="spline" keyTimes="0;1" keySplines="0.4 0 0.2 1" />
                    <animate attributeName="opacity" dur="1.6s" values="0;1;1;0" keyTimes="0;0.1;0.85;1" fill="freeze" />
                  </circle>
                );
              })}
          </svg>
          {/* Each frame's corner, above the links so a link running past never takes the grab. Pull
              it to make the frame hold more of the board, or less. */}
          {editable &&
            onFrames &&
            frames.map((f) => {
              const d = drawnFrame(f);
              const right = d.x + d.w;
              const bottom = d.y + d.h;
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
                  className="absolute grid size-6 cursor-nwse-resize place-items-center rounded-full text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
                  style={{ left: right - 28 * hs, top: bottom - 28 * hs, transform: `scale(${hs})`, transformOrigin: "top left" }}
                >
                  <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
                    <path d="M17 8v9H8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  </svg>
                </span>
              );
            })}

          {/* What each typed link is, and what it carries, at its middle. */}
          {!far &&
            edges.map((e) => {
              const note = linkNote?.(e) ?? null;
              if (!e.label && !note) return null;
              const p = path(e);
              if (!p) return null;
              const lit = litOf(e) || (picked && edgeKey(picked) === edgeKey(e));
              // A conflict or an opening always says what it is: that's the point of drawing it.
              const loud = e.label === "conflicts" || e.label === "opening";
              // What a link carries is said only on the links in play, and at a size you can read.
              if (!lit && !loud) return null;
              if (e.label === "about") return null;
              return (
                <span key={`lbl-${edgeKey(e)}`} aria-hidden={!loud} className={cn("pointer-events-none absolute z-card-selected rounded-full bg-background px-2 py-0.5 text-xs font-medium whitespace-nowrap shadow-card", e.label === "conflicts" ? "text-destructive" : e.label === "opening" ? "text-success-ink" : "text-selection-ink")} style={{ left: p.mx, top: p.my, transform: `translate(-50%, -50%) scale(${1 / Math.max(view.k, 0.4)})` }}>
                  {loud ? (e.says ?? (e.label === "conflicts" ? "these disagree" : "an opening")) : [e.label, e.says, note].filter(Boolean).join(" · ")}
                </span>
              );
            })}

          {/* Zoomed out: each frame is its totals, and links between frames are thick arrows with how many. */}
          {far &&
            (() => {
              const inFrame = new Map(items.map((i) => [i.id, frameOf(i.at, frames)?.id ?? null]));
              const flows = new Map<string, { a: BoardFrame; b: BoardFrame; n: number }>();
              for (const e of edges) {
                const a = frames.find((f) => f.id === inFrame.get(e.from));
                const b = frames.find((f) => f.id === inFrame.get(e.to));
                if (!a || !b || a.id === b.id) continue;
                const k2 = `${a.id}>${b.id}`;
                flows.set(k2, { a, b, n: (flows.get(k2)?.n ?? 0) + 1 });
              }
              return (
                <>
                  <svg className="pointer-events-none absolute top-0 left-0 overflow-visible" width="1" height="1" aria-hidden="true">
                    {[...flows.values()].map(({ a, b, n }) => {
                      const ax = a.at[0] + a.size[0];
                      const ay = a.at[1] + a.size[1] / 2;
                      const bx = b.at[0];
                      const by = b.at[1] + b.size[1] / 2;
                      const back = bx < ax;
                      const d = back ? `M${a.at[0] + a.size[0] / 2},${a.at[1]} C${a.at[0] + a.size[0] / 2},${Math.min(a.at[1], b.at[1]) - 160} ${b.at[0] + b.size[0] / 2},${Math.min(a.at[1], b.at[1]) - 160} ${b.at[0] + b.size[0] / 2},${b.at[1]}` : `M${ax},${ay} C${(ax + bx) / 2},${ay} ${(ax + bx) / 2},${by} ${bx},${by}`;
                      return <path key={`${a.id}>${b.id}`} d={d} fill="none" strokeLinecap="round" strokeWidth={Math.min(28, 6 + n * 4)} className="stroke-foreground/15" />;
                    })}
                  </svg>
                  {[...flows.values()].map(({ a, b, n }) => (
                    <span key={`n-${a.id}>${b.id}`} className="pointer-events-none absolute z-raised -translate-x-1/2 -translate-y-1/2 rounded-full bg-background px-3 py-1 text-[20px] font-medium whitespace-nowrap shadow-card" style={{ left: (a.at[0] + a.size[0] + b.at[0]) / 2, top: (a.at[1] + a.size[1] / 2 + b.at[1] + b.size[1] / 2) / 2 }}>
                      {n} {n === 1 ? "link" : "links"}
                    </span>
                  ))}
                  {frames.map((f) => {
                    const ids = items.filter((i) => inFrame.get(i.id) === f.id).map((i) => i.id);
                    return (
                      <div key={`sum-${f.id}`} className="pointer-events-none absolute flex flex-col items-center justify-center gap-3 rounded-frame bg-background/90 p-8 text-center shadow-card" style={{ left: f.at[0], top: f.at[1], width: f.size[0], height: f.size[1] }}>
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
              // Your own hand: a drag, a frame dragged with its cards, or the arrow keys. These follow at once.
              const held = (g?.kind === "move" && g.moved && g.ids.includes(it.id)) || (g?.kind === "frame" && g.moved && g.cards.includes(it.id)) || Boolean(nudge?.has(it.id)) || Boolean(frameNudge?.to.has(it.id));
              return (
                <CardShell
                  key={it.id}
                  id={it.id}
                  x={r.x}
                  y={r.y}
                  w={r.w}
                  held={held}
                  className={cn(held ? "z-card-drag" : on && "z-card-selected")}
                  face={cn(held && "opacity-90", (hover === it.id || linkFrom === it.id || (linkFrom && pointerOn === it.id)) && "rounded-panel ring-2 ring-selection", dim && !dim.has(it.id) && "opacity-25", ghosts?.has(it.id) && !on && "opacity-55 saturate-50")}
                  onPointerDown={(e) => onCardDown(e, it.id)}
                  onPointerEnter={() => enterCard(it.id)}
                  onPointerLeave={leaveCard}
                >
                  {compact ? (
                    <>
                      {/* The card stays (its size, its button, its name for assistive tech); its face shows at screen size on top. */}
                      <div className="peer opacity-0">{renderCard(it.id)}</div>
                      <CompactFace label={it.label} figure={figureOf?.(it.id) ?? null} face={faceOf?.(it.id) ?? null} k={view.k} h={r.h} room={room.get(it.id) ?? null} on={on} working={claude?.on.includes(it.id) ? (claude.color ?? "var(--claude)") : null} />
                    </>
                  ) : (
                    renderCard(it.id)
                  )}
                  {touched[it.id] && (
                    // An agent touched this a moment ago: its colour, faintly, and its name.
                    <span aria-hidden="true" className="pointer-events-none absolute -inset-1 rounded-[22px] ring-2" style={{ ["--tw-ring-color" as string]: `color-mix(in oklch, ${touched[it.id]?.color} 55%, transparent)`, boxShadow: `0 0 24px color-mix(in oklch, ${touched[it.id]?.color} 30%, transparent)` }}>
                      <span className="absolute -bottom-2.5 left-3 origin-top-left rounded-full px-1.5 py-px text-xs font-medium whitespace-nowrap text-background" style={{ background: touched[it.id]?.color, transform: `scale(${1 / Math.max(view.k, 0.4)})` }}>
                        {touched[it.id]?.who}
                      </span>
                    </span>
                  )}
                  {!compact && claude?.on.includes(it.id) && (
                    // What an agent is working on, outlined in its colour with a dashed line, as pen.dev
                    // marks the object a collaborator is editing. Inside the card, so it fits any face.
                    <span aria-hidden="true" className="pointer-events-none absolute -inset-1.5 rounded-frame border-[1.5px] border-dashed" style={{ borderColor: claude.color ?? "var(--claude)" }} />
                  )}
                  {flags[it.id] && !pins[it.id] && (() => {
                    // A failing check is a crossed circle, one to look at a warning triangle (as in the
                    // checks list): told apart by shape, not only by red and amber. Its words are its
                    // name, and it opens the card, where the checks are.
                    const fl = flags[it.id];
                    if (!fl) return null;
                    const fail = fl.level === "fail";
                    const Glyph = fail ? CircleX : TriangleAlert;
                    return (
                      <Tooltip label={fl.text}>
                        <button
                          type="button"
                          data-inner
                          aria-label={`${fail ? "Failing check" : "Check to look at"}: ${fl.text}`}
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpen(it.id);
                          }}
                          className="absolute -top-2 -left-2 z-raised grid size-4 origin-center place-items-center rounded-full bg-background outline-none focus-visible:ring-2 focus-visible:ring-selection"
                          style={{ transform: `scale(${1 / Math.max(view.k, 0.5)})` }}
                        >
                          <Glyph aria-hidden="true" strokeWidth={2.25} className={cn("size-4", fail ? "text-destructive" : "text-warning-ink")} />
                        </button>
                      </Tooltip>
                    );
                  })()}
                  <AnimatePresence>
                    {flashes[it.id] && (
                      <motion.span
                        key={flashes[it.id]}
                        role="status"
                        initial={{ opacity: 0, y: 6, scale: 0.9 }}
                        animate={{ opacity: 1, y: -18, scale: 1 }}
                        exit={{ opacity: 0, y: -30 }}
                        transition={{ type: "spring", duration: 0.35, bounce: 0.15 }}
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
                      className="absolute -top-3 -right-3 z-raised grid size-7 place-items-center rounded-[14px_14px_14px_4px] bg-foreground text-xs font-semibold text-background shadow-card outline-none transition-transform duration-150 [@media(hover:hover)]:hover:scale-110 focus-visible:ring-2 focus-visible:ring-selection"
                    >
                      {pins[it.id]}
                    </button>
                  ) : null}
                  {editable && <Tooltip label="Drag to another card to link them, or press and pick one">
                    <button
                      type="button"
                      data-inner
                      data-port
                      // Out of the Tab order: each card would cost two stops. ⌘K "Link two cards" does it by keyboard.
                      tabIndex={-1}
                      aria-label={`Link from “${unquote(it.label)}”`}
                      aria-pressed={linkFrom === it.id}
                      onPointerDown={(e) => onPortDown(e, it.id)}
                      onClick={(e) => {
                        // Enter or Space (a pointer press is the pull, handled above).
                        e.stopPropagation();
                        if (e.detail === 0) setLinkFrom(linkFrom === it.id ? null : it.id);
                      }}
                      className={cn(
                        "absolute top-5 -right-1.5 size-3 cursor-crosshair rounded-full border-2 bg-background outline-none transition-opacity duration-150 group-hover:opacity-100 before:absolute before:-inset-2 before:content-[''] hover:border-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-selection",
                        linkFrom === it.id ? "border-selection bg-selection opacity-100" : "border-muted-foreground/60",
                        on || linkFrom === it.id ? "opacity-100" : "opacity-0",
                      )}
                      // Zoomed out, it keeps a size a finger or pointer can hit, like the check flags.
                      style={{ transform: `scale(${1 / Math.max(view.k, 0.5)})` }}
                    />
                  </Tooltip>}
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
                <span className="flex origin-top-left items-start" style={{ transform: `scale(${1 / Math.max(view.k, 0.3)})` }}>
                  <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" className="drop-shadow-sm">
                    <path d="M2 1.5 L15 8 L9 9.5 L6.5 16 Z" className="stroke-background" style={{ fill: claude.color ?? "var(--claude)" }} strokeWidth="1.5" strokeLinejoin="round" />
                  </svg>
                  {/* pen.dev's collaborator tag: a small square-cornered label at the arrow's tail, saying what it's doing. */}
                  <span className="mt-3.5 -ml-1.5 rounded-[3px] px-1.5 py-px text-xs font-medium whitespace-nowrap text-background shadow-card" style={{ background: claude.color ?? "var(--claude)" }}>{claude.label}</span>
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
            // The same for a group's heading ("People 3"): it sits just above its top card, so a bar over
            // that card would cover it.
            const ls = 1 / Math.min(1, Math.max(view.k, 0.45));
            const heads = items
              .filter((i) => sel.has(i.id))
              .flatMap((i) => {
                const f = frameOf(i.at, frames);
                const lane = f ? sectionOf(f) : null;
                if (!f || lane === null) return [];
                const [c, gi] = laneOf(i.kind);
                if (c !== lane) return [];
                const above = items.some((o) => o.id !== i.id && o.at[1] < i.at[1] && frameOf(o.at, [f])?.id === f.id && laneOf(o.kind)[0] === c && laneOf(o.kind)[1] === gi);
                return above ? [] : [i.at[1] - 6 - 18 * ls];
              });
            const top = Math.min(y, ...under.map((f) => f.at[1] - 26), ...heads);
            // Over a heading the bar sits close to it, inside the room Tidy leaves between the section's
            // question and the group, rather than reaching up onto the question.
            const gap = heads.length && top === Math.min(...heads) ? 2 : 12;
            return (
              <div ref={measureBar} data-bar className="absolute z-card-drag" style={{ left: x, top, transform: `translate(-50%, calc(-100% - ${gap / view.k}px)) scale(${1 / view.k})`, transformOrigin: "50% 100%" }} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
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
            return (
              <div
                data-bar
                className="absolute z-card-drag"
                style={{ left: r.x + r.w / 2, top: r.y, transform: `translate(-50%, calc(-100% - ${6 / view.k}px)) scale(${1 / view.k})`, transformOrigin: "50% 100%" }}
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

          {picked && pickedPath && (
            <div className="absolute z-card-drag flex origin-center items-center gap-1 rounded-full bg-background p-1 shadow-float ring-1 ring-border" style={{ left: pickedPath.mx, top: pickedPath.my, transform: `translate(-50%, -50%) scale(${1 / view.k})` }} onPointerDown={(e) => e.stopPropagation()}>
              {onLinkKind && (
                <span role="radiogroup" aria-label="What this link is" className="flex items-center gap-0.5">
                  {LINK_KINDS.map((k) => (
                    <button
                      key={k}
                      type="button"
                      role="radio"
                      aria-checked={picked.label === k}
                      onClick={() => {
                        const next = picked.label === k ? null : k;
                        onLinkKind(picked, next);
                        setPicked({ ...picked, label: next ?? undefined });
                      }}
                      className={cn("h-7 rounded-full px-2.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-selection", picked.label === k ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted hover:text-foreground")}
                    >
                      {k}
                    </button>
                  ))}
                </span>
              )}
              <Tooltip label="Remove this link" keys="⌫">
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 rounded-full"
                  aria-label="Remove link"
                  onClick={() => {
                    onUnlink(picked);
                    setPicked(null);
                  }}
                >
                  <X />
                </Button>
              </Tooltip>
            </div>
          )}
        </div>

        {items.length === 0 && <p className="pointer-events-none absolute inset-x-0 top-1/3 text-center text-sm text-muted-foreground">Empty canvas. C for a card, N for a note.</p>}

        {/* Picking the other end of a link: what to do, just above the bar. */}
        {linkFrom && byId.has(linkFrom) && (
          <div
            role="status"
            data-bar
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute left-1/2 z-bar flex max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-2 rounded-full bg-background py-1 pr-1 pl-3.5 text-sm text-foreground shadow-float ring-1 ring-border"
            style={{ bottom: barRoom }}
          >
            <span className="min-w-0 truncate">
              Link “{unquote(faceName(byId.get(linkFrom)?.label ?? ""))}” to: click a card, or Tab to one and press Enter
            </span>
            <Button size="sm" variant="ghost" className="h-7 px-2.5" onClick={() => setLinkFrom(null)}>
              Cancel <kbd className="font-sans text-xs text-muted-foreground">Esc</kbd>
            </Button>
          </div>
        )}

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
      exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.16, ease: EASE_OUT } }}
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
function CompactFace({ label, figure, face, k, h, room, on, working = null }: { label: string; figure: string | null; face: CardFace | null; k: number; h: number; room: { w: number; h: number } | null; on: boolean; working?: string | null }) {
  // On screen: at least the card's own box; at most a readable width and three 16px lines, within
  // the room it has. In between, as big as the name needs. A picture or logo sits to the left.
  const pic = face?.image ?? face?.logo ?? null;
  const min = CARD_W * k;
  const maxW = Math.max(min, Math.min(FACE_W + (pic ? 34 : 0), (room?.w ?? COL) * k - 12));
  const maxH = Math.max(h * k, Math.min(FACE_H, (room?.h ?? Infinity) * k - 6));
  const lines = Math.max(1, Math.floor((maxH - 4) / 16));
  const shape = face?.shape ?? null;
  const Icon = face?.icon ?? null;
  const name = shape === "bubble" ? `“${unquote(faceName(label))}”` : faceName(label);
  // The name comes first: with room for two lines, a name that needs both gets them, and the number
  // waits for a third. About 6.6px a character at 12px; the picture or icon takes 36px.
  const oneLine = name.length * 6.6 <= maxW - (pic || Icon ? 52 : 16);
  const quoteOrFigure = face?.quote ? `“${face.quote}”` : (face?.line ?? figure);
  const line = quoteOrFigure && (lines >= 3 || (lines === 2 && oneLine)) ? quoteOrFigure : null;
  const nameLines = line ? lines - 1 : lines;
  const round = shape === "pill" ? "rounded-full" : "rounded-item";
  return (
    <div
      aria-hidden="true"
      className={cn(
        // Keyboard focus is on the card hidden under this face (its peer): the face shows the ring.
        "pointer-events-none absolute top-0 left-0 z-raised overflow-hidden bg-background shadow-card peer-has-[:focus-visible]:ring-2 peer-has-[:focus-visible]:ring-selection",
        // A pill is a pill only while it's one line high; taller, its curve would cut its words.
        shape === "pill" ? (h * k > 48 ? "rounded-panel" : "rounded-full") : shape === "bubble" ? "rounded-[14px_14px_14px_4px]" : shape === "statement" ? "rounded-item border-l-[3px] border-foreground" : "rounded-panel",
        on && "ring-2 ring-selection",
      )}
      // An agent working on it: a dashed outline in its colour (an outline, so overflow never clips it).
      style={working ? { outline: `2px dashed ${working}`, outlineOffset: 3 } : undefined}
    >
      {/* zoom, not a transform, so the face's box follows the name at screen size. */}
      <div className={cn("flex w-max items-center gap-2 py-0.5", shape === "pill" ? "pr-3 pl-1" : "px-2")} style={{ zoom: 1 / k, minWidth: min, maxWidth: maxW, minHeight: h * k, maxHeight: maxH }}>
        {face?.image ? (
          <img src={face.image} alt="" draggable={false} className={cn("size-7 shrink-0 object-cover object-top outline-1 -outline-offset-1 outline-black/10", shape === "pill" ? "rounded-full" : "rounded-item")} />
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
          {/* A long word (a domain) breaks rather than running out of the face, so a cut always ends on "…". */}
          <span className={cn("block text-xs leading-4 wrap-break-word text-foreground", shape === "statement" ? "font-semibold" : shape === "bubble" ? "italic" : "font-medium", nameLines >= 3 ? "line-clamp-3" : nameLines === 2 ? "line-clamp-2" : "truncate")}>{breakable(name)}</span>
          {line && (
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

// A long name like "rodentradar.com home page" may break after a dot or slash, never mid-word.
const breakable = (name: string) => name.split(/(?<=[./])(?=\w)/).flatMap((part, i) => (i ? [<wbr key={i} />, part] : [part]));
