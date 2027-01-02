// An agent that learned something the direction doesn't fit asks for it to change (docs/adr/0069). Asking is
// all it does: the line stays what the person agreed until they say yes to this one in their own app.

import { z } from "zod";
import { GtmError } from "../shared/errors.ts";
import type { Act } from "./acts.ts";

const DirectionIn = z.strictObject({
  today: z.string().trim().min(10).max(240).describe("What the product does for someone today, honestly").meta({ title: "What it is today" }),
  becomes: z.string().trim().min(10).max(240).describe("What it should turn into").meta({ title: "What it becomes" }),
  learned: z.string().trim().min(3).max(400).describe("What was learned that changes it, and where that came from").meta({ title: "What was learned" }),
});
export const DIRECTION_ACTS: Record<string, Act> = {
  direction: {
    label: "Ask to change where it's going",
    input: DirectionIn,
    where: "a business, when what you learned says the direction is wrong",
    needs: "nothing",
    then: "It waits for the person. Nothing changes, and nobody works toward it, until they say yes.",
    undo: "They can say no.",
    shows: (i) => ((d) => `From “${d.today}” to “${d.becomes}”, because: ${d.learned}`)(DirectionIn.parse(i)),
    async check(_, d) {
      if ((await d.gtm.becoming.read(d.space)).waiting) throw new GtmError("A new direction is already waiting for the person. Put what you learned in think, so they have it when they decide.", 409, "invalid");
    },
    async run(i, d) {
      const line = DirectionIn.parse(i);
      await d.gtm.becoming.change(d.space, { line }, d.why || line.learned, d.by.name);
      return "It's waiting for the person. Until they say yes, the direction is what it was.";
    },
  },
};
