// Many at once (docs/adr/0054): one ask that does an act to every row, from a list or from a query. Each
// row is an ordinary want of the same speaker's, so it's held to everything one alone would be: what
// needs a yes waits, what's refused is refused, and the others go ahead.

import { z } from "zod";
import { addressOf, partsOfAddress } from "../protocol/client.ts";
import type { Look, Receipt, Row, Seen, Statement } from "../protocol/types.ts";
import { GtmError } from "../shared/errors.ts";
import type { Act } from "./acts.ts";
import { plainAddress, saidAt, type Speaker } from "./said.ts";

export const MOST_ROWS = 500;
const Where = z.array(z.strictObject({ field: z.string().max(120), is: z.union([z.string(), z.number()]).optional(), in: z.array(z.union([z.string(), z.number()])).max(100).optional(), not: z.union([z.string(), z.number()]).optional(), over: z.union([z.number(), z.string()]).optional(), under: z.union([z.number(), z.string()]).optional() })).max(10);
export const EachIn = z
  .strictObject({
    do: z.string().min(1).max(160).describe("The act to do to each, like set-goal"),
    input: z.record(z.string(), z.unknown()).optional().describe("The same input for every row"),
    on: z.array(z.string().min(1).max(600)).min(1).max(MOST_ROWS).optional().describe("The things, by address"),
    find: z.strictObject({ at: z.string().max(600).optional(), kind: z.string().min(1).max(60), text: z.string().max(200).optional(), where: Where.optional() }).optional().describe("Or a query: every one it finds, up to 500"),
    rows: z.array(z.strictObject({ on: z.string().min(1).max(600).optional(), space: z.string().min(1).max(100).optional(), input: z.record(z.string(), z.unknown()).optional() })).min(1).max(MOST_ROWS).optional().describe("Or each with its own input, as when making many goals"),
  })
  .refine((x) => [x.on, x.find, x.rows].filter(Boolean).length === 1, "Say which: `on`, `find` or `rows`, one of the three");

export const EACH_ACTS: Record<string, Act> = {
  each: {
    label: "Change many at once",
    input: EachIn,
    where: "~ for several businesses, or one of them",
    needs: "nothing",
    then: "It's done to each, one by one, with a result for every row. What needs a yes waits, one by one.",
    undo: "Undo it all with undo-each, where the act only changes what's on record here.",
    shows: (i) => `Do ${EachIn.parse(i).do} to many`,
    // Run by the environment, which can say the rows (./index.ts).
    run: async () => {
      throw new GtmError("Ask for this through `say`.", 400, "invalid");
    },
  },
};

type Want = Extract<Statement, { is: "want" }>;
export interface Ports {
  look(q: Look, from: Speaker): Promise<Seen>;
  sayOne(raw: unknown, from: Speaker): Promise<Receipt>;
}

interface Asked {
  on?: string | undefined;
  space: string;
  input: Record<string, unknown>;
}
export const rowsOf = async (s: Want, input: z.infer<typeof EachIn>, from: Speaker, ports: Ports): Promise<Asked[]> => {
  const shared = input.input ?? {};
  let rows: Asked[];
  if (input.rows) rows = input.rows.map((r) => ({ ...(r.on ? { on: r.on } : {}), space: r.on ? partsOfAddress(plainAddress(r.on)).space : (r.space ?? s.space), input: { ...shared, ...r.input } }));
  else {
    let on = input.on ?? [];
    if (input.find) {
      const at = input.find.at ?? (s.space === "~" ? "" : addressOf(s.space));
      let after: string | undefined;
      do {
        const seen = await ports.look({ ...input.find, at, limit: 200, brief: true, ...(after ? { after } : {}) }, from);
        const g = seen.groups.find((x) => x.kind === input.find?.kind);
        on = [...on, ...(g?.things.map((t) => t.at) ?? [])];
        after = g?.more ?? undefined;
      } while (after && on.length <= MOST_ROWS);
      if (on.length > MOST_ROWS) throw new GtmError(`That's more than ${MOST_ROWS}. Narrow it, and do it in parts.`, 400, "invalid");
      if (!on.length) throw new GtmError("The query finds nothing, so there's nothing to change.", 404, "not_found");
    }
    rows = on.map((a) => ({ on: a, space: partsOfAddress(plainAddress(a)).space, input: shared }));
  }
  if (s.space !== "~" && rows.some((r) => r.space !== s.space)) throw new GtmError(`Some of those aren't in ${s.space}. Across businesses, ask in the space "~".`, 400, "invalid");
  return rows;
};

// `id` of a row is what marks it as part of one change, so the whole of it can be undone (./ideas.ts).
export const eachRow = async (s: Want, seq: number, rows: Asked[], act: string, from: Speaker, ports: Ports): Promise<{ rows: Row[]; says: string }> => {
  const out: Row[] = [];
  for (const [n, r] of rows.entries()) {
    const got = await ports.sayOne({ id: `each:${seq}:${n}`, space: r.space, is: "want", act, input: r.input, ...(r.on ? { on: r.on } : {}), ...(s.why ? { why: s.why } : {}) }, from);
    out.push({ ...(r.on ? { on: r.on } : {}), was: got.was, ...("at" in got ? { at: got.at } : {}), ...("says" in got && got.says ? { says: got.says } : {}) });
  }
  return { rows: out, says: `${tally(out)}. Undo all of it with undo-each, of ${saidAt(s.space, seq)}.` };
};
const WORD: Record<Row["was"], string> = { done: "done", kept: "kept", had: "already done", waiting: "waiting for a yes", refused: "refused", stale: "changed since read" };
export const tally = (rows: Row[]): string =>
  Object.entries(rows.reduce<Record<string, number>>((t, r) => ({ ...t, [r.was]: (t[r.was] ?? 0) + 1 }), {}))
    .map(([was, n]) => `${n} ${WORD[was as Row["was"]]}`)
    .join(", ");
