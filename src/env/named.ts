// A business's versions, each under a name a person can tell apart (../core/approachname.ts).

import type { Gtm } from "../app.ts";
import { plainNames } from "../core/approachname.ts";
import type { Branch } from "../core/branches.ts";

export const namedBranches = async (gtm: Gtm, product: string): Promise<Branch[]> => {
  const all = await gtm.branches(product);
  if (all.length < 2) return all;
  const boards = await gtm.truth.boards(product);
  return plainNames(all, Object.fromEntries(Object.entries(boards).map(([id, b]) => [id, b.nodes.map((n) => n.label)])));
};
