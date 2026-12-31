// What an environment is made of, whether it's one to start from, one somebody kept, or one still being
// made from a sentence: its panes, and how they're changed and undone.

import { useCallback, useMemo, useState } from "react";
import type { Seen, Thing } from "@protocol/types.ts";
import { arrange as apply, type Op, type Surface, type Workspace } from "@core/workspace.ts";
import { note } from "@/lab/shell/ctx";
import { hashOf } from "@/now/where";
import { useWorkspace } from "@/work/useWorkspace";
import { run } from "./data.ts";
import { scoped, startOf, STARTS, type Start } from "./starts.ts";

export interface Env {
  key: string;
  name: string;
  says: string;
  // The business it's of, or "*" for every one.
  space: string;
  startId: string;
  surfaces: Surface[];
  groups: ReadonlyMap<string, { things: Thing[]; total: number }>;
  loaded: boolean;
  preview: boolean;
  failed: Error | null;
  retry: () => void;
  arrange: (ops: Op[], key?: string) => void;
  undo: () => Promise<string>;
  // Something here was changed by hand.
  changed: boolean;
  keep: ((to: string) => void) | null;
  reset: (() => void) | null;
  refused: string;
  late: string;
  saved: { space: string; id: string; at: string; view: Workspace | null; seen: Seen | null } | null;
}

const NO_GROUPS: Env["groups"] = new Map();
const kept = (key: string): Surface[] | null => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as Surface[] | null;
  } catch {
    return null;
  }
};
const keepLocal = (key: string, surfaces: Surface[] | null) => {
  try {
    if (surfaces) localStorage.setItem(key, JSON.stringify(surfaces));
    else localStorage.removeItem(key);
  } catch {
    // A private window keeps nothing.
  }
};

// Opening one writes nothing. Changes stay in this browser until somebody keeps it.
export function useStartEnv(id: string, space: string | null): Env {
  const start: Start = startOf(id) ?? (STARTS[0] as Start);
  const key = `cofork:env:${start.id}:${space ?? "*"}`;
  const base = useMemo(() => scoped(start.panes, !space), [start, space]);
  const [state, setState] = useState<{ key: string; surfaces: Surface[] | null; back: { ops: Op[]; key: string | undefined }[] }>(() => ({ key, surfaces: kept(key), back: [] }));
  if (state.key !== key) setState({ key, surfaces: kept(key), back: [] });
  const surfaces = (state.key === key ? state.surfaces : null) ?? base;
  const as = useCallback((s: Surface[]): Workspace => ({ id: start.id, name: start.name, goal: "", surfaces: s, away: false, from: null, n: 0 }), [start]);
  const arrange = useCallback(
    (ops: Op[], same?: string) => {
      setState((was) => {
        const now = (was.key === key ? was.surfaces : null) ?? base;
        try {
          const out = apply(as(now), ops);
          keepLocal(key, out.workspace.surfaces);
          // Dragging an edge is one change, however far it went.
          const last = was.back.at(-1);
          const back = same && last?.key === same ? was.back : [...was.back, { ops: out.back, key: same }].slice(-40);
          return { key, surfaces: out.workspace.surfaces, back };
        } catch (e) {
          note((e as Error).message, true);
          return was;
        }
      });
    },
    [key, base, as],
  );
  const undo = useCallback(() => {
    const last = state.back.at(-1);
    if (!last) return Promise.resolve("There's nothing to undo here.");
    const out = apply(as(surfaces), last.ops).workspace.surfaces;
    const back = state.back.slice(0, -1);
    keepLocal(key, back.length ? out : null);
    setState({ key, surfaces: out, back });
    return Promise.resolve("Undone.");
  }, [state.back, surfaces, key, as]);
  const reset = useCallback(() => {
    keepLocal(key, null);
    setState({ key, surfaces: null, back: [] });
  }, [key]);
  // Kept in one business, the first when it's about all of them.
  const keep = useCallback((to: string) => {
    void (async () => {
      // Kept before under the same name, it gets the next number.
      for (let n = 1; n <= 9; n++) {
        const name = `${start.name}, mine${n > 1 ? ` ${n}` : ""}`;
        const r = await run({ space: to, act: "workspace", input: { name, surfaces } });
        const at = r?.was === "done" ? / is ready: (\S+?)\.$/.exec(r.says)?.[1] : undefined;
        if (at) {
          reset();
          note(`Kept as “${name}”. It's in your list.`);
          window.location.hash = hashOf(at);
          return;
        }
        if (!(r?.was === "refused" && r.says.startsWith("There's already one"))) return;
      }
    })();
  }, [start, surfaces, reset]);
  return {
    key: start.id, name: start.name, says: start.says, space: space ?? "*", startId: start.id, surfaces, groups: NO_GROUPS, loaded: true, preview: false, failed: null, retry: () => undefined,
    arrange, undo, changed: state.back.length > 0 || state.surfaces !== null, keep, reset, refused: "", late: "", saved: null,
  };
}

export function useSavedEnv(space: string, id: string): Env {
  const ws = useWorkspace(space, id);
  const { view, seen } = ws;
  const surfaces = useMemo(() => view?.surfaces ?? [], [view]);
  const groups = useMemo(() => new Map(ws.groups.map((g) => [g.kind, g])), [ws.groups]);
  const all = surfaces.some((s) => s.look?.space === "*");
  const { arrange: change } = ws;
  const arrange = useCallback(
    (ops: Op[], key?: string) => {
      if (ops.length) change(ops, key);
    },
    [change],
  );
  return {
    key: id, name: view?.name ?? "", says: "", space: all ? "*" : space, startId: "", surfaces, groups, loaded: Boolean(view), preview: false, failed: view ? null : ws.error, retry: ws.retry,
    arrange, undo: ws.undo, changed: false, keep: null, reset: null, refused: ws.refused ?? "",
    late: ws.unsent ? "Not saved yet. It's trying again." : ws.old !== null ? "Not up to date. It's trying again." : "",
    saved: { space, id, at: ws.at, view: view ?? null, seen: seen ?? null },
  };
}

// What a sentence is making, shown from what's on record while it's still being written down.
export function previewEnv(words: string, surfaces: Surface[], space: string | null): Env {
  return {
    key: "preview", name: words, says: "Keeping it in your list…", space: space ?? "*", startId: "", surfaces, groups: NO_GROUPS, loaded: true, preview: true, failed: null, retry: () => undefined,
    arrange: () => undefined, undo: () => Promise.resolve(""), changed: false, keep: null, reset: null, refused: "", late: "", saved: null,
  };
}
