// What's at a flow's address: the drawing, or the list to start one from.

import { partsOfAddress } from "@protocol/client.ts";
import type { Address } from "@protocol/types.ts";
import { FlowView } from "./FlowView";
import { NewFlow } from "./NewFlow";

export { Front } from "./Front";

export function Flow({ at }: { at: Address }) {
  const { space, id } = partsOfAddress(at);
  return id === "new" ? <NewFlow space={space} /> : <FlowView key={at} at={at} />;
}
