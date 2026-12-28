// Where an agent's word that money came in goes: it's asked for, and waits (docs/adr/0037). The same
// payment told twice, by the tool's own id for it, is one ask.

import type { Gtm } from "../app.ts";
import { MONEY_KINDS, type Outcome } from "../core/outcomes.ts";
import type { OutcomeInput } from "../signal/outcomes.ts";
import type { EntityInput } from "../signal/entities.ts";
import { newId } from "../protocol/client.ts";
import { GtmError } from "../shared/errors.ts";
import { createEnv } from "./index.ts";
import { saidAt, type Speaker } from "./said.ts";

export type Told = { outcome: Outcome; duplicate: boolean; entity: number | null; waiting: null } | { outcome: null; waiting: string; person: boolean };

export const recordAsAgent = async (gtm: Gtm, from: Speaker, o: Omit<OutcomeInput, "asset">, who?: EntityInput | number): Promise<Told> => {
  const known = o.sourceRef ? (await gtm.outcomes.list(o.product)).some((x) => x.source === o.source.trim() && x.sourceRef === o.sourceRef?.trim()) : false;
  if (!MONEY_KINDS.includes(o.kind) || known) {
    const r = await gtm.recordOutcome(o, typeof who === "object" ? who : undefined);
    if (typeof who === "number") await gtm.outcomes.tie(r.outcome.id, who);
    return { ...r, entity: typeof who === "number" ? who : r.entity, waiting: null };
  }
  // Checked before anyone is saved as a person. An amount with no currency takes the price's.
  const { currency } = await gtm.checkOutcome(o);
  const person = typeof who === "number" ? who : who && (who.email?.trim() || who.url?.trim()) ? await gtm.signal.resolveEntity({ ...who, name: who.name?.trim() || who.email?.trim() || who.url?.trim() || "" }, o.product) : null;
  // Another agent may have told of it already, or a person said it never happened.
  const already = async (than?: number): Promise<string | null> => {
    if (!o.sourceRef) return null;
    const told = (await gtm.statements.list(o.product, { is: ["want"], ...(than === undefined ? {} : { before: than }) })).filter((k) => k.s.is === "want" && k.s.act === "result" && k.s.input?.source === o.source.trim() && k.s.input.source_ref === o.sourceRef?.trim());
    const settled = await gtm.statements.settledBy(told.map((k) => k.seq));
    const before = told.find((k) => settled.get(k.seq)?.state !== "failed");
    if (!before) return null;
    if (settled.get(before.seq)?.yes === false) throw new GtmError(`A person said ${o.source} ${o.sourceRef} didn't happen.`, 409, "not_allowed");
    const i = before.s.is === "want" ? (before.s.input ?? {}) : {};
    if (i.ref === o.ref.trim() && i.value === (o.value ?? 1) && (i.currency ?? null) === currency) return saidAt(o.product, before.seq);
    throw new GtmError(`${o.source} ${o.sourceRef} was already told, with other details. A person can say no to that one, or yes.`, 409, "same_id");
  };
  const theirs = await already();
  if (theirs) return { outcome: null, waiting: theirs, person: person !== null };
  const input = { ref: o.ref.trim(), kind: o.kind, value: o.value ?? 1, ...(currency ? { currency } : {}), on: o.observedAt, source: o.source.trim(), ...(o.sourceRef ? { source_ref: o.sourceRef.trim() } : {}), ...(o.key ? { key: o.key } : {}), ...(o.event ? { event: o.event } : {}), ...(person ? { person } : {}) };
  const env = createEnv(gtm);
  const [r] = await env.say([{ id: newId(), space: o.product, is: "want", act: "result", input }], from);
  if (r?.was === "waiting") {
    // Two agents can tell of it in the same moment: the first one kept is the ask, and the other is taken back.
    const takeBack = () => env.say([{ id: newId(), space: o.product, is: "unsay", of: r.at }], from);
    const first = await already(Number(r.at.split("/").at(-1))).catch(async (e: unknown) => {
      await takeBack();
      throw e;
    });
    if (first) await takeBack();
    return { outcome: null, waiting: first ?? r.at, person: person !== null };
  }
  throw new GtmError(r?.was === "refused" ? r.says : "It couldn't be kept.", 400, "invalid");
};
