// An aim set on a business is an objective, shown with the objectives and never typed twice
// (docs/adr/0055): the number the bet has to pass, and the last one said with `aim`. Where it stands is
// the business's own number for the step it counts, read when somebody looks.

import { localDay } from "../core/dates.ts";
import { parseAim } from "../core/aim.ts";
import { addressOf, partsOfAddress } from "../protocol/client.ts";
import type { State, Value } from "../protocol/types.ts";
import { canDo } from "./acts.ts";
import type { Ctx, Draft } from "./kinds.ts";
import { modelIn } from "./business.ts";

export const isAimId = (id: string): boolean => id === "aim-test" || id === "aim-said";

const whole = (n: number) => Math.round(n).toLocaleString("en-US");

// `goals`: what's already listed there. An objective typed in the same words as the aim, for the same
// day or none, is the same thing: it keeps its words and takes the measure and the number, so there's
// one row and what's measured is never lost. One for another day is its own.
export const aimThings = async (c: Ctx, goals: Draft[]): Promise<Draft[]> => {
  const [offer, wants] = await Promise.all([c.gtm.truth.offer(c.product).catch(() => null), c.said.wants(c.product, ["aim"])]);
  const test = offer?.bet?.test;
  const settled = wants.length ? await c.said.settledBy(wants.map((k) => k.seq)) : null;
  // Latest first.
  const said = wants.find((k) => settled?.get(k.seq)?.state === "done" && k.s.is === "want");
  const input = said && said.s.is === "want" ? (said.s.input as { says?: string; by?: string } | undefined) : undefined;
  const aims = [
    ...(input?.says ? [{ id: "aim-said", says: input.says, due: input.by ?? "", by: said?.by.name ?? "" }] : []),
    ...(test?.pass ? [{ id: "aim-test", says: test.pass, due: test.by || "", by: "the test you set" }] : []),
  ];
  if (!aims.length) return [];
  const today = localDay();
  const counts = (says: string) => ((p) => (p.kind === "other" ? null : `${p.kind} ${p.amount}`))(parseAim(says, null, today));
  const valueOf = (d: Draft, id: string) => d.values?.find((v) => v.id === id)?.value;
  const fresh = aims.filter((a, i) => {
    const is = counts(a.says);
    return !(is && aims.slice(0, i).some((b) => counts(b.says) === is));
  });
  if (!fresh.length) return [];
  const { model: { name, path: system } } = await modelIn(c);
  const merged = new Set<Draft>();
  const rows = fresh.map((a): Draft => {
    const p = parseAim(a.says, a.due || null, today);
    // The business is worked back from one aim; another counts on the step the same words would.
    const step = system.aim && system.aim.says === a.says ? system.steps.find((s) => s.id === system.aim?.step) : p.kind === "money" || p.kind === "customers" ? system.steps.find((s) => s.route === "main" && s.role === "pay") : p.kind === "people" ? system.steps.find((s) => s.route === "main" && s.role === (/users?\b/i.test(a.says) ? "try" : "visit")) : undefined;
    const n = step?.number ?? null;
    // An aim said by the week or day is compared by the week or day: 400 in 28 days isn't 500 a week.
    const per = /\b(weekly|a week|per week|each week)\b/i.test(a.says) ? ([7, "a week"] as const) : /\b(daily|a day|per day|each day)\b/i.test(a.says) ? ([1, "a day"] as const) : /\b(monthly|a month|per month|mrr)\b/i.test(a.says) ? ([30.4, "a month"] as const) : null;
    const now = n ? (per && n.days ? Math.round((n.value / n.days) * per[0]) : n.value) : null;
    const stands = n && now !== null ? `${whole(now)}${per && n.days ? ` ${per[1]}` : n.days === null ? " to date" : ` in ${n.days} days`}` : "Not measured yet";
    const state: State = { id: "open", label: stands, tone: n ? "quiet" : "wait" };
    const values: Value[] = [
      { id: "measure", label: "Measured by", value: step?.label ?? a.says },
      ...(a.due ? [{ id: "due", label: "Due", value: a.due }] : []),
      ...(p.kind !== "other" ? [{ id: "target", label: "Aim", value: p.amount }] : []),
      ...(now !== null ? [{ id: "now", label: "Where it stands", value: now }] : []),
    ];
    return {
      at: addressOf(c.product, "goal", a.id), kind: "goal", name: a.says, state, values,
      says: `An aim from ${a.by}. ${n ? `${step?.label}: ${stands}.` : `Nothing counts ${step ? step.label.toLowerCase() : "it"} yet.`}`,
      links: [{ as: "in", to: addressOf(c.product, "business", "now"), name }],
      data: { aim: true },
      can: [canDo("aim")],
    };
  });
  return rows.filter((row, i) => {
    const is = counts((fresh[i] as (typeof fresh)[number]).says);
    const due = valueOf(row, "due");
    const same = is ? goals.find((g) => !merged.has(g) && g.state?.id !== "away" && counts(g.name) === is && (!due || !valueOf(g, "due") || valueOf(g, "due") === due)) : undefined;
    if (!same) return true;
    merged.add(same);
    const had = new Set((same.values ?? []).map((v) => v.id));
    same.values = [...(same.values ?? []), ...(row.values ?? []).filter((v) => !had.has(v.id))];
    same.says = `${same.says} ${row.says}`.slice(0, 300);
    return false;
  });
};

export const isAim = (d: Pick<Draft, "at">): boolean => isAimId(partsOfAddress(d.at).id);
