// Each change the server reports (GET /api/events), turned into the refetches that show it. What
// the screens show is looked at again through the protocol (lib/protocol.ts); this is for the rest:
// the list of products, settings and starting one. "moved" is anything kept that's none of these.

import type { QueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { keys } from "./queries.ts";

export const Change = z.object({
  product: z.string().nullable(),
  kind: z.enum(["file", "requests", "signals", "offer", "products", "start", "activity", "moved"]),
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
    return;
  }
  if (e.kind === "moved" || e.kind === "activity") return;
  reload(keys.state);
  reload(keys.portfolio);
  // The rules in settings come from the .tract file, and proposals and alerts change it.
  if (e.product && e.kind !== "requests" && e.kind !== "signals") reload(keys.offer(e.product));
};
