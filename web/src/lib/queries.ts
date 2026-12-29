// Query keys and the client, in one place, so live updates (useLiveEvents) invalidate
// exactly what the views read.

import { QueryClient } from "@tanstack/react-query";

export const keys = {
  state: ["state"] as const,
  build: ["build"] as const,
  offer: (product: string) => ["offer", product] as const,
  repos: ["repos"] as const,
  portfolio: ["portfolio"] as const,
  connectors: (product: string) => ["connectors", product] as const,
  start: (dir: string) => ["start", dir] as const,
};

// Live updates keep data fresh, so a refetch on focus is only the fallback for a dropped stream.
export const createQueryClient = (): QueryClient =>
  new QueryClient({ defaultOptions: { queries: { staleTime: 5_000, retry: 1, refetchOnWindowFocus: true } } });
