// The branches view: your market drawn from what it is, not arranged by hand (docs/intent.md). Main in
// the middle, each branch a lane: its prediction, its stages as a run graph (asked, told, tried,
// paid) with bands as wide as the people who got through, and its count over time against what it
// predicts, every lane on the same scale so they compare at a glance. Zoomed out a lane is its name
// and verdict; zoomed in, its people and their words. It opens on what each branch needs from you
// (the rail beside it keeps the whole Inbox), and how your predictions have done so far.
//
// Over it sits the scratch layer: your own notes, free-form, kept in a JSON Canvas file beside the
// .tract file (Obsidian opens it). Double-click the canvas to write one. The lanes are a read model;
// what changes the market (a prediction, a merge) is written to the .tract file and the lanes redraw.

import { branchNotes, laneOrder, mainOf, type Branch, type BranchDecision, type BranchPerson, type Calibration } from "@core/branches.ts";
import { betWritten } from "@core/betsentence.ts";
import { localDay } from "@core/dates.ts";
import { ownVsMain } from "@core/offers.ts";
import type { RelationshipStage } from "@core/relationships.ts";
import { EMPTY_CANVAS, noteId, type CanvasNode, type JsonCanvas } from "@core/scratch.ts";
import { Maximize, Minus, Plus, StickyNote, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toast } from "@/components/ui/toast";
import { Tooltip } from "@/components/ui/tooltip";
import { api } from "@/lib/api";
import { cn, plural } from "@/lib/utils";
import { groupsLine, Prediction } from "./Compare";
import { FIND_PEOPLE } from "../story/plain";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";

// The stages a person moves through on a branch, in order, in plain words.
const STAGES: { id: Exclude<RelationshipStage, "left">; label: string }[] = [
  { id: "asked", label: "Asked" },
  { id: "told", label: "Told" },
  { id: "tried", label: "Tried" },
  { id: "paid", label: "Paid" },
];

// World geometry, in canvas units.
const HEAD_W = 324;
const NODE_W = 132;
const NODE_H = 136;
const BAND = 48;
const CHART_W = 224;
const STAGES_X = HEAD_W + 40;
const CHART_X = STAGES_X + STAGES.length * NODE_W + (STAGES.length - 1) * BAND + 40;
const LANE_W = CHART_X + CHART_W;
const LANE_H = 200;
const LANE_GAP = 28;
// Zoomed out past this, a lane is its name and verdict; zoomed in past NEAR, its people by name.
const FAR = 0.55;
const NEAR = 1.25;

type View = { x: number; y: number; k: number };
const clampK = (k: number) => Math.min(2.5, Math.max(0.2, k));

const TONE: Record<Branch["verdict"]["tone"], string> = { ahead: "bg-success", behind: "bg-destructive", early: "bg-warning", none: "bg-border", done: "bg-muted-foreground" };
const STATUS: Record<Branch["status"], string> = { draft: "Draft", live: "Live", killed: "Killed", merged: "Merged" };

export function Branches({
  product,
  pages,
  blocked,
  waiting,
  looking,
  onOpenBranch,
  onFind,
  onChanged,
}: {
  product: string;
  // The GTM pages, so a change to them reads the branches again.
  pages: unknown;
  // Drafts that can't go out yet on each branch, by branch id, with the first reason.
  blocked: Record<string, { n: number; why: string }>;
  // What waits on you about a branch, from the one waiting list, each with its branch and its words there.
  waiting: { id: string; branch: string; text: string; call: boolean; write: boolean }[];
  // Searches for people filed and not finished, by the card they are for: waiting for an agent, or on it now.
  looking: Record<string, "open" | "running">;
  onOpenBranch: (id: string) => void;
  // Ask Claude for people on a branch, for the card it finds them for when it has one.
  onFind: (branch: string, card: string | null) => void;
  onChanged: () => void;
}) {
  const [branches, setBranches] = useState<Branch[] | null>(null);
  const [calibration, setCalibration] = useState<Calibration | null>(null);
  // Which branch each card is on, whichever one is open.
  const [cards, setCards] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const read = useCallback(
    () =>
      api.branches(product).then(
        (r) => {
          setBranches(r.branches);
          setCalibration(r.calibration);
          setCards(r.cards);
          setError(null);
        },
        (e: Error) => setError(e.message),
      ),
    [product],
  );
  useEffect(() => {
    void read();
  }, [read, pages]);

  // The branch whose prediction form is open: from its own button, or from the list of what waits.
  const [predicting, setPredicting] = useState<string | null>(null);
  const lanes = useMemo(() => laneOrder(branches ?? []), [branches]);
  // One scale for every lane's chart: the biggest number any of them predicts or reached.
  const top = Math.max(1, ...lanes.map((b) => Math.max(b.prediction?.of ?? 0, b.n)));
  const today = localDay();

  // ---- Pan and zoom ----
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ x: 40, y: 140, k: 0.8 });
  const [size, setSize] = useState({ w: 1200, h: 800 });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  // ---- The scratch layer ----
  const [scratch, setScratch] = useState<JsonCanvas>(EMPTY_CANVAS);
  // The newest notes, ahead of React's next render: every edit builds on this, and every save sends it.
  const latest = useRef<JsonCanvas>(EMPTY_CANVAS);
  const put = useCallback((next: JsonCanvas) => {
    latest.current = next;
    setScratch(next);
  }, []);
  const version = useRef("");
  const dirty = useRef(false);
  const [showNotes, setShowNotes] = useState(true);
  const [picked, setPicked] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const loadScratch = useCallback(
    () =>
      api.scratch(product).then(
        (r) => {
          if (dirty.current) return;
          version.current = r.version;
          put(r.canvas);
        },
        () => undefined,
      ),
    [product, put],
  );
  useEffect(() => {
    void loadScratch();
    // The file is yours too: an edit in Obsidian or by an agent shows up here within a few seconds.
    const t = setInterval(() => void loadScratch(), 4000);
    return () => clearInterval(t);
  }, [loadScratch]);
  // One write at a time, each on the version the last one returned: an edit made while a write is out
  // waits for it instead of racing it into a refusal. Only a change from elsewhere is refused.
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const writing = useRef(false);
  const again = useRef(false);
  const flush = useCallback(async () => {
    if (writing.current) {
      again.current = true;
      return;
    }
    writing.current = true;
    try {
      do {
        again.current = false;
        version.current = (await api.writeScratch(product, latest.current, version.current)).version;
      } while (again.current);
      dirty.current = false;
    } catch (e) {
      dirty.current = false;
      toast.show((e as Error).message);
      void loadScratch();
    } finally {
      writing.current = false;
    }
  }, [product, loadScratch]);
  const save = useCallback(
    (next: JsonCanvas) => {
      put(next);
      dirty.current = true;
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => void flush(), 500);
    },
    [put, flush],
  );
  const change = (id: string, patch: Partial<CanvasNode>) => {
    const s = latest.current;
    save({ ...s, nodes: s.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)) });
  };
  const removeNote = (id: string) => {
    const s = latest.current;
    save({ ...s, nodes: s.nodes.filter((n) => n.id !== id), edges: s.edges.filter((e) => e.fromNode !== id && e.toNode !== id) });
    setPicked(null);
    setEditing(null);
  };

  const toWorld = (cx: number, cy: number): [number, number] => {
    const r = box.current?.getBoundingClientRect();
    return [(cx - (r?.left ?? 0) - view.x) / view.k, (cy - (r?.top ?? 0) - view.y) / view.k];
  };
  const addNote = (at?: [number, number]) => {
    // From the button: beside the lanes, under the notes already there, so it never covers a lane.
    const beside = scratch.nodes.filter((m) => m.x >= LANE_W);
    const [x, y] = at ?? [LANE_W + 40, beside.length ? Math.max(...beside.map((m) => m.y + m.height)) + 20 : 0];
    const n: CanvasNode = { id: noteId(), type: "text", x: Math.round(x), y: Math.round(y), width: 220, height: 120, text: "" };
    save({ ...latest.current, nodes: [...latest.current.nodes, n] });
    // Bring it into view when it landed off screen.
    const sx = view.x + n.x * view.k;
    const sy = view.y + n.y * view.k;
    if (sx < 0 || sy < 0 || sx + n.width * view.k > size.w || sy + n.height * view.k > size.h) setView((v) => ({ ...v, x: size.w - 40 - (n.x + n.width) * v.k, y: size.h / 2 - (n.y + n.height / 2) * v.k }));
    setShowNotes(true);
    setPicked(n.id);
    setEditing(n.id);
  };

  // Everything drawn, for Fit: the lanes and the notes.
  const bounds = useMemo(() => {
    const h = lanes.length * (LANE_H + LANE_GAP) - LANE_GAP;
    let x0 = 0;
    let y0 = 0;
    let x1 = LANE_W;
    let y1 = Math.max(h, LANE_H);
    for (const n of showNotes ? scratch.nodes : []) {
      x0 = Math.min(x0, n.x);
      y0 = Math.min(y0, n.y);
      x1 = Math.max(x1, n.x + n.width);
      y1 = Math.max(y1, n.y + n.height);
    }
    return { x0, y0, x1, y1 };
  }, [lanes.length, scratch.nodes, showNotes]);
  // Room at the top for what waits on you.
  const TOP_ROOM = 236;
  const fit = useCallback(() => {
    const w = bounds.x1 - bounds.x0;
    const h = bounds.y1 - bounds.y0;
    // Fit the width, and the height while lanes stay readable (their stages showing); with more
    // branches than fit, start at the top and scroll for the rest.
    const k = clampK(Math.min((size.w - 80) / w, Math.max((size.h - TOP_ROOM - 60) / h, FAR + 0.1), 1.1));
    const room = size.h - TOP_ROOM - h * k;
    setView({ k, x: (size.w - w * k) / 2 - bounds.x0 * k, y: TOP_ROOM + Math.max(0, room / 2) - bounds.y0 * k });
  }, [bounds, size]);
  const fitted = useRef(false);
  useEffect(() => {
    if (fitted.current || !branches || size.w < 50) return;
    fitted.current = true;
    fit();
  }, [branches, size, fit]);

  const zoomAt = (k: number, cx = size.w / 2, cy = size.h / 2) =>
    setView((v) => {
      const nk = clampK(k);
      return { k: nk, x: cx - ((cx - v.x) / v.k) * nk, y: cy - ((cy - v.y) / v.k) * nk };
    });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    // Pinch or ⌘-scroll zooms at the pointer; a plain scroll pans, like a design tool.
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) {
        const cx = e.clientX - r.left;
        const cy = e.clientY - r.top;
        setView((v) => {
          const nk = clampK(v.k * Math.exp(-e.deltaY * 0.01));
          return { k: nk, x: cx - ((cx - v.x) / v.k) * nk, y: cy - ((cy - v.y) / v.k) * nk };
        });
      } else setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  const drag = useRef<{ kind: "pan"; sx: number; sy: number; vx: number; vy: number } | { kind: "note"; id: string; sx: number; sy: number; nx: number; ny: number; moved: boolean } | null>(null);
  const onDown = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    const t = e.target as HTMLElement;
    // Popovers render outside the canvas but their events still bubble here through React: leave them be.
    if (!box.current?.contains(t) || t.closest("[data-interactive]")) return;
    const note = t.closest<HTMLElement>("[data-note]")?.dataset.note;
    if (note) {
      const n = scratch.nodes.find((x) => x.id === note);
      if (!n || editing === note) return;
      setPicked(note);
      drag.current = { kind: "note", id: note, sx: e.clientX, sy: e.clientY, nx: n.x, ny: n.y, moved: false };
    } else {
      setPicked(null);
      setEditing(null);
      drag.current = { kind: "pan", sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y };
    }
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (d.kind === "pan") setView((v) => ({ ...v, x: d.vx + e.clientX - d.sx, y: d.vy + e.clientY - d.sy }));
    else {
      d.moved = true;
      const x = Math.round(d.nx + (e.clientX - d.sx) / view.k);
      const y = Math.round(d.ny + (e.clientY - d.sy) / view.k);
      const s = latest.current;
      put({ ...s, nodes: s.nodes.map((n) => (n.id === d.id ? { ...n, x, y } : n)) });
    }
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.kind === "note" && d.moved) save(latest.current);
  };

  // Keys: + and - zoom, 0 fits, N adds a note, Delete removes the picked note.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(input|textarea|select)$/i.test(t.tagName))) return;
      if (!box.current?.contains(document.activeElement) && document.activeElement !== document.body) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "=" || e.key === "+") zoomAt(view.k * 1.2);
      else if (e.key === "-") zoomAt(view.k / 1.2);
      else if (e.key === "0") fit();
      else if (e.key === "n") addNote();
      else if ((e.key === "Backspace" || e.key === "Delete") && picked) removeNote(picked);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  const zoom = view.k < FAR ? "far" : view.k >= NEAR ? "near" : "mid";
  // Into one place, close enough to read the people there.
  const focusAt = (wx: number, wy: number, at = 1.5) => {
    const k = Math.max(view.k, at);
    setView({ k, x: size.w / 2 - wx * k, y: (size.h + TOP_ROOM) / 2 - wy * k });
  };
  const mainId = branches ? mainOf(branches) : null;
  const main = lanes.find((b) => b.main) ?? null;

  return (
    <div className="canvas-fill relative h-full w-full overflow-hidden" aria-label="Branches" role="region">
      <div
        ref={box}
        tabIndex={-1}
        className="absolute inset-0 touch-none outline-none select-none"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onDoubleClick={(e) => {
          const t = e.target as HTMLElement;
          if (!box.current?.contains(t) || t.closest("[data-interactive],[data-note],[data-lane]")) return;
          const [x, y] = toWorld(e.clientX, e.clientY);
          addNote([x - 110, y - 20]);
        }}
      >
        <div className="absolute top-0 left-0 origin-top-left" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}>
          {lanes.map((b, i) => (
            <Lane key={b.id} branch={b} main={main} looking={Object.entries(looking).find(([card]) => cards[card] === b.id || card === b.finding?.card)?.[1]} writing={predicting === b.id} setWriting={(on) => setPredicting(on ? b.id : null)} onFind={() => onFind(b.id, b.finding?.card ?? null)} y={i * (LANE_H + LANE_GAP)} zoom={zoom} k={view.k} top={top} today={today} blocked={blocked[b.id] ?? (b.main && mainId ? blocked[mainId] : undefined)} product={product} onFocus={(x) => focusAt(x, i * (LANE_H + LANE_GAP) + LANE_H / 2)} onOpen={() => onOpenBranch(b.id)} onSaved={(r) => (setBranches(r), onChanged())} />
          ))}
          {showNotes &&
            scratch.nodes.map((n) => (
              <Note key={n.id} node={n} picked={picked === n.id} editing={editing === n.id} onEdit={() => setEditing(n.id)} onText={(text) => change(n.id, { text })} onDone={() => setEditing(null)} onRemove={() => removeNote(n.id)} />
            ))}
        </div>
      </div>

      {/* What waits on you, first; then how your predictions have done. */}
      <Decisions
        items={waiting.map((t): BranchDecision => ({ id: t.branch, text: t.text, tone: t.call ? "act" : "warn" }))}
        notes={branchNotes(lanes, blocked, mainId)}
        calibration={calibration}
        newBranch={
          <NewBranch
            product={product}
            onStarted={(r) => {
              setBranches(r.branches);
              onChanged();
              toast.show("Branched from main. Write its prediction before anything goes out.");
            }}
          />
        }
        onOpen={(id) => {
          const i = lanes.findIndex((b) => b.id === id);
          if (i >= 0) focusAt(HEAD_W / 2 + 200, i * (LANE_H + LANE_GAP) + LANE_H / 2, 1);
          setPredicting(waiting.some((t) => t.branch === id && t.write) ? id : null);
        }}
      />

      {error && (
        <p role="alert" className="absolute top-4 right-4 rounded-tile bg-background px-3 py-2 text-xs text-destructive shadow-float">
          {error}
        </p>
      )}
      {branches && branches.length === 0 && <p className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">No branches yet. New branch tries one change from main: a buyer, a promise or a price.</p>}

      <div className="absolute right-4 bottom-4 z-raised flex items-center gap-1 rounded-full bg-background p-1 shadow-float ring-1 ring-border" data-interactive>
        <Tooltip label={showNotes ? "Hide your notes" : "Show your notes"}>
          <button type="button" aria-label="Your notes" aria-pressed={showNotes} onClick={() => setShowNotes((v) => !v)} className={cn("grid size-7 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-selection", showNotes ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground")}>
            <StickyNote className="size-3.5" aria-hidden="true" />
          </button>
        </Tooltip>
        <Tooltip label="Add a note" keys="N">
          <button type="button" aria-label="Add a note" onClick={() => addNote()} className="h-7 rounded-full px-2.5 text-xs text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection">
            Note
          </button>
        </Tooltip>
        <span className="mx-0.5 h-4 w-px bg-border" aria-hidden="true" />
        <Tooltip label="Zoom out" keys="-">
          <button type="button" aria-label="Zoom out" onClick={() => zoomAt(view.k / 1.25)} className="grid size-7 place-items-center rounded-full text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection">
            <Minus className="size-3.5" aria-hidden="true" />
          </button>
        </Tooltip>
        <span className="w-10 text-center text-xs text-muted-foreground tabular-nums" aria-live="polite">
          {Math.round(view.k * 100)}%
        </span>
        <Tooltip label="Zoom in" keys="+">
          <button type="button" aria-label="Zoom in" onClick={() => zoomAt(view.k * 1.25)} className="grid size-7 place-items-center rounded-full text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection">
            <Plus className="size-3.5" aria-hidden="true" />
          </button>
        </Tooltip>
        <Tooltip label="Fit everything" keys="0">
          <button type="button" aria-label="Fit" onClick={fit} className="grid size-7 place-items-center rounded-full text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection">
            <Maximize className="size-3.5" aria-hidden="true" />
          </button>
        </Tooltip>
      </div>
    </div>
  );
}

// What waits on you about a branch, in the words and count the waiting list uses, then what only stands there.
function Decisions({ items: decisions, notes, calibration, onOpen, newBranch }: { items: BranchDecision[]; notes: BranchDecision[]; calibration: Calibration | null; onOpen: (id: string) => void; newBranch: ReactNode }) {
  const items = [...decisions, ...notes];
  const shown = items.slice(0, 5);
  return (
    <section aria-label="What your branches need" className="absolute top-4 left-4 z-raised w-[min(400px,calc(100%-2rem))] rounded-panel bg-background p-2 shadow-float ring-1 ring-border" data-interactive>
      <div className="flex items-center gap-2 pr-0.5">
        <h2 className="min-w-0 flex-1 px-2 pt-1 pb-1 text-sm text-muted-foreground">{decisions.length ? "What your branches need" : "No branch needs you right now"}</h2>
        {newBranch}
      </div>
      {shown.length > 0 && (
        <ul className="space-y-px">
          {shown.map((t) => (
            <li key={`${t.id}:${t.text}`}>
              <button type="button" onClick={() => onOpen(t.id)} className="flex w-full items-center gap-2 rounded-item px-2 py-1.5 text-left text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection">
                <span className={cn("size-1.5 shrink-0 rounded-full", t.tone === "act" ? "bg-selection" : t.tone === "warn" ? "bg-warning" : "bg-border")} aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{t.text}</span>
              </button>
            </li>
          ))}
          {items.length > shown.length && <li className="px-2 py-1 text-xs text-muted-foreground">{`and ${items.length - shown.length} more`}</li>}
        </ul>
      )}
      {calibration && <p className="mt-1 border-t border-border px-2 pt-2 pb-1 text-xs leading-snug text-muted-foreground">{calibration.says}</p>}
    </section>
  );
}

function Lane({
  branch: b,
  main,
  looking,
  writing,
  setWriting,
  onFind,
  y,
  zoom,
  k,
  top,
  today,
  blocked,
  product,
  onOpen,
  onSaved,
  onFocus,
}: {
  branch: Branch;
  // Main, whose offer this branch's one change is read against.
  main: Branch | null;
  looking: "open" | "running" | undefined;
  writing: boolean;
  setWriting: (on: boolean) => void;
  onFind: () => void;
  y: number;
  zoom: "far" | "mid" | "near";
  k: number;
  top: number;
  today: string;
  blocked: { n: number; why: string } | undefined;
  product: string;
  onOpen: () => void;
  onSaved: (branches: Branch[]) => void;
  // Zoom in on a point of this lane, by its x.
  onFocus: (x: number) => void;
}) {
  const written = betWritten(b.prediction && { says: b.prediction.says, test: { pass: b.prediction.pass, by: b.prediction.by } });
  const counts = STAGES.map((s) => b.stages[s.id] ?? 0);
  const most = Math.max(1, ...counts);
  const quiet = b.status === "killed" || b.status === "merged";
  // Nobody on it and nothing out: words, never a row of zeros and an empty chart.
  const untouched = !quiet && !b.since && b.n === 0 && counts.every((n) => n === 0) && b.stages.left === 0;
  // The card is one height, so it has room for one closing line: what's stuck comes before advice.
  const foot = blocked && blocked.n > 0 ? { warn: true, says: `${plural(blocked.n, "draft")} can't go out: ${blocked.why}` } : b.recommend ? { warn: false, says: `Tract would ${b.recommend.act}: ${b.recommend.why}` } : looking ? { warn: false, says: looking === "running" ? "Looking for people now" : "Search queued until an agent connects" } : null;
  return (
    <div data-lane={b.id} aria-label={`${b.main ? "Main" : "Branch"}: ${b.name}`} role="group" className={cn("absolute left-0", quiet && "opacity-60")} style={{ top: y, width: LANE_W, height: LANE_H }}>
      {/* The lane's track, faint, so the eye reads one row per branch. */}
      <div className={cn("absolute inset-0 rounded-frame", b.main ? "bg-background/70 ring-1 ring-border" : "bg-background/35")} aria-hidden="true" />

      {zoom === "far" ? (
        // Zoomed out: the name and verdict, kept readable at any zoom.
        <div className="absolute top-6 left-6 origin-top-left" style={{ transform: `scale(${Math.min(2.4, 0.9 / k)})` }}>
          <p className="flex items-center gap-2 text-base font-medium">
            <span className={cn("size-2 rounded-full", TONE[b.verdict.tone])} aria-hidden="true" />
            {b.main ? `Main · ${b.name}` : b.name}
          </p>
          <p className="mt-0.5 max-w-[420px] text-sm text-muted-foreground">{b.verdict.says}</p>
        </div>
      ) : (
        <div data-interactive className="absolute top-3 left-3 flex flex-col gap-1 rounded-panel bg-background p-3 shadow-card" style={{ width: HEAD_W - 12, height: LANE_H - 24 }}>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onOpen} className="min-w-0 flex-1 truncate text-left text-base font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-selection">
              {b.name}
            </button>
            <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{b.main ? "Main" : STATUS[b.status]}</span>
          </div>
          <p className={cn("shrink-0 text-sm leading-snug", b.main || b.prediction || foot ? "truncate" : "line-clamp-2")}>{b.offer.audiences.length ? `For ${groupsLine(b.offer.audiences)}` : "No buyer yet"}</p>
          <p className={cn("shrink-0 text-sm leading-snug text-muted-foreground", b.prediction ? "truncate" : "line-clamp-2")}>{changeLine(b, main)}</p>
          {b.prediction ? (
            <p className="flex items-start gap-1.5 text-sm leading-snug">
              <span className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", TONE[b.verdict.tone])} aria-hidden="true" />
              <span className={foot ? "line-clamp-1" : "line-clamp-2"}>{b.verdict.says}</span>
            </p>
          ) : quiet ? (
            <p className="text-xs text-muted-foreground">{b.verdict.says}</p>
          ) : null}
          {!quiet && (
            <div className="-ml-0.5 flex flex-wrap gap-x-0.5 gap-y-1">
              {!written && (
                <Popover open={writing} onOpenChange={setWriting}>
                  <PopoverTrigger render={<Button size="sm" variant="outline" className="px-2.5" />}>{b.prediction ? "Finish the prediction" : "Write the prediction"}</PopoverTrigger>
                  <PopoverContent title={`What do you expect from ${b.name}?`} align="start">
                    <div className="p-3">
                      <Prediction
                        branch={b}
                        draft={b.prediction}
                        onSave={(p) =>
                          api.writePrediction(product, b.id, p).then((r) => {
                            setWriting(false);
                            onSaved(r.branches);
                          })
                        }
                      />
                    </div>
                  </PopoverContent>
                </Popover>
              )}
              <Button size="sm" variant="ghost" className="px-2" aria-label={`${FIND_PEOPLE} on ${b.name}`} onClick={onFind}>
                {FIND_PEOPLE}
              </Button>
            </div>
          )}
          {foot && <p className={cn("mt-auto shrink-0 truncate text-xs", foot.warn ? "text-warning" : "text-muted-foreground")}>{foot.says}</p>}
        </div>
      )}

      {/* The run graph: a box per stage, and between them a band as wide as the people who got through. */}
      {untouched && zoom !== "far" && (
        <div data-interactive className="absolute flex flex-col justify-center rounded-panel bg-background px-5 shadow-card" style={{ left: STAGES_X, top: (LANE_H - NODE_H) / 2, width: LANE_W - STAGES_X - 12, height: NODE_H }}>
          <p className="text-base font-medium">Nothing has gone out yet</p>
          <p className="mt-0.5 text-sm text-muted-foreground">{b.prediction ? "People you find show here, then who was told, who tried it and who paid." : "Write what you expect first. People you find show here, then who was told, who tried it and who paid."}</p>
        </div>
      )}
      {!untouched && zoom !== "far" && (
        <>
          <svg className="pointer-events-none absolute top-0 left-0 overflow-visible" width={LANE_W} height={LANE_H} aria-hidden="true">
            {STAGES.slice(1).map((s, i) => {
              const from = counts[i] ?? 0;
              const to = counts[i + 1] ?? 0;
              const x0 = STAGES_X + (i + 1) * NODE_W + i * BAND;
              const x1 = x0 + BAND;
              const cy = LANE_H / 2;
              const h0 = from ? Math.max(3, (from / most) * (NODE_H - 28)) : 0;
              const h1 = to ? Math.max(3, (to / most) * (NODE_H - 28)) : 0;
              if (!h0) return <line key={s.id} x1={x0} x2={x1} y1={cy} y2={cy} className="stroke-border" strokeDasharray="4 4" />;
              const mx = (x0 + x1) / 2;
              const d = `M${x0},${cy - h0 / 2} C${mx},${cy - h0 / 2} ${mx},${cy - h1 / 2} ${x1},${cy - h1 / 2} L${x1},${cy + h1 / 2} C${mx},${cy + h1 / 2} ${mx},${cy + h0 / 2} ${x0},${cy + h0 / 2} Z`;
              return h1 ? <path key={s.id} d={d} className="fill-muted-foreground/15" /> : <path key={s.id} d={`M${x0},${cy - h0 / 2} C${mx},${cy - h0 / 2} ${mx},${cy} ${x1},${cy} C${mx},${cy} ${mx},${cy + h0 / 2} ${x0},${cy + h0 / 2} Z`} className="fill-muted-foreground/8" />;
            })}
          </svg>
          {STAGES.map((s, i) => (
            <Stage key={s.id} label={s.label} n={counts[i] ?? 0} left={s.id === "paid" ? b.stages.left : 0} people={b.persons.filter((p) => p.stage === s.id || (s.id === "paid" && p.stage === "left"))} near={zoom === "near"} x={STAGES_X + i * (NODE_W + BAND)} onFocus={() => onFocus(STAGES_X + i * (NODE_W + BAND) + NODE_W / 2)} />
          ))}
        </>
      )}

      {!untouched && <Chart branch={b} top={top} today={today} x={CHART_X} far={zoom === "far"} />}
    </div>
  );
}

function Stage({ label, n, left, people, near, x, onFocus }: { label: string; n: number; left: number; people: BranchPerson[]; near: boolean; x: number; onFocus: () => void }) {
  const dot = <span className={cn("size-1.5 rounded-full", n ? "bg-success" : "bg-border")} aria-hidden="true" />;
  // Zoomed in, the count moves up beside the stage's name to make room for who is there.
  const shown = people.slice(0, near ? 4 : 8);
  const more = people.length - shown.length;
  return (
    <div data-interactive className="absolute flex flex-col rounded-panel bg-background p-2.5 shadow-card" style={{ left: x, top: (LANE_H - NODE_H) / 2, width: NODE_W, height: NODE_H }} aria-label={`${label}: ${n}`}>
      {near ? (
        <>
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            {dot}
            {label}
            <span className="ml-auto font-medium text-foreground tabular-nums">{n}</span>
          </p>
          <ul className="mt-1 space-y-px">
            {shown.map((p) => (
              <li key={p.id}>
                <Person person={p} />
              </li>
            ))}
          </ul>
          {more > 0 && <MorePeople label={label} people={people.slice(shown.length)} />}
          {left > 0 && <p className="mt-auto text-xs text-muted-foreground">{`${left} left`}</p>}
        </>
      ) : (
        <>
          <button type="button" onClick={onFocus} aria-label={`Zoom in on ${label}`} className="flex items-center gap-1.5 self-start rounded-item text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection">
            {dot}
            {label}
          </button>
          <p className="text-2xl font-medium tracking-tight tabular-nums">{n}</p>
          {left > 0 && <p className="text-xs text-muted-foreground">{`${left} left`}</p>}
          {shown.length > 0 && (
            <div className="mt-auto flex flex-wrap items-center gap-1" aria-hidden="true">
              {shown.map((p) => (
                <span key={p.id} className="size-2 rounded-full bg-foreground/70" />
              ))}
              {more > 0 && <span className="text-xs leading-none text-muted-foreground">{`+${more}`}</span>}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function MorePeople({ label, people }: { label: string; people: BranchPerson[] }) {
  return (
    <Popover>
      <PopoverTrigger render={<button type="button" className="self-start rounded-item px-1 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection" />}>{`+${people.length} more`}</PopoverTrigger>
      <PopoverContent title={`${label}: ${people.length} more`} align="start" className="w-80">
        <ul className="space-y-2 px-4 pt-1 pb-3.5">
          {people.map((p) => (
            <li key={p.id} className="text-sm">
              <p className="font-medium">{p.name}</p>
              {p.said && <p className="leading-snug text-muted-foreground">{`“${p.said}”`}</p>}
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

function Person({ person: p }: { person: BranchPerson }) {
  return (
    <Popover>
      <PopoverTrigger render={<button type="button" className="flex w-full items-center gap-1.5 rounded-item px-1 py-0.5 text-left text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection" />}>
        <span className="size-1.5 shrink-0 rounded-full bg-foreground/70" aria-hidden="true" />
        <span className="min-w-0 truncate">{p.name}</span>
      </PopoverTrigger>
      <PopoverContent title={p.name} align="start" className="w-80">
        <div className="space-y-2 px-4 pt-1 pb-3.5">
          {p.said ? <p className="text-sm leading-snug">{`“${p.said}”`}</p> : <p className="text-xs text-muted-foreground">No words of theirs saved on this branch.</p>}
          <p className="text-xs text-muted-foreground">{`Since ${p.on}`}</p>
          {p.url && (
            <a href={p.url} target="_blank" rel="noreferrer" className="text-xs text-selection underline-offset-2 hover:underline">
              Where they said it
            </a>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

// The count against the prediction over time, on the same scale as every other lane.
function Chart({ branch: b, top, today, x, far }: { branch: Branch; top: number; today: string; x: number; far: boolean }) {
  const W = CHART_W - 24;
  const H = LANE_H - 64;
  const of = b.prediction?.of ?? null;
  const start = b.series[0]?.on ?? b.since ?? today;
  const end = b.prediction?.by && b.prediction.by > start ? b.prediction.by : today > start ? today : start;
  const t = (d: string) => Date.parse(d);
  const span = Math.max(1, t(end) - t(start));
  const px = (d: string) => Math.min(W, Math.max(0, ((t(d) - t(start)) / span) * W));
  const py = (n: number) => H - (n / top) * H;
  const pts = b.series.length ? b.series : [{ on: start, n: b.n }];
  const path = pts.map((p, i) => i ? `H${px(p.on)} V${py(p.n)}` : `M${px(p.on)},${py(p.n)}`).join(" ");
  return (
    <div className="absolute rounded-panel bg-background p-3 shadow-card" style={{ left: x, top: 12, width: CHART_W - 12, height: LANE_H - 24 }} aria-label={`${b.name}: ${b.n}${of !== null ? ` of ${of}` : ""}`} role="img">
      {!far && <p className="truncate text-sm text-muted-foreground">{!b.since && !b.n ? "Nothing has gone out yet" : of !== null ? `${b.n} of ${of}${b.prediction?.by ? ` by ${b.prediction.by}` : ""}` : b.n ? `${b.n} so far` : "No prediction to draw"}</p>}
      {(b.since || b.n > 0) && <svg width={W} height={H} className="mt-1 overflow-visible" aria-hidden="true">
        <line x1={0} x2={W} y1={H} y2={H} className="stroke-border" />
        {of !== null && <line x1={0} x2={W} y1={py(of)} y2={py(of)} className="stroke-muted-foreground" strokeDasharray="3 4" />}
        {(b.series.length > 0 || b.n > 0) && <path d={path} fill="none" className="stroke-foreground" strokeWidth={1.75} />}
        {(b.series.length > 0 || b.n > 0) && <circle cx={px(pts[pts.length - 1]?.on ?? start)} cy={py(b.n)} r={3} className="fill-foreground" />}
      </svg>}
    </div>
  );
}

function Note({ node: n, picked, editing, onEdit, onText, onDone, onRemove }: { node: CanvasNode; picked: boolean; editing: boolean; onEdit: () => void; onText: (t: string) => void; onDone: () => void; onRemove: () => void }) {
  const label = n.type === "text" ? n.text : n.type === "link" ? n.url : n.type === "file" ? n.file : n.label;
  if (n.type === "group")
    return (
      <div data-note={n.id} className={cn("absolute rounded-frame ring-1 ring-(--frame-line)", picked && "ring-2 ring-selection")} style={{ left: n.x, top: n.y, width: n.width, height: n.height }}>
        <p className="absolute -top-6 left-1 text-xs text-muted-foreground">{n.label}</p>
      </div>
    );
  return (
    <div
      data-note={n.id}
      aria-label={`Your note: ${label?.slice(0, 60) || "empty"}`}
      onDoubleClick={(e) => {
        e.stopPropagation();
        if (n.type === "text") onEdit();
      }}
      className={cn("absolute flex flex-col rounded-[4px_4px_4px_14px] bg-(--note) p-3 text-sm text-(--note-ink) shadow-card", picked && "ring-2 ring-selection")}
      style={{ left: n.x, top: n.y, width: n.width, minHeight: n.height }}
    >
      {editing ? (
        <NoteEditor initial={n.text ?? ""} onText={onText} onDone={onDone} />
      ) : (
        <p className="leading-snug whitespace-pre-wrap">{label || <span className="text-(--note-ink)/50">Double-click to write</span>}</p>
      )}
      {picked && !editing && (
        <button type="button" data-interactive aria-label="Delete the note" onClick={onRemove} className="absolute -top-2.5 -right-2.5 grid size-6 place-items-center rounded-full bg-background text-muted-foreground shadow-float ring-1 ring-border hover:text-foreground">
          <X className="size-3" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

// Mounted only while writing, so it starts from the note's words as they are now.
function NoteEditor({ initial, onText, onDone }: { initial: string; onText: (t: string) => void; onDone: () => void }) {
  const [text, setText] = useState(initial);
  // Clicking the canvas closes the editor without a blur: what was typed is kept on the way out too.
  const words = useRef({ text: initial, onText });
  useEffect(() => {
    words.current = { text, onText };
  });
  useEffect(
    () => () => {
      if (words.current.text !== initial) words.current.onText(words.current.text);
    },
    [initial],
  );
  return (
    <textarea
      aria-label="Your note"
      autoFocus
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        if (text !== initial) onText(text);
        words.current = { text: initial, onText };
        onDone();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") (e.target as HTMLTextAreaElement).blur();
      }}
      placeholder="A thought, a question, a next step"
      className="min-h-20 w-full flex-1 resize-none bg-transparent leading-snug outline-none placeholder:text-(--note-ink)/50"
    />
  );
}

// How a branch differs from main, in its lane: what's new on it and what stayed the same (its buyer
// is the line above); main's own promise on main.
const changeLine = (b: Branch, main: Branch | null): string => {
  if (b.main) return b.offer.promise || "No promise yet";
  const own = ownVsMain(b.offer, main?.offer ?? null);
  if (!own.length) return "Same offer as main so far";
  const fresh = own.map((f) => (f === "price" ? `New price: ${b.offer.price || "none"}` : f === "promise" ? `New promise: “${b.offer.promise}”` : f === "audiences" ? "New buyer" : "New offer line"));
  const kept = ([["audiences", "buyer"], ["promise", "promise"], ["price", "price"]] as const).flatMap(([f, word]) => (own.includes(f) ? [] : [word]));
  return `${fresh.join(". ")}.${kept.length ? ` Same ${kept.join(" and ")} as main.` : ""}`;
};

// A person starts a branch from main: one change (a buyer, a promise or a price) and who to look for,
// the same draft an agent's branch_from_main makes. Main stays as it is.
const CHANGES = [
  { value: "buyer", label: "Buyer", placeholder: "A different kind of customer" },
  { value: "promise", label: "Promise", placeholder: "What you'd promise them instead" },
  { value: "price", label: "Price", placeholder: "What you'd charge instead" },
] as const;
type Change = (typeof CHANGES)[number]["value"];

function NewBranch({ product, onStarted }: { product: string; onStarted: (r: { page: string; branches: Branch[] }) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [change, setChange] = useState<Change>("buyer");
  const [to, setTo] = useState("");
  const [find, setFind] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pick = CHANGES.find((c) => c.value === change) ?? CHANGES[0];
  const ready = name.trim() && to.trim() && find.trim() && !busy;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button size="sm" variant="outline" className="shrink-0" />}>
        <Plus className="size-3.5" aria-hidden="true" /> New branch
      </PopoverTrigger>
      <PopoverContent title="New branch from main" align="start">
        <form
          aria-label="New branch from main"
          className="w-80 space-y-2.5 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!ready) return;
            setBusy(true);
            setError(null);
            api.startBranch(product, { name: name.trim(), [change]: to.trim(), find: find.trim() }).then(
              (r) => {
                setOpen(false);
                setName("");
                setTo("");
                setFind("");
                onStarted(r);
              },
              (err: Error) => setError(err.message),
            ).finally(() => setBusy(false));
          }}
        >
          <p className="text-xs text-muted-foreground">Main stays as it is. A branch changes one thing, so the two compare.</p>
          <Field label="Name">
            <Input aria-label="Branch name" value={name} maxLength={60} placeholder="A short name for it" onChange={(e) => setName(e.target.value)} />
          </Field>
          <SegmentedControl<Change> label="What it changes from main" value={change} options={CHANGES.map((c) => ({ value: c.value, label: c.label }))} onValueChange={setChange} />
          <Field label={`The new ${pick.label.toLowerCase()}`}>
            <Input aria-label={`The new ${pick.label.toLowerCase()}`} value={to} maxLength={change === "price" ? 80 : change === "buyer" ? 120 : 200} placeholder={pick.placeholder} onChange={(e) => setTo(e.target.value)} />
          </Field>
          <Field label="What to search for, to find them">
            <Input aria-label="Who to look for" value={find} maxLength={300} placeholder="Posts asking how to fix the problem you solve" onChange={(e) => setFind(e.target.value)} />
          </Field>
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
          <Button size="sm" type="submit" disabled={!ready}>
            Start the branch
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="space-y-1">
    <span className="block text-xs text-muted-foreground" aria-hidden="true">
      {label}
    </span>
    {children}
  </div>
);
