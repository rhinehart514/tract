// Every check copy must pass, in one place: the channel's hard limits, the
// claims it uses, the strategy rules that apply, then soft craft advice.
// Pure, so the canvas shows the same verdict while you type that the server
// enforces at staging.

import { CHANNEL_DEFS, type CopyText } from "./channels.ts";
import { claimsUsed, mayContradict, renderCitations, sharesWords, writtenOnly, unbackedFigures, unknownCitations, unknownNames } from "./claimtext.ts";
import type { Architecture, Check, Claim, ChannelId, ClaimUse, Offer, StrategyRule } from "./types.ts";

// The audience a piece of copy is for: its card's own audience, the card itself when it's an
// audience, else the one audience card linked straight to it. "default" only when none is.
export const audienceOf = (board: Pick<Architecture, "nodes" | "edges">, card: string | null | undefined): string => {
  const node = card ? board.nodes.find((n) => n.id === card) : undefined;
  if (!node) return "default";
  if (node.audience?.trim()) return node.audience.trim();
  if (node.kind === "audience") return node.id;
  const linked = board.edges.flatMap((e) => [e.from, e.to].filter((end) => end !== node.id && [e.from, e.to].includes(node.id)));
  return board.nodes.find((n) => n.kind === "audience" && linked.includes(n.id))?.id ?? "default";
};

const words = (t: string): number => (t.match(/\S+/g) ?? []).length;
// Items are bullet lines, or sentences when there are no bullets.
const items = (t: string): number => t.split("\n").filter((l) => /^\s*[-*•]\s+/.test(l)).length || (t.match(/[.!?](\s|$)/g) ?? []).length;
const has = (text: string, phrase: string): boolean => Boolean(phrase.trim()) && text.toLowerCase().includes(phrase.trim().toLowerCase());

// One strategy rule as a hard check, or null for a note (notes guide agents only).
const ruleCheck = (r: StrategyRule, text: string): Check | null => {
  const hard = (label: string, value: string, ok: boolean, hint = "A rule you set."): Check => ({ id: `rule:${r.id}`, label, value, ok, hint, hard: true });
  switch (r.kind) {
    case "note":
      return null;
    case "avoid": {
      const hit = text.toLowerCase().includes(r.value.toLowerCase());
      return hard(`Avoid "${r.value}"`, hit ? "found" : "clean", !hit);
    }
    case "replace": {
      // "old -> new": a swap you made by hand once, kept so drafts make it too.
      const [from = "", to = ""] = r.value.split(" -> ");
      return hard(`Say "${to.trim()}", not "${from.trim()}"`, has(text, from) ? "found" : "clean", !has(text, from), "A swap you made by hand, kept as a rule.");
    }
    case "max_words":
      return hard("Word budget", `${words(text)}/${Number(r.value)}`, words(text) <= Number(r.value));
    case "max_items":
      return hard("Item budget", `${items(text)}/${Number(r.value)}`, items(text) <= Number(r.value));
  }
};

// Every rule scoped to the copy's channel or audience (or to everything) applies.
const ruleChecks = (rules: StrategyRule[], channel: ChannelId, audience: string, text: string): Check[] =>
  rules.flatMap((r) => {
    const c = [`channel:${channel}`, `audience:${audience}`, "global"].includes(r.scope) ? ruleCheck(r, text) : null;
    return c ? [c] : [];
  });

export interface CheckContext {
  channel: ChannelId;
  audience: string;
  claims: Claim[];
  rules: StrategyRule[];
  // What the signals said: figures quoted from a buyer are facts about them, not claims.
  evidence: string[];
  firstTouch: boolean;
  // Everything the product already says about itself: its name, promise, offer. Names
  // outside this, the claims and the evidence get flagged for a person to check.
  known?: string[];
  // What buyers said, word for word (quotes pinned to cards). Copy that uses none of it is guessing.
  buyerWords?: string[];
}

// What the product already says about itself, so its names and numbers count as known.
export const knownOf = (o: Pick<Offer, "name" | "primaryPromise" | "offer" | "pillars" | "audiences" | "bet">): string[] => [o.name, o.primaryPromise, o.offer, ...o.pillars, ...o.audiences.map((a) => a.who), o.bet?.says ?? "", o.bet?.test?.pass ?? ""];

export interface Verdict {
  checks: Check[];
  claims: ClaimUse[];
  // Hard checks that fail: staging is blocked until fixed or overridden.
  blocking: Check[];
}

const n = (xs: unknown[], none = "none"): string => (xs.length ? String(xs.length) : none);

type Row = [id: string, label: string, value: string, ok: boolean, hint: string, hard?: boolean];

// The facts a text uses: confirmed, said in other words, only in docs, or contradicted.
const factRows = (uses: ClaimUse[], rendered: string, ctx: CheckContext): Row[] => {
  const said = (us: ClaimUse[], join: string) => us.map((u) => `“${ctx.claims.find((c) => c.id === u.claimId)?.text ?? u.claimId}”`).join(join);
  const unverified = uses.filter((u) => u.status !== "verified");
  const reworded = uses.filter((u) => u.how === "paraphrased" && u.status === "verified");
  // A fact only your README or docs state is a promise, not something the code shows.
  const onPaper = uses.filter((u) => ctx.claims.some((c) => c.id === u.claimId && writtenOnly(c)));
  const against = mayContradict(rendered, ctx.claims, ctx.known?.slice(0, 1) ?? []);
  const confirmed = unverified.length ? `${unverified.length} not confirmed` : `${n(uses, "none")}${uses.length ? " confirmed" : " used"}`;
  return [
    ["claims_verified", "Facts confirmed", confirmed, !unverified.length, unverified.length ? `Confirm or cut: ${said(unverified, ", ")}.` : "", true],
    ["claims_reworded", "Facts in other words", n(reworded), !reworded.length, `Make sure it still says only what's true. The fact says ${said(reworded, " and ")}.`],
    ["facts_on_paper", "Facts only your docs state", n(onPaper), !onPaper.length, `No code shows ${said(onPaper, " or ")}. Saying it before people can use it costs you their trust.`],
    ["claims_contradict", "Might contradict a fact", n(against), !against.length, `${against.map((x) => `“${x.sentence}” but your fact says “${x.claim.text}”`).join(" Also ")}. Words can't tell for sure: read it, or check it with Claude.`],
  ];
};

// The numbers and names in a text, and whether it uses the buyers' own words. Your own offer and
// bet (the price you charge) back a number as well as a fact does.
const wordRows = (text: string, rendered: string, to: string, ctx: CheckContext): { buyer: Row[]; rest: Row[] } => {
  const backing = [...ctx.claims.map((c) => c.text), ...ctx.evidence, ...(ctx.known ?? [])];
  const unbacked = [...unbackedFigures(rendered, backing), ...unknownCitations(text, ctx.claims).map((u) => `{${u}}`)];
  const names = unknownNames(rendered, [...backing, to]);
  const theirs = (ctx.buyerWords ?? []).filter((q) => q.trim());
  const usesTheirs = theirs.length === 0 || sharesWords(rendered, theirs);
  const buyer: Row[] = theirs.length ? [["buyer_words", "In your buyers' words", usesTheirs ? "yes" : "none of them", usesTheirs, `Your buyers said things like “${theirs[0]?.slice(0, 120) ?? ""}”.`]] : [];
  return {
    buyer,
    rest: [
      ["names_known", "Names you can stand behind", names.join(", ") || "all", !names.length, "These names appear in no fact of yours. Make sure each is true, or add it as a fact first."],
      ["claims_backed", "Numbers backed", unbacked.join(", ") || "all", !unbacked.length, "Every number needs a fact or your offer behind it. Add it as a fact first, or cut it.", true],
    ],
  };
};

export const checkCopy = (t: CopyText, ctx: CheckContext): Verdict => {
  const ch = CHANNEL_DEFS[ctx.channel];
  // Lengths and craft are judged on the words people will read.
  const shown: CopyText = { ...t, subject: renderCitations(t.subject, ctx.claims), title: renderCitations(t.title, ctx.claims), body: renderCitations(t.body, ctx.claims) };
  const joined = (c: CopyText) => [c.title, c.subject, c.body].filter(Boolean).join("\n");
  const rendered = joined(shown);
  const uses = claimsUsed(joined(t), ctx.claims);
  const words = wordRows(joined(t), rendered, t.to, ctx);
  // The buyers' words come first, then the facts, then the names and numbers. A note has none.
  const rows: Row[] = ch.id === "note" ? [] : [...words.buyer, ...factRows(uses, rendered, ctx), ...words.rest];
  const claimChecks = rows.map(([id, label, value, ok, hint, hard = false]): Check => ({ id, label, value, ok, hint, hard }));
  const checks = [...ch.limits(shown), ...claimChecks, ...ruleChecks(ctx.rules, ctx.channel, ctx.audience, rendered), ...ch.craft(shown, ctx.firstTouch)];
  return { checks, claims: uses, blocking: checks.filter((c) => c.hard && !c.ok) };
};
