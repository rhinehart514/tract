// The app's one way to the server. Paths, inputs and answers come from the server's own
// routes (AppType), so a route that changes shape stops this file compiling. Each answer
// is also checked against the domain type the views use: if the two drift, it fails here.

import { hc } from "hono/client";
import { z } from "zod";
import type { Verdict } from "@core/checks.ts";
import type { Decision, DecisionSource } from "@core/decide.ts";
import type { Relationship } from "@core/relationships.ts";
import type { Outcome } from "@core/outcomes.ts";
import type { Things } from "@core/things.ts";
import type { BoardOp, OpResult, Rev } from "@core/boardops.ts";
import type { Flag, FlagCheck } from "@core/cards.ts";
import type { FrameFork, ShipDiff, ShipHow, ShipResult } from "@core/ship.ts";
import type { FrameValue } from "@core/types.ts";
import type { Scoreboard } from "@core/live.ts";
import type { WideFrame, WideView } from "@core/wide.ts";
import type { Asset, AssetKind, AgentRequest, CodeChange, Bet, Connector, GtmChecks, PortfolioRow, Snapshot, You, SurfacePreview, Workspace, Offer, ProductSummary, Proposal, Signal, State, StrategyRule } from "@core/types.ts";
import type { AppType } from "../../../src/server/http.ts";
import type { BoardView, RunReview } from "../../../src/canvas/view.ts";

export type { BoardView, RunReview };

// What a check found (src/canvas/flags.ts).
export type CheckResult = { flags: Flag[]; passed: FlagCheck[]; cleared: number; cards: string[] };

export type Spend = { daily: number; spent: number; held: number; left: number };
export type Portfolio = { you: You; products: PortfolioRow[]; decisions: Decision[]; budget: Spend; progress?: { n: number; of: number; says: string }; scoreboard?: Scoreboard; wide?: { product: string; name: string; view: WideView }[] };

export type Repo = { dir: string; name: string; active: number; tract: boolean; product: string | null };

type StartState = { run: { dir: string; status: "running" | "done" | "failed"; step: string; error: string } | null; product: string | null; hook: boolean };

export class ApiError extends Error {
  code: string;
  // The raw reason behind a plain message (a query, the store, an SDK), for a folded "Details".
  detail: string;
  constructor(message: string, code: string, detail = "") {
    super(message);
    this.code = code;
    this.detail = detail;
  }
}

// The raw reason behind an error, when there is one to fold away.
export const detailOf = (e: unknown): string => (e instanceof ApiError ? e.detail : e instanceof Error && e.stack ? e.stack : "");

// While the page closes, requests ride keepalive so a held decision still lands (web/src/lib/held.ts).
let leaving = false;
export const markLeaving = () => {
  leaving = true;
};
// The launch key the server wrote into this page (src/server/guard.ts): every /api request carries it,
// so another website can't drive the app. A restarted server has a new key; the page reloads for it.
const KEY = typeof document === "undefined" ? "" : (document.querySelector<HTMLMetaElement>('meta[name="tract-key"]')?.content ?? "");
const keyed = (init?: RequestInit): RequestInit => {
  const headers = new Headers(init?.headers);
  if (KEY) headers.set("x-tract-key", KEY);
  return { ...init, headers, ...(leaving ? { keepalive: true } : {}) };
};
const client = hc<AppType>("/", { fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, keyed(init)) });
const r = client.api;

const Failure = z.object({ error: z.string().optional(), code: z.string().optional(), detail: z.string().optional() });

// The answer's body, or an ApiError with the server's message and code.
const call = async <T,>(req: Promise<{ ok: boolean; status: number; json(): Promise<T> }>): Promise<T> => {
  const res = await req;
  if (res.ok) return res.json();
  const raw: unknown = await res.json().catch(() => ({}));
  const d = Failure.safeParse(raw);
  const detail = (d.success ? d.data.detail : undefined) ?? "";
  if (res.status === 403 && d.success && d.data.code === "no_key") reloadForKey();
  // Kept for whoever opens the console; the screen shows the plain line.
  if (detail) console.error(`Tract: ${detail}`);
  throw new ApiError((d.success ? d.data.error : undefined) ?? `The server answered ${res.status}.`, (d.success ? d.data.code : undefined) ?? "unknown", detail);
};

// The server restarted, so this page's key is old: reload once to get the new one (not in a loop).
const reloadForKey = () => {
  try {
    const last = Number(sessionStorage.getItem("tract:key-reload") ?? "0");
    if (Date.now() - last < 30_000) return;
    sessionStorage.setItem("tract:key-reload", String(Date.now()));
    location.reload();
  } catch {
    // No session storage: the error shows, and a reload by hand fixes it.
  }
};

// Midnight where the person is: "today" in Replay today and "changed today" start here.
export const startOfDay = (at = new Date()): Date => new Date(at.getFullYear(), at.getMonth(), at.getDate());

const asset = (product: string, id: string) => ({ param: { product, asset: id } });

export const api = {
  // The menu only: finds and people stay on the server.
  state: (): Promise<State> => call(r.state.$get({ query: { lean: "1" } })),
  offer: (product: string): Promise<Offer> => call(r.products[":product"].offer.$get({ param: { product } })),
  confirmClaim: (product: string, claim: string): Promise<Offer> => call(r.products[":product"].claims[":claim"].confirm.$post({ param: { product, claim: encodeURIComponent(claim) } })),
  // Drop a fact the product no longer backs.
  dropClaim: (product: string, claim: string): Promise<Offer> => call(r.products[":product"].claims[":claim"].$delete({ param: { product, claim: encodeURIComponent(claim) } })),
  // A person's new words for a fact (its value card). Agents can only propose them.
  rewordClaim: (product: string, claim: string, text: string): Promise<Offer> => call(r.products[":product"].claims[":claim"].$put({ param: { product, claim: encodeURIComponent(claim) }, json: { text } })),
  commitRule: (product: string, rule: Pick<StrategyRule, "scope" | "kind" | "value">): Promise<StrategyRule> => call(r.products[":product"].rules.$post({ param: { product }, json: rule })),
  // Say yes to preparing a change to the product's code (a pull request), or let it go.
  startChange: (id: number): Promise<CodeChange> => call(r.changes[":id"].start.$post({ param: { id: String(id) } })),
  dropChange: (id: number): Promise<CodeChange> => call(r.changes[":id"].$delete({ param: { id: String(id) } })),
  decide: (id: number, decision: "accepted" | "rejected"): Promise<Proposal> => call(r.proposals[":id"].$post({ param: { id: String(id) }, json: { decision } })),

  dismiss: (signalIds: number[], reason: string): Promise<Signal[]> => call(r.signals.dismiss.$post({ json: { signalIds, reason } })),

  // Where each person or company stands with a product: people data, read from this machine only.
  people: (product: string): Promise<{ product: string; relationships: Relationship[] }> => call(r.products[":product"].people.$get({ param: { product } })),
  workspace: (product: string): Promise<Workspace> => call(r.products[":product"].workspace.$get({ param: { product } })),
  // A person's edit as ops against the revision it was made on (core/boardops.ts): the server replays
  // them onto the file as it is now. `result.ok` is false only when a card an op names is gone.
  ops: (product: string, batch: { base: Rev; ops: BoardOp[]; why?: string }): Promise<{ result: OpResult; workspace: Workspace }> => call(r.products[":product"].ops.$post({ param: { product }, json: batch })),
  // A product that lost its .tract file: bring it back from git, or stop tracking it.
  restore: (product: string): Promise<unknown> => call(r.products[":product"].restore.$post({ param: { product } })),
  forget: (product: string): Promise<unknown> => call(r.products[":product"].$delete({ param: { product } })),
  // The product's promise, offer line or price, set by the person from a value card.
  setOffer: (product: string, fields: { message?: string; offer?: string; price?: string }): Promise<Workspace> => call(r.products[":product"].offer.$put({ param: { product }, json: fields })),
  commitCheck: (product: string): Promise<Workspace> => call(r.products[":product"]["commit-check"].$post({ param: { product } })),
  // Undo one of Claude's changes to the board, and only that one.
  undo: (product: string, at: string): Promise<Workspace> => call(r.products[":product"].history.undo.$post({ param: { product }, json: { at } })),
  // Keep one of Claude's changes: its cards stop being marked, in every window.
  keepChange: (product: string, at: string): Promise<Workspace> => call(r.products[":product"].history.keep.$post({ param: { product }, json: { at } })),
  // Watching it change: the checks (links checked now), runs kept or undone as one, the trust switch, replay.
  checks: (product: string): Promise<GtmChecks> => call(r.products[":product"].checks.$get({ param: { product } })),
  keepRun: (product: string, run: string): Promise<Workspace> => call(r.products[":product"].runs[":run"].keep.$post({ param: { product, run } })),
  undoRun: (product: string, run: string): Promise<Workspace> => call(r.products[":product"].runs[":run"].undo.$post({ param: { product, run } })),
  setTrust: (product: string, on: boolean): Promise<Workspace> => call(r.products[":product"].trust.$put({ param: { product }, json: { on } })),
  // The opt-in reality check: run the board's checks over a selection, a frame or the board; say a flag isn't a problem.
  checkBoard: (product: string, scope: { cards: string[] } | { frame: string } | { board: true }): Promise<{ check: CheckResult; workspace: Workspace }> => call(r.products[":product"].check.$post({ param: { product }, json: { scope } })),
  clearFlag: (product: string, id: number): Promise<Workspace> => call(r.products[":product"].flags[":id"].clear.$post({ param: { product, id: String(id) } })),
  // Today's boards: from the start of the person's own day, not the last 24 hours.
  replay: (product: string, since: Date = startOfDay()): Promise<Snapshot[]> => call(r.products[":product"].replay.$get({ param: { product }, query: { since: since.toISOString() } })),
  things: (product: string): Promise<Things> => call(r.products[":product"].things.$get({ param: { product } })),
  // A page's picture, as an image address.
  shotUrl: (id: number): string => `/api/shots/${id}`,
  preview: (url: string): Promise<SurfacePreview> => call(r.previews.$post({ json: { url } })),
  request: (product: string, selection: string[], instruction: string, asked = ""): Promise<AgentRequest> => call(r.products[":product"].requests.$post({ param: { product }, json: { selection, instruction, asked } })),
  runRequest: (id: number): Promise<AgentRequest> => call(r.requests[":id"].run.$post({ param: { id: String(id) } })),
  cancelRequest: (id: number): Promise<{ ok: true }> => call(r.requests[":id"].$delete({ param: { id: String(id) } })),
  connectors: (product: string, refresh = false): Promise<Connector[]> => call(r.products[":product"].connectors.$get({ param: { product }, query: refresh ? { refresh: "1" } : {} })),
  connect: (product: string, name: string, on: boolean): Promise<Connector[]> => call(r.products[":product"].connectors.$post({ param: { product }, json: { name, on } })),

  portfolio: (): Promise<Portfolio> => call(r.portfolio.$get()),
  // One product's row, decisions and menu line, after a change to that product only.
  portfolioRow: (product: string): Promise<{ row: PortfolioRow | null; source: DecisionSource | null; summary: ProductSummary }> => call(r.portfolio[":product"].$get({ param: { product } })),
  // Setup for the products the person chose, in one step.
  commitCheckMany: (products: string[]): Promise<{ done: string[]; skipped: { product: string; why: string }[] }> => call(r.portfolio["commit-check"].$post({ json: { products } })),
  grantMany: (name: string, on: boolean, products: string[]): Promise<{ granted: number }> => call(r.portfolio.connectors.$post({ json: { name, on, products } })),
  setBudget: (daily: number): Promise<Spend> => call(r.portfolio.budget.$put({ json: { daily } })),
  saveYou: (you: You): Promise<You> => call(r.you.$put({ json: you })),
  doneAdvice: (product: string, node = ""): Promise<{ ok: true }> => call(r.products[":product"].advice.$delete({ param: { product }, query: { node } })),
  adoptAdvice: (product: string, node = ""): Promise<{ ok: true }> => call(r.products[":product"].advice.adopt.$post({ param: { product }, query: { node } })),
  assets: (product: string): Promise<(Asset & { verdict: Verdict })[]> => call(r.products[":product"].assets.$get({ param: { product } })),
  saveAsset: (product: string, id: string, patch: { kind?: AssetKind; card?: string | null; title?: string; body?: string; file?: string | null; to?: string | null; items?: { key?: string; to?: string | null; with?: Record<string, string> }[] | null }): Promise<Asset> =>
    call(r.products[":product"].assets[":asset"].$put({ ...asset(product, id), json: patch })),
  deleteAsset: (product: string, id: string): Promise<{ ok: true }> => call(r.products[":product"].assets[":asset"].$delete(asset(product, id))),
  decideAsset: (product: string, id: string, accept: boolean): Promise<Asset> => call(r.products[":product"].assets[":asset"].suggestion.$post({ ...asset(product, id), json: { accept } })),
  approveAsset: (product: string, id: string, hash: string, override?: string, reads?: string): Promise<Asset> =>
    call(r.products[":product"].assets[":asset"].approve.$post({ ...asset(product, id), json: { hash, ...(override ? { override } : {}), ...(reads ? { reads } : {}) } })),
  // A template, approved once after its sample: every item is checked, and any that fails comes back.
  approveTemplate: (product: string, id: string, seen: { hash: string; sample: string[]; touches: string }): Promise<{ asset: Asset; approved: string[]; held: { key: string; why: string[] }[] }> =>
    call(r.products[":product"].assets[":asset"]["approve-template"].$post({ ...asset(product, id), json: seen })),
  // Write the file on a new branch and open a pull request through the person's own gh.
  pullRequestAsset: (product: string, id: string): Promise<Asset> => call(r.products[":product"].assets[":asset"]["pull-request"].$post(asset(product, id))),
  // Files the request that puts an approved email in Gmail drafts; watch it in the workspace's requests.
  gmailAsset: (product: string, id: string): Promise<AgentRequest> => call(r.products[":product"].assets[":asset"].gmail.$post(asset(product, id))),
  deliverAsset: (product: string, id: string, via: "gmail" | "copied", item?: string): Promise<Asset> => call(r.products[":product"].assets[":asset"].delivered.$post({ ...asset(product, id), json: { via, ...(item ? { item } : {}) } })),
  publishAsset: (product: string, id: string, replace = false): Promise<Asset> => call(r.products[":product"].assets[":asset"].publish.$post({ ...asset(product, id), json: { replace } })),
  addSaid: (product: string, card: string, quote: string, source: string, url?: string): Promise<{ id: number }> =>
    call(r.products[":product"].said.$post({ param: { product }, json: { card, quote, source, ...(url ? { url } : {}) } })),
  removeSaid: (product: string, id: number, card: string): Promise<{ ok: true }> => call(r.products[":product"].said[":id"].$delete({ param: { product, id: String(id) }, query: { card } })),
  // Pull what came back by ref from the granted tools now (read-only, within the daily ceiling).
  // A person says a result isn't real, or takes that back.
  notReal: (product: string, id: number): Promise<Outcome> => call(r.products[":product"].results[":id"]["not-real"].$post({ param: { product, id: String(id) } })),
  real: (product: string, id: number): Promise<Outcome> => call(r.products[":product"].results[":id"].real.$post({ param: { product, id: String(id) } })),
  pullResults: (product: string): Promise<{ ok: boolean; recorded: number; note: string; missing: string[]; costUsd: number | null; since: string }> => call(r.products[":product"].results.pull.$post({ param: { product } })),
  setBet: (product: string, bet: Bet): Promise<Offer> => call(r.products[":product"].bet.$put({ param: { product }, json: bet })),
  repos: (): Promise<Repo[]> => call(r.repos.$get()),
  register: (dir: string): Promise<{ product: string }> => call(r.register.$post({ json: { dir } })),
  startBlank: (dir: string): Promise<{ product: string }> => call(r.start.blank.$post({ json: { dir } })),
  start: (dir: string): Promise<StartState> => call(r.start.$post({ json: { dir } })),
  startState: (dir: string): Promise<StartState> => call(r.start.$get({ query: { dir } })),
  // Races on the board: fork cards into arms, keep one arm, undo either (the toast's Undo).
  forkCards: (product: string, cards: string[], name: string): Promise<{ race: string; step: string; said: string }> => call(r.products[":product"].races.fork.$post({ param: { product }, json: { cards, arms: 1, name } })),
  // `called`: kept from the race's call (home, the Inbox), where every version is live by design.
  keepArm: (product: string, race: string, arm: "A" | "B" | "C" | "D", called = false): Promise<{ step: string; said: string }> => call(r.products[":product"].races[":race"].keep.$post({ param: { product, race }, json: { arm, ...(called ? { called } : {}) } })),
  // "Not yet" on a race's call: it waits a week.
  keepLater: (product: string, race: string): Promise<{ until: string }> => call(r.products[":product"].races[":race"].later.$post({ param: { product, race } })),
  // Going live (core/live.ts): the person says the copy is out; `ask` the first time anything is.
  goLive: (product: string, id: string): Promise<{ since: string | null; ask: boolean }> => call(r.products[":product"].copy[":asset"].live.$post(asset(product, id))),
  undoLive: (product: string, id: string): Promise<{ ok: boolean }> => call(r.products[":product"].copy[":asset"].live.$delete(asset(product, id))),
  askedWhere: (product: string): Promise<{ ok: boolean }> => call(r.products[":product"].results.asked.$post({ param: { product } })),
  undoRace: (product: string, step: string): Promise<{ said: string }> => call(r.products[":product"].races.undo.$post({ param: { product }, json: { step } })),
  // Going wide (core/wide.ts): one angle for every kind of customer; the call's answers are the person's alone.
  goWide: (product: string, b: { angle: string; customers: { subject?: string; name: string; asks: string }[]; frames: WideFrame[]; site?: string | null }): Promise<{ step: string; said: string; frames: string[]; workspace: Workspace }> =>
    call(r.products[":product"].wide.$post({ param: { product }, json: b })),
  undoWide: (product: string, step: string): Promise<{ said: string; workspace: Workspace }> => call(r.products[":product"].wide.undo.$post({ param: { product }, json: { step } })),
  answerWide: (product: string, b: { cut?: string; winner?: string }): Promise<{ said: string; steps: string[]; workspace: Workspace }> => call(r.products[":product"].wide.answer.$post({ param: { product }, json: b })),
  bringBack: (product: string, frame: string): Promise<{ said: string; workspace: Workspace }> => call(r.products[":product"].frames[":frame"].back.$post({ param: { product, frame } })),
  setWideDay: (product: string, day: string | null): Promise<{ ok: boolean }> => call(r.products[":product"].wide.day.$put({ param: { product }, json: { day } })),
  wideLater: (product: string): Promise<{ day: string }> => call(r.products[":product"].wide.later.$post({ param: { product } })),
  // A frame forked with one value changed, and shipped through the diff the person read (core/ship.ts).
  forkFrame: (product: string, frame: string, base: Rev, value: { id: FrameValue; to: string } | null): Promise<{ fork: FrameFork; said: string; workspace: Workspace }> =>
    call(r.products[":product"].frames[":frame"].fork.$post({ param: { product, frame }, json: { base, value } })),
  shipDiff: async (product: string, frame: string, base: Rev): Promise<ShipDiff> => {
    const a = await call(r.products[":product"].frames[":frame"].ship.$post({ param: { product, frame }, json: { base, dry: true } }));
    if (!a.diff) throw new ApiError("The server didn't send the diff.", "no_diff");
    return a.diff;
  },
  // `holds`: the hold ids the person saw. A ship on an older picture comes back with the new diff instead.
  ship: async (product: string, frame: string, base: Rev, how: ShipHow, holds: string[]): Promise<{ result: ShipResult; workspace: Workspace | null }> => {
    const a = await call(r.products[":product"].frames[":frame"].ship.$post({ param: { product, frame }, json: { base, how, holds } }));
    if (!a.result) throw new ApiError("The server didn't say how the ship went.", "no_result");
    return { result: a.result, workspace: a.workspace };
  },
  undoShip: (product: string, frame: string, step: string): Promise<{ said: string; workspace: Workspace }> => call(r.products[":product"].frames[":frame"].ship.undo.$post({ param: { product, frame }, json: { step } })),
  // What the person is looking at, for get_view; and one run's review sheet (src/canvas/view.ts).
  setView: (product: string, view: BoardView): Promise<{ ok: true }> => call(r.products[":product"].view.$put({ param: { product }, json: view })),
  runReview: (product: string, run: string): Promise<RunReview> => call(r.products[":product"].runs[":run"].review.$get({ param: { product, run } })),
};

// "5m ago", or "just now", for a sentence.
export const agoWords = (sqlTime: string): string => {
  const a = ago(sqlTime);
  return a === "now" ? "just now" : a ? `${a} ago` : "";
};

export const ago = (sqlTime: string): string => {
  const t = Date.parse(sqlTime.includes("T") ? sqlTime : `${sqlTime.replace(" ", "T")}Z`);
  if (Number.isNaN(t)) return "";
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h}h` : `${Math.round(h / 24)}d`;
};
