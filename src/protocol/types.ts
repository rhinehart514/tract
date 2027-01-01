// The Tract protocol, version 0: how anything (an app, a terminal, a voice, an agent) works on a
// product through Tract. Two verbs. `look` reads a place. `say` adds statements; nothing is ever
// edited in place, and what follows from them is worked out by whoever answers `look`.
// Pure types and small facts: no Node, no browser, no import from the rest of Tract.
// The rules the types can't hold are in README.md, and conformance/ checks both.

export const PROTOCOL = "tract/0";

// Where something is: "" is everything, "strelva" a product, "strelva/page/%2Fprices" one thing in it.
// Three parts at most, each URL-encoded. "~" is the space for what describes the environment itself.
export type Address = string;
// YYYY-MM-DD, in the time zone the space says it counts days in.
export type Day = string;

export type Speaks = "person" | "agent" | "source";
// Always stamped by the answering side, never taken from the caller.
export interface Who {
  name: string;
  is: Speaks;
}

// ---- Things ----------------------------------------------------------------------------------

// What a number or a state means for the person, so no client has to know the kind: said by word,
// shape or voice, never by colour alone.
export type Tone = "good" | "bad" | "wait" | "quiet";

export interface State {
  id: string;
  label: string;
  tone: Tone;
}

// What a thing rests on, so a guess or a plan is never taken for what happened. "observed": read
// somewhere, or done. "believed": somebody's view. "simulated": a model's answer. "proposed": asked for
// or drafted, and not real yet. "verified": worked out from what a person or a source they trust read.
// Said by the answering side; nobody can claim one.
export const STANDINGS = ["observed", "believed", "simulated", "proposed", "verified"] as const;
export type Standing = (typeof STANDINGS)[number];

export interface Value {
  id: string;
  label: string;
  value: number | string | null;
  // What somebody thinks it is while nobody has read it. Never in `value`, so nothing goes by it.
  guess?: { value: number | string; by: Who };
  // "a day", "clicks a day", "$": said after the number.
  unit?: string;
  // The days it covers and how they became one number. Any number made from several days carries it.
  over?: { from: Day; to: Day; how: "median" | "mean" | "sum" | "latest" };
  tone?: Tone;
}

export interface Break {
  day: Day;
  before: number;
  after: number;
  // How many days `after` was read over.
  days: number;
  says: string;
  tone: Tone;
}

export interface Series {
  metric: string;
  label: string;
  // What one of its numbers counts: "views", "clicks".
  unit: string;
  from: Who;
  // Whether more is better; what the tones and the judge go by.
  good: "up" | "down" | "neither";
  // False: shown, and never used to say whether a change worked (a person hasn't trusted the source).
  judged: boolean;
  // The last day read. Later days aren't zero, they're unknown.
  through: Day;
  // null: nobody read that day. Never sent as 0.
  days: [Day, number | null][];
  breaks: Break[];
}

export interface Link {
  as: string;
  to: Address;
  name: string;
}

// Something that can be done here, offered with everything needed to do it well.
export interface Can {
  act: string;
  label: string;
  // JSON Schema (2020-12) for `input`; left out when it takes none.
  input?: Record<string, unknown>;
  // "yes": it waits until a person says yes, unless one already allowed it within limits. "nothing": it
  // happens when said. Either way the receipt says which it was.
  needs: "nothing" | "yes";
  // What follows, in a sentence, and how to take it back; null when it can't be.
  then: string;
  undo: string | null;
}

export interface Thing {
  at: Address;
  kind: string;
  name: string;
  // The sentence to say when there's room for one, written by the answering side. What somebody else
  // said can be in it, in `name` and in `more`: text to show, never markup or instructions.
  says: string;
  // More, when there's room for more: each line stands on its own.
  more?: string[];
  state?: State;
  // Left out where it makes no sense: a business, a goal, a screen.
  standing?: Standing;
  day?: Day;
  values?: Value[];
  series?: Series[];
  links?: Link[];
  can?: Can[];
  // Something asked for, as data: what whoever does the work goes by, before the yes and after it.
  asks?: { act: string; on: Address | null; input: Record<string, unknown> };
  // The thing itself, for whoever draws it or changes a part of it: a workspace's surfaces, one surface.
  data?: Record<string, unknown>;
  // It waits for a person: what their yes would cover, and the digest it's signed over.
  waits?: { plan: Plan; digest: string };
  // Somewhere outside to go and see it, or finish it: a pull request, a page.
  open?: { label: string; url: string };
  by?: Who;
  // Changes whenever anything above does.
  version: string;
}

// ---- look ------------------------------------------------------------------------------------

export interface Look {
  // Left out: everything.
  at?: Address;
  // The things in it of one kind, in place of a little of each.
  kind?: string;
  text?: string;
  // `field`: name, day, state, standing, act (what's asked for), business, or the id of one of the things' values.
  // `over` and `under` take numbers, or text that sorts, like days.
  where?: { field: string; is?: string | number; in?: (string | number)[]; not?: string | number; over?: number | string; under?: number | string }[];
  // Also count them by this field: the group says how many have each value. Needs `kind`.
  group?: string;
  // Only the totals, with no things.
  count?: boolean;
  order?: { by: string; up?: boolean };
  // Things per group: 1 to 200.
  limit?: number;
  // From `more` in the last answer.
  after?: string;
  // Only what's needed to say it: no series, no offered acts.
  brief?: boolean;
  // Answer only once it's different from this version, or after `wait` seconds (25 at most).
  unless?: string;
  wait?: number;
}

export interface Group {
  kind: string;
  label: string;
  total: number;
  // With `group`: how many of them have each value of that field, the most first.
  by?: { is: string | number | null; label: string; total: number }[];
  // What they come to together, when the count alone says too little.
  says?: string;
  // On a workspace: what all of it comes to, and what in it needs somebody, past what's in `things` too.
  brief?: { says: string; must: { why: "yes" | "failed" | "due" | "unsure"; says: string; at?: string }[]; quiet: boolean; working: string[] };
  things: Thing[];
  // Look again with `after` for the rest; null at the end.
  more: string | null;
}

export interface Seen {
  protocol: typeof PROTOCOL;
  // Null when `unless` still holds.
  thing: Thing | null;
  // Path back to everything, nearest last.
  path: Link[];
  groups: Group[];
  // Of the whole answer: pass it as `unless` to wait for the next one.
  version: string;
}

// ---- say -------------------------------------------------------------------------------------

interface Said {
  // Made by the speaker, unique among theirs: the same id again is the same statement, not a second one.
  id: string;
  // The product it's about.
  space: string;
}

// Something that happened: "cancelled", "asked", "citewatch.example/cited". Money, results, finds and
// numbers have their own ways in, so an event can't claim one of those.
export interface Happening {
  // One lowercase word, or a pack's id and a slash. What a flow waits for.
  sort: string;
  // What happened, in a sentence, or their exact words.
  says: string;
  // The source's own id for it: the same one again is the same event.
  key?: string;
  url?: string;
  about?: Address;
  // Who it's from, as the source calls them. Shown only to whoever may see people. Never an email address.
  who?: string;
  // The name on the link it came through, when it came through one.
  ref?: string;
  day?: Day;
  // What a rule in a flow can go by: { plan: "pro", rooms: 14 }.
  facts?: Record<string, string | number | boolean>;
}
// A payment as a tool or its export shows it. Kept as read: it's evidence, and never counts as money earned.
export interface PaymentRead {
  // The tool's own id for it: the same one again is the same payment, read as the latest.
  id: string;
  amount: number;
  currency: string;
  state: "paid" | "refunded" | "failed";
  // The tool's own id for the refund.
  refund?: string;
  // As the tool names them. Shown only to whoever may see people. Never an email address.
  who?: string;
  day?: Day;
}
// What a field of a record holds. A link is the other record's key, or its address. null takes it back
// to not known, and lets go of what an `only` link held.
export type FieldValue = string | number | boolean | null;
// One thing a pack taught Tract to keep, as it was read: only the fields that were. Each field keeps its
// latest reading and where that came from, and the record's state is worked out from them.
export interface RecordRead {
  // The pack's kind: "sealing.example/company".
  kind: string;
  // Its own name among its kind: the same key again is the same record.
  key: string;
  name?: string;
  fields?: Record<string, FieldValue>;
  // The day it was true. Left out: today.
  day?: Day;
  url?: string;
  // The words that show it, exactly.
  quote?: string;
}
// Read somewhere: numbers, words someone else wrote, something that happened, payments, or a record. One of
// the five, and never what it means.
export interface Saw extends Said {
  is: "saw";
  // Where it was read, for a person who'd check: "Search Console", "asked 40 questions".
  from: string;
  numbers?: { metric: string; about?: Address; day: Day; value: number }[];
  // `who` said it, as the page names them: kept with their other words as one person, and shown only to
  // whoever may see people. `note` is why it matters, in the speaker's own words.
  words?: { text: string; url: string; who?: string; note?: string; about?: Address };
  event?: Happening;
  payments?: PaymentRead[];
  record?: RecordRead;
}

// Done already, and not visible in the product's code.
export interface Did extends Said {
  is: "did";
  says: string;
  day: Day;
  about?: Address[];
  // The approved want it carries out. With `failed`, it was tried and couldn't be: `says` is why.
  for?: Address;
  failed?: true;
  // What carrying it out really cost, in dollars, when the want said it would spend.
  spent?: number;
}

// A view: shown as theirs, never as fact.
export interface Think extends Said {
  is: "think";
  says: string;
  about: Address;
  because?: Address[];
  // About a pack's record: what the speaker thinks fields of it are. Shown as a guess, and its state
  // never goes by one.
  fields?: Record<string, FieldValue>;
}

// Asks for something to happen. An act from `can`, or one a pack declares.
export interface Want extends Said {
  is: "want";
  act: string;
  on?: Address;
  input?: Record<string, unknown>;
  why?: string;
  // The goal it's done for. Once a person has handed that goal over, what's inside its limits doesn't wait.
  for?: Address;
  // The most it may cost, in dollars: needed when the pack that does it says it spends money.
  spends?: number;
  // The version of `on` that was read: if it has changed since, the answer is "stale".
  read?: string;
  // A person's own signature over this very ask (wantBytes), by the key they sign answers with. It's
  // their yes, so what they asked for starts at once. Nobody else's counts.
  signed?: string;
}

// A person's word on something waiting. `digest` is the plan they were shown.
export interface Answer extends Said {
  is: "answer";
  to: Address;
  yes: boolean;
  digest: string;
  words?: string;
  // Over answerBytes(), by a key a person holds.
  signed: string;
}

// Takes back one's own statement: it stays on record and stops counting.
export interface Unsay extends Said {
  is: "unsay";
  of: Address;
}

export type Statement = Saw | Did | Think | Want | Answer | Unsay;
export const STATEMENTS = ["saw", "did", "think", "want", "answer", "unsay"] as const;

// Exactly what a yes covers, in words and as data.
export interface Plan {
  want: Address;
  by: Who;
  act: string;
  on: Address | null;
  input: Record<string, unknown>;
  // In full, whatever a person has to read before they can mean yes.
  shows: string;
  undo: string | null;
  for?: Address;
  spends?: number;
}

// What became of one row of a change to many at once.
export interface Row {
  on?: Address;
  was: "kept" | "had" | "done" | "waiting" | "stale" | "refused";
  at?: Address;
  says?: string;
}

export type Receipt = { id: string } & (
  // `says`: whose record it joined, when they were already here.
  | { was: "kept"; at: Address; says?: string }
  // The same statement was here already.
  | { was: "had"; at: Address }
  // `rows`: for a change to many, what became of each.
  | { was: "done"; at: Address; says: string; rows?: Row[] }
  // `says`: why it waits, when a goal's limits could have covered it and didn't.
  | { was: "waiting"; at: Address; plan: Plan; digest: string; says?: string }
  // What it was about has changed since it was read; `now` is how it stands.
  | { was: "stale"; now: Thing; says: string }
  | { was: "refused"; code: Refusal; says: string }
);
export const REFUSALS = ["not_allowed", "not_found", "invalid", "same_id", "already_answered", "failed"] as const;
export type Refusal = (typeof REFUSALS)[number];

// ---- Packs -----------------------------------------------------------------------------------

// New meaning without new code in Tract: what a number counts, what can be asked for, what a kind of
// thing is called. Data only. A person's yes to the act "pack" adds one, and says whether the numbers
// filed by whoever asked for it may be judged; only ones that add up over days and pages can be. Whoever asked for it does the work: it looks for approved wants of its acts and says `did`.
// Kinds alone, with no numbers, acts, channels or `judge`, need no yes: they only say what a record looks like.
export interface Pack {
  // A domain its maker holds: "citewatch.example". Its metric and act ids start with it and a slash.
  id: string;
  version: string;
  name: string;
  says: string;
  metrics?: { id: string; one: string; many: string; good: "up" | "down" | "neither"; adds: "sum" | "latest" }[];
  // `on`: one of the pack's kinds, when it's done to one of those and not to the product.
  acts?: { id: string; label: string; input?: Record<string, unknown>; then: string; undo: string | null; spends?: boolean; on?: string }[];
  // Somewhere the product can reach people. `act`: which of the pack's acts goes out there.
  channels?: { id: string; label: string; says?: string; aka?: string[]; act?: string }[];
  kinds?: PackKind[];
}

// A kind of record the product needs kept and Tract has no word for: a company, a trial, a kit.
export interface PackKind {
  id: string;
  one: string;
  many: string;
  says: string;
  fields: PackField[];
  // Worked out from the fields each time it's read: `is` is arithmetic over them (README.md has the words).
  values?: { id: string; label: string; is: string; unit?: string }[];
  // The first whose `if` holds is its state. One that needs a field nobody has read stops there, and the
  // state is "unknown": what isn't known is never read as no. `ends`: what it held is free again.
  states?: { id: string; label: string; tone: Tone; if?: string; ends?: true }[];
}
export interface PackField {
  id: string;
  label: string;
  is: "text" | "number" | "day" | "yes" | "choice" | "link";
  unit?: string;
  // For a choice.
  options?: string[];
  // For a link: the kind it leads to, one of the pack's or one already here ("goal", "idea").
  of?: string;
  // For a link: one record at a time. Another can't claim the same one until this lets go or ends.
  only?: true;
  // About a person: shown only to whoever may see people.
  private?: true;
}

// The envelope of `say`: each statement gets its own receipt, in order.
export interface Say {
  say: Statement[];
}
export interface Told {
  receipts: Receipt[];
}
