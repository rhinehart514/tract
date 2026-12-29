// Work handed to an agent from a workspace: asked in words, pointed at things, landing where the person
// is looking (docs/adr/0043). Everything here starts a run or steers one; nothing it brings back goes out.

import { z } from "zod";
import { isVerb, VERBS, workAsk, type Verb } from "../core/workask.ts";
import { addressOf } from "../protocol/client.ts";
import type { Act, Doing } from "./acts.ts";
import { send } from "./ideas.ts";

export interface HandOff {
  verb: Verb;
  words: string;
  on: string[];
  // The workspace's id.
  into: string;
}
export const handOff = (d: Doing, h: HandOff): Promise<string> =>
  send(d, workAsk({ verb: h.verb, into: addressOf(d.space, "workspace", h.into), space: d.space, words: h.words, on: h.on }), h.words || VERBS[h.verb].label);

const At = z.string().min(1).max(500);
const Words = z.strictObject({
  how: z.string().trim().max(1800).default("").describe("What you want, in your own words"),
  about: z.array(At).max(60).default([]).describe("What else you're pointing at, by address"),
  into: At.optional().describe("The workspace it goes in. Left out, the one it's on, or the business's own"),
});
const verb = (id: "direct" | "execute" | "verify", o: { then: string; where: string }): Act => ({
  label: VERBS[id].label,
  input: Words,
  where: o.where,
  then: o.then,
  undo: "Stop it any time, and undo what it put in the workspace.",
  shows: (i) => ((x) => [VERBS[id].label, x.how].filter(Boolean).join("\n\n"))(Words.parse(i)),
  async run(i, d) {
    const x = Words.parse(i);
    const { intoOf } = await import("./workspaces.ts");
    return handOff(d, { verb: id, words: x.how, on: [...new Set([...(d.on && d.on !== d.space ? [d.on] : []), ...x.about])], into: intoOf(d, x.into) });
  },
});
export const RUN_ACTS: Record<string, Act> = {
  direct: verb("direct", { where: "a workspace, or anything in it", then: "An agent does it here, where you can watch, inside the day's budget. What would reach anyone waits for your yes." }),
  execute: verb("execute", { where: "anything", then: "An agent gets it ready to go out, inside the day's budget. Each thing that reaches anyone or spends anything waits for your yes." }),
  verify: verb("verify", { where: "anything", then: "An agent that didn't make it checks it from scratch, inside the day's budget, and files what it finds for and against." }),
};
export const verbOf = (s: string): Verb | null => (isVerb(s) ? s : null);
