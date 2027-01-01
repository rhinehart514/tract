// What kind of thing was typed, so the input can do the right one: answer a question where it is, start
// an agent, or put together somewhere to work. Plain word matching, no model. Pure.

export type Saying = "question" | "agent" | "intent";

// Handing it to somebody else, said as an order.
const AGENT = /^(please )?(have|ask|get|tell) (an? |the )?(agent|claude|codex)\b|^(please )?(research|draft|write|rewrite|scrape|dig into|look into|go (find|get|write|read))\b/i;
// A question with a short answer on record. "Why did it fall" and "how do I" want a place to work.
const ASKS = /^(how (many|much)|what('s| is| are| was| did| does)|who('s| is| are| said| asked)|which|is |are |does |did |do we |do i have|when (did|was))/i;

export const sayingOf = (text: string): Saying => {
  const t = text.trim();
  if (AGENT.test(t)) return "agent";
  if (ASKS.test(t) && !/^what (should|would|could) /i.test(t)) return "question";
  return "intent";
};

export interface Stepish {
  id: string;
  label: string;
  number: { value: number; days: number | null; source: string } | null;
  missing: string | null;
}
// What of a business a short question is answered from.
export interface Answerable {
  name: string;
  steps: Stepish[];
  holds: { says: string };
  earns: { word: string; price: { amount: number; per: string } | null };
}

const WORDS: [RegExp, RegExp][] = [
  [/\b(shown|impressions?|view\w*|seen|saw)\b/i, /shown|found/i],
  [/\b(click\w*|visit\w*|traffic|came)\b/i, /click|visit/i],
  [/\b(sign[- ]?ups?|join\w*|install\w*)\b/i, /sign|join|install/i],
  [/\b(pay\w*|paid|bought|sales?|sold|orders?|customers?|revenue|money)\b/i, /paid|pay|sold/i],
  [/\b(written|emailed|contacted)\b/i, /written/i],
  [/\b(repl\w+|answer\w*)\b/i, /answer|repl/i],
];
const count = (n: number) => Math.round(n).toLocaleString("en-US");
const of = (x: Stepish): string => (x.number ? `${x.label}: ${count(x.number.value)}${x.number.days === null ? " to date" : ` in ${x.number.days} days`}, from ${x.number.source}.` : `${x.label}: not measured. ${x.missing ?? ""}`.trim());

// A short answer from the business's own steps. Null when the record has no plain one.
export const answerOf = (text: string, s: Answerable): { says: string; more: string[] } | null => {
  const t = text.toLowerCase();
  if (/\b(holding|stuck|constraint|bottleneck|wrong|broken|problem)\b/.test(t)) return { says: s.holds.says, more: [] };
  if (/\b(charge|price|cost(s)? (a|to)|earn|make money)\b/.test(t)) {
    const p = s.earns.price;
    return { says: p ? `${s.name} charges $${count(p.amount)}${p.per === "once" ? " once" : ` a ${p.per}`}.` : `No price is set for ${s.name}.`, more: [s.earns.word] };
  }
  const want = WORDS.find(([said]) => said.test(t));
  if (!want) return null;
  const hit = s.steps.filter((x) => want[1].test(x.label));
  if (!hit.length) return null;
  const [first, ...rest] = hit.sort((a, b) => Number(Boolean(b.number)) - Number(Boolean(a.number)));
  return { says: of(first as Stepish), more: rest.slice(0, 2).map(of) };
};
