import type { Thing } from "../../../src/protocol/types.ts";

// The one a business opens on: what's running, else the newest. What was put away never is.
export const leading = (flows: Thing[]): Thing | undefined => {
  const here = flows.filter((f) => f.state?.label !== "Put away");
  return here.find((f) => f.state?.id === "on" || f.state?.id === "changed") ?? here.reduce<Thing | undefined>((a, b) => (a && (a.day ?? "") >= (b.day ?? "") ? a : b), undefined);
};
