// Who copy goes to: an email's recipient, and a template's items (each one's recipient, the words that
// fill it in, its own approval, hold and send). People never go in git (docs/adr/0002, 0011): the words
// stay in the .tract file, and these live in Postgres, by product and copy id, keyed by item.

import type { WorkspaceStore } from "../core/store.ts";
import { json, str } from "../shared/sql.ts";

export type Delivered = { via: "gmail" | "copied" | "seen"; on: string; hash: string };
export type Item = {
  key: string;
  to?: string;
  with: Record<string, string>;
  delivered?: Delivered;
  // The hash of its filled-in words when a template approval covered it.
  approved?: string;
  // Why a template approval held it back.
  held: string[];
};
export type People = { to?: string; items: Item[] };
export const NOBODY: People = { items: [] };

// Item '' is the copy's own recipient.
const OWN = "";

// Every copy's people for one product, by copy id.
export const peopleOf = async (db: WorkspaceStore, product: string): Promise<Map<string, People>> => {
  const out = new Map<string, People>();
  for (const r of await db.all("select * from truth_recipients where product = ? order by asset, position, item", product)) {
    const asset = str(r.asset);
    const p = out.get(asset) ?? { items: [] };
    out.set(asset, p);
    const to = r.recipient === null ? undefined : str(r.recipient);
    if (r.item === OWN) {
      if (to) p.to = to;
      continue;
    }
    const delivered = json<Delivered | null>(r.delivered, null);
    p.items.push({ key: str(r.item), ...(to ? { to } : {}), with: json<Record<string, string>>(r.fill, {}), ...(delivered ? { delivered } : {}), ...(r.approved === null ? {} : { approved: str(r.approved) }), held: json<string[]>(r.held, []) });
  }
  return out;
};

// One copy's people, replaced whole. Nobody left removes its rows.
export const setPeople = async (db: WorkspaceStore, product: string, asset: string, p: People): Promise<void> =>
  db.tx(async () => {
    await db.run("delete from truth_recipients where product = ? and asset = ?", product, asset);
    if (p.to?.trim()) await db.run("insert into truth_recipients (product, asset, item, position, recipient) values (?, ?, ?, 0, ?)", product, asset, OWN, p.to.trim());
    let n = 0;
    for (const i of p.items) {
      n += 1;
      await db.run(
        "insert into truth_recipients (product, asset, item, position, recipient, fill, approved, held, delivered) values (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        product,
        asset,
        i.key,
        n,
        i.to ?? null,
        JSON.stringify(i.with),
        i.approved ?? null,
        JSON.stringify(i.held),
        i.delivered ? JSON.stringify(i.delivered) : null,
      );
    }
  });
