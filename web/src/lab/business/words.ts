// The business surface's own sentences, worked out from the system. Pure.

import type { SystemData } from "../../../../src/core/systemread.ts";
import { shortDay } from "../../../../src/core/dates.ts";

const many = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

// What's known and what isn't, in one line.
export const knownLine = (d: SystemData): string => {
  const main = d.steps.filter((s) => s.route === "main");
  const measured = main.filter((s) => s.number);
  const guessed = main.filter((s) => !s.number && d.assumptions.some((a) => a.what === s.id)).length;
  const dark = main.length - measured.length - guessed;
  if (!measured.length) return `None of its ${main.length} steps is measured yet.`;
  const sources = [...new Set(measured.map((s) => (s.number?.source ?? "").replace(` ${s.kind?.split(":")[1] ?? ""}`, "").replace(/, as recorded$/, "")))];
  const old = Math.max(...measured.map((s) => s.number?.old ?? 0));
  return [
    `${many(measured.length, "step")} measured${guessed ? `, ${guessed} guessed` : ""}${dark ? `, ${dark} not known` : ""}.`,
    `From ${sources.join(" and ")}${d.window ? `, ${shortDay(d.window.from)} to ${shortDay(d.window.to)}` : ""}${old > 1 ? ` (${old} days behind)` : ""}.`,
  ].join(" ");
};

export const priceWords = (d: SystemData): string => {
  const p = d.earns.price;
  if (!p) return "";
  return `$${p.amount.toLocaleString("en-US")}${p.per === "once" ? "" : ` a ${p.per}`}`;
};
