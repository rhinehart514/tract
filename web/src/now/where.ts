// A place in the app's address, and back: #/ is everything, #/in/acme a product, and what's in it goes
// after ?at=, a page by its path (?at=/prices) and anything else by its kind (?at=change/a1b2). Any
// thing the protocol can name has a link.

import { addressOf, partsOfAddress } from "../../../src/protocol/client.ts";
import type { Address } from "../../../src/protocol/types.ts";

export const hashOf = (at: Address): string => {
  const { space, kind, id } = partsOfAddress(at);
  if (!space) return "#/";
  const rest = !kind ? "" : kind === "page" && id.startsWith("/") ? id : `${kind}/${id}`;
  return `#/in/${encodeURIComponent(space)}${rest ? `?at=${encodeURIComponent(rest)}` : ""}`;
};

export const addressIn = (hash: string): Address => {
  const [path = "", query = ""] = hash.split("?");
  const space = /^#\/in\/([^/]+)/.exec(path)?.[1];
  if (!space) return "";
  const s = partsOfAddress(space).space;
  const rest = new URLSearchParams(query).get("at") ?? "";
  if (!rest) return addressOf(s);
  if (rest.startsWith("/")) return addressOf(s, "page", rest);
  const cut = rest.indexOf("/");
  return cut < 0 ? addressOf(s) : addressOf(s, rest.slice(0, cut), rest.slice(cut + 1));
};

// All there is of one kind, wherever it is: #/waiting is what waits on you, across every product.
export const WAITING = "#/waiting";
// Every loop in every business, as one picture.
export const MAP = "#/map";
export const kindIn = (hash: string): string => (/^#\/waiting\/?$/.test(hash.split("?")[0] ?? "") ? "waiting" : "");

export const spaceOf = (at: Address): string => partsOfAddress(at).space;

// The workspace an address opens: a business by itself opens one (`id` null: whichever was last), and
// any other thing in it has a view of its own, as does all of it (?at=all).
export const workspaceIn = (hash: string): { space: string; id: string | null } | null => {
  const [path = "", query = ""] = hash.replace(/\/s\/(settings|start)(?=\?|$)/, "").split("?");
  const m = /^#\/in\/([^/]+)\/?$/.exec(path);
  if (!m?.[1]) return null;
  const space = partsOfAddress(m[1]).space;
  const rest = new URLSearchParams(query).get("at");
  if (!rest) return { space, id: null };
  const w = /^workspace\/([^/]+)$/.exec(rest)?.[1];
  return w ? { space, id: partsOfAddress(w).space } : null;
};

// The place last shown and the row each was left by. Now and a workspace are different screens, so
// neither can remember this for itself: it's what lets Back land on the row you went in from.
export const trail: { place: string | null; from: Map<string, { to: string; scroll: number }> } = { place: null, from: new Map() };
