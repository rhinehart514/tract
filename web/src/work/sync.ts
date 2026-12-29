// A workspace as it's being changed: what the server last said, with every change it hasn't been seen
// to have yet played over it. So a drag shows at once, somebody else's change still arrives under it,
// and nothing is lost when the line drops. Pure: how to send and how to read again are given to it.

import { arrange, type Op, type Patch, type Workspace } from "../../../src/core/workspace.ts";

export interface Pending {
  // Also the statement's id, so sending it again after a dropped line is one change.
  id: string;
  ops: Op[];
  // Calls with the same key within a moment of each other are one change.
  key?: string;
  // Still gathering: not to be sent yet.
  holding: boolean;
  // On its way: nothing more is added to it.
  sent: boolean;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const withIds = (v: unknown): v is { id: string }[] => Array.isArray(v) && v.length > 0 && v.every((x) => isRecord(x) && typeof x.id === "string");
// Two patches as one, the later winning. A null stays a null: it still takes the field away.
export const mergePatch = (a: unknown, b: unknown): unknown => {
  if (withIds(a) && withIds(b)) {
    const out = [...a] as Record<string, unknown>[];
    for (const x of b as Record<string, unknown>[]) {
      const i = out.findIndex((y) => y.id === x.id);
      if (i < 0) out.push(x);
      else out[i] = x.gone === true || out[i]?.gone === true ? x : (mergePatch(out[i], x) as Record<string, unknown>);
    }
    return out;
  }
  if (isRecord(a) && isRecord(b)) {
    const out: Record<string, unknown> = { ...a };
    for (const [k, v] of Object.entries(b)) out[k] = v === null || !(k in out) ? v : mergePatch(out[k], v);
    return out;
  }
  return b;
};

// Words typed over words somebody else has since changed are a change of their own.
const joins = (a: { set: Patch; over?: string }, b: { set: Patch; over?: string }) => a.set.text === undefined || b.over === undefined || b.over === a.set.text;
// A set on something already being set joins it, unless a move, put or drop came between.
export const joinOps = (had: Op[], more: Op[]): Op[] => {
  const out = [...had];
  for (const op of more) {
    const last = out.at(-1);
    if ("set" in op && last && "set" in last && last.set.id === op.set.id && joins(last, op)) out[out.length - 1] = { set: mergePatch(last.set, op.set) as Patch, ...((over) => (over === undefined ? {} : { over }))(last.over ?? op.over) };
    else if ("move" in op && last && "move" in last && last.move === op.move) out[out.length - 1] = op;
    else out.push(op);
  }
  return out;
};

// One at a time, and whatever no longer fits (somebody else took that surface away) is passed over.
export const replay = (server: Workspace, queue: Pending[]): Workspace => {
  let w = server;
  for (const p of queue)
    for (const op of p.ops) {
      try {
        w = arrange(w, [op]).workspace;
      } catch {
        // It's gone: there's nothing to change.
      }
    }
  return w;
};

export interface State {
  server: Workspace | null;
  queue: Pending[];
  // What the screen draws.
  view: Workspace | null;
  // Why the last change wasn't taken. It's off the screen again.
  refused: string | null;
  // The line is down: what's in the queue waits.
  unsent: boolean;
}

export interface Wire {
  // Says why when it's refused. Throws when it couldn't be said at all.
  send: (id: string, ops: Op[]) => Promise<{ refused: string } | null>;
  // As it is now, read fresh.
  read: () => Promise<Workspace | null>;
  newId: () => string;
}

export const SETTLE = 300;
export const RETRY = 2000;

export const createSync = (wire: Wire) => {
  let state: State = { server: null, queue: [], view: null, refused: null, unsent: false };
  const subs = new Set<() => void>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  let sending: Promise<void> | null = null;
  let retry: ReturnType<typeof setTimeout> | undefined;
  // What the server said while a change was on its way: it may have that change in it already, and playing
  // the change over it again would say it twice. It's taken in once the change has been answered.
  let held: Workspace | null = null;
  let away = false;

  const set = (next: Partial<State>) => {
    const s = { ...state, ...next };
    if (next.server !== undefined || next.queue !== undefined) s.view = s.server && replay(s.server, s.queue);
    state = s;
    for (const f of subs) f();
  };
  // Older than what's here: an answer that was on its way before the change after it.
  const see = (w: Workspace | null) => {
    if (!w || (state.server && w.n < state.server.n)) return;
    if (state.server && away) {
      if (!held || w.n >= held.n) held = w;
    } else set({ server: w });
  };
  const release = (id: string) => {
    clearTimeout(timers.get(id));
    timers.delete(id);
    set({ queue: state.queue.map((p) => (p.id === id ? { ...p, holding: false } : p)) });
  };
  const run = async (): Promise<void> => {
    for (;;) {
      const head = state.queue[0];
      if (!head || head.holding) return;
      set({ queue: state.queue.map((p) => (p.id === head.id ? { ...p, sent: true } : p)) });
      away = true;
      try {
        const r = await wire.send(head.id, head.ops);
        // Read again before letting go of it, so the change never blinks out between the two.
        const read = r ? null : await wire.read();
        const now = held && (!read || held.n > read.n) ? held : read;
        held = null;
        away = false;
        const queue = state.queue.filter((p) => p.id !== head.id);
        const newer = now && (!state.server || now.n >= state.server.n);
        set({ queue, unsent: false, ...(newer ? { server: now } : {}), ...(r ? { refused: r.refused } : {}) });
      } catch {
        const news = held;
        held = null;
        away = false;
        see(news);
        set({ unsent: true });
        clearTimeout(retry);
        retry = setTimeout(() => void pump(), RETRY);
        return;
      }
    }
  };
  const pump = (): Promise<void> => (sending ??= run().finally(() => (sending = null)));

  return {
    get: (): State => state,
    subscribe(f: () => void) {
      subs.add(f);
      return () => void subs.delete(f);
    },
    see,
    change(ops: Op[], key?: string) {
      const last = state.queue.at(-1);
      let id: string;
      if (key && last && last.key === key && !last.sent) {
        id = last.id;
        set({ queue: [...state.queue.slice(0, -1), { ...last, ops: joinOps(last.ops, ops), holding: true }], refused: null });
      } else {
        // Whatever was still gathering goes first, as it is.
        for (const p of state.queue) if (p.holding) release(p.id);
        id = wire.newId();
        set({ queue: [...state.queue, { id, ops, ...(key ? { key } : {}), holding: Boolean(key), sent: false }], refused: null });
      }
      if (!key) return void pump();
      clearTimeout(timers.get(id));
      timers.set(id, setTimeout(() => {
        release(id);
        void pump();
      }, SETTLE));
    },
    // Everything said, or the line is down. For what has to come after, like an undo.
    async flush(): Promise<boolean> {
      for (const p of state.queue) if (p.holding) release(p.id);
      await pump();
      return state.queue.length === 0;
    },
    async refresh() {
      see(await wire.read());
    },
    forget: () => set({ refused: null }),
  };
};
export type Sync = ReturnType<typeof createSync>;
