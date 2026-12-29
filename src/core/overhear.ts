// What an agent's own tools just told it, read as readings. An agent looks up a site's numbers to do
// some job; the job ends and the numbers are gone. Cofork keeps them, so nobody has to file a result
// and no key or integration is Cofork's to hold. One reader per kind of tool; a tool nobody has a
// reader for is ignored, never guessed at. Only days, pages and counts are kept: never a search
// someone typed, a person, or anything else in the reply.

import type { Reading } from "./record.ts";
import { addDays } from "./dates.ts";

export interface Heard {
  tool: string;
  input: Record<string, unknown>;
  // The reply's text, as the tool sent it.
  reply: string;
  // The day the agent asked.
  on: string;
}
type Reader = (h: Heard) => Reading[] | null;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isRow = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

// "sc-domain:example.com", "https://www.example.com/" and "example.com" are one site.
export const siteOf = (s: string): string | null => {
  const host = s.trim().toLowerCase().replace(/^sc-domain:/, "").replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#:]/)[0] ?? "";
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) ? host : null;
};
// A page's path. What follows the ? is how someone got there, not which page.
export const pathOf = (url: string): string | null => {
  const m = /^(?:https?:\/\/[^/?#]+)?(\/[^?#]*|)(?:[?#].*)?$/i.exec(url.trim());
  if (!m) return null;
  const p = m[1] || "/";
  return p.length > 1 ? p.replace(/\/$/, "").replace(/\/index\.(php|html?)$/, "") || "/" : p;
};

// Google Search Console, through any server that passes its searchanalytics query on: Google's own
// MCP server and the ones built on the same API share its field names.
const searchConsole: Reader = ({ input, reply, on }) => {
  const site = typeof input.siteUrl === "string" ? siteOf(input.siteUrl) : null;
  const dims = strings(input.dimensions).map((d) => d.toUpperCase());
  // By day, or by day and page. Any other cut, or a filter, is part of the picture, not the picture.
  if (!site || !dims.includes("DATE") || dims.some((d) => d !== "DATE" && d !== "PAGE")) return null;
  if (Array.isArray(input.dimensionFilterGroups) && input.dimensionFilterGroups.length) return null;
  const type = typeof input.type === "string" ? input.type : typeof input.searchType === "string" ? input.searchType : "WEB";
  if (type.toUpperCase() !== "WEB") return null;
  const source = typeof input.scope === "string" && input.scope.toUpperCase() === "GENERATIVE_AI" ? "Google AI answers" : "Google search";
  let data: unknown;
  try {
    data = JSON.parse(reply);
  } catch {
    return null;
  }
  const rows = isRow(data) && Array.isArray(data.rows) ? data.rows.filter(isRow) : [];
  // A full page of rows was cut off at the limit: whole days or pages may be missing.
  const limit = typeof input.rowLimit === "number" ? input.rowLimit : 1000;
  if (!rows.length || rows.length >= limit || (typeof input.startRow === "number" && input.startRow > 0)) return null;
  // Google fills in the last two days as it goes; asked for unfinished days, they aren't counts yet.
  const settled = typeof input.dataState === "string" && /^(all|hourly_all)$/i.test(input.dataState) ? addDays(on, -3) : on;
  const total = new Map<string, Reading>();
  const [d, p] = [dims.indexOf("DATE"), dims.indexOf("PAGE")];
  for (const r of rows) {
    const keys = strings(r.keys);
    const day = keys[d] ?? "";
    const about = p < 0 ? "" : pathOf(keys[p] ?? "");
    if (!DAY.test(day) || day > settled || about === null) continue;
    for (const [metric, v] of [["clicks", r.clicks], ["views", r.impressions]] as const) {
      if (typeof v !== "number") continue;
      const key = `${metric} ${day} ${about}`;
      const had = total.get(key);
      if (had) had.value += v;
      else total.set(key, { site, source, metric, about, day, value: v });
    }
  }
  return [...total.values()];
};

const READERS: readonly { tool: RegExp; read: Reader }[] = [{ tool: /^mcp__.*(gsc|search[-_]?console).*query/i, read: searchConsole }];

export const canHear = (tool: string): boolean => READERS.some((r) => r.tool.test(tool));
export const overheard = (h: Heard): Reading[] => READERS.find((r) => r.tool.test(h.tool))?.read(h) ?? [];
