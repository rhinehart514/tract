// A decision on what waits on you (Accept, Reject, It's true, Not for us, Keep and scale...) is held
// for a few seconds before it goes to the server, with Undo in the toast. While it's held, the item
// leaves every list that counts it (the pill, the Inbox, Start here, the home), so the counts agree
// and Undo puts it back exactly where it was. Only the latest decision can be undone: a new one
// sends the one before it at once, as the toast that offered its Undo is replaced.

import { useSyncExternalStore } from "react";
import { toast } from "@/components/ui/toast";
import { markLeaving } from "@/lib/api";
import { quoted } from "@core/claimtext.ts";

export const HOLD_MS = 6000;

type Held = { work: () => Promise<unknown>; timer: number; said: string; done: () => void; failed: (e: Error) => void };

const held = new Map<string, Held>();
// Keys stay hidden after the server answers, until a list read since no longer has them (`settled`),
// or a while at most: a list that still has one after that shows it again, as it really is.
const settling = new Map<string, number>();
const SETTLE_MS = 15000;
const listeners = new Set<() => void>();
let shown: ReadonlySet<string> = new Set();

const keyOf = (product: string, id: string) => `${product}/${id}`;
const changed = () => {
  shown = new Set([...held.keys(), ...settling.keys()]);
  for (const l of listeners) l();
};

const send = (key: string) => {
  const h = held.get(key);
  if (!h) return;
  window.clearTimeout(h.timer);
  held.delete(key);
  const sent = Date.now();
  settling.set(key, sent);
  changed();
  h.work().then(
    () => {
      // Only now is it true: the toast that said "Accepting…" says "Accepted".
      toast.show(h.said);
      h.done();
      window.setTimeout(() => {
        if (settling.get(key) !== sent) return;
        settling.delete(key);
        changed();
      }, SETTLE_MS);
    },
    (e: Error) => {
      settling.delete(key);
      changed();
      // The list that held it may be gone by now: the toast says it either way.
      toast.show(`Didn't go through: ${e.message}`);
      h.failed(e);
    },
  );
};

// Hold a decision: `said` is what the toast says once it lands ("Accepted"); until then it says what's
// under way ("Accepting…") with Undo, or `going` when given. `work` is the call that makes it real.
// The toast stays until the hold ends or Undo, so its Undo never goes before the hold does.
export function holdDecision(product: string, id: string, said: string, work: () => Promise<unknown>, done: () => void, failed: (e: Error) => void, going?: string) {
  for (const k of [...held.keys()]) send(k);
  const key = keyOf(product, id);
  settling.delete(key);
  held.set(key, { work, said, done, failed, timer: window.setTimeout(() => send(key), HOLD_MS) });
  changed();
  toast.show(going ?? goingOf(said), { label: "Undo", run: () => cancel(key) }, 0);
}

// A removal (a GTM, a quote on a card) is held the same way: it leaves its list at once, and only
// goes to the server when the hold ends; Undo puts it back and nothing was deleted. Its key never
// counts as something waiting on you.
export function holdRemoval(product: string, id: string, name: string, work: () => Promise<unknown>, done: () => void, failed: (e: Error) => void) {
  const said = `Deleted ${quoted(name, 48)}`;
  holdDecision(product, `${REMOVAL}${id}`, said, work, done, failed, said);
}
const REMOVAL = "~";
export const isRemoving = (set: ReadonlySet<string>, product: string, id: string) => set.has(keyOf(product, `${REMOVAL}${id}`));

const cancel = (key: string): boolean => {
  const h = held.get(key);
  if (!h) return false;
  window.clearTimeout(h.timer);
  held.delete(key);
  changed();
  toast.clear();
  return true;
};

// Undo the latest held decision or removal, as its toast's Undo does (⌘K's "Undo last decision").
// False when nothing is held any more: it went to the server already.
export function undoLatest(): boolean {
  const last = [...held.keys()].at(-1);
  return last === undefined ? false : cancel(last);
}

// A list read from the server: what's settling and no longer on it has landed, so it stops being
// hidden; what's still on it stays hidden until the list catches up (or SETTLE_MS passes).
export function settled(product: string, ids: readonly string[]) {
  const on = new Set(ids.map((id) => keyOf(product, id)));
  let any = false;
  for (const k of [...settling.keys()])
    if (k.startsWith(`${product}/`) && !on.has(k)) {
      settling.delete(k);
      any = true;
    }
  if (any) changed();
}

// Leaving the page, or hiding it (a closed laptop, a quit browser may never send pagehide), sends
// whatever is still held: closing the tab is not an Undo.
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => {
    markLeaving();
    [...held.keys()].forEach(send);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") [...held.keys()].forEach(send);
  });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

// The decisions held right now, as `product/id` keys.
export const useHeld = (): ReadonlySet<string> => useSyncExternalStore(subscribe, () => shown);
export const isHeld = (set: ReadonlySet<string>, product: string, id: string) => set.has(keyOf(product, id));
export const heldIn = (set: ReadonlySet<string>, product: string) => [...set].filter((k) => k.startsWith(`${product}/`) && !k.startsWith(`${product}/${REMOVAL}`)).length;

// What the toast says while a decision is held: "Accepted" is "Accepting…" until the server has it.
const GOING: Record<string, string> = {
  Accepted: "Accepting…",
  "Accepted all": "Accepting all…",
  Rejected: "Rejecting…",
  "Rejected all": "Rejecting all…",
  "Marked true": "Marking true…",
  "Marked not for us": "Marking not for us…",
  Dropped: "Dropping…",
  "Using the code's words": "Using the code's words…",
  "Kept yours": "Keeping yours…",
  "Let go": "Letting go…",
  Dismissed: "Dismissing…",
  Done: "Finishing…",
  Taken: "Taking it…",
  "Turned on": "Turning on…",
  "Kept and scaling": "Keeping and scaling…",
  "Killed the bet": "Killing the bet…",
  "Brought back": "Bringing it back…",
};
export const goingOf = (said: string): string => GOING[said] ?? `${said}…`;

// The words the toast says for an action's label.
export const saidOf = (label: string): string =>
  ({
    Accept: "Accepted",
    "Accept all": "Accepted all",
    Reject: "Rejected",
    "Reject all": "Rejected all",
    "It's true": "Marked true",
    "Not for us": "Marked not for us",
    "Drop it": "Dropped",
    "Use the code's words": "Using the code's words",
    "Keep mine": "Kept yours",
    "Let it go": "Let go",
    Dismiss: "Dismissed",
    Done: "Done",
    "Take it": "Taken",
    "Turn it on": "Turned on",
  })[label] ?? label;
