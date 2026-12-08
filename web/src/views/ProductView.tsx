// A product: the canvas and one bar, like a design tool. Cards and sticky notes go anywhere;
// select many, move, link, delete, tidy them back into lanes (who, where, proof, pay). A card
// opens its editor right beside it, never in another place. The bar at the foot holds the
// tools, a box that asks Claude about what's selected (or runs a command after "/"), and
// what waits on you, one at a time. Claude edits the board directly: its new cards arrive
// dashed until you keep them, and its last change undoes in one click. Top left: which
// product, and what it's betting. Below 1024px it stacks into lists.

import { AnimatePresence } from "motion/react";
import { ArrowUp, ChevronDown, Globe, Handshake, Layers, MessageCircle, MousePointerClick, Plus, Radio, Repeat, Search, Shield, Undo2, Users, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMedia } from "@/hooks/useMedia";
import { useKeys } from "@/hooks/useKeys";
import { ContextMenu, type MenuAction } from "@/components/patterns/ContextMenu";
import { hintLearned, hintUsed } from "@/lib/hints";
import { BOARD_LAYOUTS, BOARD_MODES, flowLayout, LAYOUT_LABEL, readPref, treeLayout, writePref, type BoardLayout, type BoardMode } from "@/lib/boardview";
import { frameOf } from "@core/shapes.ts";
import type { ContextTarget } from "@/components/signature/FreeCanvas";
import { AddButton, AddCopy, CardEditor, EmptyBoard, NoteEditor } from "./board/parts";
import { CardLook, InboxList, LayersList, PagesList } from "./board/Panels";
import { ChangeReview } from "./board/ChangeReview";
import { RunReviewSheet } from "./board/RunReview";
import { pictureView, useReportView } from "@/lib/seenview";
import { InboxDeck } from "./board/InboxDeck";
import { Compare } from "./board/Compare";
import { History, type HistoryRow } from "./board/History";
import { awayLongEnough, CatchUp, lastSeen, LOOKED_MS, markSeen, sinceWords, type CatchUpStep } from "./board/CatchUp";
import { CommandPalette, type PaletteItem } from "./board/CommandPalette";
import { ActivityPanel, ChecksPanel, ChecksPill, NumbersStrip, ReplayBar, useNotify } from "./board/Watch";
import { BetCard } from "@/components/patterns/Bet";
import { StartHere } from "./board/StartHere";
import { ResultsPull } from "@/components/patterns/ResultsPull";
import { atMs, cameBackWords, shortLine, totalsOf } from "@core/outcomes.ts";
import { AREA_BG } from "./story/StoryCard";
import { BoardList } from "./board/BoardList";
import { areaOf, SHAPE_LABEL, shapeOf } from "@core/shapes.ts";
import { sinceLine, suggestBet } from "@core/dates.ts";
import { realDrop } from "@core/noise.ts";
import { countsItself } from "@core/binding.ts";
import { Above, AboveLine, BAR_INPUT, type Command } from "./board/Bar";
import { cardTag, LANE_COPY, laneSlot, PLACEABLE } from "./board/lanes";
import { rebase } from "@core/architecture.ts";
import type { AgentRequest, ArchEdge, ArchNode, Architecture, BoardFrame, Asset, AssetKind, BoardChange, GtmChecks, NodeKind, NodeStatus, Offer, Snapshot, Workspace } from "@core/types.ts";
import { isRefKind } from "@core/types.ts";
import { PlacePanel, type Placed } from "./story/lens/Place";
import { RippleReview } from "./story/lens/RippleReview";
import { lensLabel } from "./story/lens";
import { modalOpen, typing } from "@/components/patterns/FloatPanel";
import { ConfirmDialog } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet } from "@/components/ui/sheet";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { toast } from "@/components/ui/toast";
import { FlagBadge, FlagsProvider, type FlagsView } from "./board/Flags";
import { RaceHead, raceNameFor, useRaces } from "./board/Race";
import { NO_VIEW, type PanelView } from "@/lib/route";
import { Tooltip } from "@/components/ui/tooltip";
import { edgeKey, FreeCanvas, type CanvasHandle, type CardFace } from "@/components/signature/FreeCanvas";
import { useQuery } from "@tanstack/react-query";
import { agentColor, logoFor } from "@/lib/faces";
import { api } from "@/lib/api";
import { amount } from "@/lib/arch";
import { leadOf } from "@core/noise.ts";
import { cn, plural } from "@/lib/utils";
import { AgentThread, Conversation } from "./AgentThread";
import { Gate, mainOf } from "./Gate";
import { ADD_KINDS, AssetChip, AssetPanel, KIND_LABEL, newAssetId } from "./story/AssetPanel";
import { BetSentence } from "./story/BetSentence";
import { CardPanel, type CardEdits } from "./story/CardPanel";
import { CAPABILITIES, COLUMNS, NEW_LABEL, nextFor, placeClaims, powersFor, shipAsk, writtenOnly } from "./story/plain";
import { StoryCard, type Card } from "./story/StoryCard";
import { FactActions, factStatusWord } from "./story/lens/Fact";
import { NumberMeasure, numberSourceOf } from "./story/lens/Number";
import { sizeOf as cardSize, type BoardCard } from "@core/cards.ts";
import { ListSection, ListSheet, listWords } from "./board/List";
import { SectionSheet } from "./board/SectionSheet";
import { sectionStats, statsWords } from "@core/sections.ts";
import { actAsk, CATCH_UP_ASKED, catchUpAsk, groupAsk, sectionAsk, THINK_ASKED, thinkAsk } from "@core/asks.ts";
import { countShort } from "@core/lists.ts";
import { unquote } from "@core/claimtext.ts";
import { PageDetail, RivalDetail, factsOn, useThings } from "./things/Live";
import { BetWidget, DraftsWidget, FactsWidget, ShippedWidget, SourcesWidget, WIDGET, isWidget, type Verb } from "./board/Widgets";

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "card";

const WIDE = "(min-width: 1024px)";
const UNDO_EVENT = "tract:undo";
// The agents Tract names by the client they connect with (src/canvas/activity.ts agentName).
const AGENTS = new Set(["Claude Code", "Codex", "Cursor", "T3 Code", "Windsurf", "Zed", "Gemini"]);

// Claude's change, counted in the words given ("#" is the number), skipping what's zero:
// "added 2, removed 1", or "2 new cards, 1 removals".
const tally = (c: BoardChange, [added, changed, removed]: [string, string, string]): string =>
  (
    [
      [c.added.length, added],
      [c.changed.length, changed],
      [c.removed.length, removed],
    ] as const
  )
    .flatMap(([n, words]) => (n ? [n === 1 ? words.replace("#", "1").replace(/\b(1 (?:new )?\w+)s\b/, "$1") : words.replace("#", String(n))] : []))
    .join(", ");

// Undo entries need ids that never repeat, across products and remounts.
let entries = 0;
const nextEntry = () => ++entries;
// When an edit happened; only read from event handlers.
const clock = () => Date.now();

// What a conversation is about: the whole product, one card, or several together.
const scopeOf = (requests: AgentRequest[], ids: string[]) =>
  requests.filter((r) => (ids.length === 0 ? r.selection.length === 0 : ids.length === 1 ? r.selection.includes(ids[0] ?? "") : r.selection.length > 1 && r.selection.every((id) => ids.includes(id))));

type Pop = "queue" | "talk" | "copy" | "facts" | "blocking" | null;

// Every key the board answers to, grouped the way you'd reach for them. "?" opens it.
const KEYS: [string, [string, string][]][] = [
  ["Find and ask", [["Right-click", "Every action for what's under the pointer, with its key"], ["⌘K or /", "Find a card, GTM, fact or command (History, Compare, Keys too)"], ["A", "Ask Claude about what's selected"], ["B", "The bet (then K, T or X to make the call)"], ["G", "Only what blocks the bet stays bright"], ["P", "Follow the selected buyer's route through the board"], ["?", "These keys"]]],
  ["Claude's change", [["Tab or K", "Keep it"], ["U", "Undo it"], ["⌘Z", "Undo your last edit, then Claude's change"]]],
  ["Cards", [["Click, Shift-click", "Select, add to the selection"], ["Double-click", "Edit it where it sits"], ["Enter", "Open it in the Card tab"], ["Alt + arrows", "Jump to the next card that way"], ["Arrows", "Nudge (Shift for 10)"], ["⌫", "Delete"]]],
  ["Board", [["V, H, C, N", "Select, pan, card, note"], ["F", "Frame the selection"], ["⇧1, ⇧2", "Fit everything, fit the selection"], ["⌘ + / ⌘ −", "Zoom; zoomed out, frames show their totals (or Overview in the zoom menu)"], ["L", "Step through the selection's links"]]],
];

function KeysList() {
  return (
    <div className="space-y-5 px-4 pb-6">
      {KEYS.map(([group, rows]) => (
        <section key={group} className="space-y-1.5">
          <h3 className="text-xs font-medium text-muted-foreground">{group}</h3>
          <dl className="divide-y divide-border rounded-tile ring-1 ring-border">
            {rows.map(([k, what]) => (
              <div key={k} className="flex items-center gap-3 px-3 py-2 text-sm">
                <dt className="w-32 shrink-0 font-mono text-xs text-foreground">{k}</dt>
                <dd className="text-muted-foreground">{what}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}

// The board's widgets sit in Growth: the section that asks whether the business is growing.
const GROWTH = COLUMNS.findIndex((c) => c.title === "Growth");
const DISTRIBUTION = COLUMNS.findIndex((c) => c.title === "Distribution");
// How each kind reads zoomed out, before its name is read: its shape and its icon. A channel is a
// place off the product's own site (sectionKind), so it's Distribution's, drawn as a pill.
const FACE_OF_KIND: Partial<Record<string, Pick<CardFace, "shape" | "icon">>> = {
  audience: { shape: "pill", icon: Users },
  intent: { shape: "bubble", icon: MessageCircle },
  competitor: { shape: null, icon: Shield },
  value: { shape: "statement", icon: null },
  surface: { shape: "page", icon: Globe },
  channel: { shape: "pill", icon: Radio },
  partner: { shape: "pill", icon: Handshake },
  loop: { shape: null, icon: Repeat },
  conversion: { shape: null, icon: MousePointerClick },
};
// The groups a section holds that aren't a stored kind: Distribution's channels and Growth's bet,
// at the head of their section.
const groupTitle = (col: number, group: number): string | null => (group === 99 ? "Also here" : group < 0 ? (col === DISTRIBUTION ? "Channels" : col === GROWTH ? "Bet" : null) : (COLUMNS[col]?.groups[group]?.title ?? null));
// Which section a frame is: one Tidy made (lane-N), one given a section's colour, or one named for it.
// A frame is a region; the cards inside it are that section's, whatever their kind.
const sectionOfFrame = (f: BoardFrame): number | null => {
  const byArea = f.area ? COLUMNS.findIndex((c) => c.area === f.area) : -1;
  if (byArea >= 0) return byArea;
  // Only a lane that is one of the five: an older board's "lane-5" was its Notes, not a section.
  const lane = f.id.startsWith("lane-") ? Number(f.id.slice(5)) : -1;
  if (Number.isInteger(lane) && lane >= 0 && lane < COLUMNS.length) return lane;
  const byName = COLUMNS.findIndex((c) => c.title.toLowerCase() === f.label.trim().toLowerCase());
  return byName >= 0 ? byName : null;
};
// The lane names boards had before the five sections (the Map's Who / Where / Proof / Pay). A
// section still wearing one shows, and is saved with, its section's own name, so its name and its
// question agree. A name you gave it yourself stays.
const OLD_LANE_NAMES = new Set(["who", "where", "proof", "pay"]);
const namedForSection = (f: BoardFrame): BoardFrame => {
  const col = sectionOfFrame(f);
  const c = col === null ? undefined : COLUMNS[col];
  return c && OLD_LANE_NAMES.has(f.label.trim().toLowerCase()) ? { ...f, label: c.title } : f;
};
const hostOf = (url: string | undefined): string | null => (url ? (/^https?:\/\/(?:www\.)?([^/:?#]+)/i.exec(url)?.[1]?.toLowerCase() ?? null) : null);
// A section's width on the canvas (FreeCanvas lays sections out at this pitch).
const LANE_W = 388;
// The words ⌘K finds a card by besides its name: its line, its address, what goes on its list,
// its section, and the plain words for its kind ("price" finds a pay step).
const KIND_TERMS: Record<string, string> = {
  audience: "people buyers customers who audience group",
  intent: "demand need ask want",
  competitor: "rival alternative competitor",
  value: "promise value why",
  surface: "page site place landing presence",
  partner: "partner",
  loop: "loop referral spread share",
  conversion: "step pay paid price pricing plan checkout buy sign-up signup trial upgrade revenue",
  note: "note",
};
const searchTerms = (n: ArchNode): string => [n.notes, n.perception, n.url, n.find, KIND_TERMS[n.kind], COLUMNS.find((c) => c.groups.some((g) => g.kind === n.kind))?.title].filter(Boolean).join(" ");

export function ProductView({
  ws,
  offer,
  selected,
  onSelect,
  view = NO_VIEW,
  onView,
  onChange,
  wsError,
  onReload,
  onTools,
  onStart,
  switcher,
  act = null,
  onActed,
}: {
  ws: Workspace;
  offer: Offer | null;
  selected: string | null;
  onSelect: (id: string | null) => void;
  // What the panels show (the right panel's tab, the open waiting item, the look list), kept in the address.
  view?: PanelView;
  onView?: (v: PanelView) => void;
  // The edited board, and the board it was made on.
  onChange: (a: Architecture, base: Architecture) => Promise<void>;
  // The board's own trouble (a refused save, a .tract file that won't load), shown on the
  // same line as this view's errors.
  wsError: string | null;
  onReload: () => void;
  onTools: () => void;
  onStart: () => void;
  // Which product, as a menu: top left on wide screens.
  switcher?: ReactNode;
  // A decision picked on the portfolio home that needs this board: its one action runs on arrival.
  act?: string | null;
  onActed?: () => void;
}) {
  const wide = useMedia(WIDE);
  // How the board is laid out (the same cards every way) and whether you're thinking or running it.
  // Remembered per browser; the board itself doesn't change.
  const [layout, setLayoutState] = useState<BoardLayout>(() => readPref("tract:layout", BOARD_LAYOUTS, "map"));
  const [mode, setModeState] = useState<BoardMode>(() => readPref("tract:mode", BOARD_MODES, "run"));
  const setLayout = (l: BoardLayout) => (setLayoutState(l), writePref("tract:layout", l));
  const setMode = (m: BoardMode) => (setModeState(m), writePref("tract:mode", m), setFlagsShown(new Set()));
  const think = mode === "think";
  // The opt-in reality check: in Think, a card shows only what a check run in this session found, until
  // the mode changes; in Run, every open flag (views/board/Flags.tsx).
  const [flagsShown, setFlagsShown] = useState<ReadonlySet<number>>(() => new Set());
  // Replaying the day: the board as it was after one write, read-only, until Esc.
  const [replay, setReplay] = useState<{ snaps: Snapshot[]; i: number } | null>(null);
  const shown = replay ? (replay.snaps[replay.i]?.board ?? ws.architecture) : ws.architecture;
  const prod = shown;
  const newest = ws.history[0] ?? null;
  // An agent's change that belongs to a run is judged with the rest of its run: one prompt, kept or undone as one.
  const lastRun = newest?.run ? (ws.runs.find((r) => r.id === newest.run) ?? null) : null;
  const last: BoardChange | null = useMemo(
    () => (newest && lastRun ? { ...newest, by: lastRun.agent, why: lastRun.prompt || newest.why, added: lastRun.added, changed: lastRun.changed, removed: lastRun.removed, ...(lastRun.settled ? { settled: true as const } : {}) } : newest),
    [newest, lastRun],
  );
  // Who made it, by the harness it ran in (Codex, Cursor…); older changes and unnamed agents were Claude.
  const agentLabel = last && AGENTS.has(last.by) ? last.by : "Claude";
  // Kept is saved in the .tract file, so every window stops marking it.
  const [keeping, setKeeping] = useState<string | null>(null);
  const settled = !last || last.settled === true || keeping === last.at;
  // Claude's last change marks the cards it touched until you keep it, when that's a few
  // cards; a whole new board needs no marks, the line above the bar says it.
  const marked = last && !settled && last.added.length + last.changed.length <= 6 ? last : null;
  const cards: Card[] = useMemo(
    () => prod.nodes.map((node) => ({ node, fresh: node.by === "claude" && marked ? (marked.added.includes(node.id) ? "added" : marked.changed.includes(node.id) ? "changed" : null) : null })),
    [prod, marked],
  );
  const facts = useMemo(() => offer?.claims ?? [], [offer]);
  const proofs = useMemo(
    () =>
      placeClaims(
        facts,
        cards.map((c) => c.node),
      ),
    [facts, cards],
  );
  const bet = ws.bet ?? offer?.bet ?? null;
  const empty = prod.nodes.length === 0;
  const canvas = useRef<CanvasHandle>(null);
  // One board: the cards and the board's own widgets (bet, sources, facts, shipped, drafts).
  // The bet's detail (its card in the Claude tab), opened from the bet's widget or "By hand", and
  // open once you've just written one.
  const [betOpen, setBetOpen] = useState(false);
  const [hadBet, setHadBet] = useState(Boolean(ws.bet?.says));
  if (Boolean(ws.bet?.says) !== hadBet) {
    setHadBet(Boolean(ws.bet?.says));
    if (ws.bet?.says) setBetOpen(true);
  }

  // What's selected on the canvas: one card (its id is in the address) or several.
  const [selection, setSelection] = useState<string[]>(() => (selected ? [selected] : []));
  const [seen, setSeen] = useState(selected);
  if (selected !== seen) {
    setSeen(selected);
    if (selected && !(selection.length === 1 && selection[0] === selected)) setSelection([selected]);
    if (!selected && selection.length === 1) setSelection([]);
  }
  const current = selection.length === 1 ? (cards.find((c) => c.node.id === selection[0]) ?? null) : null;
  const many = selection.length > 1 ? cards.filter((c) => selection.includes(c.node.id)) : [];

  // What's stacked above the bar, and where the queue is.
  const [pop, setPop] = useState<Pop>(null);
  // Wide layout: the right panel's tab, the waiting item it shows, ⌘K, the ask box, and the bet editor.
  const [tab, setTab] = useState<"card" | "claude" | "activity">(() => view.tab ?? "claude");
  const [inboxOpen, setInboxOpen] = useState<string | null>(() => view.inbox);
  const [palette, setPalette] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [keysOpen, setKeysOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  // What the person is looking at, told to the server for agents (get_view); a picture opens at ?view=.
  // And the run whose review sheet is open.
  const [picturing] = useState(() => pictureView());
  const reportView = useReportView(ws.product, { page: ws.page, mode, layout, selection, card: tab === "card" && selection.length === 1 ? (selection[0] ?? null) : null }, picturing !== null);
  const [reviewing, setReviewing] = useState<string | null>(null);
  // The card whose list is open as a table, and the section open as a whole.
  const [listOf, setListOf] = useState<string | null>(null);
  const [sectionOpen, setSectionOpen] = useState<number | null>(null);
  const [menu, setMenu] = useState<{ target: ContextTarget; x: number; y: number } | null>(null);
  const [zoomedOut, setZoomedOut] = useState(false);
  // Back after a while: a catch-up pass through what happened, before the board. The first visit
  // just marks the time.
  const [catchUpFor, setCatchUpFor] = useState<string | null>(() => {
    if (!lastSeen(ws.product)) {
      markSeen(ws.product);
      return null;
    }
    return awayLongEnough(ws.product, Date.now()) ? ws.product : null;
  });
  const [catchUpSince] = useState(() => lastSeen(ws.product));
  // A number that rises on a card (a sale, a visit, a reply counted) floats up off it as "+N".
  const [seenReadings, setSeenReadings] = useState(ws.readings);
  const [flashes, setFlashes] = useState<Record<string, string>>({});
  if (ws.readings !== seenReadings) {
    const next: Record<string, string> = {};
    for (const [id, list] of Object.entries(ws.readings)) {
      const now = list[0];
      const was = seenReadings[id]?.find((r) => r.label === now?.label);
      if (now && was && now.value > was.value) next[id] = `+${(now.value - was.value).toLocaleString()} ${now.label.toLowerCase()}`;
    }
    setSeenReadings(ws.readings);
    if (Object.keys(next).length) setFlashes(next);
  }
  useEffect(() => {
    if (!Object.keys(flashes).length) return;
    const t = window.setTimeout(() => setFlashes({}), 3200);
    return () => window.clearTimeout(t);
  }, [flashes]);
  const [ask, setAsk] = useState("");
  const [editingBet, setEditingBet] = useState(false);
  const [now] = useState(() => Date.now());
  // A buyer whose route through the board is lit (P on an audience; Esc ends it).
  const [pathFrom, setPathFrom] = useState<string | null>(null);
  // The clock the agent glow fades by: moved on only while a glow is showing.
  const [clockNow, setClockNow] = useState(now);
  // On wide screens the queue and the conversation live in the panels, not above the bar.
  if (wide && pop === "talk") {
    setPop(null);
    setTab("claude");
  }
  if (wide && pop === "queue") {
    setPop(null);
    setInboxOpen(ws.waiting[0]?.id ?? null);
  }
  const [openAsset, setOpenAsset] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [prodSeen, setProdSeen] = useState(ws.product);
  if (ws.product !== prodSeen) {
    setProdSeen(ws.product);
    setPop(null);
    setOpenAsset(null);
    setEditing(null);
  }
  const asset = ws.assets.find((a) => a.id === openAsset) ?? null;

  // ---------------------------------------------------------------- your edits, undo and redo

  const [error, setError] = useState<string | null>(null);
  // The board error you dismissed stays hidden until it clears; the same one coming back after that shows again.
  const [dismissed, setDismissed] = useState<string | null>(null);
  if (dismissed !== null && wsError === null) setDismissed(null);
  const [fresh, setFresh] = useState<string | null>(null);
  // Each entry keeps the board before and after your edit. Undo carries back only what that
  // edit changed, onto the board as it is now, so Claude's later changes stay.
  // `race`: a fork or keep, undone on the server (its board and copy), not by rebasing here.
  type Snap = { id: number; before: Architecture; after: Architecture; said: string; at: number; race?: string };
  const [history, setHistory] = useState<{ undos: Snap[]; redos: Snap[] }>({ undos: [], redos: [] });
  // Races: fork cards into arms side by side, keep one arm (board/Race.tsx). Each fork or keep goes on
  // this undo stack as a server step, so ⌘Z and the toast's Undo take it back, copy included.
  const races = useRaces(ws.product, onReload, setError, (race, said) => {
    setHistory((h) => ({ undos: [...h.undos.slice(-49), { id: nextEntry(), before: prod, after: prod, said, at: clock(), race }], redos: [] }));
    return () => window.dispatchEvent(new Event(UNDO_EVENT));
  });
  // A toast says what changed, with Undo; a quiet edit (a move, a rename) takes any toast
  // away, so an Undo button only ever undoes the latest edit.
  // `from`: the board this edit replaces, when it isn't the one on screen (going back from a replay).
  const commit = (next: Architecture, said: string, quiet = false, from?: Architecture) => {
    const prod = from ?? shown;
    if (replay && !from) {
      toast.show("You're replaying the day. Esc goes back to now, where you can edit.");
      return;
    }
    const id = nextEntry();
    const at = clock();
    setHistory((h) => {
      // Moving the same cards again within a moment (a run of nudges) is one step to undo.
      const prev = h.undos.at(-1);
      if (prev && said.startsWith("Moved") && prev.said === said && at - prev.at < 1500) return { undos: [...h.undos.slice(0, -1), { ...prev, after: next, at }], redos: [] };
      return { undos: [...h.undos.slice(-49), { id, before: prod, after: next, said, at }], redos: [] };
    });
    void onChange(next, prod);
    if (quiet) toast.clear();
    else toast.show(said, { label: "Undo", run: () => window.dispatchEvent(new Event(UNDO_EVENT)) });
  };
  const step = (back: boolean) => {
    const s = (back ? history.undos : history.redos).at(-1);
    if (!s) return false;
    if (s.race) {
      // A race step undoes once, on the server; it isn't redone from here.
      if (back) races.undo(s.race);
      setHistory((h) => (back ? { undos: h.undos.slice(0, -1), redos: h.redos } : { undos: h.undos, redos: h.redos.slice(0, -1) }));
      return true;
    }
    void onChange(back ? rebase(prod, s.after, s.before) : rebase(prod, s.before, s.after), prod);
    setHistory((h) => (back ? { undos: h.undos.slice(0, -1), redos: [...h.redos, s] } : { undos: [...h.undos, s], redos: h.redos.slice(0, -1) }));
    toast.show(`${back ? "Undid" : "Redid"}: ${s.said}`);
    return true;
  };
  // Back to just before one of your edits: that one and everything you did after it, in order.
  const undoTo = (id: number) => {
    const i = history.undos.findIndex((x) => x.id === id);
    if (i < 0) return;
    const gone = history.undos.slice(i).reverse();
    let arch = prod;
    for (const sn of gone) {
      if (sn.race) races.undo(sn.race);
      else arch = rebase(arch, sn.after, sn.before);
    }
    void onChange(arch, prod);
    setHistory((h) => ({ undos: h.undos.slice(0, i), redos: [...h.redos, ...gone.filter((sn) => !sn.race)] }));
    toast.show(gone.length === 1 ? `Undid: ${gone[0]?.said}` : `Undid ${gone.length} edits`);
  };
  // The toast's Undo runs after renders it didn't see, so it asks through an event the page
  // answers with its newest history.
  useEffect(() => {
    const on = () => step(true);
    window.addEventListener(UNDO_EVENT, on);
    return () => window.removeEventListener(UNDO_EVENT, on);
  });

  const labelOf = (id: string) => prod.nodes.find((n) => n.id === id)?.label ?? id;
  const patch = (id: string, change: Partial<ArchNode>, said: string) => commit({ ...prod, nodes: prod.nodes.map((n) => (n.id === id ? { ...n, ...change } : n)) }, said, true);
  const select = (ids: string[]) => {
    setSelection(ids);
    onSelect(ids.length === 1 ? (ids[0] ?? null) : null);
    if (ids.length) setOpenAsset(null);
    if (ids.length && pop === "talk") setPop(null);
  };
  // A new card or note where you put it (or at the foot of its lane, from the lists).
  const add = (kind: NodeKind, at?: [number, number]) => {
    const label = NEW_LABEL[kind];
    let id = slug(label);
    const taken = new Set(prod.nodes.map((n) => n.id));
    for (let i = 2; taken.has(id); i++) id = `${slug(label)}-${i}`;
    commit({ ...prod, nodes: [...prod.nodes, { id, kind, label, status: "idea", ...(at ? { at } : {}), ...(kind === "surface" ? { surface: "owned" as const } : {}) }] }, `Added “${unquote(label)}”`, true);
    setFresh(id);
    select([id]);
    if (kind === "note") setEditing(id);
  };
  // A value or copy card (docs/explorations/visual-canvas.md): picked from the offer, the facts or the copy,
  // then put where the place tool was clicked. New copy is saved first, then the card points at it.
  const [placing, setPlacing] = useState<{ kind: "named" | "copy"; at: [number, number] } | null>(null);
  const placeLens = async (p: Placed, at: [number, number]) => {
    setPlacing(null);
    let copy = p.kind === "copy" && "copy" in p ? p.copy : "";
    if (p.kind === "copy" && "draft" in p) {
      const taken = new Set(ws.assets.map((a) => a.id));
      const base = slug(p.draft.title || p.draft.body.slice(0, 40)) || p.draft.kind;
      copy = base;
      for (let i = 2; taken.has(copy); i++) copy = `${base}-${i}`;
      try {
        await api.saveAsset(ws.product, copy, { kind: p.draft.kind, title: p.draft.title, body: p.draft.body });
      } catch (e) {
        setError((e as Error).message);
        return;
      }
    }
    const base = p.kind === "named" ? `value-${p.value.replace(/^fact:/, "")}` : `copy-${copy}`;
    const taken = new Set(prod.nodes.map((n) => n.id));
    let id = slug(base);
    for (let i = 2; taken.has(id); i++) id = `${slug(base)}-${i}`;
    const node: ArchNode = p.kind === "named" ? { id, kind: "named", label: "", status: "idea", at, value: p.value } : { id, kind: "copy", label: "", status: "idea", at, copy, frame: p.frame };
    commit({ ...prod, nodes: [...prod.nodes, node] }, p.kind === "named" ? "Added a value card" : "Added a copy card", true);
    setFresh(id);
    select([id]);
  };
  // A starter card, already named, so the first board reads like a sentence.
  const addNamed = (kind: NodeKind, label: string, at: [number, number]) => {
    let id = slug(label);
    const taken = new Set(prod.nodes.map((n) => n.id));
    for (let i = 2; taken.has(id); i++) id = `${slug(label)}-${i}`;
    commit({ ...prod, nodes: [...prod.nodes, { id, kind, label, status: "idea", at, ...(kind === "surface" ? { surface: "owned" as const } : {}) }] }, `Added “${unquote(label)}”`, true);
    select([id]);
    setEditing(id);
  };
  const removeMany = (ids: string[]) => {
    const gone = new Set(ids);
    commit({ ...prod, nodes: prod.nodes.filter((m) => !gone.has(m.id)), edges: prod.edges.filter((e) => !gone.has(e.from) && !gone.has(e.to)) }, ids.length === 1 ? `Deleted “${unquote(labelOf(ids[0] ?? ""))}”` : `Deleted ${plural(ids.length, "card")}`);
    select([]);
  };
  const remove = (n: ArchNode) => removeMany([n.id]);
  // A card a person drags is pinned where they drop it: Tidy and agents leave it there (core/boardops.ts).
  const moveTo = (to: Record<string, [number, number]>) => commit({ ...prod, nodes: prod.nodes.map((n) => (to[n.id] ? { ...n, at: to[n.id], pinned: true as const } : n)) }, Object.keys(to).length === 1 ? `Moved “${unquote(labelOf(Object.keys(to)[0] ?? ""))}”` : `Moved ${plural(Object.keys(to).length, "card")}`, true);
  // Frames change as one list, with any cards that moved along (a frame dragged with its cards, Tidy).
  const setFrames = (frames: BoardFrame[], moves: Record<string, [number, number]>) => {
    const was = prod.frames ?? [];
    const said = Object.keys(moves).length && frames.length >= was.length ? (frames.some((f) => f.id.startsWith("lane-")) && !was.some((f) => f.id.startsWith("lane-")) ? "Laid out by section" : "Moved a frame") : frames.length > was.length ? "Added a frame" : frames.length < was.length ? "Removed a frame" : "Changed a frame";
    commit({ ...prod, frames, nodes: prod.nodes.map((n) => (moves[n.id] ? { ...n, at: moves[n.id] } : n)) }, said, said === "Moved a frame" || said === "Changed a frame");
    // The board's widgets move with Tidy and with their frame too; where they sit is kept apart.
    const widgetMoves = Object.fromEntries(Object.entries(moves).filter(([id]) => isWidget(id)));
    if (Object.keys(widgetMoves).length) moveWidgets(widgetMoves);
  };
  const link = (from: string, to: string) => commit({ ...prod, edges: [...prod.edges, { from, to }] }, `Linked “${unquote(labelOf(from))}” to “${unquote(labelOf(to))}”`);
  const unlink = (e: { from: string; to: string }) => commit({ ...prod, edges: prod.edges.filter((x) => !(x.from === e.from && x.to === e.to)) }, `Removed the link from “${unquote(labelOf(e.from))}” to “${unquote(labelOf(e.to))}”`);

  // Claude's last change: keep it (the marks go solid), or undo it in one click; your own
  // cards stay. Undoing a big change asks first, in a dialog that says how much goes.
  const [undoing, setUndoing] = useState(false);
  const lastSize = last ? last.added.length + last.changed.length + last.removed.length : 0;
  const big = lastSize > 6;
  const [sure, setSure] = useState(false);
  const keep = () => {
    if (!last) return;
    const at = last.at;
    setKeeping(at);
    (lastRun ? api.keepRun(ws.product, lastRun.id) : api.keepChange(ws.product, at)).then(onReload, (e: Error) => {
      setKeeping(null);
      setError(e.message);
    });
  };
  const undoClaude = () => {
    if (!last) return;
    if (big && !sure) return setSure(true);
    setUndoing(true);
    (lastRun ? api.undoRun(ws.product, lastRun.id) : api.undo(ws.product, last.at))
      .then(onReload, (e: Error) => setError(e.message))
      .finally(() => {
        setUndoing(false);
        setSure(false);
      });
  };

  // ---------------------------------------------------------------- Claude

  const [asking, setAsking] = useState(false);
  const busy = asking || ws.requests.some((r) => r.status === "running");
  const askAbout = (sel: string[], instruction: string, asked: string) => {
    setAsking(true);
    return api
      .request(ws.product, sel, instruction, asked)
      .then(onReload, (e: Error) => setError(e.message))
      .finally(() => setAsking(false));
  };
  // Under a lens card's face: a changed fact's own actions (It's true, Fix the wording, Drop it), an empty number's Measure.
  const lensFoot = (lens: BoardCard) => {
    if (lens.kind === "fact") return <FactActions card={lens} product={ws.product} onFix={(instruction, asked) => void askAbout([lens.id], instruction, asked)} onChanged={onReload} />;
    const node = prod.nodes.find((x) => x.id === lens.id);
    if (lens.kind === "number" && node) return <NumberMeasure card={lens} node={node} onAsk={(instruction, asked) => void askAbout([lens.id], instruction, asked)} />;
    return null;
  };
  // What a fact or number card is called where only its name shows (zoomed out): it stores no words of its own.
  const lensName = (id: string): string | null => {
    // Only a lens card (value, copy, fact, number) is named by what it shows; every other card keeps its own name.
    const l = ws.cards.find((c) => c.id === id && isRefKind(c.kind as ArchNode["kind"]));
    // A number is named by its value, so a board zoomed out still reads as numbers.
    return l?.kind === "fact" ? l.text : l?.kind === "number" ? (l.value === null ? l.label : `${amount(l.value)} ${l.label}`) : l ? lensLabel(l) : null;
  };
  // A card's number on the board, just right of it: the card already showing it, or a new one.
  const showNumber = (n: ArchNode) => {
    const source = numberSourceOf(n, ws);
    if (!source) return;
    const same = prod.nodes.find((x) => x.kind === "number" && JSON.stringify(x.source) === JSON.stringify(source));
    if (same) return select([same.id]);
    let id = `${n.id}-number`;
    const taken = new Set(prod.nodes.map((x) => x.id));
    for (let i = 2; taken.has(id); i++) id = `${n.id}-number-${i}`;
    const at: [number, number] = [(n.at?.[0] ?? 0) + cardSize(n)[0] + 24, n.at?.[1] ?? 0];
    commit({ ...prod, nodes: [...prod.nodes, { id, kind: "number", label: "", status: "live", source, at, ...(n.area ? { area: n.area } : {}) }] }, `Showed the number of “${unquote(n.label || n.id)}”`, true);
    select([id]);
  };

  // ---------------------------------------------------------------- copy

  const showAsset = (id: string | null) => {
    setOpenAsset(id);
    if (id) {
      setSelection([]);
      onSelect(null);
    }
  };
  const startCopy = (kind: AssetKind, card: string | null) => {
    const id = newAssetId(kind, card, new Set(ws.assets.map((a) => a.id)));
    api.saveAsset(ws.product, id, { kind, card, body: "" }).then(
      () => {
        onReload();
        showAsset(id);
      },
      (e: Error) => setError(e.message),
    );
  };
  // Copy an open alert says carries a fact that's no longer true: its chip says so too.
  const untrue = new Set(ws.waiting.flatMap((t) => (t.kind === "alert" && t.ref?.asset ? [t.ref.asset] : [])));
  // What came back by ref for one piece of copy, in one quiet line; null when nothing did.
  const resultsOf = (id: string): string | null => {
    const r = ws.results[id];
    return r ? shortLine(r.totals) : null;
  };
  const chips = (list: Asset[], indent = true) =>
    list.length > 0 && (
      <ul className={cn("space-y-1.5", indent && "mt-1.5 pl-3")}>
        {list.map((a) => (
          <li key={a.id}>
            <AssetChip asset={a} open={openAsset === a.id} untrue={untrue.has(a.id)} results={resultsOf(a.id)} onOpen={() => showAsset(openAsset === a.id ? null : a.id)} />
          </li>
        ))}
      </ul>
    );
  // Facts, each with where the code proves it and whether that still holds.
  const factWord = (f: (typeof facts)[number]): [string, string] =>
    f.status === "removed" ? ["Proof gone", "bg-destructive"] : f.status === "stale" ? ["Code changed", "bg-warning"] : writtenOnly(f) ? ["Only your docs say it", "bg-warning"] : f.status === "verified" ? ["Proven by code", "bg-success"] : ["Not checked yet", "bg-border"];
  const factList = (
    <ul className="space-y-1.5">
      {facts.map((f) => {
        const [word, dot] = factWord(f);
        return (
          <li key={f.id} className="space-y-1 rounded-tile px-3 py-2 ring-1 ring-border">
            <p className="text-sm text-foreground">{f.text}</p>
            <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
              <span className={cn("size-1.5 shrink-0 rounded-full", dot)} aria-hidden="true" />
              <span className="shrink-0">{word}</span>
              {sinceLine(f) && <span className="shrink-0">· {sinceLine(f)}</span>}
              {f.anchor?.raw && <span className="min-w-0 truncate font-mono text-[11px]">· {f.anchor.raw}</span>}
            </p>
          </li>
        );
      })}
    </ul>
  );

  // ---------------------------------------------------------------- what a card shows when open

  // The pictures Tract already took of pages and rivals (the Things view's snapshots).
  const thingsQuery = useThings(ws.product);
  // The tools Claude Code has, and which are on for this product: the Sources widget's line.
  const connectorsQuery = useQuery({ queryKey: ["connectors", ws.product], queryFn: () => api.connectors(ws.product), enabled: wide, staleTime: 5 * 60_000 });
  // Where you put the board's widgets, before the server has it back.
  const [widgetAt, setWidgetAt] = useState<Record<string, [number, number]>>({});
  // The board shows the bet by default; sources, facts, shipped and drafts are infrastructure you
  // put on it from ⌘K when they're useful. Remembered per product, in this browser.
  const widgetsKey = `tract:widgets:${ws.product}`;
  const [shownWidgets, setShownWidgets] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(widgetsKey) ?? "[]") as string[];
    } catch {
      return [];
    }
  });
  const toggleWidget = (id: string) => {
    const next = shownWidgets.includes(id) ? shownWidgets.filter((x) => x !== id) : [...shownWidgets, id];
    setShownWidgets(next);
    try {
      localStorage.setItem(widgetsKey, JSON.stringify(next));
    } catch {
      // Private window: it holds for this visit.
    }
  };
  const shotOf = new Map<string, string>();
  for (const p of [...(thingsQuery.data?.pages ?? []), ...(thingsQuery.data?.rivals ?? [])]) if (p.card && p.shot) shotOf.set(p.card, api.shotUrl(p.shot.id));
  // What Tract read from a card's real page: the page with its facts and their proof, or a
  // rival's page and what changed on it. Shown in the card's panel; its glance is on the card.
  const pageOfCard = (id: string) => thingsQuery.data?.pages.find((p) => p.card === id);
  const rivalOfCard = (id: string) => thingsQuery.data?.rivals.find((r) => r.card === id || r.id === id);
  const liveOf = (id: string): React.ReactNode => {
    const t = thingsQuery.data;
    const page = pageOfCard(id);
    if (t && page) return <PageDetail ws={ws} offer={offer} page={page} things={t} onAsk={askAbout} onReload={onReload} />;
    const rival = rivalOfCard(id);
    return rival?.url ? <RivalDetail ws={ws} rival={rival} /> : null;
  };
  // A card's glance from what Tract read: a page's facts, a rival's changes.
  const statsOf = (id: string): string | null => {
    const page = pageOfCard(id);
    if (page) {
      const f = factsOn(page, offer?.claims ?? []);
      return f.all ? [`${f.all} ${f.all === 1 ? "fact" : "facts"}`, f.open ? `${f.open} to check` : `${f.proven} proven`].join(" · ") : page.error ? "Couldn't read it" : null;
    }
    const rival = rivalOfCard(id);
    if (rival?.changed) {
      const n = rival.changed.added.length + rival.changed.removed.length;
      return n ? `${n} ${n === 1 ? "change" : "changes"}` : null;
    }
    return listWords(ws.lists[id]);
  };
  // How big a step of the workflow is: its number from a tool, else how many are on its list.
  const sizeOf = (id: string): number | null => leadOf(ws.readings[id])?.value ?? (ws.lists[id]?.total || null);
  const pictureOf = (n: ArchNode): string | null => n.image ?? shotOf.get(n.id) ?? (n.url ? (ws.previews.find((p) => p.url === n.url)?.image ?? null) : null);
  // What a buyer in this card said, word for word: the first quote saved on it.
  const quoteOf = (id: string): string | null => {
    const q = ws.said[id]?.[0]?.quote;
    return q ? unquote(q) : null;
  };
  // Faint "uses" lines from a value card to the copy cards that name it: derived, never stored.
  const usesLines = ws.cards.flatMap((v) => (v.kind === "named" ? v.usedBy.flatMap((a) => ws.cards.flatMap((c) => (c.kind === "copy" && c.asset === a ? [{ from: v.id, to: c.id }] : []))) : []));
  const flagsView: FlagsView = {
    visible: (f) => !think || flagsShown.has(f.id),
    onClear: (f) => void api.clearFlag(ws.product, f.id).then(() => (onReload(), toast.show("Not a problem: cleared")), (e: Error) => setError(e.message)),
  };
  // "Check this" and "Check the board": the checks run over that scope and pin what fails to its cards.
  const runCheck = (scope: { cards: string[] } | { frame: string } | { board: true }, what: string) =>
    void api.checkBoard(ws.product, scope).then(({ check }) => {
      setFlagsShown((was) => new Set([...was, ...check.flags.map((f) => f.id)]));
      onReload();
      const on = new Set(check.flags.map((f) => f.card)).size;
      toast.show(check.flags.length ? `${what}: ${plural(check.flags.length, "thing")} to look at on ${plural(on, "card")}` : `${what}: nothing to fix${check.cleared ? `, ${plural(check.cleared, "flag")} cleared` : ""}`);
    }, (e: Error) => setError(e.message));
  const cardView = (c: Card, inList = false) =>
    c.node.kind === "note" && editing === c.node.id ? (
      <NoteEditor
        key={c.node.id}
        text={c.node.label === NEW_LABEL.note ? "" : c.node.label}
        onSave={(text) => {
          const v = text.trim() || NEW_LABEL.note;
          if (v !== c.node.label) patch(c.node.id, { label: v }, "Wrote a note");
        }}
        onDone={() => setEditing(null)}
      />
    ) : editing === c.node.id && !isRefKind(c.node.kind) ? (
      <CardEditor
        key={c.node.id}
        label={c.node.label}
        line={c.node.notes ?? ""}
        onSave={(label, line) => patch(c.node.id, { label, notes: line || undefined }, `Edited “${unquote(label)}”`)}
        onDone={() => setEditing(null)}
      />
    ) : (
      <>
        <FlagsProvider value={flagsView}><StoryCard card={c} ws={ws} proofs={proofs.byNode.get(c.node.id) ?? []} lane={inList ? "" : cardTag(c.node.kind)} selected={selection.includes(c.node.id)} onOpen={() => select([c.node.id])} picture={pictureOf(c.node)} logo={logoFor(c.node.label, c.node.url)} quote={(c.node.kind === "audience" || c.node.kind === "competitor") && !ws.lists[c.node.id]?.total ? quoteOf(c.node.id) : null} stats={think ? null : statsOf(c.node.id)} think={think} onAct={c.node.act ? () => { const n = c.node; void askAbout(n.on ? [n.on] : [], actAsk(n.label, n.act ?? ""), n.act ?? "").then(() => remove(n)); } : undefined} onDismiss={c.node.kind === "note" && c.node.by === "claude" ? () => remove(c.node) : undefined} foot={lensFoot} /></FlagsProvider>
        {chips(ws.assets.filter((a) => a.card === c.node.id))}
        {replay && (ws.heat[c.node.id] ?? 0) >= 2 && (
          // How often this card changed today: the warmer, the more it was rewritten.
          <span aria-label={`Changed ${ws.heat[c.node.id]} times today`} className="pointer-events-none absolute -inset-1 rounded-[18px] ring-2 ring-claude/50" style={{ boxShadow: `0 0 ${Math.min(36, (ws.heat[c.node.id] ?? 0) * 6)}px color-mix(in oklab, var(--claude) 45%, transparent)` }}>
            <span className="absolute -top-2.5 -right-2 rounded-full bg-claude px-1.5 py-px text-[10px] font-medium text-background">{ws.heat[c.node.id]}×</span>
          </span>
        )}
      </>
    );

  // A sticky note: its words, and one button that hands them to Claude.
  const noteBody = (n: ArchNode) => (ask: (instruction: string, asked?: string) => void, working: boolean) => (
    <div className="space-y-3">
      <p className={cn("text-sm whitespace-pre-wrap", n.label === NEW_LABEL.note ? "text-muted-foreground" : "text-foreground")}>{n.label === NEW_LABEL.note ? "Empty note" : n.label}</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={working || n.label === NEW_LABEL.note} onClick={() => ask(`A note on the board says: "${n.label}". Do what it asks, or answer it, using the board, the facts and the code. Change the board or suggest copy if that's what it takes.`, n.label)}>
          Send to Claude
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setEditing(n.id)}>
          Edit
        </Button>
        <Button size="sm" variant="ghost" onClick={() => remove(n)}>
          Delete
        </Button>
      </div>
    </div>
  );
  // Where a card sits: what leads into it and what it leads to, with the share that got through.
  const flowOf = (id: string) => {
    const share = (a: string, b: string) => {
      const x = leadOf(ws.readings[a]);
      const y = leadOf(ws.readings[b]);
      return x && y && x.value > 0 ? `${((y.value / x.value) * 100).toFixed(y.value / x.value < 0.1 ? 1 : 0)}%` : null;
    };
    const card = (other: string, kind: string | undefined, s: string | null) => {
      const o = prod.nodes.find((x) => x.id === other);
      return o ? [{ id: o.id, label: o.label, area: areaOf(o), kind: kind ?? null, share: s }] : [];
    };
    return {
      into: prod.edges.filter((e) => e.to === id).flatMap((e) => card(e.from, e.label, share(e.from, id))),
      out: prod.edges.filter((e) => e.from === id).flatMap((e) => card(e.to, e.label, share(id, e.to))),
    };
  };
  const cardBody = (c: Card) => (ask: (instruction: string, asked?: string) => void, working: boolean) => {
    const n = c.node;
    if (n.kind === "note") return noteBody(n)(ask, working);
    // A fact card's proof is its own claim.
    const mine = n.kind === "fact" ? facts.filter((x) => x.id === n.claim) : (proofs.byNode.get(n.id) ?? []);
    const edits: CardEdits = {
      rename: (label) => patch(n.id, { label }, `Renamed “${unquote(n.label)}”`),
      setLink: (url) => {
        patch(n.id, url ? { url } : { url: undefined }, url ? `Linked “${unquote(n.label)}” to its page` : `Took the link off “${unquote(n.label)}”`);
        if (url) api.preview(url).then(onReload, (e: Error) => setError(`Saved the link, but couldn't reach the page: ${e.message}`));
      },
      checkLive: (url) => api.preview(url).then(onReload),
      addSaid: (quote, source) => api.addSaid(ws.product, n.id, quote, source).then(onReload),
      removeSaid: (id) => api.removeSaid(ws.product, id, n.id).then(onReload),
      describe: (notes) => patch(n.id, notes ? { notes } : { notes: undefined }, `Edited “${unquote(n.label)}”`),
      setStatus: (status: NodeStatus) => patch(n.id, { status }, `Status of “${unquote(n.label)}”`),
      remove: () => remove(n),
    };
    return (
      <CardPanel
        card={c}
        ws={ws}
        proofs={mine}
        next={nextFor(n, ws, bet, mine)}
        ask={ask}
        busy={working}
        fresh={fresh === n.id}
        edits={edits}
        onTools={onTools}
        onConfirm={(claim) => api.confirmClaim(ws.product, claim).then(onReload)}
        live={liveOf(n.id)}
        list={
          <ListSection
            product={ws.product}
            node={n}
            list={ws.lists[n.id]}
            measured={Boolean(leadOf(ws.readings[n.id]))}
            onRule={(find) => patch(n.id, find ? { find } : { find: undefined }, `What belongs on “${unquote(n.label)}”`)}
            onOpen={() => setListOf(n.id)}
            onChanged={onReload}
          />
        }
        look={<CardLook node={n} onChange={(change, said) => patch(n.id, change, said)} />}
        copy={
          <div className="space-y-2">
            {chips(ws.assets.filter((a) => a.card === n.id), false)}
            <AddCopy kinds={ADD_KINDS} onAdd={(k) => startCopy(k, n.id)} />
          </div>
        }
        flow={flowOf(n.id)}
        history={ws.activity.filter((a) => a.cards.includes(n.id))}
        working={(() => {
          const r = ws.requests.find((x) => x.status === "running" && x.selection.includes(n.id));
          return r ? r.progress || r.steps.at(-1) || "Claude is reading" : null;
        })()}
        onOpenCard={(id) => select([id])}
        onFollow={n.kind === "audience" ? () => setPathFrom(pathFrom === n.id ? null : n.id) : undefined}
        onShowNumber={n.kind !== "number" && numberSourceOf(n, ws) ? () => showNumber(n) : undefined}
      />
    );
  };
  const assetBody = (a: Asset) => (
    <AssetPanel
      key={a.id}
      product={ws.product}
      asset={a}
      cards={prod.nodes.map((n) => ({ id: n.id, label: n.label }))}
      asking={ws.requests.some((r) => (r.status === "running" || r.status === "open") && r.instruction.includes(`"${a.id}"`))}
      live={(() => {
        const url = prod.nodes.find((n) => n.id === a.card)?.url;
        const pv = url ? ws.previews.find((x) => x.url === url) : undefined;
        return url && pv ? { url, title: pv.title, description: pv.description } : null;
      })()}
      untrue={untrue.has(a.id)}
      results={ws.results[a.id]?.line ?? null}
      thread={ws.threads[a.id] ?? null}
      requests={ws.requests}
      onAsk={(i, asked) => void askAbout(a.card ? [a.card] : [], i, asked)}
      onChanged={onReload}
      onDeleted={() => {
        showAsset(null);
        onReload();
      }}
    />
  );

  // The editor beside the open card (or the open copy), with the card's conversation under it.
  const head = (title: string, close: () => void) => (
    <header className="sticky top-0 z-raised flex h-11 shrink-0 items-center gap-2 bg-background pr-1.5 pl-4">
      <h2 className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{title}</h2>
      <Tooltip label="Close" keys="Esc">
        <Button variant="ghost" size="icon" className="size-8" aria-label="Close" onClick={close}>
          <X />
        </Button>
      </Tooltip>
    </header>
  );
  const editor = (() => {
    if (asset) {
      const onBoard = asset.card && prod.nodes.some((n) => n.id === asset.card) ? asset.card : null;
      return {
        card: onBoard,
        label: asset.title || KIND_LABEL[asset.kind],
        content: (
          <>
            {head(asset.title || KIND_LABEL[asset.kind], () => showAsset(null))}
            <div className="px-4 pb-4">{assetBody(asset)}</div>
          </>
        ),
      };
    }
    if (!current || editing === current.node.id) return null;
    const talk = scopeOf(ws.requests, [current.node.id]);
    return {
      card: current.node.id,
      label: current.node.kind === "note" ? "Note" : current.node.label,
      content: (
        <>
          {/* The name is edited at the top of the card itself, so the header says what kind of thing it is. */}
          {head(current.node.kind === "note" ? "Note" : SHAPE_LABEL[shapeOf(current.node)], () => select([]))}
          {/* What the card proves and what to do next lead; how it looks waits, folded, above Delete. */}
          {/* The inspector's sections run edge to edge, each with its own gutter. */}
          <div className="pb-4">
            {cardBody(current)((i, asked) => void askAbout([current.node.id], i, asked ?? ""), busy)}
            {talk.length > 0 && (
              <section aria-label="Conversation" className="space-y-3 border-t border-border px-4 pt-4">
                <Conversation requests={talk} arch={prod} runner={ws.runner} onChanged={onReload} onError={setError} />
              </section>
            )}
          </div>
        </>
      ),
    };
  })();

  // ---------------------------------------------------------------- the bar

  const queue = ws.waiting;
  const gateActions = {
    bet: () => {
      setPop(null);
      // The bet is written in the Claude tab: open it there, on the GTM, with nothing selected.
      setInboxOpen(null);
      setTab("claude");
      setEditingBet(true);
      select([]);
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-label="Who will pay"]')?.focus());
    },
    openAsset: (id: string) => {
      setPop(null);
      setInboxOpen(null);
      setTab("card");
      showAsset(id);
    },
    ask: (i: string, asked: string) => {
      setInboxOpen(null);
      setTab("claude");
      void askAbout([], i, asked);
      setPop("talk");
    },
    ship: () => {
      setInboxOpen(null);
      setTab("claude");
      void askAbout([], shipAsk(ws.unshipped.commits), "Write up what I shipped");
      setPop("talk");
    },
    count: () => {
      setPop(null);
      // The bet's card opens in the Claude tab with nothing selected; it's where you count.
      setBetOpen(true);
      setInboxOpen(null);
      setTab("claude");
      setEditingBet(false);
      select([]);
      requestAnimationFrame(() => {
        const card = document.getElementById("bet-card");
        card?.scrollIntoView({ block: "nearest" });
        card?.focus();
      });
    },
  };
  // A decision picked on the portfolio home: run its one action here, once.
  // It runs on the next frame, once the board has drawn, and a frame cancelled before it runs never acts.
  useEffect(() => {
    if (!act) return;
    const frame = requestAnimationFrame(() => {
      const t = ws.waiting.find((x) => x.id === act);
      const main = t ? mainOf(t, ws.product, bet) : null;
      if (main?.open) main.open(gateActions);
      else if (t) setInboxOpen(t.id);
      onActed?.();
    });
    return () => cancelAnimationFrame(frame);
    // Only when a new decision arrives; the actions are rebuilt every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [act]);
  // A lens dims every card it doesn't name.
  const blockingCards = new Set([...ws.checks.checks.flatMap((c) => (c.card ? [c.card] : [])), ...ws.waiting.flatMap((t) => (t.ref?.card ? [t.ref.card] : []))]);
  const lens = pop === "blocking" ? blockingCards : pop === "copy" ? new Set(ws.assets.flatMap((a) => (a.card ? [a.card] : []))) : pop === "facts" ? new Set([...proofs.byNode].filter(([, list]) => list.length > 0).map(([id]) => id)) : null;
  // A lens that names no card leaves the board alone.
  const dim = lens && lens.size > 0 ? lens : null;

  // ---------------------------------------------------------------- watching it change

  const askToNotify = useNotify(ws);
  // The checks come with every workspace; "Check links now" waits for the links and shows that answer until the next write.
  const [checked, setChecked] = useState<{ for: Workspace; checks: GtmChecks } | null>(null);
  const checks = checked && checked.for === ws ? checked.checks : ws.checks;
  const [checksOpen, setChecksOpen] = useState(() => view.look);
  const [gtmOpen, setGtmOpen] = useState(false);
  // The checkpoints show in Activity only when asked for from ⌘K.
  const [checkpointsShown, setCheckpointsShown] = useState(false);
  // A link or Back changed what the panels show: follow it. Then the address follows the panels.
  const [viewSeen, setViewSeen] = useState(view);
  if (view !== viewSeen) {
    setViewSeen(view);
    if (view.tab === "activity" || tab === "activity") setTab(view.tab ?? "claude");
    if (view.inbox !== inboxOpen) setInboxOpen(view.inbox);
    if (view.look !== checksOpen) setChecksOpen(view.look);
  }
  useEffect(() => {
    onView?.({ tab: tab === "activity" ? "activity" : null, inbox: inboxOpen, look: checksOpen });
  }, [tab, inboxOpen, checksOpen, onView]);
  // The layers panel, remembered: closed until you want it.
  const [layersOpen, setLayersOpen] = useState(() => {
    try {
      return localStorage.getItem("tract:layers") === "open";
    } catch {
      return false;
    }
  });
  const setLayers = (on: boolean) => {
    setLayersOpen(on);
    try {
      localStorage.setItem("tract:layers", on ? "open" : "closed");
    } catch {
      /* private window: it just won't be remembered */
    }
  };
  const [checking, setChecking] = useState(false);
  const checkNow = () => {
    setChecking(true);
    api
      .checks(ws.product)
      .then((c) => setChecked({ for: ws, checks: c }), (e: Error) => setError(e.message))
      .finally(() => setChecking(false));
  };
  // Bring cards into view and select them, from the feed, a number or a check.
  const showCards = (ids: string[]) => {
    const here = ids.filter((id) => ws.architecture.nodes.some((n) => n.id === id));
    if (!here.length) return;
    select(here);
    canvas.current?.focus(here[0] ?? "");
  };
  const waitingRuns = ws.runs.filter((r) => !r.settled && r.changes.length).length;
  const startReplay = () => {
    api.replay(ws.product).then(
      (snaps) => {
        if (snaps.length < 2) return toast.show("Nothing to replay yet: the day starts with the next change.");
        select([]);
        setReplay({ snaps, i: 0 });
      },
      (e: Error) => setError(e.message),
    );
  };
  const replayTo = useCallback((i: number) => setReplay((r) => (r ? { ...r, i: Math.max(0, Math.min(r.snaps.length - 1, i)) } : r)), []);
  // Going back to a board from the replay is a person's edit like any other, so ⌘Z takes it back.
  const restoreReplay = () => {
    const snap = replay?.snaps[replay.i];
    if (!snap) return;
    setReplay(null);
    commit(snap.board, `Went back to the board at ${new Date(snap.at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`, false, ws.architecture);
  };
  const activityPanel = (
    <ActivityPanel
      ws={ws}
      busy={undoing || keeping !== null}
      onCard={showCards}
      onKeepRun={(run) => void api.keepRun(ws.product, run).then(onReload, (e: Error) => setError(e.message))}
      onUndoRun={(run) => void api.undoRun(ws.product, run).then(onReload, (e: Error) => setError(e.message))}
      checkpoints={checkpointsShown}
      onHistory={() => setHistoryOpen(true)}
      onReviewRun={setReviewing}
      onTrust={(on) => void api.setTrust(ws.product, on).then(onReload, (e: Error) => setError(e.message))}
      onSaveCheckpoint={(name) => void api.saveCheckpoint(ws.product, name).then(() => (onReload(), toast.show("Checkpoint saved")), (e: Error) => setError(e.message))}
      onRestoreCheckpoint={(id, name) => void api.restoreCheckpoint(ws.product, id).then(() => (onReload(), toast.show(`Back to “${name}”. ⌘Z or History takes it back.`)), (e: Error) => setError(e.message))}
      onAsk={(cards, instruction, asked) => {
        askToNotify();
        setTab("claude");
        void askAbout(cards, instruction, asked);
      }}
    />
  );

  const commands: Command[] = [
    ...COLUMNS.map((c, col) => ({ id: `section-${col}`, label: `Section: ${c.title}, ${c.question.toLowerCase()}`, run: () => setSectionOpen(col) })),
    { id: "think", label: `${THINK_ASKED}: Claude brings openings, conflicts and drift onto the board`, run: () => void askAbout([], thinkAsk(), THINK_ASKED).then(() => toast.show("Claude is thinking on the board")) },
    ...BOARD_LAYOUTS.map((l) => ({ id: `layout-${l}`, label: `Layout: ${LAYOUT_LABEL[l]}`, run: () => setLayout(l) })),
    { id: "check-board", label: "Check the board: proof, drift, limits, two frames saying it two ways, craft, numbers with no trail", run: () => runCheck({ board: true }, "Checked the board") },
    { id: "mode", label: think ? "Run the board: numbers and status back" : "Think: quiet the numbers, bring notes and ideas forward", run: () => setMode(think ? "run" : "think") },
    { id: "catch-up", label: `${CATCH_UP_ASKED}: Claude reads the site, the web and your tools onto the board`, run: () => void askAbout([], catchUpAsk(), CATCH_UP_ASKED) },
    ...([
      [WIDGET.sources, "Sources"],
      [WIDGET.facts, "Facts"],
      [WIDGET.shipped, "Shipped"],
      [WIDGET.drafts, "Drafts"],
    ] as const).map(([id, name]) => ({ id: `widget-${id}`, label: `${shownWidgets.includes(id) ? "Take off" : "Put on"} the board: ${name}`, run: () => toggleWidget(id) })),
    { id: "copy", label: "Copy", run: () => setPop("copy") },
    { id: "facts", label: "Facts", run: () => setPop("facts") },
    { id: "blocking", label: "What blocks the bet: only the cards with a red, amber or a decision", keys: "G", run: () => setPop(pop === "blocking" ? null : "blocking") },
    { id: "waiting", label: "Waiting on you", run: () => setPop("queue") },
    { id: "talk", label: "Conversation", run: () => setPop("talk") },
    { id: "note", label: "New note", keys: "N", run: () => canvas.current?.place("note") },
    { id: "tidy", label: "Tidy into frames", run: () => canvas.current?.tidy() },
    ...(ws.pages.length > 1 ? [{ id: "compare", label: "Compare GTMs", run: () => setComparing(true) }] : []),
    { id: "history", label: "History: undo to any point", run: () => setHistoryOpen(true) },
    { id: "overview", label: "Overview: zoom out to each frame's totals", keys: "⌘−", run: () => canvas.current?.overview() },
    { id: "ask", label: "Ask Claude about what's selected", keys: "A", run: () => askAboutSelection() },
    { id: "bet", label: "The bet: keep, test longer, or kill it", keys: "B", run: () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "b", bubbles: true })) },
    ...(selection.length === 1 ? [{ id: "edit", label: "Edit the selected card here", keys: "2×click", run: () => editCard(selection[0] ?? "") }] : []),
    ...(last && !settled && last.added.length ? [{ id: "keep", label: "Keep Claude's change", keys: "Tab", run: keep }, { id: "undo-ghost", label: "Undo Claude's change", keys: "U", run: undoClaude }] : []),
    { id: "link", label: "Link two cards: drag from a card's edge dot", run: () => toast.show("Select a card, then drag from the dot on its right edge to another card.") },
    { id: "count", label: "Count the bet from a connected tool", run: () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "b", bubbles: true })) },
    { id: "add-card", label: "Add a card", keys: "C", run: () => canvas.current?.place("audience") },
    { id: "add-value", label: "Add a value card: the promise, the price, the offer or a fact", run: () => canvas.current?.place("named") },
    { id: "add-copy", label: "Add a copy card: copy in the place it's read", run: () => canvas.current?.place("copy") },
    { id: "keys", label: "Keys", keys: "?", run: () => setKeysOpen(true) },
    ...(selection.length ? [{ id: "frame", label: "Frame the selection", keys: "F", run: () => canvas.current?.frame() }] : []),
    { id: "fit", label: "Fit everything", keys: "⇧1", run: () => canvas.current?.fit() },
    ...(selection.length ? [{ id: "fork", label: selection.length === 1 ? "Fork: race this card side by side" : `Fork: race these ${selection.length} cards side by side`, run: () => races.fork(selection, raceNameFor(selection, prod.nodes, ws.cards)) }] : []),
    ...(last ? [{ id: "undo-claude", label: "Undo Claude's last change", run: undoClaude }] : []),
    { id: "checks", label: `Checks: ${checks.status === "pass" ? "all pass" : `${checks.checks.length} to look at`}`, run: () => setChecksOpen(true) },
    { id: "activity", label: "Activity: every write, runs, checkpoints", run: () => setTab("activity") },
    { id: "replay", label: "Replay today", run: startReplay },
    { id: "checkpoint", label: "Save a checkpoint", run: () => void api.saveCheckpoint(ws.product, "").then(() => (onReload(), toast.show("Checkpoint saved")), (e: Error) => setError(e.message)) },
    {
      id: "checkpoints",
      label: `Checkpoints: go back to one${ws.checkpoints.length ? ` (${ws.checkpoints.length})` : ""}`,
      run: () => {
        setCheckpointsShown(true);
        setTab("activity");
      },
    },
    { id: "gtms", label: `GTMs: ${ws.pages.length > 1 ? "open, add, rename" : "add one to try something"}`, run: () => setGtmOpen(true) },
    { id: "fork", label: "Fork this GTM to try something", run: () => void api.addPage(ws.product, `${ws.pages.find((x) => x.id === ws.page)?.name ?? "Main"} (fork)`, true).then(onReload, (e: Error) => setError(e.message)) },
    { id: "settings", label: "Settings", run: onTools },
    { id: "start", label: "Start another product", run: onStart },
  ];

  const placeholder = asset ? `Ask about this ${KIND_LABEL[asset.kind].toLowerCase()}` : current ? (current.node.kind === "note" ? "Ask about this note" : `Ask about ${current.node.label}`) : many.length ? `Ask about these ${many.length}` : "Ask, or / for anything";
  const onAsk = (text: string) => {
    if (asset) return askAbout(asset.card ? [asset.card] : [], `About the copy "${asset.id}" (get_assets): ${text}`, text);
    if (selection.length !== 1) setPop("talk");
    return askAbout(selection, text, text);
  };

  const trail = last && !settled && (
    <AboveLine key="trail">
      <Tooltip label={last.why || "Claude's last change"} disabled={!last.why}>
        <span className="min-w-0 truncate">
          Claude {tally(last, ["added # cards", "changed # cards", "removed # cards"])|| "changed the board"}
        </span>
      </Tooltip>
      <Button size="sm" variant="ghost" onClick={keep}>
        Keep them
      </Button>
      <Button size="sm" variant="ghost" disabled={undoing} onClick={undoClaude}>
        <Undo2 /> {undoing ? "Undoing…" : "Undo"}
      </Button>
    </AboveLine>
  );
  const shownError = error ?? (wsError !== dismissed ? wsError : null);
  const errorLine = shownError && (
    <AboveLine key="error" tone="error" className="w-full justify-between">
      <span className="min-w-0 break-words">{shownError}</span>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => {
          setError(null);
          setDismissed(wsError);
        }}
      >
        Dismiss
      </Button>
    </AboveLine>
  );
  const undoDialog = last && (
    <ConfirmDialog
      open={sure}
      onOpenChange={setSure}
      title={`Undo all ${lastSize} of Claude's changes?`}
      description={
        <>
          This takes back everything in Claude's last change: {tally(last, ["# new cards", "# edits", "# removals"])}. Your own cards stay.
        </>
      }
      confirm={undoing ? "Undoing…" : `Undo all ${lastSize}`}
      busy={undoing}
      onConfirm={undoClaude}
    />
  );
  const popped =
    pop === "copy" ? (
      <Above key="copy" id="copy" title={`Copy · ${ws.assets.length}`} onClose={() => setPop(null)} actions={<AddCopy kinds={ADD_KINDS} onAdd={(k) => startCopy(k, null)} />}>
        {ws.assets.length ? chips(ws.assets, false) : <p className="text-sm text-muted-foreground">No copy yet.</p>}
      </Above>
    ) : pop === "facts" ? (
      <Above key="facts" id="facts" title={`Facts · ${facts.length}`} onClose={() => setPop(null)}>
        {facts.length ? factList : <p className="text-sm text-muted-foreground">No facts yet.</p>}
      </Above>
    ) : pop === "blocking" ? (
      <Above key="blocking" id="blocking" title={blockingCards.size ? `What blocks the bet · ${blockingCards.size}` : "Nothing blocks the bet"} onClose={() => setPop(null)}>
        {blockingCards.size ? (
          <ul className="space-y-px">
            {[...blockingCards].map((id) => {
              const n = prod.nodes.find((x) => x.id === id);
              if (!n) return null;
              const why = ws.checks.checks.find((c) => c.card === id) ?? null;
              const wait = ws.waiting.find((t) => t.ref?.card === id) ?? null;
              return (
                <li key={id}>
                  <button type="button" onClick={() => showCards([id])} className="flex w-full items-center gap-2.5 rounded-item px-2 py-1.5 text-left text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection">
                    <span className={cn("size-2 shrink-0 rounded-full", why?.level === "fail" ? "bg-destructive" : "bg-warning")} aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate text-foreground">{n.label}</span>
                    <span className="shrink-0 truncate text-xs text-muted-foreground">{why?.title ?? wait?.title ?? ""}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Every card on the way to the sale has its number and no red.</p>
        )}
      </Above>
    ) : null;


  // ---------------------------------------------------------------- keys

  useKeys(
    (e: KeyboardEvent) => {
      // ⌘K handles its own keys while it's open; once closed it may still be fading out, and that
      // mustn't swallow the next Escape. Any other dialog that's open does.
      const otherModal = document.querySelector('[role="dialog"]:not([data-canvas-panel]):not([data-palette]):not([aria-modal="false"]), [role="alertdialog"]');
      const inClosingPalette = !palette && e.target instanceof HTMLElement && Boolean(e.target.closest("[data-palette]"));
      if ((typing(e.target) && !inClosingPalette) || palette || (otherModal && modalOpen())) return;
      // With the bet card focused, its own keys (K, T, X) win.
      if (document.activeElement?.closest("#bet-card") && !e.metaKey && !e.ctrlKey && e.key !== "Escape") return;
      // A right-click menu that's open owns the keys.
      if (menu) return;
      // Replaying: the arrows step through the day, Esc comes back to now.
      if (replay) {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          replayTo(replay.i + (e.key === "ArrowRight" ? 1 : -1));
        } else if (e.key === "Escape") {
          e.preventDefault();
          setReplay(null);
        }
        return;
      }
      // Using a key is how a hint gets learned.
      if (!e.metaKey && !e.ctrlKey && !e.altKey && selection.length) {
        const k = e.key.toLowerCase();
        if (k === "f") hintUsed(selection.length > 1 ? "multi" : "select");
        if (k === "a" || (k === "enter" && selection.length === 1)) hintUsed("select");
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        // Your own edits first; then Claude's last change, if you haven't kept it.
        if (!step(!e.shiftKey) && !e.shiftKey && last && !settled) undoClaude();
      } else if (wide && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette(true);
      } else if (e.key === "/" && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        if (wide) setPalette(true);
        else document.getElementById(BAR_INPUT)?.focus();
      } else if (wide && !e.metaKey && !e.ctrlKey && !e.altKey && (e.key === "Tab" || e.key.toLowerCase() === "k") && ghosts?.size && !e.shiftKey) {
        hintUsed("keep");
        // Tab or K keeps Claude's change (its ghost cards go solid); U undoes it.
        e.preventDefault();
        keep();
      } else if (wide && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === "u" && last && !settled) {
        e.preventDefault();
        hintUsed("keep");
        undoClaude();
      } else if (wide && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === "a") {
        // A: ask Claude about what's selected.
        e.preventDefault();
        setInboxOpen(null);
        setTab("claude");
        requestAnimationFrame(() => document.getElementById(BAR_INPUT)?.focus());
      } else if (wide && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === "b") {
        // B: the bet, with its keys live (K keep and scale, T test longer, X kill it).
        e.preventDefault();
        select([]);
        setInboxOpen(null);
        setTab("claude");
        requestAnimationFrame(() => document.getElementById("bet-card")?.focus());
      } else if (wide && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === "g") {
        // G: only what blocks the bet stays bright.
        e.preventDefault();
        setPop(pop === "blocking" ? null : "blocking");
      } else if (wide && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === "p" && (pathFrom || (selection.length === 1 && prod.nodes.find((n) => n.id === selection[0])?.kind === "audience"))) {
        // P: follow the selected buyer's route through the board; again to stop.
        e.preventDefault();
        setPathFrom(pathFrom ? null : (selection[0] ?? null));
      } else if (wide && e.key === "Enter" && selection.length === 1 && !e.metaKey) {
        e.preventDefault();
        setInboxOpen(null);
        setTab("card");
      } else if (wide && e.key === "?") {
        e.preventDefault();
        setKeysOpen(true);
      } else if (e.key === "Escape") {
        if (pathFrom) setPathFrom(null);
        else if (pop) setPop(null);
        else {
          select([]);
          setOpenAsset(null);
        }
      }
    },
    // Capture: a dialog that's still fading out (⌘K just ran a command) stops Escape before it
    // bubbles, so the board listens first; the checks above keep real dialogs in charge of their keys.
    { capture: true },
  );

  // ---------------------------------------------------------------- narrow screens: lists

  const laneFooter = (title: string) => {
    if (title === "Product") return facts.length > 0 ? factList : null;
    const kinds = LANE_COPY[title];
    if (!kinds) return null;
    const loose = ws.assets.filter((a) => (!a.card || !prod.nodes.some((n) => n.id === a.card)) && kinds.includes(a.kind));
    return (
      <div className="space-y-2 pt-3">
        <h3 className="px-1 text-sm text-muted-foreground">Copy</h3>
        {chips(loose, false)}
        <AddCopy kinds={kinds} onAdd={(k) => startCopy(k, null)} />
      </div>
    );
  };
  const lists = (
    <ol className="grid gap-y-8 px-4 pt-5 pb-20">
      {COLUMNS.map((col) => (
        <li key={col.title} className="min-w-0 space-y-3">
          <h2 className="flex items-baseline gap-2 px-1 text-sm font-medium text-foreground">
            <span className={cn("size-2 shrink-0 self-center rounded-full", AREA_BG[col.area])} aria-hidden="true" />
            {col.title}
            <span className="text-xs font-normal text-muted-foreground">{col.question}</span>
          </h2>
          {col.groups.map((g, gi) => {
            const here = cards.filter((c) => c.node.kind === g.kind);
            if (gi > 0 && here.length === 0) return null;
            return (
              <div key={g.kind} className={cn("space-y-2", gi > 0 && "pt-3")}>
                {col.groups.length > 1 && <h3 className="px-1 text-sm text-muted-foreground">{g.title}</h3>}
                {here.length > 0 && (
                  <ul className="space-y-2">
                    {/* Under its group's heading a card doesn't need the group's name again. */}
                    {here.map((c) => (
                      <li key={c.node.id}>{cardView(c, true)}</li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
          {/* One Add per lane; a lane with more than one kind asks which. */}
          {col.groups.length === 1 ? (
            <AddButton column={col.title} onAdd={() => add(col.groups[0]?.kind ?? "audience")} />
          ) : (
            <Menu>
              <MenuTrigger render={<Button variant="ghost" size="sm" className="-ml-1" aria-label={`Add to ${col.title}`} />}>
                <Plus aria-hidden="true" /> Add
              </MenuTrigger>
              <MenuContent>
                {col.groups.map((g) => (
                  <MenuItem key={g.kind} onClick={() => add(g.kind)}>
                    {g.title}
                  </MenuItem>
                ))}
              </MenuContent>
            </Menu>
          )}
          {laneFooter(col.title)}
        </li>
      ))}
      <li className="min-w-0 space-y-3">
        <h2 className="px-1 text-sm font-medium text-foreground">Notes</h2>
        {cards.some((c) => c.node.kind === "note") && (
          <ul className="space-y-2">
            {cards
              .filter((c) => c.node.kind === "note")
              .map((c) => (
                <li key={c.node.id}>{cardView(c)}</li>
              ))}
          </ul>
        )}
        <AddButton column="Notes" onAdd={() => add("note")} />
      </li>
    </ol>
  );
  // On a phone a card opens as a sheet, with its own box to ask Claude.
  const sheetThread = (c: Card) => (
    <AgentThread
      key={c.node.id}
      product={ws.product}
      runner={ws.runner}
      requests={scopeOf(ws.requests, [c.node.id])}
      arch={prod}
      selection={[c.node.id]}
      onClearSelection={() => select([])}
      onChanged={onReload}
      placeholder={c.node.kind === "note" ? "Ask about this note" : `Ask about ${c.node.label}`}
      rundown={cardBody(c)}
    />
  );

  // ---------------------------------------------------------------- wide: the pen.dev layout

  const page = ws.pages.find((p) => p.id === ws.page) ?? null;
  const gtmName = page?.name ?? "Main";
  const running = ws.requests.filter((r) => r.status === "running");
  // The waiting item open in the right panel (from the Inbox or a pin on a card).
  const inboxItem = ws.waiting.find((t) => t.id === inboxOpen) ?? null;
  // How many things wait on you about each card: the pins on the canvas.
  const pins: Record<string, number> = {};
  for (const t of ws.waiting) if (t.ref?.card) pins[t.ref.card] = (pins[t.ref.card] ?? 0) + 1;
  const openInbox = (id: string | null) => {
    setInboxOpen(id);
    if (id) setOpenAsset(null);
  };

  // ---------------------------------------------------------------- the board's own widgets

  // Which section a card belongs in. A page on the product's own site is Presence; a place
  // elsewhere (a newsletter, a group, another site) is a channel, so it's Distribution.
  const ownHost = (() => {
    const hosts = prod.nodes.filter((n) => n.kind === "surface").flatMap((n) => hostOf(n.url) ?? []);
    const count = new Map<string, number>();
    for (const h of hosts) count.set(h, (count.get(h) ?? 0) + 1);
    return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  })();
  const sectionKind = (n: ArchNode): NodeKind => (n.kind === "surface" && (!n.url || hostOf(n.url) !== ownHost) ? ("channel" as NodeKind) : n.kind);
  // Which section and group a kind sits in; a section's cards, by where their kind belongs.
  const laneOfKind = (k: NodeKind): [number, number] => (k === ("widget" as NodeKind) ? [GROWTH, -1] : k === ("channel" as NodeKind) ? [DISTRIBUTION, -1] : laneSlot(k));
  // A step picked in a section's sheet: the sheet closes on that card, centred on the board.
  const openFromSection = (id: string) => {
    setSectionOpen(null);
    select([id]);
    canvas.current?.focus(id);
  };
  // A card's section is the region it sits in; a card outside every region goes by its kind.
  const sectionAt = (n: ArchNode): number => {
    const f = frameOf(n.at, (prod.frames ?? []).filter((x) => sectionOfFrame(x) !== null));
    return f ? (sectionOfFrame(f) ?? laneOfKind(sectionKind(n))[0]) : laneOfKind(sectionKind(n))[0];
  };
  const sectionNodes = (col: number) => prod.nodes.filter((n) => n.kind !== "note" && sectionAt(n) === col);

  // Beside the cards, left of the first lane: the bet, the sources Tract reads, the facts, what
  // shipped, the drafts. A glance each, Claude's verbs on it, and a click does its main thing.
  const things = thingsQuery.data;
  const claimsNow = offer?.claims ?? [];
  const draftsNow = ws.assets.filter((a) => !a.delivered && !a.published && (a.suggested || a.body.trim()));
  const firstFact = ws.waiting.find((t) => t.kind === "fact" || (t.kind === "proposal" && t.ref?.claim));
  const readPages = () => {
    const urls = (things?.pages ?? []).map((p) => p.url);
    void Promise.allSettled(urls.map((u) => api.preview(u))).then((rs) => {
      const failed = rs.filter((x) => x.status === "rejected").length;
      toast.show(failed ? `Couldn't read ${plural(failed, "page")}` : `Read ${plural(urls.length, "page")} again`);
      onReload();
    });
  };
  const claudeDoes = (label: string, instruction: string): Verb => ({
    label,
    run: () => {
      setTab("claude");
      void askAbout([], instruction, label).then(() => toast.show(`Claude: ${label.toLowerCase()}`));
    },
  });
  const openBet = () => {
    select([]);
    setInboxOpen(null);
    setTab("claude");
    setBetOpen(true);
  };
  type BoardWidget = { id: string; label: string; open: () => void; render: (on: boolean) => React.ReactNode };
  const boardWidgets: BoardWidget[] = [];
  // The bet is on the board once there is one; until then the Claude tab asks for it.
  if (bet?.says) {
    const uncounted = ws.waiting.some((t) => t.id === "count");
    const verbs: Verb[] = uncounted ? [{ label: "Count it", run: gateActions.count }] : bet?.says ? [claudeDoes("Check pace", `Is the bet "${bet.says}" on pace for ${bet.test?.pass ?? "its target"}? Read the latest count and say yes or no in one line, then the one thing that would move it most.`)] : [{ label: "Write it", run: gateActions.bet }];
    // Its name on the board when zoomed out: the count against the target.
    const n = ws.betCount?.n ?? bet?.count?.n ?? (countsItself(ws.countProposal, bet.binding) ? 0 : null);
    const label = !bet?.says ? "No bet yet" : uncounted || n === null ? `Bet · not counted · ${bet.test?.pass ?? ""}`.trim() : `Bet · ${n} of ${bet.test?.pass ?? "?"}`;
    boardWidgets.push({ id: WIDGET.bet, label, open: bet?.says ? openBet : gateActions.bet, render: (on) => <BetWidget ws={ws} selected={on} verbs={verbs} /> });
  }
  {
    const pages = { read: (things?.pages ?? []).filter((p) => p.snapshot).length, failed: (things?.pages ?? []).filter((p) => p.error).length };
    const verbs: Verb[] = [{ label: "Connect", run: onTools }, ...(pages.read || pages.failed ? [{ label: "Read pages", run: readPages }] : [])];
    if (shownWidgets.includes(WIDGET.sources)) boardWidgets.push({ id: WIDGET.sources, label: "Sources", open: onTools, render: (on) => <SourcesWidget ws={ws} pages={pages} connectors={connectorsQuery.data ?? null} selected={on} verbs={verbs} /> });
  }
  if (claimsNow.length && shownWidgets.includes(WIDGET.facts)) {
    const open = claimsNow.some((c) => c.status !== "verified");
    const verbs: Verb[] = open ? [claudeDoes("Prove all", "For every fact only my docs back or nothing proves, find the code that proves it and propose the proof with propose_fact_change. List the ones only I can vouch for, one short line each.")] : [];
    boardWidgets.push({ id: WIDGET.facts, label: "Facts", open: () => (firstFact ? openInbox(firstFact.id) : setChecksOpen(true)), render: (on) => <FactsWidget claims={claimsNow} selected={on} verbs={verbs} /> });
  }
  if (ws.unshipped.commits.length && shownWidgets.includes(WIDGET.shipped)) boardWidgets.push({ id: WIDGET.shipped, label: "Shipped", open: gateActions.ship, render: (on) => <ShippedWidget ws={ws} selected={on} verbs={[{ label: "Write it up", run: gateActions.ship }]} /> });
  if (draftsNow[0] && shownWidgets.includes(WIDGET.drafts)) {
    const first = draftsNow[0].id;
    boardWidgets.push({ id: WIDGET.drafts, label: "Drafts", open: () => showAsset(first), render: (on) => <DraftsWidget ws={ws} selected={on} verbs={[{ label: "Read", run: () => showAsset(first) }]} /> });
  }
  // Where each sits: where you put it, else at the top of Growth, top down (Tidy puts it there too).
  const cardYs = prod.nodes.map((n) => n.at?.[1] ?? 0);
  const widgetX = GROWTH * LANE_W;
  const widgetY0 = cardYs.length ? Math.min(...cardYs) : 0;
  const WIDGET_Y = [0, 210, 400, 560, 700];
  // Flow and Tree place the same cards by rule, for this view only: nothing moves in the file.
  const arranged = useMemo(() => {
    if (layout === "flow") return { ...flowLayout(prod.nodes, prod.edges, sectionAt, COLUMNS.length, (c) => COLUMNS[c]?.title ?? ""), loose: [] as string[] };
    if (layout === "tree") return { ...treeLayout(prod.nodes, prod.edges), frames: [] as BoardFrame[] };
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, prod]);
  // Each comment of Claude's hangs off the card it's about by a faint line, drawn only, never saved.
  const aboutEdges: ArchEdge[] = prod.nodes.filter((n) => n.kind === "note" && n.by === "claude" && n.on && prod.nodes.some((m) => m.id === n.on)).map((n) => ({ from: n.on ?? "", to: n.id, label: "about" }));
  const widgetItems = boardWidgets.map((w, i) => ({ id: w.id, label: w.label, kind: "widget" as NodeKind, at: widgetAt[w.id] ?? things?.layout[w.id] ?? ([widgetX, widgetY0 + (WIDGET_Y[i] ?? i * 180)] as [number, number]), w: 240 }));
  const moveWidgets = (to: Record<string, [number, number]>) => {
    setWidgetAt((m) => ({ ...m, ...to }));
    void api.setThingsLayout(ws.product, to).catch((e: Error) => setError(`Couldn't keep where you put it: ${e.message}`));
  };

  // ⌘K: cards, GTMs, facts and commands, each with a preview.
  const paletteItems: PaletteItem[] = [
    ...cards
      .filter((c) => c.node.kind !== "note")
      .map((c): PaletteItem => {
        const a = areaOf(c.node);
        return {
          id: `card-${c.node.id}`,
          group: "Cards",
          label: lensName(c.node.id) ?? c.node.label,
          meta: cardTag(c.node.kind) || undefined,
          terms: searchTerms(c.node),
          dot: a ? AREA_BG[a] : "bg-border",
          preview: <div className="w-[260px]">{cardView(c)}</div>,
          run: () => {
            openInbox(null);
            select([c.node.id]);
            setTab("card");
          },
          ask: () => {
            select([c.node.id]);
            setTab("claude");
          },
        };
      }),
    ...ws.pages.map(
      (p): PaletteItem => ({
        id: `gtm-${p.id}`,
        group: "GTMs",
        label: p.id === ws.page ? `${p.name} (open)` : `Open GTM: ${p.name}`,
        meta: p.bet?.says || plural(p.cards, "card"),
        icon: "gtm",
        preview: (
          <div className="w-full max-w-[280px] space-y-1 text-center">
            <p className="text-sm font-medium">{p.name}</p>
            <p className="text-xs text-muted-foreground">{p.bet?.says || "No bet yet"}</p>
            <p className="text-xs text-muted-foreground">{plural(p.cards, "card")}</p>
          </div>
        ),
        run: () => {
          if (p.id !== ws.page) void api.openPage(ws.product, p.id).then(onReload, (e: Error) => setError(e.message));
        },
      }),
    ),
    // The offer: what it promises and what it costs, so "price" or "offer" finds it.
    ...(offer && (offer.offer || offer.price)
      ? [
          {
            id: "offer",
            group: "Facts" as const,
            label: `The offer: ${[offer.offer, offer.price].filter(Boolean).join(" · ")}`,
            meta: "price",
            terms: `offer price pricing cost plan pay paid ${offer.primaryPromise} ${offer.pricingTiers.map((t) => t.text).join(" ")}`,
            icon: "fact" as const,
            preview: (
              <div className="w-full max-w-[300px] space-y-2">
                <p className="text-sm text-foreground">{offer.offer || "No offer line yet"}</p>
                {offer.price && <p className="text-sm font-medium text-foreground">{offer.price}</p>}
                {offer.pricingTiers.map((t) => (
                  <p key={t.id} className="text-xs text-muted-foreground">
                    {t.text}
                  </p>
                ))}
              </div>
            ),
            run: () => setPop("facts"),
          },
        ]
      : []),
    ...[...facts, ...(offer?.pricingTiers ?? []).filter((t) => !facts.some((f) => f.id === t.id))].map(
      (f): PaletteItem => ({
        id: `fact-${f.id}`,
        group: "Facts",
        label: f.text,
        meta: f.anchor?.raw.split("#")[0] ?? "no proof",
        icon: "fact",
        preview: (
          <div className="w-full max-w-[300px] space-y-2">
            <p className="text-sm text-foreground">{f.text}</p>
            <p className="font-mono text-[11px] text-muted-foreground">{f.anchor?.raw ?? "No proof in the code yet"}</p>
          </div>
        ),
        run: () => setPop("facts"),
      }),
    ),
  ];

  const setLinkKind = (e: { from: string; to: string }, kind: string | null) =>
    commit({ ...prod, edges: prod.edges.map((x) => (x.from === e.from && x.to === e.to ? { from: x.from, to: x.to, ...(kind ? { label: kind } : {}) } : x)) }, kind ? `Marked the link “${kind}”` : "Cleared the link's kind", true);

  // Claude's unkept change: its new cards are ghosts until you keep them (Tab or K), and its cursor
  // sits on them. While Claude works, the cursor sits on what it's working on.
  const ghosts = last && !settled ? new Set(last.added) : null;
  const working = running[0] ?? null;
  // An agent answering over MCP says where it is (show_working): on an open request, or with none.
  const saying = working ?? ws.requests.find((r) => r.status === "open" && r.on?.length && r.progress) ?? null;
  const present = (ws.presence ?? [])[0] ?? null;
  const claudeCursor = saying
    ? { on: saying.on?.length ? saying.on : saying.selection, label: `Claude · ${saying.progress || saying.steps.at(-1) || "reading"}`.slice(0, 48), color: agentColor("Claude") }
    : present
      ? { on: present.on, label: `${present.who === "Claude Code" ? "Claude" : present.who} · ${present.doing}`.slice(0, 48), color: agentColor(present.who) }
      : ghosts?.size
      ? { on: last?.added ?? [], label: agentLabel === "Claude Code" ? "Claude" : agentLabel, color: agentColor(agentLabel) }
      : null;
  // A link between two cards that each have a number carries the share that got through.
  const latest = (id: string) => leadOf(ws.readings[id]);
  // A list's count is a size too: 1,042 found, 180 of them fit, so the link says 17%.
  const linkNote = (e: { from: string; to: string }) => {
    const a = sizeOf(e.from);
    const b = sizeOf(e.to);
    return a && b && b <= a ? `${countShort(b)} · ${((b / a) * 100).toFixed(b / a < 0.1 ? 1 : 0)}%` : null;
  };
  // Every number a connected tool reports, once per label: what a bet can count itself from.
  const counters = [...new Map(Object.values(ws.readings).flat().map((r) => [r.label.toLowerCase(), { label: r.label, value: r.value, source: r.source }])).values()];
  // A frame's totals when zoomed out: each number its cards carry, added up by label.
  const frameSummary = (ids: string[]) => {
    const sums = new Map<string, number>();
    for (const id of ids) {
      const r = latest(id);
      if (r) sums.set(r.label.toLowerCase(), (sums.get(r.label.toLowerCase()) ?? 0) + r.value);
    }
    const parts = [...sums].slice(0, 2).map(([label, v]) => `${v.toLocaleString()} ${label}`);
    return parts.length ? parts.join(" · ") : `${ids.length} ${ids.length === 1 ? "card" : "cards"}`;
  };

  // What the catch-up pass walks through: what happened while you were away (Claude's change, numbers
  // that moved, results that came back). What waits on you is Start here's job, not the tour's.
  const catchUpSteps: CatchUpStep[] = [];
  if (last && !settled)
    catchUpSteps.push({
      id: `change-${last.at}`,
      card: last.added[0] ?? last.changed[0] ?? null,
      kicker: "Claude changed the board",
      body: (
        <div className="space-y-3">
          <p className="text-sm">{last.why || `Claude ${tally(last, ["added # cards", "changed # cards", "removed # cards"])}.`}</p>
          <div className="flex gap-2">
            <Button size="sm" onClick={keep}>Keep it</Button>
            <Button size="sm" variant="ghost" onClick={undoClaude}>Undo</Button>
          </div>
        </div>
      ),
    });
  for (const [id, list] of Object.entries(ws.readings)) {
    const r = list[0];
    const n = prod.nodes.find((x) => x.id === id);
    if (!r || !n || Date.parse(r.at) <= catchUpSince) continue;
    const moved = r.before !== null ? r.value - r.before : null;
    catchUpSteps.push({
      id: `num-${id}-${r.label}`,
      card: id,
      kicker: `New number from ${r.source}`,
      body: (
        <p className="text-sm">
          <span className="font-medium">{n.label}</span>: {r.value.toLocaleString()} {r.label.toLowerCase()} {r.period}
          {moved ? <span className={moved > 0 ? "text-success" : "text-destructive"}> ({moved > 0 ? "+" : ""}{moved.toLocaleString()})</span> : null}
        </p>
      ),
    });
  }
  const lowerFirst = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
  // Results that came back by ref since you last looked: one step, only when there are any.
  {
    const fresh = ws.recentResults.filter((o) => o.asset && atMs(o.createdAt) > catchUpSince);
    const where = new Map<string, { label: string; card: string | null; list: typeof fresh }>();
    for (const o of fresh) {
      const a = ws.assets.find((x) => x.id === o.asset);
      const node = a?.card ? prod.nodes.find((x) => x.id === a.card) : undefined;
      const key = node?.id ?? `copy:${o.asset}`;
      const label = node?.label ?? (a?.title.trim() || (a ? KIND_LABEL[a.kind] : o.ref));
      const at = where.get(key) ?? { label, card: node?.id ?? null, list: [] };
      at.list.push(o);
      where.set(key, at);
    }
    const rows = [...where.values()].map((w) => ({ ...w, said: cameBackWords(totalsOf(w.list)) })).filter((w) => w.said);
    if (rows.length)
      catchUpSteps.push({
        id: `results-${fresh.at(-1)?.id ?? 0}`,
        card: rows[0]?.card ?? null,
        kicker: "Results came back",
        body: (
          <ul className="space-y-1 text-sm">
            {rows.slice(0, 4).map((w) => (
              <li key={w.label}>
                {w.said} came back on <span className="font-medium">{w.label}</span> {lowerFirst(sinceWords(catchUpSince))}
              </li>
            ))}
          </ul>
        ),
      });
  }
  const focusCard = useCallback((id: string | null) => {
    if (!id) return;
    canvas.current?.focus(id);
  }, []);
  const catchingUp = wide && catchUpFor === ws.product && catchUpSteps.length > 0 && !empty;
  // A board never sorted into the five sections lays itself out once, the first time it opens here
  // (adr 0022): a card already inside a section's region stays in it, and the toast's Undo puts every
  // card back where it was. Once tried, never again on its own; ⌘K "Tidy into frames" does it by hand.
  // A board sorted before it had all five (an older board with no Distribution) does the same once,
  // so cards of a section with no region get one instead of sitting in Notes.
  const sectioned = (prod.frames ?? []).filter((f) => sectionOfFrame(f) !== null);
  const lacking =
    sectioned.length > 0 &&
    prod.nodes.some((n) => {
      if (n.kind === "note" || frameOf(n.at, sectioned)) return false;
      const col = laneOfKind(sectionKind(n))[0];
      return !sectioned.some((f) => sectionOfFrame(f) === col);
    });
  const unsorted = wide && !replay && !catchingUp && !picturing && prod.nodes.length > 3 && (sectioned.length === 0 || lacking);
  const layoutKey = sectioned.length ? `tract:sections-filled:${ws.product}` : `tract:laid-out:${ws.product}`;
  useEffect(() => {
    if (!unsorted) return;
    const key = layoutKey;
    const done = () => {
      try {
        return localStorage.getItem(key) !== null;
      } catch {
        return true;
      }
    };
    if (done()) return;
    // After the cards have drawn, so each is laid out at its real height.
    const t = window.setTimeout(() => {
      if (done() || !canvas.current) return;
      try {
        localStorage.setItem(key, "1");
      } catch {
        return;
      }
      canvas.current.tidy();
    }, 400);
    return () => window.clearTimeout(t);
  }, [unsorted, layoutKey]);
  // Last seen is when you last really looked: the catch-up finished (it marks the time itself), or
  // you were on the board a while and then left. A reload, a glance, or leaving mid catch-up doesn't
  // count, so coming back after an hour still shows what happened.
  useEffect(() => {
    if (catchingUp) return;
    const since = Date.now();
    const leave = () => {
      if (Date.now() - since >= LOOKED_MS) markSeen(ws.product);
    };
    const hidden = () => document.visibilityState === "hidden" && leave();
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      leave();
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [ws.product, catchingUp]);

  // ---------------------------------------------------------------- discoverability

  const askAboutSelection = () => {
    hintUsed("select");
    setInboxOpen(null);
    setTab("claude");
    requestAnimationFrame(() => document.getElementById(BAR_INPUT)?.focus());
  };
  const editCard = (id: string) => {
    hintUsed("select");
    select([id]);
    setEditing(id);
  };
  const openCard = (id: string) => {
    select([id]);
    setInboxOpen(null);
    setTab("card");
  };
  const frameIt = () => {
    hintUsed("select", "multi");
    canvas.current?.frame();
  };
  const barButton = (label: string, keys: string | null, run: () => void, tone: "solid" | "plain" | "danger" = "plain") => (
    <button
      key={label}
      type="button"
      onClick={run}
      className={cn(
        "flex h-7 items-center gap-1.5 rounded-[8px] px-2 text-xs whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-selection",
        tone === "solid" ? "bg-foreground text-background hover:bg-foreground/90" : tone === "danger" ? "text-destructive hover:bg-destructive/10" : "text-foreground hover:bg-muted",
      )}
    >
      {label}
      {keys && <kbd className={cn("font-mono text-[10px]", tone === "solid" ? "text-background/60" : "text-muted-foreground")}>{keys}</kbd>}
    </button>
  );
  // ---------------------------------------------------------------- how a card reads at a glance

  const faceOf = (id: string): CardFace | null => {
    const n = prod.nodes.find((x) => x.id === id);
    if (!n) return null;
    // A fact or number card zoomed out: its status, or its value and its line.
    const lens = ws.cards.find((c) => c.id === id);
    if (lens?.kind === "fact") return { shape: null, logo: null, image: null, line: factStatusWord(lens), quote: null };
    if (lens?.kind === "number") return { shape: null, logo: null, image: null, line: lens.value === null ? "Nothing measures it yet" : lens.period || null, spark: lens.history.length > 1 ? lens.history : null, down: lens.before !== null && lens.value !== null ? realDrop(lens.before, lens.value) !== null : false, quote: null };
    // A note is its words, never a logo a word in it happens to match; Claude's reads as speech.
    if (n.kind === "note") return { shape: n.by === "claude" ? "bubble" : null, logo: null, image: null, line: null, quote: null };
    const r = latest(id);
    return {
      ...FACE_OF_KIND[sectionKind(n)],
      image: pictureOf(n),
      logo: logoFor(n.label, n.url),
      line: r ? `${amount(r.value)} ${r.label}` : listWords(ws.lists[id]),
      running: Boolean(ws.lists[id]?.job?.on),
      spark: r?.history ?? null,
      down: r ? realDrop(r.before, r.value) !== null : false,
      // A list's size says more than one quote from it.
      quote: r || ws.lists[id]?.total ? null : quoteOf(id),
    };
  };
  // What's wrong with a card, on its corner: the worst of its checks.
  const flags: Record<string, { level: "fail" | "warn"; text: string }> = {};
  for (const c of checks.checks) if (c.card && flags[c.card]?.level !== "fail") flags[c.card] = { level: c.level, text: c.title };
  // Cards an agent touched in the last minute and a half glow in that agent's colour.
  const GLOW_MS = 90_000;
  const touched: Record<string, { who: string; color: string }> = {};
  for (const a of ws.activity) {
    if (clockNow - Date.parse(a.at) > GLOW_MS) break;
    if (a.who === "you" || a.who === "file" || a.who === "Tract") continue;
    for (const id of a.cards) if (!touched[id]) touched[id] = { who: a.who, color: agentColor(a.who) };
  }
  const glowing = Object.keys(touched).length > 0;
  useEffect(() => {
    if (!glowing) return;
    const t = window.setTimeout(() => setClockNow(Date.now()), 15_000);
    return () => window.clearTimeout(t);
  }, [glowing, clockNow]);
  // A buyer's route: from the selected audience along the links to what they pay, the last lane.
  // Only cards that are on the way there light up; side branches that lead nowhere stay back.
  const route = (() => {
    if (!pathFrom || !prod.nodes.some((n) => n.id === pathFrom)) return null;
    const reach = (start: string[], next: (e: (typeof prod.edges)[number]) => [string, string]) => {
      const seen = new Set(start);
      const queue = [...start];
      while (queue.length) {
        const id = queue.shift() ?? "";
        for (const e of prod.edges) {
          const [a, b] = next(e);
          if (a === id && !seen.has(b)) {
            seen.add(b);
            queue.push(b);
          }
        }
      }
      return seen;
    };
    const ahead = reach([pathFrom], (e) => [e.from, e.to]);
    const lastLane = Math.max(...prod.nodes.filter((n) => n.kind !== "note").map((n) => laneSlot(n.kind)[0]));
    const ends = [...ahead].filter((id) => laneSlot(prod.nodes.find((n) => n.id === id)?.kind ?? "note")[0] === lastLane);
    // Nothing reaches the last lane: show everything ahead of them instead.
    const cards = ends.length ? new Set([...reach(ends, (e) => [e.to, e.from])].filter((id) => ahead.has(id))) : ahead;
    const links = new Set(prod.edges.filter((e) => cards.has(e.from) && cards.has(e.to)).map(edgeKey));
    return { cards, links };
  })();
  // What the pointer is on can be done from there: Claude's four capabilities on it, and asking.
  // An audience also lights its path (P).
  const hoverBar = (id: string) => {
    const n = prod.nodes.find((x) => x.id === id);
    if (!n || n.kind === "note") return null;
    const powers = powersFor(n);
    return (
      <div role="toolbar" aria-label={`Quick actions: ${n.label}`} className="flex items-center gap-0.5 rounded-[10px] bg-background p-0.5 shadow-float ring-1 ring-border">
        {CAPABILITIES.map((c) =>
          barButton(c.label, null, () => {
            setTab("claude");
            void askAbout([id], powers[c.id].ask, c.label).then(() => toast.show(`Claude: ${c.label.toLowerCase()} ${unquote(n.label)}`));
          }),
        )}
        {n.kind === "audience" &&
          barButton(pathFrom === id ? "Stop following" : "Follow", "P", () => {
            select([id]);
            setPathFrom(pathFrom === id ? null : id);
          })}
        {barButton("Fork", null, () => races.fork([id], raceNameFor([id], prod.nodes, ws.cards)))}
        {barButton("Ask", "A", () => {
          select([id]);
          setInboxOpen(null);
          setTab("claude");
          requestAnimationFrame(() => document.getElementById(BAR_INPUT)?.focus());
        })}
      </div>
    );
  };

  // A lit route outranks a lens; either dims what isn't in it.
  const canvasDim = route ? route.cards : dim;

  // What floats over the selection: the actions you'd otherwise have to know the keys for.
  const selectionBar = (ids: string[]) => {
    const ghost = ids.length === 1 && ghosts?.has(ids[0] ?? "");
    return (
      <div role="toolbar" aria-label="Selection" className="flex items-center gap-0.5 rounded-[12px] bg-background p-1 shadow-float ring-1 ring-border">
        {ghost ? (
          <>
            <span className="px-1.5 text-xs text-muted-foreground">From Claude</span>
            {barButton("Keep", "Tab", () => {
              hintUsed("keep");
              keep();
            }, "solid")}
            {barButton("Undo", "U", () => {
              hintUsed("keep");
              undoClaude();
            })}
          </>
        ) : ids.length === 1 ? (
          <>
            {/* Selecting a card already opens it in the right panel, so there's no Open here; editing in
                place (double-click) and framing (F) sit under More with the rest. */}
            {barButton("Ask Claude", "A", askAboutSelection)}
            {prod.nodes.find((n) => n.id === ids[0])?.kind === "audience" && barButton(pathFrom === ids[0] ? "Stop following" : "Follow path", "P", () => setPathFrom(pathFrom === ids[0] ? null : (ids[0] ?? null)))}
            {barButton("More", null, () => {
              const el = document.querySelector<HTMLElement>(`[data-card="${ids[0]}"]`)?.getBoundingClientRect();
              setMenu({ target: { kind: "card", id: ids[0] ?? "" }, x: (el?.right ?? 400) - 40, y: (el?.top ?? 200) - 4 });
            })}
          </>
        ) : (
          <>
            <span className="px-1.5 text-xs text-muted-foreground">{ids.length} selected</span>
            {(() => {
              // Two or more notes picked together: Claude makes them one idea, if they are one.
              const notes = prod.nodes.filter((n) => ids.includes(n.id) && n.kind === "note" && n.by !== "claude");
              return notes.length >= 2 ? barButton("Make one idea", "I", () => void askAbout(notes.map((n) => n.id), groupAsk(notes.map((n) => n.label)), "Make these one idea").then(() => toast.show("Claude: making them one idea")), "solid") : null;
            })()}
            {barButton("Frame them", "F", frameIt)}
            {barButton("Ask Claude", "A", askAboutSelection)}
            {barButton(`Delete ${ids.length}`, "⌫", () => removeMany(ids), "danger")}
          </>
        )}
      </div>
    );
  };
  // Everything you can do to what was right-clicked, with its key.
  const menuActions = (t: ContextTarget): { title: string; actions: MenuAction[] } => {
    if (t.kind === "card") {
      const n = prod.nodes.find((x) => x.id === t.id);
      const many = selection.length > 1 && selection.includes(t.id);
      if (many)
        return {
          title: plural(selection.length, "card"),
          actions: [{ label: "Frame them", keys: "F", run: frameIt }, { label: "Ask Claude about them", keys: "A", run: askAboutSelection }, { label: "Check these", run: () => runCheck({ cards: selection }, `Checked ${plural(selection.length, "card")}`) }, "-", { label: `Delete ${selection.length}`, keys: "⌫", danger: true, run: () => removeMany(selection) }],
        };
      return {
        title: n?.label ?? "Card",
        actions: [
          ...(ghosts?.has(t.id) ? ([{ label: "Keep Claude's change", keys: "Tab", run: keep }, { label: "Undo Claude's change", keys: "U", run: undoClaude }, "-"] as MenuAction[]) : []),
          { label: "Edit here", keys: "2×click", run: () => editCard(t.id) },
          { label: "Open in the panel", keys: "↵", run: () => openCard(t.id) },
          { label: "Ask Claude about it", keys: "A", run: askAboutSelection },
          { label: "Check this", run: () => runCheck({ cards: [t.id] }, "Checked it") },
          { label: "Put it in a frame", keys: "F", run: frameIt },
          { label: "Center it", keys: "⇧2", run: () => canvas.current?.focus(t.id) },
          "-",
          { label: "Delete", keys: "⌫", danger: true, run: () => removeMany([t.id]) },
        ],
      };
    }
    if (t.kind === "link") {
      const e = t.edge;
      return {
        title: `${labelOf(e.from)} to ${labelOf(e.to)}`,
        actions: [
          ...(["finds", "tries", "pays"] as const).map((k) => ({ label: e.label === k ? `Is “${k}” (clear it)` : `Mark it “${k}”`, run: () => setLinkKind(e, e.label === k ? null : k) })),
          "-",
          { label: "Remove the link", keys: "⌫", danger: true, run: () => unlink(e) },
        ],
      };
    }
    if (t.kind === "frame") {
      const f = (prod.frames ?? []).find((x) => x.id === t.id);
      const inside = prod.nodes.filter((n) => frameOf(n.at, prod.frames)?.id === t.id).map((n) => n.id);
      return {
        title: f?.label ?? "Frame",
        actions: [
          { label: "Rename", keys: "2×click", run: () => canvas.current?.renameFrame(t.id) },
          { label: `Select its ${plural(inside.length, "card")}`, disabled: !inside.length, run: () => select(inside) },
          "-",
          // Any area of the board can be a section: what's inside it is that section's.
          ...COLUMNS.map((c) => ({
            label: f && sectionOfFrame(f) === COLUMNS.indexOf(c) ? `It's the ${c.title}` : `Make it the ${c.title}`,
            disabled: f ? sectionOfFrame(f) === COLUMNS.indexOf(c) : true,
            run: () => setFrames((prod.frames ?? []).map((x) => (x.id === t.id ? { ...x, area: c.area, label: /^Frame \d+$/.test(x.label) || sectionOfFrame(x) !== null ? c.title : x.label } : x)), {}),
          })),
          ...(f && sectionOfFrame(f) !== null && !f.id.startsWith("lane-") ? [{ label: "Not a section", run: () => setFrames((prod.frames ?? []).map((x) => (x.id === t.id ? { ...x, area: undefined } : x)), {}) }] : []),
          "-",
          { label: "Ask Claude about it", disabled: !inside.length, run: () => {
            select(inside);
            askAboutSelection();
          } },
          { label: "Check this frame", disabled: !inside.length, run: () => runCheck({ frame: t.id }, `Checked ${f?.label ?? "the frame"}`) },
          "-",
          { label: "Remove the frame (cards stay)", danger: true, run: () => setFrames((prod.frames ?? []).filter((x) => x.id !== t.id), {}) },
        ],
      };
    }
    return {
      title: "The board",
      actions: [
        { label: "Add a card here", keys: "C", run: () => add("audience", t.at) },
        { label: "Add a note here", keys: "N", run: () => add("note", t.at) },
        "-",
        { label: "Tidy into frames", run: () => canvas.current?.tidy() },
        { label: "Fit everything", keys: "⇧1", run: () => canvas.current?.fit() },
        { label: "Overview: each frame's totals", keys: "⌘−", disabled: !(prod.frames ?? []).length, run: () => canvas.current?.overview() },
        "-",
        { label: "Save a checkpoint", run: () => void api.saveCheckpoint(ws.product, "").then(() => (onReload(), toast.show("Checkpoint saved")), (e: Error) => setError(e.message)) },
        { label: "Replay today", run: startReplay },
        "-",
        { label: "Find anything", keys: "⌘K", run: () => setPalette(true) },
        { label: "History", run: () => setHistoryOpen(true) },
        { label: "Keys", keys: "?", run: () => setKeysOpen(true) },
      ],
    };
  };
  // One line at the foot of the canvas that teaches the next thing, until you've done it three times.
  const hint = (() => {
    const pick = (id: string, text: string) => (hintLearned(id) ? null : { id, text });
    if (ghosts?.size) return pick("keep", "Claude's new cards: Tab keeps · U undoes");
    if (zoomedOut && prod.frames?.length) return pick("far", "Zoom in for cards");
    if (selection.length > 1) return pick("multi", "A asks Claude · F frames");
    if (selection.length === 1) return pick("select", "A asks Claude · double-click edits");
    if ((prod.frames ?? []).length > 1 && prod.nodes.length > 8) return pick("overview", "⌘ − for totals");
    return pick("start", "⌘K finds anything · ? keys");
  })();

  // The Claude tab: about the selection, or the whole GTM when nothing is selected.
  const claudeScope = selection;
  const claudeTalk = scopeOf(ws.requests, claudeScope);
  const suggested = offer ? suggestBet(offer, new Date(now)) : null;
  // The box to ask Claude: at the foot of the Claude tab, and of an open card, which is where you ask about it.
  const composer = (
    <form
      className="border-t border-border p-3"
      onSubmit={(e) => {
        e.preventDefault();
        const t = ask.trim();
        if (!t || asking) return;
        askToNotify();
        void onAsk(t).then(() => setAsk(""));
      }}
    >
      <div className="overflow-hidden rounded-[16px] bg-background ring-1 ring-border focus-within:ring-selection">
        <textarea
          id={BAR_INPUT}
          value={ask}
          onChange={(e) => setAsk(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
          rows={1}
          placeholder={selection.length === 0 ? `Ask about ${gtmName}` : selection.every((id) => id.startsWith("claim:")) ? (selection.length === 1 ? "Ask about this sentence" : `Ask about these ${selection.length} sentences`) : placeholder.replace(", or / for anything", "")}
          aria-label="Ask Claude"
          className="block w-full resize-none bg-transparent px-3.5 pt-3 text-[13px] text-foreground outline-none placeholder:text-muted-foreground"
        />
        <div className="flex items-center gap-2 px-2 pb-1.5">
          {busy && <span className="text-[11px] text-muted-foreground">Claude is working · ↵ queues another</span>}
          <Button type="submit" size="icon" disabled={!ask.trim() || asking} className="ml-auto size-7" aria-label="Send">
            <ArrowUp />
          </Button>
        </div>
      </div>
    </form>
  );
  // Where to start (the Claude tab with nothing selected). Writing the bet has its own section.
  const start = ws.waiting[0] && ws.waiting[0].id !== "bet" ? ws.waiting[0] : null;
  const betCard = (proposal: typeof ws.countProposal) =>
    bet ? (
      <BetCard key={`${ws.product}/${ws.page}`} product={ws.product} bet={bet} gtm={gtmName} onChanged={onReload} onEdit={() => setEditingBet(true)} counters={counters} assets={ws.assets} byRef={ws.betCount} proposal={proposal}>
        {ws.pulls.last || ws.betCount || ws.assets.some((x) => x.published || x.delivered) ? <ResultsPull product={ws.product} pulls={ws.pulls} onPulled={onReload} /> : null}
      </BetCard>
    ) : null;
  const claudePanel = (
    <div className="flex min-h-0 flex-1 flex-col">
      {claudeScope.length > 0 && (
      <div className="flex flex-wrap items-center gap-1.5 border-b border-border px-4 py-2.5 text-xs text-muted-foreground">
        <span>About</span>
        {claudeScope.slice(0, 3).map((id) => {
            const n = prod.nodes.find((x) => x.id === id) ?? (id.startsWith("claim:") ? { label: offer?.claims.find((c) => c.id === id.slice(6))?.text ?? id.slice(6), kind: "value" as const, id } : id.startsWith("asset:") ? { label: ws.assets.find((a) => a.id === id.slice(6))?.title || "Copy", kind: "value" as const, id } : id.startsWith("subject:") ? { label: ws.subjects.find((x) => x.id === id.slice(8))?.name ?? id, kind: "audience" as const, id } : undefined);
            const a = n ? areaOf(n) : null;
            return (
              <span key={id} className="flex max-w-[150px] items-center gap-1.5 rounded-[6px] bg-selection/10 px-2 py-0.5 text-foreground">
                {a && <span className={cn("size-1.5 shrink-0 rounded-full", AREA_BG[a])} aria-hidden="true" />}
                <span className="truncate">{n?.label ?? id}</span>
              </span>
            );
          })}
        {claudeScope.length > 3 && <span>+{claudeScope.length - 3}</span>}
      </div>
      )}
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        {/* Where to start: one widget, what waits on you in order (board/StartHere.tsx). Writing the
            bet is its own start, below. */}
        {claudeScope.length === 0 && !editingBet && start && <StartHere product={ws.product} items={ws.waiting} bet={bet} proposal={ws.countProposal} actions={gateActions} onChanged={onReload} onOpen={openInbox} onInbox={() => setChecksOpen(true)} />}
        {claudeScope.length === 0 &&
          (bet && !editingBet && (bet.says || bet.test?.pass) ? (
            // The bet's glance is its widget on the board; its detail opens here on demand, once.
            betOpen ? (
              <section aria-label="Bet detail" className="space-y-1.5">
                <div className="flex items-center justify-between px-1 text-xs text-muted-foreground">
                  <span>Bet</span>
                  <button type="button" onClick={() => setBetOpen(false)} className="outline-none hover:text-foreground focus-visible:underline">
                    Close
                  </button>
                </div>
                {/* While counting is the start, the choice of what counts it lives there, not twice. */}
                {betCard(start?.id === "count" ? null : ws.countProposal)}
              </section>
            ) : null
          ) : (
            <section aria-label="Write the bet" className="space-y-2 rounded-[18px] bg-background p-4 shadow-card ring-1 ring-border/60">
              <h3 className="text-sm font-semibold">{bet?.says ? "Change the bet" : `What is ${gtmName} betting on?`}</h3>
              {!bet?.says && suggested && (
                <div className="space-y-2.5 rounded-tile bg-surface p-3 ring-1 ring-border">
                  <p className="text-xs text-muted-foreground">From your file</p>
                  <p className="text-sm text-foreground">
                    {suggested.says}. Stop if fewer than {suggested.test.pass} by {new Date(`${suggested.test.by}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })}.
                  </p>
                  <Button
                    size="sm"
                    onClick={() => void api.setBet(ws.product, { stage: "testing", says: suggested.says, test: suggested.test, primary: "", log: [] }).then(onReload, (e: Error) => setError(e.message))}
                  >
                    Use this bet
                  </Button>
                  <p className="text-xs text-muted-foreground">Or write your own below.</p>
                </div>
              )}
              <BetSentence key={`${ws.product}/${ws.page}`} product={ws.product} bet={bet} onSaved={onReload} />
              {editingBet && (
                <Button size="sm" variant="ghost" onClick={() => setEditingBet(false)}>
                  Done
                </Button>
              )}
            </section>
          ))}
        {last && !settled && claudeScope.length > 0 && (
          <div className="flex items-center gap-2 rounded-[12px] bg-muted px-3 py-2 text-xs">
            <span className="min-w-0 flex-1 truncate text-muted-foreground">Claude's last change: {plural(last.added.length + last.changed.length + last.removed.length, "edit")}</span>
            <button type="button" onClick={undoClaude} disabled={undoing} className="text-muted-foreground hover:text-foreground">
              Undo
            </button>
            <button type="button" onClick={keep} className="font-medium text-foreground">
              Keep
            </button>
          </div>
        )}
        {last && !settled && claudeScope.length === 0 && <ChangeReview who={agentLabel} change={last} nodes={prod.nodes.map((n) => (isRefKind(n.kind) ? { ...n, label: lensName(n.id) ?? n.label } : n))} settled={false} busy={undoing} now={now} onSelect={(id) => select([id])} onKeep={keep} onUndo={undoClaude} />}
        {claudeTalk.length > 0 && <Conversation requests={claudeTalk} arch={prod} runner={ws.runner} onChanged={onReload} onError={setError} />}
      </div>
      {composer}
    </div>
  );

  // The pill counts each thing once: "Write the bet" waiting on you is the missing-bet check.
  const lookChecks: GtmChecks = (() => {
    if (!ws.waiting.some((t) => t.id === "bet")) return checks;
    const rest = checks.checks.filter((c) => c.id !== "bet-none");
    return { ...checks, checks: rest, status: rest.some((c) => c.level === "fail") ? "fail" : rest.length ? "warn" : "pass" };
  })();
  // An open card is its own Claude tab: you ask about it at its foot. With none open, the Claude tab.
  const shownTab = tab === "activity" ? "activity" : editor ? "card" : "claude";
  const tabBtn = (id: "card" | "claude" | "activity", label: string) => (
    <button type="button" role="tab" aria-selected={shownTab === id} onClick={() => setTab(id)} className={cn("relative h-11 text-[13px] outline-none focus-visible:text-foreground", shownTab === id ? "font-medium text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-foreground" : "text-muted-foreground hover:text-foreground")}>
      {label}
    </button>
  );

  if (wide)
    return (
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* The top bar, after pen.dev: which product and GTM with its numbers beside it, the view, and
            one pill for everything that needs a look. The GTMs and the file open from the GTM's name. */}
        <header className="grid h-12 shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 border-b border-border bg-background pr-3 pl-2">
          <div className="flex min-w-0 items-center gap-1">
            {switcher}
            {/* The GTM's name and its list show once there's more than one, or when ⌘K asks for them. */}
            {(ws.pages.length > 1 || gtmOpen) && (
              <>
            <span className="text-sm text-border" aria-hidden="true">
              /
            </span>
            <Popover open={gtmOpen} onOpenChange={setGtmOpen}>
              <PopoverTrigger aria-label={`GTM: ${gtmName}`} className="flex h-7 shrink-0 items-center gap-1 rounded-item px-1.5 text-sm font-medium text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection data-popup-open:bg-muted">
                <span className="max-w-[18ch] truncate">{gtmName}</span>
                <ChevronDown className="size-3.5 text-muted-foreground" aria-hidden="true" />
              </PopoverTrigger>
              <PopoverContent title="GTMs" hideTitle align="start" className="w-72">
                <PagesList
                  ws={ws}
                  onOpened={() => setGtmOpen(false)}
                  onChanged={() => {
                    select([]);
                    openInbox(null);
                    onReload();
                  }}
                  onError={setError}
                />
                <p className="flex items-center gap-1.5 border-t border-border px-4 py-2.5 text-[11px] text-muted-foreground">
                  <span className="size-1.5 rounded-full bg-success" aria-hidden="true" />
                  Saved to <span className="font-mono">{ws.file}</span>, read by your coding agent
                </p>
              </PopoverContent>
            </Popover>
              </>
            )}
            {!think && (
              <>
                <span className="mx-1 h-4 w-px shrink-0 bg-border" aria-hidden="true" />
                <NumbersStrip bare readings={ws.readings} nodes={ws.architecture.nodes} bet={bet} activity={ws.activity} onCard={(id) => showCards([id])} />
              </>
            )}
          </div>
          {/* The same board four ways, and whether you're thinking on it or running it. */}
          <div className="flex items-center gap-2">
            <SegmentedControl label="Layout" value={layout} options={BOARD_LAYOUTS.map((l) => ({ value: l, label: LAYOUT_LABEL[l] }))} onValueChange={setLayout} />
            <SegmentedControl<BoardMode> label="Mode" value={mode} options={[{ value: "think", label: "Think" }, { value: "run", label: "Run" }]} onValueChange={setMode} />
          </div>
          <div className="flex min-w-0 items-center justify-end gap-1.5">
            {running.length > 0 && (
              <button type="button" onClick={() => setTab("claude")} className="flex h-7 min-w-0 items-center gap-2 rounded-full bg-muted px-3 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-selection">
                <span className="size-1.5 shrink-0 animate-pulse rounded-full bg-selection" aria-hidden="true" />
                <span className="truncate">Claude is working{running[0]?.selection.length ? ` on ${running[0].selection.length} card${running[0].selection.length === 1 ? "" : "s"}` : ""}</span>
              </button>
            )}
            <ChecksPill checks={lookChecks} waiting={ws.waiting.length} open={checksOpen} onOpenChange={setChecksOpen}>
              <InboxList
                items={ws.waiting}
                bet={bet}
                open={inboxOpen}
                onOpen={(t) => {
                  setChecksOpen(false);
                  openInbox(inboxOpen === t.id ? null : t.id);
                }}
              />
              <ChecksPanel
                checks={lookChecks}
                checking={checking}
                onCheck={checkNow}
                onOpen={(c) => {
                  setChecksOpen(false);
                  const a = c.asset ? ws.assets.find((x) => x.id === c.asset) : null;
                  if (a) showAsset(a.id);
                  else if (c.card) showCards([c.card]);
                }}
                onFix={
                  ws.runner
                    ? () => {
                        setChecksOpen(false);
                        const reds = checks.checks.filter((c) => c.level === "fail");
                        void askAbout([...new Set(reds.flatMap((c) => (c.card ? [c.card] : [])))], `Fix these red checks on the GTM, then call get_checks to confirm they pass. Say which you couldn't fix and why.\n${reds.map((c) => `- ${c.title}. ${c.detail}`).join("\n")}`, `Fix the ${reds.length === 1 ? "red check" : `${reds.length} red checks`}`);
                        setTab("claude");
                      }
                    : null
                }
              />
            </ChecksPill>
            <Tooltip label="Find cards, GTMs and commands" keys="⌘K">
              <button type="button" aria-label="Find" onClick={() => setPalette(true)} className="flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs text-muted-foreground ring-1 ring-border outline-none hover:text-foreground focus-visible:ring-selection">
                <Search className="size-3.5" aria-hidden="true" />
                <kbd className="font-sans">⌘K</kbd>
              </button>
            </Tooltip>
          </div>
        </header>
        <div className="flex min-h-0 min-w-0 flex-1">
          <main className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
            <div className="absolute inset-0">
              {empty ? (
                <div className="canvas-fill grid h-full place-items-center p-6">
                  <EmptyBoard product={ws.product} runner={ws.runner} requests={ws.requests} onReload={onReload} onAdd={(st) => (st ? addNamed(st.kind, st.label, st.at) : add("audience", [0, 0]))} />
                </div>
              ) : layout === "list" ? (
                <BoardList
                  nodes={prod.nodes}
                  edges={prod.edges}
                  sectionOf={(n) => COLUMNS[sectionAt(n)]?.title ?? "Loose"}
                  selected={selection}
                  think={think}
                  onOpen={(id) => {
                    select([id]);
                    setTab("card");
                  }}
                  onAct={(n) => void askAbout(n.on ? [n.on] : [], actAsk(n.label, n.act ?? ""), n.act ?? "").then(() => remove(n))}
                  onDismiss={remove}
                />
              ) : (
                <FreeCanvas
                  handle={canvas}
                  fitKey={`${ws.product}/${ws.page}/${layout}`}
                  fitTop={104}
                  onView={reportView}
                  start={picturing}
                  focus={selected ? { id: selected } : null}
                  items={[...(arranged ? [] : widgetItems), ...cards.map((c) => ({ id: c.node.id, label: c.node.label || lensName(c.node.id) || "", kind: sectionKind(c.node), at: arranged?.at[c.node.id] ?? c.node.at ?? [0, 0], ...(isRefKind(c.node.kind) ? { w: cardSize(c.node)[0] } : {}), ...(c.node.pinned ? { pinned: true as const } : {}) }))]}
                  edges={[...prod.edges, ...aboutEdges]}
                  selected={selection}
                  kinds={[...PLACEABLE, { kind: "named", label: "Value" }, { kind: "copy", label: "Copy, in the place it's read" }]}
                  uses={usesLines}
                  renderCard={(id) => {
                    const w = boardWidgets.find((x) => x.id === id);
                    if (w) return w.render(false);
                    const c = cards.find((x) => x.node.id === id);
                    return c ? cardView(c) : null;
                  }}
                  onSelect={(picked) => {
                    // The board's widgets act on a click; they're never a selection.
                    const ids = picked.filter((id) => !isWidget(id));
                    select(ids);
                    if (ids.length) {
                      openInbox(null);
                      setTab(ids.length === 1 ? "card" : "claude");
                    }
                  }}
                  onTap={(id) => boardWidgets.find((w) => w.id === id)?.open()}
                  onMove={(to) => {
                    const ws2 = Object.fromEntries(Object.entries(to).filter(([id]) => isWidget(id)));
                    const cs = Object.fromEntries(Object.entries(to).filter(([id]) => !isWidget(id)));
                    // Flow and Tree are placed by rule: a card dragged there settles back.
                    if (arranged) return toast.show(`Cards move on the Map. ${LAYOUT_LABEL[layout]} places them by their links.`);
                    if (Object.keys(ws2).length) moveWidgets(ws2);
                    if (Object.keys(cs).length) moveTo(cs);
                  }}
                  onCreate={(kind, at) => (kind === "named" || kind === "copy" ? setPlacing({ kind, at }) : add(kind, at))}
                  onDelete={(ids) => removeMany(ids.filter((id) => !isWidget(id)))}
                  onOpen={(id) => {
                    // Double-click: edit it where it sits.
                    hintUsed("select");
                    select([id]);
                    setEditing(id);
                  }}
                  onLink={(from, to) => !isWidget(from) && !isWidget(to) && link(from, to)}
                  onUnlink={(e) => e.label !== "about" && unlink(e)}
                  laneOf={laneOfKind}
                  laneTitle={(col) => COLUMNS[col]?.title ?? "Notes"}
                  laneHead={(col) => {
                    const c = COLUMNS[col];
                    if (!c) return null;
                    const s = sectionStats(ws, sectionNodes(col));
                    return { question: c.question, dot: AREA_BG[c.area], stats: statsWords(s), measured: [s.measured, s.cards], onOpen: () => setSectionOpen(col) };
                  }}
                  groupTitle={groupTitle}
                  sectionOf={sectionOfFrame}
                  laneArea={(col) => COLUMNS[col]?.area}
                  ghosts={ghosts}
                  ghostLines={last && !settled && last.lines?.length ? new Set(last.lines) : null}
                  claude={claudeCursor}
                  linkNote={linkNote}
                  onLinkKind={setLinkKind}
                  selectionBar={selectionBar}
                  onContext={(target, x, y) => setMenu({ target, x, y })}
                  onZoomChange={(k) => {
                    setZoomedOut(k < 0.3);
                    if (k < 0.3) hintUsed("overview");
                  }}
                  frameSummary={frameSummary}
                  figureOf={(id) => {
                    const r = latest(id);
                    return r ? `${amount(r.value)} ${r.label}` : null;
                  }}
                  flashes={flashes}
                  frames={(arranged ? arranged.frames : (prod.frames ?? [])).map(namedForSection)}
                  onFrames={arranged ? undefined : setFrames}
                  pins={pins}
                  onPin={(id) => openInbox(ws.waiting.find((t) => t.ref?.card === id)?.id ?? null)}
                  open={placing ? { card: null, label: placing.kind === "named" ? "Place a value" : "Place copy", content: <PlacePanel placing={placing} ws={ws} offer={offer} onPlace={(p) => void placeLens(p, placing.at)} onCancel={() => setPlacing(null)} /> } : null}
                  dim={canvasDim}
                  faceOf={faceOf}
                  flags={flags}
                  compactCorner={(id) => <FlagsProvider value={flagsView}><FlagBadge card={id} ws={ws} top /></FlagsProvider>}
                  touched={touched}
                  hoverBar={hoverBar}
                  frameExtra={(f, ls) => {
                    const r = ws.races?.find((x) => x.race === f.id);
                    return r ? <RaceHead race={r} frame={f} scale={ls} busy={races.busy} onKeep={(arm) => races.keep(r.race, arm)} /> : null;
                  }}
                  litPath={route?.links ?? null}
                  bar={(tools) => (
                    <div className="flex flex-col items-center gap-2">
                      {catchingUp && (
                        <CatchUp
                          product={ws.product}
                          steps={catchUpSteps}
                          onFocus={focusCard}
                          onDone={() => {
                            setCatchUpFor(null);
                            canvas.current?.fit();
                          }}
                        />
                      )}
                      <AnimatePresence initial={false}>{[errorLine, popped].filter(Boolean)}</AnimatePresence>
                      {replay && <ReplayBar snaps={replay.snaps} i={replay.i} onIndex={replayTo} onExit={() => setReplay(null)} onRestore={restoreReplay} />}
                      {route && (
                        <p role="status" className="pointer-events-none rounded-full bg-selection px-3 py-1 text-xs font-medium text-background shadow-card">
                          Following {prod.nodes.find((n) => n.id === pathFrom)?.label ?? "this buyer"} · P or Esc stops
                        </p>
                      )}
                      {hint && !catchingUp && !replay && !route && (
                        <p key={hint.id} role="note" className="pointer-events-none rounded-full bg-background/85 px-3 py-1 text-xs text-muted-foreground shadow-card backdrop-blur-sm">
                          {hint.text}
                        </p>
                      )}
                      <div className="pointer-events-auto flex items-center gap-1 rounded-[14px] bg-background p-1 shadow-float ring-1 ring-border">
                        <Tooltip label={layersOpen ? "Hide layers" : "Layers"}>
                          <button type="button" aria-label="Layers" aria-pressed={layersOpen} onClick={() => setLayers(!layersOpen)} className={cn("grid size-8 place-items-center rounded-tile outline-none focus-visible:ring-2 focus-visible:ring-selection", layersOpen ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>
                            <Layers className="size-4" aria-hidden="true" />
                          </button>
                        </Tooltip>
                        {tools}
                        {many.length > 0 && (
                          <Button size="sm" variant="ghost" className="h-8 rounded-tile text-destructive hover:text-destructive" onClick={() => removeMany(many.map((c) => c.node.id))}>
                            Delete {many.length}
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                />
              )}
            </div>
            {/* The layers float over the Map's corner when you want them, as in pen.dev; ⌘K finds a card too. */}
            {!empty && layersOpen && (
              <div className="absolute top-3 bottom-20 left-3 z-raised w-60 overflow-y-auto overscroll-contain rounded-panel bg-background shadow-float ring-1 ring-border">
                <LayersList arch={prod} selected={selection} onSelect={select} />
              </div>
            )}
          </main>
          <aside aria-label={inboxItem ? "Waiting on you" : shownTab === "card" && editor ? editor.label : "Claude"} role="dialog" data-canvas-panel className={cn("flex shrink-0 flex-col border-l border-border bg-background transition-[width] duration-200", shownTab === "card" && editor ? "w-[380px] 2xl:w-[400px]" : "w-[320px] 2xl:w-[360px]")}>
            {inboxItem ? (
              <div className="min-h-0 flex-1 overflow-y-auto">
                {head("Waiting on you", () => openInbox(null))}
                <div className="space-y-4 px-4 pb-4">
                  <Gate flat product={ws.product} items={[inboxItem]} bet={bet} onChanged={onReload} actions={gateActions} />
                  {inboxItem.ripple?.length ? <RippleReview ripples={inboxItem.ripple} /> : null}
                  {inboxItem.ref?.card && prod.nodes.some((n) => n.id === inboxItem.ref?.card) && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        const id = inboxItem.ref?.card ?? "";
                        openInbox(null);
                        select([id]);
                        setTab("card");
                      }}
                    >
                      Show the card
                    </Button>
                  )}
                </div>
              </div>
            ) : (
              <>
                <div role="tablist" aria-label="Right panel" className="flex shrink-0 items-center gap-5 border-b border-border px-4">
                  {editor ? tabBtn("card", asset ? "Copy" : current?.node.kind === "note" ? "Note" : "Card") : tabBtn("claude", "Claude")}
                  {tabBtn("activity", waitingRuns ? `Activity · ${waitingRuns}` : "Activity")}
                </div>
                {shownTab === "card" && editor ? (
                  <div className="flex min-h-0 flex-1 flex-col">
                    <div className="min-h-0 flex-1 overflow-y-auto">{editor.content}</div>
                    {composer}
                  </div>
                ) : shownTab === "activity" ? (
                  activityPanel
                ) : (
                  claudePanel
                )}
              </>
            )}
          </aside>
        </div>
        <Sheet open={comparing} onOpenChange={setComparing} title={`Compare ${plural(ws.pages.length, "GTM")}`} className="max-w-3xl">
          <Compare
            pages={ws.pages}
            open={ws.page}
            product={ws.product}
            groups={ws.subjects.filter((x) => x.kind === "audience").map((x) => ({ id: x.id, name: x.name }))}
            onChanged={onReload}
            onOpen={(id) => {
              setComparing(false);
              if (id !== ws.page) void api.openPage(ws.product, id).then(onReload, (e: Error) => setError(e.message));
            }}
          />
        </Sheet>
        {menu && (() => {
          const m = menuActions(menu.target);
          return <ContextMenu x={menu.x} y={menu.y} title={m.title} actions={m.actions} onClose={() => setMenu(null)} />;
        })()}
        {sectionOpen !== null &&
          (() => {
            const c = COLUMNS[sectionOpen];
            if (!c) return null;
            const nodes = sectionNodes(sectionOpen);
            return (
              <SectionSheet
                open
                onOpenChange={(o) => !o && setSectionOpen(null)}
                title={c.title}
                question={c.question}
                dot={AREA_BG[c.area]}
                ws={ws}
                nodes={nodes}
                stats={sectionStats(ws, nodes)}
                asks={sectionAsk(c.title, c.question, nodes.map((n) => n.label))}
                busy={busy}
                onAsk={(sel, instruction, asked) => {
                  void askAbout(sel, instruction, asked);
                  toast.show(`Asked Claude: ${asked}`);
                }}
                onOpenCard={openFromSection}
                onTools={onTools}
                onCatchUp={() => {
                  void askAbout([], catchUpAsk(), CATCH_UP_ASKED);
                  toast.show(`Asked Claude: ${CATCH_UP_ASKED}`);
                }}
              />
            );
          })()}
        <ListSheet
          product={ws.product}
          node={prod.nodes.find((x) => x.id === listOf) ?? null}
          open={listOf !== null}
          onOpenChange={(o) => !o && setListOf(null)}
          running={listOf !== null && ws.lists[listOf]?.last?.status === "running"}
        />
        <Sheet open={historyOpen} onOpenChange={setHistoryOpen} title="History" className="max-w-md">
          <History
            now={now}
            rows={[
              ...history.undos.map((h): HistoryRow => ({ key: `you-${h.id}`, who: "you", said: h.said, at: h.at, undo: () => undoTo(h.id) })),
              ...ws.history.map((h): HistoryRow => ({
                key: `claude-${h.at}`,
                who: "claude",
                said: h.why || `Changed ${plural(h.added.length + h.changed.length + h.removed.length, "card")}`,
                at: Date.parse(h.at),
                kept: h.settled === true,
                undo: () => void api.undo(ws.product, h.at).then(onReload, (e: Error) => setError(e.message)),
              })),
            ].sort((a, b) => b.at - a.at)}
          />
        </Sheet>
        <RunReviewSheet
          product={ws.product}
          run={reviewing}
          version={`${ws.runs.find((r) => r.id === reviewing)?.lastAt ?? ""}|${ws.runs.find((r) => r.id === reviewing)?.settled ?? ""}|${ws.waiting.length}`}
          onClose={() => setReviewing(null)}
          busy={undoing || keeping !== null}
          onCard={(id) => {
            setReviewing(null);
            showCards([id]);
          }}
          onInbox={(id) => {
            setReviewing(null);
            setTab("claude");
            openInbox(id);
          }}
          onKeep={() => void api.keepRun(ws.product, reviewing ?? "").then(() => (setReviewing(null), onReload()), (e: Error) => setError(e.message))}
          onUndo={() => void api.undoRun(ws.product, reviewing ?? "").then(() => (setReviewing(null), onReload()), (e: Error) => setError(e.message))}
        />
        <Sheet open={keysOpen} onOpenChange={setKeysOpen} title="Keys" className="max-w-md">
          <KeysList />
        </Sheet>
        <CommandPalette open={palette} onOpenChange={setPalette} items={paletteItems} commands={commands} hide={["waiting", "talk"]} />
        {undoDialog}
      </div>
    );

  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <main className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
        {ws.pages.length > 1 && (
          <nav aria-label="GTMs" className="flex shrink-0 gap-1.5 overflow-x-auto border-b border-border px-4 py-2.5">
            {ws.pages.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-current={p.id === ws.page ? "page" : undefined}
                onClick={() => p.id !== ws.page && void api.openPage(ws.product, p.id).then(onReload, (e: Error) => setError(e.message))}
                className={cn("flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-selection", p.id === ws.page ? "bg-foreground font-medium text-background" : "bg-muted text-foreground")}
              >
                {p.name}
                {p.bet?.of && (p.bet.n !== null || p.bet.tally.length > 0) ? <span className={cn("text-[11px] tabular-nums", p.id === ws.page ? "text-background/70" : "text-muted-foreground")}>{p.bet.n ?? 0}/{p.bet.of}</span> : null}
              </button>
            ))}
          </nav>
        )}
        {/* Every item that waits, the bet too (its Write it goes to the sentence just below), so the
            deck's count is the one on the product's tab. */}
        <section aria-label="Waiting on you" className="shrink-0 space-y-2 border-b border-border px-4 py-4">
          <InboxDeck product={ws.product} items={queue} bet={bet} onChanged={onReload} actions={gateActions} />
        </section>
        <div className="border-b border-border px-4 py-3">
          <BetSentence key={ws.product} product={ws.product} bet={bet} onSaved={onReload} />
        </div>
        {/* A bet under test is counted on its card, on a phone too: "Count it" in the deck brings you here. */}
        {bet?.stage === "testing" && bet.says && (
          <div className="border-b border-border px-4 py-4">
            <BetCard key={`${ws.product}/${ws.page}`} product={ws.product} bet={bet} gtm={gtmName} onChanged={onReload} onEdit={() => setEditingBet(true)} counters={counters} assets={ws.assets} byRef={ws.betCount} proposal={ws.countProposal} />
          </div>
        )}
        {(errorLine || trail) && (
          <div className="flex flex-col gap-2 px-4 pt-3">
            <AnimatePresence initial={false}>
              {errorLine}
              {trail}
            </AnimatePresence>
          </div>
        )}
        {empty ? <EmptyBoard product={ws.product} runner={ws.runner} requests={ws.requests} onReload={onReload} onAdd={(st) => (st ? addNamed(st.kind, st.label, st.at) : add("audience", [0, 0]))} /> : lists}
      </main>
      <Sheet open={Boolean(current)} onOpenChange={(o) => !o && select([])} title={current ? (current.node.kind === "note" ? "Note" : SHAPE_LABEL[shapeOf(current.node)]) : ""} className="max-w-md">
        {current && sheetThread(current)}
      </Sheet>
      <Sheet open={Boolean(asset) && !current} onOpenChange={(o) => !o && showAsset(null)} title={asset ? asset.title || KIND_LABEL[asset.kind] : ""} className="max-w-md">
        {asset && <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-3">{assetBody(asset)}</div>}
      </Sheet>
      {undoDialog}
    </div>
  );
}

