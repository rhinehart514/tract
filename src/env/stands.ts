// Where a product stands, in one read: what it sells, what waits on the person, its rules, the money
// that came back, who's in front of it, and what was lately said and done, in the words it was said in.
// Before this, an agent picking up somebody else's work opened each of those one at a time. It holds
// nothing of its own: every line is another kind's, seen by whoever may see that one.

import type { Offer } from "../core/types.ts";
import { shortDay } from "../core/dates.ts";
import { kindWords, moneyWords } from "../core/outcomes.ts";
import { addressOf } from "../protocol/client.ts";
import { oneLine } from "../protocol/words.ts";
import type { Address } from "../protocol/types.ts";
import type { Ctx, Draft, Kind } from "./kinds.ts";
import { GOALS, IDEAS } from "./ideakinds.ts";
import { PEOPLE } from "./peoplekinds.ts";
import { SHARES } from "./portfolio.ts";
import { RESEARCH, RESEARCH_READS } from "./research.ts";
import { allows } from "./said.ts";
import { signalsIn } from "./signals.ts";
import { paymentMark, paymentsRead, paymentWords } from "./receiptsread.ts";
import { calledIn, idOf, someonesIn } from "./whose.ts";

// Long enough for a note in full, short enough that a pasted page doesn't push the rest out.
const LINE = 700;
// How much of each part is told. The rest is said to be there, with how to read it.
const ROOM = { waiting: 4000, people: 18000, lately: 9000, money: 2000, goals: 2500, ideas: 4000, known: 8000, asked: 2000, out: 2500 };
const COMMITS = 8;

const cut = (s: string, n = LINE) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const row = (words: string, at?: Address) => `- ${cut(oneLine(words))}${at ? ` [${at}]` : ""}`;
// Whole lines until the room runs out, then how many are left and where: never a silent end.
const part = (title: string, rows: string[], room: number, kind: string, note = ""): string[] => {
  if (!rows.length) return [];
  const kept: string[] = [];
  let used = 0;
  for (const r of rows) {
    if (kept.length && used + r.length > room) break;
    kept.push(r);
    used += r.length;
  }
  const left = rows.length - kept.length;
  return [[`${title} (${rows.length})${note ? `. ${note}` : ""}`, ...kept, ...(left ? [`- And ${left} more: look at kind "${kind}" with \`text\`, a word or two, for only the ones about that.`] : [])].join("\n")];
};

const sells = (o: Offer): string => {
  const who = o.audiences.map((a) => a.who).filter(Boolean).join("; ");
  const rows = [["Promise", o.primaryPromise], ["For", who], ["Offer", o.offer], ["Price", o.price], ["Not for", o.disqualifiers.join("; ")], ["Betting on", o.bet?.primary ?? ""]].flatMap(([k, v]) => (v ? [row(`${k ?? ""}: ${v}`)] : []));
  return ["What it sells, as agreed", ...(rows.length ? rows : ["- Nothing written down yet."])].join("\n");
};
const ruleWords = (r: Offer["rules"][number]): string => `${r.kind === "note" ? "" : `${r.kind.replace("_", " ")}: `}${r.value}${r.scope === "global" ? "" : ` (${r.scope.replace(":", " ")})`}`;

export const standsKind = (from: { waiting(c: Ctx): Promise<Draft[]>; said(c: Ctx): Promise<Draft[]> }): Kind => ({
  id: "stands",
  one: "Where things stand",
  many: "Where things stand",
  says: "All of it in one read: what's sold, what waits, the rules, the money, the people, and what was lately said and done, in full.",
  asked: true,
  async list(c) {
    const people = allows(c.from.people, c.product);
    const [goals, shares, ideas, looked, everyone, offer, waiting, came, persons, said, signals, happened] = await Promise.all([GOALS.list(c), SHARES.list(c), IDEAS.list(c), RESEARCH.list(c), people ? someonesIn(c.gtm, c.product) : [], c.gtm.truth.offer(c.product), from.waiting(c), c.gtm.results(c.product), PEOPLE.list(c), from.said(c), signalsIn(c), c.happened()]);
    const waits = waiting.map((w) => row([w.name, ...(w.more ?? [w.says])].filter((x, i, all) => x && !all.slice(i + 1).some((y) => y.startsWith(x.replace(/…$/, "")))).join(" "), w.at));
    const money = [...came.outcomes]
      .sort((a, b) => b.observedAt.localeCompare(a.observedAt))
      .map((o) => row(`${shortDay(o.observedAt.slice(0, 10))}: ${o.currency ? `${moneyWords(o.currency, o.value)} ${o.kind}` : kindWords(o.kind, o.value)}, for “${o.ref}”, from ${o.source}${o.sourceRef ? ` (${o.sourceRef})` : ""}`));
    // Read and not counted: told apart from money that came back, and never added up.
    const { open: read, told: shownRead } = await paymentsRead(c, new Set(came.outcomes.flatMap((o) => (o.sourceRef ? [paymentMark(o.sourceRef, o.source)] : []))));
    const unconfirmed = read.map((p) => row(`${paymentWords(p)}, read in ${p.from}`, p.at));
    const byAt = new Map(everyone.map((p) => [addressOf(c.product, "person", idOf(p)), addressOf(c.product, "person", calledIn(everyone, p))]));
    const [counted, ruled] = [persons.filter((p) => p.state?.id !== "ruled-out"), persons.filter((p) => p.state?.id === "ruled-out")];
    const who = counted.map((p) => row(`${p.name}. ${p.state?.label ?? ""}. ${(p.more ?? []).slice(-4).join(" / ")}`, byAt.get(p.at) ?? p.at));
    const sure = counted.filter((p) => p.data?.found).length;
    const unread = counted.filter((p) => p.state?.label === "Not checked yet").length;
    const known = looked.filter((q) => q.state?.id === "known" || q.state?.id === "nothing");
    const live = (d: Draft) => d.state?.id !== "away";
    const told = (d: Draft) => row(`${d.name}${d.state ? ` (${d.state.label})` : ""}: ${d.says}`, d.at);
    const empty = [[goals.filter(live), "goals"], [ideas.filter(live), "ideas"], [counted, "people"], [looked, "research"], [came.outcomes, "results"], [waiting, "anything waiting"]].flatMap(([xs, name]) => ((xs as unknown[]).length ? [] : [name as string]));
    // Told under whoever said it, so not again below.
    const theirs = new Set(everyone.flatMap((p) => p.all.map((s) => s.at)));
    // What's waiting is told above; moving through a statement's own words, then who said it.
    const open = new Set(waiting.map((w) => w.at));
    const spoken = said.filter((s) => !RESEARCH_READS.includes(s.asks?.act ?? "") && !open.has(s.at) && !theirs.has(s.at) && !shownRead.has(s.at)).map((s) => ({ day: s.day ?? "", words: `${s.state ? `${s.state.label}: ` : ""}${s.more?.find((m) => m.startsWith(s.name.replace(/…$/, ""))) ?? s.name}${s.state && s.says ? ` ${s.says}` : ""}${s.open && s.more?.length ? ` ${s.more.at(-1) ?? ""}` : ""}${s.open ? ` ${s.open.url}` : ""}${s.by ? ` (${s.by.name})` : ""}`, at: s.at }));
    // Found by a tool or an older client, so never said here.
    const found = [...signals.values()].filter((s) => s.id.startsWith("find-") && !theirs.has(s.at) && (people || !s.person)).map((s) => ({ day: s.day, words: [s.who, s.says, s.words && s.words !== s.says ? `“${s.words}”` : "", `(${s.from})`].filter(Boolean).join(" "), at: s.at }));
    const commits = happened.history.filter((t) => !/^s\d+$/.test(t.id)).slice(0, COMMITS).map((t) => ({ day: t.day, words: t.says, at: addressOf(c.product, "change", t.id) }));
    const lately = [...spoken, ...found, ...commits].sort((a, b) => b.day.localeCompare(a.day)).map((x) => row(`${x.day ? `${shortDay(x.day)}: ` : ""}${x.words}`, x.at));
    return [{
      at: addressOf(c.product, "stands", "now"),
      kind: "stands",
      name: "Where things stand",
      says: waiting.length ? "What waits for the person's yes hasn't happened yet: until it does, what's agreed is still true." : "Nothing waits for the person.",
      more: [
        sells(offer),
        ...part("Waiting for the person", waits, ROOM.waiting, "waiting"),
        ...part("Rules", offer.rules.map((r) => row(ruleWords(r))), Infinity, "stands"),
        ...part("What came back", money, ROOM.money, "signal"),
        ...part("Payments read, not confirmed: not money earned until the person or the tool says so", unconfirmed, ROOM.money, "said"),
        ...part("What it's going for", goals.filter(live).map(told), ROOM.goals, "goal"),
        ...part("Who gets what, and who's next: want `take-turn` on the goal", shares.map((d) => row([`${d.name}: ${d.says}`, ...(d.more ?? [])].join(" / "), d.links?.[0]?.to)), ROOM.goals, "share"),
        ...part("Ways it could go", ideas.filter(live).map(told), ROOM.ideas, "idea"),
        ...part("Being looked into now: leave these to whoever has them", looked.filter((q) => q.state?.id === "held").map(told), ROOM.asked, "research"),
        ...part("Known already: nobody has to look again", known.map(told), ROOM.known, "research"),
        ...part("Still to find out, or out of date", looked.filter((q) => !known.includes(q) && q.state?.id !== "held").map(told), ROOM.asked, "research"),
        ...part("People", who, ROOM.people, "person", [sure ? `${sure} checked: their words are on the page they came from, so nobody has to open it again` : "", unread ? `${unread} being checked by Tract` : "", "They're kept: saying them again adds nothing"].filter(Boolean).join(". ")),
        ...part("Ruled out: don't bring them up again", ruled.map((p) => row(`${p.name}: ${p.more?.at(-1) ?? ""}`, byAt.get(p.at) ?? p.at)), ROOM.out, "person"),
        ...part("Said and done, newest first", lately, ROOM.lately, "said"),
        `That's all there is here.${empty.length ? ` Looking for these finds nothing: ${empty.join(", ")}.` : ""}`,
      ],
    }];
  },
});
