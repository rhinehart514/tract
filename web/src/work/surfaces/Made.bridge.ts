// What a page in the locked frame may ask for, decided here and nowhere else, so it can be tried
// without a browser. Everything it sends is somebody else's words: checked, cut and counted.

import type { Query } from "../../../../src/core/workspace.ts";
import type { Thing } from "../../../../src/protocol/types.ts";

export const MOST_KEPT = 32_000;
const MOST_INPUT = 4_000;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown, most: number): string | undefined => (typeof v === "string" ? v.slice(0, most) : undefined);
type Where = NonNullable<Query["where"]>;

export interface Asked {
  space?: string;
  kind: string;
  text?: string;
  where: Where;
  limit?: number;
}
export const readQuery = (v: unknown): Asked | null => {
  if (!isRecord(v) || typeof v.kind !== "string" || !v.kind) return null;
  const where: Where = [];
  for (const w of Array.isArray(v.where) ? v.where.slice(0, 8) : []) {
    if (!isRecord(w) || typeof w.field !== "string") return null;
    where.push({
      field: w.field.slice(0, 60),
      ...(typeof w.is === "string" || typeof w.is === "number" ? { is: w.is } : {}),
      ...(typeof w.over === "number" ? { over: w.over } : {}),
      ...(typeof w.under === "number" ? { under: w.under } : {}),
    });
  }
  const space = text(v.space, 120);
  const words = text(v.text, 200);
  return { kind: v.kind.slice(0, 40), where, ...(space ? { space } : {}), ...(words ? { text: words } : {}), ...(typeof v.limit === "number" ? { limit: Math.max(1, Math.min(200, Math.round(v.limit))) } : {}) };
};

// The declared reading that covers what was asked: the same kind of the same business. What's looked up
// is always the declared one; anything more the page asked for only narrows what comes back, here.
export const covering = (reads: Query[] | undefined, asked: Asked, own: string): Query | null => (reads ?? []).find((r) => r.kind === asked.kind && (r.space ?? own) === (asked.space ?? own)) ?? null;

const field = (t: Thing, id: string): string | number | null | undefined => (id === "name" ? t.name : id === "day" ? t.day : id === "state" ? t.state?.id : t.values?.find((v) => v.id === id)?.value);
export const narrowed = (things: Thing[], a: Asked): Thing[] => {
  const q = a.text?.toLowerCase();
  return things
    .filter((t) => !q || `${t.name}\n${t.says}`.toLowerCase().includes(q))
    .filter((t) =>
      a.where.every((w) => {
        const v = field(t, w.field);
        if (w.is !== undefined && String(v) !== String(w.is)) return false;
        if (w.over !== undefined && !(typeof v === "number" && v > Number(w.over))) return false;
        return w.under === undefined || (typeof v === "number" && v < Number(w.under));
      }),
    )
    .slice(0, a.limit ?? 200);
};

// A thing as a page is told it: what it says, never what can be done to it or what waits for a yes.
export const told = (t: Thing) => ({
  at: t.at,
  kind: t.kind,
  name: t.name,
  says: t.says,
  ...(t.more ? { more: t.more } : {}),
  ...(t.state ? { state: t.state } : {}),
  ...(t.day ? { day: t.day } : {}),
  ...(t.values ? { values: t.values } : {}),
  ...(t.series ? { series: t.series } : {}),
  ...(t.by ? { by: t.by } : {}),
});

// What the page keeps, after `values`: a key set to null goes. Null when it wouldn't fit.
export const keeping = (was: Record<string, unknown>, values: unknown): { kept: Record<string, unknown>; changed: Record<string, unknown> } | null => {
  if (!isRecord(values)) return null;
  let changed: Record<string, unknown>;
  try {
    changed = JSON.parse(JSON.stringify(values)) as Record<string, unknown>;
  } catch {
    return null;
  }
  const kept = new Map(Object.entries(was));
  for (const [k, v] of Object.entries(changed)) {
    if (k === "__proto__" || !k || k.length > 80) return null;
    if (v === null) kept.delete(k);
    else kept.set(k, v);
  }
  const out = Object.fromEntries(kept);
  return JSON.stringify(out).length > MOST_KEPT ? null : { kept: out, changed };
};

export interface Say {
  act: string;
  on: string;
  input: Record<string, unknown>;
}
export const readSay = (v: unknown): Say | null => {
  if (!isRecord(v) || typeof v.act !== "string" || !/^[a-z][a-z-]{0,39}$/.test(v.act)) return null;
  if (typeof v.on !== "string" || !v.on || v.on.length > 500) return null;
  const input = v.input === undefined || v.input === null ? {} : v.input;
  if (!isRecord(input) || JSON.stringify(input).length > MOST_INPUT) return null;
  return { act: v.act, on: v.on, input };
};

// So many at once, and so many a second after that.
export const limiter = (burst: number, aSecond: number, now: () => number = Date.now) => {
  let left = burst;
  let last = now();
  return (): boolean => {
    const t = now();
    left = Math.min(burst, left + ((t - last) / 1000) * aSecond);
    last = t;
    if (left < 1) return false;
    left -= 1;
    return true;
  };
};
