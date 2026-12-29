// This screen's drawings, kept for as long as the page is open, so going away and coming back keeps
// undo. Each is saved through the protocol like anything else: one `draw`, offered by the flow itself.

import type { Address, Thing } from "@protocol/types.ts";
import { partsOfAddress } from "@protocol/client.ts";
import { askFor, askId, client, placeQuery } from "@/lib/protocol";
import { Drawing, type Held, type Save } from "./sync";

export const textOf = (t: Thing, id = "drawing"): string | null => {
  const v = t.values?.find((x) => x.id === id)?.value;
  return typeof v === "string" ? v : null;
};
export const heldOf = (t: Thing): Held => ({ text: textOf(t) ?? "", version: t.version });

const save = (at: Address): Save => async (text, read) => {
  const c = await client();
  const look = async () => (await c.look(placeQuery(at))).thing;
  const can = (await look())?.can?.find((x) => x.act === "draw");
  if (!can) return { was: "refused", says: "It can't be redrawn any more." };
  const say = (offered: typeof can) => askFor({ id: askId(), space: partsOfAddress(at).space, can: offered, on: at, input: { text }, ...(read ? { read } : {}) });
  let r = await say(can);
  if (r.was === "changed") r = await say(r.can);
  if (r.was === "stale") return { was: "stale", now: heldOf(r.now) };
  if (r.was !== "done") return { was: "refused", says: r.was === "refused" ? r.says : "It wasn't taken." };
  // What it's at now, so the next change is said over it. Not reading it back is no reason to say it again.
  const now = await look().catch(() => null);
  return { was: "done", now: now ? heldOf(now) : null };
};

const drawings = new Map<Address, Drawing>();
export const drawingFor = (t: Thing): Drawing => {
  let d = drawings.get(t.at);
  if (!d) drawings.set(t.at, (d = new Drawing(heldOf(t), save(t.at))));
  return d;
};
