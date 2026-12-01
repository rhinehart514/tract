// The GTM map: every territory of go-to-market is a frame on the canvas, with
// you in the middle. Finds land in the frame they belong to; empty frames say
// what would fill them, so the map itself explains GTM to someone new.

import type { ChannelId, SignalKind } from "@core/types.ts";

export interface Territory {
  id: string;
  name: string;
  hint: string;
  kinds: SignalKind[];
  move: ChannelId;
  // What would put finds here, shown when the frame is empty.
  fill: string;
}

// Laid out 3 x 3 with "you" in the centre (index 4).
export const TERRITORIES: Territory[] = [
  { id: "people", name: "People", hint: "Talking about your problem", kinds: ["person", "community"], move: "email", fill: "Add a Hacker News or GitHub source." },
  { id: "search", name: "Search & AI", hint: "Questions you should answer", kinds: ["search"], move: "page", fill: "Have an agent check AI answers." },
  { id: "lists", name: "Lists", hint: "Places to be listed", kinds: ["surface"], move: "listing", fill: "Add the MCP Registry source." },
  { id: "market", name: "Market", hint: "What others are doing", kinds: ["market"], move: "post", fill: "Have an agent watch competitors." },
  { id: "you", name: "You", hint: "", kinds: [], move: "note", fill: "" },
  { id: "partners", name: "Partners", hint: "Who brings many customers", kinds: ["tool"], move: "email", fill: "Have an agent list partners." },
  { id: "dates", name: "Dates", hint: "Windows coming up", kinds: ["calendar"], move: "post", fill: "Add deadlines and events." },
  { id: "product", name: "Your product", hint: "Usage worth acting on", kinds: ["product", "inbound"], move: "email", fill: "Connect product events." },
  { id: "out", name: "Out the door", hint: "Drafts, sent, replies", kinds: [], move: "note", fill: "" },
];

export const territoryOf = (kind: SignalKind): Territory => TERRITORIES.find((t) => t.kinds.includes(kind)) ?? (TERRITORIES[0] as Territory);
