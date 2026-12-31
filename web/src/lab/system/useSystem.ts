// One business's system, followed: the same numbers an agent reads.

import type { SystemData } from "@core/systemread.ts";
import { addressOf, partsOfAddress } from "@protocol/client.ts";
import { useLook } from "@/lib/protocol";

export const useSystem = (at: string): { data: SystemData | null; error: Error | null; retry: () => void } => {
  const space = partsOfAddress(at).space;
  const seen = useLook(space ? { at: addressOf(space, "system", "main") } : null);
  return { data: (seen.seen?.thing?.data as SystemData | undefined) ?? null, error: seen.seen ? null : seen.error, retry: seen.retry };
};
