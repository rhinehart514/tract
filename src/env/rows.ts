// The people on a list a flow was given, as things that happened (docs/adr/0059). A box that starts with
// a list holds a source somebody brought in; each row of it goes through the flow once, a few a day. A
// row is somebody else's words about somebody, so it's always treated as being about a person.

import type { Gtm } from "../app.ts";
import { LISTED, readFlow, type Flow } from "../core/flow.ts";
import { startsFrom } from "../core/growth.ts";
import type { Source } from "./broughtstore.ts";
import { sig, type Sig } from "./signals.ts";
import { startedBy } from "./wakes.ts";

// Long rows are cut: an agent that needs all of it looks at the item.
const MOST_ROW = 1500;

export const listsIn = (f: Flow): string[] => startsFrom(f).flatMap((b) => (b.sort === LISTED && b.holds ? [b.holds] : []));
const inText = (text: string): string[] => {
  try {
    return listsIn(readFlow(text));
  } catch {
    return [];
  }
};
export const rowsOf = (product: string, s: Source, today: string): Sig[] =>
  s.items.map((i) => {
    const own = Object.fromEntries(s.fields.flatMap((f) => (i.values[f.id] === undefined ? [] : [[f.label, i.values[f.id] as string | number]])));
    const id = `row-${s.id}.${i.n}`;
    const made = sig(product, { id, sort: LISTED, name: i.name, says: "", words: "", day: today, recordedAt: `${s.day} 00:00:00`, url: i.url ?? null, who: i.name, ref: null, about: null, from: s.name, by: s.by, proven: "said", person: true }, { ...own, name: i.name, row: i.text.slice(0, MOST_ROW) });
    return { ...made, at: startedBy(product, id), list: s.id };
  });
// Everybody on every list these drawings start with. A list that's been taken out has nobody on it.
export const readRows = async (gtm: Gtm, product: string, texts: string[], today: string): Promise<Sig[]> => {
  const out: Sig[] = [];
  for (const id of new Set(texts.flatMap(inText))) {
    const s = await gtm.brought.read(product, id);
    if (s) out.push(...rowsOf(product, s, today));
  }
  return out;
};

