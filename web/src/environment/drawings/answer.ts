// The one sentence over a workspace's instrument: what the record says to the intent, in plain words.
// It's taken from what was composed and from the one thing that holds the business back, never made up here. Pure.

import type { Composed } from "../../../../src/core/intentenv.ts";
import type { Holds } from "../../../../src/core/operating.ts";
import type { Surface } from "../../../../src/core/workspace.ts";

// A stop after punctuation that starts another sentence, so "3.3 in 100" stays whole.
export const sentencesOf = (words: string): string[] => words.trim().split(/(?<=[.?!])\s+(?=[A-Z“"0-9$])/).filter(Boolean);
const first = (words: string | undefined) => sentencesOf(words ?? "")[0] ?? "";
const last = (words: string | undefined) => sentencesOf(words ?? "").at(-1) ?? "";

// A straight answer from the record beats one worked out from the instrument.
export const answerOver = (lead: Surface | undefined, questions: Composed["questions"] | undefined, held: Pick<Holds, "is" | "says"> | null | undefined, unmeasured = false): string => {
  if (!lead) return "";
  const q = (id: string) => questions?.find((x) => x.id === id);
  const says = lead.says ?? "";
  const holds = held?.says ?? "";
  // Something that broke is the answer to whatever was asked about it.
  if (lead.as === "timeline") return (held?.is === "broke" ? holds : "") || first(q("happened")?.why) || first(says);
  if (lead.shows === "model") return (lead.id === "ways" ? last(says) : first(q("would")?.why) || first(says)) || holds;
  if (lead.shows === "proof") {
    const unasked = q("asked")?.from === "people" ? last(q("asked")?.why).replace(/^None of/, "none of").replace(/\.$/, "") : "";
    const claims = says.replace(/\.$/, "");
    return unasked && claims ? `${claims}, and ${unasked}.` : says;
  }
  if (lead.shows === "compare" && /^Nobody has said/.test(says)) return `${lead.name}, and nobody has said yet what any of them will come to.`;
  if (lead.shows === "list" || lead.shows === "offer") return says;
  // What a change should move, and whether anything would show that it did.
  if (lead.shows === "preview") return unmeasured ? `${last(says).replace(/\.$/, "")}, which nothing measures yet.` : last(says);
  return holds || first(says);
};
