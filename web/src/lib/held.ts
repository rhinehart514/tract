// A decision on what waits on you (Accept, Reject, It's true, Not for us, Keep and scale...) is held
// for a few seconds before it goes to the server, with Undo in the toast. While it's held, the item
// leaves every list that counts it (the pill, the Inbox, Start here, the home), so the counts agree
// and Undo puts it back exactly where it was. Only the latest decision can be undone: a new one
// sends the one before it at once, as the toast that offered its Undo is replaced.

import { useSyncExternalStore } from "react";
import { toast } from "@/components/ui/toast";
import { markLeaving } from "@/lib/api";

export const HOLD_MS = 6000;

type Held = { work: () => Promise<unknown>; timer: number; done: () => void; failed: (e: Error) => void };

const held = new Map<string, Held>();
// Keys stay hidden a moment after the server answers, until the list read again has caught up.
const settling = new Set<string>();
const listeners = new Set<() => void>();
let shown: ReadonlySet<string> = new Set();

const keyOf = (product: string, id: string) => `${product}/${id}`;
const changed = () => {
  shown = new Set([...held.keys(), ...settling]);
  for (const l of listeners) l();
};

const send = (key: string) => {
  const h = held.get(key);
  if (!h) return;
  window.clearTimeout(h.timer);
  held.delete(key);
  settling.add(key);
  changed();
  h.work().then(
    () => {
      h.done();
      window.setTimeout(() => {
        settling.delete(key);
        changed();
      }, 2000);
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

// Hold a decision: `said` is what the toast says ("Accepted"), `work` the call that makes it real.
export function holdDecision(product: string, id: string, said: string, work: () => Promise<unknown>, done: () => void, failed: (e: Error) => void) {
  for (const k of [...held.keys()]) send(k);
  const key = keyOf(product, id);
  held.set(key, { work, done, failed, timer: window.setTimeout(() => send(key), HOLD_MS) });
  changed();
  toast.show(said, {
    label: "Undo",
    run: () => {
      const h = held.get(key);
      if (!h) return;
      window.clearTimeout(h.timer);
      held.delete(key);
      changed();
    },
  });
}

// Leaving the page sends whatever is still held: closing the tab is not an Undo.
if (typeof window !== "undefined") window.addEventListener("pagehide", () => {
    markLeaving();
    [...held.keys()].forEach(send);
  });

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

// The decisions held right now, as `product/id` keys.
export const useHeld = (): ReadonlySet<string> => useSyncExternalStore(subscribe, () => shown);
export const isHeld = (set: ReadonlySet<string>, product: string, id: string) => set.has(keyOf(product, id));
export const heldIn = (set: ReadonlySet<string>, product: string) => [...set].filter((k) => k.startsWith(`${product}/`)).length;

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
    "Not yet": "Asks again in a week",
  })[label] ?? (/^Keep [A-D]$/.test(label) ? `Kept ${label.slice(5)}` : label);
