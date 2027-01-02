// The parts of a product as somebody picks from them: a shorter list than the map's own, with near twins
// as one ("Unsubscribe" and "Bulk unsubscribe") and where each one's code is, so an agent that has found
// the code can find the part. What it picks is checked against this list. Pure.

import { IS_CODE, IS_TEST } from "./codefile.ts";
import { partsNamed, wordsIn, type ProductMap } from "./productparts.ts";

export interface PickPart {
  key: string;
  name: string;
  // Addresses in it, as somebody would type them.
  at: string[];
  // The folders its code is mostly in.
  code: string[];
  // Keys of the map folded into this one. Any of them picks it.
  also: string[];
}

const [ADDRESSES, FOLDERS] = [4, 3];

// "dataset-item" goes with "dataset": a part whose name holds one other part's whole name, and no more
// than one. A name holding two ("file-permission", with File and Permission both there) stays its own.
const foldsOf = (map: ProductMap): Map<string, string> => {
  const keys = map.parts.filter((p) => p.sort !== "app").map((p) => p.key);
  const into = new Map<string, string>();
  for (const k of keys) {
    const bits = k.split("-");
    const held = keys.filter((o) => o !== k && o !== "home" && o !== "setting" && bits.length > o.split("-").length && ` ${bits.join(" ")} `.includes(` ${o.replace(/-/g, " ")} `));
    const [one] = held;
    if (one !== undefined && held.length === 1) into.set(k, one);
  }
  for (const [k, to] of into) for (let next = into.get(to), n = 0; next !== undefined && n < 5; next = into.get(next), n++) into.set(k, next);
  return into;
};

export const pickList = (map: ProductMap): PickPart[] => {
  const into = foldsOf(map);
  const rooms = new Map<string, Map<string, number>>();
  for (const f of map.has) {
    if (!IS_CODE.test(f) || IS_TEST.test(f)) continue;
    const bits = f.split("/").slice(0, -1);
    for (let i = bits.length - 1; i >= 0; i--) {
      const hit = partsNamed(wordsIn(bits[i] ?? ""), map.words).find((h) => h.share === 1);
      if (!hit || /^[[(@]/.test(bits[i] ?? "")) continue;
      const key = into.get(hit.key) ?? hit.key;
      const at = rooms.get(key) ?? new Map<string, number>();
      const dir = bits.slice(0, i + 1).join("/");
      at.set(dir, (at.get(dir) ?? 0) + 1);
      rooms.set(key, at);
      break;
    }
  }
  const many = map.apps.length > 1;
  const list = new Map<string, PickPart>();
  for (const p of map.parts) if (!into.has(p.key)) list.set(p.key, { key: p.key, name: p.name, at: [], code: p.dir ? [p.dir] : [], also: [] });
  for (const p of [...map.parts].sort((a, b) => Number(into.has(a.key)) - Number(into.has(b.key)))) {
    const to = list.get(into.get(p.key) ?? p.key);
    if (!to) continue;
    if (into.has(p.key)) to.also.push(p.key);
    for (const r of [...p.pages, ...p.routes]) {
      const a = `${many && r.app ? `${r.app.split("/").pop() ?? ""}:` : ""}${r.address}`;
      if (to.at.length < ADDRESSES && !to.at.includes(a)) to.at.push(a);
    }
  }
  for (const [key, at] of rooms) list.get(key)?.code.push(...[...at].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, FOLDERS).map(([d]) => d));
  return [...list.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
};

// The part a word picks: its key, or one folded into it.
export const picked = (list: readonly PickPart[], key: string): PickPart | null => list.find((p) => p.key === key || p.also.includes(key)) ?? null;

export const pickLine = (p: PickPart): string => `${p.key}: ${p.name}${p.also.length ? `, with ${p.also.join(", ")}` : ""}${p.at.length ? ` (${p.at.join(", ")})` : ""}${p.code.length ? ` in ${p.code.join(", ")}` : ""}`;
