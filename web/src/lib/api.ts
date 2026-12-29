// The app's way to the server for what the protocol doesn't cover: the list of products, settings,
// starting and recovering one. Paths and inputs come from the server's own routes (AppType), so a
// route that changes shape stops this file compiling.

import { hc } from "hono/client";
import { z } from "zod";
import type { Decision } from "@core/decide.ts";
import type { AgentRequest, Connector, Offer, PortfolioRow, State, You } from "@core/types.ts";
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

// The launch key the server wrote into this page (src/server/guard.ts): every /api request carries it,
// so another website can't drive the app. A restarted server has a new key; the page reloads for it.
const KEY = typeof document === "undefined" ? "" : (document.querySelector<HTMLMetaElement>('meta[name="tract-key"]')?.content ?? "");
const keyed = (init?: RequestInit): RequestInit => {
  const headers = new Headers(init?.headers);
  if (KEY) headers.set("x-tract-key", KEY);
  return { ...init, headers };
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
  if (detail) console.error(`Cofork: ${detail}`);
  throw new ApiError((d.success ? d.data.error : undefined) ?? `The server answered ${res.status}.`, (d.success ? d.data.code : undefined) ?? "unknown", detail);
};

export const api = {
  // The menu only: finds and people stay on the server.
  state: (): Promise<State> => call(r.state.$get({ query: { lean: "1" } })),
  // Which code the server runs, and what else runs other code or wrote a dev copy (src/shared/build.ts).
  build: () => call(r.build.$get()),
  // The product's facts and the rules its copy follows.
  offer: (product: string): Promise<Offer> => call(r.products[":product"].offer.$get({ param: { product } })),
  // A product that lost its .tract file: bring it back from git, or stop tracking it.
  restore: (product: string): Promise<unknown> => call(r.products[":product"].restore.$post({ param: { product } })),
  forget: (product: string): Promise<unknown> => call(r.products[":product"].$delete({ param: { product } })),
  // Asks an agent for work.
  request: (product: string, selection: string[], instruction: string, asked = ""): Promise<AgentRequest> => call(r.products[":product"].requests.$post({ param: { product }, json: { selection, instruction, asked } })),
  // What Claude may read for a product; a tool that's on can be turned on for more in one step.
  connectors: (product: string, refresh = false): Promise<Connector[]> => call(r.products[":product"].connectors.$get({ param: { product }, query: refresh ? { refresh: "1" } : {} })),
  connect: (product: string, name: string, on: boolean): Promise<Connector[]> => call(r.products[":product"].connectors.$post({ param: { product }, json: { name, on } })),
  grantMany: (name: string, on: boolean, products: string[]): Promise<{ granted: number }> => call(r.portfolio.connectors.$post({ json: { name, on, products } })),
  // A secret something connected needs: it only goes in.
  secret: (capability: string, name: string, value: string): Promise<unknown> => call(r.capabilities.secret.$post({ json: { capability, name, value } })),
  // You across every product, and the day's budget for agent work.
  portfolio: (): Promise<Portfolio> => call(r.portfolio.$get()),
  saveYou: (you: You): Promise<You> => call(r.you.$put({ json: you })),
  setBudget: (daily: number): Promise<Spend> => call(r.portfolio.budget.$put({ json: { daily } })),
  // Starting a product.
  repos: (): Promise<Repo[]> => call(r.repos.$get()),
  register: (dir: string): Promise<{ product: string }> => call(r.register.$post({ json: { dir } })),
  startBlank: (dir: string): Promise<{ product: string }> => call(r.start.blank.$post({ json: { dir } })),
  start: (dir: string): Promise<StartState> => call(r.start.$post({ json: { dir } })),
  startState: (dir: string): Promise<StartState> => call(r.start.$get({ query: { dir } })),
};
