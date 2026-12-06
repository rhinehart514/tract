// How the contexts read rows: the workspace store (src/core/store.ts) and small typed readers for
// the values that come back.

import type { Row, Value, WorkspaceStore } from "../core/store.ts";

export type { Row, Value };
export type Sql = WorkspaceStore;

export const str = (v: Value | undefined): string => (v === null || v === undefined ? "" : String(v));
export const strOrNull = (v: Value | undefined): string | null => (v === null || v === undefined ? null : String(v));
export const num = (v: Value | undefined): number => Number(v ?? 0);
export const numOrNull = (v: Value | undefined): number | null => (v === null || v === undefined ? null : Number(v));
export const json = <T>(v: Value | undefined, fallback: T): T => {
  try {
    return v === null || v === undefined ? fallback : (JSON.parse(String(v)) as T);
  } catch {
    // A corrupt JSON column falls back rather than breaking every read of the row.
    return fallback;
  }
};
