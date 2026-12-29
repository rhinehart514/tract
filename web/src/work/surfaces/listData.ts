// What a list shows of its things: which match, in what order, and which one or two values matter. Pure.

import type { Thing, Value } from "../../../../src/protocol/types.ts";

export interface Order {
  by: string;
  up?: boolean | undefined;
}
export interface Column {
  id: string;
  label: string;
  unit?: string | undefined;
}

export const matching = (things: Thing[], text: string): Thing[] => {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return things;
  return things.filter((t) => {
    const all = [t.name, t.says, t.state?.label ?? "", ...(t.values ?? []).map((v) => String(v.value ?? ""))].join(" ").toLowerCase();
    return words.every((w) => all.includes(w));
  });
};

const under = (t: Thing, by: string): string | number | null => {
  if (by === "name") return t.name;
  if (by === "day") return t.day ?? null;
  if (by === "state") return t.state?.label ?? null;
  return t.values?.find((v) => v.id === by)?.value ?? null;
};
// What isn't said goes last whichever way it's sorted.
export const sorted = (things: Thing[], order: Order | undefined): Thing[] => {
  if (!order) return things;
  const way = order.up ? 1 : -1;
  return [...things].sort((a, b) => {
    const [x, y] = [under(a, order.by), under(b, order.by)];
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return way * (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "en", { numeric: true }));
  });
};

// The workings behind a number aren't what anyone reads a list for.
const working = (id: string) => id.startsWith("sum-") || id === "because";
const rank = (v: Value) => (typeof v.value === "number" ? (v.unit ? 0 : 1) : String(v.value).length <= 24 ? 2 : 3);
// The values that matter: money and measures before counts before words, what most things say first.
export const columnsOf = (things: Thing[], order?: Order, most = 2): Column[] => {
  const seen = new Map<string, Column & { n: number; rank: number; i: number }>();
  for (const t of things)
    for (const v of t.values ?? []) {
      if (v.value === null || working(v.id)) continue;
      const was = seen.get(v.id);
      if (was) [was.n, was.rank] = [was.n + 1, Math.max(was.rank, rank(v))];
      else seen.set(v.id, { id: v.id, label: v.label, unit: v.unit, n: 1, rank: rank(v), i: seen.size });
    }
  return [...seen.values()]
    .filter((c) => c.rank < 3 || c.id === order?.by)
    .sort((a, b) => Number(b.id === order?.by) - Number(a.id === order?.by) || Number(b.n * 2 >= things.length) - Number(a.n * 2 >= things.length) || a.rank - b.rank || a.i - b.i)
    .slice(0, most)
    .map(({ id, label, unit }) => ({ id, label, unit }));
};

export const numberColumns = (things: Thing[]): Column[] => columnsOf(things, undefined, 99).filter((c) => things.some((t) => typeof t.values?.find((v) => v.id === c.id)?.value === "number"));

// Which rows to draw, when only those in sight are.
export const inSight = (top: number, tall: number, row: number, n: number, spare = 6): { from: number; to: number } => ({
  from: Math.max(0, Math.min(n, Math.floor(top / row) - spare)),
  to: Math.min(n, Math.ceil((top + tall) / row) + spare),
});

// What would put something here.
export const emptyWords = (kind: string | undefined): string => {
  if (kind === "waiting") return "Nothing waits on you.";
  if (kind === "work") return "No agent is working. Ask for something below.";
  if (kind === "flow") return "Nothing runs by itself yet.";
  if (kind === "idea") return "No ideas yet. Explore a goal.";
  if (kind === "goal") return "No goals yet. Say what you want.";
  if (kind === "evidence") return "No evidence yet. Check an idea.";
  return "Nothing here. Ask for it below.";
};
