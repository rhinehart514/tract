// A product's home: a canvas of its real things (docs/architecture.md, step 9; the design is
// docs/explorations/ux/real-things.md, frames 1 and 2). The bet runs across the top as a line toward
// its target; below it, the audiences in their own words, the product's own pages with every sentence
// that states a fact listed under the page with its proof, the copy waiting on you as the real draft,
// and the rivals at the edge with what changed on their pages. Pages show as pictures for looking;
// proof attaches to the page's text from its latest snapshot.
//
// Selecting a sentence opens its proof beside the page: where it's said, what proves it and when, and
// your one action (It's true, fix the wording, drop it). Claude's new words for a fact, and its
// suggested edits to copy, show in place as tracked changes with keep and undo; approving and sending
// stay where they were. What's selected is what Claude's ask box is about.

import { localDay } from "@core/dates.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Quote as QuoteIcon } from "lucide-react";
import { useMemo, useState, type ReactNode, type Ref } from "react";
import { perOf, startOf, targetOf } from "@core/bet.ts";
import { claimsUsed } from "@core/claimtext.ts";
import { diffLines } from "@core/diff.ts";
import { areaOf } from "@core/shapes.ts";
import { proofOf, type Proof, type ThingPage, type ThingRival, type Things } from "@core/things.ts";
import type { Asset, Claim, Offer, Workspace } from "@core/types.ts";
import { BetLine, daysTo } from "@/components/patterns/Bet";
import { typing } from "@/components/patterns/FloatPanel";
import { FreeCanvas, type CanvasHandle } from "@/components/signature/FreeCanvas";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { Tooltip } from "@/components/ui/tooltip";
import { useKeys } from "@/hooks/useKeys";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";
import { cn, plural } from "@/lib/utils";
import { AREA_BG } from "../story/StoryCard";

// Ids on this canvas that aren't board cards.
export const claimRef = (id: string) => `claim:${id}`;
export const assetRef = (id: string) => `asset:${id}`;
const SAID = "thing:said";
const UNADDRESSED = "thing:unaddressed";

// Widths, and where each column starts, before you move anything.
const W = { audience: 240, page: 300, page2: 300, copy: 260, rival: 240 } as const;
const X = { audience: 0, page: 270, page2: 600, rival: 930 } as const;

// A name in a few words: what's before a bracket or a colon.
const shortName = (name: string) => name.split(/\s*[(:–—]\s*/)[0]?.trim() || name;
const day = (iso: string) => new Date(iso.length > 10 ? iso : `${iso}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const where = (url: string) => {
  try {
    const u = new URL(url);
    return `${u.host.replace(/^www\./, "")}${u.pathname === "/" ? "" : u.pathname}`;
  } catch {
    return url;
  }
};

// Claude's edit in place, word by word: struck words go, words in the selection blue come in.
export function Tracked({ from, to, className }: { from: string; to: string; className?: string }) {
  const parts = diffLines(from.trim().split(/\s+/).join("\n"), to.trim().split(/\s+/).join("\n")).lines;
  const runs: { op: string; text: string }[] = [];
  for (const p of parts) {
    const last = runs.at(-1);
    if (last && last.op === p.op) last.text += ` ${p.text}`;
    else runs.push({ op: p.op, text: p.text });
  }
  return (
    <span className={className}>
      {runs.map((r, i) => (
        <span key={i}>
          {i > 0 && " "}
          {r.op === "del" ? <del className="text-muted-foreground decoration-muted-foreground/70">{r.text}</del> : r.op === "add" ? <ins className="text-selection no-underline">{r.text}</ins> : r.text}
        </span>
      ))}
    </span>
  );
}

const RULE: Record<Proof["state"], string> = {
  code: "border-success",
  page: "border-success",
  docs: "border-warning",
  stale: "border-warning",
  removed: "border-destructive",
  unchecked: "border-border",
  none: "border-border",
};
const DOT: Record<Proof["state"], string> = {
  code: "bg-success",
  page: "bg-success",
  docs: "bg-warning",
  stale: "bg-warning",
  removed: "bg-destructive",
  unchecked: "bg-muted-foreground/50",
  none: "bg-muted-foreground/50",
};
const TONE: Record<Proof["state"], string> = {
  code: "text-muted-foreground",
  page: "text-muted-foreground",
  docs: "text-warning",
  stale: "text-warning",
  removed: "text-destructive",
  unchecked: "text-muted-foreground",
  none: "text-muted-foreground",
};

// The proof under a sentence: where, what it said, and its state.
export function ProofLine({ claim, compact = false }: { claim: Claim; compact?: boolean }) {
  const p = proofOf(claim);
  const quote = p.state === "code" || p.state === "page" ? (claim.confirmedExcerpt ?? claim.currentExcerpt) : null;
  // A fact proven and unchanged since it was confirmed says so.
  const steady = p.confirmed && (p.state === "code" || p.state === "page") && claim.confirmedExcerpt && claim.currentExcerpt === claim.confirmedExcerpt;
  return (
    <div className={cn("mt-1.5 border-l-2 pl-3", RULE[p.state])}>
      {p.where && <p className="truncate font-mono text-xs text-muted-foreground">{p.where}</p>}
      {quote && !compact && <p className="line-clamp-2 text-xs text-muted-foreground">“{quote}”</p>}
      <p className={cn("flex items-center gap-1.5 text-xs", TONE[p.state])}>
        <span className={cn("size-1.5 shrink-0 rounded-full", DOT[p.state])} aria-hidden="true" />
        {p.says}
        {steady ? " · unchanged since" : ""}
      </p>
    </div>
  );
}

// A thing's caption, above its card: what it is and where.
function Caption({ children }: { children: ReactNode }) {
  return <p className="mb-2 truncate px-1 text-sm text-muted-foreground">{children}</p>;
}

function Panel({ on, className, children }: { on: boolean; className?: string; children: ReactNode }) {
  return <div className={cn("overflow-hidden rounded-panel bg-background shadow-card", on ? "ring-2 ring-selection" : "ring-1 ring-border/60", className)}>{children}</div>;
}

// The page as it looks: its picture when Tract has one, else its link preview, saying why.
function PagePicture({ shot, preview, note, error, compact = false }: { shot: ThingPage["shot"]; preview: { title: string; description: string; image: string | null } | null; note: string | null; error: string | null; compact?: boolean }) {
  if (shot) return <img src={api.shotUrl(shot.id)} alt="" width={shot.width} height={shot.height} draggable={false} className={cn("block w-full border-b border-border object-cover object-top", compact ? "aspect-[16/9]" : "aspect-[16/10]")} />;
  // On a widget: the picture or nothing but a quiet tile; the words wait in the detail.
  if (compact) return preview?.image ? <img src={preview.image} alt="" draggable={false} className="block aspect-[16/9] w-full border-b border-border object-cover" /> : <div className="aspect-[16/9] w-full border-b border-border bg-surface" aria-hidden="true" />;
  return (
    <div className="border-b border-border bg-surface">
      {preview?.image && <img src={preview.image} alt="" draggable={false} className="block aspect-[1.91/1] w-full object-cover" />}
      <div className="space-y-1 px-5 py-3">
        {preview?.title && <p className="line-clamp-1 text-sm font-medium text-foreground">{preview.title}</p>}
        {preview?.description && <p className="line-clamp-2 text-xs text-muted-foreground">{preview.description}</p>}
        <p className="text-xs text-muted-foreground">{error ? `Couldn't read the page: ${error}` : (note ?? "No picture of this page yet.")}</p>
      </div>
    </div>
  );
}

export function RealThings({
  ws,
  offer,
  selection,
  onSelect,
  onOpenInbox,
  onOpenAsset,
  onOpenCard,
  onAsk,
  onMap,
  onError,
  onReload,
  handle,
  bar,
  selectionBar,
}: {
  ws: Workspace;
  offer: Offer | null;
  selection: string[];
  onSelect: (ids: string[]) => void;
  onOpenInbox: (id: string) => void;
  onOpenAsset: (id: string) => void;
  onOpenCard: (id: string) => void;
  onAsk: (ids: string[], instruction: string, asked: string) => Promise<unknown>;
  onMap: () => void;
  onError: (m: string) => void;
  onReload: () => void;
  handle?: Ref<CanvasHandle>;
  bar: (tools: ReactNode) => ReactNode;
  selectionBar?: (ids: string[]) => ReactNode;
}) {
  const qc = useQueryClient();
  const things = useQuery({
    queryKey: keys.things(ws.product),
    queryFn: () => api.things(ws.product),
    // While a page is being read or its picture taken, look again shortly.
    refetchInterval: (q) => {
      const t = q.state.data;
      const pending = t && [...t.pages, ...t.rivals].some((p) => p.url && ((!p.snapshot && !p.error) || (p.snapshot && !p.shot && p.shotNote === "Taking the page's picture.")));
      return pending ? 4000 : false;
    },
  });
  const t: Things | undefined = things.data;
  const [moved, setMoved] = useState<Record<string, [number, number]>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [saying, setSaying] = useState<string | null>(null);
  // The page a selected sentence was picked on (a fact can be on more than one).
  const [pickedFrom, setPickedFrom] = useState<string | null>(null);
  // The widget whose detail is open in the sheet.
  const [opened, setOpened] = useState<string | null>(null);
  const claims = useMemo(() => offer?.claims ?? [], [offer]);
  const claimOf = (id: string) => claims.find((c) => c.id === id);
  const editOf = (id: string) => t?.edits.find((e) => e.claim === id);
  const sel = new Set(selection);
  const previewOf = (url: string) => ws.previews.find((p) => p.url === url) ?? null;

  // ------------------------------------------------------------- what's on the canvas

  const audiences = ws.subjects.filter((s) => s.kind === "audience");
  const nodeOf = (id: string | undefined) => ws.architecture.nodes.find((n) => n.id === id);
  const waitingCopy = ws.assets.filter((a) => (a.suggested && !a.suggested.stale) || (a.approved && !a.delivered && !(a.published && a.published.hash === a.hash)) || (!a.approved && !a.published && !a.delivered && a.body.trim().length > 0)).slice(0, 4);

  // Each thing is a widget on the canvas (a picture, a number, a few words, what Claude can do with it);
  // a click opens its detail, the full card, in a sheet.
  type Item = { id: string; label: string; w: number; at: [number, number]; render: (on: boolean) => ReactNode; detail?: () => ReactNode };
  const items: Item[] = [];
  const place = (id: string, x: number, order: number): [number, number] => t?.layout[id] ?? moved[id] ?? [x, order];
  let n = 0;
  for (const s of audiences) {
    const id = s.cards[0] ?? `subject:${s.id}`;
    items.push({ id, label: s.name, w: W.audience, at: moved[id] ?? place(id, X.audience, n++), render: (on) => audienceWidget(s, id, on), detail: () => audienceCard(s, id, false) });
  }
  if (audiences.length) items.push({ id: SAID, label: "Add a quote", w: W.audience, at: moved[SAID] ?? place(SAID, X.audience, n++), render: () => saidCard(audiences[0]?.cards[0] ?? null) });
  const pages = t?.pages ?? [];
  pages.forEach((p, i) => {
    const x = i % 2 === 0 ? X.page : X.page2;
    items.push({ id: p.card, label: p.label, w: i % 2 === 0 ? W.page : W.page2, at: moved[p.card] ?? place(p.card, x, n++), render: (on) => pageWidget(p, on), detail: () => pageCard(p, false) });
  });
  for (const a of waitingCopy) {
    const id = assetRef(a.id);
    items.push({ id, label: a.title || a.kind, w: W.copy, at: moved[id] ?? place(id, pages.length > 1 ? X.page2 : X.page2, n++), render: (on) => copyWidget(a, on), detail: () => copyCard(a, false) });
  }
  for (const r of t?.rivals ?? []) items.push({ id: r.id, label: r.name, w: W.rival, at: moved[r.id] ?? place(r.id, X.rival, n++), render: (on) => rivalWidget(r, on), detail: () => rivalCard(r, false) });
  if (t?.unaddressed.length) items.push({ id: UNADDRESSED, label: "Places with no address", w: W.rival, at: moved[UNADDRESSED] ?? place(UNADDRESSED, X.rival, n++), render: () => unaddressedWidget(t.unaddressed) });

  // ------------------------------------------------------------- the proof beside a sentence

  const picked = selection.length === 1 && selection[0]?.startsWith("claim:") ? claimOf(selection[0].slice(6)) : undefined;
  const pickedPage = picked ? (pages.find((p) => p.card === pickedFrom && p.sentences.some((s) => s.claims.includes(picked.id))) ?? pages.find((p) => p.sentences.some((s) => s.claims.includes(picked.id)))) : undefined;
  const run = (what: string, p: Promise<unknown>, done?: string) => {
    setBusy(what);
    return p
      .then(() => {
        if (done) toast.show(done);
        void qc.invalidateQueries({ queryKey: keys.things(ws.product) });
        void qc.invalidateQueries({ queryKey: keys.offer(ws.product) });
        onReload();
      }, (e: Error) => onError(e.message))
      .finally(() => setBusy(null));
  };
  const confirm = (c: Claim) => run(`yes-${c.id}`, api.confirmClaim(ws.product, c.id), `Confirmed: “${c.text}”`);
  const drop = (c: Claim) => run(`drop-${c.id}`, api.dropClaim(ws.product, c.id).then(() => onSelect([])), `Dropped “${c.text}”. It's kept in the file's history.`);
  const keepEdit = (proposal: number, accept: boolean) => run(`edit-${proposal}`, api.decide(proposal, accept ? "accepted" : "rejected"), accept ? "Kept Claude's words" : "Undid Claude's words");
  const fixWording = (c: Claim, sentence: string | null, page: ThingPage | undefined) =>
    void onAsk(
      [claimRef(c.id), ...(page ? [page.card] : [])],
      `Fix the wording of this sentence${page ? ` on ${page.url}` : ""}: “${sentence ?? c.text}”. It states the fact "${c.id}" (“${c.text}”). Make it say only what the proof backs, in the product's own voice. Find where the sentence lives in the repo and say which file and line; if the fact's own words should change, call propose_claim_change. Don't publish anything.`,
      "Fix the wording",
    ).then(() => toast.show("Asked Claude to fix the wording"));

  const placesOf = (c: Claim) => [
    ...pages.filter((p) => p.sentences.some((s) => s.claims.includes(c.id))).map((p) => ({ id: p.card, label: p.label, where: where(p.url) })),
    ...ws.assets.filter((a) => claimsUsed(`${a.shown.title}\n${a.shown.body}`, claims).some((u) => u.claimId === c.id)).map((a) => ({ id: assetRef(a.id), label: a.title || "Copy", where: a.file ?? a.kind })),
  ];

  const proofPanel = (c: Claim) => {
    const p = proofOf(c);
    const edit = editOf(c.id);
    const places = placesOf(c);
    const sentence = pickedPage?.sentences.find((s) => s.claims.includes(c.id))?.text ?? null;
    const yes = p.state === "docs" || ((p.state === "code" || p.state === "page" || p.state === "stale") && !p.confirmed) || p.state === "stale";
    return (
      <div className="divide-y divide-border text-sm">
        <div className="space-y-2 p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="truncate">Fact{pickedPage ? ` on ${pickedPage.label}` : ""}</span>
            <span className={cn("flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5", p.confirmed && (p.state === "code" || p.state === "page") ? "bg-muted" : "bg-muted text-warning")}>
              <span className={cn("size-1.5 rounded-full", DOT[p.state])} aria-hidden="true" />
              {p.state === "stale" ? "Proof changed" : p.state === "removed" ? "No proof" : p.state === "unchecked" ? "Couldn't check" : p.state === "docs" && p.confirmed ? "Only you vouch for it" : p.confirmed ? "Confirmed" : "Not confirmed"}
            </span>
          </div>
          <p className="text-base text-foreground">{edit ? <Tracked from={c.text} to={edit.text} /> : c.text}</p>
        </div>
        <div className="space-y-2 p-4">
          <p className="text-xs text-muted-foreground">Proof</p>
          {p.where ? <p className="font-mono text-xs break-all text-foreground">{p.where}</p> : <p className="text-xs text-muted-foreground">Nothing points at proof.</p>}
          {(c.confirmedExcerpt ?? c.currentExcerpt) && <p className={cn("border-l-2 pl-3 text-xs text-muted-foreground", RULE[p.state])}>“{c.currentExcerpt ?? c.confirmedExcerpt}”</p>}
          {p.state === "stale" && c.confirmedExcerpt && c.currentExcerpt && <p className="text-xs text-muted-foreground">When you confirmed it, it said: “{c.confirmedExcerpt}”</p>}
          <p className="text-xs text-muted-foreground">
            {p.state === "docs"
              ? `Only your docs say this. If it's a service or a promise, no file can prove it, so only you can say yes${p.confirmed && p.on ? ` (you did on ${day(p.on)})` : ""}. Tract asks again after 90 days.`
              : p.state === "code"
                ? `The code says it${p.on ? `, confirmed ${day(p.on)}` : ""}. Every commit checks it again.`
                : p.state === "page"
                  ? "A live page says it. Tract reads the page again when you open this."
                  : p.state === "removed"
                    ? "What proved it is gone. Point it at new proof, or drop it."
                    : p.state === "unchecked"
                      ? (c.unchecked ?? "Tract couldn't read its proof just now.")
                      : p.state === "stale"
                        ? "Its proof changed since you confirmed it. If it's still true, confirm the new proof."
                        : "Nothing proves it. Point it at proof, or drop it."}
          </p>
        </div>
        {places.length > 0 && (
          <div className="space-y-1.5 p-4">
            <p className="text-xs text-muted-foreground">Said in {plural(places.length, "place")}</p>
            {places.map((x) => (
              <button key={x.id} type="button" onClick={() => onSelect([x.id])} className="flex w-full items-baseline justify-between gap-3 rounded-item text-left outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection">
                <span className="truncate text-foreground">{x.label}</span>
                <span className="shrink-0 truncate font-mono text-xs text-muted-foreground">{x.where}</span>
              </button>
            ))}
          </div>
        )}
        {edit && (
          <div className="space-y-1.5 p-4">
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="size-1.5 rounded-full bg-selection" aria-hidden="true" />
              Claude suggests new words
            </p>
            <p className="text-sm text-foreground">{edit.why}</p>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-1.5 p-3">
          {edit ? (
            <>
              <Button size="sm" disabled={busy !== null} onClick={() => keepEdit(edit.proposal, true)}>
                Keep edit <kbd className="ml-1 font-sans text-xs opacity-60">Tab</kbd>
              </Button>
              <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => keepEdit(edit.proposal, false)}>
                Undo <kbd className="ml-1 font-sans text-xs opacity-60">U</kbd>
              </Button>
            </>
          ) : (
            yes && (
              <Button size="sm" disabled={busy !== null} onClick={() => void confirm(c)}>
                {p.state === "stale" ? "Confirm new proof" : "It's true"} <kbd className="ml-1 font-sans text-xs opacity-60">Y</kbd>
              </Button>
            )
          )}
          <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => fixWording(c, sentence, pickedPage)}>
            Fix wording <kbd className="ml-1 font-sans text-xs opacity-60">F</kbd>
          </Button>
          {!edit && (
            <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => void drop(c)}>
              Drop <kbd className="ml-1 font-sans text-xs opacity-60">D</kbd>
            </Button>
          )}
        </div>
      </div>
    );
  };

  // The proof's keys, while it's open: Y, F, D, and Tab and U for Claude's words.
  useKeys(
    (e) => {
      // Only while the detail shows the proof: a key never acts on a fact you can't see.
      if (!picked || !opened || typing(e.target) || e.metaKey || e.ctrlKey || e.altKey || busy) return;
      const edit = editOf(picked.id);
      const k = e.key.toLowerCase();
      const p = proofOf(picked);
      const handled =
        k === "y" && !edit && (p.state === "docs" || p.state === "stale" || !p.confirmed)
          ? (void confirm(picked), true)
          : k === "f"
            ? (fixWording(picked, pickedPage?.sentences.find((s) => s.claims.includes(picked.id))?.text ?? null, pickedPage), true)
            : k === "d"
              ? (void drop(picked), true)
              : e.key === "Tab" && edit && !e.shiftKey
                ? (void keepEdit(edit.proposal, true), true)
                : k === "u" && edit
                  ? (void keepEdit(edit.proposal, false), true)
                  : false;
      if (handled) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    { capture: true },
  );

  // ------------------------------------------------------------- the cards

  function audienceCard(s: (typeof audiences)[number], card: string, on: boolean) {
    const node = nodeOf(s.cards[0]);
    const quotes = ws.said[card] ?? [];
    const area = node ? areaOf(node) : null;
    // A group with no card of its own is named by who they are: that sentence is its words.
    const long = !node && s.name.length > 40;
    const words = node?.notes?.trim() || s.about?.trim() || (long ? s.name : "");
    return (
      <Panel on={on} className="space-y-3 p-5">
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          {area && <span className={cn("size-1.5 shrink-0 rounded-full", AREA_BG[area])} aria-hidden="true" />}
          <span className="truncate">{long ? "Group of buyers" : s.name}</span>
        </p>
        {quotes.length > 0 ? (
          <>
            {quotes.slice(0, 2).map((q) => (
              <p key={q.id} className="text-base text-foreground">
                “{q.quote}”
              </p>
            ))}
            <p className="text-xs text-muted-foreground">{quotes.length > 2 ? `${quotes.length} things buyers said` : `From ${quotes[0]?.source || "a buyer"}`}</p>
          </>
        ) : (
          <>
            {words && <p className="text-base text-foreground">{words}</p>}
            <p className="text-sm text-muted-foreground">{words ? (node?.by === "claude" ? "Claude's words, not a buyer's." : "Your words, not a buyer's.") : "No buyer quote yet."}</p>
          </>
        )}
      </Panel>
    );
  }

  function saidCard(card: string | null) {
    if (saying === null)
      return (
        <button
          type="button"
          disabled={!card}
          data-inner onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setSaying("")}
          className="flex w-full items-center gap-2.5 rounded-panel border border-dashed border-muted-foreground/40 px-5 py-3.5 text-left text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection"
        >
          <QuoteIcon className="size-4" aria-hidden="true" /> Add a quote
        </button>
      );
    const save = () => {
      if (!card || saying.trim().length < 3) return setSaying(null);
      void run("said", api.addSaid(ws.product, card, saying.trim(), "pasted").then(() => setSaying(null)), "Kept in their words");
    };
    return (
      <Panel on={false} className="space-y-2 p-3">
        <Textarea
          autoFocus
          value={saying}
          onChange={(e) => setSaying(e.target.value)}
          data-inner onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === "Escape") setSaying(null);
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save();
          }}
          placeholder={`What a buyer said, in their words. It goes on “${nodeOf(card ?? "")?.label ?? "the audience"}”.`}
          className="min-h-24 text-sm"
        />
        <div className="flex justify-end gap-1.5">
          <Button size="sm" variant="ghost" onClick={() => setSaying(null)}>
            Cancel
          </Button>
          <Button size="sm" disabled={busy === "said"} onClick={save}>
            Keep it <kbd className="ml-1 font-sans text-xs opacity-60">⌘↵</kbd>
          </Button>
        </div>
      </Panel>
    );
  }

  function sentenceRow(p: ThingPage, s: ThingPage["sentences"][number]) {
    const first = s.claims.map(claimOf).find(Boolean);
    const on = s.claims.some((id) => sel.has(claimRef(id)));
    const edit = first ? editOf(first.id) : undefined;
    return (
      <li key={s.text}>
        <button
          type="button"
          data-inner onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            const ids = s.claims.map(claimRef);
            setPickedFrom(p.card);
            onSelect(e.shiftKey ? [...selection.filter((x) => !ids.includes(x)), ...(on ? [] : ids)] : ids);
          }}
          aria-pressed={on}
          className={cn("-mx-2 block w-[calc(100%+1rem)] rounded-tile px-2 py-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-selection", on ? "bg-selection/5 ring-2 ring-selection" : "hover:bg-muted/60")}
        >
          <span className="block text-base text-foreground">{s.text}</span>
          {edit && first && (
            <span className="mt-1 block text-sm">
              <span className="sr-only">Claude suggests: </span>
              <Tracked from={first.text} to={edit.text} />
            </span>
          )}
          {first && <ProofLine claim={first} />}
          {s.claims.length > 1 && <span className="mt-1 block text-xs text-muted-foreground">And {plural(s.claims.length - 1, "more fact")}</span>}
        </button>
      </li>
    );
  }

  function pageCard(p: ThingPage, on: boolean) {
    const live = p.error ? `couldn't check${p.checkedAt ? ` ${day(p.checkedAt)}` : ""}` : p.snapshot ? `read ${day(p.snapshot.at)}` : "reading…";
    return (
      <div>
        {/* The address opens the page; how many snapshots Tract keeps is the history's to say. */}
        <Caption>
          <a href={p.url} target="_blank" rel="noreferrer" data-inner onPointerDown={(e) => e.stopPropagation()} className="outline-none hover:text-foreground hover:underline focus-visible:underline">
            {where(p.url)}
          </a>
          {p.label.toLowerCase() !== where(p.url).toLowerCase() ? ` · ${p.label}` : ""} · {live}
        </Caption>
        <Panel on={on}>
          <PagePicture shot={p.shot} preview={previewOf(p.url)} note={p.shotNote} error={p.error} />
          <div className="space-y-1 px-5 py-4">
            {p.sentences.length > 0 ? (
              <ul className="space-y-3">{p.sentences.map((s) => sentenceRow(p, s))}</ul>
            ) : (
              <p className="text-sm text-muted-foreground">{p.snapshot ? "No sentence on this page states one of your facts yet." : p.error ? "Tract keeps the last snapshot it read; there isn't one yet." : "Reading the page…"}</p>
            )}
          </div>
        </Panel>
      </div>
    );
  }

  function copyCard(a: Asset, on: boolean) {
    const node = nodeOf(a.card ?? undefined);
    const by = a.suggested ? "Claude's draft" : a.approved ? "approved, not sent" : "your draft";
    const why = a.suggested ? "Claude's words wait on you" : a.approved ? "Approved · waits for you to send it" : "Not approved yet";
    return (
      <div>
        <Caption>
          {node ? `${node.label} · ` : ""}
          {a.kind === "changelog" ? "changelog" : a.kind} · {by}
        </Caption>
        <Panel on={on} className={cn("space-y-3 p-5", !on && a.suggested && "ring-warning/60")}>
          {a.suggested ? (
            <>
              <p className="text-base font-medium text-foreground">
                <Tracked from={a.shown.title || a.title} to={a.suggested.title} />
              </p>
              <p className="line-clamp-4 text-sm text-foreground">
                <Tracked from={a.shown.body} to={a.suggested.body} />
              </p>
            </>
          ) : (
            <>
              {a.shown.title && <p className="text-base font-medium text-foreground">{a.shown.title}</p>}
              <p className="line-clamp-4 text-sm text-muted-foreground">{a.shown.body}</p>
            </>
          )}
          <div className="flex items-center gap-2 pt-1">
            <span className="flex min-w-0 flex-1 items-center gap-1.5 text-xs text-warning">
              <span className="size-1.5 shrink-0 rounded-full bg-warning" aria-hidden="true" />
              <span className="truncate">{why}</span>
            </span>
            {a.suggested && (
              <>
                <Button size="sm" variant="ghost" disabled={busy !== null} data-inner onPointerDown={(e) => e.stopPropagation()} onClick={() => void run(`copy-${a.id}`, api.decideAsset(ws.product, a.id, false), "Undid Claude's words")}>
                  Undo
                </Button>
                <Button size="sm" variant="secondary" disabled={busy !== null} data-inner onPointerDown={(e) => e.stopPropagation()} onClick={() => void run(`copy-${a.id}`, api.decideAsset(ws.product, a.id, true), "Kept Claude's words. Approve them when you've read them.")}>
                  Keep edit
                </Button>
              </>
            )}
            <Button size="sm" variant={a.suggested ? "ghost" : "secondary"} data-inner onPointerDown={(e) => e.stopPropagation()} onClick={() => onOpenAsset(a.id)}>
              Read
            </Button>
          </div>
        </Panel>
      </div>
    );
  }

  function rivalCard(r: ThingRival, on: boolean) {
    const preview = r.url ? previewOf(r.url) : null;
    return (
      <div>
        <Caption>Rival · {r.name} · at the edge</Caption>
        <Panel on={on}>
          {r.url && (r.shot || preview || r.shotNote || r.error) && <PagePicture shot={r.shot} preview={preview} note={r.shotNote} error={r.error} />}
          <div className="space-y-2 px-5 py-4">
            {r.url ? (
              <>
                <div className="flex items-baseline justify-between gap-3">
                  <a href={r.url} target="_blank" rel="noreferrer" data-inner onPointerDown={(e) => e.stopPropagation()} className="truncate font-mono text-xs text-foreground outline-none hover:underline">
                    {where(r.url)}
                  </a>
                  <span className="shrink-0 text-xs text-muted-foreground">{r.snapshot ? (r.snapshot.versions <= 1 ? `First snapshot ${day(r.snapshot.at)}` : `${plural(r.snapshot.versions, "snapshot")}`) : r.error ? "Couldn't read it" : "Reading…"}</span>
                </div>
                {r.changed ? (
                  <div className="space-y-1 text-sm">
                    <p className="text-xs text-muted-foreground">Changed since {day(r.changed.since)}</p>
                    {r.changed.added.map((l) => (
                      <p key={`+${l}`} className="line-clamp-2 text-foreground">
                        <span className="text-success">+ </span>
                        {l}
                      </p>
                    ))}
                    {r.changed.removed.map((l) => (
                      <p key={`-${l}`} className="line-clamp-2 text-muted-foreground line-through">
                        {l}
                      </p>
                    ))}
                    {!r.changed.added.length && !r.changed.removed.length && <p className="text-muted-foreground">Only small changes.</p>}
                  </div>
                ) : (
                  r.snapshot && <p className="text-sm text-muted-foreground">Nothing to compare yet. Changes show here from the next snapshot.</p>
                )}
              </>
            ) : (
              <p className="text-sm text-muted-foreground">No address yet. Give it one on the Map and Tract keeps a snapshot of its page.</p>
            )}
          </div>
        </Panel>
      </div>
    );
  }

  // ------------------------------------------------------------- the widgets

  // What Claude can do with a thing, one or two verbs on it. Each is an ask: Claude proposes, you decide.
  type Power = { label: string; ask: string; about: string[] };
  const powerRow = (powers: Power[]) => (
    <div className="flex flex-wrap gap-1">
      {powers.map((p) => (
        <button
          key={p.label}
          type="button"
          data-inner
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => void onAsk(p.about, p.ask, p.label).then(() => toast.show(`Claude: ${p.label.toLowerCase()}`))}
          className="h-6 rounded-full bg-muted px-2.5 text-xs font-medium text-foreground outline-none hover:bg-foreground hover:text-background focus-visible:ring-2 focus-visible:ring-selection"
        >
          {p.label}
        </button>
      ))}
    </div>
  );
  // A widget: a tag, a picture or a big number, a few short stats, and Claude's verbs.
  const widget = ({ on, tag, dot, hero, stats, powers, warn = false }: { on: boolean; tag: string; dot?: string | null; hero: ReactNode; stats: ReactNode[]; powers: Power[]; warn?: boolean }) => (
    <Panel on={on} className="cursor-pointer">
      {hero}
      <div className="space-y-2 px-3.5 pt-2.5 pb-3">
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {dot && <span className={cn("size-1.5 shrink-0 rounded-full", dot)} aria-hidden="true" />}
          <span className="truncate">{tag}</span>
          {warn && <span className="ml-auto size-1.5 shrink-0 rounded-full bg-warning" aria-hidden="true" />}
        </p>
        {stats.length > 0 && <p className="flex flex-wrap gap-x-2.5 text-sm text-foreground tabular-nums">{stats}</p>}
        {powers.length > 0 && powerRow(powers)}
      </div>
    </Panel>
  );
  const bigNumber = (n: number, unit: string) => (
    <p className="px-3.5 pt-3.5 leading-none">
      <span className="text-2xl font-medium tracking-tight text-foreground tabular-nums">{n}</span>
      <span className="ml-1.5 text-xs text-muted-foreground">{unit}</span>
    </p>
  );
  const stat = (key: string, n: number, word: string, tone?: string) => (
    <span key={key} className={tone}>
      {n} <span className="text-muted-foreground">{word}</span>
    </span>
  );

  function audienceWidget(s: (typeof audiences)[number], card: string, on: boolean) {
    const node = nodeOf(s.cards[0]);
    const area = node ? areaOf(node) : null;
    const quotes = ws.said[card] ?? [];
    return widget({
      on,
      tag: "Audience",
      dot: area ? AREA_BG[area] : null,
      hero: <p className="line-clamp-2 px-3.5 pt-3.5 text-base leading-snug font-medium text-foreground">{s.name}</p>,
      stats: [quotes.length ? stat("quotes", quotes.length, quotes.length === 1 ? "quote" : "quotes") : <span key="none" className="text-muted-foreground">No quotes</span>],
      powers: [
        { label: "Find them", about: [card], ask: `Find where "${s.name}" actually gather for this product: real communities, groups, newsletters, places and partners, by name. Add each as a card on the board with its link. Short labels, no sentences.` },
        { label: "Find quotes", about: [card], ask: `Find what real people in "${s.name}" have said in public about the problem this product solves. Keep each quote in their exact words with where it came from, on this card.` },
      ],
    });
  }

  function pageWidget(p: ThingPage, on: boolean) {
    const facts = [...new Set(p.sentences.flatMap((x) => x.claims))].map(claimOf).filter((c): c is Claim => Boolean(c));
    const proven = facts.filter((c) => {
      const pr = proofOf(c);
      return pr.confirmed && (pr.state === "code" || pr.state === "page");
    }).length;
    const open = facts.length - proven;
    return widget({
      on,
      tag: where(p.url),
      warn: open > 0 || Boolean(p.error),
      hero: <PagePicture shot={p.shot} preview={previewOf(p.url)} note={p.shotNote} error={p.error} compact />,
      stats: facts.length ? [stat("facts", facts.length, facts.length === 1 ? "fact" : "facts"), proven ? stat("proven", proven, "proven", "text-success") : null, open ? stat("open", open, "to check", "text-warning") : null].filter(Boolean) : [<span key="none" className="text-muted-foreground">No facts on it</span>],
      powers: [
        ...(open ? [{ label: "Prove", about: [p.card], ask: `For each fact on ${p.url} that only my docs back, find the code that proves it and propose the proof. Say which ones only I can vouch for, in one short line each.` }] : []),
        { label: "Sharpen", about: [p.card], ask: `Read ${p.url} as a first-time visitor. Propose the one change to this page that would most help the bet, as a code change for me to start. Title it in a few words.` },
      ],
    });
  }

  function copyWidget(a: Asset, on: boolean) {
    const node = nodeOf(a.card ?? undefined);
    const area = node ? areaOf(node) : null;
    const state = a.suggested ? "Claude's draft" : a.approved ? "Approved" : "Draft";
    return widget({
      on,
      tag: `${a.kind === "changelog" ? "Changelog" : a.kind} · ${state}`,
      dot: area ? AREA_BG[area] : null,
      warn: Boolean(a.suggested),
      hero: <p className="line-clamp-2 px-3.5 pt-3.5 text-base leading-snug font-medium text-foreground">{a.shown.title || a.title || "Untitled"}</p>,
      stats: [],
      powers: [{ label: "Tighten", about: [assetRef(a.id)], ask: `Suggest a shorter, sharper version of this copy that keeps every fact it states. Suggest it as an edit for me to keep or undo.` }],
    });
  }

  function rivalWidget(r: ThingRival, on: boolean) {
    const preview = r.url ? previewOf(r.url) : null;
    const changed = r.changed ? r.changed.added.length + r.changed.removed.length : 0;
    return widget({
      on,
      // With a link the picture leads, so the tag names it; without, the name is the widget.
      tag: r.url ? `Rival · ${shortName(r.name)}` : "Rival",
      // A rival with a link keeps its picture's place while it loads, so the widget never jumps.
      hero: r.url ? <PagePicture shot={r.shot} preview={preview} note={r.shotNote} error={r.error} compact /> : <p className="line-clamp-2 px-3.5 pt-3.5 text-base leading-snug font-medium text-foreground">{shortName(r.name)}</p>,
      stats: r.url ? [changed ? stat("changed", changed, "changes", "text-warning") : <span key="same" className="text-muted-foreground">{r.snapshot ? "No change" : "Reading"}</span>] : [<span key="nolink" className="text-muted-foreground">No link</span>],
      powers: r.url
        ? [{ label: "Compare", about: [r.id], ask: `Compare ${r.name} (${r.url}) with us: what they promise that we don't, and the one gap we should close. Add it as a short note on the board.` }]
        : [{ label: "Find link", about: [r.id], ask: `Find the web address for ${r.name} and set it on its card, so Tract can watch its page.` }],
    });
  }

  function unaddressedWidget(list: Things["unaddressed"]) {
    return widget({
      on: false,
      tag: "No address yet",
      hero: bigNumber(list.length, list.length === 1 ? "place" : "places"),
      stats: [],
      powers: [{ label: "Find links", about: list.map((u) => u.id), ask: `Find the web address for each of these and set it on its card: ${list.map((u) => u.label).join("; ")}.` }],
    });
  }

  // ------------------------------------------------------------- the bet, across the top

  const bet = ws.bet;
  const of = targetOf(bet?.test?.pass);
  const count = ws.betCount?.n ?? bet?.count?.n ?? null;
  const uncounted = ws.waiting.some((x) => x.id === "count") || (bet?.stage === "testing" && count === null);
  const next = ws.waiting[0];
  const left = daysTo(bet?.test?.by ?? "");
  const betStrip = bet?.says ? (
    <section aria-label="The bet" className="pointer-events-auto flex items-center gap-6 rounded-panel bg-background px-6 py-4 shadow-card ring-1 ring-border/60">
      <div className="w-[30%] min-w-0">
        <p className="text-xs text-muted-foreground">
          {ws.pages.find((p) => p.id === ws.page)?.name ?? "Main"} · {bet.stage}
        </p>
        <p className="line-clamp-2 text-lede text-foreground">{bet.says}</p>
      </div>
      <div className="min-w-0 flex-1">
        <BetLine tally={ws.betCount?.tally ?? bet.tally ?? []} n={count ?? 0} of={of} start={startOf(bet)} by={bet.test?.by ?? ""} height={28} />
        <div className="mt-1 flex justify-between gap-3 text-xs whitespace-nowrap text-muted-foreground">
          <span className="shrink-0">Today, {day(localDay())}</span>
          <span className="min-w-0 truncate">{bet.test?.pass ? `${bet.test.pass}${bet.test.by ? ` by ${day(bet.test.by)}` : ""}` : "No target yet"}</span>
        </div>
      </div>
      <div className="w-[24%] min-w-0">
        <p className="text-base text-foreground">
          {uncounted ? "—" : `${count ?? 0}`}
          {of ? <span className="text-muted-foreground"> / {of}{perOf({ pass: bet.test?.pass, primary: bet.primary, binding: bet.binding }).per ? " a week" : ""}</span> : null} {left !== null && <span className="text-sm text-muted-foreground tabular-nums">· {left < 0 ? `${-left}d over` : `${left}d`}</span>}
        </p>
        <p className="truncate text-sm text-muted-foreground">{bet.primary ?? ""}</p>
      </div>
      {/* Secondary: Start here, in the Claude tab, holds the one solid button. */}
      {next && (
        <Tooltip label={next.title}>
          <Button variant="secondary" size="sm" className="max-w-[220px] shrink-0" onClick={() => onOpenInbox(next.id)}>
            <span className="truncate">{next.id === "count" ? "Count it" : next.title}</span>
          </Button>
        </Tooltip>
      )}
    </section>
  ) : null;

  const byId = new Map(items.map((i) => [i.id, i]));
  return (
    <div className="absolute inset-0">
      <FreeCanvas
        handle={handle}
        fitKey={`things/${ws.product}/${t ? "ready" : "loading"}`}
        focus={null}
        items={items.map((i) => ({ id: i.id, label: i.label, kind: "surface", at: i.at, w: i.w }))}
        edges={[]}
        selected={selection}
        kinds={[]}
        faces={false}
        editable={false}
        fitTop={betStrip ? 124 : 24}
        renderCard={(id) => byId.get(id)?.render(sel.has(id)) ?? null}
        onSelect={(ids) => onSelect(ids)}
        onTap={(id) => {
          // Places with no address are set on the Map.
          if (id === UNADDRESSED) onMap();
          else if (byId.get(id)?.detail) setOpened(id);
        }}
        onMove={(to) => {
          setMoved((m) => ({ ...m, ...to }));
          void api.setThingsLayout(ws.product, to).then(
            (r) => qc.setQueryData(keys.things(ws.product), (old: Things | undefined) => (old ? { ...old, layout: r.layout } : old)),
            (e: Error) => onError(`Couldn't keep where you put it: ${e.message}`),
          );
        }}
        onCreate={() => undefined}
        onDelete={() => undefined}
        onOpen={(id) => {
          if (id.startsWith("asset:")) onOpenAsset(id.slice(6));
          else if (ws.architecture.nodes.some((x) => x.id === id)) onOpenCard(id);
        }}
        onLink={() => undefined}
        onUnlink={() => undefined}
        laneOf={() => [0, 0]}
        selectionBar={selectionBar}
        // A fact's proof shows in the detail, never as a popup over the widgets.
        open={null}
        bar={bar}
      />
      <div className="pointer-events-none absolute inset-x-4 top-4 z-chrome">{betStrip}</div>
      {/* The detail: the whole card, and the proof of a sentence picked in it. */}
      <Sheet open={opened !== null} onOpenChange={(o) => !o && setOpened(null)} title={opened ? (byId.get(opened)?.label ?? "") : ""} className="max-w-2xl">
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto bg-canvas p-5">
          {opened && byId.get(opened)?.detail?.()}
          {opened && picked && <div className="rounded-panel bg-background p-4 shadow-card ring-1 ring-border/60">{proofPanel(picked)}</div>}
        </div>
      </Sheet>
      {things.isError && <p className="absolute top-32 left-1/2 -translate-x-1/2 rounded-full bg-background px-3 py-1 text-sm text-destructive shadow-card">Couldn't load the pages: {(things.error as Error).message}</p>}
    </div>
  );
}
