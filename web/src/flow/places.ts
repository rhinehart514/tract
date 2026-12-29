// Where boxes were moved to by hand, kept in the drawing itself as comment lines ("%% at <id> <x> <y>").
// Every Mermaid reader skips comments, so any other client keeps them without knowing what they are.

export type Places = Record<string, { x: number; y: number }>;

const LINE = /^\s*%%\s*at\s+([A-Za-z_]\w*)\s+(-?\d+)\s+(-?\d+)\s*;?\s*$/;

export const readPlaces = (text: string): Places => {
  const out: Places = {};
  for (const line of text.split("\n")) {
    const m = LINE.exec(line);
    if (m?.[1]) out[m[1]] = { x: Number(m[2]), y: Number(m[3]) };
  }
  return out;
};

// The drawing with these places and no others. Only boxes that are still there keep one.
export const writePlaces = (text: string, places: Places, ids: readonly string[]): string => {
  const rest = text.split("\n").filter((l) => !LINE.test(l));
  while (rest.length && !rest.at(-1)?.trim()) rest.pop();
  const lines = ids.flatMap((id) => {
    const p = Object.hasOwn(places, id) ? places[id] : undefined;
    return p ? [`  %% at ${id} ${Math.round(p.x)} ${Math.round(p.y)}`] : [];
  });
  return [...rest, ...lines].join("\n");
};
