// One workspace, followed with one request, and changed. What's drawn is the server's last word with
// this browser's unsent changes over it (sync.ts). What was last seen is kept, so opening it again
// draws at once and settles without moving.

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { addressOf, newId, Refused } from "@protocol/client.ts";
import type { Seen, Thing } from "@protocol/types.ts";
import type { Op, Surface, Workspace } from "@core/workspace.ts";
import { client, useLook } from "@/lib/protocol";
import { ask, why } from "./ask";
import type { Change } from "./presence";
import { createSync, type Sync } from "./sync";

interface Data {
  id: string;
  name: string;
  goal: string;
  n: number;
  from: string | null;
  surfaces: (Surface & { long?: true })[];
  history?: Change[];
}
export const dataOf = (t: Thing | null | undefined): Data | null => {
  const d = t?.data as unknown as Data | undefined;
  return d && Array.isArray(d.surfaces) ? d : null;
};
const workspaceOf = (t: Thing | null | undefined): Workspace | null => {
  const d = dataOf(t);
  return d && { id: d.id, name: d.name, goal: d.goal, n: d.n, away: false, from: d.from, surfaces: d.surfaces };
};

// Kept by address for as long as the page is open: leaving a workspace doesn't drop what isn't said yet.
const syncs = new Map<string, Sync>();
const syncOf = (space: string, at: string): Sync => {
  let s = syncs.get(at);
  if (!s)
    syncs.set(
      at,
      (s = createSync({
        newId,
        send: async (id, ops) => {
          try {
            const r = await ask({ space, act: "arrange", on: at, input: { ops } }, id);
            return r.was === "done" ? null : { refused: why(r) };
          } catch (e) {
            // Turned away is an answer; a line that's down isn't.
            if (e instanceof Refused && e.status >= 400 && e.status < 500 && e.status !== 401) return { refused: e.message };
            throw e;
          }
        },
        read: async () => workspaceOf((await (await client()).look({ at })).thing),
      })),
    );
  return s;
};

const KEPT = "tract:seen:";
const MOST_KEPT = 400_000;
const kept = (at: string): Seen | null => {
  try {
    return JSON.parse(localStorage.getItem(KEPT + at) ?? "null") as Seen | null;
  } catch {
    return null;
  }
};

export function useWorkspace(space: string, id: string) {
  const at = addressOf(space, "workspace", id);
  const sync = useMemo(() => syncOf(space, at), [space, at]);
  const looked = useLook(useMemo(() => ({ at }), [at]));
  const [was] = useState(() => kept(at));
  const seen = looked.seen ?? (looked.error && !was ? null : was);
  const subscribe = useCallback((f: () => void) => sync.subscribe(f), [sync]);
  const state = useSyncExternalStore(subscribe, () => sync.get());

  useEffect(() => {
    const live = workspaceOf(looked.seen?.thing);
    if (live) sync.see(live);
  }, [looked.seen, sync]);

  useEffect(() => {
    if (!looked.seen) return;
    const t = window.setTimeout(() => {
      try {
        const s = JSON.stringify(looked.seen);
        if (s.length < MOST_KEPT) localStorage.setItem(KEPT + at, s);
      } catch {
        // No room, or a private window: the next open just asks.
      }
    }, 800);
    return () => window.clearTimeout(t);
  }, [looked.seen, at]);

  // Nothing is left unsaid by closing the tab without a word.
  useEffect(() => {
    if (!state.queue.length) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [state.queue.length]);

  const view = state.view ?? workspaceOf(seen?.thing);
  const arrange = useCallback((ops: Op[], key?: string) => sync.change(ops, key), [sync]);
  const undo = useCallback(
    async (n?: number): Promise<string> => {
      if (!(await sync.flush())) return "Not saved yet, so there's nothing to undo.";
      let r = await ask({ space, act: "undo-change", on: at, input: n === undefined ? {} : { n } });
      // Tract leaves the first change out of "my last one" (it's how a made workspace came to be), and
      // for a business's own workspace that first change was somebody's. It can still be named.
      if (n === undefined && r.was === "refused") {
        const first = dataOf((await (await client()).look({ at })).thing)?.history?.find((h) => h.n === 1);
        if (first && !first.undone && first.by.is === "person" && first.says !== "Made it.") r = await ask({ space, act: "undo-change", on: at, input: { n: 1 } });
      }
      await sync.refresh();
      return why(r);
    },
    [sync, space, at],
  );
  const flush = useCallback(() => sync.flush(), [sync]);
  return {
    flush,
    at,
    view,
    seen,
    thing: seen?.thing ?? null,
    groups: seen?.groups ?? [],
    history: dataOf(seen?.thing)?.history ?? [],
    refused: state.refused,
    forget: useCallback(() => sync.forget(), [sync]),
    unsent: state.unsent,
    // What's drawn was last right then; null while it's current.
    old: looked.old,
    error: seen ? null : looked.error,
    retry: looked.retry,
    tick: looked.tick,
    arrange,
    undo,
  };
}
