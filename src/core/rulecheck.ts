// Strategy rules as deterministic checks. Every rule that applies to a piece of copy's
// channel and audience becomes a hard check; "note" rules guide agents only.

import type { Architecture, Check, ChannelId, StrategyRule } from "./types.ts";

// `audience`: the group (or groups) the copy is for, by subject id.
export const rulesFor = (rules: StrategyRule[], channel: ChannelId, audience: string | string[]): StrategyRule[] => {
  const groups = new Set((Array.isArray(audience) ? audience : [audience]).map((a) => `audience:${a}`));
  return rules.filter((r) => r.scope === "global" || r.scope === `channel:${channel}` || groups.has(r.scope));
};

// The audience a piece of copy is for, by subject id: the subject its card shows when that card is a
// value card of one (subject:<id>). "default" otherwise.
export const audienceOf = (board: Pick<Architecture, "nodes">, card: string | null | undefined): string => {
  const node = card ? board.nodes.find((n) => n.id === card) : undefined;
  return node?.value?.startsWith("subject:") ? node.value.slice(8) : "default";
};

const words = (t: string): number => (t.match(/\S+/g) ?? []).length;
// Items are bullet lines, or sentences when there are no bullets.
const items = (t: string): number => {
  const bullets = t.split("\n").filter((l) => /^\s*[-*•]\s+/.test(l)).length;
  return bullets || (t.match(/[.!?](\s|$)/g) ?? []).length;
};

export const ruleChecks = (rules: StrategyRule[], channel: ChannelId, audience: string | string[], text: string): Check[] =>
  rulesFor(rules, channel, audience)
    .filter((r) => r.kind !== "note")
    .map((r): Check => {
      if (r.kind === "avoid") {
        const hit = text.toLowerCase().includes(r.value.toLowerCase());
        return { id: `rule:${r.id}`, label: `Avoid "${r.value}"`, value: hit ? "found" : "clean", ok: !hit, hint: "A rule you set.", hard: true };
      }
      if (r.kind === "replace") {
        // "old -> new": a swap you made by hand once, kept so drafts make it too.
        const [from = "", to = ""] = r.value.split(" -> ");
        const hit = Boolean(from.trim()) && text.toLowerCase().includes(from.trim().toLowerCase());
        return { id: `rule:${r.id}`, label: `Say "${to.trim()}", not "${from.trim()}"`, value: hit ? "found" : "clean", ok: !hit, hint: "A swap you made by hand, kept as a rule.", hard: true };
      }
      const limit = Number(r.value);
      const n = r.kind === "max_words" ? words(text) : items(text);
      return { id: `rule:${r.id}`, label: r.kind === "max_words" ? "Word budget" : "Item budget", value: `${n}/${limit}`, ok: n <= limit, hint: "A rule you set.", hard: true };
    });
