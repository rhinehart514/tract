// Whether a place is a business with loops drawn, so its page can open with their map.

import { partsOfAddress } from "@protocol/client.ts";
import type { Address } from "@protocol/types.ts";
import { useOnce } from "@/lib/protocol";

export const useMapped = (at: Address, tick: number): string => {
  const { space, kind } = partsOfAddress(at);
  const on = space && space !== "~" && !kind ? space : "";
  const seen = useOnce(on ? { at: on, kind: "flow", limit: 200 } : null, tick).seen;
  return on && (seen?.groups.find((g) => g.kind === "flow")?.total ?? 0) > 0 ? on : "";
};
