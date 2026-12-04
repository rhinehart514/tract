// A product: the canvas and one bar, like a design tool. Cards and sticky notes go anywhere;
// select many, move, link, delete, tidy them back into lanes (who, where, proof, pay). A card
// opens its editor right beside it, never in another place. The bar at the foot holds the
// tools, a box that asks Claude about what's selected (or runs a command after "/"), and
// what waits on you, one at a time. Claude edits the board directly: its new cards arrive
// dashed until you keep them, and its last change undoes in one click. Top left: which
// product, and what it's betting. Below 1024px it stacks into lists.

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronLeft, ChevronRight, Undo2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMedia } from "@/hooks/useMedia";
import { AddButton, AddCopy, EmptyBoard, NoteEditor } from "./board/parts";
import { CardLook, LayersList, PagesList } from "./board/Panels";
import { Above, AboveLine, Bar, BAR_INPUT, type Command } from "./board/Bar";
import { cardTag, LANE_COPY, laneSlot, PLACEABLE } from "./board/lanes";
import { rebase } from "@core/architecture.ts";
import type { AgentRequest, ArchNode, Architecture, BoardFrame, Asset, AssetKind, BoardChange, NodeKind, NodeStatus, Offer, Workspace } from "@core/types.ts";
import { modalOpen, typing } from "@/components/patterns/FloatPanel";
import { ConfirmDialog } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { toast, Toaster } from "@/components/ui/toast";
import { Tooltip } from "@/components/ui/tooltip";
import { FreeCanvas, type CanvasHandle } from "@/components/signature/FreeCanvas";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { AgentThread, Conversation } from "./AgentThread";
import { Gate } from "./Gate";
import { ADD_KINDS, AssetChip, AssetPanel, KIND_LABEL, newAssetId } from "./story/AssetPanel";
import { BetSentence } from "./story/BetSentence";
import { CardPanel, type CardEdits } from "./story/CardPanel";
import { COLUMNS, NEW_LABEL, nextFor, placeClaims, shipAsk, writtenOnly } from "./story/plain";
import { StoryCard, type Card } from "./story/StoryCard";

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "card";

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
    .flatMap(([n, words]) => (n ? [words.replace("#", String(n))] : []))
    .join(", ");

// Undo entries need ids that never repeat, across products and remounts.
let entries = 0;
const nextEntry = () => ++entries;
// When an edit happened; only read from event handlers.
const clock = () => Date.now();

// What a conversation is about: the whole product, one card, or several together.
const scopeOf = (requests: AgentRequest[], ids: string[]) =>
  requests.filter((r) => (ids.length === 0 ? r.selection.length === 0 : ids.length === 1 ? r.selection.includes(ids[0] ?? "") : r.selection.length > 1 && r.selection.every((id) => ids.includes(id))));

type Pop = "queue" | "talk" | "copy" | "facts" | null;

export function ProductView({
  ws,
  offer,
  name,
  selected,
  onSelect,
  onChange,
  wsError,
  onReload,
  onTools,
  onStart,
  switcher,
}: {
  ws: Workspace;
  offer: Offer | null;
  name: string;
  selected: string | null;
  onSelect: (id: string | null) => void;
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
}) {
  const wide = useMedia(WIDE);
  const prod = ws.architecture;
  const last = ws.history[0] ?? null;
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
  const [qi, setQi] = useState(0);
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
  type Snap = { id: number; before: Architecture; after: Architecture; said: string; at: number };
  const [history, setHistory] = useState<{ undos: Snap[]; redos: Snap[] }>({ undos: [], redos: [] });
  // A toast says what changed, with Undo; a quiet edit (a move, a rename) takes any toast
  // away, so an Undo button only ever undoes the latest edit.
  const commit = (next: Architecture, said: string, quiet = false) => {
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
    void onChange(back ? rebase(prod, s.after, s.before) : rebase(prod, s.before, s.after), prod);
    setHistory((h) => (back ? { undos: h.undos.slice(0, -1), redos: [...h.redos, s] } : { undos: [...h.undos, s], redos: h.redos.slice(0, -1) }));
    toast.show(`${back ? "Undid" : "Redid"}: ${s.said}`);
    return true;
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
    commit({ ...prod, nodes: [...prod.nodes, { id, kind, label, status: "idea", ...(at ? { at } : {}), ...(kind === "surface" ? { surface: "owned" as const } : {}) }] }, `Added “${label}”`, true);
    setFresh(id);
    select([id]);
    if (kind === "note") setEditing(id);
  };
  const removeMany = (ids: string[]) => {
    const gone = new Set(ids);
    commit({ ...prod, nodes: prod.nodes.filter((m) => !gone.has(m.id)), edges: prod.edges.filter((e) => !gone.has(e.from) && !gone.has(e.to)) }, ids.length === 1 ? `Deleted “${labelOf(ids[0] ?? "")}”` : `Deleted ${ids.length} cards`);
    select([]);
  };
  const remove = (n: ArchNode) => removeMany([n.id]);
  const moveTo = (to: Record<string, [number, number]>) => commit({ ...prod, nodes: prod.nodes.map((n) => (to[n.id] ? { ...n, at: to[n.id] } : n)) }, Object.keys(to).length === 1 ? `Moved “${labelOf(Object.keys(to)[0] ?? "")}”` : `Moved ${Object.keys(to).length} cards`, true);
  // Frames change as one list, with any cards that moved along (a frame dragged with its cards, Tidy).
  const setFrames = (frames: BoardFrame[], moves: Record<string, [number, number]>) => {
    const was = prod.frames ?? [];
    const said = Object.keys(moves).length && frames.length >= was.length ? (frames.some((f) => f.id.startsWith("lane-")) && !was.some((f) => f.id.startsWith("lane-")) ? "Tidied into frames" : "Moved a frame") : frames.length > was.length ? "Added a frame" : frames.length < was.length ? "Removed a frame" : "Changed a frame";
    commit({ ...prod, frames, nodes: prod.nodes.map((n) => (moves[n.id] ? { ...n, at: moves[n.id] } : n)) }, said, said === "Moved a frame" || said === "Changed a frame");
  };
  const link = (from: string, to: string) => commit({ ...prod, edges: [...prod.edges, { from, to }] }, `Linked “${labelOf(from)}” to “${labelOf(to)}”`);
  const unlink = (e: { from: string; to: string }) => commit({ ...prod, edges: prod.edges.filter((x) => !(x.from === e.from && x.to === e.to)) }, `Removed the link from “${labelOf(e.from)}” to “${labelOf(e.to)}”`);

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
    api.keepChange(ws.product, at).then(onReload, (e: Error) => {
      setKeeping(null);
      setError(e.message);
    });
  };
  const undoClaude = () => {
    if (!last) return;
    if (big && !sure) return setSure(true);
    setUndoing(true);
    api
      .undo(ws.product, last.at)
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
  const chips = (list: Asset[], indent = true) =>
    list.length > 0 && (
      <ul className={cn("space-y-1.5", indent && "mt-1.5 pl-3")}>
        {list.map((a) => (
          <li key={a.id}>
            <AssetChip asset={a} open={openAsset === a.id} untrue={untrue.has(a.id)} onOpen={() => showAsset(openAsset === a.id ? null : a.id)} />
          </li>
        ))}
      </ul>
    );
  const factList = (
    <ul className="space-y-1">
      {facts.map((f) => {
        const ok = f.status === "verified" && !writtenOnly(f);
        return (
          <li key={f.id} className="flex items-start gap-2 rounded-tile px-2.5 py-1.5 text-sm ring-1 ring-border">
            <span className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", ok ? "bg-success" : "bg-warning")} role="img" aria-label={ok ? "Proven by code" : "Waiting on you"} />
            <span className="min-w-0 text-foreground">{f.text}</span>
          </li>
        );
      })}
    </ul>
  );

  // ---------------------------------------------------------------- what a card shows when open

  const cardView = (c: Card) =>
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
    ) : (
      <>
        <StoryCard card={c} ws={ws} proofs={proofs.byNode.get(c.node.id) ?? []} lane={cardTag(c.node.kind)} selected={selection.includes(c.node.id)} onOpen={() => select([c.node.id])} />
        {chips(ws.assets.filter((a) => a.card === c.node.id))}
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
  const cardBody = (c: Card) => (ask: (instruction: string, asked?: string) => void, working: boolean) => {
    const n = c.node;
    if (n.kind === "note") return noteBody(n)(ask, working);
    const mine = proofs.byNode.get(n.id) ?? [];
    const edits: CardEdits = {
      rename: (label) => patch(n.id, { label }, `Renamed “${n.label}”`),
      setLink: (url) => {
        patch(n.id, url ? { url } : { url: undefined }, url ? `Linked “${n.label}” to its page` : `Took the link off “${n.label}”`);
        if (url) api.preview(url).then(onReload, (e: Error) => setError(`Saved the link, but couldn't reach the page: ${e.message}`));
      },
      checkLive: (url) => api.preview(url).then(onReload),
      addSaid: (quote, source) => api.addSaid(ws.product, n.id, quote, source).then(onReload),
      removeSaid: (id) => api.removeSaid(ws.product, id, n.id).then(onReload),
      describe: (notes) => patch(n.id, notes ? { notes } : { notes: undefined }, `Edited “${n.label}”`),
      setStatus: (status: NodeStatus) => patch(n.id, { status }, `Status of “${n.label}”`),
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
        copy={
          <section aria-label="Copy for this card" className="space-y-2">
            {chips(ws.assets.filter((a) => a.card === n.id), false)}
            <AddCopy kinds={ADD_KINDS} onAdd={(k) => startCopy(k, n.id)} />
          </section>
        }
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
      <h2 className="min-w-0 flex-1 truncate text-sm font-medium">{title}</h2>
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
          {head(current.node.kind === "note" ? "Note" : current.node.label, () => select([]))}
          <div className="space-y-6 px-4 pb-4">
            {current.node.kind !== "note" && <CardLook node={current.node} onChange={(change, said) => patch(current.node.id, change, said)} />}
            {cardBody(current)((i, asked) => void askAbout([current.node.id], i, asked ?? ""), busy)}
            {talk.length > 0 && (
              <section aria-label="Conversation" className="space-y-3 border-t border-border pt-4">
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
  const qAt = Math.min(qi, Math.max(0, queue.length - 1));
  const item = queue[qAt];
  // Which way the queue slides: forward when you go next or clear one, back when you go back.
  const [dir, setDir] = useState(1);
  const [qLen, setQLen] = useState(queue.length);
  if (queue.length !== qLen) {
    setQLen(queue.length);
    setDir(1);
  }
  const reduce = useReducedMotion();
  const slide = {
    enter: (d: number) => (reduce ? { opacity: 0 } : { opacity: 0, x: 28 * d }),
    center: { opacity: 1, x: 0 },
    exit: (d: number) => (reduce ? { opacity: 0 } : { opacity: 0, x: -28 * d }),
  };
  const gateActions = {
    bet: () => {
      setPop(null);
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-label="Who will pay"]')?.focus());
    },
    openAsset: (id: string) => {
      setPop(null);
      showAsset(id);
    },
    ask: (i: string, asked: string) => {
      void askAbout([], i, asked);
      setPop("talk");
    },
    ship: () => {
      void askAbout([], shipAsk(ws.unshipped.commits), "Write up what I shipped");
      setPop("talk");
    },
  };
  // The conversation the bar shows: about the product, or about several cards at once.
  const barScope = current || asset ? null : selection;
  const barTalk = barScope ? scopeOf(ws.requests, barScope) : [];
  const toggle = (p: Exclude<Pop, null>) => setPop((x) => (x === p ? null : p));
  // A lens dims every card it doesn't name.
  const lens = pop === "copy" ? new Set(ws.assets.flatMap((a) => (a.card ? [a.card] : []))) : pop === "facts" ? new Set([...proofs.byNode].filter(([, list]) => list.length > 0).map(([id]) => id)) : null;
  // A lens that names no card leaves the board alone.
  const dim = lens && lens.size > 0 ? lens : null;

  const commands: Command[] = [
    { id: "copy", label: "Copy", run: () => setPop("copy") },
    { id: "facts", label: "Facts", run: () => setPop("facts") },
    { id: "waiting", label: "Waiting on you", run: () => setPop("queue") },
    { id: "talk", label: "Conversation", run: () => setPop("talk") },
    { id: "note", label: "New note", keys: "N", run: () => canvas.current?.place("note") },
    { id: "tidy", label: "Tidy into frames", run: () => canvas.current?.tidy() },
    ...(selection.length ? [{ id: "frame", label: "Frame the selection", keys: "F", run: () => canvas.current?.frame() }] : []),
    { id: "fit", label: "Fit everything", keys: "⇧1", run: () => canvas.current?.fit() },
    ...(last ? [{ id: "undo-claude", label: "Undo Claude's last change", run: undoClaude }] : []),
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
          Claude {tally(last, ["added # cards", "changed # cards", "removed # cards"]).replace(/\b1 cards\b/g, "1 card") || "changed the board"}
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
    pop === "queue" ? (
      <Above
        key="queue"
        id="queue"
        title={queue.length ? `${qAt + 1} of ${queue.length}` : "Waiting on you"}
        onClose={() => setPop(null)}
        actions={
          queue.length > 1 && (
            <>
              <Tooltip label="Previous">
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  aria-label="Previous"
                  onClick={() => {
                    setDir(-1);
                    setQi((qAt + queue.length - 1) % queue.length);
                  }}
                >
                  <ChevronLeft />
                </Button>
              </Tooltip>
              <Tooltip label="Next">
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  aria-label="Next"
                  onClick={() => {
                    setDir(1);
                    setQi((qAt + 1) % queue.length);
                  }}
                >
                  <ChevronRight />
                </Button>
              </Tooltip>
            </>
          )
        }
      >
        <div className="relative">
          <AnimatePresence mode="popLayout" initial={false} custom={dir}>
            <motion.div key={item?.id ?? "clear"} custom={dir} variants={slide} initial="enter" animate="center" exit="exit" transition={{ type: "spring", stiffness: 480, damping: 40 }}>
              {item ? <Gate flat product={ws.product} items={[item]} bet={bet} onChanged={onReload} actions={gateActions} /> : <p className="py-2 text-base font-medium">All clear.</p>}
            </motion.div>
          </AnimatePresence>
        </div>
      </Above>
    ) : pop === "copy" ? (
      <Above key="copy" id="copy" title={`Copy · ${ws.assets.length}`} onClose={() => setPop(null)} actions={<AddCopy kinds={ADD_KINDS} onAdd={(k) => startCopy(k, null)} />}>
        {ws.assets.length ? chips(ws.assets, false) : <p className="text-sm text-muted-foreground">No copy yet.</p>}
      </Above>
    ) : pop === "facts" ? (
      <Above key="facts" id="facts" title={`Facts · ${facts.length}`} onClose={() => setPop(null)}>
        {facts.length ? factList : <p className="text-sm text-muted-foreground">No facts yet.</p>}
      </Above>
    ) : pop === "talk" && barScope ? (
      <Above key="talk" id="talk" title={barScope.length ? `About ${barScope.length} cards` : name} onClose={() => setPop(null)}>
        {barTalk.length ? <Conversation requests={barTalk} arch={prod} runner={ws.runner} onChanged={onReload} onError={setError} /> : <p className="text-sm text-muted-foreground">Ask anything below.</p>}
      </Above>
    ) : null;

  const bar = (tools: ReactNode) => (
    <Bar
      tools={tools}
      placeholder={placeholder}
      onAsk={onAsk}
      busy={busy}
      commands={commands}
      waiting={queue.length}
      queueOpen={pop === "queue"}
      onQueue={() => toggle("queue")}
      talk={barTalk.length}
      talkOpen={pop === "talk"}
      onTalk={() => toggle("talk")}
      extra={
        many.length > 0 && (
          <Tooltip label={`Delete ${many.length} cards`} keys="⌫">
            <Button size="sm" variant="ghost" className="h-8 rounded-tile text-destructive hover:text-destructive" onClick={() => removeMany(many.map((c) => c.node.id))}>
              Delete {many.length}
            </Button>
          </Tooltip>
        )
      }
      above={[errorLine, trail, popped].filter(Boolean)}
    />
  );

  // ---------------------------------------------------------------- keys

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (typing(e.target) || modalOpen()) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        // Your own edits first; then Claude's last change, if you haven't kept it.
        if (!step(!e.shiftKey) && !e.shiftKey && last && !settled) undoClaude();
      } else if (e.key === "/" && !e.metaKey && !e.ctrlKey) {
        document.getElementById(BAR_INPUT)?.focus();
      } else if (e.key === "Escape") {
        if (pop) setPop(null);
        else {
          select([]);
          setOpenAsset(null);
        }
      }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  });

  // ---------------------------------------------------------------- narrow screens: lists

  const laneFooter = (title: string) => {
    if (title === "Proof") return facts.length > 0 ? factList : null;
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
          <h2 className="px-1 text-sm font-medium text-foreground">{col.title}</h2>
          {col.groups.map((g, gi) => {
            const here = cards.filter((c) => c.node.kind === g.kind);
            if (gi > 0 && here.length === 0) return null;
            return (
              <div key={g.kind} className={cn("space-y-2", gi > 0 && "pt-3")}>
                {g.label && <h3 className="px-1 text-sm text-muted-foreground">{g.label}</h3>}
                {here.length > 0 && (
                  <ul className="space-y-2">
                    {here.map((c) => (
                      <li key={c.node.id}>{cardView(c)}</li>
                    ))}
                  </ul>
                )}
                <AddButton column={g.label ?? col.title} onAdd={() => add(g.kind)} />
              </div>
            );
          })}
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

  if (wide)
    return (
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* The top bar, after pen.dev: which product, which GTM, and the file it lives in. */}
        <header className="flex h-11 shrink-0 items-center gap-1.5 border-b border-border bg-background pr-3 pl-2">
          {switcher}
          <span className="text-sm text-border" aria-hidden="true">
            /
          </span>
          <span className="truncate text-sm font-medium text-foreground">{ws.pages.find((p) => p.id === ws.page)?.name ?? "Main"}</span>
          <Tooltip label="Where this GTM lives: one plain file in the repo, read by your coding agent">
            <span className="ml-1.5 flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 font-mono text-[11px] text-muted-foreground ring-1 ring-border">
              <span className="size-1.5 rounded-full bg-success" aria-hidden="true" />
              {ws.file}
            </span>
          </Tooltip>
        </header>
        <div className="flex min-h-0 min-w-0 flex-1">
          <aside aria-label="GTMs and layers" className="w-62 shrink-0 overflow-y-auto border-r border-border bg-background">
            <PagesList ws={ws} onChanged={() => {
              select([]);
              onReload();
            }} onError={setError} />
            <LayersList arch={prod} selected={selection} onSelect={select} />
          </aside>
          <main className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
            <div className="absolute inset-0">
              {empty ? (
                <div className="canvas-fill grid h-full place-items-center p-6">
                  <EmptyBoard product={ws.product} runner={ws.runner} requests={ws.requests} onReload={onReload} />
                </div>
              ) : (
                <FreeCanvas
                  handle={canvas}
                  fitKey={`${ws.product}/${ws.page}`}
                  focus={selected ? { id: selected } : null}
                  items={cards.map((c) => ({ id: c.node.id, label: c.node.label, kind: c.node.kind, at: c.node.at ?? [0, 0] }))}
                  edges={prod.edges}
                  selected={selection}
                  kinds={PLACEABLE}
                  renderCard={(id) => {
                    const c = cards.find((x) => x.node.id === id);
                    return c ? cardView(c) : null;
                  }}
                  onSelect={select}
                  onMove={moveTo}
                  onCreate={(kind, at) => add(kind, at)}
                  onDelete={removeMany}
                  onOpen={(id) => (prod.nodes.find((n) => n.id === id)?.kind === "note" ? setEditing(id) : select([id]))}
                  onLink={link}
                  onUnlink={unlink}
                  laneOf={laneSlot}
                  laneTitle={(col) => COLUMNS[col]?.title ?? "Notes"}
                  frames={prod.frames ?? []}
                  onFrames={setFrames}
                  open={null}
                  dim={dim}
                  bar={bar}
                />
              )}
            </div>
            {/* What this GTM is betting: words on the canvas, no frame. */}
            <div className="pointer-events-none absolute top-3 left-3 z-chrome max-w-[min(680px,calc(100%-2rem))]">
              <div className="pointer-events-auto inline-block max-w-full rounded-panel bg-background/85 px-3 py-1.5 shadow-card backdrop-blur-sm">
                <BetSentence key={ws.product} product={ws.product} bet={bet} onSaved={onReload} />
              </div>
            </div>
          </main>
          {editor && (
            <aside role="dialog" data-canvas-panel aria-label={editor.label} className="w-[360px] shrink-0 overflow-y-auto border-l border-border bg-background">
              {editor.content}
            </aside>
          )}
        </div>
        {undoDialog}
        <Toaster />
      </div>
    );

  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <main className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
        <section aria-label="Waiting on you" className="space-y-2 border-b border-border px-4 py-4">
          <Gate product={ws.product} items={queue} bet={bet} onChanged={onReload} actions={gateActions} />
        </section>
        <div className="border-b border-border px-4 py-3">
          <BetSentence key={ws.product} product={ws.product} bet={bet} onSaved={onReload} />
        </div>
        {(errorLine || trail) && (
          <div className="flex flex-col gap-2 px-4 pt-3">
            <AnimatePresence initial={false}>
              {errorLine}
              {trail}
            </AnimatePresence>
          </div>
        )}
        {empty ? <EmptyBoard product={ws.product} runner={ws.runner} requests={ws.requests} onReload={onReload} /> : lists}
      </main>
      <Sheet open={Boolean(current)} onOpenChange={(o) => !o && select([])} title={current ? (current.node.kind === "note" ? "Note" : current.node.label) : ""} className="max-w-md">
        {current && sheetThread(current)}
      </Sheet>
      <Sheet open={Boolean(asset) && !current} onOpenChange={(o) => !o && showAsset(null)} title={asset ? asset.title || KIND_LABEL[asset.kind] : ""} className="max-w-md">
        {asset && <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-3">{assetBody(asset)}</div>}
      </Sheet>
      {undoDialog}
      <Toaster />
    </div>
  );
}
