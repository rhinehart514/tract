// One form into another: a list into a comparison, a comparison into numbers to drag, a business into a
// map. The same things, seen differently, by code, for a person or an agent. Numbers carried into a model
// say what they came from; what nobody measured says it's a guess by having no source. Pure.

import type { Item } from "./intentenv.ts";
import { backwards, type Aim } from "./aim.ts";
import type { Model as Business } from "./operating.ts";
import { chainOf } from "./path.ts";
import type { Input, Model, Output } from "./model.ts";
import type { Line, Surface } from "./workspace.ts";

export interface Turnable {
  at: string;
  name: string;
  item?: Item;
  business?: Business;
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const address = (space: string, step: string) => [space, "part", step].map(encodeURIComponent).join("/");
const slug = (s: string, k: number) => `${s.replace(/[^a-z0-9]+/gi, "_").replace(/^_+|_+$/g, "").slice(0, 30) || "n"}_${k}`;

// A business's own sums: worked back from its aim, or from one buyer a month when there's none, so that
// every share nobody measured is what it would have to be and not a rate from anywhere else.
const modelOfSteps = ({ path: s }: Business, today: string): Model | null => {
  if (s.back?.model) return s.back.model;
  const pay = s.steps.find((x) => x.route === "main" && x.role === "pay") ?? s.steps.filter((x) => x.route === "main").at(-1);
  if (!pay) return null;
  const aim: Aim = { kind: "customers", amount: 1, perMonth: 1, says: "1 a month", by: today, day: today, date: null, step: pay.id };
  return backwards({ chain: chainOf(s.steps), aim, price: s.earns.price, assumptions: s.assumptions })?.model ?? null;
};

const numbersOf = (things: Turnable[]): Model | null => {
  const inputs: Input[] = [];
  const same = new Map<string, string[]>();
  for (const t of things)
    for (const v of t.item?.values ?? []) {
      if (typeof v.value !== "number" || !Number.isFinite(v.value) || inputs.length >= 30) continue;
      const id = slug(v.id, inputs.length);
      inputs.push({ id, name: clip(`${t.name}: ${v.id}`, 80), value: v.value, from: clip(t.name, 100), ...(v.unit ? { unit: v.unit.slice(0, 20) } : {}) });
      same.set(v.id, [...(same.get(v.id) ?? []), id]);
    }
  if (!inputs.length) return null;
  const outputs: Output[] = [...same].filter(([, ids]) => ids.length > 1).slice(0, 10).map(([name, ids], k) => ({ id: slug(`all_${name}`, k), name: clip(`All ${name}`, 80), is: ids.join(" + ") }));
  return { months: 1, inputs, outputs: outputs.length ? outputs : [{ id: "total", name: "Together", is: inputs.map((i) => i.id).join(" + ").slice(0, 500) }] };
};

export const turnInto = (to: Surface["shows"], things: Turnable[], from: Surface | null, today: string): Omit<Surface, "id"> | null => {
  if (!things.length) return null;
  const only = things.length === 1 ? things[0] : undefined;
  const name = from?.name ?? clip(only?.name ?? "From these", 80);
  const business = only?.business;
  // A business is its steps here, so turning it shows them.
  const at = business ? business.path.steps.filter((x) => (from?.steps?.length ? from.steps.includes(x.id) : x.route === "main")).map((x) => address(business.space, x.id)) : things.map((t) => t.at);
  const lines = (): Line[] => {
    if (business) return at.slice(1).map((b, k) => ({ id: `l${k + 1}`, a: at[k] as string, b }));
    const here = new Set(at);
    return things
      .flatMap((t) => (t.item?.links ?? []).filter((l) => here.has(l.to) && l.to !== t.at).map((l) => ({ a: t.at, b: l.to, says: clip(l.as, 300) })))
      .slice(0, 200)
      .map((l, k) => ({ id: `l${k + 1}`, ...l }));
  };
  switch (to) {
    case "list":
      return { shows: "list", name, at: at.slice(0, 100) };
    case "compare":
      return at.length < 2 ? null : { shows: "compare", name, at: at.slice(0, 20) };
    case "canvas":
      return { shows: "canvas", name, at: at.slice(0, 100), lines: lines() };
    case "document":
      return { shows: "document", name, at: at.slice(0, 40), text: at.slice(0, 40).map((a) => `[[${a}]]`).join("\n\n") };
    case "proof":
      return { shows: "proof", name, at: at.slice(0, 8) };
    // What's offered is worked out by somebody, never by turning a thing over.
    case "offer":
      return null;
    case "model": {
      const model = business ? modelOfSteps(business, today) : (from?.model ?? numbersOf(things));
      return model ? { shows: "model", name: clip(`${name} in numbers`, 80), model, ...(business ? { at: [only?.at ?? ""] } : {}), says: "Drag one and see what follows. A number with no source is a guess." } : null;
    }
    case "loop":
    case "made":
    case "preview":
    case "run":
    case "system":
      return null;
  }
};
