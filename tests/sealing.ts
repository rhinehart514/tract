// A business that checks whether a contractor's sealing held, as a pack: what it keeps and the rules the
// answer is worked out by. Made up, after the real job that showed what packs couldn't say.

import type { Pack, PackKind } from "../src/protocol/types.ts";

export const SEALING = {
  id: "sealing.example",
  version: "1",
  name: "Contractor checks",
  says: "Shows whether a sealing job held, from sensors left in the house.",
  kinds: [
    {
      id: "sealing.example/company", one: "Sealing company", many: "Sealing companies", says: "A company that seals houses, and what its own pages say.",
      fields: [
        { id: "town", label: "Town", is: "text" },
        { id: "guarantee", label: "Guarantees it", is: "yes" },
        { id: "jobs", label: "Jobs a year", is: "number" },
        { id: "step", label: "Got to", is: "choice", options: ["asked", "agreed", "declined"] },
        { id: "contact", label: "Who to ask for", is: "text", private: true },
      ],
      states: [
        { id: "out", label: "Said no", tone: "quiet", if: "if(known.step, step.declined, 0)" },
        { id: "in", label: "Agreed", tone: "good", if: "if(known.step, step.agreed, 0)" },
        { id: "asked", label: "Asked", tone: "wait", if: "known.step" },
        { id: "found", label: "Not asked yet", tone: "quiet" },
      ],
    },
    {
      id: "sealing.example/kit", one: "Kit", many: "Kits", says: "A box of sensors. There are only so many, and each is in one house at a time.",
      fields: [{ id: "note", label: "Note", is: "text" }],
      states: [{ id: "out", label: "At a house", tone: "wait", if: "held" }, { id: "free", label: "Free", tone: "good" }],
    },
    {
      id: "sealing.example/trial", one: "House check", many: "House checks", says: "One sealed house, and whether the sealing held. A house is a number, never an address.",
      fields: [
        { id: "company", label: "Sealed by", is: "link", of: "sealing.example/company" },
        { id: "approach", label: "For", is: "link", of: "idea" },
        { id: "kit", label: "Kit", is: "link", of: "sealing.example/kit", only: true },
        { id: "sealed", label: "Sealed", is: "day" },
        { id: "sensors", label: "Sensors placed", is: "number" },
        { id: "reporting", label: "Sensors heard from", is: "number" },
        { id: "moves", label: "Nights with movement", is: "number" },
        { id: "last_move", label: "Last movement", is: "day" },
        { id: "back", label: "Kit came back", is: "day" },
      ],
      // Counted to the last night anyone heard from the sensors: a day nobody read proves nothing.
      values: [{ id: "quiet", label: "Quiet for", is: "read.moves - if(moves > 0, max(last_move, sealed), sealed)", unit: "nights" }],
      states: [
        { id: "done", label: "Kit is back", tone: "quiet", if: "known.back", ends: true },
        { id: "planned", label: "Planned", tone: "quiet", if: "known.sealed == 0" },
        { id: "silent", label: "Not hearing from every sensor", tone: "wait", if: "max(reporting < sensors, today - read.reporting > 2)" },
        { id: "moving", label: "Still moving", tone: "bad", if: "min(moves > 0, quiet < 14)" },
        { id: "early", label: "Too soon to say", tone: "wait", if: "quiet < 14" },
        { id: "held", label: "Held", tone: "good" },
      ],
    },
  ] satisfies PackKind[],
} satisfies Pack;
