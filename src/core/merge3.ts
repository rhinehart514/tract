// A three-way merge of plain data (what a .tract file parses to), for git's merge driver
// (`cofork merge-file`). Maps merge key by key; a list whose items all carry an `id` (or a `key`, or a
// `from` and `to`) merges item by item; any other list of objects merges as a multiset, so two
// branches that each append to a log keep both entries. A value both sides changed differently is a
// conflict: the caller leaves the file to the person instead of guessing. Pure.

export interface MergeConflict {
  // Where it is, like "board.nodes[who].at" or "promise".
  path: string;
  ours: unknown;
  theirs: unknown;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

// JSON with keys sorted, so two parses of the same value compare equal whatever order they were written in.
export const stableJson = (v: unknown): string =>
  JSON.stringify(v, (_, x: unknown) => (isObj(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x)) ?? "undefined";
const same = (a: unknown, b: unknown): boolean => stableJson(a) === stableJson(b);

// How a list's items are told apart, when every item in all three versions can be, uniquely in each.
const keyOf = (lists: unknown[][]): ((x: unknown) => string) | null => {
  const items = lists.flat();
  if (!items.length || !items.every(isObj)) return null;
  const objs = items;
  const tries: ((x: Obj) => string | null)[] = [
    (x) => (typeof x.id === "string" ? x.id : null),
    (x) => (typeof x.key === "string" ? x.key : null),
    (x) => (typeof x.from === "string" && typeof x.to === "string" ? `${x.from}->${x.to}` : null),
  ];
  for (const t of tries) {
    if (!objs.every((x) => t(x) !== null)) continue;
    const unique = lists.every((l) => new Set(l.map((x) => t(x as Obj))).size === l.length);
    if (unique) return (x) => t(x as Obj) ?? "";
  }
  return null;
};

const mergeKeyed = (o: unknown[], a: unknown[], b: unknown[], key: (x: unknown) => string, path: string, out: MergeConflict[]): unknown[] => {
  const byKey = (l: unknown[]) => new Map(l.map((x) => [key(x), x]));
  const [O, A, B] = [byKey(o), byKey(a), byKey(b)];
  // Ours in its order; an item only theirs added goes after the item before it on their side.
  const order = a.map(key);
  b.forEach((x, i) => {
    const k = key(x);
    if (order.includes(k) || O.has(k)) return;
    const before = b.slice(0, i).map(key).reverse().find((p) => order.includes(p));
    const after = b.slice(i + 1).map(key).find((p) => order.includes(p));
    // After the item before it, else before the item after it, else at the end: both sides' appends stay at the end.
    order.splice(before !== undefined ? order.indexOf(before) + 1 : after !== undefined ? order.indexOf(after) : order.length, 0, k);
  });
  for (const k of O.keys()) if (!order.includes(k)) order.push(k);
  const merged: unknown[] = [];
  for (const k of order) {
    const v = merge3(O.get(k), A.get(k), B.get(k), `${path}[${k}]`, out);
    if (v !== undefined) merged.push(v);
  }
  return merged;
};

// Each distinct item ends up as many times as ours has it plus what theirs added (or less what theirs took away).
const mergeBag = (o: unknown[], a: unknown[], b: unknown[]): unknown[] => {
  const count = (l: unknown[]) => l.reduce<Map<string, number>>((m, x) => m.set(stableJson(x), (m.get(stableJson(x)) ?? 0) + 1), new Map());
  const [O, A, B] = [count(o), count(a), count(b)];
  const want = (k: string) => Math.max(0, (A.get(k) ?? 0) + (B.get(k) ?? 0) - (O.get(k) ?? 0));
  const seen = new Map<string, number>();
  const take = (x: unknown) => {
    const k = stableJson(x);
    const n = seen.get(k) ?? 0;
    if (n >= want(k)) return false;
    seen.set(k, n + 1);
    return true;
  };
  return [...a.filter(take), ...b.filter(take)];
};

// The merged value, or ours with the conflict noted in `out`. `undefined` is "not there".
export const merge3 = (o: unknown, a: unknown, b: unknown, path: string, out: MergeConflict[]): unknown => {
  if (same(a, b)) return a;
  if (same(o, a)) return b;
  if (same(o, b)) return a;
  if (isObj(a) && isObj(b)) {
    const base = isObj(o) ? o : {};
    const keys = [...new Set([...Object.keys(a), ...Object.keys(b), ...Object.keys(base)])];
    const merged: Obj = {};
    for (const k of keys) {
      const v = merge3(base[k], a[k], b[k], path ? `${path}.${k}` : k, out);
      if (v !== undefined) merged[k] = v;
    }
    return merged;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    const [la, lb] = [a as unknown[], b as unknown[]];
    const base: unknown[] = Array.isArray(o) ? o : [];
    const key = keyOf([base, la, lb]);
    if (key) return mergeKeyed(base, la, lb, key, path, out);
    // A list of plain values (a pair of coordinates, three pillars) is one value: both changing it is a conflict.
    if ([...base, ...la, ...lb].every(isObj)) return mergeBag(base, la, lb);
  }
  out.push({ path, ours: a, theirs: b });
  return a;
};
