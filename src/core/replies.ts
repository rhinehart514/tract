// Replies approved as a batch (docs/done.md step 6, docs/adr/0010). A first touch keeps its own yes.
// Replies to people already in a conversation can be approved together, once the person has read a
// sample and been told what the yes touches. Every one is still checked on its own, and one that fails
// comes back on its own. The same rule holds for a template's items (the "N people asked for X. It
// shipped" emails): an item to someone not in a conversation with you is held back for its own yes.
// Pure: the app, the server and the CLI read the same answer.
//
// "First touch" is defined as in src/core/firsttouch.ts (PR #70): a reply that answers someone, when no
// other copy reached any of them before it. Who a piece of copy reached is the people behind the finds it
// answers (or the find itself, when no person is known) and whoever its address names.
//
// For the batch, someone who wrote to you first (an inbound find: an email, a support message) is in a
// conversation too, though nothing went to them yet: answering them isn't cold. Someone Tract found in a
// community, who never heard from you, is not.

export interface TouchCopy {
  id: string;
  to: string | null;
  replies: number[];
  delivered: { on: string } | null;
  items: { to: string | null; delivered: { on: string } | null }[];
}
export interface TouchSignal {
  id: number;
  entityId: number | null;
  // The find's kind: "inbound" is someone who wrote to you.
  kind?: string;
}
export interface TouchPerson {
  id: number;
  email: string | null;
}

const address = (s: string | null | undefined): string | null => /[^\s<>@"]+@[^\s<>@"]+\.[^\s<>@"]+/.exec(s ?? "")?.[0].toLowerCase() ?? null;
const keyOf = (s: TouchSignal | undefined, id: number): string => (s?.entityId != null ? `e:${s.entityId}` : `s:${id}`);

// Who a piece of copy reaches: `e:<person>` for a known person, `s:<find>` for a find with nobody behind it.
const reachedBy = (c: Pick<TouchCopy, "to" | "replies">, signals: Map<number, TouchSignal>, byEmail: Map<string, number>): Set<string> => {
  const who = new Set<string>();
  for (const id of c.replies) who.add(keyOf(signals.get(id), id));
  const e = byEmail.get(address(c.to) ?? "");
  if (e !== undefined) who.add(`e:${e}`);
  return who;
};

// Everyone delivered copy reached before `before` (an ISO time; null: up to now), leaving out `skip`.
const toldBefore = (copy: TouchCopy[], signals: Map<number, TouchSignal>, byEmail: Map<string, number>, before: string | null, skip: string): Set<string> => {
  const told = new Set<string>();
  const earlier = (on: string) => before === null || on < before;
  for (const c of copy) {
    if (c.id === skip) continue;
    if (c.delivered && earlier(c.delivered.on)) for (const w of reachedBy(c, signals, byEmail)) told.add(w);
    for (const i of c.items) if (i.delivered && earlier(i.delivered.on)) for (const w of reachedBy({ to: i.to, replies: [] }, signals, byEmail)) told.add(w);
  }
  return told;
};

const indexes = (signals: TouchSignal[], people: TouchPerson[]) => ({
  sig: new Map(signals.map((s) => [s.id, s])),
  byEmail: new Map(people.flatMap((p) => (address(p.email) ? [[address(p.email) as string, p.id] as const] : []))),
  // Everyone who wrote to you first.
  wrote: new Set(signals.filter((s) => s.kind === "inbound").map((s) => keyOf(s, s.id))),
});

// Whether a reply is a first touch: it answers someone, and no other copy reached any of them before it
// (before it went, once it has). Copy that isn't a reply is never a first touch here.
export const isFirstTouch = (a: TouchCopy, copy: TouchCopy[], signals: TouchSignal[], people: TouchPerson[] = []): boolean => {
  if (!a.replies.length) return false;
  const { sig, byEmail } = indexes(signals, people);
  const told = toldBefore(copy, sig, byEmail, a.delivered?.on ?? null, a.id);
  return ![...reachedBy(a, sig, byEmail)].some((w) => told.has(w));
};

// Whether a reply goes to people already in a conversation with you: every one it answers has been
// reached by delivered copy, or wrote to you first. Anything else waits for its own yes.
export const inConversation = (a: TouchCopy, copy: TouchCopy[], signals: TouchSignal[], people: TouchPerson[] = []): boolean => {
  const { sig, byEmail, wrote } = indexes(signals, people);
  const told = toldBefore(copy, sig, byEmail, a.delivered?.on ?? null, a.id);
  const who = reachedBy(a, sig, byEmail);
  return who.size > 0 && [...who].every((w) => told.has(w) || wrote.has(w));
};

// A template's items to people not in a conversation with you: nobody delivered anything to them and
// they never wrote to you first. An address Tract can't tie to a known person counts too: nothing shows
// a conversation. Items already sent aren't asked about again. A template that answers nobody isn't a
// reply, so none of its items is a first touch (as in PR #70).
export const firstTouchItems = (a: Omit<TouchCopy, "items"> & { items: (TouchCopy["items"][number] & { key: string })[] }, copy: TouchCopy[], signals: TouchSignal[], people: TouchPerson[] = []): string[] => {
  if (!a.replies.length) return [];
  const { sig, byEmail, wrote } = indexes(signals, people);
  const told = toldBefore(copy, sig, byEmail, null, a.id);
  // Items of this same template already sent count as told too.
  for (const i of a.items) if (i.delivered) for (const w of reachedBy({ to: i.to, replies: [] }, sig, byEmail)) told.add(w);
  return a.items.flatMap((i) => {
    if (i.delivered) return [];
    const who = reachedBy({ to: i.to, replies: [] }, sig, byEmail);
    return who.size && [...who].every((w) => told.has(w) || wrote.has(w)) ? [] : [i.key];
  });
};

// Why a first touch is held out of a batch, in the words the person reads.
export const OWN_YES = "A first touch: it gets its own yes";

// The items a person reads before approving a batch: all of them up to three, else the first, the middle
// and the last, so the sample spans the list (as a template's sample does).
export const batchSample = (ids: string[]): string[] => (ids.length <= 3 ? ids : [...new Set([ids[0], ids[Math.floor(ids.length / 2)], ids[ids.length - 1]])].filter((k): k is string => Boolean(k)));

// What approving the batch touches, and that a send can't be undone.
export const batchTouches = (n: number, people: number): string =>
  `This approves ${n} ${n === 1 ? "reply" : "replies"} to ${people} ${people === 1 ? "person" : "people"} already in a conversation with you. Each opens in its own thread or composer for you to send. Sends can't be undone.`;

export interface BatchCopy extends TouchCopy {
  body: string;
  approved: boolean;
}

export interface ReplyBatch {
  // Replies to people already in a conversation, waiting for a yes: approved together.
  ids: string[];
  sample: string[];
  touches: string;
  // Replies that are first touches: each waits for its own yes.
  own: string[];
}

// The replies waiting for a yes, split into the batch and the first touches. A reply counts when it
// answers someone, has words, isn't a template (those have their own batch) and isn't approved or sent.
export const replyBatch = (copy: BatchCopy[], signals: TouchSignal[], people: TouchPerson[] = []): ReplyBatch => {
  const open = copy.filter((a) => a.replies.length && a.body.trim() && !a.items.length && !a.approved && !a.delivered);
  const ids = open.filter((a) => inConversation(a, copy, signals, people)).map((a) => a.id);
  const own = open.filter((a) => !ids.includes(a.id)).map((a) => a.id);
  const { sig, byEmail } = indexes(signals, people);
  const who = new Set(open.filter((a) => ids.includes(a.id)).flatMap((a) => [...reachedBy(a, sig, byEmail)]));
  return { ids, sample: batchSample(ids), touches: batchTouches(ids.length, who.size), own };
};
