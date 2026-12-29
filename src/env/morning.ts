// What `look` answers at "" beyond the products (docs/adr/0042): what needs a yes, costliest to
// whoever is kept waiting first; what got done with nobody asked; and what happened that nobody is
// on. All worked out on read, so the app, a terminal and an agent get the same morning.

import { addDays, localDay, shortDay } from "../core/dates.ts";
import { readFlow } from "../core/flow.ts";
import { startsFrom } from "../core/growth.ts";
import { countOf, kindWords, moneyWords, type Outcome } from "../core/outcomes.ts";
import { sortOf, type Cost } from "../core/signals.ts";
import { WAKE_MARK } from "../core/wakes.ts";
import { addressOf, partsOfAddress } from "../protocol/client.ts";
import { oneLine } from "../protocol/words.ts";
import type { State } from "../protocol/types.ts";
import type { Gtm } from "../app.ts";
import { flowsIn, type FlowRead } from "./flows.ts";
import { itemOfRef, refOfItem } from "./flowstore.ts";
import type { Ctx, Draft, Kind } from "./kinds.ts";
import { allows } from "./said.ts";
import { canDo } from "./acts.ts";
import { SIGNALS, signalsIn } from "./signals.ts";
import { aboutPerson } from "./wakes.ts";

const DAYS = 7;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
// Times written one way, so what's new since a moment can be told by comparing text.
const atTime = (s: string): string => s.replace("T", " ").slice(0, 19);
const since = (): string => atTime(new Date(Date.now() - DAYS * 86_400_000).toISOString());
const FAILED: State = { id: "failed", label: "Failed", tone: "bad" };

// ---- what's waiting, in the order to take it

const RANK: Record<Cost, number> = { money: 0, words: 1, click: 2, number: 3 };
const rankOf = async (gtm: Gtm, d: Draft): Promise<number> => {
  // Said yes to and not out yet: somebody is still waiting on it.
  if (d.state?.id === "post") return RANK.words;
  if (!d.waits) return 6;
  const item = d.asks?.act === "go-on" ? d.asks.input.item : undefined;
  if (typeof item === "number") {
    const i = await gtm.flows.item(item);
    if (i) return RANK[sortOf(i.sort).cost];
  }
  // Words for somebody who is waiting on them come before housekeeping.
  return /^(replies$|item-|approve-)/.test(partsOfAddress(d.at).id) ? RANK.words : 4;
};
export const inOrder = async (gtm: Gtm, waits: Draft[]): Promise<Draft[]> => {
  const ranked = await Promise.all(waits.map(async (d) => ({ d, rank: await rankOf(gtm, d) })));
  // Among equals, whoever has waited longest. What was said is numbered in the order it was said.
  const said = (d: Draft) => ((p) => (p.kind === "said" ? Number(p.id) : Number.MAX_SAFE_INTEGER))(partsOfAddress(d.at));
  return ranked.sort((a, b) => a.rank - b.rank || (a.d.day ?? "9999").localeCompare(b.d.day ?? "9999") || said(a.d) - said(b.d)).map((x) => x.d);
};

// ---- what got done without them

interface Line {
  at: string;
  name: string;
  when: string;
  failed?: boolean;
}
const done = (c: Ctx, l: Line): Draft => {
  const name = clip(oneLine(l.name), 200);
  return { at: l.at, kind: "done", name, says: name, day: l.when.slice(0, 10), ...(l.failed ? { state: FAILED } : {}), values: [{ id: "at", label: "When", value: l.when }] };
};
const flowName = (flows: FlowRead[], id: string) => flows.find((f) => f.id === id)?.name ?? id;

const doneList = async (c: Ctx): Promise<Draft[]> => {
  const { gtm, product: P } = c;
  const from = since();
  const people = allows(c.from.people, P);
  const all = await flowsIn(c);
  const out: Line[] = [];
  const at = (kind: string, id: string | number) => addressOf(P, kind, String(id));
  // Finished, and handed back without anybody being asked. One line for each thing on its way.
  const [wakes, sigs] = await Promise.all([all.flows.length ? gtm.flows.wakes(P, { state: ["back"] }) : [], all.items.length ? signalsIn(c) : new Map<string, never>()]);
  // Anything a person said yes to on its way wasn't done without them.
  const asks = all.items.length ? await gtm.statements.wants(P, ["go-on"], all.items.map((i) => i.id)) : [];
  const answers = await gtm.statements.settledBy(asks.map((k) => k.seq));
  const theirs = new Set(asks.flatMap((k) => (k.s.is === "want" && answers.get(k.seq)?.yes ? [Number(k.s.input?.item)] : [])));
  const items = new Map(all.items.filter((i) => people || !aboutPerson(i, sigs.get(i.signal))).map((i) => [i.id, i]));
  const back = new Map(wakes.filter((w) => w.want === null && w.back && atTime(w.backAt ?? "") >= from).map((w) => [w.item, w]));
  for (const i of items.values()) {
    const w = back.get(i.id);
    const finished = i.state === "done" && atTime(i.movedAt) >= from;
    // Who it was for, or ten welcomes read as one line said ten times.
    const who = people ? sigs.get(i.signal)?.who : undefined;
    if (theirs.has(i.id)) continue;
    if (finished) out.push({ at: at("step", i.id), name: `“${flowName(all.flows, i.flow)}” finished${who && !i.name.includes(who) ? ` for ${who}` : ""}: ${i.name}.${w?.back ? ` ${w.back.says}` : ""}`, when: atTime(i.movedAt) });
    else if (w?.back) out.push({ at: at("wake", w.id), name: `${w.by}: ${w.back.says}`, when: atTime(w.backAt ?? ""), ...(w.back.failed ? { failed: true } : {}) });
  }
  const [work, changes, came, did] = await Promise.all([
    people ? gtm.requests.list(P) : [],
    gtm.changes.list(P),
    gtm.outcomes.list(P, { since: from.slice(0, 10) }),
    c.said.list(P, { is: ["did"], limit: 200 }),
  ]);
  const changing = new Set(changes.map((x) => x.request));
  for (const r of work) {
    // A flow's own run is told by what it handed back, and a change to the code by the change.
    if (changing.has(r.id) || (r.status !== "done" && r.status !== "failed") || r.instruction.startsWith(WAKE_MARK) || !r.doneAt || atTime(r.doneAt) < from) continue;
    out.push({ at: at("work", r.id), name: `${r.status === "failed" ? "Couldn't: " : ""}${r.asked}`, when: atTime(r.doneAt), ...(r.status === "failed" ? { failed: true } : {}) });
  }
  for (const x of changes) if (x.status === "merged" && x.doneAt && atTime(x.doneAt) >= from) out.push({ at: at("work", x.request ?? x.id), name: `Code changed: ${x.title}`, when: atTime(x.doneAt) });
  for (const k of did) if (k.s.is === "did" && k.by.is !== "person" && atTime(k.at) >= from) out.push({ at: at("said", k.seq), name: `${k.by.name}: ${k.s.says}`, when: atTime(k.at), ...(k.s.failed ? { failed: true } : {}) });
  // What came back through a link of yours, a line for each link and sort.
  const byRef = new Map<string, Outcome[]>();
  for (const o of came) if (o.ref && o.createdBy.toLowerCase() !== "you" && atTime(o.createdAt) >= from && itemOfRef(o.ref) === null) byRef.set(`${o.ref} ${o.kind} ${o.currency ?? ""}`, [...(byRef.get(`${o.ref} ${o.kind} ${o.currency ?? ""}`) ?? []), o]);
  for (const os of byRef.values()) {
    const [o] = os;
    if (!o) continue;
    const what = o.currency ? moneyWords(o.currency, os.reduce((n, x) => n + x.value, 0)) : kindWords(o.kind, os.reduce((n, x) => n + countOf(x), 0));
    out.push({ at: at("signal", `result-${o.id}`), name: `${what} came back through your link ${o.ref}.`, when: os.map((x) => atTime(x.createdAt)).sort().at(-1) ?? from });
  }
  return out.sort((a, b) => b.when.localeCompare(a.when)).map((l) => done(c, l));
};

// ---- what happened that nobody is on

// The sorts a flow that's running starts on, and from when.
const listening = (flows: FlowRead[]): { sort: string; from: string }[] =>
  flows.flatMap((f) => {
    if (!f.on || f.ended) return [];
    try {
      return startsFrom(readFlow(f.on.text)).flatMap((b) => (b.kind === "signal" && b.sort ? [{ sort: b.sort.toLowerCase(), from: atTime(f.on?.at ?? "") }] : []));
    } catch {
      return [];
    }
  });

const happenedList = async (c: Ctx): Promise<Draft[]> => {
  const [things, sigs, all] = await Promise.all([SIGNALS.list(c), signalsIn(c), flowsIn(c)]);
  const on = listening(all.flows);
  const often = new Map<string, number>();
  for (const s of sigs.values()) often.set(s.sort, (often.get(s.sort) ?? 0) + 1);
  const by = new Map<string, Draft[]>();
  for (const t of things) {
    const s = sigs.get(partsOfAddress(t.at).id);
    if (!s || (t.state?.id !== "fresh" && t.state?.id !== "fading")) continue;
    // A visit is only a count, and what came back through a link is told above as done.
    if (s.sort === "visit" || (s.id.startsWith("result-") && s.ref)) continue;
    if (on.some((l) => l.sort === s.sort && s.recordedAt >= l.from)) continue;
    by.set(s.sort, [...(by.get(s.sort) ?? []), t]);
  }
  // One row for each sort, its most pressing first: the list is already in that order.
  return [...by].map(([sort, ts]) => {
    const t = ts[0] as Draft;
    const more = ts.length - 1;
    // What has happened before is worth drawing once; a one-off is worth an agent. A number that moved
    // is something to look into.
    const act = (often.get(sort) ?? 0) > 1 && sortOf(sort).cost !== "number" ? "describe" : "work";
    const can = (t.can ?? []).filter((x) => x.act === act);
    const stop = /[.!?…”]$/.test(t.says) ? "" : ".";
    return { ...t, says: more ? `${t.says}${stop} And ${more} more like it.` : t.says, can, more: (t.more ?? []).slice(0, 3) };
  });
};

// ---- posted, and not settled

// Somebody a person wrote to. One press says what came back, after any reload. Those who haven't
// answered wait to be heard from; those who have, and haven't paid, still need somewhere to say they did.
const sentTo = async (c: Ctx, replied: boolean): Promise<Draft[]> => {
  if (!allows(c.from.people, c.product)) return [];
  // Finished ones too: a drawing that ends after the post is still waiting on a person on the other end.
  const month = addDays(localDay(), -30);
  const wrote = (await c.gtm.flows.items(c.product)).filter((i) => i.walker.posted?.length && i.why !== "They said no." && i.state !== "post" && i.state !== "person" && (i.walker.posted.at(-1)?.on ?? "") >= month);
  if (!wrote.length) return [];
  const back = await c.gtm.outcomes.list(c.product, { since: month });
  const paid = new Set(back.filter((o) => o.kind === "payment" || o.kind === "donation" || o.kind === "cancel").map((o) => o.ref));
  const heard = new Set(back.map((o) => o.ref));
  const items = wrote.filter((i) => ((ref) => (replied ? heard.has(ref) && !paid.has(ref) : !heard.has(ref) && !i.walker.heard))(refOfItem(i.id)));
  if (!items.length) return [];
  const sigs = await signalsIn(c);
  return items.map((i) => {
    const who = sigs.get(i.signal)?.who ?? clip(oneLine(i.name), 120);
    const on = i.walker.posted?.at(-1)?.on ?? i.movedAt.slice(0, 10);
    return { at: addressOf(c.product, "step", String(i.id)), kind: replied ? "unpaid" : "sent", name: who, says: `Posted ${shortDay(on)}.`, day: on, can: [canDo("heard")] };
  });
};

export const MORNING: Kind[] = [
  { id: "sent", one: "Posted", many: "Waiting to hear", says: "Who a person wrote to and hasn't heard from.", list: (c) => sentTo(c, false) },
  { id: "unpaid", one: "Replied", many: "Replied, not paid", says: "Who answered and hasn't paid yet.", list: (c) => sentTo(c, true) },
  { id: "done", one: "Done", many: "Done without you", says: "What finished, was handed back, changed or came back in the last week, with nobody asked.", list: doneList },
  { id: "happened", one: "Happened", many: "Happened", says: "Something fresh that no flow is on.", list: happenedList },
];

// Several products' lists as one: what was done newest first, what happened costliest first.
const valueOf = (d: Draft, id: string) => d.values?.find((v) => v.id === id)?.value;
export const across = (kind: string, ds: Draft[]): Draft[] =>
  ds.sort((a, b) => (kind === "sent" || kind === "unpaid" ? (b.day ?? "").localeCompare(a.day ?? "") : kind === "done" ? String(valueOf(b, "at")).localeCompare(String(valueOf(a, "at"))) : RANK[valueOf(a, "cost") as Cost] - RANK[valueOf(b, "cost") as Cost] || (b.day ?? "").localeCompare(a.day ?? "")));

// What's going on by itself right now, a line each.
export const running = async (c: Ctx, name: string): Promise<{ lines: string[]; flows: number }> => {
  const [all, work] = await Promise.all([flowsIn(c), allows(c.from.people, c.product) ? c.gtm.requests.list(c.product, "running") : []]);
  return {
    lines: [...all.flows.filter((f) => f.on && !f.ended).map((f) => `“${f.name}” in ${name} is on until ${shortDay(f.on?.until ?? "")}.`), ...work.map((r) => `An agent in ${name} is on: ${clip(oneLine(r.asked), 100)}.`)],
    flows: all.flows.filter((f) => !f.away).length,
  };
};
