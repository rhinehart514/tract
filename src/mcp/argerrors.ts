// When an agent's arguments don't fit a tool, say which name was wrong, which names the tool takes,
// and the closest one when it guessed. Wired once in buildServer's validation wrapper, not per tool.

import { z } from "zod";

// What a tool's schema takes: each argument's name and whether a call can leave it out.
export const argsOf = (schema: unknown): { name: string; required: boolean }[] =>
  schema instanceof z.ZodObject ? Object.entries(schema.shape as Record<string, z.ZodType>).map(([name, field]) => ({ name, required: !field.safeParse(undefined).success })) : [];

const squash = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, "");

const distance = (a: string, b: string): number => {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min((prev[j] ?? 0) + 1, (row[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = row;
  }
  return prev[b.length] ?? 0;
};

// The known name a guess most likely meant: the same letters without case or punctuation (sourceUrl for
// source_url), one name inside the other (url for source_url), or a couple of letters off.
export const closest = (guess: string, known: string[]): string | undefined => {
  const g = squash(guess);
  if (!g) return undefined;
  const scored = known.map((k) => {
    const s = squash(k);
    const d = g === s ? 0 : Math.min(g.length, s.length) >= 3 && (s.includes(g) || g.includes(s)) ? 1 : distance(g, s);
    return { k, d, limit: s.length <= 4 ? 1 : Math.max(2, Math.floor(s.length / 4)) };
  });
  return scored.filter((x) => x.d <= x.limit).sort((a, b) => a.d - b.d)[0]?.k;
};

// Names in the call the tool doesn't take, each with its closest match when there is one.
export const unknownArgs = (schema: unknown, args: unknown): { given: string; meant?: string }[] => {
  const taken = argsOf(schema).map((a) => a.name);
  if (!taken.length || !args || typeof args !== "object" || Array.isArray(args)) return [];
  return Object.keys(args)
    .filter((k) => !taken.includes(k))
    .map((given) => ({ given, meant: closest(given, taken) }));
};

// The object schema inside a list argument (signals: an array of items), looking through optional and default wrappers.
const itemSchemaOf = (field: unknown): z.ZodObject | undefined => {
  let f = field as { def?: { innerType?: unknown }; element?: unknown };
  for (let i = 0; i < 4 && f && !(f instanceof z.ZodArray) && f.def?.innerType; i++) f = f.def.innerType;
  return f instanceof z.ZodArray && f.element instanceof z.ZodObject ? f.element : undefined;
};

const list = (schema: unknown): string =>
  argsOf(schema)
    .map((a) => (a.required ? `${a.name} (required)` : a.name))
    .join(", ");

const wrongNames = (us: { given: string; meant?: string }[]): string => us.map((u) => (u.meant ? `"${u.given}" (did you mean "${u.meant}"?)` : `"${u.given}"`)).join(", ");

// The names nested in an item (entity's), each as "entity.emial".
const unknownWithin = (schema: z.ZodObject, row: unknown): { given: string; meant?: string }[] => {
  if (!row || typeof row !== "object") return [];
  const nested = Object.entries(schema.shape).flatMap(([name, field]) => {
    let f = field as { def?: { innerType?: unknown } };
    for (let i = 0; i < 4 && !(f instanceof z.ZodObject) && f.def?.innerType; i++) f = f.def.innerType;
    return f instanceof z.ZodObject ? unknownArgs(f, (row as Record<string, unknown>)[name]).map((u) => ({ given: `${name}.${u.given}`, ...(u.meant ? { meant: `${name}.${u.meant}` } : {}) })) : [];
  });
  return [...unknownArgs(schema, row), ...nested];
};

// A name the tool doesn't take would be dropped and the call would still say it worked: the person's
// words lost, or a filter that filtered nothing. So every unknown name is refused, close match or not.
// Who is calling and which ask it answers are the call's own bookkeeping: an agent told to pass them
// everywhere loses nothing when a tool has no use for them, so they never refuse a call.
const BOOKKEEPING = new Set(["agent", "request_id"]);
export const typoIn = (tool: string, schema: unknown, args: unknown): string | null => {
  const given = args && typeof args === "object" ? args : {};
  const typos = schema instanceof z.ZodObject ? unknownWithin(schema, args).filter((u) => !BOOKKEEPING.has(u.given)) : [];
  if (typos.length) return `${tool} has no argument ${wrongNames(typos)}. It takes: ${list(schema)}.`;
  // The same inside each item of a list argument, named by position: a batch must not drop a person's words either.
  if (schema instanceof z.ZodObject) {
    for (const [name, field] of Object.entries(schema.shape)) {
      const item = itemSchemaOf(field);
      const rows = (given as Record<string, unknown>)[name];
      if (!item || !Array.isArray(rows)) continue;
      for (const [i, row] of rows.entries()) {
        const bad = unknownWithin(item, row);
        if (bad.length) return `${tool} ${name}[${i}] has no field ${wrongNames(bad)}. Each item takes: ${list(item)}. Nothing was saved.`;
      }
    }
  }
  return null;
};

// The SDK's complaint with what to do about it: the wrong names, the closest right ones and the full list.
export const helpful = (tool: string, schema: unknown, args: unknown, complaint: string): string => {
  const unknown = unknownArgs(schema, args);
  const wrong = unknown.length ? ` Not arguments of ${tool}: ${wrongNames(unknown)}.` : "";
  const taken = list(schema);
  // A path into a list reads as its position: signals.2.title is signals[2].title (the first is 0).
  const said = complaint.replace(/\b([a-z_]+)\.(\d+)\b/g, "$1[$2]").replace(/\.?$/, ".");
  return `${said}${wrong}${taken ? ` ${tool} takes: ${taken}.` : ""}`;
};
