// Shipping a frame (docs/adr/0023, src/core/ship.ts). A frame's head offers Fork (with one value changed:
// the new frame's value is focused to type, no wizard) and Ship. Ship opens a drawer from the right that
// shows exactly what changes before anything does: what holds it, each with the way to deal with it; the
// values; each piece of copy drawn in its frame, before and after; what billing says against Stripe
// (read-only); and the file itself as a unified diff. Only the person's click here ships: Save to the file
// (Undo in the toast) or Open a pull request through their own gh.

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { countedFit, FRAME_SIZE } from "@core/cards.ts";
import { FRAME_SPECS } from "@core/distribution.ts";
import { diffHunks, shipChanges, type ShipCopyDiff, type ShipDiff, type ShipFileDiff, type ShipHold, type ShipHow } from "@core/ship.ts";
import { FRAME_VALUES, type BoardFrame, type FrameValue, type Offer, type Workspace } from "@core/types.ts";
import { ErrorState } from "@/components/patterns/ErrorState";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { Tooltip } from "@/components/ui/tooltip";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { FRAME_VIEW } from "../story/lens/frames";
import { GoingLive } from "./GoLive";
import { useRipple } from "../story/lens/ripple";

const VALUE_WORD: Record<FrameValue, string> = { promise: "promise", price: "price", offer: "offer" };
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

// ------------------------------------------------------------------ fork, ship and the drawer's state

// `onStep`: a fork landed; the page puts it on its undo stack (⌘Z and the toast's Undo take it back,
// copy included) and returns what the toast's Undo runs.
// `onFocusFrame`: bring the new frame into view and select it, once it is on the board.
export function useFrameShip(o: { ws: Workspace; offer: Offer | null; onReload: () => void; onError: (m: string) => void; onStep: (step: string, said: string) => () => void; onFocusFrame: (frame: string) => void }) {
  const { ws } = o;
  const [open, setOpen] = useState<string | null>(null);
  // A fork's value to type, right after it lands: the frame head focuses it.
  const [typing, setTyping] = useState<{ frame: string; id: FrameValue } | null>(null);
  const [busy, setBusy] = useState(false);
  const lines = o.offer ? { promise: o.offer.primaryPromise, price: o.offer.price, offer: o.offer.offer } : null;
  const fork = (frame: string, value: FrameValue | null = null) => {
    if (busy) return;
    setBusy(true);
    api
      .forkFrame(ws.product, frame, ws.rev, value ? { id: value, to: lines?.[value] ?? "" } : null)
      .then(
        (r) => {
          o.onReload();
          toast.show(r.said, { label: "Undo", run: o.onStep(r.fork.step, r.said) });
          o.onFocusFrame(r.fork.frame);
          if (value) setTyping({ frame: r.fork.frame, id: value });
        },
        (e: Error) => o.onError(e.message),
      )
      .finally(() => setBusy(false));
  };
  return { open, setOpen, typing, setTyping, fork, busy };
}
export type FrameShip = ReturnType<typeof useFrameShip>;

// ------------------------------------------------------------------ the frame's head

// Over a frame's top right, at screen size: the values it sets (a fork's one change, typed in place) and
// Fork and Ship. Quiet until the frame is hovered, unless the frame sets its own values.
export function FrameHead({ frame, scale, ship, onValue }: { frame: BoardFrame; scale: number; ship: FrameShip; onValue: (id: FrameValue, to: string) => void }) {
  const own = FRAME_VALUES.filter((k) => frame.values?.[k] !== undefined);
  const forked = own.length > 0 || Boolean(frame.of);
  // Its menu open, the head sits over every card, so the menu is never under one.
  const [menu, setMenu] = useState(false);
  return (
    <div role="group" aria-label={`Frame ${frame.label}: fork or ship`} className={cn("absolute right-0 bottom-full mb-1 flex origin-bottom-right items-center gap-1", menu ? "z-popover" : "z-raised")} style={{ transform: `scale(${scale})` }} onPointerDown={(e) => e.stopPropagation()}>
      {own.map((k) => (
        <ValueField key={k} id={k} value={frame.values?.[k] ?? ""} focus={ship.typing?.frame === frame.id && ship.typing.id === k} onFocused={() => ship.setTyping(null)} onSave={(to) => onValue(k, to)} />
      ))}
      <ForkMenu frame={frame} ship={ship} open={menu} setOpen={setMenu} />
      {/* Only a fork has something to ship: a plain frame reads the same as the board. */}
      {forked && (
        <Tooltip label="See what changes, then save it to the file or open a pull request">
          <Button size="sm" variant="outline" className="h-6 px-2.5 text-xs" onClick={() => ship.setOpen(frame.id)}>
            Ship
          </Button>
        </Tooltip>
      )}
    </div>
  );
}

// On a phone, where there's no canvas: a frame as a row, its card count, and the same Fork and Ship.
export function FrameRow({ frame, cards, ship, onValue }: { frame: BoardFrame; cards: number; ship: FrameShip; onValue: (id: FrameValue, to: string) => void }) {
  const own = FRAME_VALUES.filter((k) => frame.values?.[k] !== undefined);
  const forked = own.length > 0 || Boolean(frame.of);
  const [menu, setMenu] = useState(false);
  return (
    <div role="group" aria-label={`Frame ${frame.label}: fork or ship`} className="space-y-2 rounded-panel bg-background px-4 py-3 shadow-card ring-1 ring-border/60">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-foreground">{frame.label}</span>
          <span className="block text-xs text-muted-foreground tabular-nums">{plural(cards, "card")}</span>
        </span>
        <ForkMenu frame={frame} ship={ship} open={menu} setOpen={setMenu} />
        {forked && (
          <Button size="sm" variant="outline" className="h-8 px-3 text-xs" onClick={() => ship.setOpen(frame.id)}>
            Ship
          </Button>
        )}
      </div>
      {/* A fork's own value, typed here as it is over the frame on the board. */}
      {own.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {own.map((k) => (
            <ValueField key={k} id={k} value={frame.values?.[k] ?? ""} focus={ship.typing?.frame === frame.id && ship.typing.id === k} onFocused={() => ship.setTyping(null)} onSave={(to) => onValue(k, to)} />
          ))}
        </div>
      )}
    </div>
  );
}

function ValueField({ id, value, focus, onFocused, onSave }: { id: FrameValue; value: string; focus: boolean; onFocused: () => void; onSave: (to: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(value);
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    setDraft(value);
  }
  useEffect(() => {
    if (!focus) return;
    ref.current?.focus();
    ref.current?.select();
    onFocused();
  }, [focus, onFocused]);
  const save = () => {
    const to = draft.trim();
    if (to && to !== value) onSave(to);
    else setDraft(value);
  };
  return (
    <label className="flex h-6 items-center gap-1 rounded-full bg-background pr-1 pl-2 text-xs shadow-card ring-1 ring-border">
      <span className="text-muted-foreground">{`{${id}}`}</span>
      <input
        ref={ref}
        aria-label={`This frame's ${VALUE_WORD[id]}`}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            setDraft(value);
            requestAnimationFrame(() => ref.current?.blur());
          }
        }}
        style={{ width: `${Math.min(28, Math.max(6, draft.length + 1))}ch` }}
        className="h-5 min-w-0 rounded-[4px] bg-transparent px-0.5 text-foreground tabular-nums outline-none focus:bg-surface"
      />
    </label>
  );
}

function ForkMenu({ frame, ship, open, setOpen }: { frame: BoardFrame; ship: FrameShip; open: boolean; setOpen: (o: boolean) => void }) {
  return (
    <span className="relative">
      <Tooltip label="A copy of this frame beside it, to try a different promise, price or offer">
        <Button size="sm" variant="ghost" className="h-6 px-2 text-xs text-muted-foreground" aria-expanded={open} aria-haspopup="menu" disabled={ship.busy} onClick={() => setOpen(!open)}>
          Fork
        </Button>
      </Tooltip>
      {open && (
        <div role="menu" aria-label={`Fork ${frame.label}`} className="absolute top-full right-0 z-popover mt-1 w-60 rounded-tile bg-background p-1 shadow-float ring-1 ring-border" onKeyDown={(e) => e.key === "Escape" && setOpen(false)} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
          {[null, ...FRAME_VALUES].map((k) => (
            <button
              key={k ?? "same"}
              type="button"
              role="menuitem"
              autoFocus={k === null}
              onClick={() => {
                setOpen(false);
                ship.fork(frame.id, k);
              }}
              className="flex w-full rounded-item px-2 py-1.5 text-left text-sm text-foreground outline-none hover:bg-muted focus-visible:bg-muted"
            >
              {k ? `Fork with a different ${VALUE_WORD[k]}` : "Fork"}
            </button>
          ))}
        </div>
      )}
    </span>
  );
}

// ------------------------------------------------------------------ the drawer

type Deal = {
  // Jump to a card on the board, run the checks over the frame, open a piece of copy where it's approved.
  onCard: (card: string) => void;
  onCheck: (frame: string) => void;
  onCopy: (asset: string) => void;
};

function Part({ title, count, aside, children }: { title: string; count?: number; aside?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-2.5">
      <h3 className="flex items-baseline gap-2 text-sm text-muted-foreground">
        {title}
        {count !== undefined && <span className="text-xs tabular-nums">{count}</span>}
        {aside && <span className="ml-auto text-xs">{aside}</span>}
      </h3>
      {children}
    </section>
  );
}

const CHECK_WORD: Record<ShipHold["check"], string> = { approval: "Approval", stale: "Out of date", price: "Price against Stripe", proof: "Proof", drift: "Code changed", coherence: "Says two things", limit: "Over the limit", hygiene: "Craft", trail: "Unbacked number" };

function Holds({ diff, frame, copy, deal, onLook }: { diff: ShipDiff; frame: string; copy: ShipCopyDiff[]; deal: Deal; onLook: () => void }) {
  if (!diff.holds.length) return null;
  return (
    <Part title="Holding it" count={diff.holds.length}>
      <ul className="divide-y divide-border rounded-tile ring-1 ring-border">
        {diff.holds.map((h) => {
          const asset = copy.find((c) => c.card === h.card)?.asset;
          return (
            <li key={h.id} data-hold={h.check} className="flex items-start gap-2.5 px-3 py-2.5">
              <span aria-hidden="true" className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", h.check === "approval" || h.check === "stale" ? "bg-warning" : "bg-destructive")} />
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted-foreground">{CHECK_WORD[h.check]}</p>
                <p className="text-sm text-foreground">{h.says}</p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {h.check === "stale" ? (
                  <Button size="sm" variant="outline" className="h-7 px-2.5 text-xs" onClick={onLook}>
                    Look again
                  </Button>
                ) : h.check === "approval" && asset ? (
                  <Button size="sm" variant="outline" className="h-7 px-2.5 text-xs" onClick={() => deal.onCopy(asset)}>
                    Read and approve
                  </Button>
                ) : (
                  <Button size="sm" variant="ghost" className="h-7 px-2.5 text-xs" onClick={() => deal.onCheck(frame)}>
                    Check again
                  </Button>
                )}
                {h.card && (
                  <Button size="sm" variant="ghost" className="h-7 px-2.5 text-xs" onClick={() => deal.onCard(h.card ?? "")}>
                    Show
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </Part>
  );
}

function Values({ diff }: { diff: ShipDiff }) {
  if (!diff.values.length) return null;
  return (
    <Part title="Values" count={diff.values.length}>
      <ul className="divide-y divide-border rounded-tile ring-1 ring-border">
        {diff.values.map((v) => (
          <li key={v.id} data-value={v.id} className="grid grid-cols-[84px_1fr] items-baseline gap-2 px-3 py-2.5 text-sm">
            <span className="text-muted-foreground">{`{${v.id}}`}</span>
            <span className="min-w-0">
              <span className="text-muted-foreground line-through decoration-muted-foreground/50">{v.was || "(empty)"}</span>
              <span className="px-1.5 text-muted-foreground" aria-label="becomes">
                →
              </span>
              <span className="text-foreground">{v.now}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">The GTM takes these as its own. Every piece of copy that names them reads the new words.</p>
    </Part>
  );
}

const APPROVAL: Record<ShipCopyDiff["approval"], { word: string; dot: string }> = {
  approved: { word: "Stays approved", dot: "bg-success" },
  "needs-approval": { word: "Needs your approval", dot: "bg-warning" },
  lapses: { word: "Approval lapses until you read it again", dot: "bg-warning" },
};

function CopyDiff({ c, deal }: { c: ShipCopyDiff; deal: Deal }) {
  const r = useRipple();
  const Frame = FRAME_VIEW[c.frame];
  const same = c.was.title === c.now.title && c.was.body === c.now.body;
  const fresh = !c.was.title && !c.was.body;
  const a = APPROVAL[c.approval];
  return (
    <article aria-label={`Copy: ${c.now.title || c.asset}`} data-copy={c.asset} className="space-y-1.5">
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", a.dot)} />
        <span className="min-w-0 truncate">
          {FRAME_SPECS[c.frame].label} · {c.elsewhere && c.approval === "needs-approval" ? "Draft" : a.word}
          {same ? " · reads the same" : fresh ? " · new copy" : ""}
        </span>
        <button type="button" className="ml-auto shrink-0 rounded-item px-1 hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection focus-visible:outline-none" onClick={() => deal.onCard(c.card)}>
          Show
        </button>
      </div>
      <div className="max-w-full overflow-x-auto rounded-panel bg-background p-2.5 shadow-card ring-1 ring-border/60" style={{ width: FRAME_SIZE[c.frame][0] + 20 }}>
        <Frame shown={c.now} was={same || fresh ? null : c.was} brand={r.brand || "Your product"} handle={r.handle || "@you"} fit={countedFit(c.frame, c.now)} />
      </div>
    </article>
  );
}

function Copy({ diff, deal }: { diff: ShipDiff; deal: Deal }) {
  const mine = diff.copy.filter((c) => !c.elsewhere);
  const elsewhere = diff.copy.filter((c) => c.elsewhere);
  if (!diff.copy.length) return null;
  return (
    <Part title="Copy" count={mine.length}>
      <div className="space-y-4">
        {mine.map((c) => (
          <CopyDiff key={c.card} c={c} deal={deal} />
        ))}
      </div>
      {elsewhere.length > 0 && (
        <div className="space-y-3 pt-2">
          <p className="text-xs text-muted-foreground">Elsewhere on the board: {plural(elsewhere.length, "piece")} of copy name a value that changes, so their words change too.</p>
          {elsewhere.map((c) => (
            <CopyDiff key={c.card} c={c} deal={deal} />
          ))}
        </div>
      )}
    </Part>
  );
}

function Billing({ diff }: { diff: ShipDiff }) {
  if (!diff.billing.length) return null;
  return (
    <Part title="Billing" aside="Read-only: Tract never changes Stripe">
      <ul className="divide-y divide-border rounded-tile ring-1 ring-border">
        {diff.billing.map((b) => (
          <li key={`${b.fact}-${b.says}`} data-billing={b.matches ? "matches" : "differs"} className="space-y-1 px-3 py-2.5 text-sm">
            <p className="flex items-baseline gap-2">
              <span aria-hidden="true" className={cn("size-1.5 shrink-0 translate-y-[-1px] rounded-full", b.matches ? "bg-success" : b.fact ? "bg-destructive" : "bg-muted-foreground/40")} />
              <span className="min-w-0">
                {`{price}`} will say <span className="font-medium">{b.says || "(empty)"}</span>
                {b.fact ? (
                  b.stripe ? (
                    <>
                      ; Stripe charges <span className="font-medium">{b.stripe}</span>
                    </>
                  ) : (
                    "; Stripe hasn't been read for its price yet"
                  )
                ) : (
                  "; no Stripe price backs it"
                )}
              </span>
            </p>
            {b.fact && (
              <p className="pl-3.5 text-xs text-muted-foreground">
                Rests on the fact <span className="font-mono">{b.fact}</span>
                {b.price && (
                  <>
                    {" "}
                    · Stripe <span className="font-mono">{b.price}</span>
                  </>
                )}
                {!b.matches && ". Change the price in Stripe yourself, then confirm the fact again."}
              </p>
            )}
          </li>
        ))}
      </ul>
    </Part>
  );
}

function FileDiff({ f }: { f: ShipFileDiff }) {
  const hunks = diffHunks(f.before, f.after);
  const added = hunks.reduce((n, h) => n + h.lines.filter((l) => l.kind === "add").length, 0);
  const gone = hunks.reduce((n, h) => n + h.lines.filter((l) => l.kind === "del").length, 0);
  return (
    <details className="group overflow-hidden rounded-tile ring-1 ring-border" data-file={f.path}>
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm outline-none select-none hover:bg-muted focus-visible:bg-muted">
        <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground transition-transform duration-150 group-open:rotate-90" />
        <span className="min-w-0 flex-1 truncate font-mono text-xs text-foreground">{f.path}</span>
        <span className="shrink-0 text-xs tabular-nums">
          <span className="text-success">+{added}</span> <span className="text-destructive">−{gone}</span>
        </span>
      </summary>
      <div className="max-h-[28rem] overflow-auto border-t border-border bg-surface font-mono text-[11px] leading-[18px]">
        {!hunks.length && <p className="px-3 py-2 font-sans text-xs text-muted-foreground">No change to this file.</p>}
        {hunks.map((h) => (
          <div key={`${h.a}-${h.b}`}>
            <p className="bg-muted px-3 text-muted-foreground">{`@@ −${h.a},${h.na} +${h.b},${h.nb} @@`}</p>
            {h.lines.map((l, i) => (
              <div key={i} data-line={l.kind} className={cn("grid grid-cols-[2.5rem_2.5rem_1rem_1fr] whitespace-pre", l.kind === "add" ? "bg-success/10" : l.kind === "del" ? "bg-destructive/10" : "")}>
                <span className="pr-2 text-right text-muted-foreground/70 select-none">{l.a ?? ""}</span>
                <span className="pr-2 text-right text-muted-foreground/70 select-none">{l.b ?? ""}</span>
                <span className={cn("select-none", l.kind === "add" ? "text-success" : l.kind === "del" ? "text-destructive" : "text-muted-foreground/50")}>{l.kind === "add" ? "+" : l.kind === "del" ? "−" : " "}</span>
                <span className="pr-3 text-foreground">{l.text}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </details>
  );
}

function Files({ diff }: { diff: ShipDiff }) {
  return (
    <Part title="Files" count={diff.files.length} aside="The exact file as it will be written">
      <div className="space-y-2">
        {diff.files.map((f) => (
          <FileDiff key={f.path} f={f} />
        ))}
      </div>
    </Part>
  );
}

// Why the buttons wait, in a few words.
const heldWords = (d: ShipDiff): string | null => {
  if (!d.ready) return `${plural(d.holds.length, "thing")} ${d.holds.length === 1 ? "holds" : "hold"} it. Deal with ${d.holds.length === 1 ? "it" : "them"} above.`;
  if (!shipChanges(d)) return "Nothing to ship: this frame reads the same as the board.";
  return null;
};

// The drawer's body, given the diff: the gallery shows it with a fixture.
// `onFork`: fork this frame with one value changed, from the empty drawer's explanation.
// `forkOf`: the frame is a fork already, so what it needs is its new value, not another fork.
export function ShipBody({ diff, label, deal, onLook, onShip, onFork, forkOf = false, busy, note }: { diff: ShipDiff; label: string; deal: Deal; onLook: () => void; onShip: (how: ShipHow) => void; onFork?: (value: FrameValue) => void; forkOf?: boolean; busy: boolean; note: string | null }) {
  const why = heldWords(diff);
  // Nothing differs from the GTM: say what shipping is for and how to get something to ship, instead of
  // a +0 −0 file and two buttons that can't be pressed.
  if (diff.ready && !shipChanges(diff))
    return (
      <div className="space-y-4 px-5 pt-4 pb-6 text-sm">
        <p className="text-foreground">“{label}” reads the same as the rest of the board, so there's nothing to ship yet.</p>
        {forkOf && <p className="text-foreground">It's a fork: type its new value over the frame (on a phone, in its row under Frames), then ship it here.</p>}
        <p className="text-muted-foreground">Shipping a frame makes what it says the GTM's own: its promise, price or offer, and the copy in it. You save it to the .tract file, or open a pull request to merge it. Nothing reaches a buyer.</p>
        {!forkOf && <p className="text-muted-foreground">To have something to ship, fork this frame with one value changed, then edit the fork:</p>}
        {onFork && !forkOf && (
          <div className="flex flex-wrap gap-2">
            {FRAME_VALUES.map((k) => (
              <Button key={k} size="sm" variant="outline" disabled={busy} onClick={() => onFork(k)}>
                Fork with a different {VALUE_WORD[k]}
              </Button>
            ))}
          </div>
        )}
      </div>
    );
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 pt-4 pb-6">
        <p className="text-xs text-muted-foreground">
          What shipping “{label}” changes in the file. Nothing changes until you choose below.
        </p>
        {note && (
          <p role="status" className="text-sm text-warning">
            {note}
          </p>
        )}
        <Holds diff={diff} frame={diff.frame} copy={diff.copy} deal={deal} onLook={onLook} />
        <Values diff={diff} />
        <Copy diff={diff} deal={deal} />
        <Billing diff={diff} />
        <Files diff={diff} />
      </div>
      <footer className="flex flex-wrap items-center gap-2 border-t border-border px-5 py-3">
        <p className="min-w-0 basis-full text-xs text-muted-foreground sm:flex-1 sm:basis-auto">{why ?? "Ready. Save to the file writes the .tract file now; a pull request writes it on a branch for you to merge. Nothing reaches a buyer."}</p>
        <Tooltip label={why ?? "A branch with this file, through your own gh. Merging it is your yes."} disabled={busy}>
          <span>
            <Button size="sm" variant="outline" disabled={busy || why !== null} onClick={() => onShip("pr")}>
              Open a pull request
            </Button>
          </span>
        </Tooltip>
        <Tooltip label={why ?? "Write it into the .tract file now. Undo is in the toast."} disabled={busy}>
          <span>
            <Button size="sm" disabled={busy || why !== null} onClick={() => onShip("apply")}>
              Save to the file
            </Button>
          </span>
        </Tooltip>
      </footer>
    </div>
  );
}

// The drawer, reading the dry run when it opens and again whenever the file changes.
export function ShipDrawer({ ws, ship, onReload, onError, ...deal }: { ws: Workspace; ship: FrameShip; onReload: () => void; onError: (m: string) => void } & Deal) {
  const frame = (ws.architecture.frames ?? []).find((f) => f.id === ship.open) ?? null;
  const qc = useQueryClient();
  // The revision the person's looking from: the board's, or the newer one "Look again" took up.
  const [look, setLook] = useState<{ rev: string; base: string } | null>(null);
  const base = look && look.rev === ws.rev ? look.base : ws.rev;
  const key = ["ship-diff", ws.product, ship.open, base];
  const q = useQuery({ queryKey: key, queryFn: () => api.shipDiff(ws.product, ship.open ?? "", base), enabled: frame !== null });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  // Shipped: the drawer turns into going live (GoLive.tsx), each piece with where it goes and its link.
  const [shipped, setShipped] = useState<{ frame: string; how: ShipHow; live: string[] } | null>(null);
  const close = () => {
    ship.setOpen(null);
    setNote(null);
    setShipped(null);
  };
  const away = (f: (x: string) => void) => (x: string) => {
    close();
    f(x);
  };
  const go = (how: ShipHow) => {
    const d = q.data;
    if (!d || !frame) return;
    setBusy(true);
    api
      .ship(ws.product, frame.id, d.base, how, d.holds.map((h) => h.id))
      .then(
        ({ result: r }) => {
          if (!r.ok) {
            // Something changed since the person looked: show what's true now instead.
            qc.setQueryData(key, r.diff);
            setNote(r.reason === "held" ? "Something still holds it." : "Something changed since you looked. This is the diff now.");
            return;
          }
          setNote(null);
          setShipped({ frame: frame.id, how: r.how, live: r.live });
          onReload();
          if (r.how === "pr" && r.pr) {
            const url = r.pr;
            toast.show(`Opened a pull request for “${frame.label}”`, { label: "Open it", run: () => window.open(url, "_blank", "noopener") });
          } else if (r.step) {
            const step = r.step;
            toast.show(`Saved “${frame.label}” to the file`, {
              label: "Undo",
              run: () =>
                void api.undoShip(ws.product, frame.id, step).then(
                  (u) => (onReload(), toast.show(u.said)),
                  (e: Error) => onError(e.message),
                ),
            });
          }
        },
        (e: Error) => onError(e.message),
      )
      .finally(() => setBusy(false));
  };
  return (
    <Sheet open={frame !== null} onOpenChange={(o) => !o && close()} title={frame ? (shipped?.frame === frame.id ? `Put “${frame.label}” out` : `Ship “${frame.label}”`) : "Ship"} className="max-w-2xl">
      {frame && shipped?.frame === frame.id ? (
        <div className="space-y-4 overflow-y-auto p-5">
          <p className="text-sm text-muted-foreground">{shipped.how === "pr" ? "The pull request is open. Each piece goes live by itself when it merges; use these links wherever it goes out." : "Saved to the file. Put each piece out with its link, then say it's live."}</p>
          <GoingLive ws={ws} assets={shipped.live} onReload={onReload} solid />
        </div>
      ) : q.data && frame ? (
        <ShipBody diff={q.data} label={frame.label} forkOf={Boolean(frame.of) || FRAME_VALUES.some((k) => frame.values?.[k] !== undefined)} onFork={(k) => {
            const id = frame.id;
            close();
            ship.fork(id, k);
          }} deal={{ onCard: away(deal.onCard), onCheck: away(deal.onCheck), onCopy: away(deal.onCopy) }} onLook={() => {
            setNote(null);
            if (q.data && q.data.base !== base) setLook({ rev: ws.rev, base: q.data.base });
            else void q.refetch();
          }} onShip={go} busy={busy} note={note} />
      ) : q.error ? (
        <div className="p-5">
          <ErrorState message={q.error instanceof Error ? q.error.message : "Couldn't read what shipping would change."} onRetry={() => void q.refetch()} />
        </div>
      ) : (
        <div className="space-y-3 p-5">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      )}
    </Sheet>
  );
}
