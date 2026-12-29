// Making a workspace: an id from its name that nothing else has, and there at once.

import { addressOf } from "@protocol/client.ts";
import type { Surface } from "@core/workspace.ts";
import { ask, why } from "./ask";

const slug = (name: string): string => name.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+/, "").slice(0, 55).replace(/-+$/, "") || "workspace";

export const makeWorkspace = async (space: string, name: string, goal: string, surfaces: Surface[] = []): Promise<{ at: string } | { refused: string }> => {
  for (let i = 1; i < 20; i++) {
    // "new" is where one that isn't made yet is, and "main" is every business's own.
    const base = slug(name);
    const id = i === 1 && base !== "new" && base !== "main" ? base : `${base}-${i + 1}`;
    const r = await ask({ space, act: "workspace", on: space, input: { id, name, goal, surfaces } });
    if (r.was === "done") return { at: addressOf(space, "workspace", id) };
    if (r.was !== "refused" || !r.says.startsWith("There's already")) return { refused: why(r) };
  }
  return { refused: "There are too many of that name." };
};
