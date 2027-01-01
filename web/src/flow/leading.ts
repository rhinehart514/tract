import type { Thing } from "../../../src/protocol/types.ts";

// The one a business opens on: what's running, the one most people are in, else the newest. What was put
// away never is.
const people = (f: Thing): number => ((v) => (typeof v === "number" ? v : 0))(f.values?.find((v) => v.id === "in")?.value);
export const leading = (flows: Thing[]): Thing | undefined => {
  const here = flows.filter((f) => f.state?.label !== "Put away");
  const on = here.filter((f) => f.state?.id === "on" || f.state?.id === "changed");
  return on.reduce<Thing | undefined>((a, b) => (a && people(a) >= people(b) ? a : b), undefined) ?? here.reduce<Thing | undefined>((a, b) => (a && (a.day ?? "") >= (b.day ?? "") ? a : b), undefined);
};
