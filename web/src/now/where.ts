// A place in the app's address, and back: #/ is everything, #/in/acme a product, and what's in it goes
// after ?at=, a page by its path (?at=/prices) and anything else by its kind (?at=change/a1b2). Any
// thing the protocol can name has a link.

import { addressOf, partsOfAddress } from "@protocol/client.ts";
import type { Address } from "@protocol/types.ts";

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
