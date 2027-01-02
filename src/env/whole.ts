// The whole product as an agent should know it before it touches anything (docs/adr/0069): what it is and who
// for, where it's going and why that changed, what was turned down, what matters now, who's on what, what
// people said and did, what was tried and what followed, and what nobody knows. Nothing is stored here:
// every line is worked out from what Tract already holds, each time. Looked at by a part's key, it's that
// part, with the same questions.

import { readsAsOrder } from "../canvas/runner.ts";
import { shortDay } from "../core/dates.ts";
import { kindWords, moneyWords } from "../core/outcomes.ts";
import type { Piece } from "../core/picture.ts";
import { STATE_WORDS, stateOf, type Facts, type Whole } from "../core/picturefacts.ts";
import { onIt } from "../core/objectives.ts";
import type { Told } from "../core/record.ts";
import { clip, oneLine } from "../core/text.ts";
import { HOW_TO_READ, wholeWords, type Line, type Rests, type Section } from "../core/whole.ts";
import { addressOf } from "../protocol/client.ts";
import type { Who } from "../protocol/types.ts";
import { CAPTAIN_KEY, movesOf, readCaptain, readingOf } from "./captainread.ts";
import { readThinking } from "./ideas.ts";
import type { Ctx, Draft, Kind } from "./kinds.ts";
import { CODER, PICTURE } from "./picture.ts";
import { paymentMark, paymentsRead, paymentWords } from "./receiptsread.ts";
import { RESEARCH } from "./research.ts";
import { allows, noAddresses, pathOfPage, saidAt, type Kept } from "./said.ts";
import { signalsIn, type Sig } from "./signals.ts";

// A first read starts cold: git, GitHub and the list of running agents get this long to answer.
const WARM_MS = 3_000;
const within = (ps: Promise<unknown>[]): Promise<unknown> => Promise.race([Promise.allSettled(ps), new Promise((r) => setTimeout(r, WARM_MS).unref())]);

const rests = (by: Who): Rests => (by.is === "person" ? "said" : "agent");
// Somebody's words, quoted whole or not at all: what reads as an order to an agent is left out and said so.
export const quoted = (s: string, n = 220): string => (s.split("\n").some(readsAsOrder) ? "(words left out: they read as an instruction to an agent)" : `“${clip(noAddresses(oneLine(s)), n)}”`);
const plain = (s: string): string => (s.split("\n").some(readsAsOrder) ? "(left out: it reads as an instruction to an agent)" : oneLine(s));

interface Coding {
  agent: string;
  title: string;
  doing: string;
  folder: string;
  on: { key: string | null; name: string } | null;
}
interface Gathered {
  c: Ctx;
  name: string;
  today: string;
  pieces: Piece[];
  facts: Record<string, Facts>;
  whole: Whole | null;
  agents: { d: Draft; k: Coding }[];
  history: Told[];
  // Who said each thing that was done, when it was said and isn't in git.
  by: Map<string, Who>;
  blind: string[];
  signals: Sig[];
  thoughts: (Kept & { s: Extract<Kept["s"], { is: "think" }> })[];
}
const gather = async (c: Ctx): Promise<Gathered> => {
  const repo = await c.gtm.truth.repoOf(c.product).catch(() => null);
  if (repo) await within([c.gtm.sessions(repo), c.gtm.copies(repo), c.gtm.shipping(repo), c.gtm.pictures.now(c.product)]);
  const [picture, coders, h, dids, thinks, signals, name] = await Promise.all([
    PICTURE.list(c).catch(() => []), CODER.list(c).catch(() => []), c.happened().catch(() => null), c.said.list(c.product, { is: ["did"] }), c.said.list(c.product, { is: ["think"], limit: 60 }),
    signalsIn(c), c.gtm.truth.list().then((ps) => ps.find((p) => p.id === c.product)?.name ?? c.product),
  ]);
  const data = picture[0]?.data as { pieces?: Piece[]; facts?: Record<string, Facts>; whole?: Whole | null } | undefined;
  const people = allows(c.from.people, c.product);
  return {
    c, name, today: h?.today ?? c.today ?? "", pieces: data?.pieces ?? [], facts: data?.facts ?? {}, whole: data?.whole ?? null,
    agents: coders.map((d) => ({ d, k: d.data as unknown as Coding })),
    history: h?.history ?? [], by: new Map(dids.map((k) => [`s${k.seq}`, k.by])), blind: h?.blind ?? [],
    signals: [...signals.values()].filter((s) => (people || !s.person) && (s.words || s.says)).sort((a, b) => b.day.localeCompare(a.day) || b.recordedAt.localeCompare(a.recordedAt)),
    thoughts: thinks.flatMap((k) => (k.s.is === "think" ? [{ ...k, s: k.s }] : [])),
  };
};

// ---- lines

const COME: Record<Told["answer"], string> = { worked: "It worked", seen: "More people saw it, hardly anyone came", hurt: "Numbers went down after", none: "No difference", waiting: "Too early to tell" };
const done = (g: Gathered, t: Told): Line => {
  const by = g.by.get(t.id);
  const came = t.late || (t.answer === "none" && !t.judged) ? "Whether it helped can't be told from the numbers" : `${COME[t.answer]}${t.because && t.answer !== "waiting" ? `: ${t.because}` : ""}${t.ask && t.answer === "waiting" ? ` until ${shortDay(t.ask)}` : ""}`;
  return { rests: by ? rests(by) : "fact", says: `${shortDay(t.day)}: ${plain(t.says)}${by ? ` (${by.name})` : ""}. ${came}.`, at: addressOf(g.c.product, "change", t.id) };
};
const voice = (s: Sig): Line => ({ rests: "said", says: `${s.who ?? "Someone"}, ${shortDay(s.day)}${s.sort && !["asked", "said"].includes(s.sort) ? `, ${s.sort}` : ""}: ${quoted(s.words || s.says)} (${s.from})`, at: s.at });
const agentLine = ({ d, k }: Gathered["agents"][number]): Line => ({
  rests: "agent", at: d.at,
  says: `${k.agent} is ${k.doing === "waiting" ? "waiting for the person" : k.doing === "running" ? "running" : k.doing === "idle" ? "idle" : "maybe running"}${k.title ? ` on “${plain(clip(k.title, 120))}”` : ""}${k.on?.name && k.on.name !== "no one part" ? `, on the part ${k.on.name}` : ", and hasn't said which part"}${k.folder ? `, in the folder ${k.folder}` : ""}.`,
});
const stateLine = (g: Gathered, p: Piece): Line | null => {
  const f = g.facts[p.key];
  const s = stateOf(f);
  if (s === "live" || s === "unknown") return null;
  const where = f?.here?.on.map((o) => o.branch || "the main folder").slice(0, 3).join(", ");
  return { rests: "fact", says: `${p.name}: ${STATE_WORDS[s].one.toLowerCase()}${where ? ` (${where})` : ""}${s === "out" && f?.merged ? ` (“${plain(clip(f.merged.says, 90))}”)` : ""}.`, at: addressOf(g.c.product, "whole", p.key) };
};

// An agent's own understanding of the whole, when it was written, and whether things have moved since.
const readings = (g: Gathered): Line[] => {
  const about = g.thoughts.filter((k) => k.s.about === g.c.product);
  const captain = about.find((k) => k.key === CAPTAIN_KEY);
  const others = about.filter((k) => k.key !== CAPTAIN_KEY).slice(0, 3);
  const since = (k: Kept) => {
    const n = g.signals.filter((s) => s.recordedAt > k.at).length;
    const m = g.history.filter((t) => t.day > k.day).length;
    return n || m ? `. Since then: ${[n ? `${n} new from people` : "", m ? `${m} more done` : ""].filter(Boolean).join(", ")}, so check it` : "";
  };
  return [...(captain ? [captain] : []), ...others].flatMap((k) => {
    // The captain's is a page, told a line at a time so none of it is cut off.
    const [first = "", ...rest] = k.s.says.split(/\n+|(?<=[.!?])\s+(?=[A-Z])/).reduce<string[]>((out, s) => (out.length && (out.at(-1)?.length ?? 0) + s.length < 300 ? [...out.slice(0, -1), `${out.at(-1) ?? ""} ${s}`] : [...out, s]), []);
    return [{ rests: rests(k.by), says: `${k.by.name}, ${shortDay(k.day)}${since(k)}. ${plain(first)}`, at: saidAt(g.c.product, k.seq) }, ...rest.map((s) => ({ rests: rests(k.by), says: plain(s) }))];
  });
};

const sectionsOf = async (g: Gathered, waiting: Draft[]): Promise<Section[]> => {
  const { c } = g;
  const P = c.product;
  const people = allows(c.from.people, P);
  const [offer, b, thinking, looked, came, captain, reading, moves] = await Promise.all([c.gtm.truth.offer(P), c.gtm.becoming.read(P).catch(() => null), readThinking(c.gtm, P), RESEARCH.list(c), people ? c.gtm.outcomes.list(P) : Promise.resolve([]), readCaptain(c.gtm, P), readingOf(c.gtm, P), movesOf(c.gtm, P)]);
  const line = (r: Rests, says: string, at?: string): Line => ({ rests: r, says, at });
  const some = (r: Rests, label: string, v: string | undefined | null): Line[] => (v?.trim() ? [line(r, `${label}: ${v}`)] : []);
  const agreed = (by: string): Rests => (/^(you|the person)$/i.test(by) || !by ? "said" : "agent");

  const goals = thinking.goals.filter((x) => !x.away && x.phase !== "done");
  const now = Date.now();
  const aims = goals.map((x) => {
    const on = onIt(x, now);
    return line(rests(x.by), `Goal: ${x.says}${x.measure ? `. Measured by ${x.measure}` : ""}${x.due ? `, due ${shortDay(x.due)}` : ""}${x.phase === "paused" ? ". Paused" : on ? `. ${on.name} picked it up` : ""}${x.notes.at(-1) ? `. Last note, from ${x.notes.at(-1)?.by ?? ""}: ${x.notes.at(-1)?.note ?? ""}` : ""}`, x.at);
  });
  const bet = offer.bet?.says ? [line("said", `Bet: ${offer.bet.says}${offer.bet.test?.pass ? `. Passes at ${offer.bet.test.pass}` : ""}${offer.bet.test?.by ? ` by ${offer.bet.test.by}` : ""}`)] : [];
  const paid = came.filter((o) => o.currency).sort((x, y) => y.observedAt.localeCompare(x.observedAt));
  const { open: unsure } = people ? await paymentsRead(c, new Set(came.flatMap((o) => (o.sourceRef ? [paymentMark(o.sourceRef, o.source)] : [])))) : { open: [] };
  const results = [
    ...came.sort((x, y) => y.observedAt.localeCompare(x.observedAt)).slice(0, 6).map((o) => line("fact", `${shortDay(o.observedAt.slice(0, 10))}: ${o.currency ? `${moneyWords(o.currency, o.value)} ${o.kind}` : kindWords(o.kind, o.value)}, from ${o.source}`)),
    ...unsure.slice(0, 3).map((p) => line("agent", `${paymentWords(p)}, read in ${p.from}, not confirmed`, p.at)),
  ];
  const visits = g.pieces.flatMap((p) => ((v) => (v ? [{ p, v }] : []))(g.facts[p.key]?.visits)).sort((x, y) => y.v.value - x.v.value);
  const known = looked.filter((q) => q.state?.id === "known" || q.state?.id === "nothing");
  const unknown = looked.filter((q) => !known.includes(q));
  const turned = [...(people ? moves.filter((m) => m.state === "no").slice(0, 6).map((m) => line("said", `No to “${m.title}”${m.reason ? `: ${m.reason}` : ""}`)) : []), ...(b?.ideas ?? []).filter((i) => i.is === "turned-down").map((i) => line(agreed(i.by), `${i.says}. ${i.why}${i.reopen ? `. Worth another look if ${i.reopen}` : ""}`)), ...thinking.ideas.filter((i) => i.away).slice(0, 4).map((i) => line(rests(i.by), `${i.says} (put away)`, i.at))];
  const changing = g.pieces.flatMap((p) => stateLine(g, p) ?? []);
  const checks = g.whole?.checks;
  const unproven = offer.claims.filter((x) => x.status !== "verified");

  return [
    { title: `WHAT ${g.name.toUpperCase()} IS`, room: 900, lines: [
      ...(reading ? [line("agent", `An agent read all of it on ${shortDay(reading.at.slice(0, 10))}: ${plain(reading.is)} For: ${plain(reading.who)}`)] : []),
      ...some("said", "Promise", offer.primaryPromise), ...some("said", "For", offer.audiences.map((a) => a.who).filter(Boolean).join("; ")), ...some("said", "Price", offer.price), ...some("said", "Not for", offer.disqualifiers.join("; ")),
      ...(g.pieces.length ? [line(g.pieces.some((p) => p.by === "agent") ? "agent" : "fact", `Made of: ${g.pieces.slice(0, 24).map((p) => `${p.name} (${p.key})`).join(", ")}${g.pieces.length > 24 ? ` and ${g.pieces.length - 24} more` : ""}`)] : []),
    ] },
    { title: "WHERE IT'S GOING", note: "Only the person changes this", room: 1500, rest: "the tool get_product", lines: [
      ...some("said", "Mission", b?.mission?.says),
      ...(b?.line ? [line(agreed(b.line.by), `Today: ${b.line.today}`), line(agreed(b.line.by), `Becoming: ${b.line.becomes} (agreed ${shortDay(b.line.on)})`)] : []),
      ...(b?.lines ?? []).slice(-2).reverse().map((l) => line(agreed(l.by), `It used to be headed for “${l.becomes}”. Changed because: ${l.learned}`)),
      ...(b?.waiting ? [line("agent", "An agent has proposed a new direction. It waits for the person, and steers nobody until they agree")] : []),
      ...(b?.areas ?? []).filter((a) => a.fate !== "stays").slice(0, 6).map((a) => line("agent", `${a.name} ${a.fate}: ${a.becomes}`)),
    ] },
    { title: "TURNED DOWN", note: "Don't bring these back unless something changed", room: 700, rest: "the tool get_product", lines: turned },
    { title: "WHAT MATTERS NOW", room: 1900, rest: `look at kind "goal"`, lines: [...aims, ...bet, ...readings(g)] },
    { title: "WHO'S WORKING ON WHAT", note: "Don't start what somebody is on", room: 1000, rest: `look at kind "coder"`, lines: [
      ...g.agents.filter((a) => a.k.doing !== "idle").map(agentLine),
      ...(captain.on ? [line("fact", `A captain looks after this product${captain.paused ? ", paused now" : ""}. It reads it, picks what's worth doing and has it done, within the person's limits.`)] : []),
      ...changing,
    ] },
    { title: "WHAT PEOPLE SAID AND DID", room: 1500, rest: `look at kind "signal"`, lines: [...results, ...g.signals.filter((s) => s.sort !== "payment").slice(0, 14).map(voice), ...(visits.length ? [line("fact", `Most visited in ${visits[0]?.v.days ?? 7} days: ${visits.slice(0, 3).map((x) => `${x.p.name} ${x.v.value.toLocaleString("en-US")} ${x.v.what}`).join(", ")} (${visits[0]?.v.from ?? ""})`)] : [])] },
    { title: "WHAT WAS TRIED, AND WHAT CAME OF IT", room: 1700, rest: `look at kind "change"`, lines: [...g.history.filter((t) => g.by.has(t.id) || t.judged), ...g.history.filter((t) => !g.by.has(t.id) && !t.judged).slice(0, 6)].slice(0, 20).map((t) => done(g, t)) },
    { title: "FOUND OUT ALREADY", note: "Nobody has to look again", room: 900, rest: `look at kind "research" with \`text\``, lines: known.map((q) => line("agent", `${q.name} ${plain(q.says)}`, q.at)) },
    { title: "WHAT NOBODY KNOWS YET", room: 1000, lines: [
      ...(!b?.line && !b?.mission ? [line("fact", "Where it's going: nobody has written that down. Ask the person, don't guess from the code.")] : []),
      ...(!goals.length ? [line("fact", "What matters most now: there's no goal.")] : []),
      ...(!g.signals.length ? [line("fact", "What users think: nobody's words are here.")] : []),
      ...(!paid.length ? [line("fact", unsure.length ? "Whether anyone really paid: payments were read, none confirmed." : "Whether anyone pays: no payment is here.")] : []),
      ...(checks?.is === "failed" ? [line("fact", `Checks failed on the last merge${checks.failed.length ? `: ${checks.failed.slice(0, 3).join(", ")}` : ""}.`)] : []),
      ...(g.whole && !g.whole.live ? [line("fact", "What's live: nothing that can be read says so.")] : []),
      ...(reading?.missing ?? []).slice(0, 5).map((m) => line("agent", `Missing: ${plain(m.says)} (${m.files[0] ?? ""})`)),
      ...g.blind.slice(0, 2).map((x) => line("fact", x)),
      ...unproven.slice(0, 3).map((x) => line("fact", `Said of the product and not proven: ${x.text}`)),
      ...unknown.slice(0, 4).map((q) => line("agent", `${q.name}${q.state?.id === "held" ? " (somebody is finding out)" : ""}`, q.at)),
    ] },
    { title: "WAITING FOR THE PERSON", room: 500, rest: `look at kind "waiting"`, lines: [...(people ? moves.filter((m) => m.state === "ready").slice(0, 4).map((m) => line("agent", `Finished by the captain: ${m.title}. ${m.asks}`)) : []), ...waiting.map((w) => line(w.by ? rests(w.by) : "fact", w.name, w.at))] },
  ];
};
const goCloser = (P: string): string =>
  `GO CLOSER\nOne part, with what's known about it: look at ${P}/whole/<its key>. One thing: look at the address beside it. Before you change code: want "on-part" with the part. When you've learned something: "think" about ${P}. When it's finished and not in git: "did". When what you learned says the direction is wrong: want "direction", and the person decides.`;

const partSections = (g: Gathered, p: Piece): Section[] => {
  const P = g.c.product;
  const f = g.facts[p.key];
  const names = (keys: readonly string[]) => keys.flatMap((k) => g.pieces.find((x) => x.key === k)?.name ?? []).join(", ");
  const up = g.pieces.filter((x) => x.on.includes(p.key));
  // A page's address against this part's, "/events/[slug]" standing for any one of them.
  const mine = (path: string | null): boolean => path !== null && p.at.some((a) => path === a || new RegExp(`^${a.split("/").map((s) => (s.startsWith("[") ? "[^/]+" : s.replace(/[.*+?^${}()|\\]/g, "\\$&"))).join("/")}/?$`).test(path));
  const word = p.name.toLowerCase().replace(/s$/, "");
  const names_ = (s: string) => word.length > 3 && s.toLowerCase().includes(word);
  const on = g.agents.filter((a) => a.k.on?.key === p.key);
  const state = stateLine(g, p);
  return [
    { title: p.name.toUpperCase(), room: 900, lines: [
      ...(p.does ? [{ rests: "agent" as const, says: p.does }] : []),
      { rests: "fact", says: `${p.at.length ? `At ${p.at.join(", ")}. ` : ""}${p.code.length ? `Code in ${p.code.slice(0, 6).join(", ")}.` : ""}` },
      ...(p.on.length ? [{ rests: "fact" as const, says: `Leans on ${names(p.on)}.` }] : []),
      ...(up.length ? [{ rests: "fact" as const, says: `${names(up.map((x) => x.key))} ${up.length === 1 ? "leans" : "lean"} on it, so a change here reaches ${up.length === 1 ? "it" : "them"}.` }] : []),
      state ?? { rests: "fact", says: `${STATE_WORDS[stateOf(f)].one}.` },
      ...(f?.here?.files.length ? [{ rests: "fact" as const, says: `Changed and not merged: ${f.here.files.slice(0, 8).join(", ")}` }] : []),
      ...[f?.visits, f?.errors, ...(f?.counts ?? [])].flatMap((n) => (n ? [{ rests: "fact" as const, says: `${n.value.toLocaleString("en-US")} ${n.what} in ${n.days} days, from ${n.from}` }] : [])),
    ] },
    { title: "WHO'S ON IT", room: 800, lines: on.length ? on.map(agentLine) : [{ rests: "fact", says: "No agent has said it's on this." }] },
    { title: "WHAT PEOPLE SAID ABOUT IT", room: 2500, rest: `look at kind "signal"`, lines: g.signals.filter((s) => (s.about ? mine(pathOfPage(s.about)) : names_(s.words || s.says))).map(voice) },
    { title: "WHAT WAS TRIED HERE, AND WHAT CAME OF IT", room: 2500, rest: `look at kind "change"`, lines: g.history.filter((t) => t.about.some(mine) || names_(t.says)).map((t) => done(g, t)) },
    { title: "WHAT AGENTS THINK ABOUT IT", room: 1200, lines: g.thoughts.filter((k) => k.s.about === addressOf(P, "product-part", p.key) || k.s.about === addressOf(P, "whole", p.key) || mine(pathOfPage(k.s.about))).map((k) => ({ rests: rests(k.by), says: `${k.by.name}, ${shortDay(k.day)}: ${plain(k.s.says)}`, at: saidAt(P, k.seq) })) },
  ];
};

export const wholeText = async (c: Ctx, waiting: Draft[], most?: number): Promise<{ name: string; text: string }> => {
  const g = await gather(c);
  return { name: g.name, text: `${wholeWords(await sectionsOf(g, waiting), most)}\n\n${goCloser(c.product)}` };
};

export const wholeKind = (waiting: (c: Ctx) => Promise<Draft[]>): Kind => ({
  id: "whole", one: "The whole product", many: "The whole product", asked: true,
  says: "All an agent should know before it touches the product: what it is, where it's going and why, what matters now, who's on what, what people said, what was tried and what came of it, and what nobody knows. By a part's key, that part.",
  async list(c) {
    const { name, text } = await wholeText(c, await waiting(c));
    return [{ at: addressOf(c.product, "whole", "now"), kind: "whole", name, says: HOW_TO_READ, more: text.split("\n\n") }];
  },
  async get(c, id) {
    if (id === "now") return (await this.list(c))[0] ?? null;
    const g = await gather(c);
    const p = g.pieces.find((x) => x.key === id);
    if (!p) return null;
    return { at: addressOf(c.product, "whole", p.key), kind: "whole", name: p.name, says: HOW_TO_READ, more: wholeWords(partSections(g, p)).split("\n\n") };
  },
});
