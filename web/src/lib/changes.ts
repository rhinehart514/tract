// Each change the server reports (GET /api/events), turned into the refetches that show it. What
// Now and a flow show comes over the protocol's own watch (lib/protocol.ts); this is for the rest:
// the list of products, settings and starting one.

import type { QueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { keys } from "./queries.ts";

export const Change = z.object({
  product: z.string().nullable(),
  kind: z.enum(["file", "requests", "signals", "offer", "products", "start"]),
  dir: z.string().optional(),
});
export type Change = z.infer<typeof Change>;

export const parsed = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

export const apply = (qc: QueryClient, e: Change) => {
  const reload = (queryKey: readonly unknown[]) => void qc.invalidateQueries({ queryKey });
  if (e.kind === "start") {
    if (e.dir) reload(keys.start(e.dir));
    reload(keys.repos);
    return;
  }
  reload(keys.state);
  reload(keys.portfolio);
  if (e.kind === "products" || !e.product) reload(keys.repos);
  // The rules in settings come from the .tract file, and proposals and alerts change it.
  if (e.product && e.kind !== "requests" && e.kind !== "signals") reload(keys.offer(e.product));
};
