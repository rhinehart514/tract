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
    const d = g === s ? 0 : g.length >= 3 && (s.includes(g) || g.includes(s)) ? 1 : distance(g, s);
    return { k, d, limit: Math.max(2, Math.floor(s.length / 4)) };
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

const list = (schema: unknown): string =>
  argsOf(schema)
    .map((a) => (a.required ? `${a.name} (required)` : a.name))
    .join(", ");

// The name a guess most likely meant, when the call left that name out: a typo that would be dropped silently.
export const typoIn = (tool: string, schema: unknown, args: unknown): string | null => {
  const given = args && typeof args === "object" ? args : {};
  const typos = unknownArgs(schema, args).filter((u) => u.meant && !(u.meant in given));
  if (!typos.length) return null;
  return `${tool} has no argument ${typos.map((u) => `"${u.given}" (did you mean "${u.meant}"?)`).join(", ")}. It takes: ${list(schema)}.`;
};

// The SDK's complaint with what to do about it: the wrong names, the closest right ones and the full list.
export const helpful = (tool: string, schema: unknown, args: unknown, complaint: string): string => {
  const unknown = unknownArgs(schema, args);
  const wrong = unknown.length ? ` Not arguments of ${tool}: ${unknown.map((u) => (u.meant ? `"${u.given}" (did you mean "${u.meant}"?)` : `"${u.given}"`)).join(", ")}.` : "";
  const taken = list(schema);
  // A path into a list reads as its position: signals.2.title is signals[2].title (the first is 0).
  const said = complaint.replace(/\b([a-z_]+)\.(\d+)\b/g, "$1[$2]").replace(/\.?$/, ".");
  return `${said}${wrong}${taken ? ` ${tool} takes: ${taken}.` : ""}`;
};
