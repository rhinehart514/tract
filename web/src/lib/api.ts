import type { AgentRequest, Connector, ArchDiff, ArchMetrics, Architecture, SurfacePreview, Workspace, ActionBatch, ChannelId, Exclusion, FrameDetail, Offer, Outcome, Proposal, Result, Signal, SignalDetail, State, StrategyRule, TimelineItem, Account } from "@core/types.ts";
import type { Delivery } from "@core/channels.ts";

export type Draft = { to: string; subject: string; title: string; body: string };

export class ApiError extends Error {
  code: string;
  constructor(message: string, code: string) {
    super(message);
    this.code = code;
  }
}

const call = async <T,>(path: string, init?: RequestInit): Promise<T> => {
  const res = await fetch(path, { ...init, headers: { "content-type": "application/json", ...init?.headers } });
  const data: unknown = await res.json().catch(() => ({ error: `The server answered ${res.status}.`, code: "network" }));
  if (!res.ok) {
    const d = data as { error?: string; code?: string };
    throw new ApiError(d.error ?? `The server answered ${res.status}.`, d.code ?? "unknown");
  }
  return data as T;
};
const send = <T,>(method: string, path: string, body?: unknown) => call<T>(path, { method, body: JSON.stringify(body ?? {}) });

export const api = {
  state: () => call<State>("/api/state"),
  offer: (product: string) => call<Offer>(`/api/products/${product}/offer`),
  confirmClaim: (product: string, claim: string) => send<Offer>("POST", `/api/products/${product}/claims/${encodeURIComponent(claim)}/confirm`),
  commitRule: (product: string, rule: Pick<StrategyRule, "scope" | "kind" | "value">) => send<StrategyRule>("POST", `/api/products/${product}/rules`, rule),
  decide: (id: number, decision: "accepted" | "rejected") => send<Proposal>("POST", `/api/proposals/${id}`, { decision }),
  find: (product: string) => send<{ added: number; seen: number; errors: string[] }>("POST", `/api/products/${product}/find`),
  market: (product: string) => send<unknown[]>("POST", `/api/products/${product}/market`),

  signal: (id: number) => call<SignalDetail>(`/api/signals/${id}`),
  dismiss: (signalIds: number[], reason: string) => send<Signal[]>("POST", "/api/signals/dismiss", { signalIds, reason }),
  tag: (signalIds: number[], themes: string[]) => send<Signal[]>("POST", "/api/signals/tag", { signalIds, themes }),
  reopen: (id: number) => send<Signal>("POST", `/api/signals/${id}/reopen`),

  draft: (signalIds: number[], channel: ChannelId, audience = "default") => send<FrameDetail>("POST", "/api/frames", { signalIds, channel, audience }),
  frame: (id: number) => call<FrameDetail>(`/api/frames/${id}`),
  edit: (id: number, patch: Partial<Draft> & { audience?: string }) => send<FrameDetail>("PUT", `/api/frames/${id}`, patch),
  discard: (id: number) => send<{ ok: true }>("DELETE", `/api/frames/${id}`),
  approve: (id: number, override?: string) => send<FrameDetail & { batchId: number }>("POST", `/api/frames/${id}/approve`, { override }),
  outcome: (id: number, outcome: Outcome, quote?: string) => send<FrameDetail>("POST", `/api/frames/${id}/outcome`, { outcome, quote }),
  removed: (before: string, after: string) => send<string[]>("POST", "/api/edits/removed", { before, after }),

  batch: (id: number) => call<ActionBatch>(`/api/batches/${id}`),
  approveBatch: (id: number) => send<ActionBatch>("POST", `/api/batches/${id}/approve`),
  abortBatch: (id: number, reason: string) => send<ActionBatch>("POST", `/api/batches/${id}/abort`, { reason }),
  deliveries: (batchId: number, frameId: number) => call<Delivery[]>(`/api/batches/${batchId}/items/${frameId}/deliveries`),
  sendItem: (batchId: number, frameId: number) => send<FrameDetail & { file: string | null }>("POST", `/api/batches/${batchId}/items/${frameId}/send`),

  account: (id: number) => call<{ account: Account; timeline: TimelineItem[] }>(`/api/accounts/${id}`),
  setAccount: (id: number, status: "cold" | "customer" | "do_not_contact") => send<Account>("POST", `/api/accounts/${id}/status`, { status }),
  exclusions: () => call<Exclusion[]>("/api/exclusions"),
  exclude: (pattern: string, reason: string) => send<Exclusion>("POST", "/api/exclusions", { pattern, reason }),
  unexclude: (id: number) => send<{ ok: true }>("DELETE", `/api/exclusions/${id}`),
  workspace: (product: string, branch: string) => call<Workspace>(`/api/products/${product}/workspace?branch=${encodeURIComponent(branch)}`),
  saveArchitecture: (product: string, branch: string, architecture: Architecture) => send<Workspace>("PUT", `/api/products/${product}/architecture`, { branch, architecture }),
  createBranch: (product: string, name: string, description: string, from: string) => send<Workspace>("POST", `/api/products/${product}/branches`, { name, description, from }),
  dropBranch: (product: string, name: string) => send<{ ok: true }>("DELETE", `/api/products/${product}/branches/${name}`),
  merge: (product: string, name: string) => send<Workspace>("POST", `/api/products/${product}/branches/${name}/merge`),
  compare: (product: string, a: string, b: string) => call<{ diff: ArchDiff; metrics: [ArchMetrics, ArchMetrics] }>(`/api/products/${product}/compare?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}`),
  evidence: (product: string, nodeId: string, signalId: number, linked: boolean) => send<{ ok: true }>("POST", `/api/products/${product}/evidence`, { nodeId, signalId, linked }),
  preview: (url: string) => send<SurfacePreview>("POST", "/api/previews", { url }),
  request: (product: string, branch: string, selection: string[], instruction: string) => send<AgentRequest>("POST", `/api/products/${product}/requests`, { branch, selection, instruction }),
  runRequest: (id: number) => send<AgentRequest>("POST", `/api/requests/${id}/run`),
  cancelRequest: (id: number) => send<{ ok: true }>("DELETE", `/api/requests/${id}`),
  connectors: (product: string, refresh = false) => call<Connector[]>(`/api/products/${product}/connectors${refresh ? "?refresh=1" : ""}`),
  connect: (product: string, name: string, on: boolean) => send<Connector[]>("POST", `/api/products/${product}/connectors`, { name, on }),

  result: (ref: string, kind: Result["kind"], value = 0) => send<Result>("POST", "/api/results", { ref, kind, value, source: "you" }),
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

export const hoursSince = (sqlTime: string): number => {
  const t = Date.parse(sqlTime.includes("T") ? sqlTime : `${sqlTime.replace(" ", "T")}Z`);
  return Number.isNaN(t) ? 0 : Math.max(0, (Date.now() - t) / 3_600_000);
};
