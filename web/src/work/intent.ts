// What somebody typed into the one input, as the things it could mean, best first. Nothing here does
// anything: it says what would be done. Pure, so how it reads a sentence is held by tests.

import type { Shows } from "../../../src/core/workspace.ts";
import { splitterOf } from "../../../src/core/brought.ts";
import { doIn, type Do, type Here } from "./here.ts";

export const VERB_IDS = ["explore", "compare", "fork", "simulate", "execute", "watch", "verify", "reuse", "transform"] as const;
export type VerbId = (typeof VERB_IDS)[number];
export const VERBS: Record<VerbId, { label: string; key: string; then: string }> = {
  explore: { label: "Explore", key: "e", then: "Looks for what's next to it" },
  compare: { label: "Compare", key: "c", then: "Side by side" },
  fork: { label: "Fork", key: "d", then: "A different way, beside this one" },
  simulate: { label: "Simulate", key: "s", then: "Numbers to play with" },
  execute: { label: "Execute", key: "x", then: "Gets it ready to go out" },
  watch: { label: "Watch", key: "w", then: "Keeps an eye on it" },
  verify: { label: "Verify", key: "y", then: "Checks it from scratch" },
  reuse: { label: "Use elsewhere", key: "r", then: "In another business" },
  transform: { label: "Turn into", key: "t", then: "Something else, keeping this" },
};

export const KINDS: { shows: Shows; label: string; words: RegExp }[] = [
  { shows: "canvas", label: "Ideas laid out", words: /\b(canvas|board|ideas?|map of ideas)\b/ },
  { shows: "compare", label: "Comparison", words: /\b(comparison|table|side by side|matrix)\b/ },
  { shows: "model", label: "Numbers to play with", words: /\b(model|numbers|calculator|sim(ulation)?|spreadsheet)\b/ },
  { shows: "document", label: "Page of notes", words: /\b(note|notes|doc|document|page|write[- ]?up|text)\b/ },
  { shows: "list", label: "List", words: /\b(list|waiting)\b/ },
  { shows: "run", label: "Agents at work", words: /\b(agents?|runs?|work in progress)\b/ },
  { shows: "preview", label: "Preview", words: /\b(preview|site|landing page)\b/ },
  { shows: "proof", label: "What backs it", words: /\b(proof|evidence)\b/ },
  { shows: "made", label: "Something interactive", words: /\b(app|tool|interactive|widget|game|quiz)\b/ },
];
export const kindIn = (words: string): Shows | null => KINDS.find((k) => k.words.test(words.toLowerCase()))?.shows ?? null;

// Each way of saying a verb. What's left after it is the words that go with it.
const SAID: [VerbId, RegExp][] = [
  ["compare", /^(compare( these| them| those| the two| this| it)?( with| to| against)?|(put|line|show|lay)( these| them| those)?( up| out)? side[- ]by[- ]side|side[- ]by[- ]side|which( one)?( of (these|them|those|the two))? is (the )?(better|best|stronger|cheaper)( one)?|which (should (i|we) (pick|choose)|one wins)|weigh (these|them)( up)?|(these|them) head[- ]to[- ]head|versus|vs\.?)\b/],
  ["transform", /^(turn (this|these|it|them|that)? ?into|make (this|these|it|them|that) (into )?(a|an)\b|convert( this| it| these)? (in)?to|transform( this| it)? (in)?to|transform|(show|rewrite) (this|it) as( a| an)?|as (a|an)(?= (table|doc|document|list|board|canvas|model)))\b/],
  ["explore", /^(explore|look (for|around)( more)?( ideas| options)?|find (me )?(more |other |new )?(ideas|options|angles|ways|alternatives)|what else( is there| could (we|i) (do|try))?|brainstorm|branch out|(give me|show me) (more|other) (ideas|options|angles|ways))\b/],
  ["fork", /^(fork( this| it)?|try (a|another|this) (different )?(way|approach|version|take)|try (it )?differently|(a )?different (way|approach|take)|another (way|version|take)( of this)?|duplicate( this| it)?|make a copy( of (this|it))?|copy this)\b/],
  ["simulate", /^(simulate( this| it)?|what (if|happens if|would happen if)|model (this|it|out)|(run|play with|crunch) the numbers|how much (would|could) (this|it|we) (make|earn)|would (this|it) (pay|make money))\b/],
  ["watch", /^(watch( this| it| for)?|monitor( this| it)?|keep (an eye|tabs|watch) on( this| it)?|tell me (if|when)|let me know (if|when)|alert me (if|when)|track( this| it)?|follow( this| it))\b/],
  ["verify", /^(verify( this| it| that)?|(double[- ])?check( this| it| that)?( is (true|right))?|fact[- ]?check( this| it)?|is (this|it|that) (really )?(true|right|correct)|prove (this|it|that)( wrong)?|does (this|it) hold( up)?|challenge (this|it))\b/],
  ["execute", /^(execute( this| it)?|(go and |just )?do (it|this|that)|make (it|this) (real|happen|live)|get (it|this) ready|ship (it|this)|launch (it|this)?|put (it|this) out|go live( with (this|it))?)\b/],
  ["reuse", /^(reuse( this| it)?|use (this|it)( (in|for|with|at|on)\b| elsewhere| somewhere else)|use elsewhere|bring (this|it) (to|into|over to)|copy (this|it) (to|into)|apply (this|it) to|do (this|the same) (for|in|at))\b/],
];
const tail = (s: string) => s.replace(/^[\s,:;.\-–]+/, "").replace(/^(and|but|so)\s+/i, "").replace(/[?.!\s]+$/, "");

export interface Verbed {
  verb: VerbId;
  words: string;
  to?: Shows;
}
export const verbIn = (text: string): Verbed | null => {
  const said = text.trim();
  const low = said.toLowerCase().replace(/^(please |can you |could you |now )+/, "");
  const skip = said.length - low.length;
  for (const [verb, how] of SAID) {
    const m = how.exec(low);
    if (!m) continue;
    let words = tail(said.slice(skip + m[0].length));
    if (verb === "transform") {
      const to = kindIn(words);
      // "a table that shows who pays" is a table, and the rest is what it should do.
      if (to) words = tail(words.replace(/^(a|an|the)?\s*(comparison( table)?|table|matrix|document|doc|write[- ]?up|list|board|canvas|model|calculator|proof|preview|app|tool|page of notes|interactive( thing)?)\b/i, ""));
      return { verb, words, ...(to ? { to } : {}) };
    }
    // What if and tell me when are the question itself.
    if ((verb === "simulate" && /^what/.test(low)) || (verb === "watch" && /^(tell|let|alert)/.test(low))) words = tail(said.slice(skip));
    return { verb, words };
  }
  return null;
};

export type Choice =
  // Done here and now, by Cofork itself.
  | Do
  | { is: "agent"; words: string }
  | { is: "verb"; verb: VerbId; words: string; to?: Shows }
  | { is: "add"; shows: Shows }
  | { is: "workspace"; name: string; goal: string }
  | { is: "go"; words: string }
  | { is: "act"; id: string; label: string }
  | { is: "command"; id: string; label: string }
  // ---- what was pasted
  | { is: "preview"; url: string }
  | { is: "bring"; url: string }
  | { is: "note"; text: string }
  // Taken apart into rows, replies or sections to work with.
  | { is: "open"; url: string }
  | { is: "open"; text: string };

export interface Command {
  id: string;
  label: string;
}
export interface Context {
  // How many things are picked.
  picked: number;
  // Acts Cofork has: anything else isn't offered.
  acts: { id: string; label: string }[];
  commands: Command[];
  // What's on screen, for what can be done to it at once.
  here?: Here;
}

const URL_ONLY = /^(https?:\/\/|www\.)\S+$/i;
const REPO = /^(https?:\/\/github\.com\/[^/\s]+\/[^/\s]+|git@github\.com:\S+)\/?$/i;
const title = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const workspaceIn = (text: string): { name: string; goal: string } | null => {
  const m = /^(?:(?:make|start|create|open|add)\s+)?(?:(?:a|an)\s+)?(?:new\s+)?workspace(?:\s+(?:for|about|on|to|called|named))?[\s:]+(.+)$/i.exec(text.trim());
  const rest = m?.[1]?.trim();
  if (!rest) return null;
  const name = title(rest.replace(/[.!?]+$/, ""));
  return { name: name.length > 80 ? `${name.slice(0, 77).trimEnd()}…` : name, goal: name.length > 80 ? title(rest) : "" };
};
const addIn = (low: string): Shows | null => {
  const m = /^(?:add|new|insert|put up|show me|give me|make|create)\s+(?:(?:a|an|the)\s+)?(?:new\s+)?(.{2,40})$/.exec(low);
  return m?.[1] ? kindIn(m[1]) : null;
};
const has = (label: string, low: string) => low.split(/\s+/).every((w) => label.toLowerCase().includes(w));

export const read = (text: string, c: Context): Choice[] => {
  const said = text.trim();
  if (!said) return [];
  // What can simply be done comes first, whatever else it could mean.
  const now = c.here ? doIn(said, c.here) : [];
  const low = said.toLowerCase();
  if (said.startsWith("/")) {
    const q = low.slice(1).trim();
    const all: Choice[] = [
      ...VERB_IDS.filter((v) => c.acts.some((a) => a.id === v)).map((v): Choice => ({ is: "verb", verb: v, words: "" })),
      ...KINDS.map((k): Choice => ({ is: "add", shows: k.shows })),
      ...c.commands.map((x): Choice => ({ is: "command", id: x.id, label: x.label })),
      ...c.acts.filter((a) => !(VERB_IDS as readonly string[]).includes(a.id)).map((a): Choice => ({ is: "act", id: a.id, label: a.label })),
    ];
    return q ? all.filter((x) => has(labelOf(x), q)) : all;
  }
  const agent: Choice = { is: "agent", words: said };
  const opens = c.acts.some((a) => a.id === "import");
  if (REPO.test(said)) return [...(opens && said.startsWith("http") ? [{ is: "open" as const, url: said }] : []), { is: "bring", url: said }, agent];
  if (URL_ONLY.test(said)) {
    const url = /^www\./i.test(said) ? `https://${said}` : said;
    return [...(opens ? [{ is: "open" as const, url }] : []), { is: "preview", url }, { is: "bring", url }, agent];
  }
  // Pasted words: several lines, or far more than anybody types as a command.
  if (said.includes("\n") || said.length > 400) {
    const note: Choice = { is: "note", text: said };
    if (!opens) return [note, agent];
    const rows: Choice = { is: "open", text: said };
    return splitterOf(said) || /^[[{|]/.test(said) ? [rows, note, agent] : [note, rows, agent];
  }
  const out: Choice[] = [];
  const space = workspaceIn(said);
  if (space) out.push({ is: "workspace", ...space });
  const shows = addIn(low);
  if (shows) out.push({ is: "add", shows });
  const v = verbIn(said);
  if (v && c.acts.some((a) => a.id === v.verb)) out.push({ is: "verb", ...v });
  const go = /^(?:go to|open|find|jump to)\s+(.+)$/i.exec(said)?.[1];
  if (go) out.push({ is: "go", words: go });
  const short = said.length < 40;
  const named = short ? [...c.commands.filter((x) => has(x.label, low)).map((x): Choice => ({ is: "command", id: x.id, label: x.label })), ...c.acts.filter((a) => !(VERB_IDS as readonly string[]).includes(a.id) && has(a.label, low)).slice(0, 3).map((a): Choice => ({ is: "act", id: a.id, label: a.label }))] : [];
  // A command said plainly leads; anything else is for an agent, as said, with the near ones under it.
  if (now.length || out.length) return [...now, ...(now.some((d) => d.undo) ? [] : out), agent, ...named];
  return [agent, ...named, ...(short && !go ? [{ is: "go" as const, words: said }] : [])];
};

export const labelOf = (c: Choice): string =>
  c.is === "do" ? c.says
  : c.is === "agent" ? "Hand to an agent"
  : c.is === "verb" ? `${VERBS[c.verb].label}${c.to ? ` ${KINDS.find((k) => k.shows === c.to)?.label.toLowerCase() ?? ""}` : ""}`
  : c.is === "add" ? `Add ${KINDS.find((k) => k.shows === c.shows)?.label.toLowerCase() ?? c.shows}`
  : c.is === "workspace" ? `New workspace: ${c.name}`
  : c.is === "go" ? "Go to"
  : c.is === "open" ? ("url" in c ? "Open it here" : "Open it as rows")
  : c.is === "preview" ? "Add as a preview"
  : c.is === "bring" ? "Bring it in as a business"
  : c.is === "note" ? "Add as a note"
  : c.label;
