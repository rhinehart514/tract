// Ruling somebody out: kept by mistake, not a buyer, or already looked at and not worth it. They stay on
// record with why, so the next agent neither counts them nor finds them again as new (docs/adr/0058).

import { z } from "zod";
import { addressOf, partsOfAddress } from "../protocol/client.ts";
import { GtmError } from "../shared/errors.ts";
import type { Act, Doing } from "./acts.ts";
import { idOf, matching, someonesIn } from "./whose.ts";

const Out = z.strictObject({ why: z.string().trim().min(1).max(300).describe("Why they don't count, so nobody brings them up again as new") });
const Nothing = z.strictObject({});
const whoOn = async (d: Doing) => {
  if (!d.people) throw new GtmError("This key can't see people here.", 403, "invalid");
  const { kind, id } = partsOfAddress(d.on ?? "");
  const p = kind === "person" ? matching(await someonesIn(d.gtm, d.space), d.space, id) : undefined;
  if (!p) throw new GtmError(`Say which person, in \`on\`: ${addressOf(d.space, "person", "…")}, or several with \`each\`.`, 404, "not_found");
  return p;
};
export const PEOPLE_ACTS: Record<string, Act> = {
  "rule-out": {
    label: "Rule them out",
    input: Out,
    where: "a person",
    needs: "nothing",
    then: "They stop counting, and stay on record with why, so nobody finds them again as new.",
    undo: "Count them again.",
    shows: (i) => `Rule them out\n\n${Out.parse(i).why}`,
    async check(_, d) {
      const p = await whoOn(d);
      if (p.out) throw new GtmError(`${p.name} was ruled out already, by ${p.out.by}: ${p.out.why}`, 409, "invalid");
      if (d.person) return;
      // Someone the person wrote down, or who something has gone between, is theirs to judge.
      if (p.all.some((s) => s.vouched)) throw new GtmError("The person wrote this one down themselves, so it's theirs to rule out.", 403, "not_allowed");
      const r = p.entity === null ? undefined : (await d.gtm.relationships(d.space)).find((x) => x.entity.id === p.entity);
      if (r?.thread.some((t) => t.side !== "said")) throw new GtmError("Something has gone between you and them, so it's the person's to rule them out.", 403, "not_allowed");
    },
    run: async (_, d) => ((p) => `${p.name} is ruled out: ${addressOf(d.space, "person", idOf(p))}.`)(await whoOn(d)),
  },
  "rule-in": {
    label: "Count them again",
    input: Nothing,
    where: "a person who was ruled out",
    needs: "nothing",
    then: "They're with the others again.",
    undo: "Rule them out.",
    shows: () => "Count them again",
    check: async (_, d) => { await whoOn(d); },
    run: async (_, d) => ((p) => `${p.name} counts again: ${addressOf(d.space, "person", idOf(p))}.`)(await whoOn(d)),
  },
};
