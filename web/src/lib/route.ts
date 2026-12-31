// The app's address. A place is #/ (every business) or #/in/<business>[?at=...] (it, or anything in it);
// now/where.ts reads those. Settings is a sheet over any of them, /s/settings, so Back closes it.
// Pure functions, so it's testable without a browser.

export type SheetId = "settings";

export const SHEET_TITLE: Record<SheetId, string> = { settings: "Settings" };

const SHEET = /\/s\/(settings)$/;
const split = (hash: string): [string, string] => {
  const q = hash.indexOf("?");
  return q < 0 ? [hash, ""] : [hash.slice(0, q), hash.slice(q)];
};

// The sheet open in an address, if any.
export const sheetOf = (hash: string): SheetId | null => (SHEET.exec(split(hash)[0])?.[1] as SheetId | undefined) ?? null;

// The same place with a sheet over it, or with none.
export const withSheet = (hash: string, sheet: SheetId | null): string => {
  const [path, query] = split(hash);
  const base = path.replace(SHEET, "").replace(/\/$/, "").replace(/^#?$/, "#");
  return (sheet ? `${base}/s/${sheet}` : base === "#" ? "#/" : base) + query;
};

// Links to screens that are gone are out in the world: the old board (#/p/<product>, .../b/<card>) goes
// to its business, and the map and the old start sheet to every business. Null for any other address.
export const oldLink = (hash: string): string | null => {
  const m = /^#\/p\/([^/?]+)/.exec(hash);
  if (m) return decodeURIComponent(m[1] ?? "");
  return /^#\/map(\?|\/|$)|\/s\/start(\?|$)/.test(hash) ? "" : null;
};
