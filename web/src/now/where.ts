// A place in the app's address, and back: #/ is every product, #/agents what goes on without the person, #/in/acme
// one business, and what's in it
// goes after ?at=, a page by its path (?at=/prices) and anything else by its kind (?at=change/a1b2).
// A product alone is its picture, and one piece of it (?at=picture/page:/prices) the same picture with that
// close up; ?at=business/now is how it makes money, drawn, and ?at=part/price a part of that; ?at=env/people and the like are panes over its records. A kind a business was taught has a / in its own
// name, written %2F. Any thing the protocol can name has a link.

import { addressOf, partsOfAddress } from "../../../src/protocol/client.ts";
import type { Address } from "../../../src/protocol/types.ts";

export const hashOf = (at: Address): string => {
  const { space, kind, id } = partsOfAddress(at);
  if (!space) return "#/";
  const rest = !kind ? "" : kind === "page" && id.startsWith("/") ? id : `${encodeURIComponent(kind)}/${id}`;
  return `#/in/${encodeURIComponent(space)}${rest ? `?at=${encodeURIComponent(rest)}` : ""}`;
};

// Its screen of bets is gone: what's being tried is a way of looking at the business, or is on the part
// it was about (docs/adr/0061). A link kept to it lands there.
export const TRYING = "What are we trying";
export const oldExperiments = (hash: string): string | null => {
  const [path = "", query = ""] = hash.split("?");
  const q = new URLSearchParams(query);
  const space = /^#\/in\/([^/]+)/.exec(path)?.[1];
  if (!space || q.get("at") !== "experiments") return null;
  const s = partsOfAddress(space).space;
  const step = q.get("step");
  return hashOf(step ? addressOf(s, "part", step) : addressOf(s, "view", TRYING));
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

// A project on this computer that isn't a business here yet, and all of them.
export const foundHash = (id?: string): string => `#/found${id ? `/${id}` : ""}`;

// The product somebody was on last, which is what an address that names nothing opens on.
const LAST = "cofork:last";
export const keepLast = (space: string): void => {
  try {
    window.localStorage.setItem(LAST, space);
  } catch {
    // It opens on the first one.
  }
};
export const lastOne = (spaces: readonly string[]): string | null => {
  let last: string | null = null;
  try {
    last = window.localStorage.getItem(LAST);
  } catch {
    // Kept nowhere.
  }
  return last && spaces.includes(last) ? last : (spaces[0] ?? null);
};

export const spaceOf = (at: Address): string => partsOfAddress(at).space;

// How far out the person is: every business, the agents, one business (its drawing), panes over its records, one intent in it, a
// flow, or one thing. Escape goes one out.
export type Level = "portfolio" | "found" | "agents" | "business" | "numbers" | "workspace" | "flow" | "thing";
export interface Place {
  level: Level;
  space: string | null;
  id: string | null;
  // The part of the business it's about, or a step on one.
  part?: string;
  // The business itself was asked for, whatever is drawn in it.
  whole?: boolean;
  // The piece of its picture that's open.
  piece?: string;
  out: string;
}
// A drawing fills the screen and has its own line to type on.
export const onCanvas = (p: Place): boolean => p.space !== null && (p.level === "business" || p.level === "flow");
export const placeIn = (hash: string): Place => {
  const [path = "", query = ""] = hash.replace(/\/s\/settings(?=\?|$)/, "").split("?");
  const found = /^#\/found(?:\/([a-z0-9-]+))?\/?$/.exec(path);
  if (found) return { level: "found", space: null, id: found[1] ?? null, out: "#/" };
  if (/^#\/agents\/?$/.test(path)) return { level: "agents", space: null, id: null, out: "#/" };
  const m = /^#\/in\/([^/]+)\/?$/.exec(path);
  if (!m?.[1]) return { level: "portfolio", space: null, id: null, out: "#/" };
  const space = partsOfAddress(m[1]).space;
  const rest = new URLSearchParams(query).get("at");
  if (!rest) return { level: "business", space, id: null, out: "#/" };
  const at = addressIn(hash);
  const { kind, id } = partsOfAddress(at);
  if (kind === "workspace") return { level: "workspace", space, id, out: hashOf(space) };
  if (kind === "flow") return { level: "flow", space, id, out: hashOf(space) };
  // The business itself, asked something: the words are the address, so Back and a link both work.
  if (kind === "view") return { level: "business", space, id, whole: true, out: hashOf(space) };
  if (kind === "business" || kind === "system") return { level: "business", space, id: null, whole: true, out: hashOf(space) };
  if ((kind === "part" || kind === "system-step") && id) return { level: "business", space, id: null, part: id, whole: true, out: hashOf(space) };
  // Its picture, and one piece of it close up.
  if (kind === "picture") return id && id !== "whole" ? { level: "business", space, id: null, piece: id, out: hashOf(space) } : { level: "business", space, id: null, out: "#/" };
  if (kind === "env") return { level: "numbers", space, id: null, out: hashOf(space) };
  // Anything written as nothing in particular is the business itself.
  if (!kind) return { level: "business", space, id: null, out: "#/" };
  return { level: "thing", space, id: at, out: hashOf(space) };
};
