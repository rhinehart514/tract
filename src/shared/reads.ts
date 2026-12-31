// One read asks the store the same things over and over: a screen of what's waiting asked 800 times for
// 110 answers, each a trip to the process that owns the data. Inside sharedReads() a question already
// asked is answered once. It lasts only that one read, and any write made within it forgets it all, so
// nothing is ever said as it was before the read began.

import { AsyncLocalStorage } from "node:async_hooks";
import type { Row, Value, WorkspaceStore } from "../core/store.ts";

interface Scope {
  asked: Map<string, Promise<Row[]>>;
  // Work started by the read and still going after it asks afresh.
  over: boolean;
}
const current = new AsyncLocalStorage<Scope>();

export const sharedReads = async <T>(read: () => Promise<T>): Promise<T> => {
  const scope: Scope = { asked: new Map(), over: false };
  try {
    return await current.run(scope, read);
  } finally {
    scope.over = true;
    scope.asked.clear();
  }
};

const QUESTION = /^\s*select\b/i;

export const sharingReads = (store: WorkspaceStore): WorkspaceStore => {
  const scope = (): Scope | null => ((s) => (s && !s.over ? s : null))(current.getStore());
  const shared = async (sql: string, p: Value[]): Promise<Row[] | null> => {
    const s = scope();
    if (!s) return null;
    if (!QUESTION.test(sql)) {
      s.asked.clear();
      return null;
    }
    const key = `${sql}\0${JSON.stringify(p)}`;
    let rows = s.asked.get(key);
    if (!rows) {
      s.asked.set(key, (rows = store.all(sql, ...p)));
      // A question that failed is asked again by whoever wants it.
      rows.catch(() => s.asked.delete(key));
    }
    // Each caller its own rows: some change what they're given.
    return (await rows).map((r) => ({ ...r }));
  };
  return {
    where: store.where,
    all: async (sql, ...p) => (await shared(sql, p)) ?? store.all(sql, ...p),
    one: async (sql, ...p) => {
      const rows = await shared(sql, p);
      return rows ? rows[0] : store.one(sql, ...p);
    },
    run: async (sql, ...p) => {
      scope()?.asked.clear();
      const r = await store.run(sql, ...p);
      scope()?.asked.clear();
      return r;
    },
    // A transaction reads what it has written so far, so it never shares.
    tx: async (fn) => {
      try {
        return await current.exit(() => store.tx(fn));
      } finally {
        scope()?.asked.clear();
      }
    },
    changes: (listener) => store.changes(listener),
    close: () => store.close(),
  };
};
