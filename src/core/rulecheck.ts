// Strategy rules as deterministic checks. Every rule that applies to a piece of copy's
// channel and audience becomes a hard check; "note" rules guide agents only.

import type { Architecture, Check, ChannelId, StrategyRule } from "./types.ts";

// `audience`: the group (or groups) the copy is for, by subject id.
export const rulesFor = (rules: StrategyRule[], channel: ChannelId, audience: string | string[]): StrategyRule[] => {
  const groups = new Set((Array.isArray(audience) ? audience : [audience]).map((a) => `audience:${a}`));
  return rules.filter((r) => r.scope === "global" || r.scope === `channel:${channel}` || groups.has(r.scope));
};

// The audience a piece of copy is for, by subject id: its card's own audience, the card's subject when
// it's an audience card, else the subject of the one audience card linked straight to it. A card from
// before subjects counts as its own id. "default" only when none is.
export const audienceOf = (board: Pick<Architecture, "nodes" | "edges">, card: string | null | undefined): string => {
  const node = card ? board.nodes.find((n) => n.id === card) : undefined;
  if (!node) return "default";
  if (node.audience?.trim()) return node.audience.trim();
  if (node.kind === "audience") return node.subject ?? node.id;
  const linked = board.edges.flatMap((e) => (e.from === node.id ? [e.to] : e.to === node.id ? [e.from] : []));
  const group = board.nodes.find((n) => n.kind === "audience" && linked.includes(n.id));
  return group ? (group.subject ?? group.id) : "default";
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
