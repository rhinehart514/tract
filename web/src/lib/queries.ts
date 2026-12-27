// Query keys and the client, in one place, so live updates (useLiveEvents) invalidate
// exactly what the views read.

import { QueryClient } from "@tanstack/react-query";

export const keys = {
  state: ["state"] as const,
  build: ["build"] as const,
  offer: (product: string) => ["offer", product] as const,
  workspace: (product: string) => ["workspace", product] as const,
  // The canvas of real things: pages with proof under their sentences, rivals, where you put them.
  things: (product: string) => ["things", product] as const,
  // One card's list, its rows for the table.
  list: (product: string, card: string) => ["list", product, card] as const,
  repos: ["repos"] as const,
  portfolio: ["portfolio"] as const,
  people: (product: string) => ["people", product] as const,
  // What each change did, and what broke (the record).
  happened: (product: string, pages = "") => ["happened", product, pages] as const,
  connectors: (product: string) => ["connectors", product] as const,
  start: (dir: string) => ["start", dir] as const,
  // A save of a product's board in flight (useWorkspace).
  save: (product: string) => ["save-architecture", product] as const,
};

// Live updates keep data fresh, so a refetch on focus is only the fallback for a dropped stream.
export const createQueryClient = (): QueryClient =>
  new QueryClient({ defaultOptions: { queries: { staleTime: 5_000, retry: 1, refetchOnWindowFocus: true } } });
