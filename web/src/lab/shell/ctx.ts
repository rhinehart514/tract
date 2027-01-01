// What the one input knows about where the person is: the workspace that's open, what they've picked,
// and what can be done here without asking anybody. A screen says it; the input reads it.

import { useSyncExternalStore } from "react";
import type { Surface } from "@core/workspace.ts";
import type { Address } from "@protocol/types.ts";
import type { Do } from "@/work/here";
import type { Picked } from "@/work/types";

export interface Here {
  // The workspace on screen.
  workspace: { space: string; id: string; name: string } | null;
  selection: Picked[];
  // What typed words can do to what's on screen, at once ("take away the pages").
  local: ((text: string) => Do[]) | null;
  run: ((d: Do) => void) | null;
  // The screen on show, set up again for another business.
  openOn: ((space: string) => void) | null;
  // Said aloud once, by whatever just happened.
  note: { says: string; bad?: boolean; at: number } | null;
  // The words an environment is being put together for, and what of it is already on screen.
  composing: { words: string; panes: Surface[]; space: string | null } | null;
  // The environment on screen is about every business.
  all: boolean;
  // Days picked on a thing's line: what's asked next is about them.
  days: { from: string; to: string } | null;
}

let state: Here = { workspace: null, selection: [], local: null, run: null, openOn: null, note: null, composing: null, days: null, all: false };
const subs = new Set<() => void>();
export const setHere = (next: Partial<Here>): void => {
  state = { ...state, ...next };
  for (const f of subs) f();
};
export const getHere = (): Here => state;
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};
export const useHere = (): Here => useSyncExternalStore(subscribe, getHere);

export const pick = (p: Picked | null, more = false): void => {
  if (!p) return setHere({ selection: [] });
  const key = (x: Picked) => `${x.at}#${x.part ?? ""}`;
  const has = state.selection.some((x) => key(x) === key(p));
  const next = more ? (has ? state.selection.filter((x) => key(x) !== key(p)) : [...state.selection, p]) : has && state.selection.length === 1 ? [] : [p];
  setHere({ selection: next });
};
export const isPicked = (selection: Picked[], at: Address, part?: string): boolean => selection.some((x) => x.at === at && x.part === part);
export const note = (says: string, bad = false): void => setHere({ note: says ? { says, bad, at: Date.now() } : null });

// The input asks to be focused, with words already in it.
export const FOCUS = "lab:ask";
// A drawing has no such input: the words are kept, and asked where there is one.
let wanted: string | null = null;
export const askInput = (text = ""): void => {
  const heard = !window.dispatchEvent(new CustomEvent(FOCUS, { detail: text, cancelable: true }));
  if (heard) return;
  wanted = text;
  window.location.hash = "#/";
};
export const takeAsked = (): string | null => {
  const t = wanted;
  wanted = null;
  return t;
};
export const ACTIVITY = "lab:activity";
export const openActivity = (): void => void window.dispatchEvent(new CustomEvent(ACTIVITY));
