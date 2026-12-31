// Which environment an address opens, and where the addresses of screens that are gone now lead.

import { startOf, STARTS } from "./starts.ts";

const atOf = (hash: string): string => new URLSearchParams(hash.split("?")[1] ?? "").get("at") ?? "";
export const envOf = (hash: string): string => {
  const id = /^env\/([\w-]+)/.exec(atOf(hash))?.[1] ?? "";
  return startOf(id)?.id ?? (STARTS[0]?.id as string);
};

const WAS: Record<string, string> = { goal: "stand", approach: "approaches", money: "stand", person: "people", waiting: "waiting", next: "channel", authority: "authority", receipt: "authority" };
export const redirected = (hash: string): string | null => {
  const at = atOf(hash);
  if (at !== "work" && at !== "channel") return null;
  const q = new URLSearchParams(hash.split("?")[1] ?? "");
  const start = at === "channel" ? "channel" : (WAS[q.get("kind") ?? ""] ?? "stand");
  return `${hash.split("?")[0] || "#/"}?at=env%2F${start}`;
};
