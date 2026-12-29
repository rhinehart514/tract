// The app's address. A place is #/ (everything), #/in/<product>[?at=...] (one business or anything in
// it) or #/waiting (what needs a yes); now/where.ts reads those. Any of them can carry a sheet,
// /s/settings or /s/start, so Back closes it. Pure functions, so it's testable without a browser.

export type SheetId = "settings" | "start";

export const SHEET_TITLE: Record<SheetId, string> = { settings: "Settings", start: "Start a product" };

const SHEET = /\/s\/(settings|start)$/;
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

// Links to the old board are out in the world (#/p/<product>, #/p/<product>/b/<card>): each goes to
// its product. Null for any other address.
export const oldLink = (hash: string): string | null => {
  const m = /^#\/p\/([^/?]+)/.exec(hash);
  return m ? decodeURIComponent(m[1] ?? "") : null;
};
