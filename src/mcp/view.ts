// The agent's visual surface (docs/explorations/visual-canvas.md, section 4): what the person is looking
// at (get_view, with a picture of it on request), new cards placed where they are without landing on
// anything (place_cards), and a card pointed at a value, a piece of copy, a fact or a number (bind_card).
// Every write lands as the agent's change in its run, like propose_architecture's: the person keeps or
// undoes it. Nothing here approves, confirms, commits or sends (docs/adr/0001).

import { mkdirSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Gtm } from "../app.ts";
import { kindForFrame } from "../canvas/view.ts";
import { NAMED_VALUE, sizeOf, type BoardCard, type CardRef, type FrameId, type NamedValueId, type NumberSource, type Point } from "../core/cards.ts";
import type { BoardOp, NewCard } from "../core/boardops.ts";
import { DEFAULT_FRAME, FRAMES } from "../core/distribution.ts";
import { OUTCOME_KINDS } from "../core/outcomes.ts";
import { placeAll, freeSpots, rectOf, touches, type Placement, type ToPlace, type ViewBox } from "../core/placement.ts";
import { freeId } from "../core/think.ts";
import { ASSET_CHANNEL, ASSET_KIND_LABEL, isRefKind, NODE_KINDS, SURFACE_TYPES, type ArchEdge, type ArchNode, type Architecture, type Asset } from "../core/types.ts";
import { stateDir } from "../server/launch.ts";
import { GtmError } from "../shared/errors.ts";

const out = <T extends object>(v: T) => ({ content: [{ type: "text" as const, text: JSON.stringify(v, null, 2) }], structuredContent: v as unknown as Record<string, unknown> });
// Most cards one place_cards call adds: enough for a layout, too few to flood the board.
export const PLACE_MAX = 12;
// How many pictures of views stay in the state folder.
const PICTURES_KEPT = 20;
const takenAt = (file: string): number => Number(/-(\d+)\.png$/.exec(file)?.[1] ?? 0);

export interface ViewDeps {
  who: (agent: string) => string;
  runOf: (product: string, agent: string, request?: number) => Promise<string>;
  logRun: (product: string, agent: string, inputs: string[], outputs: string[]) => Promise<void>;
  // Takes the picture of a view; tests pass their own. Without one, Playwright's Chromium is used.
  picture?: TakePicture;
}

// ------------------------------------------------------------------ the picture

export const NO_PICTURE_BROWSER = "A picture of the view needs Playwright's Chromium on this machine (pnpm exec playwright install chromium). The view's cards and clear spots are still here.";

export interface PictureAsk {
  product: string;
  origin: string;
  view: { x: number; y: number; zoom: number };
  screen: [number, number];
  layout: string;
  mode: string;
  file: string;
}
export type TakePicture = (a: PictureAsk) => Promise<void>;

// Opens the running app at the person's view, in a browser the size of theirs, waits for the board and
// pictures the canvas. The page opens with ?view=, which places the board and keeps it from posting its
// own view or tidying the board.
export const pictureWithPlaywright: TakePicture = async (a) => {
  type Locator = { first(): Locator; waitFor(o: object): Promise<void>; screenshot(o: object): Promise<Buffer> };
  type Page = { goto(url: string, o: object): Promise<unknown>; waitForTimeout(ms: number): Promise<void>; locator(s: string): Locator; addInitScript(fn: (arg: Record<string, string>) => void, arg: Record<string, string>): Promise<void> };
  type Browser = { newContext(o: object): Promise<{ newPage(): Promise<Page> }>; close(): Promise<void> };
  const pw = (await import("@playwright/test").catch(() => null)) as { chromium: { launch(o: object): Promise<Browser> } } | null;
  if (!pw) throw new Error(NO_PICTURE_BROWSER);
  const browser = await pw.chromium.launch({ headless: true }).catch(() => {
    throw new Error(NO_PICTURE_BROWSER);
  });
  try {
    const ctx = await browser.newContext({ viewport: { width: a.screen[0], height: a.screen[1] }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    // The person's layout and mode, and the board marked sorted, so opening it here changes nothing.
    await page.addInitScript(
      (s) => {
        for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
      },
      { "tract:layout": a.layout, "tract:mode": a.mode, [`tract:laid-out:${a.product}`]: "1", [`tract:sections-filled:${a.product}`]: "1" },
    );
    const at = `${Math.round(a.view.x)},${Math.round(a.view.y)},${a.view.zoom.toFixed(3)}`;
    await page.goto(`${a.origin}/?view=${at}#/p/${encodeURIComponent(a.product)}`, { waitUntil: "load", timeout: 20_000 });
    const board = page.locator('[aria-label^="The board."]').first();
    await board.waitFor({ state: "visible", timeout: 15_000 });
    // Cards rise in and fonts arrive just after the board does.
    await page.waitForTimeout(900);
    await board.screenshot({ path: a.file, type: "png" });
  } finally {
    await browser.close().catch(() => undefined);
  }
};

// ------------------------------------------------------------------ inputs

const Slug = z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "use lowercase-with-dashes").max(60);
const PointIn = z.tuple([z.number().finite(), z.number().finite()]);
const NumberSourceIn = z.union([
  z.object({ from: z.literal("results"), asset: Slug, kind: z.enum(OUTCOME_KINDS).optional() }),
  z.object({ from: z.literal("reading"), card: Slug, label: z.string().min(1).max(120) }),
  z.object({ from: z.literal("bet") }),
]);
const NamedValueIn = z
  .string()
  .regex(NAMED_VALUE, "promise, price, offer or fact:<id>")
  .transform((v) => v as NamedValueId);
const PlaceIn = z
  .object({
    near: z.string().max(80).optional().describe("A card id: just right of it, lower down when taken."),
    into: z.string().max(80).optional().describe("A frame's id or label, or a section's name (Market, Product, Presence, Distribution, Growth)."),
    at: PointIn.optional().describe("A point in board units; moved down when a card is there."),
    view: z.literal(true).optional().describe("The largest clear spot in the person's view (the default)."),
  })
  .describe("Where it goes: one of near, into, at or view. Left out, it goes in the person's view.");
const CardIn = z.object({
  kind: z.enum(NODE_KINDS),
  id: Slug.optional().describe("Its id; left out, one is made from its words."),
  // note
  text: z.string().min(1).max(280).optional().describe("A note's words."),
  on: z.string().max(80).optional().describe("A note: the card it's a comment on."),
  // named
  value: NamedValueIn.optional().describe("A value card: promise, price, offer, or fact:<claim id>."),
  // copy
  asset: Slug.optional().describe("A copy card: the copy it shows (an id from get_assets)."),
  frame: z.enum(FRAMES).optional().describe("A copy card: the real place it's drawn in."),
  draft: z
    .object({ title: z.string().max(300).optional(), subject: z.string().max(300).optional(), body: z.string().min(1).max(20_000) })
    .optional()
    .describe("A copy card: new words, filed as your suggestion for the person to approve."),
  // fact
  claim: z.string().max(80).optional().describe("A fact card: the claim id from get_offer."),
  // number
  source: NumberSourceIn.optional().describe("A number card: results for a piece of copy, a tool's reading on a card, or the bet's count."),
  // the map's kinds
  label: z.string().max(200).optional(),
  notes: z.string().max(1000).optional(),
  surface: z.enum(SURFACE_TYPES).optional(),
  subject: z.string().max(60).optional(),
  place: PlaceIn.optional(),
});
type CardInput = z.infer<typeof CardIn>;
const RefIn = z.union([
  z.object({ to: z.literal("named"), value: NamedValueIn }),
  z.object({ to: z.literal("copy"), asset: Slug, frame: z.enum(FRAMES) }),
  z.object({ to: z.literal("fact"), claim: z.string().min(1).max(80) }),
  z.object({ to: z.literal("number"), source: NumberSourceIn }),
]);

const placementOf = (p: CardInput["place"]): Placement => (p?.near ? { near: p.near } : p?.into ? { into: p.into } : p?.at ? { at: p.at } : { view: true });

// What a resolved card reads as, in a few words.
export const titleOf = (c: BoardCard): string => {
  switch (c.kind) {
    case "note":
      return c.text;
    case "named":
      return `${c.label}: ${c.reads}`;
    case "copy":
      return c.shown.title || c.title || c.asset;
    case "fact":
      return c.text;
    case "number":
      return c.label;
    case "missing":
      return c.says;
    default:
      return c.node.label;
  }
};

// ------------------------------------------------------------------ the tools

export const registerViewTools = (server: McpServer, gtm: Gtm, d: ViewDeps): void => {
  const noCard = (id: string) => new GtmError(`No card "${id}" on the board. get_architecture lists the cards.`, 400, "no_card");
  const claimIds = async (product: string): Promise<Set<string>> => {
    const o = await gtm.truth.offer(product);
    return new Set([...o.claims, ...o.pricingTiers, ...o.held].map((c) => c.id));
  };

  server.registerTool(
    "get_view",
    {
      title: "See what the person is looking at",
      description:
        "Read-only. What the person has in view in the Tract app right now, so you work where they are: the GTM (page), Think or Run (mode), the layout, the part of the board in view in board units (viewport, with its zoom), what they've selected, the card open in their panel, the cards in view with their real sizes and how many flags each has (inView), and the clear spots in view, largest first (free), where place_cards with view puts new cards. open is false when the app hasn't been open for two minutes: viewport and selection are then null and place_cards places right of the board. picture: true also takes a PNG of their view and returns its path on this machine, to judge a layout by eye. Positions are the Map's: Flow, Tree and List place cards for viewing only.",
      inputSchema: z.object({ product: z.string(), picture: z.boolean().optional() }),
    },
    async ({ product, picture }) => {
      const seen = await gtm.views.latest(product);
      const ws = await gtm.workspace(product);
      const board = ws.architecture;
      if (!seen) return out({ page: ws.page, open: false, mode: "run", layout: "map", viewport: null, selection: null, card: null, inView: [], free: [], ...(picture ? { problem: "The app isn't open, so there's no view to picture. open_board opens it." } : {}) });
      const v = seen.viewport;
      const box: ViewBox | null = v ? { x: v.x, y: v.y, w: v.w, h: v.h } : null;
      const viewRect = box ? { at: [box.x, box.y] as Point, size: [box.w, box.h] as Point } : null;
      const inView = viewRect
        ? ws.cards
            .filter((c) => {
              const n = board.nodes.find((x) => x.id === c.id);
              return n && touches(rectOf(n), viewRect, 0);
            })
            .map((c) => {
              const n = board.nodes.find((x) => x.id === c.id) as ArchNode;
              return { id: c.id, kind: n.kind, title: titleOf(c).slice(0, 160), at: c.at, size: sizeOf(n), flags: c.flags.length };
            })
        : [];
      const free = box && seen.layout === "map" ? freeSpots(box, board.nodes.map(rectOf)) : [];
      let shot: { picture?: string; problem?: string } = {};
      if (picture) {
        if (!v || !seen.origin) shot = { problem: v ? "The app that sent this view isn't on this machine's loopback address, so it can't be pictured." : "The person is on the List, which has no viewport to picture." };
        else {
          const dir = join(stateDir(), "views");
          mkdirSync(dir, { recursive: true });
          // Only the latest few pictures are kept: each is for one look, not a record.
          for (const old of readdirSync(dir).filter((f) => f.endsWith(".png")).sort((a, b) => takenAt(b) - takenAt(a)).slice(PICTURES_KEPT - 1)) rmSync(join(dir, old), { force: true });
          const file = join(dir, `${product}-${Date.now()}.png`);
          try {
            await (d.picture ?? pictureWithPlaywright)({ product, origin: seen.origin, view: v, screen: seen.screen ?? [1440, 900], layout: seen.layout, mode: seen.mode, file });
            shot = { picture: file };
          } catch (e) {
            shot = { problem: e instanceof Error && e.message === NO_PICTURE_BROWSER ? NO_PICTURE_BROWSER : `Couldn't take the picture: ${e instanceof Error ? e.message : String(e)}` };
          }
        }
      }
      return out({
        page: seen.page || ws.page,
        open: true,
        mode: seen.mode,
        layout: seen.layout,
        viewport: v,
        selection: seen.selection,
        card: seen.card,
        inView,
        free,
        ...(seen.layout !== "map" ? { note: `The person is on ${seen.layout[0]?.toUpperCase()}${seen.layout.slice(1)}: its positions are for viewing only, so free and place_cards use the Map's.` } : {}),
        ...(seen.page && seen.page !== ws.page ? { note: `The app shows the GTM "${seen.page}"; your writes land on the open one, "${ws.page}".` } : {}),
        ...shot,
      });
    },
  );

  server.registerTool(
    "place_cards",
    {
      title: "Place cards on the board",
      description: `Add up to ${PLACE_MAX} cards where the person can see them, without landing on anything: each is measured at its real size, never overlaps a card already there or another you place, and no card already on the board moves. Kinds: note (text, optionally on: a card it comments on), named (value: promise, price, offer or fact:<id>, shown as the open GTM says it), copy (asset: an existing piece of copy, or draft: new words filed as your suggestion for the person to approve; frame: the real place it's drawn in, like hero-desktop, email-inbox or x-post), fact (claim: an id from get_offer), number (source: results for a piece of copy, a tool's reading on a card, or the bet), or any map kind with a label. place: near a card, into a frame or section (Market, Product, Presence, Distribution, Growth), at a point, or view (the default: the largest clear spot in the person's view, from get_view). link draws lines between new or existing cards (label: backs, because, conflicts, opening, or a plain word). It lands as your change in the current run: the person keeps or undoes it. Returns each card's id, position and size, and anything skipped with why. Say in why what you're laying out, in one plain sentence.`,
      inputSchema: z.object({
        product: z.string(),
        cards: z.array(CardIn).min(1).max(PLACE_MAX),
        link: z.array(z.object({ from: z.string().max(80), to: z.string().max(80), label: z.string().max(40).optional() })).max(24).optional(),
        why: z.string().min(1).max(200),
        agent: z.string().default("agent"),
        request_id: z.number().int().optional(),
      }),
    },
    async ({ product, cards, link, why, agent: named, request_id }) => {
      if (cards.length > PLACE_MAX) throw new GtmError(`At most ${PLACE_MAX} cards a call, so the board isn't flooded. Place the most useful ones first.`, 400, "too_many");
      const agent = d.who(named);
      const board = structuredClone(await gtm.truth.architecture(product));
      const assets = await gtm.assets.list(product);
      const claims = await claimIds(product);
      const skipped: { id: string; why: string }[] = [];
      // Ids are taken in turn, so two new cards never share one.
      const naming: Architecture = { ...board, nodes: [...board.nodes] };
      const ready: { node: ArchNode; draft?: { title: string; body: string }; place: Placement }[] = [];
      const assetTaken = new Set(assets.map((a) => a.id));
      for (const c of cards) {
        const base = c.id ?? c.label ?? c.text ?? (c.value ? c.value.replace(/^fact:/, "") : undefined) ?? c.asset ?? c.claim ?? (c.frame ? `${c.frame}-copy` : undefined) ?? c.kind;
        const id = c.id ?? freeId(naming, base);
        if (naming.nodes.some((n) => n.id === id)) {
          skipped.push({ id, why: `"${id}" is on the board already. Leave id out for a new one, or use bind_card to change what it shows.` });
          continue;
        }
        const fail = (why: string) => skipped.push({ id, why });
        const node: ArchNode = { id, kind: c.kind, label: "", status: "idea", by: "claude" };
        let draft: { title: string; body: string } | undefined;
        if (c.kind === "note") {
          if (!c.text?.trim()) {
            fail("A note needs text.");
            continue;
          }
          if (c.on && !naming.nodes.some((n) => n.id === c.on)) {
            fail(`No card "${c.on}" for the note to be on.`);
            continue;
          }
          Object.assign(node, { label: c.text.trim(), ...(c.on ? { on: c.on } : {}) });
        } else if (c.kind === "named") {
          if (!c.value) {
            fail("A value card needs value: promise, price, offer or fact:<id>.");
            continue;
          }
          if (c.value.startsWith("fact:") && !claims.has(c.value.slice(5))) {
            fail(`No fact "${c.value.slice(5)}". get_offer lists them.`);
            continue;
          }
          node.value = c.value;
        } else if (c.kind === "copy") {
          if (c.draft) {
            if (!c.frame) {
              fail("New copy needs a frame: where it's read (hero-desktop, email-inbox, x-post…).");
              continue;
            }
            node.frame = c.frame;
            let aid = id;
            for (let i = 2; assetTaken.has(aid); i++) aid = `${id}-${i}`;
            assetTaken.add(aid);
            node.copy = aid;
            draft = { title: (c.draft.title ?? c.draft.subject ?? "").trim(), body: c.draft.body.trim() };
          } else if (c.asset) {
            const a = assets.find((x) => x.id === c.asset);
            if (!a) {
              fail(`No copy "${c.asset}". get_assets lists it, or pass draft for new words.`);
              continue;
            }
            node.copy = a.id;
            node.frame = c.frame ?? DEFAULT_FRAME[ASSET_CHANNEL[a.kind]];
          } else {
            fail("A copy card needs asset (existing copy) or draft (new words).");
            continue;
          }
        } else if (c.kind === "fact") {
          if (!c.claim || !claims.has(c.claim)) {
            fail(c.claim ? `No fact "${c.claim}". get_offer lists them.` : "A fact card needs claim.");
            continue;
          }
          node.claim = c.claim;
        } else if (c.kind === "number") {
          const s = c.source as NumberSource | undefined;
          if (!s) {
            fail("A number card needs source.");
            continue;
          }
          if (s.from === "results" && !assets.some((a) => a.id === s.asset) && !ready.some((r) => r.node.copy === s.asset)) {
            fail(`No copy "${s.asset}" to count results for.`);
            continue;
          }
          if (s.from === "reading" && !naming.nodes.some((n) => n.id === s.card)) {
            fail(`No card "${s.card}" whose reading it would show.`);
            continue;
          }
          node.source = s;
          if (c.label?.trim()) node.label = c.label.trim();
        } else {
          if (!c.label?.trim() && !c.subject) {
            fail(`A ${c.kind} card needs a label (or a subject to show).`);
            continue;
          }
          if (c.kind === "surface" && !c.surface) {
            fail("A surface needs a surface type.");
            continue;
          }
          Object.assign(node, { label: c.label?.trim() ?? "", ...(c.notes?.trim() ? { notes: c.notes.trim() } : {}), ...(c.surface ? { surface: c.surface } : {}), ...(c.subject ? { subject: c.subject } : {}) });
        }
        naming.nodes.push(node);
        ready.push({ node, ...(draft ? { draft } : {}), place: placementOf(c.place) });
      }

      // Where each goes: in the person's view when the app is open on the Map, else right of the board.
      const seen = await gtm.views.latest(product);
      const view: ViewBox | null = seen?.viewport && seen.layout === "map" ? { x: seen.viewport.x, y: seen.viewport.y, w: seen.viewport.w, h: seen.viewport.h } : null;
      const asks: ToPlace[] = ready.map((r) => ({ id: r.node.id, kind: r.node.kind, ...(r.node.frame ? { frame: r.node.frame } : {}), place: r.place }));
      const where = placeAll(board, asks, view);
      skipped.push(...where.skipped);
      const at = new Map(where.placed.map((p) => [p.id, p]));
      let landing = ready.filter((r) => at.has(r.node.id));

      // New words are filed as suggestions first: words over a hard limit come back here, and that card is skipped.
      const runId = await d.runOf(product, agent, request_id);
      const page = (await gtm.truth.pages(product)).page;
      for (const r of landing) {
        if (!r.draft || !r.node.copy || !r.node.frame) continue;
        try {
          const kind = kindForFrame(r.node.frame);
          // Filed without its card, which isn't on the board yet; it's tied to the card once the card lands.
          const a: Asset = await gtm.assets.suggest(product, r.node.copy, { kind, card: null, title: r.draft.title, body: r.draft.body, why: why.trim(), by: named, run: runId });
          await gtm.activity.record(product, { page, who: agent, kind: "copy", said: `Suggested words for ${a.title.trim() || r.draft.title ? `“${(r.draft.title || a.title).trim()}”` : `the ${ASSET_KIND_LABEL[kind].toLowerCase()}`}`, cards: [r.node.id], run: runId });
        } catch (e) {
          skipped.push({ id: r.node.id, why: e instanceof Error ? e.message : String(e) });
          r.node.copy = undefined;
        }
      }
      landing = landing.filter((r) => r.node.kind !== "copy" || r.node.copy);
      const ids = new Set([...board.nodes.map((n) => n.id), ...landing.map((r) => r.node.id)]);
      const lines: ArchEdge[] = [];
      for (const l of link ?? []) {
        if (!ids.has(l.from) || !ids.has(l.to)) {
          skipped.push({ id: `${l.from}->${l.to}`, why: `A link joins two cards on the board: ${!ids.has(l.from) ? l.from : l.to} isn't one.` });
          continue;
        }
        if (l.from === l.to || board.edges.some((e) => (e.from === l.from && e.to === l.to) || (e.from === l.to && e.to === l.from)) || lines.some((e) => e.from === l.from && e.to === l.to)) {
          skipped.push({ id: `${l.from}->${l.to}`, why: "Those two cards are already joined (or it's one card)." });
          continue;
        }
        lines.push({ from: l.from, to: l.to, ...(l.label?.trim() ? { label: l.label.trim() } : {}) });
      }
      if (!landing.length && !lines.length) return out({ placed: [], skipped, changed: false });

      await gtm.baseline(product);
      const settled = await gtm.trusted(product);
      const nodes = landing.map((r) => ({ ...r.node, at: (at.get(r.node.id) as { at: Point }).at }));
      // One batch of ops against the board's revision: each card added where placeAll found room, then the lines.
      const card = (n: ArchNode): NewCard => Object.fromEntries(Object.entries(n).filter(([k]) => k !== "at" && k !== "by" && k !== "pinned")) as NewCard;
      const ops: BoardOp[] = [...nodes.map((n): BoardOp => ({ op: "add", card: card(n), place: { at: n.at } })), ...lines.map((l): BoardOp => ({ op: "link", from: l.from, to: l.to, ...(l.label ? { label: l.label } : {}) }))];
      const res = await gtm.truth.applyOps(product, { base: await gtm.truth.rev(product), ops, by: named, why: why.trim(), run: runId }, { settled });
      if (!res.ok) throw new GtmError(`${res.cards.join(", ")} left the board while placing, so nothing was placed. Read the board again and retry.`, 409, "card_gone");
      const change = res.change;
      for (const r of landing) if (r.draft && r.node.copy) await gtm.assets.save(product, r.node.copy, { card: r.node.id });
      await gtm.observe(product, agent, { run: runId });
      if (request_id) await gtm.requests.attach(request_id, `${why.trim()} (placed ${nodes.length} card${nodes.length === 1 ? "" : "s"}.)`, named);
      await d.logRun(product, named, [], [`board:${change.at || "unchanged"}`, ...landing.flatMap((r) => (r.draft && r.node.copy ? [`asset:${r.node.copy}`] : []))]);
      return out({
        placed: landing.map((r) => {
          const p = at.get(r.node.id) as { at: Point; size: Point; note?: string };
          return { id: r.node.id, kind: r.node.kind, at: res.placed[r.node.id] ?? p.at, size: p.size, ...(r.node.copy && r.draft ? { copy: r.node.copy, suggested: true } : {}), ...(p.note ? { note: p.note } : {}) };
        }),
        lines: lines.map((l) => `${l.from}->${l.to}`),
        skipped,
        inView: Boolean(view),
        rev: res.rev,
      });
    },
  );

  server.registerTool(
    "bind_card",
    {
      title: "Point a card at a value, copy, fact or number",
      description:
        "Change what one of your cards shows: a named value (to: named, value: promise, price, offer or fact:<id>), a piece of copy in a frame (to: copy, asset, frame: hero-desktop, email-inbox, x-post…; also moves a copy card to another frame), a fact (to: fact, claim), or a number (to: number, source: results for a piece of copy, a tool's reading on a card, or the bet). The card's kind must match, or it's a note, which becomes that kind. The target must exist. Only your own cards: a card the person wrote or edited (by: you) is refused; comment_on_board on it instead. Binding a fact's proof to code is propose_claim_change, not this. It lands as your change in the current run and the person can undo it. Returns the card as it now reads.",
      inputSchema: z.object({ product: z.string(), card: z.string().max(80), to: RefIn, why: z.string().min(1).max(200), agent: z.string().default("agent"), request_id: z.number().int().optional() }),
    },
    async ({ product, card, to, why, agent: named, request_id }) => {
      const ref = to as CardRef;
      const board = structuredClone(await gtm.truth.architecture(product));
      const n = board.nodes.find((x) => x.id === card);
      if (!n) throw noCard(card);
      if (n.by !== "claude") throw new GtmError(`"${card}" is the person's card (by: you), so it stays as they made it. Say what you'd point it at with comment_on_board instead.`, 409, "theirs");
      if (n.kind !== ref.to && n.kind !== "note") throw new GtmError(`"${card}" is a ${n.kind} card; it can only show a ${n.kind === "named" ? "value" : n.kind}. Place a new ${ref.to} card with place_cards instead.`, 400, "wrong_kind");
      // The target has to be there: a card never points at nothing.
      if (ref.to === "named" && ref.value.startsWith("fact:") && !(await claimIds(product)).has(ref.value.slice(5))) throw new GtmError(`No fact "${ref.value.slice(5)}". get_offer lists them.`, 400, "no_fact");
      if (ref.to === "fact" && !(await claimIds(product)).has(ref.claim)) throw new GtmError(`No fact "${ref.claim}". get_offer lists them.`, 400, "no_fact");
      if (ref.to === "copy" && !(await gtm.assets.list(product)).some((a) => a.id === ref.asset)) throw new GtmError(`No copy "${ref.asset}". get_assets lists it.`, 400, "no_copy");
      if (ref.to === "number") {
        const s = ref.source;
        if (s.from === "results" && !(await gtm.assets.list(product)).some((a) => a.id === s.asset)) throw new GtmError(`No copy "${s.asset}" to count results for.`, 400, "no_copy");
        if (s.from === "reading" && !board.nodes.some((x) => x.id === s.card)) throw noCard(s.card);
      }
      const wasNote = n.kind === "note";
      const bound: ArchNode = { ...n, kind: ref.to, value: undefined, copy: undefined, frame: undefined, claim: undefined, source: undefined, ...(wasNote ? { label: "", on: undefined, act: undefined } : {}) };
      if (ref.to === "named") bound.value = ref.value;
      else if (ref.to === "copy") Object.assign(bound, { copy: ref.asset, frame: ref.frame as FrameId });
      else if (ref.to === "fact") bound.claim = ref.claim;
      else bound.source = ref.source;
      // Only the pointer changes: a lens card's words come from what it points at.
      const clean = Object.fromEntries(Object.entries(bound).filter(([, v]) => v !== undefined)) as unknown as ArchNode;
      if (!isRefKind(clean.kind)) throw new GtmError("A card can only point at a value, copy, a fact or a number.", 400, "wrong_kind");
      const agent = d.who(named);
      const runId = await d.runOf(product, agent, request_id);
      await gtm.baseline(product);
      const settled = await gtm.trusted(product);
      // A bind op against the board's revision; a note that becomes a lens card drops its words and what it was on.
      const ops: BoardOp[] = [{ op: "bind", card, to: ref }, ...(wasNote ? [{ op: "words", card, label: "" } as BoardOp, { op: "edit", card, unset: ["on", "act"] } as BoardOp] : [])];
      const r = await gtm.truth.applyOps(product, { base: await gtm.truth.rev(product), ops, by: named, why: why.trim(), run: runId }, { settled });
      if (!r.ok) throw noCard(card);
      await gtm.observe(product, agent, { run: runId });
      if (request_id) await gtm.requests.attach(request_id, why.trim(), named);
      await d.logRun(product, named, [`card:${card}`], [`card:${card}`]);
      const resolved = (await gtm.workspace(product)).cards.find((c) => c.id === card);
      return out({ card: resolved ?? null, ...(wasNote ? { was: "note" } : {}), rev: r.rev });
    },
  );
};
