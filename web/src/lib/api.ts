// The app's one way to the server. Paths, inputs and answers come from the server's own
// routes (AppType), so a route that changes shape stops this file compiling. Each answer
// is also checked against the domain type the views use: if the two drift, it fails here.

import { hc } from "hono/client";
import { z } from "zod";
import type { Verdict } from "@core/checks.ts";
import type { Decision, DecisionSource } from "@core/decide.ts";
import type { Relationship } from "@core/relationships.ts";
import type { AskChain } from "@core/ship.ts";
import type { BecomingRead } from "@core/becoming.ts";
import type { Branch, Calibration } from "@core/branches.ts";
import type { JsonCanvas } from "@core/scratch.ts";
import type { SaidChoice } from "@core/said.ts";
import type { ReplyBatch } from "@core/replies.ts";
import type { Happened } from "@core/record.ts";
import type { Things } from "@core/things.ts";
import type { Job, ListInfo, ListRow } from "@core/lists.ts";
import type { Asset, AssetKind, AgentRequest, CodeChange, Bet, Connector, GtmChecks, PortfolioRow, Snapshot, You, Architecture, SurfacePreview, Workspace, Offer, ProductSummary, Proposal, Signal, State, StrategyRule } from "@core/types.ts";
import type { AppType } from "../../../src/server/http.ts";

export type Spend = { daily: number; spent: number; held: number; left: number };
export type Portfolio = { you: You; products: PortfolioRow[]; decisions: Decision[]; budget: Spend; runner?: string | null };

export type Repo = { dir: string; name: string; active: number; tract: boolean; product: string | null };

type StartState = { run: { dir: string; status: "running" | "done" | "failed"; step: string; error: string; branches?: number } | null; product: string | null; hook: boolean };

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

// Midnight where the person is: "today" in Replay today and "changed today" start here.
export const startOfDay = (at = new Date()): Date => new Date(at.getFullYear(), at.getMonth(), at.getDate());

const asset = (product: string, id: string) => ({ param: { product, asset: id } });

export const api = {
  // The menu only: finds and people stay on the server.
  state: (): Promise<State> => call(r.state.$get({ query: { lean: "1" } })),
  // Which code the server runs, and what else runs other code or wrote a dev copy (src/shared/build.ts).
  build: () => call(r.build.$get()),
  offer: (product: string): Promise<Offer> => call(r.products[":product"].offer.$get({ param: { product } })),
  confirmClaim: (product: string, claim: string): Promise<Offer> => call(r.products[":product"].claims[":claim"].confirm.$post({ param: { product, claim: encodeURIComponent(claim) } })),
  // Drop a fact the product no longer backs.
  dropClaim: (product: string, claim: string): Promise<Offer> => call(r.products[":product"].claims[":claim"].$delete({ param: { product, claim: encodeURIComponent(claim) } })),
  commitRule: (product: string, rule: Pick<StrategyRule, "scope" | "kind" | "value">): Promise<StrategyRule> => call(r.products[":product"].rules.$post({ param: { product }, json: rule })),
  // Say yes to preparing a change to the product's code (a pull request), or let it go.
  startChange: (id: number): Promise<CodeChange> => call(r.changes[":id"].start.$post({ param: { id: String(id) } })),
  dropChange: (id: number): Promise<CodeChange> => call(r.changes[":id"].$delete({ param: { id: String(id) } })),
  decide: (id: number, decision: "accepted" | "rejected"): Promise<Proposal> => call(r.proposals[":id"].$post({ param: { id: String(id) }, json: { decision } })),

  dismiss: (signalIds: number[], reason: string): Promise<Signal[]> => call(r.signals.dismiss.$post({ json: { signalIds, reason } })),
  reopen: (id: number): Promise<Signal> => call(r.signals[":id"].reopen.$post({ param: { id: String(id) } })),

  // Where each person or company stands with a product: people data, read from this machine only.
  people: (product: string): Promise<{ product: string; relationships: Relationship[]; asks: AskChain[] }> => call(r.products[":product"].people.$get({ param: { product } })),
  // A result in one sentence: recorded and tied to the person, or a question back with its choices.
  said: (product: string, sentence: string, choice: SaidChoice = {}) => call(r.products[":product"].results.said.$post({ param: { product }, json: { sentence, ...choice } })),
  // The person's yes to build what people asked for (docs/done.md step 10).
  buildAsk: (product: string, theme: string): Promise<CodeChange> => call(r.products[":product"].asks.build.$post({ param: { product }, json: { theme } })),
  settleShipped: (product: string, theme: string, shipped: boolean): Promise<{ change: CodeChange | null }> => call(r.products[":product"].asks.shipped.$post({ param: { product }, json: { theme, shipped } })),
  workspace: (product: string): Promise<Workspace> => call(r.products[":product"].workspace.$get({ param: { product } })),
  // `base` is the board the edit was made on: the server writes only what changed, onto the board as it is now.
  // `by: "tract"`: a change the app made on its own, credited to Tract in Activity.
  saveArchitecture: (product: string, architecture: Architecture, base?: Architecture, by?: "tract"): Promise<Workspace> => call(r.products[":product"].architecture.$put({ param: { product }, json: { architecture, ...(base ? { base } : {}), ...(by ? { by } : {}) } })),
  // The GTMs in the product's file. Each answers with the workspace, now showing the open one.
  // A product that lost its .tract file: bring it back from git, or stop tracking it.
  restore: (product: string): Promise<unknown> => call(r.products[":product"].restore.$post({ param: { product } })),
  forget: (product: string): Promise<unknown> => call(r.products[":product"].$delete({ param: { product } })),
  addPage: (product: string, name: string, copy: boolean): Promise<Workspace> => call(r.products[":product"].pages.$post({ param: { product }, json: { name, copy } })),
  openPage: (product: string, page: string): Promise<Workspace> => call(r.products[":product"].pages[":page"].open.$post({ param: { product, page } })),
  // A GTM's own offer. An empty value takes that field back to the product's.
  // Main and its branches (adr 0023); merging one someone paid on is a person's call.
  // What the product is and could become: the line, its areas, ideas and versions.
  product: (product: string): Promise<BecomingRead> => call(r.products[":product"].becoming.$get({ param: { product } })),
  branches: (product: string): Promise<{ branches: Branch[]; calibration: Calibration; cards: Record<string, string> }> => call(r.products[":product"].branches.$get({ param: { product } })),
  // The scratch layer: your notes over the branches view, a JSON Canvas file beside the .tract file.
  scratch: (product: string): Promise<{ canvas: JsonCanvas; version: string }> => call(r.products[":product"].scratch.$get({ param: { product } })),
  writeScratch: (product: string, canvas: JsonCanvas, base: string): Promise<{ canvas: JsonCanvas; version: string }> => call(r.products[":product"].scratch.$put({ param: { product }, json: { canvas, base } })),
  mergeBranch: (product: string, page: string, why = ""): Promise<{ branches: Branch[] }> => call(r.products[":product"].branches[":page"].merge.$post({ param: { product, page }, json: { why } })),
  // Start a branch from main that changes one thing (buyer, promise or price), with who to look for.
  startBranch: (product: string, draft: { name: string; buyer?: string; promise?: string; price?: string; find: string }): Promise<{ page: string; branches: Branch[] }> => call(r.products[":product"].branches.$post({ param: { product }, json: draft })),
  // The person writes a branch's prediction (its bet); agents never do.
  writePrediction: (product: string, page: string, p: { says: string; test: { by: string; pass: string } }): Promise<{ branches: Branch[] }> => call(r.products[":product"].branches[":page"].prediction.$put({ param: { product, page }, json: p })),
  setGtmOffer: (product: string, page: string, fields: { message?: string; offer?: string; price?: string; audiences?: string[] }): Promise<Workspace> => call(r.products[":product"].pages[":page"].offer.$put({ param: { product, page }, json: fields })),
  renamePage: (product: string, page: string, name: string): Promise<Workspace> => call(r.products[":product"].pages[":page"].$patch({ param: { product, page }, json: { name } })),
  removePage: (product: string, page: string): Promise<Workspace> => call(r.products[":product"].pages[":page"].$delete({ param: { product, page } })),
  commitCheck: (product: string): Promise<Workspace> => call(r.products[":product"]["commit-check"].$post({ param: { product } })),
  // Undo one of Claude's changes to the board, and any it made after.
  undo: (product: string, at: string): Promise<Workspace> => call(r.products[":product"].history.undo.$post({ param: { product }, json: { at } })),
  // Keep one of Claude's changes: its cards stop being marked, in every window.
  keepChange: (product: string, at: string): Promise<Workspace> => call(r.products[":product"].history.keep.$post({ param: { product }, json: { at } })),
  // Watching it change: the checks (links checked now), runs kept or undone as one, the trust switch, checkpoints, replay.
  checks: (product: string): Promise<GtmChecks> => call(r.products[":product"].checks.$get({ param: { product } })),
  keepRun: (product: string, run: string): Promise<Workspace> => call(r.products[":product"].runs[":run"].keep.$post({ param: { product, run } })),
  undoRun: (product: string, run: string): Promise<Workspace> => call(r.products[":product"].runs[":run"].undo.$post({ param: { product, run } })),
  setTrust: (product: string, on: boolean): Promise<Workspace> => call(r.products[":product"].trust.$put({ param: { product }, json: { on } })),
  saveCheckpoint: (product: string, name: string): Promise<Workspace> => call(r.products[":product"].checkpoints.$post({ param: { product }, json: { name } })),
  restoreCheckpoint: (product: string, id: number): Promise<Workspace> => call(r.products[":product"].checkpoints[":id"].restore.$post({ param: { product, id: String(id) } })),
  // Today's boards: from the start of the person's own day, not the last 24 hours.
  replay: (product: string, since: Date = startOfDay()): Promise<Snapshot[]> => call(r.products[":product"].replay.$get({ param: { product }, query: { since: since.toISOString() } })),
  // A card's list: its rows, its job's switch, and a run now.
  listRows: (product: string, card: string): Promise<ListRow[]> => call(r.products[":product"].lists[":card"].$get({ param: { product, card } })),
  setJob: (product: string, card: string, job: Job | null): Promise<Record<string, ListInfo>> => call(r.products[":product"].lists[":card"].job.$post({ param: { product, card }, json: job })),
  fill: (product: string, card: string): Promise<AgentRequest> => call(r.products[":product"].lists[":card"].fill.$post({ param: { product, card } })),
  things: (product: string): Promise<Things> => call(r.products[":product"].things.$get({ param: { product } })),
  setThingsLayout: (product: string, moves: Record<string, [number, number]>): Promise<{ layout: Things["layout"] }> => call(r.products[":product"].things.layout.$put({ param: { product }, json: { moves } })),
  // A page's picture, as an image address.
  shotUrl: (id: number): string => `/api/shots/${id}`,
  preview: (url: string): Promise<SurfacePreview> => call(r.previews.$post({ json: { url } })),
  request: (product: string, selection: string[], instruction: string, asked = ""): Promise<AgentRequest> => call(r.products[":product"].requests.$post({ param: { product }, json: { selection, instruction, asked } })),
  runRequest: (id: number): Promise<AgentRequest> => call(r.requests[":id"].run.$post({ param: { id: String(id) } })),
  cancelRequest: (id: number): Promise<{ ok: true }> => call(r.requests[":id"].$delete({ param: { id: String(id) } })),
  connectors: (product: string, refresh = false): Promise<Connector[]> => call(r.products[":product"].connectors.$get({ param: { product }, query: refresh ? { refresh: "1" } : {} })),
  connect: (product: string, name: string, on: boolean): Promise<Connector[]> => call(r.products[":product"].connectors.$post({ param: { product }, json: { name, on } })),

  happened: (product: string, pages?: string): Promise<Happened> => call(r.products[":product"].happened.$get({ param: { product }, query: pages ? { pages } : {} })),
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
  // One item of a template approved on its own: a first touch.
  approveItem: (product: string, id: string, item: string, hash: string): Promise<Asset> => call(r.products[":product"].assets[":asset"].items[":item"].approve.$post({ param: { product, asset: id, item }, json: { hash } })),
  // The replies waiting for a yes: the batch (people already in a conversation) and the first touches.
  replies: (product: string): Promise<ReplyBatch & { items: Record<string, string[]> }> => call(r.products[":product"].replies.$get({ param: { product } })),
  approveReplies: (product: string, seen: { ids: string[]; sample: string[]; touches: string; hashes: Record<string, string>; reads: Record<string, string> }): Promise<{ approved: string[]; held: { id: string; why: string[] }[] }> =>
    call(r.products[":product"].replies.approve.$post({ param: { product }, json: seen })),
  // Write the file on a new branch and open a pull request through the person's own gh.
  pullRequestAsset: (product: string, id: string): Promise<Asset> => call(r.products[":product"].assets[":asset"]["pull-request"].$post(asset(product, id))),
  // Files the request that puts an approved email in Gmail drafts; watch it in the workspace's requests.
  gmailAsset: (product: string, id: string): Promise<AgentRequest> => call(r.products[":product"].assets[":asset"].gmail.$post(asset(product, id))),
  deliverAsset: (product: string, id: string, via: "gmail" | "copied", item?: string): Promise<Asset> => call(r.products[":product"].assets[":asset"].delivered.$post({ ...asset(product, id), json: { via, ...(item ? { item } : {}) } })),
  // A person lets first touches go into a community a removal, flag or "is this a bot?" paused.
  resumeCommunity: (product: string, community: string): Promise<{ ok: boolean }> => call(r.products[":product"].communities.resume.$post({ param: { product }, json: { community } })),
  publishAsset: (product: string, id: string, replace = false): Promise<Asset> => call(r.products[":product"].assets[":asset"].publish.$post({ ...asset(product, id), json: { replace } })),
  addSaid: (product: string, card: string, quote: string, source: string, url?: string): Promise<{ id: number }> =>
    call(r.products[":product"].said.$post({ param: { product }, json: { card, quote, source, ...(url ? { url } : {}) } })),
  removeSaid: (product: string, id: number, card: string): Promise<{ ok: true }> => call(r.products[":product"].said[":id"].$delete({ param: { product, id: String(id) }, query: { card } })),
  // Pull what came back by ref from the granted tools now (read-only, within the daily ceiling).
  pullResults: (product: string): Promise<{ ok: boolean; recorded: number; note: string; missing: string[]; costUsd: number | null; since: string }> => call(r.products[":product"].results.pull.$post({ param: { product } })),
  setBet: (product: string, bet: Bet): Promise<Offer> => call(r.products[":product"].bet.$put({ param: { product }, json: bet })),
  repos: (): Promise<Repo[]> => call(r.repos.$get()),
  register: (dir: string): Promise<{ product: string }> => call(r.register.$post({ json: { dir } })),
  startBlank: (dir: string): Promise<{ product: string }> => call(r.start.blank.$post({ json: { dir } })),
  start: (dir: string): Promise<StartState> => call(r.start.$post({ json: { dir } })),
  startState: (dir: string): Promise<StartState> => call(r.start.$get({ query: { dir } })),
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
