// A source is a plug-in that turns a query into signals. Add one by writing a
// module that exports a Source and listing it in ./index.ts. Sources must be
// public and allowed by their terms (no Reddit API, no LinkedIn scraping).

import type { SignalInput } from "../core/service.ts";
import type { SignalKind } from "../core/types.ts";

export interface SourceContext {
  product: string;
  productName: string;
  play: string;
  // Relevance to this product's buyer, 0-100, computed from gtm.md and the play.
  rate: (text: string) => number;
}

export interface Source {
  type: string;
  label: string;
  produces: SignalKind;
  fetch: (query: string, ctx: SourceContext) => Promise<SignalInput[]>;
}

export const getJson = async (url: string, headers: Record<string, string> = {}): Promise<unknown> => {
  const res = await fetch(url, { headers: { "user-agent": "gtm-cli", ...headers } });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  return res.json();
};

export const ageLabel = (hours: number): string => (hours < 24 ? `${Math.round(hours)}h` : `${Math.round(hours / 24)}d`);
