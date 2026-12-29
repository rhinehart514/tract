// Money an agent says came in counts only once a person says so, or the tool that took it does. This is
// the second: what Stripe itself answered while Cofork read it, held against each payment that waits.
// Everything has to match (its id, the words it came from, the amount, the currency, the day, and that
// it was really paid); anything less keeps waiting for the person.

import { MONEY_KINDS, type Outcome } from "../core/outcomes.ts";
import type { Said } from "./said.ts";
import { ResultIn } from "./acts.ts";

type Json = Record<string, unknown>;
// Every object in what a tool answered, whatever it was wrapped in.
const objectsIn = (text: string): Json[] => {
  const from = text.search(/[[{]/);
  const to = Math.max(text.lastIndexOf("}"), text.lastIndexOf("]"));
  if (from < 0 || to <= from) return [];
  let root: unknown;
  try {
    root = JSON.parse(text.slice(from, to + 1));
  } catch {
    return [];
  }
  const out: Json[] = [];
  const walk = (v: unknown): void => {
    if (typeof v !== "object" || v === null) return;
    if (!Array.isArray(v)) out.push(v as Json);
    for (const x of Object.values(v)) walk(x);
  };
  walk(root);
  return out;
};
const decimals = (currency: string): number => {
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    return 2;
  }
};
const DAY = 86_400_000;

// Whether one Checkout Session, as Stripe gave it, is this payment.
export const shows = (o: Json, r: { ref: string; value: number; currency: string | null; on: string; source_ref?: string | undefined }): boolean =>
  r.source_ref !== undefined &&
  r.currency !== null &&
  o.id === r.source_ref &&
  o.payment_status === "paid" &&
  o.livemode === true &&
  o.client_reference_id === r.ref &&
  typeof o.currency === "string" &&
  o.currency.toUpperCase() === r.currency.toUpperCase() &&
  typeof o.amount_total === "number" &&
  o.amount_total === Math.round(r.value * 10 ** decimals(r.currency.toUpperCase())) &&
  typeof o.created === "number" &&
  Math.abs(o.created * 1000 - Date.parse(`${r.on.slice(0, 10)}T12:00:00Z`)) < 2 * DAY;

export const vouch = async (said: Said, product: string, answers: string[], record: (r: ReturnType<typeof ResultIn.parse>, by: string) => Promise<Outcome>): Promise<{ counted: number; waiting: number }> => {
  const wants = (await said.list(product, { is: ["want"] })).filter((k) => k.s.is === "want" && k.s.act === "result");
  const settled = await said.settledBy(wants.map((k) => k.seq));
  const seen = answers.flatMap(objectsIn);
  let counted = 0;
  let waiting = 0;
  for (const k of wants) {
    if (k.s.is !== "want" || settled.has(k.seq)) continue;
    const r = ResultIn.safeParse(k.s.input);
    if (!r.success || !MONEY_KINDS.includes(r.data.kind)) continue;
    if (r.data.source !== "Stripe" || !seen.some((o) => shows(o, { ...r.data, currency: r.data.currency ?? null }))) {
      waiting++;
      continue;
    }
    if (!(await said.settle(k.seq, { yes: true, by: "Stripe", digest: "receipt:Stripe", state: "started" }))) continue;
    try {
      await record(r.data, k.by.name);
      await said.became(k.seq, "done", "Counted: Stripe shows it.");
      counted++;
    } catch (e) {
      await said.became(k.seq, "failed", (e as Error).message);
    }
  }
  return { counted, waiting };
};
