// How the person wants a product drawn (../core/shape.ts). Cofork picks from what the code and the numbers
// show; what the person says instead holds until they say otherwise. It changes what stands in front on
// their screen and nothing about the product (docs/adr/0068).

import { z } from "zod";
import type { Gtm } from "../app.ts";
import { SHAPE_WORDS, SHAPES, type ShapeId } from "../core/shape.ts";
import { GtmError } from "../shared/errors.ts";
import type { Act } from "./acts.ts";

const AUTO = "auto";
const ShowAs = z.strictObject({ as: z.enum([...SHAPES, AUTO]).describe('"pages", "work", "both", "parts", or "auto" for Cofork\'s own pick') });
const words = (i: Record<string, unknown>): string => ((a) => (a === AUTO ? "As Cofork picks" : SHAPE_WORDS[a].one))(ShowAs.parse(i).as);

export const SHOW_AS_ACTS: Record<string, Act> = {
  "show-as": {
    label: "Draw it another way",
    input: ShowAs,
    where: "a business, by the person, when its picture leads with the wrong thing",
    needs: "nothing",
    then: "Its picture is drawn that way until you say otherwise. Every part is still on it.",
    undo: "Pick another, or Cofork's own.",
    shows: words,
    async check(_, d) {
      if (!d.person) throw new GtmError("Only the person says how their product is drawn.", 403, "not_allowed");
    },
    async run(i) {
      return `Drawn: ${words(i)}.`;
    },
  },
};

export const shownAs = async (gtm: Gtm, product: string): Promise<ShapeId | null> => {
  const kept = (await gtm.statements.wantsIn([product], ["show-as"])).filter((k) => k.by.is === "person").sort((a, b) => b.seq - a.seq);
  const settled = kept.length ? await gtm.statements.settledBy(kept.map((k) => k.seq)) : new Map<number, { state: string }>();
  for (const k of kept) {
    const said = k.s.is === "want" && settled.get(k.seq)?.state === "done" ? ShowAs.safeParse(k.s.input) : null;
    if (said?.success) return said.data.as === AUTO ? null : said.data.as;
  }
  return null;
};
