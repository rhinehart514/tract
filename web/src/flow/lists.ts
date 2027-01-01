// The lists a drawing starts from, as they're needed here: how many are on each, and a few of them to
// show what the letters come to.

import { addressOf } from "@protocol/client.ts";
import type { Look, Thing } from "@protocol/types.ts";
import type { Facts } from "@core/flow.ts";
import { useOnce } from "@/lib/protocol";

export interface List {
  id: string;
  total: number;
  rows: Thing[];
}
export const rowsIn = (space: string, id: string): Look => ({ at: addressOf(space), kind: "item", where: [{ field: "from", is: id }], limit: 200 });
// As many as a drawing is likely to hold. Any past these are tried as made-up people.
export const useLists = (space: string, held: string[], tick: number): Map<string, List> => {
  const ids = [0, 1, 2, 3].map((i) => held[i]);
  const ask = (id: string | undefined) => (id ? rowsIn(space, id) : null);
  const a = useOnce(ask(ids[0]), tick).seen;
  const b = useOnce(ask(ids[1]), tick).seen;
  const c = useOnce(ask(ids[2]), tick).seen;
  const d = useOnce(ask(ids[3]), tick).seen;
  const out = new Map<string, List>();
  for (const [i, seen] of [a, b, c, d].entries()) {
    const id = ids[i];
    const g = seen?.groups.find((x) => x.kind === "item");
    if (id && g) out.set(id, { id, total: g.total, rows: g.things });
  }
  return out;
};
// What the blanks in a letter stand for, for one of them. With no list, somebody made up.
export const factsOf = (row: Thing | undefined): Facts => (row ? { ...Object.fromEntries((row.values ?? []).map((v) => [v.label, v.value])), name: row.name } : { name: "Sam" });
