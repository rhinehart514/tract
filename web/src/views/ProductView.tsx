// A product, laid out like a design tool. From 1024px: the top bar (which product, the open GTM
// and its bet, Claude at work, the checks, ⌘K, the file), the left panel (the GTMs, then what
// waits on you as one ranked list), the canvas (FreeCanvas, with Claude's change and any error
// on a line above the tools), and the right panel: the inspector for what's selected (or the
// GTM's bet) with the conversation and the ask box, and the Activity tab, the one history.
// Below 1024px it stacks: GTM chips, what waits on you, the bet, the lanes as lists; a card or
// copy opens as a sheet. ⌘Z undoes your last edit, then Claude's change.

import { Search } from "lucide-react";
import { useMemo, useRef, useState, type ReactNode } from "react";
import type { Architecture, AssetKind, GtmCheck, Offer, Workspace } from "@core/types.ts";
import { daysTo, dueWords } from "@/components/patterns/Bet";
import type { CanvasHandle } from "@/components/signature/FreeCanvas";
import { ConfirmDialog } from "@/components/ui/alert-dialog";
import { Toaster } from "@/components/ui/toast";
import { Tooltip } from "@/components/ui/tooltip";
import { modalOpen, modded, typing, useKeys } from "@/hooks/useKeys";
import { useMedia } from "@/hooks/useMedia";
import { api } from "@/lib/api";
import { cn, freeId, messageOf, plural } from "@/lib/utils";
import { ActivityPanel, ChecksPill, useNotify } from "./board/Activity";
import { CommandPalette } from "./board/CommandPalette";
import { GtmList } from "./board/GtmList";
import { EmptyBoard, type Starter } from "./board/parts";
import { ASK_BOX } from "./Conversation";
import { Gate, type GateActions } from "./Gate";
import { Board, Notices } from "./product/Board";
import { cardOf, NONE, tally, useAgentChange, useBoard, type Sel } from "./product/hooks";
import { Inspector, titleOf, type Ctx } from "./product/Inspector";
import { paletteItems, type Verbs } from "./product/palette";
import { Phone } from "./product/Phone";
import { placeClaims, shipAsk } from "./story/plain";

type Props = {
  ws: Workspace;
  offer: Offer | null;
  // The card in the address, and telling the address which card is open.
  selected: string | null;
  onSelect: (id: string | null) => void;
  // The edited board, and the board it was made on.
  onChange: (a: Architecture, base: Architecture) => Promise<void>;
  // The board's own trouble (a refused save, a .tract file that won't load).
  wsError: string | null;
  onReload: () => void;
  onTools: () => void;
  onStart: () => void;
  // Which product, as a menu: top left on wide screens.
  switcher: ReactNode;
};

type Tab = "inspect" | "activity";
type Overlay = "none" | "palette";

const focusLater = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.focus());

// This view's errors, and the board's own (a refused save, a file that won't load). The board
// error you dismissed stays hidden until it clears; the same one coming back after that shows again.
function useErrors(wsError: string | null) {
  const [error, setError] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  if (dismissed !== null && wsError === null) setDismissed(null);
  return {
    setError,
    shownError: error ?? (wsError === dismissed ? null : wsError),
    dismiss: () => {
      setError(null);
      setDismissed(wsError);
    },
  };
}

function useProduct(p: Props) {
  const { ws } = p;
  const canvas = useRef<CanvasHandle>(null);
  const [tab, setTab] = useState<Tab>("inspect");
  const [overlay, setOverlay] = useState<Overlay>("none");
  const { setError, shownError, dismiss } = useErrors(p.wsError);
  const [asking, setAsking] = useState(false);
  // What's selected. A card named in the address (a link, Back) wins; another product clears it.
  const [sel, setSel] = useState<Sel>(p.selected ? { kind: "cards", ids: [p.selected] } : NONE);
  const [seen, setSeen] = useState({ selected: p.selected, product: ws.product });
  if (seen.selected !== p.selected || seen.product !== ws.product) {
    setSeen({ selected: p.selected, product: ws.product });
    if (p.selected !== cardOf(sel)) setSel(p.selected ? { kind: "cards", ids: [p.selected] } : NONE);
  }
  const select = (s: Sel) => {
    setSel(s);
    setTab("inspect");
    p.onSelect(cardOf(s));
  };
  const reload = p.onReload;
  const board = useBoard(ws.architecture, p.onChange);
  const agent = useAgentChange(ws, reload, setError);
  const notify = useNotify(ws);
  const claims = p.offer?.claims;
  const proofs = useMemo(() => placeClaims(claims ?? [], ws.architecture.nodes), [claims, ws.architecture.nodes]);
  const ask = (cards: string[], instruction: string, asked: string) => {
    notify();
    setAsking(true);
    return api
      .request(ws.product, cards, instruction, asked)
      .then(reload, (e: unknown) => setError(messageOf(e)))
      .finally(() => setAsking(false));
  };
  const startCopy = (kind: AssetKind, card: string | null) => {
    const id = freeId(`${kind}${card ? `-${card}` : ""}`.slice(0, 50), new Set(ws.assets.map((a) => a.id)));
    api.saveAsset(ws.product, id, { kind, card, body: "" }).then(() => {
      reload();
      select({ kind: "copy", id });
    }, (e: unknown) => setError(messageOf(e)));
  };
  const c: Ctx = {
    ws,
    offer: p.offer,
    bet: ws.bet ?? p.offer?.bet ?? null,
    gtm: ws.pages.find((x) => x.id === ws.page)?.name ?? "Main",
    proofs,
    board,
    agent,
    sel,
    select,
    ask,
    busy: asking || ws.requests.some((r) => r.status === "running"),
    untrue: new Set(ws.waiting.flatMap((t) => (t.kind === "alert" && t.ref?.asset ? [t.ref.asset] : []))),
    startCopy,
    reload,
    fail: setError,
    onTools: p.onTools,
    canvas,
  };
  const focusAsk = () => {
    setTab("inspect");
    focusLater(ASK_BOX);
  };
  // The bet lives in the inspector with nothing selected: its card, or the sentence to write it.
  const focusBet = () => {
    select(NONE);
    requestAnimationFrame(() => (document.getElementById("bet-card") ?? document.querySelector<HTMLElement>('[aria-label="Who will pay"]'))?.focus());
  };
  const verbs: Verbs = { activity: () => setTab("activity"), ask: focusAsk, bet: focusBet, settings: p.onTools, start: p.onStart };
  const gate: GateActions = { bet: focusBet, openAsset: (id) => select({ kind: "copy", id }), ask: (i, asked) => void ask([], i, asked), ship: () => void ask([], shipAsk(ws.unshipped.commits), "Write up what I shipped"), showCard: (id) => select({ kind: "cards", ids: [id] }) };
  return { c, tab, setTab, overlay, setOverlay, verbs, gate, shownError, dismiss };
}

type X = ReturnType<typeof useProduct>;

export function ProductView(p: Props) {
  const wide = useMedia("(min-width: 1024px)");
  const x = useProduct(p);
  useProductKeys(x, wide);
  return (
    <>
      {wide ? <Wide x={x} switcher={p.switcher} /> : <Phone c={x.c} gate={x.gate} notices={<Notices c={x.c} error={x.shownError} onDismiss={x.dismiss} />} />}
      <ConfirmDialog open={x.c.agent.sure} onOpenChange={x.c.agent.setSure} title={`Undo all ${x.c.agent.size} of ${x.c.agent.who}'s changes?`} description={`This takes back everything in its last change${x.c.agent.open ? `: ${tally(x.c.agent.open)}` : ""}. Your own cards stay.`} confirm={`Undo all ${x.c.agent.size}`} busy={x.c.agent.undoing} onConfirm={() => x.c.agent.undo(true)} />
      <Toaster />
    </>
  );
}

// "mod+shift+z", "tab", "a": a key as the page's keys are named; "" for ones it never takes.
const keyName = (e: KeyboardEvent): string => {
  const mod = e.metaKey || e.ctrlKey;
  if ((!mod && modded(e)) || (e.shiftKey && !mod && e.key === "Tab")) return "";
  return `${mod ? "mod+" : ""}${mod && e.shiftKey ? "shift+" : ""}${e.key.toLowerCase()}`;
};

// While typing, a dialog or ⌘K is open, or the bet card has focus (its own K, T, X), the page's keys stand down.
const standsDown = (e: KeyboardEvent, overlay: Overlay): boolean => {
  // ⌘K fading out still holds the focus for a moment: that isn't typing.
  const closing = overlay !== "palette" && e.target instanceof HTMLElement && e.target.closest("[data-palette]");
  if ((typing(e.target) && !closing) || modalOpen() || overlay === "palette") return true;
  return Boolean(document.activeElement?.closest("#bet-card")) && !e.metaKey && !e.ctrlKey && e.key !== "Escape";
};

// The page's keys. ⌘K and the dialogs keep their own; with the bet card focused, its keys win.
function useProductKeys(x: X, wide: boolean) {
  const { c } = x;
  const keys: Record<string, (() => void) | undefined> = {
    // Your own edits first; then Claude's change, if you haven't kept it.
    "mod+z": () => {
      if (!c.board.step(true)) c.agent.undo();
    },
    "mod+shift+z": () => c.board.step(false),
    "mod+k": wide ? () => x.setOverlay("palette") : undefined,
    // Tab or K keeps Claude's change (its ghost cards go solid); U undoes it.
    tab: c.agent.open && wide ? c.agent.keep : undefined,
    k: c.agent.open && wide ? c.agent.keep : undefined,
    u: c.agent.open && wide ? () => c.agent.undo() : undefined,
    a: wide ? x.verbs.ask : undefined,
    b: wide ? x.verbs.bet : undefined,
    escape: c.sel.kind === "none" ? undefined : () => c.select(NONE),
  };
  useKeys(
    (e) => {
      const run = standsDown(e, x.overlay) ? undefined : keys[keyName(e)];
      if (!run) return;
      e.preventDefault();
      run();
    },
    // Capture: a dialog still fading out (⌘K just ran a command) stops Escape before it bubbles.
    { capture: true },
  );
}

function TopBar({ x, switcher }: { x: X; switcher: ReactNode }) {
  const { ws, bet } = x.c;
  const page = ws.pages.find((p) => p.id === ws.page);
  const running = ws.requests.find((r) => r.status === "running");
  const sub = [bet?.says, page?.bet?.of ? `${page.bet.n ?? 0} of ${page.bet.of}` : "", dueWords(daysTo(bet?.test?.by ?? ""))].filter(Boolean).join(" · ");
  return (
    <header className="flex h-12 shrink-0 items-center gap-1.5 border-b border-border bg-background pr-3 pl-2">
      {switcher}
      <span className="text-sm text-border" aria-hidden="true">
        /
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate text-sm font-medium text-foreground">{x.c.gtm}</span>
        {sub && <span className="block max-w-[60ch] truncate text-[11px] text-muted-foreground">{sub}</span>}
      </span>
      {running && (
        <button type="button" onClick={() => x.c.select({ kind: "cards", ids: running.selection })} className="flex h-7 items-center gap-2 rounded-full bg-muted px-3 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-selection">
          <span className="size-1.5 animate-pulse rounded-full bg-selection" aria-hidden="true" />
          Claude is working{running.selection.length ? ` on ${plural(running.selection.length, "card")}` : ""}
        </button>
      )}
      <ChecksPill checks={ws.checks} onClick={() => x.setTab("activity")} />
      <button type="button" onClick={() => x.setOverlay("palette")} className="flex h-7 items-center gap-2 rounded-full px-2.5 text-xs text-muted-foreground ring-1 ring-border outline-none hover:text-foreground focus-visible:ring-selection">
        <Search className="size-3.5" aria-hidden="true" /> Find <kbd className="font-sans">⌘K</kbd>
      </button>
      <Tooltip label="Where this GTM lives: one plain file in the repo, read by your coding agent">
        <span className="flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 font-mono text-[11px] text-muted-foreground ring-1 ring-border">
          <span className="size-1.5 rounded-full bg-success" aria-hidden="true" />
          {ws.file}
        </span>
      </Tooltip>
    </header>
  );
}

function Wide({ x, switcher }: { x: X; switcher: ReactNode }) {
  const { c } = x;
  const empty = c.ws.architecture.nodes.length === 0;
  const addStarter = (st: Starter) => c.select({ kind: "edit", id: c.board.add(st.kind, st.at, st.label) });
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <TopBar x={x} switcher={switcher} />
      <div className="flex min-h-0 min-w-0 flex-1">
        <aside aria-label="GTMs and what waits on you" className="w-64 shrink-0 overflow-y-auto border-r border-border bg-background">
          <GtmList
            ws={c.ws}
            onChanged={() => {
              c.select(NONE);
              c.reload();
            }}
            onError={c.fail}
          />
          <section aria-label="Waiting on you" className="border-t border-border px-2 pt-2 pb-3">
            <h2 className="flex h-8 items-center pl-2 text-xs font-medium text-muted-foreground">Waiting on you{c.ws.waiting.length ? ` · ${c.ws.waiting.length}` : ""}</h2>
            <Gate product={c.ws.product} items={c.ws.waiting} actions={x.gate} onChanged={c.reload} />
          </section>
        </aside>
        <main className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
          {empty ? (
            <div className="canvas-fill grid h-full place-items-center p-6">
              <EmptyBoard product={c.ws.product} runner={c.ws.runner} requests={c.ws.requests} onReload={c.reload} onAdd={addStarter} />
            </div>
          ) : (
            <Board c={c} notices={<Notices c={c} error={x.shownError} onDismiss={x.dismiss} />} />
          )}
        </main>
        <RightPanel x={x} />
      </div>
      <CommandPalette open={x.overlay === "palette"} onOpenChange={(o) => x.setOverlay(o ? "palette" : "none")} items={paletteItems(c, x.verbs)} />
    </div>
  );
}

function RightPanel({ x }: { x: X }) {
  const { c } = x;
  const title = titleOf(c);
  const runs = c.ws.runs.filter((r) => !r.settled && r.changes.length).length;
  const tabs: [Tab, string][] = [
    ["inspect", title.tab],
    ["activity", runs ? `Activity · ${runs}` : "Activity"],
  ];
  const feed = {
    card: (ids: string[]) => {
      const here = ids.filter((id) => c.ws.architecture.nodes.some((n) => n.id === id));
      if (here[0]) c.canvas.current?.focus(here[0]);
      if (here.length) c.select({ kind: "cards", ids: here });
    },
    keepRun: (run: string) => void api.keepRun(c.ws.product, run).then(c.reload, (e: unknown) => c.fail(messageOf(e))),
    undoRun: (run: string) => void api.undoRun(c.ws.product, run).then(c.reload, (e: unknown) => c.fail(messageOf(e))),
    saveCheckpoint: (name: string) => void api.saveCheckpoint(c.ws.product, name).then(c.reload, (e: unknown) => c.fail(messageOf(e))),
    restoreCheckpoint: (id: number) => void api.restoreCheckpoint(c.ws.product, id).then(c.reload, (e: unknown) => c.fail(messageOf(e))),
    openCheck: (k: GtmCheck) => {
      if (k.asset) c.select({ kind: "copy", id: k.asset });
      else if (k.card) x.gate.showCard(k.card);
    },
    fix: c.ws.runner ? (reds: GtmCheck[]) => void c.ask([...new Set(reds.flatMap((k) => (k.card ? [k.card] : [])))], `Fix these red checks on the GTM, then call get_checks to confirm they pass. Say which you couldn't fix and why.\n${reds.map((k) => `- ${k.title}. ${k.detail}`).join("\n")}`, `Fix the ${plural(reds.length, "red check")}`) : null,
    fail: c.fail,
  };
  return (
    <aside aria-label={x.tab === "activity" ? "Activity" : title.name} role="dialog" data-canvas-panel className="flex w-[320px] shrink-0 flex-col border-l border-border bg-background 2xl:w-[360px]">
      <div role="tablist" aria-label="Right panel" className="flex shrink-0 items-center gap-5 border-b border-border px-4">
        {tabs.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={x.tab === id} onClick={() => x.setTab(id)} className={cn("relative h-11 text-[13px] outline-none focus-visible:text-foreground", x.tab === id ? "font-medium text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-foreground" : "text-muted-foreground hover:text-foreground")}>
            {label}
          </button>
        ))}
      </div>
      {x.tab === "activity" ? <ActivityPanel ws={c.ws} busy={c.agent.undoing} on={feed} /> : <Inspector c={c} />}
    </aside>
  );
}


