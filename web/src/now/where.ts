// A place in the app's address, and back: #/ is every business, #/in/acme one of them, and what's in it
// goes after ?at=, a page by its path (?at=/prices) and anything else by its kind (?at=change/a1b2).
// A business alone is its drawing; ?at=env/stand and the like are its screens of numbers.
// A kind a business was taught has a / in its own name, written %2F. ?at=experiments is its bets. Any thing the protocol can name has a link.

import { addressOf, partsOfAddress } from "../../../src/protocol/client.ts";
import type { Address } from "../../../src/protocol/types.ts";

export const hashOf = (at: Address): string => {
  const { space, kind, id } = partsOfAddress(at);
  if (!space) return "#/";
  const rest = !kind ? "" : kind === "page" && id.startsWith("/") ? id : `${encodeURIComponent(kind)}/${id}`;
  return `#/in/${encodeURIComponent(space)}${rest ? `?at=${encodeURIComponent(rest)}` : ""}`;
};

// A business's bets; with a step, or words for the first one, filled in.
export const experimentsHash = (space: string, o: { step?: string | undefined; what?: string | undefined } = {}): string => {
  const q = new URLSearchParams({ at: "experiments", ...(o.step ? { step: o.step } : {}), ...(o.what ? { what: o.what } : {}) });
  return `#/in/${encodeURIComponent(space)}?${q.toString()}`;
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
  return cut < 0 ? addressOf(s) : addressOf(s, partsOfAddress(rest.slice(0, cut)).space, rest.slice(cut + 1));
};

export const spaceOf = (at: Address): string => partsOfAddress(at).space;

// How far out the person is: every business, one of them (its drawing), its numbers, its bets, one
// intent in it, a flow, or one thing. Escape goes one out.
export type Level = "portfolio" | "business" | "numbers" | "experiments" | "workspace" | "flow" | "thing";
export interface Place {
  level: Level;
  space: string | null;
  id: string | null;
  out: string;
}
// A drawing fills the screen and has its own line to type on.
export const onCanvas = (p: Place): boolean => p.space !== null && (p.level === "business" || p.level === "flow");
// Where a business's numbers are.
export const numbersHash = (space: string): string => `#/in/${encodeURIComponent(space)}?at=env%2Fstand`;
export const placeIn = (hash: string): Place => {
  const [path = "", query = ""] = hash.replace(/\/s\/settings(?=\?|$)/, "").split("?");
  const m = /^#\/in\/([^/]+)\/?$/.exec(path);
  if (!m?.[1]) return { level: "portfolio", space: null, id: null, out: "#/" };
  const space = partsOfAddress(m[1]).space;
  const rest = new URLSearchParams(query).get("at");
  if (!rest) return { level: "business", space, id: null, out: "#/" };
  if (rest === "experiments") return { level: "experiments", space, id: null, out: hashOf(space) };
  const at = addressIn(hash);
  const { kind, id } = partsOfAddress(at);
  if (kind === "workspace") return { level: "workspace", space, id, out: hashOf(space) };
  if (kind === "flow") return { level: "flow", space, id, out: hashOf(space) };
  // The business itself, asked something: the words are the address, so Back and a link both work.
  if (kind === "view") return { level: "business", space, id, out: hashOf(space) };
  if (kind === "business") return { level: "business", space, id: null, out: "#/" };
  if (kind === "env" || kind === "system") return { level: "numbers", space, id: null, out: hashOf(space) };
  // Anything written as nothing in particular is the business itself.
  if (!kind) return { level: "business", space, id: null, out: "#/" };
  return { level: "thing", space, id: at, out: hashOf(space) };
};
