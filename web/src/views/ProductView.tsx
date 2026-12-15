// A product: the canvas and one bar, like a design tool. Cards and sticky notes go anywhere;
// select many, move, link, delete, tidy them back into lanes (who, where, proof, pay). A card
// opens its editor right beside it, never in another place. The bar at the foot holds the
// tools, a box that asks Claude about what's selected (or runs a command after "/"), and
// what waits on you, one at a time. Claude edits the board directly: its new cards arrive
// dashed until you keep them, and its last change undoes in one click. Top left: which
// product, and what it's betting. Below 1024px it stacks into lists.

import { AnimatePresence } from "motion/react";
import { ArrowUp, ChevronDown, ChevronRight, Globe, History as HistoryIcon, Handshake, LayoutGrid, Layers, MessageCircle, MousePointerClick, Plus, Radio, Repeat, Search, Shield, Undo2, Users, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMedia } from "@/hooks/useMedia";
import { useKeys } from "@/hooks/useKeys";
import { ContextMenu, type MenuAction } from "@/components/patterns/ContextMenu";
import { hintLearned, hintUsed } from "@/lib/hints";
import { BOARD_LAYOUTS, BOARD_MODES, BRANCH_VIEWS, flowLayout, isSingleKey, LAYOUT_LABEL, readPref, singleKeysOn, treeLayout, writePref, type BoardLayout, type BoardMode, type BranchView } from "@/lib/boardview";
import { frameOf } from "@core/shapes.ts";
import type { ContextTarget } from "@/components/signature/FreeCanvas";
import { AddButton, AddCopy, CardEditor, EmptyBoard, NoteEditor } from "./board/parts";
import { CardLook, InboxList, LayersList, PagesList } from "./board/Panels";
import { PipelineStrip, TodayView, useToday } from "./board/Today";
import { mainOf as mainPageOf } from "@core/branches.ts";
import { groupChecks } from "@core/checkgroups.ts";
import { InboxDeck } from "./board/InboxDeck";
import { Compare } from "./board/Compare";
import { History, type HistoryRow } from "./board/History";
import { awayLongEnough, CatchUp, lastSeen, LOOKED_MS, markSeen, sinceWords, type CatchUpStep } from "./board/CatchUp";
import { CommandPalette, type PaletteItem } from "./board/CommandPalette";
import { ActivityPanel, ChecksPanel, ChecksPill, NumbersStrip, ReplayBar, useNotify } from "./board/Watch";
import { BetCard } from "@/components/patterns/Bet";
import { Thread, type LocalLine, type Sending, type Suggestion } from "./board/Thread";

// Each ask sent from this window, counted, so the one just sent can be told from the rest.
let sent = 0;
import { ResultsPull } from "@/components/patterns/ResultsPull";
import { atMs, cameBackWords, shortLine, totalsOf } from "@core/outcomes.ts";
import { AREA_BG } from "./story/StoryCard";
import { BoardList } from "./board/BoardList";
import { areaOf } from "@core/shapes.ts";
import { sinceLine, suggestBet } from "@core/dates.ts";
import { slugify } from "@core/text.ts";
import { realDrop } from "@core/noise.ts";
import { countsItself } from "@core/binding.ts";
import { betWritten } from "@core/betsentence.ts";
import { Above, AboveLine, BAR_INPUT, type Command } from "./board/Bar";
import { ALSO_HERE, cardTag, GROWTH, groupTitle, HEAD_GROUP, LANE_COPY, laneOfKind, laneSlot, ownHostOf, placeOf, PLACEABLE, sectionKind as sectionKindAt, sectionOfFrame } from "./board/lanes";
import { rebase } from "@core/architecture.ts";
import type { AgentRequest, ArchEdge, ArchNode, Architecture, BoardFrame, Asset, AssetKind, BoardChange, GtmCheck, GtmChecks, NodeKind, NodeStatus, Offer, Snapshot, Workspace } from "@core/types.ts";
import { modalOpen, typing } from "@/components/patterns/FloatPanel";
import { ConfirmDialog } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet } from "@/components/ui/sheet";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { toast } from "@/components/ui/toast";
import { NO_VIEW, type PanelView } from "@/lib/route";
import { Tooltip } from "@/components/ui/tooltip";
import { edgeKey, FreeCanvas, type CanvasHandle, type CardFace } from "@/components/signature/FreeCanvas";
import { useQuery } from "@tanstack/react-query";
import { agentColor, logoFor } from "@/lib/faces";
import { api } from "@/lib/api";
import { amount } from "@/lib/arch";
import { leadOf } from "@core/noise.ts";
import { usePanelFocus } from "@/lib/focus";
import { cn, monthDay, plural } from "@/lib/utils";
import { undoLatest, useHeld } from "@/lib/held";
import { AgentThread, Conversation } from "./AgentThread";
import { Gate, mainOf } from "./Gate";
import { ADD_KINDS, AssetChip, AssetPanel, KIND_LABEL, assetState, newAssetId } from "./story/AssetPanel";
import { BetSentence } from "./story/BetSentence";
import { CardPanel, type CardEdits } from "./story/CardPanel";
import { CAPABILITIES, COLUMNS, kindWord, NEW_LABEL, nextFor, placeClaims, powersFor, shipAsk, writtenOnly } from "./story/plain";
import { StoryCard, type Card } from "./story/StoryCard";
import { ListSection, ListSheet, listWords } from "./board/List";
import { SectionSheet } from "./board/SectionSheet";
import { hasNews, sectionStats, statsWords } from "@core/sections.ts";
import { actAsk, CATCH_UP_ASKED, catchUpAsk, groupAsk, NEXT_ASKED, nextAsk, sectionAsk, THINK_ASKED, thinkAsk } from "@core/asks.ts";
import { boardCommand, boardCommandDone, canThink, type BoardCommand } from "@core/boardcommand.ts";
import { countShort } from "@core/lists.ts";
import { unquote } from "@core/claimtext.ts";
import { PageDetail, RivalDetail, factsOn, useThings } from "./things/Live";
import { BetWidget, DraftsWidget, FactsWidget, ShippedWidget, SourcesWidget, WIDGET, isWidget, type Verb } from "./board/Widgets";

const slug = (s: string) => slugify(s) || "card";

const WIDE = "(min-width: 1024px)";
const UNDO_EVENT = "tract:undo";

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

// ⌘K commands that act on the canvas, which an empty board doesn't show: they'd do nothing there.
// Copy and facts stay findable by name in ⌘K's own groups ("drafts" lists every draft).
const BOARD_ONLY = [...Object.values(WIDGET).map((w) => `widget-${w}`), "copy", "facts", "blocking", "tidy", "overview", "fit", "frame", "link", "mode", ...BOARD_LAYOUTS.map((l) => `layout-${l}`)];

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
// The lane names boards had before the five sections (the Map's Who / Where / Proof / Pay). A
// section still wearing one shows, and is saved with, its section's own name, so its name and its
// question agree. A name you gave it yourself stays.
const OLD_LANE_NAMES = new Set(["who", "where", "proof", "pay"]);
const namedForSection = (f: BoardFrame): BoardFrame => {
  const col = sectionOfFrame(f);
  const c = col === null ? undefined : COLUMNS[col];
  return c && OLD_LANE_NAMES.has(f.label.trim().toLowerCase()) ? { ...f, label: c.title } : f;
};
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
  // `by: "tract"`: the app made the edit on its own (the first-open layout).
  onChange: (a: Architecture, base: Architecture, by?: "tract") => Promise<void>;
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
  const setMode = (m: BoardMode) => (setModeState(m), writePref("tract:mode", m));
  // A branch opens on Today: where its pipeline stands and the first touches waiting on your yes.
  // Board is the canvas. Main has no Today of its own: it's what's proven.
  const onBranch = ws.page !== mainPageOf(ws.pages);
  const [branchView, setViewState] = useState<BranchView>(() => readPref("tract:view", BRANCH_VIEWS, "today"));
  const setBranchView = (v: BranchView) => (setViewState(v), writePref("tract:view", v));
  const todayAt = `${ws.page}:${ws.activity[0]?.id ?? 0}:${ws.requests.filter((r) => r.status !== "done").length}:${ws.assets.filter((a) => a.delivered).length}`;
  const { today, reload: reloadToday } = useToday(ws.product, onBranch ? ws.page : null, todayAt);
  // Today leads only when something on the branch waits on the person; otherwise the board is the view.
  const todayHas = today !== null && (today.drafts.length > 0 || today.blockers.length > 0);
  const showToday = onBranch && branchView === "today" && todayHas;
  // The tab says where you are: the product, the GTM, and Today or the board.
  const productName = offer?.name || ws.product;
  const gtmTitle = ws.pages.find((x) => x.id === ws.page)?.name ?? "Main";
  useEffect(() => {
    document.title = `${productName} · ${onBranch ? `${gtmTitle} · ${showToday ? "Today" : "Board"}` : "Main"} – Tract`;
  }, [productName, gtmTitle, onBranch, showToday]);
  // Replaying the day: the board as it was after one write, read-only, until Esc.
  const [replay, setReplay] = useState<{ snaps: Snapshot[]; i: number } | null>(null);
  const shown = replay ? (replay.snaps[replay.i]?.board ?? ws.architecture) : ws.architecture;
  const prod = shown;
  // Think quiets the numbers and draws ideas as sketches. With no idea or note on the board there's
  // nothing to think with, so the switch isn't offered and the board runs.
  const thinkable = canThink(prod.nodes);
  const think = mode === "think" && thinkable;
  const newest = ws.history[0] ?? null;
  // An agent's change that belongs to a run is judged with the rest of its run: one prompt, kept or undone as one.
  const lastRun = newest?.run ? (ws.runs.find((r) => r.id === newest.run) ?? null) : null;
  const last: BoardChange | null = useMemo(
    () => (newest && lastRun ? { ...newest, by: lastRun.agent, why: lastRun.prompt || newest.why, added: lastRun.added, changed: lastRun.changed, removed: lastRun.removed, ...(lastRun.settled ? { settled: true as const } : {}) } : newest),
    [newest, lastRun],
  );
  // Kept is saved in the .tract file, so every window stops marking it.
  const [keeping, setKeeping] = useState<string | null>(null);
  const settled = !last || last.settled === true || keeping === last.at;
  // Claude's unkept change: its new cards are ghosts until you keep them (Tab or K), and its cursor
  // sits on them.
  const ghosts = last && !settled ? new Set(last.added) : null;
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
  const panelRef = useRef<HTMLElement>(null);
  // One board: the cards and the board's own widgets (bet, sources, facts, shipped, drafts).
  // The bet's detail (its card in the Claude tab), opened from the bet's widget or "By hand", and
  // open once you've just written one.
  const [betOpen, setBetOpen] = useState(false);

  // What's selected on the canvas: one card (its id is in the address) or several.
  const [selection, setSelection] = useState<string[]>(() => (selected ? [selected] : []));
  // The frame picked on the board, as the board draws it (a laid-out board draws its own frames).
  const [pickedFrame, setPickedFrame] = useState<BoardFrame | null>(null);
  // The board hands over a fresh frame each render; keep the old one while it says the same thing.
  const onPickFrame = useCallback((f: BoardFrame | null) => setPickedFrame((old) => (old?.id === f?.id && old?.label === f?.label && old?.area === f?.area ? old : f)), []);
  const heldNow = useHeld();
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
  const [tab, setTabState] = useState<"card" | "claude" | "activity">(() => view.tab ?? "claude");
  // One rail: the thread, with the picked card docked above the box. "card" is its full inspector,
  // opened on purpose (Details, a list row, ⌘K); "activity" is the rail's history.
  const setTab = (t: "card" | "claude" | "activity") => setTabState(t);
  const [inboxOpen, setInboxOpen] = useState<string | null>(() => view.inbox);
  const [palette, setPalette] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [keysOpen, setKeysOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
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
  // A bet just written shows as its card, open, in place of the sentence you wrote it in.
  const [hadBet, setHadBet] = useState(Boolean(ws.bet?.says));
  if (Boolean(ws.bet?.says) !== hadBet) {
    setHadBet(Boolean(ws.bet?.says));
    if (ws.bet?.says) {
      setBetOpen(true);
      setEditingBet(false);
    }
  }
  const [now] = useState(() => Date.now());
  // A buyer whose route through the board is lit (P on an audience; Esc ends it).
  const [pathFrom, setPathFrom] = useState<string | null>(null);
  // The clock the agent glow fades by: moved on only while a glow is showing.
  const [clockNow, setClockNow] = useState(now);
  // The open copy. Declared before anything during render can switch tabs (setTab reads it).
  const [openAsset, setOpenAsset] = useState<string | null>(null);
  // On wide screens the queue and the conversation live in the panels, not above the bar.
  if (wide && pop === "talk") {
    setPop(null);
    setTab("claude");
  }
  if (wide && pop === "queue") {
    setPop(null);
    setInboxOpen(ws.waiting[0]?.id ?? null);
  }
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
  type Snap = { id: number; before: Architecture; after: Architecture; said: string; at: number };
  const [history, setHistory] = useState<{ undos: Snap[]; redos: Snap[] }>({ undos: [], redos: [] });
  // A toast says what changed, with Undo; a quiet edit (a move, a rename) takes any toast
  // away, so an Undo button only ever undoes the latest edit.
  // `from`: the board this edit replaces, when it isn't the one on screen (going back from a replay).
  const commit = (next: Architecture, said: string, quiet = false, from?: Architecture, by?: "tract") => {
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
    void onChange(next, prod, by);
    if (quiet) toast.clear();
    else toast.show(said, { label: "Undo", run: () => window.dispatchEvent(new Event(UNDO_EVENT)) });
  };
  const step = (back: boolean) => {
    const s = (back ? history.undos : history.redos).at(-1);
    if (!s) return false;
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
    for (const sn of gone) arch = rebase(arch, sn.after, sn.before);
    void onChange(arch, prod);
    setHistory((h) => ({ undos: h.undos.slice(0, i), redos: [...h.redos, ...gone] }));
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
  const moveTo = (to: Record<string, [number, number]>) => commit({ ...prod, nodes: prod.nodes.map((n) => (to[n.id] ? { ...n, at: to[n.id] } : n)) }, Object.keys(to).length === 1 ? `Moved “${unquote(labelOf(Object.keys(to)[0] ?? ""))}”` : `Moved ${plural(Object.keys(to).length, "card")}`, true);
  // True while the app tidies a board on its own (its first open): that layout is Tract's, not yours.
  const tidyingForYou = useRef(false);
  // Frames change as one list, with any cards that moved along (a frame dragged with its cards, Tidy).
  const setFrames =(frames: BoardFrame[], moves: Record<string, [number, number]>) => {
    const was = prod.frames ?? [];
    const said = Object.keys(moves).length && frames.length >= was.length ? (frames.some((f) => f.id.startsWith("lane-")) && !was.some((f) => f.id.startsWith("lane-")) ? "Laid out by section" : "Moved a frame") : frames.length > was.length ? "Added a frame" : frames.length < was.length ? "Removed a frame" : "Changed a frame";
    const byTract = tidyingForYou.current;
    tidyingForYou.current = false;
    commit({ ...prod, frames, nodes: prod.nodes.map((n) => (moves[n.id] ? { ...n, at: moves[n.id] } : n)) }, said, said === "Moved a frame" || said === "Changed a frame", undefined, byTract ? "tract" : undefined);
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
  // A thread receipt can stand for several runs begun with the same words: keep each, oldest first,
  // and undo newest first, so undoing an earlier one never finds its later ones already gone.
  const settleRuns = async (runs: string[], act: (run: string) => Promise<unknown>) => {
    for (const run of runs) await act(run);
  };
  const keepRuns = (runs: string[]) => void settleRuns(runs, (run) => api.keepRun(ws.product, run)).then(onReload, (e: Error) => setError(e.message));
  const undoRuns = (runs: string[]) => void settleRuns([...runs].reverse(), (run) => api.undoRun(ws.product, run)).then(onReload, (e: Error) => setError(e.message));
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
  // What you just sent shows in the thread at once; it gives way to the filed request when that arrives.
  const [sending, setSending] = useState<Sending[]>([]);
  const askAbout = (sel: string[], instruction: string, asked: string) => {
    setAsking(true);
    const id = `${++sent}`;
    const after = Math.max(0, ...ws.requests.map((r) => r.id));
    setSending((x) => [...x, { id, text: asked || instruction, on: sel, after }]);
    const drop = () => setSending((x) => x.filter((y) => y.id !== id));
    return api
      .request(ws.product, sel, instruction, asked)
      .then(
        () => {
          onReload();
          // Shown until the filed ask reaches this window (below); gone for good a while after.
          setTimeout(drop, 30_000);
        },
        (e: Error) => (drop(), setError(e.message)),
      )
      .finally(() => setAsking(false));
  };
  // What the toast says once an ask is filed: asked, when an agent here picks it up; waiting, when
  // none is connected, with Show to open the Claude tab that says how to connect one.
  const saidAsked = (asked: string) => (ws.runner ? toast.show(`Asked Claude: ${asked}`) : toast.show(`Waiting for an agent: ${asked}`, { label: "Show", run: () => setTab("claude") }));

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
            <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
              <span className={cn("size-1.5 shrink-0 rounded-full", dot)} aria-hidden="true" />
              <span className="shrink-0">{word}</span>
              {sinceLine(f) && <span className="shrink-0">· {sinceLine(f)}</span>}
              {/* The code that proves it, in full: on a narrow screen it takes its own line and wraps. */}
              {f.anchor?.raw && <span className="min-w-[16ch] flex-1 font-mono text-xs break-all">· {f.anchor.raw}</span>}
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
    ) : editing === c.node.id ? (
      <CardEditor
        key={c.node.id}
        label={c.node.label}
        line={c.node.notes ?? ""}
        onSave={(label, line) => patch(c.node.id, { label, notes: line || undefined }, `Edited “${unquote(label)}”`)}
        onDone={() => setEditing(null)}
      />
    ) : (
      <>
        <StoryCard card={c} ws={ws} proofs={proofs.byNode.get(c.node.id) ?? []} lane={inList ? "" : cardTag(c.node.kind)} selected={selection.includes(c.node.id)} onOpen={() => select([c.node.id])} picture={pictureOf(c.node)} logo={logoFor(c.node.label, c.node.url)} quote={(c.node.kind === "audience" || c.node.kind === "competitor") && !ws.lists[c.node.id]?.total ? quoteOf(c.node.id) : null} stats={think ? null : statsOf(c.node.id)} think={think} onAct={c.node.act ? () => { const n = c.node; void askAbout(n.on ? [n.on] : [], actAsk(n.label, n.act ?? ""), n.act ?? "").then(() => remove(n)); } : undefined} onDismiss={c.node.kind === "note" && c.node.by === "claude" ? () => remove(c.node) : undefined} />
        {chips(ws.assets.filter((a) => a.card === c.node.id))}
        {replay && (ws.heat[c.node.id] ?? 0) >= 2 && (
          // How often this card changed today: the warmer, the more it was rewritten.
          <span aria-label={`Changed ${ws.heat[c.node.id]} times today`} className="pointer-events-none absolute -inset-1 rounded-[22px] ring-2 ring-selection/50" style={{ boxShadow: `0 0 ${Math.min(36, (ws.heat[c.node.id] ?? 0) * 6)}px color-mix(in oklab, var(--selection) 40%, transparent)` }}>
            <span className="absolute -top-2.5 -right-2 rounded-full bg-foreground px-1.5 py-px text-xs leading-4 font-medium text-background tabular-nums">{ws.heat[c.node.id]}×</span>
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
    const mine = proofs.byNode.get(n.id) ?? [];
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
        powers={powersFor(n, sectionKindAt(n, ownHostOf(prod.nodes)) === ("channel" as NodeKind))}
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
        copy={{
          items: ws.assets.some((a) => a.card === n.id) ? chips(ws.assets.filter((a) => a.card === n.id), false) : null,
          add: <AddCopy kinds={ADD_KINDS} onAdd={(k) => startCopy(k, n.id)} compact />,
        }}
        flow={flowOf(n.id)}
        history={ws.activity.filter((a) => a.cards.includes(n.id))}
        working={(() => {
          const r = ws.requests.find((x) => x.status === "running" && x.selection.includes(n.id));
          return r ? r.progress || r.steps.at(-1) || "Claude is reading" : null;
        })()}
        onOpenCard={(id) => select([id])}
        onFollow={n.kind === "audience" ? () => setPathFrom(pathFrom === n.id ? null : n.id) : undefined}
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
      threads={ws.threads}
      facts={offer?.claims ?? []}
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
  const head = (title: string, close: () => void, name?: string) => <PanelHead title={title} name={name} onClose={close} />;
  const editor = (() => {
    if (asset) {
      const onBoard = asset.card && prod.nodes.some((n) => n.id === asset.card) ? asset.card : null;
      return {
        card: onBoard,
        label: asset.title || KIND_LABEL[asset.kind],
        content: (
          <>
            {head(asset.title || KIND_LABEL[asset.kind], () => (showAsset(null), setTab("claude")))}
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
          {head(kindWord(current.node.kind), () => (select([]), setTab("claude")), current.node.kind === "note" ? undefined : current.node.label)}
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

  // Nothing left to inspect (Escape, a delete): the rail goes back to the thread, so the next pick docks.
  if (tab === "card" && !current && !asset) setTabState("claude");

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
      // The first blank still empty, so finishing a draft starts where it stopped.
      requestAnimationFrame(() => {
        const blanks = [...document.querySelectorAll<HTMLElement>(".blank")];
        (blanks.find((b) => !b.textContent?.trim()) ?? blanks[0])?.focus();
      });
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
  // The bet from anywhere (B, ⌘K, a check about it): a draft opens its sentence where it stopped,
  // a written bet opens its card with its keys live.
  const openTheBet = () => (betWritten(bet) ? gateActions.count() : gateActions.bet());
  // A decision picked on the portfolio home: run its one action here, once.
  // It runs on the next frame, once the board has drawn, and a frame cancelled before it runs never acts.
  useEffect(() => {
    if (!act) return;
    const frame = requestAnimationFrame(() => {
      const t = ws.waiting.find((x) => x.id === act);
      const main = t ? mainOf(t, ws.product, bet, !ws.runner) : null;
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
      onKeepRun={(run) => keepRuns([run])}
      onUndoRun={(run) => undoRuns([run])}
      checkpoints={checkpointsShown}
      onHistory={() => setHistoryOpen(true)}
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
    { id: "think", label: `${THINK_ASKED}: Claude brings openings, conflicts and drift onto the board`, run: () => void askAbout([], thinkAsk(), THINK_ASKED).then(() => saidAsked(THINK_ASKED)) },
    ...BOARD_LAYOUTS.map((l) => ({ id: `layout-${l}`, label: `Layout: ${LAYOUT_LABEL[l]}`, run: () => setLayout(l) })),
    ...(thinkable ? [{ id: "mode", label: think ? "Run the board: numbers and status back" : "Think: quiet the numbers, bring notes and ideas forward", run: () => setMode(think ? "run" : "think") }] : []),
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
    { id: "overview", label: "Overview: zoom out to each frame’s totals", keys: "⌘−", run: () => canvas.current?.overview() },
    { id: "ask", label: "Ask Claude about what’s selected", keys: "A", run: () => askAboutSelection() },
    { id: "bet", label: betWritten(bet) ? "The bet: keep, test longer, or kill it" : bet?.says ? "Finish the bet" : "Write the bet", keys: "B", run: openTheBet },
    ...(selection.length === 1 ? [{ id: "edit", label: "Edit the selected card here", keys: "2×click", run: () => editCard(selection[0] ?? "") }] : []),
    ...(last && !settled && last.added.length ? [{ id: "keep", label: "Keep Claude’s change", keys: "Tab", run: keep }, { id: "undo-ghost", label: "Undo Claude’s change", keys: "U", run: undoClaude }] : []),
    { id: "link", label: "Link two cards: pick the other card", run: () => { const from = selection[0]; if (!from || isWidget(from) || !canvas.current?.link(from)) toast.show("Select a card first, then pick the card to link it to, or drag from the dot on its right edge."); } },
    ...(betWritten(bet) ? [{ id: "count", label: "Count the bet from a connected tool", run: gateActions.count }] : []),
    { id: "add-card", label: "Add a card", keys: "C", run: () => canvas.current?.place("audience") },
    { id: "keys", label: "Keys", keys: "?", run: () => setKeysOpen(true) },
    ...(selection.length ? [{ id: "frame", label: "Frame the selection", keys: "F", run: () => canvas.current?.frame() }] : []),
    { id: "fit", label: "Fit everything", keys: "⇧1", run: () => canvas.current?.fit() },
    ...(() => {
      const f = pickedFrame;
      if (!f) return [];
      const own = (prod.frames ?? []).some((x) => x.id === f.id);
      const inside = prod.nodes.filter((n) => frameOf(n.at, [f])?.id === f.id).map((n) => n.id);
      return [
        { id: "frame-rename", label: `Rename “${f.label}”`, keys: "F2", run: () => canvas.current?.renameFrame(f.id) },
        ...(inside.length ? [{ id: "frame-select", label: `Select the ${plural(inside.length, "card")} in “${f.label}”`, run: () => canvas.current?.selectFrameCards(f.id) }] : []),
        ...COLUMNS.filter((c) => own && sectionOfFrame(f) !== COLUMNS.indexOf(c)).map((c) => ({
          id: `frame-section-${c.area}`,
          label: `Make “${f.label}” the ${c.title}`,
          run: () => setFrames((prod.frames ?? []).map((x) => (x.id === f.id ? { ...x, area: c.area, label: /^Frame \d+$/.test(x.label) || sectionOfFrame(x) !== null ? c.title : x.label } : x)), {}),
        })),
        ...(own && sectionOfFrame(f) !== null && !f.id.startsWith("lane-") ? [{ id: "frame-unsection", label: `“${f.label}” is not a section`, run: () => setFrames((prod.frames ?? []).map((x) => (x.id === f.id ? { ...x, area: undefined } : x)), {}) }] : []),
        ...(inside.length ? [{ id: "frame-ask", label: `Ask Claude about “${f.label}”`, run: () => { select(inside); askAboutSelection(); } }] : []),
        ...(own ? [{ id: "frame-remove", label: `Remove the frame “${f.label}” (cards stay)`, run: () => setFrames((prod.frames ?? []).filter((x) => x.id !== f.id), {}) }] : []),
      ];
    })(),
    ...(heldNow.size ? [{ id: "undo-last", label: "Undo your last decision", run: () => { if (!undoLatest()) toast.show("Nothing left to undo: it has already gone through."); } }] : []),
    ...(last ? [{ id: "undo-claude", label: "Undo Claude’s last change", run: undoClaude }] : []),
    { id: "checks", label: `Checks: ${checks.status === "pass" ? "all pass" : `${plural(groupChecks(checks.checks).length, "thing")} to look at`}`, run: () => setChecksOpen(true) },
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
  // What the app does itself when you type it to Claude: the view, Tidy, Fit, a section
  // (src/core/boardcommand.ts). It says so in the thread, so the thread stays the one record.
  const [localLines, setLocalLines] = useState<LocalLine[]>([]);
  const runCommand = (c: BoardCommand) => {
    let said = boardCommandDone(c);
    const onCanvas = (f: () => void) => {
      if (layout === "list" || (c.kind === "tidy" && layout !== "map")) {
        setLayout("map");
        setTimeout(f, 80);
      } else f();
    };
    if (c.kind === "layout") setLayout(c.layout);
    else if (c.kind === "mode" && c.mode === "think" && !thinkable) said = "Nothing to think with yet: Think brings ideas and notes forward, and this board has none";
    else if (c.kind === "mode") setMode(c.mode);
    else if (c.kind === "tidy") onCanvas(() => canvas.current?.tidy());
    else if (c.kind === "fit") onCanvas(() => canvas.current?.fit());
    else {
      const first = sectionNodes(COLUMNS.findIndex((x) => x.title === c.section))[0];
      if (first) onCanvas(() => canvas.current?.focus(first.id));
      else said = `Nothing in ${c.section} yet`;
    }
    setLocalLines((l) => {
      const at = Date.now();
      return [...l, { id: `${at}`, at, text: said }].slice(-20);
    });
  };
  const onAsk = (text: string) => {
    const cmd = asset ? null : boardCommand(text, COLUMNS.map((c) => c.title));
    if (cmd) {
      runCommand(cmd);
      return Promise.resolve();
    }
    if (asset) return askAbout(asset.card ? [asset.card] : [], `About the copy "${asset.id}" (get_assets): ${text}`, text);
    if (selection.length !== 1) setPop("talk");
    return askAbout(selection, text, text);
  };

  const trail = last && !settled && (
    <AboveLine key="trail" className="flex-wrap">
      <Tooltip label={last.why || "Claude's last change"} disabled={!last.why}>
        {/* Wraps rather than cuts: you're asked to keep it, so it reads in full. */}
        <span className="min-w-0 text-pretty">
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
      // Single-letter shortcuts can be turned off in Settings (speech input types letters too).
      if (isSingleKey(e) && !singleKeysOn()) return;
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
        // B: the bet, with its keys live (K keep and scale, T test longer, X kill it), or its sentence while it's a draft.
        e.preventDefault();
        openTheBet();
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
  // A card's section and group, one answer for the phone's lanes and the wide board (placeOf, board/lanes.ts).
  const ownHost = ownHostOf(prod.nodes);
  const placed = (n: ArchNode) => placeOf(n, prod.frames, ownHost);
  const lists = (
    <ol className="grid gap-y-8 px-4 pt-5 pb-20">
      {COLUMNS.map((col) => (
        <li key={col.title} className="min-w-0 space-y-3">
          <h2 className="flex items-baseline gap-2 px-1 text-sm font-medium text-foreground">
            <span className={cn("size-2 shrink-0 self-center rounded-full", AREA_BG[col.area])} aria-hidden="true" />
            {col.title}
            <span className="text-xs font-normal text-muted-foreground">{col.question}</span>
          </h2>
          {/* The same sections and groups as the wide board (placeOf): a card sits in the section
              whose region holds it, else where its kind belongs; a page off the product's own site
              is one of Distribution's channels. */}
          {[HEAD_GROUP, ...col.groups.map((_, gi) => gi), ALSO_HERE].map((gi, i, all) => {
            const ci = COLUMNS.indexOf(col);
            const here = cards.filter((c) => c.node.kind !== "note" && placed(c.node)[0] === ci && placed(c.node)[1] === gi);
            if (gi !== 0 && here.length === 0) return null;
            const title = groupTitle(ci, gi);
            const many = col.groups.length > 1 || all.some((g) => g !== gi && g !== 0 && cards.some((c) => c.node.kind !== "note" && placed(c.node)[0] === ci && placed(c.node)[1] === g));
            return (
              <div key={gi} className={cn("space-y-2", i > 0 && gi !== 0 && "pt-3")}>
                {many && title && <h3 className="px-1 text-sm text-muted-foreground">{title}</h3>}
                {here.length > 0 && (
                  <ul className="space-y-2">
                    {/* Under its group's heading a card doesn't need the group's name again. */}
                    {here.map((c) => (
                      <li key={c.node.id}>{cardView(c, gi !== ALSO_HERE)}</li>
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
  // The chips: main, the open GTM, and every branch with cards, a bet or a pipeline; the rest are empty.
  const mainId = mainPageOf(ws.pages);
  const gtmChips = ws.pages.filter((p) => p.id === mainId || p.id === ws.page || p.cards > 0 || p.bet || p.pipeline).slice(0, 5);
  const folded = ws.pages.length - gtmChips.length;
  const narrowHidden = gtmChips.filter((p) => p.id !== ws.page && p.id !== mainId).length;
  const openGtm = (id: string) =>
    void api.openPage(ws.product, id).then(() => {
      select([]);
      openInbox(null);
      onReload();
    }, (e: Error) => setError(e.message));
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

  // What a card is for placing it: a page off the product's own site is a channel (Distribution).
  const sectionKind = (n: ArchNode): NodeKind => sectionKindAt(n, ownHost);
  // A step picked in a section's sheet: the sheet closes on that card, centred on the board.
  const openFromSection = (id: string) => {
    setSectionOpen(null);
    select([id]);
    canvas.current?.focus(id);
  };
  // A card's section is the region it sits in; a card outside every region goes by its kind.
  const sectionAt = (n: ArchNode): number => placed(n)[0];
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
    const written = betWritten(bet);
    const verbs: Verb[] = !written ? [{ label: "Finish it", run: gateActions.bet }] : uncounted ? [{ label: "Count it", run: gateActions.count }] : bet?.says ? [claudeDoes("Check pace", `Is the bet "${bet.says}" on pace for ${bet.test?.pass ?? "its target"}? Read the latest count and say yes or no in one line, then the one thing that would move it most.`)] : [{ label: "Write it", run: gateActions.bet }];
    // Its name on the board when zoomed out: the count against the target.
    const n = ws.betCount?.n ?? bet?.count?.n ?? (countsItself(ws.countProposal, bet.binding) ? 0 : null);
    const label = !bet?.says ? "No bet yet" : uncounted || n === null ? (bet.test?.pass ? `Bet · not counted · passes at ${bet.test.pass}` : "Bet · not counted") : `Bet · ${n} of ${bet.test?.pass ?? "?"}`;
    boardWidgets.push({ id: WIDGET.bet, label, open: written ? openBet : gateActions.bet, render: (on) => <BetWidget ws={ws} selected={on} verbs={verbs} /> });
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
          // Someone's words read in curly quotes, as on their card.
          label: /^["“]/.test(c.node.label) ? `“${unquote(c.node.label)}”` : c.node.label,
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
    // Every piece of copy, found by its title or any word in it, approved or not: Enter opens it.
    ...ws.assets.map((a): PaletteItem => {
      const st = assetState(a, untrue.has(a.id));
      return {
        id: `copy-${a.id}`,
        group: "Copy",
        label: a.title.trim() || KIND_LABEL[a.kind],
        meta: `${KIND_LABEL[a.kind]} · ${st.text}`,
        terms: `copy drafts ${a.id} ${a.body}`,
        icon: "copy",
        preview: (
          <div className="w-full max-w-[300px] space-y-2">
            <p className="text-xs text-muted-foreground">
              {KIND_LABEL[a.kind]} · {st.text}
            </p>
            {a.title.trim() && <p className="text-sm font-medium text-foreground">{a.title}</p>}
            <p className="line-clamp-6 text-sm whitespace-pre-wrap text-foreground">{a.body.trim() || "No words yet"}</p>
          </div>
        ),
        run: () => showAsset(a.id),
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
            <p className="font-mono text-xs text-muted-foreground">{f.anchor?.raw ?? "No proof in the code yet"}</p>
          </div>
        ),
        run: () => setPop("facts"),
      }),
    ),
  ];

  const setLinkKind = (e: { from: string; to: string }, kind: string | null) =>
    commit({ ...prod, edges: prod.edges.map((x) => (x.from === e.from && x.to === e.to ? { from: x.from, to: x.to, ...(kind ? { label: kind } : {}) } : x)) }, kind ? `Marked the link “${kind}”` : "Cleared the link's kind", true);

  // A cursor means an agent is here now: it shows only while one works (a running ask, show_working, presence),
  // on what it's working on, and never after it has gone.
  const working = running[0] ?? null;
  // An agent answering over MCP says where it is (show_working): on an open request, or with none.
  const saying = working ?? ws.requests.find((r) => r.status === "open" && r.on?.length && r.progress) ?? null;
  const present = (ws.presence ?? [])[0] ?? null;
  const claudeCursor = saying
    ? { on: saying.on?.length ? saying.on : saying.selection, label: `Claude · ${saying.progress || saying.steps.at(-1) || "reading"}`.slice(0, 48), color: agentColor("Claude") }
    : present
      ? { on: present.on, label: `${present.who === "Claude Code" ? "Claude" : present.who} · ${present.doing}`.slice(0, 48), color: agentColor(present.who) }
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
  // Claude's change itself is in the thread, with Keep and Undo, so the tour doesn't repeat it.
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
          {moved ? <span className={moved > 0 ? "text-success-ink" : "text-destructive"}> ({moved > 0 ? "+" : ""}{moved.toLocaleString()})</span> : null}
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
  const unsorted = wide && !replay && !catchingUp && prod.nodes.length > 3 && (sectioned.length === 0 || lacking);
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
      // Tract lays it out, not you: Activity says so.
      tidyingForYou.current = true;
      canvas.current.tidy();
      tidyingForYou.current = false;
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
        "flex h-7 items-center gap-1.5 rounded-item px-2 text-xs whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-selection",
        tone === "solid" ? "bg-foreground text-background hover:bg-foreground/90" : tone === "danger" ? "text-destructive hover:bg-destructive/10" : "text-foreground hover:bg-muted",
      )}
    >
      {label}
      {keys && <kbd className={cn("font-mono text-xs", tone === "solid" ? "text-background/60" : "text-muted-foreground")}>{keys}</kbd>}
    </button>
  );
  // ---------------------------------------------------------------- how a card reads at a glance

  const faceOf = (id: string): CardFace | null => {
    const n = prod.nodes.find((x) => x.id === id);
    if (!n) return null;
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
  // A check about several cards ("7 live cards have no number") points at its first only so Show has
  // somewhere to go; on that card's corner it would read as that card's own problem.
  const aboutMany = (c: GtmCheck) => c.id === "numbers" && !c.title.startsWith("1 ");
  for (const c of checks.checks) if (c.card && !aboutMany(c) && flags[c.card]?.level !== "fail") flags[c.card] = { level: c.level, text: c.title };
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
    const powers = powersFor(n, sectionKind(n) === ("channel" as NodeKind));
    return (
      <div role="toolbar" aria-label={`Quick actions: ${n.label}`} className="flex items-center gap-0.5 rounded-item bg-background p-0.5 shadow-float ring-1 ring-border">
        {CAPABILITIES.map((c) =>
          barButton(powers[c.id].label, null, () => {
            setTab("claude");
            void askAbout([id], powers[c.id].ask, powers[c.id].label).then(() => toast.show(`Claude: ${lowerFirst(powers[c.id].label)} · ${unquote(n.label)}`));
          }),
        )}
        {n.kind === "audience" &&
          barButton(pathFrom === id ? "Stop following" : "Follow", "P", () => {
            select([id]);
            setPathFrom(pathFrom === id ? null : id);
          })}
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
      <div role="toolbar" aria-label="Selection" className="flex items-center gap-0.5 rounded-tile bg-background p-1 shadow-float ring-1 ring-border">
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
          actions: [{ label: "Frame them", keys: "F", run: frameIt }, { label: "Ask Claude about them", keys: "A", run: askAboutSelection }, "-", { label: `Delete ${selection.length}`, keys: "⌫", danger: true, run: () => removeMany(selection) }],
        };
      return {
        title: n?.label ?? "Card",
        actions: [
          ...(ghosts?.has(t.id) ? ([{ label: "Keep Claude's change", keys: "Tab", run: keep }, { label: "Undo Claude's change", keys: "U", run: undoClaude }, "-"] as MenuAction[]) : []),
          { label: "Edit here", keys: "2×click", run: () => editCard(t.id) },
          { label: "Open in the panel", keys: "↵", run: () => openCard(t.id) },
          { label: "Ask Claude about it", keys: "A", run: askAboutSelection },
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
          { label: "Rename", keys: "F2", run: () => canvas.current?.renameFrame(t.id) },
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
    if ((prod.frames ?? []).length > 1 && prod.nodes.length > 8) return pick("overview", "Zoom out (⌘ −) for totals");
    return pick("start", "⌘K finds anything · ? keys");
  })();

  const suggested = offer ? suggestBet(offer, new Date(now)) : null;
  // The box to ask Claude: at the foot of the Claude tab, and of an open card, which is where you ask about it.
  // What an ask is about, in the box's foot: the whole board, or what's selected (× asks about the board).
  const scopeLabel = (id: string): { label: string; area: string | null } => {
    const n = prod.nodes.find((x) => x.id === id);
    const a = n ? areaOf(n) : null;
    if (n) return { label: n.label, area: a ? AREA_BG[a] : null };
    if (id.startsWith("claim:")) return { label: offer?.claims.find((c) => c.id === id.slice(6))?.text ?? id.slice(6), area: null };
    if (id.startsWith("asset:")) return { label: ws.assets.find((a) => a.id === id.slice(6))?.title || "Copy", area: null };
    if (id.startsWith("subject:")) return { label: ws.subjects.find((x) => x.id === id.slice(8))?.name ?? id, area: null };
    return { label: id, area: null };
  };
  const scoped = asset ? [`asset:${asset.id}`] : selection;
  const talked = ws.requests.length > 0 || sending.length > 0;
  // The picked card when it docks above the box (a note has nothing to dock).
  const docked = selection.length === 1 && !asset ? prod.nodes.find((n) => n.id === selection[0] && n.kind !== "note") : undefined;
  // Docked, the card is named once, above the box, not again as a chip in it.
  const composer = (
    <form
      className="p-3 pt-2"
      onSubmit={(e) => {
        e.preventDefault();
        const t = ask.trim();
        if (!t) return;
        askToNotify();
        setAsk("");
        void onAsk(t);
      }}
    >
      <div className="rounded-panel bg-background shadow-card ring-1 ring-border transition-shadow focus-within:ring-selection">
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
          placeholder={selection.length === 0 ? (talked ? "Ask a follow-up, or say “tidy”" : "Ask Claude anything, or say “tidy” or “flow”") : selection.every((id) => id.startsWith("claim:")) ? (selection.length === 1 ? "Ask about this sentence" : `Ask about these ${selection.length} sentences`) : placeholder.replace(", or / for anything", "")}
          aria-label="Ask Claude"
          className="field-sizing-content block max-h-40 min-h-[48px] w-full resize-none bg-transparent px-3.5 pt-3 text-sm leading-snug text-foreground outline-none placeholder:text-muted-foreground"
        />
        <div className="flex items-center gap-2 px-2 pt-1 pb-2">
          {docked ? null : scoped.length === 0 ? (
            <span className="flex h-6 items-center gap-1.5 rounded-full px-2 text-xs text-muted-foreground ring-1 ring-border">
              <LayoutGrid className="size-3" aria-hidden="true" />
              Whole board
            </span>
          ) : (
            <span className="flex h-6 max-w-[60%] min-w-0 items-center gap-1.5 rounded-full bg-selection/10 pr-1 pl-2 text-xs text-foreground">
              {scopeLabel(scoped[0] ?? "").area && <span className={cn("size-1.5 shrink-0 rounded-full", scopeLabel(scoped[0] ?? "").area)} aria-hidden="true" />}
              <span className="truncate">{scopeLabel(scoped[0] ?? "").label}</span>
              {scoped.length > 1 && <span className="shrink-0 text-muted-foreground">+{scoped.length - 1}</span>}
              <button type="button" aria-label="Ask about the whole board" onClick={() => (asset ? showAsset(null) : select([]))} className="grid size-4 shrink-0 place-items-center rounded-full text-muted-foreground outline-none hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection">
                <X className="size-2.5" />
              </button>
            </span>
          )}
          <span className="ml-auto truncate text-xs text-muted-foreground">{busy ? "Claude is working · ↵ queues" : ask.trim() ? "↵ to send" : ""}</span>
          <Button type="submit" size="icon" disabled={!ask.trim()} className="size-7 shrink-0 rounded-full" aria-label="Send">
            <ArrowUp />
          </Button>
        </div>
      </div>
    </form>
  );
  // The picked card, docked above the box: what it is, Claude's four moves on it, and its full inspector.
  const dock = docked
    ? (() => {
        const powers = powersFor(docked, sectionKind(docked) === ("channel" as NodeKind));
        const area = areaOf(docked);
        return (
          <section aria-label={`Picked: ${docked.label}`} className="mx-3 mt-1 rounded-tile bg-muted/50 p-1.5">
            <div className="flex items-center gap-2 px-1.5 pt-0.5 pb-1">
              <span className={cn("size-2 shrink-0 rounded-full", area ? AREA_BG[area] : "bg-border")} aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-xs font-medium text-foreground">{docked.label}</span>
              {cardTag(docked.kind) && <span className="shrink-0 text-xs text-muted-foreground">{cardTag(docked.kind)}</span>}
              <button type="button" onClick={() => setTab("card")} className="-mr-0.5 flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-xs text-muted-foreground outline-none hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection">
                Details
                <ChevronRight className="size-3" aria-hidden="true" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1">
              {CAPABILITIES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  disabled={busy}
                  onClick={() => void askAbout([docked.id], powers[c.id].ask, powers[c.id].label)}
                  className="truncate rounded-item bg-background px-2.5 py-1.5 text-start text-xs text-foreground ring-1 ring-border/70 outline-none hover:ring-border focus-visible:ring-2 focus-visible:ring-selection disabled:opacity-50"
                >
                  {powers[c.id].label}
                </button>
              ))}
            </div>
          </section>
        );
      })()
    : null;
  // Where to start (the Claude tab with nothing selected). Writing the bet has its own section.
  const start = ws.waiting[0] && ws.waiting[0].id !== "bet" ? ws.waiting[0] : null;
  const betCard = (proposal: typeof ws.countProposal) =>
    bet ? (
      <BetCard key={`${ws.product}/${ws.page}`} product={ws.product} bet={bet} gtm={gtmName} onChanged={onReload} onEdit={() => setEditingBet(true)} counters={counters} assets={ws.assets} byRef={ws.betCount} proposal={proposal}>
        {ws.pulls.last || ws.betCount || ws.assets.some((x) => x.published || x.delivered) ? <ResultsPull product={ws.product} pulls={ws.pulls} onPulled={onReload} /> : null}
      </BetCard>
    ) : null;
  // The bet, when you open it on purpose: its detail from its widget, or the sentence while you write it.
  const pinnedBet =
    bet && !editingBet && (bet.says || bet.test?.pass) ? (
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
    ) : editingBet ? (
      <section aria-label="Write the bet" className="space-y-2 rounded-panel bg-background p-4 shadow-card ring-1 ring-border/60">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">{betWritten(bet) ? "Change the bet" : bet?.says ? "Finish the bet" : "What are you betting on?"}</h3>
          <Button size="sm" variant="ghost" className="-mr-2 h-7" onClick={() => setEditingBet(false)}>
            Done
          </Button>
        </div>
        {!bet?.says && suggested && (
          <div className="space-y-2.5 rounded-tile bg-surface p-3 ring-1 ring-border">
            <p className="text-xs text-muted-foreground">From your file</p>
            <p className="text-sm text-foreground">
              {suggested.says}. Stop if fewer than {suggested.test.pass} by {monthDay(suggested.test.by)}.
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
      </section>
    ) : null;
  // What to ask now, for where this product is: an empty board drafts, a board with no bet gets one,
  // a board in progress gets thought through. Each one sends a prompt (or does it in the app).
  const suggestions: Suggestion[] = (() => {
    if (busy || editingBet) return [];
    const out: Suggestion[] = [];
    // An empty board offers its draft on the canvas itself, so it isn't offered twice.
    // A branch's bet is its prediction, as Today calls it.
    const betWord = ws.page !== mainId ? "prediction" : "bet";
    if (!betWritten(bet)) out.push({ id: "bet", label: bet?.says ? `Finish the ${betWord}` : `Write the ${betWord}` });
    // What waits on you first is the next step: Tract already knows it, so it isn't asked.
    const top = ws.waiting.find((t) => t.id !== "bet");
    if (top) out.unshift({ id: `wait:${top.id}`, label: top.title, next: true });
    if (!empty) {
      if (!top) out.push({ id: "next", label: NEXT_ASKED });
      out.push({ id: "think", label: THINK_ASKED });
      if (!Object.keys(ws.readings).length) out.push({ id: "catch-up", label: CATCH_UP_ASKED });
      if (!(prod.frames ?? []).length) out.push({ id: "tidy", label: "Tidy into sections" });
    }
    return out;
  })();
  const pickSuggestion = (s: Suggestion) => {
    if (s.id === "bet") gateActions.bet();
    else if (s.id === "next") void askAbout([], nextAsk(), NEXT_ASKED);
    else if (s.id === "think") void askAbout([], thinkAsk(), THINK_ASKED);
    else if (s.id === "catch-up") void askAbout([], catchUpAsk(), CATCH_UP_ASKED);
    else if (s.id === "tidy") runCommand({ kind: "tidy" });
    else if (s.id.startsWith("wait:")) openInbox(s.id.slice(5));
  };
  const claudePanel = (
    <div className="flex min-h-0 flex-1 flex-col">
      <Thread
        waiting={ws.waiting.length > 0 ? <InboxList items={ws.waiting} bet={bet} open={inboxOpen} onOpen={(t) => openInbox(inboxOpen === t.id ? null : t.id)} /> : null}
        requests={ws.requests}
        runs={ws.runs}
        history={ws.history}
        arch={prod}
        runner={ws.runner}
        trusted={ws.trusted}
        local={localLines}
        sending={sending.filter((x) => !ws.requests.some((r) => r.id > x.after && (r.asked || r.instruction) === x.text))}
        suggestions={suggestions}
        onSuggest={pickSuggestion}
        now={now}
        pinned={pinnedBet}
        busy={undoing || keeping !== null}
        onCard={(ids) => {
          showCards(ids);
          setTab("claude");
        }}
        onKeepRun={keepRuns}
        onUndoRun={undoRuns}
        onKeepChange={(at) => void api.keepChange(ws.product, at).then(onReload, (e: Error) => setError(e.message))}
        onUndoChange={(at) => void api.undo(ws.product, at).then(onReload, (e: Error) => setError(e.message))}
        onTrust={() => void api.setTrust(ws.product, true).then(() => (onReload(), toast.show("Agents' board changes are kept as they land. Undo still works.")), (e: Error) => setError(e.message))}
        onChanged={onReload}
        onError={setError}
      />
      {dock}
      {composer}
    </div>
  );

  // The pill counts each thing once: "Write the bet" or "Finish the bet" waiting on you is the
  // missing bet, stop rule and date checks.
  const lookChecks: GtmChecks = (() => {
    if (!ws.waiting.some((t) => t.id === "bet")) return checks;
    const rest = checks.checks.filter((c) => c.id !== "bet-none" && c.id !== "bet-stop" && c.id !== "bet-date");
    return { ...checks, checks: rest, status: rest.some((c) => c.level === "fail") ? "fail" : rest.length ? "warn" : "pass" };
  })();
  // Picking a card docks it above the box; its full inspector opens only when asked for.
  // Copy has nothing to dock: it opens straight into its editor.
  const shownTab = tab === "activity" ? "activity" : (tab === "card" || asset) && editor ? "card" : "claude";
  // Opened from the keyboard, what the right panel shows takes focus; closed, focus goes back.
  usePanelFocus(inboxItem ? `inbox:${inboxItem.id}` : shownTab === "card" && editor ? `open:${openAsset ?? selection[0] ?? ""}` : null, panelRef);

  // The checks pill, in the wide top bar and atop the phone view.
  const checksPill = (
            <ChecksPill checks={lookChecks} open={checksOpen} onOpenChange={setChecksOpen}>
              <ChecksPanel
                checks={lookChecks}
                checking={checking}
                onCheck={checkNow}
                onOpen={(c) => {
                  setChecksOpen(false);
                  const a = c.asset ? ws.assets.find((x) => x.id === c.asset) : null;
                  if (a) showAsset(a.id);
                  else if (c.card) showCards([c.card]);
                  else if (c.id.startsWith("bet")) openTheBet();
                }}
                fixOf={(g) => {
                  // The prediction and a community's rules are kept on that GTM's Today, where every
                  // draft they hold up is freed at once.
                  if (g.cause !== "needs the prediction" && g.cause !== "their rules aren't read yet") return null;
                  const gtm = ws.assets.find((a) => a.id === g.checks[0]?.asset)?.gtm;
                  if (!gtm || !ws.pages.some((p) => p.id === gtm)) return null;
                  return {
                    label: g.cause === "needs the prediction" ? "Write it on Today" : "Read them on Today",
                    run: () => {
                      setChecksOpen(false);
                      setBranchView("today");
                      if (gtm !== ws.page) openGtm(gtm);
                    },
                  };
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
  );
  if (wide)
    return (
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* The top bar, after pen.dev: which product and GTM with its numbers beside it, the view, and
            one pill for everything that needs a look. The GTMs and the file open from the GTM's name. */}
        <h1 className="sr-only">{productName}</h1>
        {/* The first Tab stop: past the board's cards straight to the ask box. Hidden until focused. */}
        <button type="button" onClick={() => document.getElementById(BAR_INPUT)?.focus()} className="sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:top-2 focus-visible:left-2 focus-visible:z-toast focus-visible:rounded-full focus-visible:bg-foreground focus-visible:px-3 focus-visible:py-1.5 focus-visible:text-sm focus-visible:text-background">
          Skip to Claude
        </button>
        <header className="grid h-12 shrink-0 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 border-b border-border bg-background ps-2 pe-3 xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          <div className="flex min-w-0 items-center gap-1 overflow-hidden">
            {switcher}
            {/* The GTM's name and its list show once there's more than one, or when ⌘K asks for them. */}
            {(ws.pages.length > 1 || gtmOpen) && (
              <>
            <span className="text-sm text-border" aria-hidden="true">
              /
            </span>
            {/* Main and the branches with something on them as chips, the open one picked; a live dot on
                one that runs by itself. Empty GTMs fold into the list behind the chevron. */}
            {gtmChips.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={p.id === ws.page}
                onClick={() => p.id !== ws.page && openGtm(p.id)}
                className={cn(
                  "flex h-7 max-w-[22ch] items-center gap-1.5 rounded-full px-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-selection",
                  p.id === ws.page ? "min-w-0 shrink bg-muted font-medium text-foreground" : "shrink-0 text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                  // Under 1280px only main and the open GTM stay as chips; the rest are in the list.
                  p.id !== ws.page && p.id !== mainId && "hidden xl:flex",
                )}
              >
                {p.pipeline && <RunsMark />}
                <span className="truncate">{p.name}</span>
                {p.pipeline && <span className="sr-only">, runs by itself</span>}
              </button>
            ))}
            <Popover open={gtmOpen} onOpenChange={setGtmOpen}>
              <PopoverTrigger className="flex h-7 shrink-0 items-center gap-1 rounded-full px-2 text-xs text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection data-popup-open:bg-muted">
                {folded > 0 && <span className="hidden whitespace-nowrap xl:inline">{folded} more</span>}
                {folded + narrowHidden > 0 && <span className="whitespace-nowrap xl:hidden">{folded + narrowHidden} more</span>}
                {/* Its name starts with what it shows ("1 more"), so voice control can say it. */}
                <span className="sr-only">{folded + narrowHidden > 0 ? " GTMs" : "GTMs"}</span>
                <ChevronDown className="size-3.5" aria-hidden="true" />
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
                <p className="border-t border-border px-4 py-2.5 text-xs text-pretty text-muted-foreground">
                  Saved to <span className="font-mono break-all">{ws.file}</span>, read by your coding agent
                </p>
              </PopoverContent>
            </Popover>
              </>
            )}
            {!think && (
              <>
                <span className="mx-1 hidden h-4 w-px shrink-0 bg-border xl:block" aria-hidden="true" />
                <div className="hidden min-w-0 xl:flex">
                  <NumbersStrip bare readings={ws.readings} nodes={ws.architecture.nodes} bet={bet} activity={ws.activity} onCard={(id) => showCards([id])} />
                </div>
              </>
            )}
          </div>
          {/* A branch as Today or its Board. The other ways to see the board live in ⌘K. */}
          <div className="flex items-center gap-2">
            {onBranch && today && todayHas && <SegmentedControl<BranchView> label="View" value={showToday ? "today" : "board"} options={[{ value: "today", label: today.counts.waiting ? `Today · ${today.counts.waiting}` : "Today" }, { value: "board", label: "Board" }]} onValueChange={setBranchView} />}
            {/* Flow, Tree, List and Think are in ⌘K; once picked, a chip says so and takes you back. */}
            {!showToday && layout !== "map" && <ViewChip label={LAYOUT_LABEL[layout]} back="Back to the Map" onClear={() => setLayout("map")} />}
            {!showToday && think && <ViewChip label="Think" back="Back to running the board" onClear={() => setMode("run")} />}
          </div>
          <div className="flex min-w-0 items-center justify-end gap-1.5">
            {running.length > 0 && (
              <button type="button" onClick={() => setTab("claude")} className="flex h-7 min-w-0 items-center gap-2 rounded-full bg-muted px-3 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-selection">
                <span className="size-1.5 shrink-0 animate-pulse rounded-full bg-selection" aria-hidden="true" />
                <span className="truncate">Claude is working{running[0]?.selection.length ? ` on ${running[0].selection.length} card${running[0].selection.length === 1 ? "" : "s"}` : ""}</span>
              </button>
            )}
            {checksPill}
            <Tooltip label="Find cards, GTMs and commands" keys="⌘K">
              <button type="button" aria-label="Find" onClick={() => setPalette(true)} className="flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs text-muted-foreground ring-1 ring-border outline-none hover:text-foreground focus-visible:ring-selection">
                <Search className="size-3.5" aria-hidden="true" />
                <kbd className="font-sans">⌘K</kbd>
              </button>
            </Tooltip>
          </div>
        </header>
        {onBranch && today && <PipelineStrip today={today} />}
        <div className="flex min-h-0 min-w-0 flex-1">
          <main className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
            {showToday && today ? (
              <TodayView product={ws.product} today={today} offer={page?.offer ?? null} onReload={() => {
                  onReload();
                  return reloadToday();
                }} />
            ) : (
              <>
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
                  onPickFrame={onPickFrame}
                  handle={canvas}
                  fitKey={`${ws.product}/${ws.page}/${layout}`}
                  fitTop={104}
                  focus={selected ? { id: selected } : null}
                  items={[...(arranged ? [] : widgetItems), ...cards.map((c) => ({ id: c.node.id, label: c.node.label, kind: sectionKind(c.node), at: arranged?.at[c.node.id] ?? c.node.at ?? [0, 0] }))]}
                  edges={[...prod.edges, ...aboutEdges]}
                  selected={selection}
                  kinds={PLACEABLE}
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
                    // An open inspector follows the pick; otherwise the card docks above the box.
                    if (ids.length) openInbox(null);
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
                  onCreate={(kind, at) => add(kind, at)}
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
                    // Thinking quiets the numbers: the section keeps its question, not how it's measured.
                    if (think) return { question: c.question, dot: AREA_BG[c.area], onOpen: () => setSectionOpen(col) };
                    const s = sectionStats(ws, sectionNodes(col));
                    // At rest a section says how it's doing only once something is: no "Nothing measured yet".
                    if (!hasNews(s)) return { question: c.question, dot: AREA_BG[c.area], onOpen: () => setSectionOpen(col) };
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
                  open={null}
                  dim={canvasDim}
                  faceOf={faceOf}
                  flags={flags}
                  touched={touched}
                  hoverBar={hoverBar}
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
                        <p role="status" className="pointer-events-none rounded-full bg-selection-ink px-3 py-1 text-xs font-medium text-background shadow-card">
                          Following {prod.nodes.find((n) => n.id === pathFrom)?.label ?? "this buyer"} · P or Esc stops
                        </p>
                      )}
                      {hint && !catchingUp && !replay && !route && (
                        <p key={hint.id} role="note" className="pointer-events-none rounded-full bg-background/85 px-3 py-1 text-xs text-muted-foreground shadow-card backdrop-blur-sm">
                          {hint.text}
                        </p>
                      )}
                      <div className="pointer-events-auto flex items-center gap-1 rounded-tile bg-background p-1 shadow-float ring-1 ring-border">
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
              </>
            )}
          </main>
          {/* Always on screen beside the board, so a region (complementary), not a dialog that never closes. Today has its own side. */}
          {!showToday && (
          <aside ref={panelRef} tabIndex={-1} aria-label={inboxItem ? "Waiting on you" : shownTab === "card" && editor ? editor.label : "Claude"} data-canvas-panel className={cn("flex shrink-0 flex-col border-l border-border bg-background outline-none", "w-[340px] xl:w-[380px] 2xl:w-[420px]")}>
            {inboxItem ? (
              <div className="min-h-0 flex-1 overflow-y-auto">
                {head("Waiting on you", () => openInbox(null))}
                <div className="space-y-4 px-4 pb-4">
                  <Gate flat product={ws.product} items={[inboxItem]} bet={bet} onChanged={onReload} actions={gateActions} />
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
                {shownTab !== "card" && (
                  // One rail, no tabs: who's on the other end, and the history behind one icon.
                  <div className="flex h-11 shrink-0 items-center gap-2 px-4">
                    {shownTab === "activity" ? (
                      <button type="button" aria-label="Back to Claude" onClick={() => setTab("claude")} className="-ml-1 flex h-7 items-center gap-1 rounded-full px-1 text-sm font-medium text-foreground outline-none hover:text-muted-foreground focus-visible:ring-2 focus-visible:ring-selection">
                        <ChevronRight className="size-3.5 rotate-180" aria-hidden="true" />
                        Activity
                      </button>
                    ) : (
                      <>
                        <span className="text-sm font-medium text-foreground">Claude</span>
                        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          <span className={cn("size-1.5 rounded-full", ws.runner ? "bg-success" : "bg-border")} aria-hidden="true" />
                          {ws.runner ? "Connected" : "No agent connected"}
                        </span>
                      </>
                    )}
                    <Tooltip label={waitingRuns ? `Activity · ${waitingRuns} waiting for Keep` : "Activity: every change, runs, checkpoints"}>
                      <button type="button" aria-label={waitingRuns ? `Activity · ${waitingRuns}` : "Activity"} aria-pressed={shownTab === "activity"} onClick={() => setTab(shownTab === "activity" ? "claude" : "activity")} className={cn("relative ml-auto grid size-7 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-selection", shownTab === "activity" ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground")}>
                        <HistoryIcon className="size-4" aria-hidden="true" />
                        {waitingRuns > 0 && <span className="absolute -top-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-foreground px-1 text-xs leading-none font-medium text-background tabular-nums">{waitingRuns}</span>}
                      </button>
                    </Tooltip>
                  </div>
                )}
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
          )}
        </div>
        <Sheet open={comparing} onOpenChange={setComparing} title={`Compare main and ${plural(ws.pages.length - 1, "branch", "branches")}`} className="max-w-3xl">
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
                  saidAsked(asked);
                }}
                onOpenCard={openFromSection}
                onTools={onTools}
                onCatchUp={() => {
                  void askAbout([], catchUpAsk(), CATCH_UP_ASKED);
                  saidAsked(CATCH_UP_ASKED);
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
        <Sheet open={keysOpen} onOpenChange={setKeysOpen} title="Keys" className="max-w-md">
          <KeysList />
        </Sheet>
        <CommandPalette open={palette} onOpenChange={setPalette} items={paletteItems} commands={commands} hide={["waiting", "talk", ...(empty ? BOARD_ONLY : [])]} />
        {undoDialog}
      </div>
    );

  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <main className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
        <h1 className="sr-only">{productName}</h1>
        {ws.pages.length > 1 && (
          <nav aria-label="GTMs" className="flex shrink-0 gap-1.5 overflow-x-auto border-b border-border px-4 py-2.5">
            {gtmChips.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-current={p.id === ws.page ? "page" : undefined}
                onClick={() => p.id !== ws.page && void api.openPage(ws.product, p.id).then(onReload, (e: Error) => setError(e.message))}
                className={cn("flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-selection", p.id === ws.page ? "bg-muted font-medium text-foreground ring-1 ring-foreground/20" : "text-muted-foreground ring-1 ring-border")}
              >
                {p.pipeline && <RunsMark />}
                {p.name}
                {p.pipeline && <span className="sr-only">, runs by itself</span>}
                {p.bet?.of && (p.bet.n !== null || p.bet.tally.length > 0) ? <span className="text-xs text-muted-foreground tabular-nums">{p.bet.n ?? 0}/{p.bet.of}</span> : null}
              </button>
            ))}
          </nav>
        )}
        {onBranch && today && <PipelineStrip compact today={today} />}
        <div className="flex justify-end px-4 pt-3">{checksPill}</div>
        {showToday && today ? (
          <>
            <TodayView
              narrow
              product={ws.product}
              today={today}
              offer={page?.offer ?? null}
              onReload={() => {
                onReload();
                return reloadToday();
              }}
            />
            <Button variant="ghost" className="mx-auto mb-24" onClick={() => setBranchView("board")}>
              Show the board
            </Button>
          </>
        ) : (
          <>
            {onBranch && today && todayHas && (
              <Button variant="ghost" className="mx-4 mt-2 self-start" onClick={() => setBranchView("today")}>
                Back to today{today.counts.waiting ? ` · ${today.counts.waiting} wait on you` : ""}
              </Button>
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
          </>
        )}
        {(errorLine || trail) && (
          <div className="flex flex-col gap-2 px-4 pt-3">
            <AnimatePresence initial={false}>
              {errorLine}
              {trail}
            </AnimatePresence>
          </div>
        )}
        {showToday ? null : empty ? <EmptyBoard product={ws.product} runner={ws.runner} requests={ws.requests} onReload={onReload} onAdd={(st) => (st ? addNamed(st.kind, st.label, st.at) : add("audience", [0, 0]))} /> : lists}
        {/* Copy lives at the foot of its section, and a board with no cards has no sections: the
            copy you accepted (and still have to fix or approve) stays reachable here. */}
        {!showToday && empty && ws.assets.length > 0 && (
          <section aria-label="Copy" className="space-y-2 px-4 pt-2 pb-20">
            <h2 className="px-1 text-sm font-medium text-foreground">Copy</h2>
            {chips(ws.assets, false)}
          </section>
        )}
      </main>
      <Sheet open={Boolean(current)} onOpenChange={(o) => !o && select([])} title={current ? kindWord(current.node.kind) : ""} className="max-w-md">
        {current && sheetThread(current)}
      </Sheet>
      <Sheet open={Boolean(asset) && !current} onOpenChange={(o) => !o && showAsset(null)} title={asset ? asset.title || KIND_LABEL[asset.kind] : ""} className="max-w-md">
        {asset && <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-3">{assetBody(asset)}</div>}
      </Sheet>
      {undoDialog}
    </div>
  );
}

// The inspector's header: what kind of thing is open, and once its name has scrolled away under the
// header, the name too (Linear's issue view), so a long panel never loses which card you're in.
function PanelHead({ title, name, onClose }: { title: string; name?: string; onClose: () => void }) {
  const mark = useRef<HTMLDivElement>(null);
  const [past, setPast] = useState(false);
  useEffect(() => {
    const el = mark.current;
    if (!el || !name) return;
    // Measured against the panel that scrolls, less the header's own height.
    let root: HTMLElement | null = el.parentElement;
    while (root && !/(auto|scroll)/.test(getComputedStyle(root).overflowY)) root = root.parentElement;
    // A field reached by Tab never lands under this sticky header.
    if (root) root.style.scrollPaddingTop = "44px";
    const io = new IntersectionObserver(([e]) => setPast(Boolean(e && !e.isIntersecting && e.boundingClientRect.top < (e.rootBounds?.top ?? 0) + 44)), { root, rootMargin: "-44px 0px 0px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [name]);
  return (
    <>
      <header className="sticky top-0 z-raised flex h-11 shrink-0 items-center gap-2 bg-background pr-1.5 pl-4">
        <h2 className="flex min-w-0 flex-1 items-baseline gap-1.5 text-xs text-muted-foreground">
          <span className="shrink-0">{title}</span>
          {name && (
            <span aria-hidden={!past} className={cn("min-w-0 truncate text-sm font-medium text-foreground transition-[opacity,translate] duration-150 ease-out", past ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0")}>
              {name}
            </span>
          )}
        </h2>
        <Tooltip label="Close" keys="Esc">
          <Button variant="ghost" size="icon" className="size-8" aria-label="Close" onClick={onClose}>
            <X />
          </Button>
        </Tooltip>
      </header>
      {/* Where the card's own name ends: once this passes under the header, the header says the name. */}
      {name && (
        <div aria-hidden="true" className="relative">
          <div ref={mark} className="absolute top-7 h-px w-px" />
        </div>
      )}
    </>
  );
}

// A way of seeing the board picked from ⌘K (Flow, Tree, List, Think): it says so, and × goes back.
// A GTM that runs by itself: a small repeat mark before its name, named on hover. Screen readers
// hear ", runs by itself" after the name instead (the chip adds it), so the name comes first.
function RunsMark() {
  return (
    <Tooltip label="Runs by itself">
      <span aria-hidden="true" className="flex shrink-0 items-center text-success-ink">
        <Repeat className="size-3" />
      </span>
    </Tooltip>
  );
}

function ViewChip({ label, back, onClear }: { label: string; back: string; onClear: () => void }) {
  return (
    <span className="flex h-7 items-center gap-1 rounded-full bg-muted pr-1 pl-3 text-xs text-foreground">
      {label}
      <Tooltip label={back}>
        <button type="button" aria-label={back} onClick={onClear} className="flex size-5 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection">
          <X className="size-3" aria-hidden="true" />
        </button>
      </Tooltip>
    </span>
  );
}
