// Every primitive, pattern and board piece in its states (default, long text, empty, loading,
// error), on Strelva's real data. A page to check a token or component change against before
// it ships, in dark and light. Route: #/dev. Nothing here saves: actions that would call the
// server are wired to no-ops, except the ones a component owns (Gate's buttons), so don't
// press those against a real board.

import { Plus, Settings } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { ArchNode, GateItem } from "@core/types.ts";
import { Blur } from "@/components/patterns/BlurField";
import { EmptyState } from "@/components/patterns/EmptyState";
import { ErrorState } from "@/components/patterns/ErrorState";
import { FloatPanel } from "@/components/patterns/FloatPanel";
import { Frame } from "@/components/patterns/Frame";
import { IconTile, ListRow } from "@/components/patterns/ListRow";
import { SectionLabel } from "@/components/patterns/SectionLabel";
import { Skeleton } from "@/components/patterns/Skeleton";
import { ConfirmDialog } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Sheet } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { toast, Toaster } from "@/components/ui/toast";
import { Tooltip } from "@/components/ui/tooltip";
import { Conversation } from "../AgentThread";
import { Decisions, type GateActions } from "../Decisions";
import { Above, AboveLine } from "../board/Bar";
import { EmptyBoard, ProductViewSkeleton } from "../board/parts";
import { AssetChip } from "../story/AssetPanel";
import { CardPanel, type CardEdits } from "../story/CardPanel";
import { cardName, nextFor, placeClaims } from "../story/plain";
import { StoryCard, type Card } from "../story/StoryCard";
import { FlagList, FlagsProvider } from "../board/Flags";
import type { Flag } from "@core/cards.ts";
import { BetCard } from "@/components/patterns/Bet";
import { ChangeReview } from "../board/ChangeReview";
import { RaceHead } from "../board/Race";
import { racesOf, type RaceView } from "@core/race.ts";
import type { Totals } from "@core/outcomes.ts";
import { RunReviewBody } from "../board/RunReview";
import type { RunReview } from "@/lib/api";
import { ProofLine, Tracked } from "../things/Live";
import { FramesGallery } from "./Frames";
import { countedFit, type BoardCard, type CopyCard, type FactCard, type NumberCard } from "@core/cards.ts";
import { priceWords } from "@core/stripe.ts";
import type { Anchor } from "@core/types.ts";
import { FactActions } from "../story/lens/Fact";
import { NumberMeasure } from "../story/lens/Number";
import { COPY, PRICE, PRICING_PAGE, READINGS, type FixtureReading } from "../../../../tests/fixtures/numbers/strelva.ts";
import { assets, bet, claims, drafting, draftWaiting, empty, outUntrue, LONG_LABEL, nodes, requests, unanswered, waiting, ws } from "./fixtures";

const noop = () => undefined;
// A run that touched every part of the review, for its gallery state. Words only: no product numbers.
const runReview: RunReview = {
  run: { id: "r1", agent: "Claude Code", prompt: "Lay out three hero angles", startedAt: "2026-12-04T09:58:00Z", lastAt: "2026-12-04T10:01:00Z", settled: false, changes: ["2026-12-04T09:59:00Z", "2026-12-04T10:01:00Z"] },
  board: {
    added: [
      { id: "hero-owners", kind: "copy", label: "Sell your agent's work to the next fifty clients", was: null, now: "Sell your agent's work to the next fifty clients\nThe owner says yes to the exact version." },
    ],
    changed: [{ id: "price-card", kind: "named", label: "Price: Pilot pricing, set with you", was: "Try annual", now: "Price: Pilot pricing, set with you" }, { id: "agents-note", kind: "note", label: "Agents are the front door", was: "Agents are a channel", now: "Agents are the front door" }],
    removed: [{ id: "old-idea", kind: "note", label: "Try a webinar", was: "Try a webinar", now: null }],
    moved: [{ id: "home", label: "Home page", from: [0, 0], to: [320, 0] }],
  },
  proposals: [
    {
      id: 7,
      kind: "offer",
      title: "Price",
      changes: [{ what: "Price", was: "Pilot pricing, set with you", now: "One price per agency, set on the first call" }],
      rationale: "Owners asked what it costs before booking a call.",
      status: "open",
      inbox: "proposal-7",
      ripple: { copy: [{ asset: "pricing", card: null, was: "Pricing\nPilot pricing, set with you.", now: "Pricing\nOne price per agency, set on the first call.", lapses: true }], facts: [], checks: [] },
    },
  ],
  copy: [
    {
      asset: "hero-owners",
      kind: "hero",
      title: "Sell your agent's work to the next fifty clients",
      frame: "hero-desktop",
      shown: { title: "Sell your agent's work to the next fifty clients", body: "The owner says yes to the exact version. Strelva checks it's live and keeps an undo." },
      fit: { cut: [], belowFold: [], measured: "counted" },
      why: "Leads with the owner's yes, which every call asked about.",
      card: "hero-owners",
      inbox: "copy-hero-owners",
    },
  ],
  code: [
    { id: 3, title: "Keep ?ref through checkout", status: "waiting", pr: "https://github.com/example/strelva/pull/12", inbox: "change-3" },
    { id: 4, title: "Show the receipt link after a change", status: "proposed", pr: null, inbox: "change-4" },
  ],
};
const later = () => Promise.resolve();
const actions: GateActions = { bet: noop, openAsset: noop, ask: noop, ship: noop, count: noop };
const edits: CardEdits = { rename: noop, addSaid: later, removeSaid: later, remove: noop };
const proofs = placeClaims(claims, nodes);
const node = (id: string): ArchNode => nodes.find((n) => n.id === id) ?? { id, kind: "note", label: id, on: "promise" };
const item = (id: string): GateItem[] => waiting.filter((w) => w.id === id);
const RADII = { item: "rounded-item", tile: "rounded-tile", panel: "rounded-panel", frame: "rounded-frame", full: "rounded-full" } as const;
const card = (id: string, fresh: Card["fresh"] = null): Card => ({ node: node(id), fresh });

// Number and fact cards, built from the numbers fixture (tests/fixtures/numbers): never a real product's.
const lensBase = { pinned: false, by: "you" as const, flags: [] };
const numberOf = (id: string, r: FixtureReading): NumberCard => ({ ...lensBase, id, at: [0, 0], kind: "number", source: { from: "reading", card: r.nodeId, label: r.label }, label: r.label, value: r.values.at(-1) ?? null, before: r.values.at(-2) ?? null, history: r.values.slice(-12), period: r.period });
const [rising, falling, flat] = READINGS;
const route: Anchor = { kind: "route", raw: "route:/pricing", route: "/pricing", file: PRICING_PAGE.file };
const stripe: Anchor = { kind: "stripe", raw: `stripe:${PRICE.price}`, price: PRICE.price };
const fact = (id: string, over: Partial<FactCard>): FactCard => ({ ...lensBase, id, at: [0, 0], kind: "fact", claim: id, text: "Pilot pricing, set with you", status: "verified", proof: route, excerpt: "return <h1>Pilot pricing, set with you</h1>;", was: "return <h1>Pilot pricing, set with you</h1>;", unchecked: null, ...over });
const xPost = (body: string): CopyCard => {
  const shown = { title: "", body };
  return { ...lensBase, id: `x-${body.length}`, at: [0, 0], kind: "copy", asset: `x-${body.length}`, frame: "x-post", title: "", shown, fit: countedFit("x-post", shown), state: "draft" };
};
const LENS: [string, BoardCard][] = [
  ["Number, nothing measures it", { ...lensBase, id: "n-empty", at: [0, 0], kind: "number", source: { from: "results", asset: COPY.id, kind: "payment" }, label: "payments", value: null, before: null, history: [], period: "since it went out" }],
  ...(rising ? [["Number, rising", numberOf("n-up", rising)] as [string, BoardCard]] : []),
  ...(falling ? [["Number, falling", numberOf("n-down", falling)] as [string, BoardCard]] : []),
  ...(flat ? [["Number, flat", numberOf("n-flat", flat)] as [string, BoardCard]] : []),
  ["Fact, backed", fact("pricing-page", {})],
  ["Fact, its proof a markdown paragraph: one plain line", fact("approval", { text: "Nothing goes live without the owner's yes on the exact version they saw", proof: { kind: "phrase", raw: "DECISIONS.md#Nothing goes live without it", path: "DECISIONS.md", phrase: "Nothing goes live without it" }, excerpt: "- **The owner's yes is on the exact version they saw.** Nothing goes live without it, or without a recorded yes from an agency with `Full control`, which is shown as the agency's" })],
  ["Post on X with a link: X's card under it", xPost("We checked 40 agency client sites last week. 31 had something broken. Check yours in a minute: https://strelva.com/website-check?ref=launch-post")],
  ["Post on X over its limit", xPost(`${"Strelva sits between your agent and each client's tools: the owner's yes, the live check and undo on every change. ".repeat(3)}`.trim())],
  ["Fact, price changed: before and after", fact("price.pilot", { text: "Pilot is $49 a month", proof: stripe, status: "stale", was: priceWords(PRICE), excerpt: priceWords({ ...PRICE, amount: 5900 }) })],
  ["Fact, proof gone", fact("pricing-gone", { status: "removed", excerpt: null })],
  ["Fact, Stripe not connected", fact("price.team", { text: "Team is $49 a month", proof: stripe, status: "unverified", excerpt: null, was: null, unchecked: "Stripe hasn't been read for this price yet: grant Stripe to this product in Tract's settings, then pull results" })],
];
const lensWs = { ...ws, cards: LENS.map(([, c]) => c) };
const lensNode = (c: BoardCard): ArchNode => ({ id: c.id, kind: c.kind === "missing" ? "note" : (c.kind as ArchNode["kind"]), label: "" });
const lensFoot = (c: BoardCard) =>
  c.kind === "fact" ? <FactActions card={c} product="strelva" onFix={noop} onChanged={noop} /> : c.kind === "number" ? <NumberMeasure card={c} node={lensNode(c)} onAsk={noop} /> : null;
// Two flags as a check pins them: a frame that cuts the copy, a number with nothing behind it.
const GALLERY_FLAGS: [Flag, Flag] = [
  { id: 1, card: "", level: "fail", check: "limit", says: "312 chars where this frame fits 280: 32 chars over.", cites: ["launch-post"], by: "check", run: null, at: "2026-12-07T10:00:00.000Z", clearedAt: null },
  { id: 2, card: "", level: "warn", check: "trail", says: "40%: no fact, number or quote backs it.", cites: ["website-check"], by: "Claude Code", run: null, at: "2026-12-07T10:00:00.000Z", clearedAt: null },
];
// Races of copy, their results by ref per arm, for the race head's states: two arms, four arms, and a
// two-arm frame seen far out (the head at screen size over a frame drawn small).
const RACE_FRAME = { id: "race-hero", label: "Hero: A / B", at: [0, 0] as [number, number], size: [700, 140] as [number, number] };
const RACE_FRAME_4 = { id: "race-hero", label: "Hero: A / B / C / D", at: [0, 0] as [number, number], size: [1000, 140] as [number, number] };
const RACE_FRAME_FAR = { id: "race-hero", label: "Launch post: A / B", at: [0, 0] as [number, number], size: [700, 140] as [number, number] };
const raceWith = (...arms: [number, number][]): RaceView => {
  const totals = (visits: number, signups: number): Totals => ({ n: { visit: visits, signup: signups, payment: 0, reply: 0, install: 0, cancel: 0, booking: 0, call: 0, donation: 0, listing: 0, subscriber: 0, other: 0 }, money: {}, first: null, last: null, outcomes: 2 });
  const letters = ["A", "B", "C", "D"] as const;
  const step = arms.length > 2 ? 245 : 340;
  const node = (i: number): ArchNode => ({ id: i ? `hero-${i}` : "hero", kind: "copy", label: "", copy: i ? `hero-${i}` : "hero", frame: "x-post", at: [28 + i * step, 76], race: { race: "race-hero", arm: letters[i] ?? "A", of: "hero" } });
  const frame = arms.length > 2 ? RACE_FRAME_4 : RACE_FRAME;
  const board = { nodes: arms.map((_, i) => node(i)), frames: [frame] };
  return racesOf(board, Object.fromEntries(arms.map(([s, v], i) => [i ? `hero-${i}` : "hero", totals(v, s)])))[0] as RaceView;
};
const RACES: [string, RaceView, typeof RACE_FRAME, number][] = [
  ["Nothing back yet", raceWith([0, 0], [0, 0]), RACE_FRAME, 1],
  ["Too early", raceWith([3, 40], [6, 72]), RACE_FRAME, 1],
  ["Close", raceWith([10, 200], [13, 200]), RACE_FRAME, 1],
  ["B leads", raceWith([8, 400], [40, 400]), RACE_FRAME, 1],
  ["Four arms, close", raceWith([10, 200], [13, 200], [9, 210], [12, 190]), RACE_FRAME_4, 1],
  ["Seen far out: the verdict shortens, Keep stays whole", { ...raceWith([3, 40], [6, 72]), name: "Launch post" }, RACE_FRAME_FAR, 2.2],
];

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="space-y-4 border-t border-border py-8">
      <header className="space-y-1">
        <h2 className="text-base font-medium">{title}</h2>
        {note && <p className="max-w-[65ch] text-sm text-muted-foreground">{note}</p>}
      </header>
      {children}
    </section>
  );
}

function State({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <figure className={className ?? "min-w-0 space-y-2"}>
      <figcaption className="text-xs text-muted-foreground">{label}</figcaption>
      {children}
    </figure>
  );
}

function EditorShell({ c, title }: { c: Card; title: string }) {
  const mine = proofs.byNode.get(c.node.id) ?? [];
  return (
    <FloatPanel label={title} origin="left" autoFocus={false} className="flex max-h-[560px] w-[384px] max-w-full flex-col overflow-y-auto">
      <header className="sticky top-0 z-raised flex h-11 shrink-0 items-center gap-2 bg-background pr-1.5 pl-4">
        <h2 className="min-w-0 flex-1 truncate text-sm font-medium">{title}</h2>
        <Button variant="ghost" size="sm" className="h-8">
          Close
        </Button>
      </header>
      <div className="space-y-6 px-4 pb-4">
        <CardPanel card={c} name={cardName(c.node, ws.cards)} ws={ws} proofs={mine} next={nextFor({ ...c.node, label: cardName(c.node, ws.cards) }, ws, bet, mine)} ask={noop} busy={false} fresh={false} edits={edits} onConfirm={later} />
      </div>
    </FloatPanel>
  );
}

export function Gallery() {
  const [on, setOn] = useState(true);
  const [status, setStatus] = useState<"live" | "building" | "idea">("live");
  const [sheet, setSheet] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const longText = "Strelva sits between your agent and each client's tools: the owner's yes, the live check and undo on every change.";

  return (
    <div className="min-h-full">
      <main className="mx-auto max-w-6xl px-4 pb-24 md:px-8">
        <header className="space-y-2 py-10">
          <h1 className="text-2xl font-medium tracking-tight">Tract components</h1>
          <p className="max-w-[65ch] text-sm text-muted-foreground">Every primitive and pattern in its states, on Strelva's board. Switch the system to light to check the other theme.</p>
        </header>

        <Section title="Tokens" note="Radius by role, five type steps, and the stacking order (canvas → card-selected → editor → chrome → bar → overlay → sheet → popover → toast).">
          <div className="flex flex-wrap gap-4">
            {Object.entries(RADII).map(([name, cls]) => (
              <State key={name} label={cls}>
                <div className={`size-20 bg-surface ring-1 ring-border ${cls}`} />
              </State>
            ))}
          </div>
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">text-xs · meta, counts, captions</p>
            <p className="text-sm">text-sm · body and rows</p>
            <p className="text-lede font-medium tracking-tight text-muted-foreground">text-lede · I'm betting agency owners will pay for every change approved by its owner.</p>
            <p className="text-base font-medium">text-base · panel titles</p>
            <p className="text-2xl font-medium tracking-tight">text-2xl · the one page title</p>
          </div>
        </Section>

        <Section title="Button" note="Pills. One solid per screen; the dark pill and ghost for the rest.">
          <div className="flex flex-wrap items-center gap-2">
            <Button>Keep and scale</Button>
            <Button variant="outline">Check again</Button>
            <Button variant="secondary">Read</Button>
            <Button variant="ghost">Test longer</Button>
            <Button variant="destructive">Kill it</Button>
            <Button size="sm">Small</Button>
            <Button disabled>Saving…</Button>
            <Tooltip label="Settings">
              <Button variant="ghost" size="icon" aria-label="Settings">
                <Settings />
              </Button>
            </Tooltip>
            <Button className="max-w-xs">
              <span className="truncate">Ask Claude where the proof for “A change counts as done only when Strelva sees it live” went</span>
            </Button>
          </div>
        </Section>

        <Section title="Fields">
          <div className="grid gap-6 md:grid-cols-2">
            <State label="Default">
              <Input placeholder="https://yoursite.com/pricing" />
            </State>
            <State label="Long value">
              <Input defaultValue={`https://strelva.com/website-check?via=northwind&utm_source=guides&utm_campaign=${"agency-care-plans-".repeat(3)}`} />
            </State>
            <State label="Error">
              <Input aria-invalid defaultValue="not a web address" />
              <p role="alert" className="text-sm text-destructive">
                That isn't a web address. Try yoursite.com/pricing.
              </p>
            </State>
            <State label="Disabled">
              <Input disabled defaultValue="dana@northwind.studio" />
            </State>
            <State label="Textarea, long">
              <Textarea className="min-h-24" defaultValue={`${longText} ${longText}`} />
            </State>
            <State label="Saves when you leave it (Blur)">
              <Blur id="g-blur" value="Owner of a code-first agency running client sites" onSave={noop} />
            </State>
          </div>
        </Section>

        <Section title="Choice">
          <div className="flex flex-wrap items-center gap-6">
            <State label="Switch">
              <Switch checked={on} onCheckedChange={setOn} aria-label="Let Claude read Vercel" />
            </State>
            <State label="Switch, disabled">
              <Switch checked={false} disabled aria-label="Gmail (sign in first)" />
            </State>
            <State label="Segmented control">
              <SegmentedControl label="Status" value={status} onValueChange={setStatus} options={[{ value: "live", label: "Live" }, { value: "building", label: "Being built" }, { value: "idea", label: "Idea" }]} />
            </State>
          </div>
        </Section>

        <Section title="Floating" note="Only these float with a shadow: menus, tooltips, the command list, sheets, dialogs, toasts and the board's panels.">
          <div className="flex flex-wrap items-center gap-2">
            <Menu>
              <MenuTrigger render={<Button variant="outline" />}>Strelva</MenuTrigger>
              <MenuContent>
                <MenuItem>
                  <span className="flex-1">Strelva</span>
                  <span className="text-xs text-muted-foreground tabular-nums">5</span>
                </MenuItem>
                <MenuItem>
                  <span className="min-w-0 flex-1 truncate">{LONG_LABEL}</span>
                </MenuItem>
                <MenuSeparator />
                <MenuItem>
                  <Plus /> Start another product
                </MenuItem>
              </MenuContent>
            </Menu>
            <Tooltip label="Note" keys="N">
              <Button variant="outline">Tooltip with a key</Button>
            </Tooltip>
            <Tooltip label={longText}>
              <Button variant="outline">Tooltip, long</Button>
            </Tooltip>
            <Button variant="outline" onClick={() => setSheet(true)}>
              Sheet
            </Button>
            <Button variant="outline" onClick={() => toast.show("Moved “Free website check”", { label: "Undo", run: () => toast.show("Undid: Moved “Free website check”") })}>
              Toast with Undo
            </Button>
            <Button variant="outline" onClick={() => toast.show(`Deleted “${LONG_LABEL}”`)}>
              Toast, long
            </Button>
            <Button variant="outline" onClick={() => setConfirm(true)}>
              Alert dialog
            </Button>
          </div>
          <Sheet open={sheet} onOpenChange={setSheet} title="Settings" className="max-w-xl">
            <EmptyState title="A sheet: Escape or the close button goes back to the board." />
          </Sheet>
          <ConfirmDialog
            open={confirm}
            onOpenChange={setConfirm}
            title="Undo all 14 of Claude's changes?"
            description="This takes back everything in Claude's last change: 9 new cards, 4 edits, 1 removal. Your own cards stay."
            confirm="Undo all 14"
            onConfirm={() => setConfirm(false)}
          />
        </Section>

        <Section title="Proof under a sentence" note="On the canvas of real things: green when the code proves it, amber when only your docs say it or its proof changed, red when it's gone, gray when Tract couldn't check. Claude's edits show in place.">
          <div className="max-w-md space-y-4 rounded-panel bg-background p-5 shadow-card">
            <div>
              <p className="text-base text-foreground">$295 to buy. Send the kit back within 60 days of delivery and we refund $100.</p>
              <ProofLine claim={{ id: "a", text: "x", kind: "fact", status: "verified", anchor: { kind: "file", raw: "includes/order_flow.php", path: "includes/order_flow.php" }, confirmedExcerpt: "Return the kit within 60 days of delivery for a $100 refund.", currentExcerpt: "Return the kit within 60 days of delivery for a $100 refund.", confirmedOn: "2026-12-03T10:00:00Z" }} />
            </div>
            <div>
              <p className="text-base text-foreground">
                Eight motion sensors and <Tracked from="a personal review of your recordings" to="a person who reviews your first night and tells you where to move the sensors" />
              </p>
              <ProofLine claim={{ id: "b", text: "x", kind: "fact", status: "unverified", anchor: { kind: "lines", raw: "llms.txt#L17", path: "llms.txt", from: 17, to: 17 }, confirmedExcerpt: null, currentExcerpt: null }} />
            </div>
            <ProofLine claim={{ id: "c", text: "x", kind: "fact", status: "stale", anchor: { kind: "file", raw: "pricing.php", path: "pricing.php" }, confirmedExcerpt: "$25", currentExcerpt: "$29", confirmedOn: "2026-11-02T10:00:00Z" }} />
            <ProofLine claim={{ id: "d", text: "x", kind: "fact", status: "verified", anchor: { kind: "url", raw: "https://example.com", url: "https://example.com" }, confirmedExcerpt: null, currentExcerpt: null, unchecked: "the page didn't answer" }} />
          </div>
        </Section>
        <Section title="States" note="Empty and error differ in copy and action; loading keeps the shape of what's coming.">
          <div className="grid gap-4 md:grid-cols-3">
            <State label="Empty" className="min-w-0 space-y-2 rounded-panel ring-1 ring-border">
              <EmptyState title="No tools connected to Claude yet." action={<Button size="sm" variant="outline">Add a tool</Button>} />
            </State>
            <State label="Error" className="min-w-0 space-y-2 rounded-panel ring-1 ring-border">
              <ErrorState message="Can't reach Tract: the server answered 502." onRetry={noop} />
            </State>
            <State label="Error with details folded (a screen that threw, or Tract's own fault)" className="min-w-0 space-y-2 rounded-panel ring-1 ring-border">
              <ErrorState message="This screen hit a problem and stopped drawing. Your work is saved; reloading usually brings it back." retry="Reload" onRetry={noop} detail={"TypeError: Cannot read properties of undefined (reading 'label')\n    at cardView (ProductView.tsx:612:31)"} />
            </State>
            <State label="Loading" className="min-w-0 space-y-2 rounded-panel p-4 ring-1 ring-border">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-14 w-full rounded-tile" />
            </State>
          </div>
        </Section>

        <Section title="Frame, rows and labels">
          <div className="grid gap-6 md:grid-cols-2">
            <Frame label="Your repos" aside={<Button size="sm" variant="ghost">Somewhere else?</Button>}>
              <ul className="divide-y divide-border">
                <li>
                  <ListRow tile={<IconTile strong>S</IconTile>} title="strelva" sub="~/Projects/strelva · started" meta={<span>2h ago</span>} action={<Button size="sm" variant="outline">Open</Button>} />
                </li>
                <li>
                  <ListRow tile={<IconTile>N</IconTile>} title="northwind-studio-client-sites-monorepo-with-a-very-long-name" sub={`~/Code/clients/northwind/${"care-plan-".repeat(5)}`} meta={<span>3 days ago</span>} active />
                </li>
              </ul>
            </Frame>
            <div className="min-w-0 rounded-panel ring-1 ring-border">
              <SectionLabel count={3}>Ready</SectionLabel>
              <p className="px-4 pb-4 text-sm text-muted-foreground">A quiet group heading, sentence case, with a count.</p>
            </div>
          </div>
        </Section>

        <Section title="Cards on the board" note="Each card drawn as what it points at, on a soft shadow; selected in the selection blue; Claude's new cards are dashed. Comments are the only cards with their own words.">
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {(
              [
                ["Value", card("promise"), false],
                ["Fact", card("approval"), false],
                ["Selected", card("price"), true],
                ["Claude added", card("check", "added"), false],
                ["A number", card("visits"), false],
                ["Long comment", card("long"), false],
                ["Comment", card("note-1"), false],
                ["Claude's comment", card("claude-1"), false],
              ] as [string, Card, boolean][]
            ).map(([label, c, selected]) => (
              <State key={label} label={label} className="w-[260px] space-y-2">
                <StoryCard card={c} ws={ws} selected={selected} onOpen={noop} onDismiss={noop} onAct={noop} />
              </State>
            ))}
          </div>
          <State label="Copy under a card: draft, Claude suggests, empty, approved, out but untrue" className="w-[260px] space-y-1.5">
            {assets.map((a) => (
              <AssetChip key={a.id} asset={a} open={a.id === "hero"} onOpen={noop} />
            ))}
            <AssetChip asset={outUntrue} open={false} untrue onOpen={noop} />
          </State>
        </Section>

        <Section title="Numbers, facts and copy" note="Copy in its frame: a post on X with the card X draws for its link, and one over its limit. A number beside what produced it: the value, which way it moved, its last twelve as a line; with none, what would measure it and Measure. A fact with its proof as it reads now; changed, what it said then against now, with It's true, Fix the wording and Drop it.">
          <div className="grid gap-6 rounded-frame bg-canvas p-6 sm:grid-cols-2 lg:grid-cols-4">
            {LENS.map(([label, c]) => (
              <State key={label} label={label} className="w-[260px] space-y-2">
                <StoryCard card={{ node: lensNode(c), fresh: null }} ws={lensWs} selected={false} onOpen={noop} foot={lensFoot} />
              </State>
            ))}
          </div>
        </Section>

        <Section title="What a check found" note="Flags pinned to a card when someone runs a check: a dot (red, amber, gray) and a count in its corner; hover for what each says, what it rests on, and Not a problem. In Think nothing shows until a check runs.">
          <div className="grid gap-6 rounded-frame bg-canvas p-6 sm:grid-cols-2 lg:grid-cols-4">
            {(
              [
                ["Think, before a check", "approval", []],
                ["One flag", "approval", [GALLERY_FLAGS[1]]],
                ["Two, worst first", "promise", GALLERY_FLAGS],
                ["Long words", "price", [{ ...GALLERY_FLAGS[0], says: `${GALLERY_FLAGS[0].says} ${GALLERY_FLAGS[0].says}` }]],
              ] as [string, string, Flag[]][]
            ).map(([label, id, flags]) => (
              <State key={label} label={label} className="w-[260px] space-y-2 pb-3">
                <FlagsProvider value={{ visible: () => true, onClear: noop }}>
                  <StoryCard card={card(id)} ws={{ ...ws, cards: ws.cards.map((c) => (c.id === id ? { ...c, flags } : c)) }} selected={false} onOpen={noop} />
                </FlagsProvider>
              </State>
            ))}
          </div>
          <State label="Open on hover" className="w-80">
            <div className="rounded-panel bg-background shadow-float ring-1 ring-border">
              <FlagList flags={GALLERY_FLAGS} onClear={noop} />
            </div>
          </State>
        </Section>

        <Section title="The bet and Claude's change" note="The bet card in the Claude tab when nothing is selected; Claude's last change above it, edit by edit, until you keep or undo it.">
          <div className="grid grid-cols-[minmax(0,1fr)] gap-6 rounded-frame bg-canvas p-6 md:grid-cols-2">
            <State label="Bet, 3 of 10 with days left" className="max-w-[360px] min-w-0">
              <BetCard product="strelva" gtm="Agencies first" bet={{ ...bet, says: "Agency owners pay $49/mo for owner approval", test: { by: "2027-01-05", pass: "10 paying agencies" }, count: { n: 3, on: "2026-12-01" }, tally: [{ on: "2026-11-24", n: 1 }, { on: "2026-12-01", n: 3 }], checkpoints: [{ by: "2026-12-28", atLeast: 5 }] }} onChanged={noop} onEdit={noop} />
            </State>
            <State label="Claude's change" className="max-w-[360px] min-w-0">
              <ChangeReview change={{ at: "2026-12-04T10:00:00Z", by: "claude", why: "Make agents the front door.", added: ["check"], changed: ["note-1"], removed: [], kept: ["promise"] }} nodes={ws.architecture.nodes} settled={false} busy={false} now={Date.parse("2026-12-04T10:05:00Z")} onSelect={noop} onKeep={noop} onUndo={noop} />
            </State>
            <State label="Bet that missed a checkpoint" className="max-w-[360px] min-w-0">
              <BetCard product="strelva" gtm="Freelancers" bet={{ ...bet, says: "Freelancers pay $19/mo for client approvals", test: { by: "2027-01-05", pass: "10 paying freelancers" }, count: { n: 1, on: "2026-11-28" }, tally: [{ on: "2026-11-28", n: 1 }], checkpoints: [{ by: "2026-12-01", atLeast: 3 }] }} onChanged={noop} onEdit={noop} />
            </State>
          </div>
        </Section>

        <Section title="Review the run" note="One run as one review: its board changes with the words before and after, the proposals it filed with their ripple through the copy that names the value, the copy it suggested in its frame, its code changes with the pull request. Keep and Undo for the run at the foot.">
          <div className="grid gap-6 md:grid-cols-2">
            <State label="A run with every part">
              <div className="flex h-[1240px] max-w-xl flex-col overflow-hidden rounded-panel bg-background ring-1 ring-border">
                <RunReviewBody review={runReview} now={Date.parse("2026-12-04T10:05:00Z")} onCard={noop} onInbox={noop} onKeep={noop} onUndo={noop} busy={false} />
              </div>
            </State>
            <State label="Kept, board changes only">
              <div className="flex h-[420px] max-w-xl flex-col overflow-hidden rounded-panel bg-background ring-1 ring-border">
                <RunReviewBody review={{ ...runReview, run: { ...runReview.run, settled: true }, proposals: [], copy: [], code: [] }} now={Date.parse("2026-12-04T10:05:00Z")} onCard={noop} onInbox={noop} onKeep={noop} onUndo={noop} busy={false} />
              </div>
            </State>
          </div>
        </Section>

        <Section title="Waiting on you (Decisions)" note="One list, two densities: wide on the home and wide lists, narrow in the panel, the Inbox and on a phone.">
          <div className="grid gap-6 md:grid-cols-2">
            <State label="Wide, five kinds, the first leading">
              <Decisions density="wide" lead label="Waiting on you" product="strelva" items={waiting} bet={bet} actions={actions} onChanged={noop} />
            </State>
            <div className="space-y-6">
              <State label="Narrow, leading, at most four">
                <Decisions density="narrow" lead limit={4} label="Start here" product="strelva" items={waiting} bet={bet} actions={actions} onChanged={noop} onOpen={noop} onMore={noop} moreLabel={(n) => `+${n} in the Inbox`} />
              </State>
              <State label="One item opened: keep or kill">
                <Decisions density="narrow" full lead label="Waiting on you" product="strelva" items={item("call-1")} bet={bet} actions={actions} onChanged={noop} />
              </State>
              <State label="One item opened, long text">
                <Decisions density="narrow" full lead label="Waiting on you" product="strelva" items={item("find-7")} bet={bet} actions={actions} onChanged={noop} />
              </State>
              <State label="Empty">
                <Decisions density="narrow" label="Waiting on you" product="strelva" items={[]} bet={bet} actions={actions} onChanged={noop} empty="Nothing waits on you." />
              </State>
            </div>
          </div>
        </Section>

        <Section title="Above the bar" note="The queue, Claude's last change and an error, stacked over the bar. Panels are non-modal dialogs.">
          <div className="grid gap-6 md:grid-cols-2">
            <State label="Queue">
              <Above id="g-queue" title="1 of 5" onClose={noop}>
                <Decisions density="narrow" full lead label="Waiting on you" product="strelva" items={item("copy-hero")} bet={bet} actions={actions} onChanged={noop} />
              </Above>
            </State>
            <State label="Queue, all clear">
              <Above id="g-clear" title="Waiting on you" onClose={noop}>
                <p className="py-2 text-base font-medium">All clear.</p>
              </Above>
            </State>
            <State label="Claude's last change, and an error">
              <div className="flex flex-col gap-2">
                <AboveLine>
                  <span className="min-w-0 truncate">Claude added 2 cards, changed 1 card</span>
                  <Button size="sm" variant="ghost">
                    Keep them
                  </Button>
                  <Button size="sm" variant="ghost">
                    Undo
                  </Button>
                </AboveLine>
                <AboveLine tone="error" className="w-full justify-between">
                  <span className="min-w-0 break-words">Couldn't save the board: the .tract file changed on disk since Tract read it. Reload to see both.</span>
                  <Button size="sm" variant="ghost">
                    Dismiss
                  </Button>
                </AboveLine>
              </div>
            </State>
            <State label="Conversation: done, running, failed">
              <Above id="g-talk" title="Strelva" onClose={noop}>
                <Conversation requests={requests} arch={ws.architecture} runner={ws.runner} onChanged={noop} onError={noop} />
              </Above>
            </State>
            <State label="Conversation: an ask with no agent connected">
              <Above id="g-talk-none" title="Strelva" onClose={noop}>
                <Conversation requests={[unanswered]} arch={ws.architecture} runner={null} onChanged={noop} onError={noop} />
              </Above>
            </State>
          </div>
        </Section>

        <Section title="The editor" note="Opens beside its card; here, shown in place. A fact: its status, where its proof is, the whole excerpt (what changed, when it did) and the copy that cites it. A value, changed in place, with the copy that uses it. A comment with nothing yet.">
          <div className="flex flex-wrap items-start gap-6">
            <EditorShell c={card("approval")} title="Nothing goes live without the owner's yes" />
            <EditorShell c={card("check")} title="A change counts as done only when Strelva sees it live" />
            <EditorShell c={card("promise")} title="Promise" />
            <EditorShell c={card("long")} title={LONG_LABEL} />
          </div>
        </Section>

        <Section title="Loading the product" note="The canvas, cards in lanes and the bar; below 1024px, the stacked lists.">
          <div className="relative flex h-[520px] overflow-hidden rounded-panel ring-1 ring-border">
            <ProductViewSkeleton />
          </div>
        </Section>

        <Section title="Empty product" note="No cards yet: one action, Claude drafts the board from the code; while it does, its live step.">
          <div className="rounded-panel ring-1 ring-border">
            <EmptyBoard product={empty.product} runner={empty.runner} requests={[]} onReload={noop} />
          </div>
          <div className="mt-3 rounded-panel ring-1 ring-border">
            <EmptyBoard product={empty.product} runner={empty.runner} requests={[drafting]} onReload={noop} />
          </div>
          <div className="mt-3 rounded-panel py-4 ring-1 ring-border">
            <EmptyBoard product={empty.product} runner={null} requests={[draftWaiting]} onReload={noop} onAdd={noop} />
          </div>
        </Section>
        <FramesGallery Section={Section} State={State} />

        <Section title="A race" note="Arms side by side in one frame: each arm's letter and number over its column, the verdict beside the frame's name. Keep stays quiet until an arm leads past 95%, then it's the one solid button.">
          <div className="grid gap-6">
            {RACES.map(([label, view, frame, far]) => (
              <State key={label} label={label} className="max-w-full overflow-x-auto">
                {/* Far out, the frame draws at 1/far of its size and its head stays at screen size. */}
                <div className="relative mt-10 h-[140px] shrink-0 rounded-[14px] border border-dashed border-(--frame-line) bg-background/35" style={{ width: frame.size[0] / far }}>
                  <span className="absolute bottom-full left-0 mb-1.5 text-xs font-medium whitespace-nowrap text-muted-foreground">{frame.label}</span>
                  <div className="absolute top-0 left-0 origin-top-left" style={{ width: frame.size[0], height: 140, transform: `scale(${1 / far})` }}>
                    <RaceHead race={view} frame={frame} scale={far} onKeep={noop} />
                  </div>
                </div>
              </State>
            ))}
          </div>
        </Section>
      </main>
      <Toaster />
    </div>
  );
}
