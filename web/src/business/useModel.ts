// One business as it works now, followed: the same model everywhere one is drawn or spoken about.

import { addressOf } from "@protocol/client.ts";
import type { Model } from "@core/operating.ts";
import { useLookAt } from "@/lab/shell/data";

export const useModel = (space: string | null): { model: Model | null; error: Error | null; retry: () => void } => {
  const { seen, error, retry } = useLookAt(space ? addressOf(space, "business", "now") : null);
  return { model: (seen?.thing?.data as unknown as { model: Model } | undefined)?.model ?? null, error, retry };
};
