import type { Check } from "@core/lint.ts";
import type { ChannelId, MoveDetail, Outcome, Rule, Signal, SignalDetail, State, Truth } from "@core/types.ts";

export type MoveWithChecks = MoveDetail & { checks: Check[] };
export type PlayStat = { play: string; moves: number; replies: number; kill: boolean };
export type Draft = { to: string; subject: string; title: string; body: string };

const call = async <T,>(path: string, init?: RequestInit): Promise<T> => {
  const res = await fetch(path, { ...init, headers: { "content-type": "application/json", ...init?.headers } });
  const data: unknown = await res.json().catch(() => ({ error: `The server answered ${res.status}.` }));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `The server answered ${res.status}.`);
  return data as T;
};
const send = <T,>(method: string, path: string, body?: unknown) => call<T>(path, { method, body: JSON.stringify(body ?? {}) });

export const api = {
  state: () => call<State>("/api/state"),
  truth: (product: string) => call<Truth>(`/api/products/${product}/truth`),
  plays: (product: string) => call<PlayStat[]>(`/api/products/${product}/plays`),
  find: (product: string) => send<{ added: number; seen: number; errors: string[] }>("POST", `/api/products/${product}/find`),
  signal: (id: number) => call<SignalDetail>(`/api/signals/${id}`),
  dismiss: (signalIds: number[], reason: string) => send<Signal[]>("POST", "/api/signals/dismiss", { signalIds, reason }),
  tag: (signalIds: number[], themes: string[]) => send<Signal[]>("POST", "/api/signals/tag", { signalIds, themes }),
  reopen: (id: number) => send<Signal>("POST", `/api/signals/${id}/reopen`),
  respond: (signalIds: number[], channel: ChannelId) => send<MoveWithChecks>("POST", "/api/moves", { signalIds, channel }),
  move: (id: number) => call<MoveWithChecks>(`/api/moves/${id}`),
  saveMove: (id: number, draft: Partial<Draft>) => send<MoveWithChecks>("PUT", `/api/moves/${id}`, draft),
  discard: (id: number) => send<{ ok: true }>("DELETE", `/api/moves/${id}`),
  approve: (id: number) => send<MoveWithChecks>("POST", `/api/moves/${id}/approve`),
  delivered: (id: number) => send<MoveWithChecks>("POST", `/api/moves/${id}/delivered`),
  outcome: (id: number, outcome: Outcome, note?: string) => send<MoveWithChecks>("POST", `/api/moves/${id}/outcome`, { outcome, note }),
  decideRule: (id: number, status: "accepted" | "rejected") => send<Rule>("POST", `/api/rules/${id}`, { status }),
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
