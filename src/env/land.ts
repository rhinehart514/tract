// A drawing an agent wrote out is kept the way one it said would be (docs/adr/0059): as Tract's agent,
// with the one act a drawing run has, on the one product or flow it was asked about. Nothing the run wrote
// chooses where it goes.

import type { Gtm } from "../app.ts";
import { boxAt, LISTED, readFlow, writeFlow, type Flow } from "../core/flow.ts";
import { drawOf, type Typed } from "../core/drawask.ts";
import type { AgentRequest } from "../core/types.ts";
import { addressOf, newId, partsOfAddress } from "../protocol/client.ts";
import { GtmError } from "../shared/errors.ts";
import { TRACTS } from "./flowstore.ts";
import { readFlows } from "./flows.ts";
import { createEnv } from "./index.ts";
import type { Speaker } from "./said.ts";

const TRACT: Speaker = { key: TRACTS, who: { name: "Tract", is: "agent" }, publicKey: "", reads: null, speaks: null, people: null };

// A list stays on its box when the box is drawn again, one nobody brought in is left off, and boxes stay
// where somebody put them.
const settled = (text: string, was: Flow | null, known: ReadonlySet<string>): string => {
  const f = readFlow(text);
  const boxes = f.boxes.map((b) => {
    if (b.kind !== "signal" || b.sort !== LISTED) return b;
    const { holds, ...rest } = b;
    const to = [holds, was ? boxAt(was, b.id)?.holds : undefined].find((x) => x !== undefined && known.has(x));
    return to ? { ...rest, holds: to } : rest;
  });
  const places = text.split("\n").filter((l) => /^\s*%%\s*at\s/.test(l));
  return [writeFlow({ ...f, boxes }), ...places].join("\n");
};

export const landDrawing = async (gtm: Gtm, r: AgentRequest, d: Typed): Promise<{ at: string; says: string }> => {
  const to = drawOf(r.instruction);
  if (!to) throw new GtmError("That isn't a drawing.", 400, "invalid");
  const { space, kind, id } = partsOfAddress(to.on);
  const flows = await readFlows(gtm, space);
  const now = kind === "flow" ? flows.find((f) => f.id === id) : undefined;
  let was: Flow | null = null;
  try {
    was = now ? readFlow(now.text) : null;
  } catch {
    // The one it replaces couldn't be read: nothing of it to carry over.
  }
  const text = settled(d.text, was, new Set((await gtm.brought.list(space)).map((s) => s.id)));
  const base = d.name || "New flow";
  const taken = new Set(flows.filter((f) => !f.away).map((f) => f.name.toLowerCase()));
  let name = base;
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base} ${n}`;
  const [got] = await createEnv(gtm).say([{ id: newId(), space, is: "want", act: "draw", ...(now ? { on: now.at } : {}), input: now ? { text } : { name, text } }], TRACT);
  if (got?.was !== "done") throw new GtmError((got && "says" in got && got.says) || "It couldn't be kept.", 400, "invalid");
  const at = now?.at ?? /(\S+\/flow\/[a-z0-9-]+)/.exec(got.says ?? "")?.[1] ?? addressOf(space);
  return { at, says: got.says ?? "It's drawn." };
};
