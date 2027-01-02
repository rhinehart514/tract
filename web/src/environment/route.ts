// Which environment an address opens, and where the addresses of screens that are gone now lead.

import { startOf, STARTS } from "./starts.ts";

const atOf = (hash: string): string => new URLSearchParams(hash.split("?")[1] ?? "").get("at") ?? "";
export const envOf = (hash: string): string => {
  const id = /^env\/([\w-]+)/.exec(atOf(hash))?.[1] ?? "";
  return startOf(id)?.id ?? (STARTS[0]?.id as string);
};

// What's gone: where things stand and the list of what waited are Home and the business itself, and what
// runs without the person is with the agents.
const AGENTS = "#/agents";
const WAS: Record<string, string> = { approach: "approaches", money: "people", person: "people", waiting: "waiting", next: "channel" };
export const redirected = (hash: string): string | null => {
  const [path = "", query = ""] = hash.split("?");
  if (/^#\/waiting\/?$/.test(path)) return "#/";
  const at = atOf(hash);
  const own = /^env(?:\/([\w-]*))?$/.exec(at);
  if (!own && at !== "work" && at !== "channel") return null;
  const kind = new URLSearchParams(query).get("kind") ?? "";
  const start = own ? (own[1] ?? "") : at === "channel" ? "channel" : kind === "authority" || kind === "receipt" ? "authority" : (WAS[kind] ?? "");
  if (start === "authority") return AGENTS;
  if (!startOf(start)) return path || "#/";
  return own ? null : `${path || "#/"}?at=env%2F${start}`;
};
