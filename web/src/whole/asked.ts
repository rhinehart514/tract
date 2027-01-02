// A short question typed on the picture, answered from what's on it: what's live, changed, failing, who's
// on what, how many came. Null when the picture can't say, so something else gets to. Pure.

import { isOurs, type Piece } from "../../../src/core/picture.ts";
import { stateOf, type Facts, type StateId, type Whole } from "../../../src/core/picturefacts.ts";
import { touchesOf } from "../../../src/core/touches.ts";

export interface OnPicture {
  name: string;
  pieces: readonly Piece[];
  facts: Readonly<Record<string, Facts>>;
  whole: Whole | null;
  agents: readonly { agent: string; title: string; doing: string; part: string | null }[];
}
const ASKS = /^(what|who|which|where|when|how (many|much|is|are)|is|are|did|does|do|has|have|any|show me)\b/i;
export const isQuestion = (text: string): boolean => {
  const t = text.trim();
  return t.endsWith("?") || (ASKS.test(t) && !/^(do|have) (it|this|that|the|a|an)\b/i.test(t));
};
const list = (xs: readonly string[]): string => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1) ?? ""}`);
const n = (v: number): string => v.toLocaleString("en-US");
const verb = (names: readonly string[], one: string, many: string) => (names.length === 1 ? one : many);

export const answerHere = (text: string, p: OnPicture): string | null => {
  const t = text.toLowerCase();
  const { on } = touchesOf(text, p.pieces);
  const names = (s: StateId) => p.pieces.filter((x) => isOurs(x) && stateOf(p.facts[x.key]) === s && (!on.length || on.includes(x))).map((x) => x.name);
  const part = on[0];
  const about = part ? part.name : p.name;
  if (/\b(agents?|claude|codex|working on|who('s| is) on)\b/.test(t)) {
    const its = p.agents.filter((a) => !part || a.part === part.name);
    if (!its.length) return part ? `No agent has said it’s on ${part.name}.` : "No coding agent can be seen on it right now.";
    return `${its.slice(0, 4).map((a) => `${a.agent} ${a.part ? `says it’s on ${a.part}` : "hasn’t said which part it’s on"}${a.doing === "waiting" ? ", and it’s waiting for you" : a.doing === "running" ? ", running" : ""}`).join(". ")}.`;
  }
  if (/\b(visits?|visitors?|traffic|came|come|people (on|see|look)|views?)\b/.test(t)) {
    if (!p.whole?.visits) return "Visits aren’t connected, so Cofork can’t say who came.";
    if (part) {
      const v = p.facts[part.key]?.visits;
      return v ? `${part.name} had ${n(v.value)} ${v.what} in ${v.days} days, from ${v.from}.` : `Nothing was counted for ${part.name}.`;
    }
    const all = p.pieces.flatMap((x) => ((v) => (v ? [{ name: x.name, v }] : []))(p.facts[x.key]?.visits)).sort((a, b) => b.v.value - a.v.value);
    return all.length ? `${list(all.slice(0, 3).map((x) => `${x.name} ${n(x.v.value)}`))} in ${all[0]?.v.days} days, from ${all[0]?.v.from}.` : "Nothing was counted this week.";
  }
  if (/\b(checks?|tests?|ci)\b/.test(t)) {
    const c = p.whole?.checks.is;
    return c === "passed" ? "Checks passed on the last merge." : c === "failed" ? `Checks failed on the last merge${p.whole?.checks.failed.length ? `: ${list(p.whole.checks.failed.slice(0, 3))}` : ""}.` : c === "running" ? "Checks are still running on the last merge." : c === "none" ? "There are no checks on the last merge." : "Cofork can’t read its checks.";
  }
  if (/\b(fail\w*|broken|break\w*|errors?|wrong|crash\w*|bugs?)\b/.test(t)) {
    if (!p.whole?.errors) return "Errors aren’t connected, so Cofork can’t say what’s failing.";
    const bad = names("failing");
    return bad.length ? `${list(bad)} ${verb(bad, "has", "have")} errors.` : `No errors were seen${part ? ` on ${part.name}` : ""}.`;
  }
  if (/\b(chang\w+|being (built|made|worked)|not merged|unmerged|in progress|touched)\b/.test(t)) {
    const c = names("changing");
    return c.length ? `${list(c)} ${verb(c, "is", "are")} changed, not merged.` : `${part ? `${part.name} isn’t` : "Nothing is"} changed here.`;
  }
  if (/\b(live|out|shipped|deployed|released|up)\b/.test(t)) {
    const out = names("out");
    if (out.length) return `${list(out)} ${verb(out, "is", "are")} merged, not live yet.`;
    if (!p.whole?.live) return `Cofork can’t tell if ${about} is live: nothing it can read says so.`;
    return part ? (stateOf(p.facts[part.key]) === "live" ? `${part.name} is live.` : `${part.name} is changed, not merged.`) : `${p.name} is live.`;
  }
  if (part && /\b(lean\w*|depend\w*|uses?|need\w*|affect\w*|break if|stand\w*)\b/.test(t)) {
    const down = part.on.flatMap((k) => p.pieces.find((x) => x.key === k)?.name ?? []);
    const up = p.pieces.filter((x) => x.on.includes(part.key)).map((x) => x.name);
    return `${part.name} leans on ${down.length ? list(down.slice(0, 5)) : "nothing else here"}. ${up.length ? `${list(up.slice(0, 5))} ${verb(up, "leans", "lean")} on it.` : "Nothing leans on it."}`;
  }
  return null;
};
