// What somebody is trying to do decides what they're shown of a business (docs/adr/0060). The words pick
// a way of looking and what has to hold; the model (./operating.ts) gives the answer. A change said in
// words is worked through the same model before anyone makes it, and everything that comes of it is a
// projection and says what it stands on. Plain code: it's there before an agent answers. Pure.

import { addDays, shortDay } from "./dates.ts";
import { asOf, cash, modelOf, movedBetween, openTests, SPAN, settled, type BusinessFacts, type Model, type Num, type Part } from "./operating.ts";
import type { Change } from "./moves.ts";
import { count } from "./numbers.ts";

// ---- what they're after

export const LENSES = ["whole", "money", "ways", "why", "people", "reach", "across", "rules"] as const;
export type Lens = (typeof LENSES)[number];
export interface Asked {
  lens: Lens;
  words: string;
  // For more money: how many times today's, or how much a month.
  times: number | null;
  target: number | null;
  // What mustn't go up while it does.
  keep: ("make" | "get" | "people")[];
  // How many they asked for: "three offers".
  many: number | null;
}
const NUMBER: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const TIMES: [RegExp, number][] = [[/\b(double|twice|2x|x2|two times)\b/, 2], [/\b(triple|3x|x3|three times)\b/, 3], [/\b(quadruple|4x|four times)\b/, 4], [/\b(10x|ten times)\b/, 10]];
// In the order they win when a sentence says more than one: what it's about before what it mentions.
const LOOKS: [Lens, RegExp][] = [
  ["across", /\b((my|our|the) other (business|compan|product|shop)\w*|other (businesses|companies|products|shops) of (mine|ours)|(across|in|to|for) (all|each|every|any) (of )?(my |our |the )?(business|compan|product|shop)\w*|every(where| business)( else)?|all (of )?(my|our) (businesses|companies|products)|replicat\w+|same (thing )?(somewhere|anywhere) else|roll (it|this) out)\b/],
  ["rules", /\b(permission\w*|allowed?|without (asking|me|my)|limits? (on|for) (the )?agents?|what (can|may|do) (the |my )?agents?|agents? (can|may|are allowed|do|touch|change|spend)|who (can|may) (change|spend|send)|authori[sz]\w*|guard ?rails?|in control|out of control|control)\b/],
  ["why", /\b(why|what happened|what changed|what went wrong|stopped (working|selling|bringing)|(isn't|not|no longer|quit|doesn't|don't) (working|selling|converting|work|sell)|went (down|quiet|wrong)|slow(ed|ing)? down|dropp\w+|declin\w+|fell|falling|dried up|worse|since when|diagnos\w+|figure out what)\b/],
  ["ways", /\b(try (out )?(a few |some |several |different |new |two |three |four |five |\d+ )|(different|other|new|two|three|four|five|several|\d+) (offers?|prices?|promises|strateg\w+|approach\w*|versions?|angles?|ways (to|of))|experiments?|a\/b|side by side|compar\w+|versus|vs\.?|which (one|way|offer|price) (is|works|does|wins|sells)|what are (we|you|i) (trying|testing)|being tried|branch\w*|fork\w*|alternatives?)\b/],
  ["people", /\b((another|new|different|other|better|next|more kinds of) (customer |buyer |market |user )?(segments?|audiences?|markets?|niches?|groups?|customers?|buyers?|kinds? of (customers?|buyers?|people))|who (else|buys|are|is|should|would|could|to sell)|who('s| is) (this|it) for|segments?|find (me )?(more |new )?(customers?|buyers?|people|clients?)|(my|our|the) (customers|buyers|people)|where (do|are) (they|people|customers))\b/],
  ["reach", /\b(double|triple|quadruple|grow|growth|scale|more (money|revenue|sales|income|profit)|increase (the |my |our )?(revenue|sales|profit|income|money)|sell more|make more|earn more|get to|reach|hit|\d+x|(two|three|four|ten) times|twice)\b|[$€£]\s?\d[\d,.]*k?\s*(a|per|\/)\s?(month|mo|week|year)/],
  ["money", /\b(money|profit\w*|margins?|costs?|spend\w*|spent|revenue|earn\w*|cash|break ?even|afford|expens\w+|what('s| is) left|economics|budget|paid|payments?|sales)\b/],
];
export const readAsk = (text: string): Asked => {
  const words = text.replace(/\s+/g, " ").trim();
  const t = words.toLowerCase().replace(/[’]/g, "'").replace(/(\d),(\d{3})/g, "$1$2");
  const times = TIMES.find(([r]) => r.test(t))?.[1] ?? null;
  const goal = /[$€£]\s?(\d+(?:\.\d+)?)\s?(k)?\s*(?:a|per|\/|each)?\s?(month|mo\b|week|wk\b|year|yr\b)?/.exec(t);
  const per = goal?.[3] ?? "month";
  const sum = goal ? Number(goal[1]) * (goal[2] ? 1000 : 1) * (/^w/.test(per) ? SPAN / 7 : /^y/.test(per) ? SPAN / 365 : 1) : null;
  // "without spending more on delivery": what comes after is what has to stay where it is.
  const held = /\b(?:without|while (?:keeping|holding)|but (?:not|keep|don't)|keeping|not (?:raising|increasing|spending))\b(.*)$/.exec(t)?.[1] ?? "";
  const keep: Asked["keep"] = [
    ...(/\b(fulfil?ment|deliver\w*|mak(e|ing)|produc\w+|materials?|ingredients?|baking|labou?r|hours|work(ing)? (more|harder|longer)|cost of (goods|sale)|suppl\w+|more of (it|them)|capacity|hiring|staff)\b/.test(held) || /\bcosts?\b/.test(held) ? (["make"] as const) : []),
    ...(/\b(ads?|advertis\w+|marketing|acquisition|cost to get|getting (them|people|customers))\b/.test(held) || (/\b(spending|costs?)\b/.test(held) && !/\b(fulfil?ment|deliver\w*|mak(e|ing)|produc\w+)\b/.test(held)) ? (["get"] as const) : []),
    ...(/\b((more|new|extra|finding|getting) (people|customers|buyers|traffic|visitors)|more leads)\b/.test(held) ? (["people"] as const) : []),
  ];
  const lens = LOOKS.find(([l, r]) => r.test(t) && !(l === "money" && (times || sum)))?.[0] ?? (times || sum ? "reach" : "whole");
  const n = /\b(one|two|three|four|five|six|seven|eight|nine|ten|\d{1,2})\s+(?:\w+\s+){0,2}(?:offers?|prices?|promises|versions?|ways|angles?|approaches|strategies|segments?|audiences?|markets?|groups?)\b/.exec(t)?.[1];
  return { lens, words, times: lens === "reach" ? times : null, target: lens === "reach" && !times ? sum : null, keep, many: n ? (NUMBER[n] ?? Number(n)) : null };
};

// ---- a change, said in words

export interface Tweak {
  part: string;
  // What it's a change to.
  of: "price" | "make" | "people" | "share" | "stop";
  was: number | null;
  now: number;
  says: string;
}
const numIn = (p: Part | undefined, id: string): number | null => p?.nums.find((n) => n.id === id)?.v ?? null;
const UP = /\b(raise|increase|up|higher|more|bump|dearer|add|put .* up)\b/;
const DOWN = /\b(lower|drop|cut|cheaper|reduce|less|fewer|discount|down|off)\b/;
const nice = (n: number): number => (n < 30 ? Math.max(1, Math.round(n)) : Math.max(5, Math.round(n / 5) * 5));
// What's been said, as a number, from what it is now.
const movedTo = (t: string, now: number | null): number | null => {
  const pct = /(\d+(?:\.\d+)?)\s*(?:%|percent\b)/.exec(t);
  const by = /\bby\s+[$€£]?(\d+(?:\.\d+)?)(?!\s*(?:%|percent|\d))/.exec(t);
  const to = /[$€£]\s?(\d+(?:\.\d+)?)|\b(?:to|at|for|is|was|were|of|cost|costs|charge)\s+(\d+(?:\.\d+)?)(?!\s*(?:%|percent|x\b))/.exec(t);
  const times = TIMES.find(([r]) => r.test(t))?.[1];
  const s = DOWN.test(t) ? -1 : 1;
  if (times) return now === null ? null : now * times;
  if (/\b(half|halve)\b/.test(t)) return now === null ? null : now / 2;
  if (pct) return now === null ? null : now * (1 + (s * Number(pct[1])) / 100);
  if (by) return now === null ? null : now + s * Number(by[1]);
  if (to) return Number(to[1] ?? to[2]);
  return now === null || !(UP.test(t) || DOWN.test(t)) ? null : now * (1 + s * 0.15);
};
const named = (m: Model, t: string, kinds: Part["kind"][]): Part | undefined => {
  const plain = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3).map((w) => w.replace(/(ing|ers|er|s)$/, ""));
  const said = new Set(plain(t));
  return m.parts.filter((p) => kinds.includes(p.kind)).map((p) => ({ p, n: plain(p.name).filter((w) => said.has(w)).length })).filter((x) => x.n).sort((a, b) => b.n - a.n)[0]?.p;
};
// `on`: the part that's picked, so "make it 98" has something to be about.
export const readTweak = (text: string, m: Model, on: string | null = null): Tweak | null => {
  const t = text.toLowerCase().replace(/[’]/g, "'").replace(/(\d),(\d{3})/g, "$1$2").trim();
  const u = m.unit;
  const picked = m.parts.find((p) => p.id === on);
  const price = m.money.each.price.v;
  if (/\b(stop|turn off|switch off|drop|kill|without|pause|lose|cut out|get rid of)\b/.test(t)) {
    const p = named(m, t, ["way", "loop"]) ?? (/\b(this|it)\b/.test(t) && (picked?.kind === "way" || picked?.kind === "loop") ? picked : undefined);
    if (p) return { part: p.id, of: "stop", was: null, now: 0, says: `Without “${p.name}”` };
  }
  if (/\b(cost|costs|make (one|it|each|them)|making|bake|produce|deliver\w*|ingredients?|materials?)\b/.test(t) && !/\b(charge|price)\b/.test(t) && (/\b(mak|make|bake|produc|deliver|ingredient|material)/.test(t) || picked?.kind === "make") && !/\bmake it (?:[$€£]?\d+|(?:\d+ ?%|percent) )/.test(t)) {
    const was = m.money.each.make.v;
    const now = movedTo(t, was);
    return now === null || now < 0 ? null : { part: "make", of: "make", was, now: Math.round(now * 100) / 100, says: `Each one costs ${cash(Math.round(now * 100) / 100, u)} to make` };
  }
  if (/\b(pays?|paid|buys?|bought|convert\w*|say yes|share)\b/.test(t) && /(\d+(?:\.\d+)?)\s*(?:%|percent|in (?:10|100)\b|out of)/.test(t) && !/\b(price|charge)\b/.test(t)) {
    const x = /(\d+(?:\.\d+)?)\s*(%|percent|in 100|in 10|out of 100|out of 10)/.exec(t);
    const seller = m.parts.find((p) => p.kind === "loop" && p.nums.some((n) => n.id === "made"));
    if (x && seller) {
      const to = Number(x[1]) * (/10$/.test(x[2] ?? "") && !/100$/.test(x[2] ?? "") ? 10 : 1);
      if (to <= 100) return { part: seller.id, of: "share", was: numIn(seller, "share"), now: to, says: `${to} in 100 pay` };
    }
  }
  if (/\b(pric\w+|charg\w+|cheaper|dearer|expensive|discount|sell (it|them) (for|at))\b/.test(t) || (picked?.kind === "price" && (movedTo(t, price) !== null)) || (/[$€£]\s?\d/.test(t) && /\b(raise|lower|make it|put it|try|ask)\b/.test(t) && !/\b(month|week|year|revenue|sales)\b/.test(t))) {
    const now = movedTo(t, price);
    const round = now === null ? null : /[$€£]\s?\d|\b(to|at|by) \d/.test(t) ? Math.round(now * 100) / 100 : nice(now);
    return round === null || round <= 0 || round === price ? null : { part: "price", of: "price", was: price, now: round, says: `New buyers pay ${cash(round, u)}` };
  }
  if (/\b(people|visitors|customers|buyers|traffic|sign[- ]?ups?|leads|from|scans?)\b/.test(t) && (TIMES.some(([r]) => r.test(t)) || /\b(half|more|fewer|%|percent)\b|%/.test(t))) {
    const way = named(m, t, ["way"]) ?? (picked?.kind === "way" ? picked : undefined);
    const ways = m.parts.filter((p) => p.kind === "way" && p.nums.some((n) => n.id === "made"));
    const was = way ? numIn(way, "came") : ways.reduce((n, p) => n + (numIn(p, "came") ?? 0), 0);
    const flat = /\b(\d+) (?:more|extra) (?:people|visitors|customers|buyers|sign[- ]?ups?|leads|scans?)/.exec(t)?.[1];
    const now = flat ? (was ?? 0) + Number(flat) : movedTo(t, was);
    return now === null || now === was ? null : { part: way?.id ?? ways[0]?.id ?? "offer", of: "people", was, now: Math.round(now), says: `${count(Math.round(now))} people come${way ? ` from “${way.name}”` : ""}, not ${count(was ?? 0)}` };
  }
  return null;
};

export interface Projected {
  tweak: Tweak;
  // Over the same span as the money: as it was, and as it would be.
  was: { in: Num; left: Num; sold: Num };
  now: { in: Num; left: Num; sold: Num };
  // What it stands on, in words, and what would have to be true for it to be worth it.
  says: string;
  rests: string[];
  // Parts it reaches.
  reaches: string[];
}
const isProjected = (n: Num, v: number | null, from: string): Num => ({ ...n, v: v === null ? null : Math.round(v * 100) / 100, is: v === null ? "unknown" : "projected", from });
export const project = (m: Model, t: Tweak): Projected => {
  const e = m.money;
  const inn = e.lines[0]?.num ?? { v: null, unit: m.unit, is: "unknown" as const, from: "" };
  const left = e.lines.find((l) => l.id === "left")?.num ?? inn;
  const get = e.lines.find((l) => l.id === "get")?.num.v ?? 0;
  const make = e.lines.find((l) => l.id === "make")?.num.v ?? null;
  const [sold, price, one] = [e.sold.v ?? 0, e.each.price.v ?? 0, e.each.make.v];
  const u = m.unit;
  // What's paid whatever is sold.
  const fixed = make !== null && one !== null ? make - one * sold : 0;
  let [s, p, c] = [sold, sold ? (inn.v ?? 0) / sold : price, one];
  const rests: string[] = [];
  let says: string;
  const seller = m.parts.find((x) => x.kind === "loop" && x.nums.some((n) => n.id === "made"));
  const of = seller?.nums.find((n) => n.id === "share");
  // Sales of something else here, at a price of its own: a new price on this one leaves them alone.
  const others = t.of === "price" ? m.parts.filter((x) => x.kind === "loop" && x.nums.some((n) => n.id === "asks")) : [];
  const apart = { in: others.reduce((n, x) => n + (numIn(x, "made") ?? 0), 0), sold: others.reduce((n, x) => n + (m.ties.find((k) => k.a === x.id && k.is === "makes")?.n.v ?? 0), 0) };
  if (t.of === "price") {
    s = Math.max(0, sold - apart.sold);
    const was = s ? ((inn.v ?? 0) - apart.in) / s : price;
    p = t.now;
    const margin = (x: number) => x - (one ?? 0);
    // The share of today's buyers who'd have to stay.
    const need = t.now > was ? margin(was) / margin(t.now) : margin(t.now) > 0 ? margin(was) / margin(t.now) : Infinity;
    rests.push("The same number buy. Nobody has been asked this price yet.");
    if (one === null) rests.push("What one costs to make isn't known, so this is only what comes in.");
    says = !s ? `Nobody has bought yet, so there's nothing to hold ${cash(t.now, u)} against.` : margin(t.now) <= 0 ? `At ${cash(t.now, u)} each one costs more to make than it brings in.` : t.now > was ? `It's worth it if ${count(Math.ceil(need * 100))} of every 100 who buy today still would.` : `It's worth it if ${count(Math.ceil(need * 100))} buy for every 100 who do today.`;
  } else if (t.of === "make") {
    c = t.now;
    says = one === null ? `That's ${cash((p || price) - t.now, u)} left from each one.` : `${cash(Math.abs(one - t.now), u)} ${t.now < one ? "more" : "less"} left from each one.`;
    rests.push("What it costs is somebody's number, not one that was counted.");
  } else if (t.of === "people" || t.of === "stop") {
    const way = m.parts.find((x) => x.id === t.part);
    const all = m.parts.filter((x) => x.kind === "way" && x.nums.some((n) => n.id === "made"));
    const made = (x: Part) => numIn(x, "made") ?? 0;
    const total = all.reduce((n, x) => n + made(x), 0);
    // A way in's part of the sales is the part of the money that came from it.
    const part = t.of === "stop" && way?.kind === "loop" ? (inn.v ? made(way) / inn.v : 0) : way && total ? made(way) / total : 1;
    const times = t.of === "stop" ? 0 : t.was ? t.now / t.was : 1;
    s = sold * (1 - part + part * times);
    says = t.of === "stop" ? (part ? `${Math.round(part * 100)} of every 100 in money came through it.` : "No money has come through it yet.") : t.was ? "If whoever else comes buys as often as those who came." : "Nobody has come yet, so nothing says how many would buy.";
    rests.push(t.of === "stop" ? "Whoever came this way wouldn't have found another." : "More people buy at the same rate. The next ones are often harder.");
  } else {
    const was = (t.was ?? 0) / 100;
    s = was ? (sold * t.now) / 100 / was : sold;
    says = of?.v === null || !was ? "Nobody has been through it yet." : `It's ${of?.v ?? 0} in 100 now.`;
    rests.push("As many people get as far as being asked.");
  }
  const limit = m.parts.filter((x) => x.kind === "limit").map((x) => numIn(x, "most")).filter((x): x is number => x !== null).sort((a, b) => a - b)[0];
  if (limit !== undefined && s + apart.sold > limit) {
    s = Math.max(0, limit - apart.sold);
    rests.push(`You can only make ${count(limit)} in ${SPAN} days, so it stops there.`);
  }
  const know = inn.v !== null;
  const came = know ? s * p + apart.in : null;
  const all = s + apart.sold;
  const rest = came === null || c === null ? null : came - get - c * all - fixed;
  const from = "worked out from what's counted here, for something that hasn't happened";
  return {
    tweak: t, says, rests,
    was: { in: inn, left, sold: e.sold },
    now: { in: isProjected(inn, came, from), left: isProjected(left, rest, c === null ? "Say what one costs you to make" : from), sold: isProjected(e.sold, know ? all : null, from) },
    reaches: t.of === "price" ? ["price", ...m.ties.filter((x) => x.a === "price").map((x) => x.b), "money"] : t.of === "make" ? ["make", "money"] : [t.part, ...m.ties.filter((x) => x.a === t.part).map((x) => x.b), "money"],
  };
};

// ---- what it would take

export interface Lever {
  id: "people" | "share" | "price" | "again";
  part: string;
  name: string;
  now: string;
  need: string;
  // False when it can't be enough by itself, or it breaks what has to hold.
  works: boolean;
  why: string;
  rests: string;
}
export const leversFor = (m: Model, a: Pick<Asked, "times" | "target" | "keep">): { says: string; now: number; to: number; levers: Lever[] } | null => {
  const inn = m.money.lines[0]?.num.v ?? null;
  const sold = m.money.sold.v ?? 0;
  // With no amount said, it's what they already said they're aiming for.
  const aim = m.path.aim?.kind === "money" && a.times === null ? m.path.aim.perMonth : null;
  const to = a.target ?? aim ?? (inn === null ? null : inn * (a.times ?? 2));
  if (inn === null || to === null || !inn || !sold) return null;
  const u = m.unit;
  const by = to / inn;
  const each = inn / sold;
  const limit = m.parts.filter((p) => p.kind === "limit").map((p) => ({ p, most: numIn(p, "most") })).filter((x) => x.most !== null).sort((x, y) => (x.most ?? 0) - (y.most ?? 0))[0];
  const more = sold * by;
  const full = limit && more > (limit.most ?? 0) ? `You can make ${count(limit.most ?? 0)} in ${SPAN} days and this needs ${count(more)}.` : "";
  const makes = a.keep.includes("make") ? "More sales means more to make, which you said has to stay where it is." : full;
  const ways = m.parts.filter((p) => p.kind === "way" && p.nums.some((n) => n.id === "made"));
  const came = ways.reduce((n, p) => n + (numIn(p, "came") ?? 0), 0);
  const seller = m.parts.filter((p) => p.kind === "loop" && p.nums.some((n) => n.id === "made")).sort((x, y) => (numIn(y, "made") ?? 0) - (numIn(x, "made") ?? 0))[0];
  const share = numIn(seller, "share");
  const levers: Lever[] = [
    {
      id: "price", part: "price", name: "Charge more", now: cash(each, u), need: cash(each * by, u),
      works: by <= 2, why: by > 2 ? `${count(by)} times the price isn't the same thing any more.` : a.keep.includes("make") ? "Nothing more to make, so it costs no more to deliver." : "No more to make and nobody new to find.",
      rests: "As many still buy. Nobody has been asked it.",
    },
    ...(came ? [{
      id: "people" as const, part: ways.sort((x, y) => (numIn(y, "made") ?? 0) - (numIn(x, "made") ?? 0))[0]?.id ?? "offer", name: "Bring more people", now: count(came), need: count(came * by),
      works: !makes && !a.keep.includes("people") && !a.keep.includes("get"), why: makes || (a.keep.includes("people") || a.keep.includes("get") ? "You said this has to stay where it is." : `${count(came * by - came)} more in ${SPAN} days.`),
      rests: "The next ones buy as often as these did.",
    }] : []),
    ...(seller && share ? [{
      id: "share" as const, part: seller.id, name: "Get more of them to pay", now: `${share} in 100`, need: share * by > 100 ? "More than all of them" : `${count(share * by)} in 100`,
      works: share * by <= 100 && !makes, why: share * by > 100 ? "Even if everyone paid it wouldn't be enough." : makes || `In “${seller.name}”.`,
      rests: "As many people get as far as being asked.",
    }] : []),
    {
      id: "again", part: seller?.id ?? "make", name: "Sell to the same people again", now: `${count(sold)} sales`, need: `${count(more - sold)} more`,
      works: !makes, why: makes || "Nothing here asks buyers to come back unless it's drawn.", rests: "Nobody has counted how many would.",
    },
  ];
  levers.sort((x, y) => Number(y.works) - Number(x.works));
  const ok = levers.filter((l) => l.works);
  return { now: inn, to, levers, says: ok.length ? `${ok.length === 1 ? "One thing" : `${count(ok.length)} things`} could take ${cash(inn, u)} to ${cash(to, u)} ${ok.length === 1 ? "by itself" : "on their own"}${a.keep.length ? " and keep that" : ""}.` : `Nothing alone takes ${cash(inn, u)} to ${cash(to, u)}. It takes two or more together.` };
};

// ---- the view

export interface View {
  lens: Lens;
  words: string;
  // The answer, in one line, and what it stands on.
  says: string;
  because: string[];
  // The parts it's about. Everything else stays where it is, faint.
  about: string[];
  levers: ReturnType<typeof leversFor>;
  moved: (ReturnType<typeof movedBetween> & { from: string; changes: { day: string; says: string }[] }) | null;
  projected: Projected | null;
  many: number | null;
}
// What's ready to press for it, when something is: the same shape a move has.
export interface Offer {
  name: string;
  why: string;
  label: string;
  space: string;
  on: string | null;
  press: { act: string; input: Record<string, unknown> }[];
  change: Change | null;
  // The words a yes is given over, when one is asked for.
  shows: string | null;
}
export interface Viewed {
  view: View;
  offers: Offer[];
  // For a look across businesses: what worked where, and where it could go.
  elsewhere: { space: string; name: string; says: string; has: boolean }[];
}
const some = (xs: (string | undefined)[]): string[] => [...new Set(xs.filter((x): x is string => x !== undefined))];
export const viewOf = (f: BusinessFacts, words: string, o: { on?: string | null; model?: Model } = {}): View => {
  const m = o.model ?? modelOf(f);
  const a = readAsk(words);
  const u = m.unit;
  const of = (...kinds: Part["kind"][]) => m.parts.filter((p) => kinds.includes(p.kind)).map((p) => p.id);
  const base: View = { lens: a.lens, words: a.words, says: m.holds.says, because: m.holds.why, about: [], levers: null, moved: null, projected: null, many: a.many };
  const tweak = a.words && a.lens !== "why" && a.lens !== "across" && a.lens !== "rules" && !(a.lens === "reach" && a.keep.length) ? readTweak(a.words, m, o.on ?? null) : null;
  // "Double the price" changes a part. "Double revenue" says where to get to.
  if (tweak && !(a.lens === "reach" && /\b(revenue|sales|income|profit|money)\b/i.test(a.words) && tweak.of !== "price")) {
    const p = project(m, tweak);
    return { ...base, lens: "whole", says: `${tweak.says}.`, because: [p.says, ...p.rests], about: p.reaches, projected: p };
  }
  switch (a.lens) {
    case "money": {
      const left = m.money.lines.find((l) => l.id === "left");
      const inn = m.money.lines[0];
      return { ...base, says: inn?.num.v === null || !inn ? "No money has been counted yet." : left?.num.v !== null && left ? `${cash(left.num.v ?? 0, u)} left of ${cash(inn.num.v ?? 0, u)}.` : `${cash(inn.num.v ?? 0, u)} came in. What's left isn't known.`, because: left?.num.v === null ? [left.num.from + "."] : left?.num.is === "counted" ? [] : [`What's left rests on ${m.money.each.make.from}.`], about: some(["money", "make", "price", ...m.ties.filter((t) => t.b === "money").map((t) => t.a)]) };
    }
    case "ways": {
      const going = m.tries.filter((t) => t.life === "going");
      const tests = openTests(m);
      const n = going.length + m.races.length + tests.length;
      return { ...base, says: n ? `${count(n)} ${n === 1 ? "other way is" : "other ways are"} being tried beside what runs now.` : "Nothing is being tried beside what runs now.", because: a.many ? [`You asked for ${a.many}. ${Math.max(0, a.many - n) ? `That's ${a.many - n} more to write.` : "They're here."}`] : [], about: some([...going.flatMap((t) => t.changes.map((c) => (c.part === "buyer" ? of("who")[0] : c.part === "price" ? "price" : "offer"))), ...m.races.map((r) => r.part), ...tests.flatMap((t) => m.parts.find((p) => p.tests.includes(t.at))?.id ?? [])]) };
    }
    case "why": {
      const day = addDays(f.today, -SPAN);
      const d = movedBetween(modelOf(asOf(f, day)), m);
      return { ...base, says: d.says, because: d.moved.length ? [d.moved[0]?.says ?? ""] : ["None of people, share or price moved."], about: some(d.moved.map((x) => x.part)), moved: { ...d, from: shortDay(day), changes: f.changes.filter((c) => c.day > day).sort((x, y) => (x.day < y.day ? 1 : -1)).slice(0, 6) } };
    }
    case "people": {
      const ways = m.parts.filter((p) => p.kind === "way").sort((x, y) => (numIn(y, "made") ?? 0) - (numIn(x, "made") ?? 0));
      const best = ways[0];
      const who = m.parts.filter((p) => p.kind === "who" && p.state === "on");
      return { ...base, says: best && (numIn(best, "made") ?? 0) > 0 ? `Most of the money comes from “${best.name}”.` : who.length ? `It's for ${who.map((w) => w.name.charAt(0).toLowerCase() + w.name.slice(1)).join(" and ")}.` : "Nobody has said who it's for.", because: who.length > 1 ? ["Nothing here says which buyer each person is."] : best ? [best.says] : [], about: some([...of("who", "way"), ...m.ties.filter((t) => t.is === "brings").map((t) => t.b)]) };
    }
    case "reach": {
      const l = leversFor(m, a);
      return { ...base, says: l?.says ?? "No sale has been counted, so there's nothing to grow from yet.", because: l ? [] : ["The first payment says what it takes."], about: some((l?.levers ?? []).filter((x) => x.works).map((x) => x.part)), levers: l };
    }
    case "rules": {
      const on = f.loops.filter((l) => l.is === "on");
      const asks = on.filter((l) => l.limits?.asks).length;
      return { ...base, says: !on.length ? "Nothing is on, so agents only draft." : asks === on.length ? "Agents write. Nothing reaches anyone without you." : `${count(on.length - asks)} of ${count(on.length)} go on without showing you first.`, because: [`They may cost ${cash(f.aDay)} a day across everything.`, ...(m.rules.length ? [] : ["You haven't allowed anything to happen without asking."])], about: some(on.map((l) => `loop:${l.id}`)) };
    }
    case "across":
      return { ...base, says: ((best) => (best ? `“${best.l.name}” works best here: ${best.won} of ${best.of}.` : "Nothing here has been through enough people to say it works."))(f.loops.map((l) => ({ l, ...settled(l) })).filter((x) => x.of >= 20 && x.won >= 5).sort((x, y) => y.won / y.of - x.won / x.of)[0]), because: [], about: some(f.loops.map((l) => `loop:${l.id}`)) };
    case "whole":
      return base;
  }
};
