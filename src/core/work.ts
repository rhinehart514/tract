// How buyers work (docs/adr/0031): one job a group of buyers does, step by step, and who matters in it.
// Agents learn it as they go. Every detail keeps everything it has heard, with how each was heard, and the
// best supported version leads; so a guess gives way to a page, and a page to someone who does the work,
// without anyone settling it by hand. On top sits the agent's own view of where to enter, which says when
// it was written on less than is known now.
//
// Pure: no Node imports (docs/adr/0017). No people in here (docs/adr/0011): roles, never names.

import { oneLine } from "./text.ts";

// How a detail was heard, weakest last. `did`: someone who does the work, about a real time. `usually`:
// someone in the business, about how it normally goes. `told`: the person whose product this is, from what they
// know of the trade. `written`: a page. `guess`: the agent's own idea.
export const HOW = ["did", "usually", "told", "written", "guess"] as const;
export type How = (typeof HOW)[number];
// Whose page it is. A seller's page is never a buyer's word, even when it quotes one.
export const PAGES = ["rule", "press", "job-post", "other", "seller"] as const;
export type PageBy = (typeof PAGES)[number];

export interface Heard {
  how: How;
  by?: PageBy;
  // The start of the evidence record's hash: the words themselves stay on this machine. A hash, not the
  // record's id, because a teammate's store numbers its records its own way.
  ev?: string;
  // A public page, for `written`.
  url?: string;
  on: string;
  // The agent that heard it.
  agent: string;
}

export interface Version {
  says: string;
  from: Heard[];
}
// One detail: the version that leads, and what else was heard.
export interface Detail extends Version {
  also?: Version[];
}

export const FIELDS = ["does", "who", "with", "wrong", "often"] as const;
export type Field = (typeof FIELDS)[number];
export const FIELD_WORD: Record<Field, string> = { does: "what happens", who: "who does it", with: "what they use", wrong: "what goes wrong", often: "how often" };

export const PARTS = ["does", "pays", "can-stop", "vouches", "supplies", "sends-work"] as const;
export type Part = (typeof PARTS)[number];
export const PART_WORD: Record<Part, string> = { does: "does the work", pays: "pays", "can-stop": "can stop it", vouches: "vouches", supplies: "supplies them", "sends-work": "sends them work" };

export type WorkStep = { id: string } & Partial<Record<Field, Detail>>;
export interface WorkRole {
  id: string;
  name: string;
  // A partner or other subject this role is, when it's an organisation Cofork already knows.
  subject?: string;
  parts: Partial<Record<Part, { from: Heard[] }>>;
}

// The agent's opinion of where to enter. An opinion is welcome: it says what it rests on and what would
// change it, and each new one keeps what the last one said and what was learned in between.
export interface View {
  enter: string;
  says: string;
  why: string;
  // What would prove it wrong.
  unless: string;
  on: string;
  by: string;
  // How much had been heard when it was written.
  heard: number;
}
export interface PastView extends View {
  // Why the next view replaced it.
  learned: string;
}

export interface Work {
  id: string;
  // The group of buyers, by subject id.
  buyers: string;
  job: string;
  steps: WorkStep[];
  roles: WorkRole[];
  view?: View;
  views?: PastView[];
  // Branches that enter at a step: how a view meets real people.
  tries?: { id: string; step: string }[];
}

// ---------------------------------------------------------------- how well a detail is known

const RANK: Record<How, number> = { did: 5, usually: 4, told: 3, written: 2, guess: 0 };
const rankOf = (h: Heard): number => (h.how === "written" && h.by === "seller" ? 1 : RANK[h.how]);
const best = (from: Heard[]): number => Math.max(0, ...from.map(rankOf));
const heardFrom = (h: Heard): string => h.ev ?? h.url ?? "";
// Different places it was heard at its strongest: the same record twice is one.
const places = (from: Heard[]): number => new Set(from.filter((h) => rankOf(h) === best(from)).map((h) => heardFrom(h) || `${h.agent} ${h.on}`)).size;
const latest = (from: Heard[]): string => from.map((h) => h.on).sort().at(-1) ?? "";

const HOW_KNOWN = ["guess", "seller", "written", "told", "usually", "did"] as const;
export type Known = (typeof HOW_KNOWN)[number] | "unknown";
export const knownOf = (d: { from: Heard[] } | undefined): Known => (d ? (HOW_KNOWN[best(d.from)] ?? "guess") : "unknown");
// First hand: from someone in the business, not a page and not a guess.
export const firstHand = (k: Known): boolean => k === "did" || k === "usually";

export const knownWords = (d: { from: Heard[] } | undefined): string => {
  const k = knownOf(d);
  const n = d ? places(d.from) : 0;
  if (k === "did") return `${n} ${n === 1 ? "account" : "accounts"} of a real time`;
  if (k === "usually") return `${n} ${n === 1 ? "person's" : "people's"} account of how it goes`;
  if (k === "told") return "the product's owner says so";
  if (k === "written") return n === 1 ? "one page says so" : `${n} pages say so`;
  if (k === "seller") return "only a seller says so";
  return k === "guess" ? "a guess" : "not known";
};

// Two versions heard first hand: people in the business who don't agree. That's worth asking about, never
// something to average.
export const splitOf = (d: Detail | undefined): Version | null => (d && firstHand(knownOf(d)) ? (d.also?.find((v) => firstHand(knownOf(v))) ?? null) : null);

// ---------------------------------------------------------------- hearing something

const same = (a: string, b: string): boolean => oneLine(a).toLowerCase().replace(/[.!]+$/, "") === oneLine(b).toLowerCase().replace(/[.!]+$/, "");
export const addHeard = (from: Heard[], h: Heard): Heard[] => {
  // The same place again, heard as strongly or less so, adds nothing: repeating a source isn't more evidence.
  const at = from.findIndex((x) => heardFrom(x) === heardFrom(h) && (heardFrom(h) !== "" || x.how === h.how));
  if (at < 0) return [...from, h];
  return rankOf(h) > rankOf(from[at] as Heard) ? from.map((x, i) => (i === at ? h : x)) : from;
};

// Add what was heard to a detail. The same words back the version that says them; other words are another
// version. Then the best supported one leads: by how it was heard, then in how many places, then the newest.
// Guesses go once anything better is known.
export const hear = (d: Detail | undefined, says: string, h: Heard): Detail => {
  const words = oneLine(says);
  // A new guess replaces an old one: only one is worth keeping.
  const kept = d ? [{ says: d.says, from: d.from }, ...(d.also ?? [])].filter((v) => h.how !== "guess" || best(v.from) > 0 || same(v.says, words)) : [];
  const versions: Version[] = kept.map((v) => ({ ...v }));
  const hit = versions.find((v) => same(v.says, words));
  if (hit) hit.from = addHeard(hit.from, h);
  // One source says one thing: when its reading is corrected, its old one goes with it.
  const source = heardFrom(h);
  const rest = versions.flatMap((v) => {
    if (v === hit || !source) return [v];
    const from = v.from.filter((x) => heardFrom(x) !== source);
    return from.length ? [{ ...v, from }] : [];
  });
  const all = hit ? rest : [...rest, { says: words, from: [h] }];
  const order = [...all].sort((a, b) => best(b.from) - best(a.from) || places(b.from) - places(a.from) || latest(b.from).localeCompare(latest(a.from)));
  const [lead, ...others] = order as [Version, ...Version[]];
  const also = others.filter((v) => best(v.from) > 0);
  return { says: lead.says, from: lead.from, ...(also.length ? { also } : {}) };
};

// ---------------------------------------------------------------- what to find out next

export interface Gap {
  // The step or role it's about, by id; "" is the whole job.
  about: string;
  field: Field | Part;
  // What's missing, in words.
  says: string;
  why: string;
}

// What's worth finding out, most useful first: where the view enters, then its neighbours, then who pays and
// who can stop it, then the rest. Within a step, what goes wrong and how often decide whether it's worth
// entering, so they come first.
const ASK_ORDER: readonly Field[] = ["wrong", "often", "who", "with", "does"];
export const gapsOf = (w: Pick<Work, "steps" | "roles" | "view">): Gap[] => {
  const at = w.view ? w.steps.findIndex((s) => s.id === w.view?.enter) : -1;
  const far = (i: number): number => (at < 0 ? 2 : Math.min(2, Math.abs(i - at)));
  const out: { gap: Gap; order: number }[] = [];
  w.steps.forEach((s, i) => {
    ASK_ORDER.forEach((field, f) => {
      const d = s[field];
      const split = splitOf(d);
      if (firstHand(knownOf(d)) && !split) return;
      const why = far(i) === 0 ? "The view enters here" : far(i) === 1 && at >= 0 ? "Next to where the view enters" : "Part of the job";
      const says = split ? `${FIELD_WORD[field]}: heard two ways (“${d?.says}” or “${split.says}”)` : `${FIELD_WORD[field]}: ${knownWords(d)}`;
      out.push({ gap: { about: s.id, field, says, why }, order: far(i) * 100 + (split ? 0 : 10) + f });
    });
  });
  for (const part of ["pays", "can-stop"] as const) {
    const held = w.roles.filter((r) => r.parts[part]);
    if (held.some((r) => firstHand(knownOf(r.parts[part])))) continue;
    const r = held[0];
    out.push({ gap: { about: r?.id ?? "", field: part, says: r ? `${r.name} ${PART_WORD[part]}: ${knownWords(r.parts[part])}` : `who ${PART_WORD[part]}: not known`, why: "Decides who has to say yes" }, order: 50 + (part === "pays" ? 0 : 1) });
  }
  return out.sort((a, b) => a.order - b.order).map((x) => x.gap);
};

// ---------------------------------------------------------------- the whole job, as read

// Everything heard, once per source and detail: what a view is measured against.
export const heardCount = (w: Pick<Work, "steps" | "roles">): number =>
  [...w.steps.flatMap((s) => FIELDS.flatMap((f) => (s[f] ? [s[f] as Version, ...(s[f]?.also ?? [])] : []))), ...w.roles.flatMap((r) => Object.values(r.parts))].reduce((n, d) => n + d.from.filter((h) => h.how !== "guess").length, 0);

export interface ViewRead extends View {
  // How each thing it leans on is known: the entry step's details, and who pays.
  restsOn: string[];
  // Heard since it was written: over zero, it's worth another look.
  since: number;
  before: PastView[];
}
export interface WorkRead {
  id: string;
  buyers: string;
  job: string;
  steps: (WorkStep & { known: Record<Field, string> })[];
  roles: WorkRole[];
  // Details known first hand, out of every detail there is to know.
  firstHand: number;
  details: number;
  view: ViewRead | null;
  // Branches that enter at one of its steps.
  tries: { id: string; step: string }[];
  gaps: Gap[];
}

export const GAPS_SHOWN = 5;
export const readWork = (w: Work): WorkRead => {
  const known = (s: WorkStep) => Object.fromEntries(FIELDS.map((f) => [f, splitOf(s[f]) ? "heard two ways" : knownWords(s[f])])) as Record<Field, string>;
  const entry = w.steps.find((s) => s.id === w.view?.enter);
  const payer = w.roles.find((r) => r.parts.pays);
  return {
    id: w.id,
    buyers: w.buyers,
    job: w.job,
    steps: w.steps.map((s) => ({ ...s, known: known(s) })),
    roles: w.roles,
    firstHand: w.steps.reduce((n, s) => n + FIELDS.filter((f) => firstHand(knownOf(s[f]))).length, 0),
    details: w.steps.length * FIELDS.length,
    view: w.view
      ? {
          ...w.view,
          restsOn: [...(entry ? ASK_ORDER.map((f) => `${FIELD_WORD[f]}: ${known(entry)[f]}`) : ["its step is no longer in the job"]), `who pays: ${knownWords(payer?.parts.pays)}`],
          since: Math.max(0, heardCount(w) - w.view.heard),
          before: w.views ?? [],
        }
      : null,
    tries: w.tries ?? [],
    gaps: gapsOf(w).slice(0, GAPS_SHOWN),
  };
};

// The one line an agent reads as it starts work: what to learn next, or a view that's behind what's known.
export const workLine = (rs: WorkRead[]): string | null => {
  const behind = rs.find((r) => r.view && r.view.since > 0);
  if (behind?.view) return `“${behind.job}”: ${behind.view.since} new ${behind.view.since === 1 ? "thing" : "things"} heard since the view of where to enter was written. Read get_subjects and revise it with propose_work, or say it still holds.`;
  const r = rs.find((x) => x.gaps.length);
  const g = r?.gaps[0];
  return r && g ? `“${r.job}” is ${r.firstHand} of ${r.details} details first hand. Most useful to learn next: ${g.about ? `${g.about}, ` : ""}${g.says}.` : null;
};

// The job as a page of plain text, for the terminal.
export const workText = (r: WorkRead): string => {
  const lines = [`${r.job} (${r.buyers})`, `${r.firstHand} of ${r.details} details first hand`];
  r.steps.forEach((s, i) => {
    lines.push(`\n${i + 1}. ${s.does?.says ?? s.id}${r.view?.enter === s.id ? "  <- enter here" : ""}`);
    if (s.does) lines.push(`   (${s.known.does})`, ...(s.does.also ?? []).map((v) => `     also heard: ${v.says} (${knownWords(v)})`));
    for (const f of FIELDS) {
      const d = s[f];
      if (f === "does") continue;
      lines.push(`   ${FIELD_WORD[f]}: ${d ? `${d.says} (${s.known[f]})` : "not known"}`);
      for (const v of d?.also ?? []) lines.push(`     also heard: ${v.says} (${knownWords(v)})`);
    }
  });
  if (r.roles.length) lines.push("\nWho matters", ...r.roles.map((x) => `  ${x.name}: ${PARTS.flatMap((p) => (x.parts[p] ? [`${PART_WORD[p]} (${knownWords(x.parts[p])})`] : [])).join(", ")}`));
  if (r.view) lines.push(`\nWhere to enter, as ${r.view.by} sees it (${r.view.on})`, `  ${r.view.says}`, `  Why: ${r.view.why}`, `  Drop it if: ${r.view.unless}`, ...(r.view.since ? [`  ${r.view.since} heard since: due another look`] : []));
  if (r.gaps.length) lines.push("\nFind out next", ...r.gaps.map((g) => `  ${g.about ? `${g.about}: ` : ""}${g.says}`));
  return lines.join("\n");
};
