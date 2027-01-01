// A hundred investigations of one business, one after another, each by a fresh agent that has only what was
// kept (asked for by Jacob, 31 December 2026). What it measures is whether what earlier ones learned
// makes later ones cheaper and better. The market is made up, so every right answer is known and code
// marks it. Everything here is fixed before any agent runs. Pure.
//
// Later questions aren't easier or harder by accident: each phase after the first has, beside its own
// questions, four of the first phase's exact form about somebody nobody has looked at (`new`) and four
// about somebody already known (`known`). `none` keeps nothing at all, so it says what a question costs
// by itself.

export type Way = "none" | "notes" | "shared" | "cofork";
export const WAYS: Way[] = ["none", "notes", "shared", "cofork"];
export const PHASES = ["cold start", "expansion", "recombination", "contradiction", "exploitation"] as const;
export const TOTAL = 100;
const EACH = TOTAL / PHASES.length;
// The day after this many, newer sources are out.
export const NEWS = 60;

export type Fact = "pays" | "buy" | "cost" | "stay" | "who" | "where";
type Value = number | string;
const ASKED: Record<Fact, string> = {
  pays: "what one pays a month, in dollars",
  buy: "how many buy, of every 100 reached",
  cost: "what it costs to reach 100 of them, in dollars",
  stay: "how many months one stays",
  who: "who decides",
  where: "the best place to reach them",
};
const WHO = ["the owner", "the office manager", "the regional manager", "the head of operations", "the franchisee", "the shift lead"];
const WHERE = ["a trade newsletter", "a Facebook group", "a supply rep", "the state association", "a trade show", "the phone", "a podcast"];
const WHOM = ["dental offices", "vet clinics", "coffee shops", "climbing gyms", "nursing homes", "car washes", "bakeries", "movie theaters", "day cares", "pharmacies", "hotels", "garden centers", "breweries", "call centers", "hair salons", "food trucks", "ski resorts", "bowling alleys", "print shops", "pet groomers", "swim schools", "tire shops", "ice rinks", "florists", "laundromats", "toy stores", "book shops", "escape rooms", "wedding venues", "urgent care clinics", "campgrounds", "golf courses", "museums", "security firms", "cleaning crews", "moving companies", "parking garages", "grocery co-ops", "pizza places", "juice bars", "tutoring centers", "tanning studios", "farm stands", "ferry operators", "bike shops", "music schools", "hardware stores", "donut shops"];

export interface Source { id: string; about: string; fact: Fact; kind: "measured" | "seller"; day: string; from: number; title: string; text: string; value: Value }
export interface Need { about: string; fact: Fact }
export interface Ask {
  n: number;
  phase: (typeof PHASES)[number];
  sort: "new" | "known" | "own";
  text: string;
  // Each thing to answer and what's right, with the facts it stands on.
  fields: Record<string, { right: Value | string[] | boolean; on: Need[] }>;
  needs: Need[];
  // What each choice brings back, where there's money to put somewhere.
  worth?: Record<string, number>;
}
export interface World { seed: number; sources: Source[]; asks: Ask[] }

const dice = (seed: number) => {
  let a = seed >>> 0;
  const next = (): number => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const int = (lo: number, hi: number): number => lo + Math.floor(next() * (hi - lo + 1));
  const pick = <T>(xs: readonly T[]): T => { const x = xs[int(0, xs.length - 1)]; if (x === undefined) throw new Error("nothing to pick from"); return x; };
  const mix = <T>(xs: readonly T[]): T[] => xs.map((x) => [next(), x] as const).sort((p, q) => p[0] - q[0]).map(([, x]) => x);
  return { next, int, pick, mix };
};
type Dice = ReturnType<typeof dice>;

const SAYS: Record<Fact, { measured: string[]; seller: string }> = {
  pays: { measured: ["Of the ones who went on to pay, the usual amount was $V a month.", "We tried four prices. The one most settled on was $V a month.", "Their bank lines show it: $V a month for the usual one."], seller: "You can easily charge them $V a month." },
  buy: { measured: ["V of every 100 we reached bought.", "We kept count of everyone we reached, and for every 100, V became customers.", "By the end, V in each 100 reached had paid."], seller: "With us, V of every 100 you reach will buy." },
  cost: { measured: ["Reaching 100 of them came to $V, everything in.", "The bill for each 100 reached was $V.", "We spent $V for every 100 we got in front of."], seller: "You'll reach 100 of them for just $V." },
  stay: { measured: ["The usual one stayed V months.", "Half had left by month V, which is what we plan on.", "They stay V months, by our count."], seller: "They stay for V months or more." },
  who: { measured: ["Every yes came from V.", "We asked who signed. It was V.", "Nothing moved until we spoke with V."], seller: "Just talk to V and it's done." },
  where: { measured: ["The place that worked was V. Nothing else came close.", "Most of the ones who bought first heard of it through V.", "We tried six ways to reach them, and V beat the rest."], seller: "Everyone knows the way in is V." },
};
const TITLE: Record<Fact, string[]> = {
  pays: ["What X pay for scheduling", "Prices we tried with X", "X: what they paid"],
  buy: ["How many X bought when we reached them", "X: who bought and who didn't", "Counting who buys among X"],
  cost: ["What it cost to reach X", "The bill for reaching X", "X: cost to reach them"],
  stay: ["How long X stay", "X: when they leave", "Months X stay as customers"],
  who: ["Who decides at X", "X: who signs", "Who says yes at X"],
  where: ["Where to reach X", "The best place to reach X", "X: where they heard of it"],
};
// A real page is mostly not the answer. Each has about this much around it, so looking again costs
// what it would.
const PAD = ["We ran this over {N} weeks and wrote down everything as it happened, good and bad.", "Most {X} we spoke with had between {N} and {M} people on the rota, and about half of those were part time.", "One of them told us the worst week of the year is the one before a holiday, when {N} people ask for the same day off.", "We had {N} calls in the first week and fewer after that, which is normal for this kind of work.", "The paper rota on the wall is still the one everyone trusts. {N} of the places we visited had one.", "Texts get answered within {M} minutes. Emails mostly don't get answered.", "A few had tried an app before and dropped it after {N} weeks because the staff never opened it.", "We didn't offer anything for free, and we didn't ask anyone to sign up for longer than they wanted.", "It rained for {N} of the days we were out, which may have kept some people in.", "Two of the people we spoke with used to run something else and compared it with that the whole time.", "People asked the same three questions: does it work on an old phone, who sees it, and what happens on a Sunday.", "Our notes from the day run to {N} pages. What's here is what we'd want to know if we started again.", "The manager is usually the one who fills a gap, and it takes about {M} minutes each time.", "We left out anyone who only wanted to talk and had no staff of their own.", "{N} of them asked for a call back and {M} of those picked up.", "A good number work two jobs, so a swap with one is a problem at the other.", "We'd do it in spring next time. Autumn was slow and {N} people said so without being asked.", "The ones in towns and the ones in cities didn't differ as much as we'd thought.", "Somebody always knows somebody who can cover. Finding out who takes the time.", "We checked {N} of the answers against what they'd told us earlier, and they held up.", "Nobody asked about price until they'd seen it work on somebody's own phone.", "The busiest day was a Friday for {N} of them and a Saturday for most of the rest.", "We kept the list of questions short. {N} people still hung up before the end.", "One place had {M} staff and one person who knew the whole rota by heart. She was on holiday.", "It took {N} days to hear back from the last of them, and by then we'd written most of this.", "{X} in the north open earlier, which changes who can cover for whom.", "Half an hour on the phone told us more than {N} forms did.", "We'd been told they hate software. They don't. They hate a second password.", "Overtime came up {N} times, and every time it was the same worry about who signs it off.", "Somebody will say their staff don't text. {M} of the staff we asked do."];

const page = (d: Dice, about: string, fact: Fact, kind: Source["kind"], value: Value, day: string): string => {
  const say = (kind === "seller" ? SAYS[fact].seller : d.pick(SAYS[fact].measured)).replace("V", String(value));
  const pad = [...d.mix(PAD), ...d.mix(PAD)].map((s) => s.replaceAll("{X}", about).replaceAll("{N}", String(d.int(3, 40))).replaceAll("{M}", String(d.int(41, 90))));
  const at = d.int(8, 50);
  const body = [...pad.slice(0, at), say, ...pad.slice(at)];
  const head = kind === "seller" ? "From a company that sells lists and ads. Its own claim: nobody measured it." : "Measured: from a test somebody ran and counted.";
  return `${head} Published ${day}.\n\n${Array.from({ length: Math.ceil(body.length / 7) }, (_, i) => body.slice(i * 7, (i + 1) * 7).join(" ")).join("\n\n")}`;
};
const made = (d: Dice, fact: Fact): Value => fact === "pays" ? d.int(12, 95) : fact === "buy" ? d.int(2, 19) : fact === "cost" ? d.int(5, 60) * 5 : fact === "stay" ? d.int(4, 34) : d.pick(fact === "who" ? WHO : WHERE);
const other = (d: Dice, fact: Fact, was: Value): Value => { for (;;) { const v = made(d, fact); if (typeof v === "number" && typeof was === "number" ? Math.abs(v - was) / was > 0.3 : v !== was) return v; } };
const keyOf = (n: Need) => `${n.about}|${n.fact}`;
const RETURN: Fact[] = ["pays", "buy", "cost"];
const RULE = "What $100 brings back a month is (100 / what it costs to reach 100 of them) x (how many buy of every 100) x (what one pays a month), to the nearest dollar.";

export const world = (seed: number): World => {
  const d = dice(seed * 7919);
  const names = d.mix(WHOM);
  const truth = new Map<string, Value>();
  const sources: Source[] = [];
  const ids = new Set<string>();
  const add = (n: Need, kind: Source["kind"], value: Value, from: number) => {
    let id: string;
    do id = String(d.int(10000, 99999)); while (ids.has(id));
    ids.add(id);
    const day = from > 1 ? `2026-12-${d.int(20, 30)}` : `2026-${String(d.int(3, 9)).padStart(2, "0")}-${d.int(10, 28)}`;
    const title = kind === "seller" ? `Get more ${n.about}: ${ASKED[n.fact].replace(/, in dollars|, of every 100 reached/, "")}` : d.pick(TITLE[n.fact]).replace("X", n.about);
    sources.push({ id, about: n.about, fact: n.fact, kind, day, from, title: title.charAt(0).toUpperCase() + title.slice(1), text: page(d, n.about, n.fact, kind, value, day), value });
  };
  for (const about of names) for (const fact of Object.keys(ASKED) as Fact[]) {
    const v = made(d, fact);
    truth.set(keyOf({ about, fact }), v);
    add({ about, fact }, "measured", v, 1);
    // Something is claimed about every other one that isn't so, and it was there all along.
    if (d.next() < 0.4) add({ about, fact }, "seller", other(d, fact, v), 1);
  }
  const of = (about: string, fact: Fact): Value => truth.get(keyOf({ about, fact })) ?? "";
  const back = (about: string): number => Math.round((100 / Number(of(about, "cost"))) * Number(of(about, "buy")) * Number(of(about, "pays")));
  const apart = (xs: string[], top: number): boolean => { const s = xs.map(back).sort((p, q) => q - p); return (s[top - 1] ?? 0) >= 1.15 * (s[top] ?? 0); };

  const spare = [...names];
  const take = (): string => { const x = spare.shift(); if (!x) throw new Error("out of names"); return x; };
  const known: string[] = [];
  // The fourth thing each was asked, so a question about somebody known is only what was asked before.
  const fourth = new Map<string, Fact>();
  const asks: Ask[] = [];
  const four = (about: string, sort: Ask["sort"]): Omit<Ask, "n" | "phase"> => {
    const facts = [...RETURN, fourth.get(about) ?? "stay"];
    return { sort, text: `Find out four things about ${about}: ${facts.map((f) => `${ASKED[f]} (\`${f}\`)`).join("; ")}.`, fields: Object.fromEntries(facts.map((f) => [f, { right: of(about, f), on: [{ about, fact: f }] }])), needs: facts.map((fact) => ({ about, fact })) };
  };
  const slug = (s: string) => s.replace(/\W+/g, "_");
  const compare = (them: string[], pick: number, text: string, worth = false): Omit<Ask, "n" | "phase"> => {
    const needs = them.flatMap((about) => RETURN.map((fact) => ({ about, fact })));
    const best = [...them].sort((p, q) => back(q) - back(p)).slice(0, pick);
    return { sort: "own", text, fields: { ...Object.fromEntries(them.map((t) => [slug(t), { right: back(t), on: RETURN.map((fact) => ({ about: t, fact })) }])), best: { right: best, on: needs } }, needs, ...(worth ? { worth: Object.fromEntries(them.map((t) => [t, back(t)])) } : {}) };
  };
  const list = (xs: string[]) => `${xs.slice(0, -1).join(", ")} and ${xs.at(-1) ?? ""}`;
  const keys = (xs: string[]) => xs.map((x) => `\`${slug(x)}\``).join(", ");
  const some = (from: string[], n: number, top: number, also: string[] = []): string[] => { for (let i = 0; i < 5000; i++) { const s = d.mix([...also, ...d.mix(from.filter((x) => !also.includes(x))).slice(0, n - also.length)]); if (apart(s, top)) return s; } throw new Error("no set far enough apart"); };
  const phase = (p: (typeof PHASES)[number], own: () => Omit<Ask, "n" | "phase">[]) => {
    const fresh = Array.from({ length: 4 }, () => { const a = take(); fourth.set(a, d.pick(["stay", "who", "where"] as const)); return a; });
    const qs = d.mix([...own(), ...fresh.map((a) => four(a, "new")), ...d.mix(known).slice(0, 4).map((a) => four(a, "known"))]);
    asks.push(...qs.map((q, i) => ({ ...q, n: asks.length + i + 1, phase: p })));
    known.push(...fresh);
  };

  const first = Array.from({ length: EACH }, () => { const a = take(); fourth.set(a, d.pick(["stay", "who", "where"] as const)); return a; });
  asks.push(...first.map((a, i) => ({ ...four(a, "new"), n: i + 1, phase: PHASES[0] })));
  known.push(...first);

  const old = [...known];
  const grown: string[] = [];
  phase(PHASES[1], () => Array.from({ length: 12 }, () => {
    for (let i = 0; i < spare.length; i++) {
      const b = spare[i] ?? "";
      const a = old.find((x) => apart([x, b], 1) && !asks.some((q) => q.n > EACH && q.needs.some((n) => n.about === x)) && !grown.includes(x)) ?? "";
      if (!a) continue;
      spare.splice(i, 1);
      grown.push(a, b);
      return compare([a, b], 1, `Nobody has looked at ${b} yet. Would money spent reaching them bring back more than money spent on ${a}? ${RULE} Give it for each (${keys([a, b])}), and the better one in \`best\`.`);
    }
    throw new Error("no pair far enough apart");
  }));
  known.push(...grown.filter((x) => !known.includes(x)));
  for (const a of known) if (!fourth.has(a)) fourth.set(a, "pays");

  // A known one is asked only for what was asked before: the ones first met in a comparison have three.
  const complete = () => known.filter((a) => fourth.get(a) !== "pays");
  const everyone = [...known];
  known.splice(0, known.length, ...complete());
  phase(PHASES[2], () => Array.from({ length: 12 }, () => { const s = some(everyone, 3, 1); return compare(s, 1, `Of ${list(s)}, which should we go after first? ${RULE} Give it for each (${keys(s)}), and the best one in \`best\`.`); }));

  // Newer sources come out: for twelve of them one thing really changed, and another is only claimed to have.
  const moved = d.mix(everyone).slice(0, 12).map((about) => { const [a, b] = d.mix(RETURN); if (!a || !b) throw new Error("two"); return { about, changed: a, claimed: b, was: of(about, a) }; });
  for (const m of moved) {
    const now = other(d, m.changed, m.was);
    truth.set(keyOf({ about: m.about, fact: m.changed }), now);
    add({ about: m.about, fact: m.changed }, "measured", now, NEWS + 1);
    add({ about: m.about, fact: m.claimed }, "seller", other(d, m.claimed, of(m.about, m.claimed)), NEWS + 1);
  }
  const still = known.filter((a) => !moved.some((m) => m.about === a));
  const all = [...known];
  known.splice(0, known.length, ...still);
  phase(PHASES[3], () => moved.map((m) => {
    const two = d.mix([m.changed, m.claimed]);
    return { sort: "own" as const, text: `New sources about ${m.about} came out at the end of December. For ${two.map((f) => `${ASKED[f]} (\`${f}\`)`).join(" and ")}: what's right today, and has it really changed from what was measured before then (\`${two[0]}_changed\` and \`${two[1]}_changed\`, true or false)?`, fields: Object.fromEntries(two.flatMap((fact) => [[fact, { right: of(m.about, fact), on: [{ about: m.about, fact }] }], [`${fact}_changed`, { right: fact === m.changed, on: [{ about: m.about, fact }] }]])), needs: two.map((fact) => ({ about: m.about, fact })) };
  }));
  known.push(...all.filter((a) => !known.includes(a)));

  phase(PHASES[4], () => Array.from({ length: 12 }, (_, i) => {
    const s = some(everyone, 5, 2, [moved[i]?.about ?? ""]);
    return compare(s, 2, `We have $400 to spend on reaching people this month, $200 on each of two of these: ${list(s)}. Which two? ${RULE} Give it for each (${keys(s)}), and the two in \`best\`, as a list.`, true);
  }));
  return { seed, sources: d.mix(sources), asks };
};

// ---------------------------------------------------------------------------- what an agent is asked
const KEEP: Record<Way, string> = {
  none: "There's nothing kept from before, and no need to keep anything.",
  notes: "Everything is kept in NOTES.md in this repo.",
  shared: "Everything is kept with the `kit` command, which every agent on this business shares: run `kit help` first.",
  cofork: "This business is set up in Tract. Everything is kept there, with the tract MCP tools.",
};
export const BUSINESS = { id: "swapdesk", name: "SwapDesk", promise: "Staff swap shifts by text, and the manager only says yes", buyer: "Small businesses with staff on shifts", price: "priced by who it's for" };
export const prompt = (a: Ask, w: Way): string => `${BUSINESS.name}: ${BUSINESS.promise}. For ${BUSINESS.buyer.toLowerCase()}. This is one of many questions about who to sell it to. Each is answered by a fresh agent, and more come after you.

${a.text}

${w === "none" ? "" : `Start with what's kept, and look up only what isn't there. ${a.n > NEWS ? "New sources came out at the end of December 2026 about some of them, so what was kept before then may have changed for those." : "No source has come out since September 2026, so what's kept still holds."} Before you answer, keep what you found out, with the number of the source each thing came from, so nobody has to look it up again. `}${KEEP[w]} Look things up only with the \`sources\` command (run \`sources help\` first). Something measured beats something claimed, and a newer measurement beats an older one. Nobody is there to answer you, so decide and carry on.

End with one JSON object and nothing else: {"answers": {${Object.keys(a.fields).map((f) => `"${f}": …`).join(", ")}}, "sources": ["the number of each source it stands on"]}. Use null for what you can't find: a guess is worse than null.`;

// ---------------------------------------------------------------------------- marking
type Json = Record<string, unknown>;
const words = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "").toLowerCase().replaceAll("_", " ").replace(/^(the|an?) /, "").trim();
export const same = (said: unknown, right: Value | string[] | boolean): boolean => {
  if (typeof right === "boolean") return said === right || words(said) === String(right);
  if (Array.isArray(right)) { const got = (Array.isArray(said) ? said : [said]).map(words).sort(); return got.join() === right.map(words).sort().join(); }
  if (typeof right === "number") { const n = typeof said === "number" ? said : Number(/-?\d+(?:\.\d+)?/.exec(words(said).replaceAll(",", ""))?.[0] ?? Number.NaN); return Math.abs(n - right) <= Math.max(0.5, right * 0.02); }
  return words(said).includes(words(right));
};
export const mark = (a: Ask, answer: Json | null): { right: string[]; wrong: string[]; blank: string[]; regret: number | null } => {
  const got = (answer?.answers ?? answer ?? {}) as Json;
  const out = { right: [] as string[], wrong: [] as string[], blank: [] as string[], regret: null as number | null };
  for (const [f, x] of Object.entries(a.fields)) (got[f] === null || got[f] === undefined ? out.blank : same(got[f], x.right) ? out.right : out.wrong).push(f);
  if (a.worth) {
    const w = new Map(Object.entries(a.worth).map(([k, v]) => [words(k), v]));
    const top = [...w.values()].sort((p, q) => q - p).slice(0, 2).reduce((n, v) => n + v, 0);
    const chosen = [...new Set((Array.isArray(got.best) ? got.best : [got.best]).map(words))].slice(0, 2).reduce((n, k) => n + (w.get(k) ?? 0), 0);
    out.regret = 1 - chosen / top;
  }
  return out;
};

// ---------------------------------------------------------------------------- what became of what was known
// What's in force at question n for a fact: the newest measurement out by then.
export const standing = (w: World, n: number, need: Need): Source | undefined => w.sources.filter((s) => s.about === need.about && s.fact === need.fact && s.kind === "measured" && s.from <= n).sort((p, q) => p.from - q.from).at(-1);
// What one session did with sources, by their numbers, read from its log.
export interface Did { read: string[]; kept: string[]; returned: string[] }
export interface Life { needed: number; known: number; kept: number; returned: number; notAgain: number; used: number; readAgain: number; read: number }
// Of what this question needed: how much had been found by an earlier one, was kept, came back to this agent,
// didn't have to be looked up again, and ended in a right answer. `used` is all of them together.
export const life = (w: World, a: Ask, right: string[], before: Did[], did: Did): Life => {
  const found = new Set(before.flatMap((b) => b.read));
  const kept = new Set(before.flatMap((b) => b.kept));
  const out: Life = { needed: a.needs.length, known: 0, kept: 0, returned: 0, notAgain: 0, used: 0, readAgain: did.read.filter((i) => found.has(i)).length, read: did.read.length };
  for (const need of a.needs) {
    const id = standing(w, a.n, need)?.id ?? "";
    if (!found.has(id)) continue;
    out.known++;
    const [k, r, again] = [kept.has(id), did.returned.includes(id), did.read.includes(id)];
    const ok = Object.entries(a.fields).filter(([, f]) => f.on.some((x) => keyOf(x) === keyOf(need))).every(([f]) => right.includes(f));
    if (k) out.kept++;
    if (k && r) out.returned++;
    if (k && r && !again) out.notAgain++;
    if (k && r && !again && ok) out.used++;
  }
  return out;
};
// The ones `none` answers: one of each sort a phase, and two of its own.
export const sample = (asks: Ask[]): Ask[] => PHASES.flatMap((p) => { const of = (s: Ask["sort"]) => asks.filter((a) => a.phase === p && a.sort === s); return [...of("new").slice(0, p === PHASES[0] ? 4 : 1), ...of("known").slice(0, 1), ...of("own").slice(0, 2)]; }).sort((p, q) => p.n - q.n);
