// The app's one way to the server. Paths, inputs and answers come from the server's own
// routes (AppType), so a route that changes shape stops this file compiling.

import { hc } from "hono/client";
import { z } from "zod";
import type { Verdict } from "@core/checks.ts";
import type { Asset, AssetKind, AgentRequest, Bet, Connector, GtmChecks, Architecture, SurfacePreview, Workspace, Offer, Proposal, Signal, State, StrategyRule } from "@core/types.ts";
import type { AppType } from "../../../src/server/http.ts";

export type Repo = { dir: string; name: string; active: number; tract: boolean; product: string | null };
export type StartState = { run: { dir: string; status: "running" | "done" | "failed"; step: string; error: string } | null; product: string | null; hook: boolean };
export type AssetPatch = { kind?: AssetKind; card?: string | null; title?: string; body?: string; file?: string | null; to?: string | null };

export class ApiError extends Error {
  code: string;
  constructor(message: string, code: string) {
    super(message);
    this.code = code;
  }
}

const r = hc<AppType>("/").api;
const Failure = z.object({ error: z.string().optional(), code: z.string().optional() });

// The answer's body, or an ApiError with the server's message and code.
const call = async <T,>(req: Promise<{ ok: boolean; status: number; json(): Promise<T> }>): Promise<T> => {
  const res = await req;
  if (res.ok) return res.json();
  const d = Failure.safeParse(await res.json().catch(() => ({})));
  const body = d.success ? d.data : {};
  throw new ApiError(body.error ?? `The server answered ${res.status}.`, body.code ?? "unknown");
};

const P = r.products[":product"];
const p = (product: string) => ({ param: { product } });
const asset = (product: string, id: string) => ({ param: { product, asset: id } });
const claim = (product: string, c: string) => ({ param: { product, claim: encodeURIComponent(c) } });

export const api = {
  state: (): Promise<State> => call(r.state.$get()),
  offer: (product: string): Promise<Offer> => call(P.offer.$get(p(product))),
  confirmClaim: (product: string, c: string): Promise<Offer> => call(P.claims[":claim"].confirm.$post(claim(product, c))),
  dropClaim: (product: string, c: string): Promise<Offer> => call(P.claims[":claim"].$delete(claim(product, c))),
  commitRule: (product: string, rule: Pick<StrategyRule, "scope" | "kind" | "value">): Promise<StrategyRule> => call(P.rules.$post({ ...p(product), json: rule })),
  decide: (id: number, decision: "accepted" | "rejected"): Promise<Proposal> => call(r.proposals[":id"].$post({ param: { id: String(id) }, json: { decision } })),
  dismiss: (signalIds: number[], reason: string): Promise<Signal[]> => call(r.signals.dismiss.$post({ json: { signalIds, reason } })),

  workspace: (product: string): Promise<Workspace> => call(P.workspace.$get(p(product))),
  // `base` is the board the edit was made on: the server writes only what changed, onto the board as it is now.
  saveArchitecture: (product: string, architecture: Architecture, base: Architecture): Promise<Workspace> => call(P.architecture.$put({ ...p(product), json: { architecture, base } })),
  restore: (product: string): Promise<unknown> => call(P.restore.$post(p(product))),
  forget: (product: string): Promise<unknown> => call(P.$delete(p(product))),
  addPage: (product: string, name: string, copy: boolean): Promise<Workspace> => call(P.pages.$post({ ...p(product), json: { name, copy } })),
  openPage: (product: string, page: string): Promise<Workspace> => call(P.pages[":page"].open.$post({ param: { product, page } })),
  renamePage: (product: string, page: string, name: string): Promise<Workspace> => call(P.pages[":page"].$patch({ param: { product, page }, json: { name } })),
  removePage: (product: string, page: string): Promise<Workspace> => call(P.pages[":page"].$delete({ param: { product, page } })),
  commitCheck: (product: string): Promise<Workspace> => call(P["commit-check"].$post(p(product))),
  // Claude's changes: one outside a run is kept or undone by when it landed; a run as one.
  undo: (product: string, at: string): Promise<Workspace> => call(P.history.undo.$post({ ...p(product), json: { at } })),
  keepChange: (product: string, at: string): Promise<Workspace> => call(P.history.keep.$post({ ...p(product), json: { at } })),
  keepRun: (product: string, run: string): Promise<Workspace> => call(P.runs[":run"].keep.$post({ param: { product, run } })),
  undoRun: (product: string, run: string): Promise<Workspace> => call(P.runs[":run"].undo.$post({ param: { product, run } })),
  checks: (product: string): Promise<GtmChecks> => call(P.checks.$get(p(product))),
  setTrust: (product: string, on: boolean): Promise<Workspace> => call(P.trust.$put({ ...p(product), json: { on } })),
  saveCheckpoint: (product: string, name: string): Promise<Workspace> => call(P.checkpoints.$post({ ...p(product), json: { name } })),
  restoreCheckpoint: (product: string, id: number): Promise<Workspace> => call(P.checkpoints[":id"].restore.$post({ param: { product, id: String(id) } })),
  preview: (url: string): Promise<SurfacePreview> => call(r.previews.$post({ json: { url } })),
  request: (product: string, selection: string[], instruction: string, asked = ""): Promise<AgentRequest> => call(P.requests.$post({ ...p(product), json: { selection, instruction, asked } })),
  runRequest: (id: number): Promise<AgentRequest> => call(r.requests[":id"].run.$post({ param: { id: String(id) } })),
  cancelRequest: (id: number): Promise<{ ok: true }> => call(r.requests[":id"].$delete({ param: { id: String(id) } })),
  connectors: (product: string, refresh = false): Promise<Connector[]> => call(P.connectors.$get({ ...p(product), query: refresh ? { refresh: "1" } : {} })),
  connect: (product: string, name: string, on: boolean): Promise<Connector[]> => call(P.connectors.$post({ ...p(product), json: { name, on } })),
  doneAdvice: (product: string): Promise<{ ok: true }> => call(P.advice.$delete({ ...p(product), query: { node: "" } })),
  adoptAdvice: (product: string): Promise<{ ok: true }> => call(P.advice.adopt.$post({ ...p(product), query: { node: "" } })),
  assets: (product: string): Promise<(Asset & { verdict: Verdict })[]> => call(P.assets.$get(p(product))),
  saveAsset: (product: string, id: string, patch: AssetPatch): Promise<Asset> => call(P.assets[":asset"].$put({ ...asset(product, id), json: patch })),
  deleteAsset: (product: string, id: string): Promise<{ ok: true }> => call(P.assets[":asset"].$delete(asset(product, id))),
  decideAsset: (product: string, id: string, accept: boolean): Promise<Asset> => call(P.assets[":asset"].suggestion.$post({ ...asset(product, id), json: { accept } })),
  approveAsset: (product: string, id: string, hash: string, override?: string): Promise<Asset> => call(P.assets[":asset"].approve.$post({ ...asset(product, id), json: { hash, ...(override ? { override } : {}) } })),
  // Files the request that puts an approved email in Gmail drafts; watch it in the workspace's requests.
  gmailAsset: (product: string, id: string): Promise<AgentRequest> => call(P.assets[":asset"].gmail.$post(asset(product, id))),
  deliverAsset: (product: string, id: string, via: "gmail" | "copied"): Promise<Asset> => call(P.assets[":asset"].delivered.$post({ ...asset(product, id), json: { via } })),
  publishAsset: (product: string, id: string, replace = false): Promise<Asset> => call(P.assets[":asset"].publish.$post({ ...asset(product, id), json: { replace } })),
  addSaid: (product: string, said: { card: string; quote: string; source: string }): Promise<{ id: number }> => call(P.said.$post({ ...p(product), json: said })),
  removeSaid: (product: string, id: number, card: string): Promise<{ ok: true }> => call(P.said[":id"].$delete({ param: { product, id: String(id) }, query: { card } })),
  // Pull what came back by ref from the granted tools now (read-only, within the daily ceiling).
  pullResults: (product: string): Promise<{ ok: boolean; recorded: number; note: string; missing: string[] }> => call(P.results.pull.$post(p(product))),
  setBet: (product: string, bet: Bet): Promise<Offer> => call(P.bet.$put({ ...p(product), json: bet })),
  repos: (): Promise<Repo[]> => call(r.repos.$get()),
  register: (dir: string): Promise<{ product: string }> => call(r.register.$post({ json: { dir } })),
  startBlank: (dir: string): Promise<{ product: string }> => call(r.start.blank.$post({ json: { dir } })),
  start: (dir: string): Promise<StartState> => call(r.start.$post({ json: { dir } })),
  startState: (dir: string): Promise<StartState> => call(r.start.$get({ query: { dir } })),
};
