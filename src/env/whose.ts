// Everybody whose words were kept in a product, each once (src/core/whose.ts): finds, words read and
// things that happened, wherever they were said. Worked out on read, so nothing kept is ever merged away.

import type { Gtm } from "../app.ts";
import { isHandle, nameOf, someonesOf, type Held, type Saying, type Someone } from "../core/whose.ts";
import { quoteId, type QuoteCheck } from "../signal/quotes.ts";
import type { Signal } from "../core/types.ts";
import { addressOf, partsOfAddress } from "../protocol/client.ts";
import { oneLine, plainText } from "../protocol/words.ts";
import { ANNOUNCER } from "./growth.ts";
import { saidAt, type Kept } from "./said.ts";

const FOUND = new Set(["person", "inbound", "community"]);
export const sayingIn = (product: string, k: Kept): Saying | null => {
  if (k.s.is !== "saw" || k.key === ANNOUNCER.key) return null;
  const { words: w, event: e, from } = k.s;
  const vouched = k.by.is === "person";
  if (w?.who) return { at: saidAt(product, k.seq), who: oneLine(w.who), url: w.url, from: oneLine(from), words: plainText(w.text), note: oneLine(w.note ?? ""), day: k.day, entity: null, vouched };
  if (e?.who) return { at: saidAt(product, k.seq), who: oneLine(e.who), url: e.url ?? null, from: oneLine(from), words: plainText(typeof e.facts?.said === "string" ? e.facts.said : e.says), note: "", day: e.day ?? k.day, entity: null, vouched };
  return null;
};
// The two things a page has to have: what they said, and who said it.
const pageChecks = (s: Saying): { url: string; words: string }[] => (s.url && !s.vouched && s.words.trim() ? [{ url: s.url, words: s.words }, { url: s.url, words: nameOf(s.who) }] : []);
const heldBy = (s: Saying, checks: Map<string, QuoteCheck>): Held | null => {
  if (s.vouched) return null;
  if (!s.url) return { state: "nowhere", why: "no link came with it" };
  const [words, name] = pageChecks(s).map((c) => checks.get(quoteId(c.url, c.words)));
  if (!words || (words.state === "found" && !name)) return null;
  if (words.state !== "found") return { state: words.state, why: words.why || "those words aren't on that page", named: name?.state === "found" };
  return { state: name?.state ?? "unread", named: name?.state === "found", why: name?.state === "missing" ? "the words are on that page, their name isn't" : (name?.why ?? "") };
};
const checked = async (gtm: Gtm, all: Someone[]): Promise<void> => {
  const sayings = [...new Set(all.flatMap((p) => [...p.all, ...p.sayings]))];
  const checks = await gtm.quotes.of([...new Set(sayings.flatMap((s) => pageChecks(s).map((c) => quoteId(c.url, c.words))))]);
  for (const s of sayings) s.check = heldBy(s, checks);
};
// Every page somebody's words were said to be on, for whoever opens them (./ideas.ts).
export const pagesToCheck = async (gtm: Gtm, products: string[]): Promise<{ url: string; words: string }[]> =>
  [...(await someonesInAll(gtm, products)).values()].flatMap((x) => x.people.flatMap((p) => p.all.flatMap(pageChecks)));
// Whoever was ruled out, and not counted again since, by their address.
const outsIn = async (gtm: Gtm, products: string[]): Promise<Map<string, NonNullable<Someone["out"]>>> => {
  const wants = await gtm.statements.wantsIn(products, ["rule-out", "rule-in"]);
  const settled = await gtm.statements.settledBy(wants.map((k) => k.seq));
  const done = wants.flatMap((k) => ((s) => (k.s.is === "want" && s?.state === "done" ? [{ k, s: k.s, done: s }] : []))(settled.get(k.seq))).sort((a, b) => a.done.order - b.done.order);
  const out = new Map<string, NonNullable<Someone["out"]>>();
  for (const { k, s, done: d } of done) {
    // The line it left has their one address, whichever way they were named when it was asked.
    const at = /(\S+\/person\/\S+)\.$/.exec(d.says)?.[1];
    if (!at) continue;
    if (s.act === "rule-in") out.delete(at);
    else out.set(at, { why: typeof s.input?.why === "string" ? s.input.why : "", by: k.by.name, day: k.day });
  }
  return out;
};
const ruled = (product: string, people: Someone[], outs: Map<string, NonNullable<Someone["out"]>>): Someone[] => {
  if (outs.size)
    for (const p of people) {
      const o = [idOf(p), ...p.all.map((s) => `said-${partsOfAddress(s.at).id}`)].map((id) => outs.get(addressOf(product, "person", id))).find(Boolean);
      if (o) p.out = o;
    }
  return people;
};
const from = (product: string, said: Kept[], finds: Signal[], names: Map<number, string>): Someone[] => {
  const found = finds.filter((f) => FOUND.has(f.kind) && f.status !== "dismissed").flatMap((f): Saying[] => {
    const who = f.entityId === null ? undefined : names.get(f.entityId);
    return who ? [{ at: addressOf(product, "signal", `find-${f.id}`), who: oneLine(who), url: f.sourceUrl, from: oneLine(f.sourceName), words: plainText(f.evidence || f.title), note: "", day: f.observedAt.slice(0, 10), entity: f.entityId }] : [];
  });
  return someonesOf([...found.reverse(), ...[...said].reverse().flatMap((k) => sayingIn(product, k) ?? [])]);
};
const namesOf = async (gtm: Gtm): Promise<Map<number, string>> => new Map((await gtm.signal.entities()).filter((e) => e.kind === "person" || e.kind === "company").map((e) => [e.id, e.name]));
export const someonesIn = async (gtm: Gtm, product: string): Promise<Someone[]> => {
  const [said, finds, names, outs] = await Promise.all([gtm.statements.list(product, { is: ["saw"], named: true }), gtm.signal.signals({ product, newest: 20_000 }), namesOf(gtm), outsIn(gtm, [product])]);
  const people = ruled(product, from(product, said, finds, names), outs);
  await checked(gtm, people);
  return people;
};
// Every business asked for, read once: who's in each, and which have people the store itself knows.
export const someonesInAll = async (gtm: Gtm, products: string[]): Promise<Map<string, { people: Someone[]; tied: boolean }>> => {
  const [said, finds, names, outs] = await Promise.all([gtm.statements.namedIn(products), gtm.signal.signals({ newest: 200_000 }), namesOf(gtm), outsIn(gtm, products)]);
  const all = new Map(
    products.map((p) => {
      const mine = finds.filter((f) => f.product === p);
      return [p, { people: ruled(p, from(p, said.filter((k) => k.s.space === p), mine, names), outs), tied: mine.some((f) => f.entityId !== null) }];
    }),
  );
  await checked(gtm, [...all.values()].flatMap((x) => x.people));
  return all;
};
// Somebody the store has no row for is known by the first thing kept about them.
export const idOf = (p: Someone): string => (p.entity === null ? `said-${p.all[0]?.at.split("/").at(-1) ?? ""}` : String(p.entity));
// Told to an agent by their own handle where only one person here has it: a number of ours beside a page's
// own gets taken for the page's.
const byHandle = (p: Someone): string | null => (isHandle(p.name) && /^[\w.-]*[a-z][\w.-]*$/i.test(p.name) && !/^said-\d+$/i.test(p.name) ? p.name : null);
export const calledIn = (people: Someone[], p: Someone): string => {
  const h = byHandle(p);
  return h && people.filter((x) => x.name.toLowerCase() === h.toLowerCase()).length === 1 ? h : idOf(p);
};
// Any address they were ever given finds them: their number, the first thing kept, or a handle only they have.
export const matching = (people: Someone[], product: string, id: string): Someone | undefined => {
  const named = people.filter((p) => byHandle(p)?.toLowerCase() === id.replace(/^@/, "").toLowerCase());
  return people.find((p) => idOf(p) === id) ?? (/^said-\d+$/.test(id) ? people.find((p) => p.all.some((s) => s.at === addressOf(product, "said", id.slice(5)))) : named.length === 1 ? named[0] : undefined);
};
// The pages one thing said would have to be on, for whoever said it to have them opened.
export const pagesOf = (product: string, k: Kept): { url: string; words: string }[] => ((s) => (s ? pageChecks(s) : []))(sayingIn(product, k));
