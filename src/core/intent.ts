// Reading what somebody says they're trying to do (docs/specs/business-lab.md). Not one template a task:
// words name concerns, each concern raises questions, and a question is answered by a primitive
// (./intentenv.ts). So a sentence nobody planned for still raises what it can, and says what it couldn't
// read. Plain code, no model, so it's there before anybody answers. Pure.

import { addDays } from "./dates.ts";
import { parseAim } from "./systemaim.ts";

export const QUESTIONS = {
  stuck: "What's holding it back?",
  around: "What happens at the step that matters, and either side of it?",
  would: "What would have to be true?",
  models: "Which way of charging gets there, and when?",
  people: "Who has the problem, why would each fit, and what shows it?",
  asked: "Who has been asked, and what did they say?",
  market: "What could be true about this market, for and against?",
  pages: "Which pages bring people, and which lose them?",
  tried: "What's been tried here, and what came of it?",
  next: "What's worth trying next, and what would each take?",
  happened: "What happened around that day, and what's ruled in or out?",
  change: "What has to change in the product, and which step should it move?",
  outgoing: "What would go out, and to whom?",
  promised: "What was said and promised, what do they need, and what should you ask?",
  where: "Where would the next hour, dollar and agent do most?",
  leaving: "Who stopped coming back, and why?",
  records: "What here already mentions this?",
  routes: "What would it take each business, and which gets there soonest?",
  need: "What do they need, and what should you ask them?",
  who: "Who outside could do this, and is anyone on record already?",
  write: "What would it say, from what's true here?",
  costs: "What is it costing, and what isn't counted?",
} as const;
export type QuestionId = keyof typeof QUESTIONS;

interface Concern {
  id: string;
  // How it's said back.
  is: string;
  // Which concern leads when a sentence has several: the higher.
  leads: number;
  words: RegExp;
  asks: [QuestionId, number][];
}

// Words a person uses, gathered by what they're after. A new one is a word here, never a new screen.
export const CONCERNS: Concern[] = [
  { id: "why", is: "finding out why something changed", leads: 10, words: /\b(why|what happened|what's going on with|what changed|went wrong|broke|broken|fell|fall|falling|drop(ped|ping|s)?(?![\s-]*off)|down\b(?!load)|declin\w+|los(t|ing)|disappear\w*|collapse\w*|tank\w*|crash\w*|spike\w*|jump\w*|dipp?\w*|slump\w*|investigat\w+|diagnos\w+|root cause|where did .* go)\b/g, asks: [["happened", 10], ["around", 6], ["tried", 3], ["pages", 3]] },
  { id: "meeting", is: "getting ready to talk to someone", leads: 9, words: /\b(meet(ing)?|call with|demo (with|to|for)|interview|coffee|lunch with|sit(ting)? down with|talk(ing)? (to|with)|chat with|prep(are)? (for|me)|pitch(ing)? (to|with)|follow(ing)?[ -]up with|catch(ing)? up with|what should i ask)\b/g, asks: [["promised", 10], ["need", 9]] },
  { id: "models", is: "comparing ways to make money", leads: 8, words: /\b(business models?|revenue models?|pricing models?|subscription (vs|or|versus)|(vs|or|versus) (a )?subscription|one[- ]?(off|time) (vs|or|versus)|charg(e|ing) (monthly|once|per|more|less)|ways? to (charge|monetize|make money)|monetis\w+|monetiz\w+|what (should|could|would) (we|i) charge|how (should|could) (we|i) (charge|price)|price (it|this)|pricing)\b/g, asks: [["models", 10], ["would", 7], ["people", 4], ["tried", 2]] },
  { id: "experiments", is: "running tests", leads: 8, words: /\b(experiments?|a\/b|split[- ]?tests?|(growth )?tests?|bets?|things to try|trials?|variants?|hypothes[ie]s to test)\b/g, asks: [["next", 10], ["tried", 8], ["stuck", 6]] },
  { id: "build", is: "changing the product", leads: 7, words: /\b(build(ing)?|ship(ping)?|implement\w*|develop\w*|add(ing)? (a |an |the )?(\w+ )?(feature|page|button|form|flow|tool|option|integration|support|screen)|new feature|feature|redesign\w*|rewrite (the|our) (page|code|app|site)|fix (the|a) (page|bug|form|checkout|button)|code|refactor\w*|make the (site|app|page)|faster|speed( up)?|slow|performance|accessib\w+|mobile|bugs?|errors?|translat\w+|locali[sz]\w+|spanish|french|languages?|dark mode)\b/g, asks: [["change", 10], ["around", 7], ["tried", 4]] },
  { id: "buyers", is: "finding people who'd buy", leads: 6, words: /\b(buyers?|customers? (to|who)|find(ing)? (\d[\d,]* |more |some |new )?(customers?|people|users?|subscribers?|clients?|leads?|buyers?|members?)|get(ting)? (\d[\d,]* |more |our first |my first )?(customers?|users?|subscribers?|clients?|signups?|members?)|leads?|prospects?|who (would|will|might) (pay|buy|want)|who to (email|write|call|contact|talk)|outreach|reach(ing)? out|cold (email|outreach)|first (ten|\d+) (customers|users)|people (who|with) (have|need|want))\b/g, asks: [["people", 10], ["asked", 7], ["outgoing", 4], ["stuck", 2]] },
  { id: "conversion", is: "getting more of the people who arrive to go further", leads: 6, words: /\b(convers\w+|convert\w*|drop[- ]?off|bounc\w+|funnel|sign[- ]?up rate|click[- ]?through|ctr|activation|checkout|more of (them|the (visitors|people))|leav(e|ing) without( \w+ing)?|without (buying|paying|signing ?up)|visitors? (don'?t|aren'?t|not) (buy|pay|sign)|don'?t (buy|pay|sign ?up)|not (buying|paying|signing)|improve|optimi[sz]e|leak\w*)\b/g, asks: [["around", 10], ["pages", 8], ["tried", 7], ["next", 6]] },
  { id: "market", is: "understanding who it's for and what else they could use", leads: 6, words: /\b(market|competitors?|competition|alternatives?|landscape|demand|niche|segments?|audiences?|positioning|who('s| is| are)? (it|this|that|we)( \w+ly)? for|what (do |does )?(people|customers|they|users|audience|my audience) (want|need|pay for|use)s?|what else (do|would|could) (they|people) use|use instead|understand (the|our|my|their)|research|validate|is there (a )?(need|demand))\b/g, asks: [["market", 10], ["people", 6], ["asked", 4], ["pages", 3]] },
  { id: "retention", is: "keeping the people it has", leads: 6, words: /\b(churn\w*|retention|retain\w*|come(s|ing)? back|return(ing)?|cancel\w*|keep (them|people|users|customers)|leav(e|ing)(?! without)|quit\w*|stick\w*)\b/g, asks: [["leaving", 10], ["around", 6], ["asked", 5], ["next", 4]] },
  { id: "budget", is: "deciding where time and money go", leads: 6, words: /\b(budget|spend(ing)?|where (should|do) (i|we) (put|spend|focus|invest)|focus|priorit\w+|which (business|one|product)|my (time|hours)|this weekend|next (hour|dollar)|allocat\w+|portfolio|all (of )?(my|our|the) (businesses|products|companies)|across (the )?(businesses|products|companies)|compare (the |my |our )?(businesses|products|companies)|what (should|do) (i|we) (do|work on))\b/g, asks: [["where", 10], ["stuck", 6], ["tried", 3]] },
  { id: "announce", is: "getting the word out", leads: 5, words: /\b(launch\w*|announc\w+|post(ing)?\b|publish\w*|newsletter|press|journalists?|media|share (it|this)|spread the word|social|linkedin|reddit|product hunt|hacker news|email (blast|list|campaign)|send\w*|draft\w*|write (to|up))\b/g, asks: [["outgoing", 10], ["people", 7], ["pages", 3], ["tried", 2]] },
  { id: "traffic", is: "getting more people to arrive", leads: 4, words: /\b(traffic|visitors?|visits|seo|search (rank\w*|traffic|console)|rank(ing)?|google|impressions?|clicks?|found (in|on)|discover\w*|more (people|eyeballs)|reach|audience growth|grow(th|ing)?)\b/g, asks: [["pages", 10], ["around", 8], ["next", 6], ["tried", 4]] },
  { id: "hire", is: "getting somebody to do part of it", leads: 7, words: /\b(hir(e|ing)|recruit\w*|contractors?|freelancers?|employees?|co-?founder|someone to)\b/g, asks: [["stuck", 10], ["write", 6], ["costs", 4]] },
  { id: "raising", is: "raising money from outside", leads: 7, words: /\b(investors?|investment|raise (money|a round|capital|funding)|fund(ing|raise)\w*|grants?|accelerator|venture|angels?|loan)\b/g, asks: [["write", 10], ["would", 7], ["tried", 4]] },
  { id: "outside", is: "finding someone outside to work with", leads: 7, words: /\b(partner\w*|collaborat\w*|mentors?|advis[eo]rs?|sponsors?|team up|work with)\b/g, asks: [["who", 10], ["records", 8], ["write", 5]] },
  { id: "writing", is: "putting something into words", leads: 7.5, words: /\b(write|writing|report|summari[sz]e|summary|memo|deck|slides?|one[- ]?pager|(investor |weekly |monthly )?update|explain (it|this|to)|document (it|this))\b/g, asks: [["write", 10], ["tried", 5], ["stuck", 4]] },
  { id: "costs", is: "spending less", leads: 7, words: /\b(costs?|expenses?|bills?|cheaper|save money|spending too much|overhead|burn)\b/g, asks: [["costs", 10], ["tried", 3]] },
  { id: "money", is: "making money", leads: 3, words: /([$€£]\s?\d[\d,.]*\s?(k|m)?\b|\b(mrr|arr|revenue|money|income|earn\w*|sales|profit\w*|paid|paying|pay(s|ments?)?|make a living|sustainab\w+)\b)/g, asks: [["would", 10], ["stuck", 7], ["models", 5], ["people", 4], ["next", 3]] },
  { id: "status", is: "seeing how it's doing", leads: 2, words: /\b(how (is|are) .* doing|how'?s .* (doing|going)|status|overview|state of|health|where (do )?(we|things) stand|catch me up|how does .* work|what'?s working)\b/g, asks: [["stuck", 10], ["tried", 6], ["pages", 3]] },
];

export interface Amount {
  kind: "money" | "customers" | "people";
  amount: number;
  perMonth: number;
  says: string;
}
export interface Intent {
  says: string;
  // Concerns it named, the leading one first.
  concerns: { id: string; is: string; on: string[] }[];
  questions: { id: QuestionId; weight: number }[];
  aim: Amount | null;
  // A day it's about (something that happened), and a day it's meant by.
  day: string | null;
  by: string | null;
  // "five experiments".
  count: number | null;
  // Words that carry meaning and named no concern: matched against what's on record, or said as unread.
  rest: string[];
  everyBusiness: boolean;
  // Asked in words that name no concern at all.
  unread: boolean;
  // Money that comes again each month: a one-off sale never counts toward it.
  recurring: boolean;
  // A question about money taken or sales made, which only a counted payment can answer.
  payment: boolean;
  // Asked to do what Cofork never does itself, or to take something back.
  refuses: "act" | "undo" | null;
}

// An order to reach somebody or spend something: Cofork does neither.
const ACTS_OUT = /^(please |can you |could you |will you |go (ahead and )?)?(book|reserve|purchase|buy|pay|charge|refund|phone|text|dm|call|send|email|mail|message|tweet|post|publish)\b(?![- ]up)|\b(send|email|book|text|message|call|buy|post) .*\bfor me\b/i;
// "call with" and "post about" name a thing to get ready or write, not an order to do it.
const NOT_ACTS = /^(call with|post about|email (list|campaign|blast)|message(s)? (to|for) (read|draft)|pay[- ]?wall|buy(ers?)\b|charge (more|less|monthly|once|per))/i;
const UNDOES = /^(please |can you )?(undo|revert|delete|remove|get rid of|clear|cancel|take (that |this |it )?back|put (it |that )?back)\b/i;
const PAYMENT = /\b(paid|paying|pay|pays|made|money|revenue|sales?|sold|bought|buy|earned|income)\b/i;
const ASKING = /\?\s*$|^(did|has|have|is|are|am|was|were|how (much|many)|who|why (did|does|has|is|are)|do(es)? )/i;

const STOP = new Set("buy lose list page waiting people customer customers problem fast hundred thousand cut coverage compare run give gets take takes dollars monthly recurring possible handful set up site app someone without figure out else actually a about after all also am an and any are around as at be because been before being between both but by can could did do does doing done down each few find for from further get gets getting give go going got had has have having help her here hers him his how i if in into is it its just kind know let like look looking make makes me more most my need needs new no nor not now of off on once one only or other our out over own please put really right same see set should show so some something such than that the their them then there these they thing things this those through to too under until up us very want wants was way we week were what when where which while who whom why will with work would you your month year today tomorrow yesterday last next first best fastest credible path place view screen board dashboard workspace room space beside side plan figure start try use using able much many lot bit sure well still even ever never every any ready prepare prepared".split(" "));
export const stem = (w: string): string => w.replace(/'s$/, "").replace(/(ies)$/, "y").replace(/(?<=\w{3})(ing|ers|er|ed|es|s)$/, "");
export const wordsOf = (text: string): string[] => text.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").split(/[^a-z0-9$]+/).filter((w) => w.length > 2 && !STOP.has(w) && !/^\$?\d+[km]?$/.test(w));

const NUMBERS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twenty: 20 };
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const dayIn = (text: string, today: string): string | null => {
  const iso = /\b(20\d\d-\d\d-\d\d)\b/.exec(text)?.[1];
  if (iso) return iso;
  const m = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (\d{1,2})\b/i.exec(text) ?? null;
  const n = /\b(\d{1,2})(?:st|nd|rd|th)? (?:of )?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*/i.exec(text);
  const month = m ? MONTHS.indexOf((m[1] as string).toLowerCase()) : n ? MONTHS.indexOf((n[2] as string).toLowerCase()) : -1;
  if (month >= 0) {
    const day = Number(m ? m[2] : n?.[1]);
    const at = (y: number) => `${y}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const year = Number(today.slice(0, 4));
    return at(year) <= addDays(today, 31) ? at(year) : at(year - 1);
  }
  if (/\byesterday\b/i.test(text)) return addDays(today, -1);
  if (/\blast week\b/i.test(text)) return addDays(today, -7);
  return null;
};
// The day said in "by January 31", the next time it comes round.
export const byIn = (text: string, today: string): string | null => {
  const m = /\bby (.+)$/i.exec(text)?.[1];
  if (!m) return null;
  if (/^(the )?end of (the )?year/i.test(m)) return `${today.slice(0, 4)}-12-31`;
  if (/^next month/i.test(m)) return addDays(today, 30);
  const month = MONTHS.indexOf(m.slice(0, 3).toLowerCase());
  const day = Number(/\b(\d{1,2})\b/.exec(m)?.[1] ?? 0);
  if (month < 0) return dayIn(m, today);
  const y = Number(today.slice(0, 4));
  const at = (year: number) => `${year}-${String(month + 1).padStart(2, "0")}-${String(day || 28).padStart(2, "0")}`;
  return at(y) >= today ? at(y) : at(y + 1);
};

export const readIntent = (text: string, today: string): Intent => {
  const says = text.replace(/\s+/g, " ").trim();
  const low = says.toLowerCase().replace(/[’]/g, "'");
  const by = byIn(low, today);
  const plain = low
    .replace(/(\d[\d,.]*)\s?(k)?\s*(dollars|bucks|usd)\b/g, "$$$1$2")
    .replace(/\ba hundred\b|\bone hundred\b/g, "100")
    .replace(/\ba thousand\b|\bone thousand\b/g, "1000")
    .replace(/(\d+) people who('d| would| will| might)? (buy|pay)/g, "$1 buyers");
  const monthly = /\b(mrr|recurring|monthly|a month|per month)\b|\/ ?mo/.test(plain);
  const aimed = parseAim(monthly && /[$€£]\s?\d/.test(plain) && !/(a|per) month|\/ ?mo/.test(plain) ? `${/[$€£]\s?\d[\d,.]*(\s?[km]\b)?/.exec(plain)?.[0]} a month` : plain, by, today);
  // Said back the same way however it was put.
  const spoken = aimed.kind === "money" ? `$${aimed.perMonth.toLocaleString("en-US")} a month` : `${aimed.amount.toLocaleString("en-US")} ${aimed.kind === "customers" ? "buyers" : "people"}`;
  let aim: Amount | null = aimed.kind === "other" ? null : { kind: aimed.kind, amount: aimed.amount, perMonth: aimed.perMonth, says: spoken };
  const hits = CONCERNS.flatMap((c) => {
    const on = [...low.matchAll(c.words)].map((m) => m[0].trim());
    return on.length ? [{ c, on }] : [];
  });
  // An amount says what it's after even with no other word for it.
  if (aim && !hits.some((h) => h.c.id === "money" || h.c.id === "buyers")) {
    const about = aim.kind === "money" ? "money" : aim.kind === "customers" ? "buyers" : "traffic";
    const c = CONCERNS.find((x) => x.id === about);
    if (c) hits.push({ c, on: [aim.says] });
  }
  // Somebody who names how many buyers is after them first, whatever else the sentence does with them.
  const buying = !!aim && aim.kind !== "money" && aim.amount >= 10;
  const leads = (c: Concern) => (c.id === "buyers" && buying ? 9.5 : c.leads);
  hits.sort((a, b) => leads(b.c) - leads(a.c) || b.on.length - a.on.length);
  // Words already inside a stronger reading aren't read twice: "raise money" is raising, not earning.
  const lead = hits[0]?.on ?? [];
  hits.splice(0, hits.length, ...hits.filter((h, k) => k === 0 || !h.on.every((w) => lead.some((x) => x.includes(w)))));
  // A hundred people somebody is looking to sell to are buyers, not visitors.
  if (aim?.kind === "people" && hits[0]?.c.id === "buyers") aim = { ...aim, kind: "customers", says: `${aim.amount.toLocaleString("en-US")} buyers` };
  // A bare count beside looking for buyers is how many.
  const bare = hits[0]?.c.id === "buyers" && !aim ? Number(/(?<![$\d,.])\b(\d{2,5})\b/.exec(plain)?.[1] ?? 0) : 0;
  if (bare >= 10) aim = { kind: "customers", amount: bare, perMonth: 0, says: `${bare.toLocaleString("en-US")} buyers` };
  const weights = new Map<QuestionId, number>();
  hits.forEach((h, i) => {
    // The leading concern sets the shape; each other one adds only the first thing it asks.
    for (const [q, w] of i === 0 ? h.c.asks : h.c.asks.slice(0, 1)) weights.set(q, Math.max(weights.get(q) ?? 0, i === 0 ? w : Math.round(w * 0.5)) + (weights.has(q) ? 1 : 0));
  });
  // The words that said how many are read too: "10 rat kits" is one thing.
  const counted = aim ? (/\d[\d,]*\s*(?:[a-z-]+\s+){0,2}(?:customers?|subscribers?|kits?|sales?|orders?|buyers?|visitors|people|users|visits|readers)\b/.exec(plain)?.[0] ?? "") : "";
  const used = new Set([...hits.flatMap((h) => h.on.flatMap(wordsOf)), ...wordsOf(counted)].map(stem));
  const rest = [...new Set(wordsOf(low).filter((w) => !used.has(stem(w)) && !MONTHS.includes(w.slice(0, 3))))];
  const n = /\b(\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|twenty)\s+(?:\w+\s+)?(experiments?|tests?|bets?|ideas?|ways?|options?|things?|strateg\w+|variants?)\b/.exec(low)?.[1];
  return {
    says,
    concerns: hits.map((h) => ({ id: h.c.id, is: h.c.is, on: h.on })),
    questions: [...weights].map(([id, weight]) => ({ id, weight })).sort((a, b) => b.weight - a.weight),
    aim,
    day: dayIn(low, today),
    by,
    count: n ? (NUMBERS[n] ?? Number(n)) : null,
    rest,
    everyBusiness: /\b(all (of )?(my|our|the) |across |each |every |both )?(businesses|products|companies)\b|\bportfolio\b|\bwhich (business|one|product)\b|\bbetween (my|our|the)\b/.test(low),
    unread: !hits.length,
    recurring: /\b(mrr|arr|recurring)\b/.test(low),
    payment: ASKING.test(low) && PAYMENT.test(low) && !aim && !/\b(should|would|could)\b/.test(low),
    refuses: UNDOES.test(low) ? "undo" : ACTS_OUT.test(low) && !NOT_ACTS.test(low) ? "act" : null,
  };
};
