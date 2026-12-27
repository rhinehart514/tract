// The app's address: #/ is the portfolio home; #/p/<product>[/b/<card>] a product and its card;
// either can end in /s/settings|start for a sheet. The home
// goes deeper by itself: #/in/<product>[?at=/events/*] is one product, or one part of it; #/waiting is
// everything that needs a yes. A product's address can carry what its panels
// show after a `?`: tab=activity (the right panel's tab), inbox=<id> (the waiting item open in it),
// look=1 (the look pill's list open). Addresses without them are what they always were. Pure
// functions, so what Back does is testable without a browser (tests/route.test.ts).

export type SheetId = "settings" | "start";

export const SHEET_TITLE: Record<SheetId, string> = { settings: "Settings", start: "Start a product" };

// What a product's panels show, kept in its address so a reload or a shared link lands there too.
export type PanelView = { tab: "activity" | null; inbox: string | null; look: boolean };
export const NO_VIEW: PanelView = { tab: null, inbox: null, look: false };

// The address without what its panels show.
const pathOf = (hash: string): string => hash.split("?")[0] ?? "";

export const viewOf = (hash: string): PanelView => {
  const q = new URLSearchParams(hash.split("?")[1] ?? "");
  return { tab: q.get("tab") === "activity" ? "activity" : null, inbox: q.get("inbox") || null, look: q.get("look") === "1" };
};

export const sameView = (a: PanelView, b: PanelView): boolean => a.tab === b.tab && a.inbox === b.inbox && a.look === b.look;

// The sheet open in an address, if any.
export const sheetOf = (hash: string): SheetId | null => {
  const t = /\/s\/([a-z]+)$/.exec(pathOf(hash))?.[1];
  return t === "settings" || t === "start" ? t : null;
};

// The product and card an address points at.
export const linkOf = (hash: string): { product: string; block: string | null } | null => {
  const m = /^#\/p\/([^/]+)(?:\/b\/([^/]+))?/.exec(pathOf(hash));
  return m ? { product: decodeURIComponent(m[1] ?? ""), block: m[2] ? decodeURIComponent(m[2]) : null } : null;
};

// The address for what's on screen: a product and its card, or the portfolio home.
export const addressOf = (product: string | null, selected: string | null, sheet: SheetId | null, view: PanelView = NO_VIEW): string => {
  const base = product ? `#/p/${encodeURIComponent(product)}${selected ? `/b/${encodeURIComponent(selected)}` : ""}` : "#";
  const q = new URLSearchParams();
  if (product && view.tab) q.set("tab", view.tab);
  if (product && view.inbox) q.set("inbox", view.inbox);
  if (product && view.look) q.set("look", "1");
  const query = q.size ? `?${q.toString()}` : "";
  return (sheet ? `${base}/s/${sheet}` : product ? base : "#/") + query;
};

type HistoryStep = { action: "none" | "back" | "replace" | "push"; sheetPushed: boolean };

// How the browser's history follows the screen. Opening a card or a sheet adds a step, so
// Back closes it; closing a sheet that was opened as a step goes back instead of adding
// one; anything else (another product, a card swapped for another) replaces the address.
// `sheetPushed`: the current entry is a sheet this app pushed.
export const historyStep = (currentFull: string, addressFull: string, sheetPushed: boolean): HistoryStep => {
  if (!addressFull || currentFull === addressFull) return { action: "none", sheetPushed };
  // Only what the panels show changed: the same place, so the same step.
  const current = pathOf(currentFull);
  const address = pathOf(addressFull);
  if (current && current !== "#" && current === address) return { action: "replace", sheetPushed };
  // Opening the app with no address: it's the home, not a step.
  if (!current || current === "#") return { action: "replace", sheetPushed };
  const at = (h: string) => h.replace(/\/(b|s)\/.*$/, "").replace(/\/$/, "");
  const adds = (part: string) => !current.includes(part) && address.includes(part);
  const opening = at(current) === at(address) && (adds("/b/") || adds("/s/"));
  if (sheetPushed && current.includes("/s/") && !address.includes("/s/") && current.replace(/\/s\/[a-z]+$/, "") === address.replace(/\/$/, "")) return { action: "back", sheetPushed: false };
  if (at(current) === at(address) && !opening) return { action: "replace", sheetPushed };
  return { action: "push", sheetPushed: opening && adds("/s/") };
};

// Where on the home you're standing: everything, one product, or some of its pages.
export type Place = { product: string; at: string | null } | null;
export const placeOf = (hash: string): Place => {
  const m = /^#\/in\/([^/?]+)/.exec(pathOf(hash));
  const at = new URLSearchParams(hash.split("?")[1] ?? "").get("at");
  return m ? { product: decodeURIComponent(m[1] ?? ""), at: at?.startsWith("/") ? at : null } : null;
};
export const placeAddress = (p: Place): string => (p ? `#/in/${encodeURIComponent(p.product)}${p.at ? `?at=${encodeURIComponent(p.at)}` : ""}` : "#/");
// Addresses the home looks after itself.
export const isHome = (hash: string): boolean => /^#\/(in\/|waiting)/.test(hash) && !/\/s\//.test(hash);
