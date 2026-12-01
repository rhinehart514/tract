import type { Check } from "@core/lint.ts";
import type { CardDetail, Outcome, Rule, State, Truth } from "@core/types.ts";

export type DetailWithChecks = CardDetail & { checks: Check[]; composeUrl?: string };
export type PlayStat = { play: string; sends: number; replies: number; kill: boolean };
export type QuickAction = "write" | "watch" | "not_a_fit" | "skip" | "reopen";

const call = async <T,>(path: string, init?: RequestInit): Promise<T> => {
  const res = await fetch(path, { ...init, headers: { "content-type": "application/json", ...init?.headers } });
  const data: unknown = await res.json().catch(() => ({ error: `The server answered ${res.status}.` }));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `The server answered ${res.status}.`);
  return data as T;
};

const post = <T,>(path: string, body?: unknown) => call<T>(path, { method: "POST", body: JSON.stringify(body ?? {}) });

export const api = {
  state: () => call<State>("/api/state"),
  truth: (product: string) => call<Truth>(`/api/products/${product}/truth`),
  plays: (product: string) => call<PlayStat[]>(`/api/products/${product}/plays`),
  find: (product: string) => post<{ added: number; seen: number; errors: string[] }>(`/api/products/${product}/find`),
  card: (id: number) => call<DetailWithChecks>(`/api/cards/${id}`),
  act: (id: number, action: QuickAction, reason?: string) => post<DetailWithChecks>(`/api/cards/${id}/act`, { action, reason }),
  saveDraft: (id: number, draft: { to: string; subject: string; body: string }) =>
    call<DetailWithChecks>(`/api/cards/${id}/draft`, { method: "PUT", body: JSON.stringify(draft) }),
  approve: (id: number) => post<DetailWithChecks>(`/api/cards/${id}/approve`),
  sent: (id: number) => post<DetailWithChecks>(`/api/cards/${id}/sent`),
  outcome: (id: number, outcome: Outcome, note?: string) => post<DetailWithChecks>(`/api/cards/${id}/outcome`, { outcome, note }),
  note: (id: number, body: string) => post<DetailWithChecks>(`/api/cards/${id}/notes`, { body }),
  decideRule: (id: number, status: "accepted" | "rejected") => post<Rule>(`/api/rules/${id}`, { status }),
};

export const ago = (sqlTime: string): string => {
  const t = Date.parse(`${sqlTime.replace(" ", "T")}Z`);
  if (Number.isNaN(t)) return "";
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h}h` : `${Math.round(h / 24)}d`;
};
