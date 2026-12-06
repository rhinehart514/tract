// The app's address: #/ is the portfolio home; #/p/<product>[/b/<card>] a product and its card;
// either can end in /s/settings|start for a sheet. Pure functions, so
// what Back does is testable without a browser (tests/route.test.ts).

export type SheetId = "settings" | "start";

export const SHEET_TITLE: Record<SheetId, string> = { settings: "Settings", start: "Start a product" };

// The sheet open in an address, if any.
export const sheetOf = (hash: string): SheetId | null => {
  const t = /\/s\/([a-z]+)$/.exec(hash)?.[1];
  return t === "settings" || t === "start" ? t : null;
};

// The product and card an address points at.
export const linkOf = (hash: string): { product: string; block: string | null } | null => {
  const m = /^#\/p\/([^/]+)(?:\/b\/([^/]+))?/.exec(hash);
  return m ? { product: decodeURIComponent(m[1] ?? ""), block: m[2] ? decodeURIComponent(m[2]) : null } : null;
};

// The address for what's on screen: a product and its card, or the portfolio home.
export const addressOf = (product: string | null, selected: string | null, sheet: SheetId | null): string => {
  const base = product ? `#/p/${encodeURIComponent(product)}${selected ? `/b/${encodeURIComponent(selected)}` : ""}` : "#";
  return sheet ? `${base}/s/${sheet}` : product ? base : "#/";
};

type HistoryStep = { action: "none" | "back" | "replace" | "push"; sheetPushed: boolean };

// How the browser's history follows the screen. Opening a card or a sheet adds a step, so
// Back closes it; closing a sheet that was opened as a step goes back instead of adding
// one; anything else (another product, a card swapped for another) replaces the address.
// `sheetPushed`: the current entry is a sheet this app pushed.
export const historyStep = (current: string, address: string, sheetPushed: boolean): HistoryStep => {
  if (!address || current === address) return { action: "none", sheetPushed };
  // Opening the app with no address: it's the home, not a step.
  if (!current || current === "#") return { action: "replace", sheetPushed };
  const at = (h: string) => h.replace(/\/(b|s)\/.*$/, "").replace(/\/$/, "");
  const adds = (part: string) => !current.includes(part) && address.includes(part);
  const opening = at(current) === at(address) && (adds("/b/") || adds("/s/"));
  if (sheetPushed && current.includes("/s/") && !address.includes("/s/") && current.replace(/\/s\/[a-z]+$/, "") === address.replace(/\/$/, "")) return { action: "back", sheetPushed: false };
  if (at(current) === at(address) && !opening) return { action: "replace", sheetPushed };
  return { action: "push", sheetPushed: opening && adds("/s/") };
};
