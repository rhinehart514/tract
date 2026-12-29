// Every yes a person gives in Cofork, recorded in the store with where it came from (src/shared/yes.ts).
//
// The .tract file keeps an approval as the hash of the words it was given to (./assets.ts). The hash is
// public arithmetic, so anyone who can edit the file (an agent included) can write a valid-looking one.
// The store is written only by Cofork, so an approval counts only when a yes for those exact words is
// recorded here. One in the file without a record is "approved outside Cofork": it shows as needing the
// person's look, and nothing is sent, published or delivered on it.
//
// Files from before: products Cofork already knew when recording began (the migration marks them) have
// the approvals their file holds recorded once, as "before", the first time their copy is read, so
// nobody's approved copy stops counting on upgrade. A hand edit made before that first read is
// grandfathered too: nothing can tell it from a real one. A product registered after that starts with
// none, so approvals in a file Cofork hasn't seen before (a file an agent wrote) wait for the person's look.
// A teammate's approval is the exception: it counts when it arrived through git in a commit by the
// teammate it names (./team.ts, `teammateYes`).
//
// This isn't proof against an agent that runs as the person: it can still drive the app or reach the
// store through Cofork's own code. It makes a quiet yes impossible through the file, and loud elsewhere.

import type { WorkspaceStore } from "../core/store.ts";
import { num, str } from "../shared/sql.ts";
import { yesSource, type YesVia } from "../shared/yes.ts";

export type YesKind = "copy" | "fact" | "merge";
export type Yes = { via: YesVia; flagged: boolean; at: string };

// The row the migration leaves on each product it found: its file's approvals are still to be kept.
const ADOPT = "adopt";

export const recordYes = async (db: WorkspaceStore, product: string, kind: YesKind, target: string, hash: string): Promise<Yes> => {
  const s = yesSource();
  await db.run(
    "insert into truth_yeses (product, kind, target, hash, via, flagged) values (?, ?, ?, ?, ?, ?) on conflict (product, kind, target, hash) do update set via = excluded.via, flagged = excluded.flagged, at = excluded.at",
    product,
    kind,
    target,
    hash,
    s.via,
    s.flagged ? 1 : 0,
  );
  return { via: s.via, flagged: s.flagged, at: "" };
};

// Recorded yeses to one product's copy: by copy id, then by the hash of the words.
export const copyYeses = async (db: WorkspaceStore, product: string): Promise<Map<string, Map<string, Yes>>> => {
  const out = new Map<string, Map<string, Yes>>();
  for (const r of await db.all("select target, hash, via, flagged, at from truth_yeses where product = ? and kind = 'copy'", product)) {
    const m = out.get(str(r.target)) ?? new Map<string, Yes>();
    m.set(str(r.hash), { via: str(r.via) as YesVia, flagged: num(r.flagged) === 1, at: str(r.at) });
    out.set(str(r.target), m);
  }
  return out;
};

// Once, for a product the migration marked: the approvals its file holds now are recorded as "before".
// `approvals`: copy id and the hash its approval is bound to. Nothing to do (and nothing written) otherwise.
export const adoptYeses = async (db: WorkspaceStore, product: string, approvals: () => { id: string; hash: string }[]): Promise<void> => {
  if (!(await db.one("select 1 from truth_yeses where product = ? and kind = ?", product, ADOPT))) return;
  await db.tx(async () => {
    const left = await db.run("delete from truth_yeses where product = ? and kind = ?", product, ADOPT);
    if (!left.changes) return;
    for (const a of approvals()) await db.run("insert into truth_yeses (product, kind, target, hash, via) values (?, 'copy', ?, ?, 'before') on conflict do nothing", product, a.id, a.hash);
  });
};

// A store from before this landed, for one product: what the migration leaves (tests use it).
export const markFromBefore = async (db: WorkspaceStore, product: string): Promise<void> => {
  await db.run("insert into truth_yeses (product, kind, target, hash, via) values (?, ?, '', '', 'before') on conflict do nothing", product, ADOPT);
};
