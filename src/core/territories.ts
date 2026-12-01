// The GTM map: every territory is a region on the canvas, with the offer in the
// middle. A signal belongs to a territory by its kind.

import type { ChannelId, SignalKind } from "./types.ts";

export interface Territory {
  id: string;
  name: string;
  hint: string;
  kinds: SignalKind[];
  move: ChannelId;
  // What would fill an empty territory.
  fill: string;
}

// Laid out 3 x 3; "you" is the centre (index 4), "out" is the staging corner.
export const TERRITORIES: Territory[] = [
  { id: "people", name: "People", hint: "Talking about your problem", kinds: ["person", "community"], move: "email", fill: "Add a Hacker News or GitHub source." },
  { id: "search", name: "Search & AI", hint: "Questions you should answer", kinds: ["search"], move: "page", fill: "Have an agent check AI answers." },
  { id: "lists", name: "Lists", hint: "Places to be listed", kinds: ["surface"], move: "listing", fill: "Add the MCP Registry source." },
  { id: "market", name: "Market", hint: "What others are doing", kinds: ["market"], move: "hero", fill: "List competitor sites under market: in gtm.md." },
  { id: "you", name: "You", hint: "", kinds: [], move: "note", fill: "" },
  { id: "partners", name: "Partners", hint: "Who brings many customers", kinds: ["tool"], move: "email", fill: "Have an agent list partners." },
  { id: "dates", name: "Dates", hint: "Windows coming up", kinds: ["calendar"], move: "post", fill: "Add deadlines and events." },
  { id: "product", name: "Your product", hint: "Usage worth acting on", kinds: ["product", "inbound"], move: "email", fill: "Connect product events." },
  { id: "out", name: "Out the door", hint: "", kinds: [], move: "note", fill: "" },
];

export const territoryOf = (kind: SignalKind): Territory => TERRITORIES.find((t) => t.kinds.includes(kind)) ?? (TERRITORIES[0] as Territory);
