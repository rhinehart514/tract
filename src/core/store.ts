// The workspace store: where everything that isn't strategy lives (people, evidence, outcomes,
// requests, activity). Strategy stays in each product's .tract file (docs/adr/0011). This is the
// contract every store keeps, so the backing database can change without touching the contexts:
// PGlite on one person's machine today, a studio's shared Postgres later (docs/adr/0017).
//
// The dialect is Postgres. Parameters are written `?` and bound in order. Values in and out are
// text, numbers or null: JSON lives in text columns, flags in integer columns (0 or 1).

export type Value = string | number | null;
export type Row = Record<string, Value>;

export interface WorkspaceStore {
  // Every row a query returns.
  all(sql: string, ...params: Value[]): Promise<Row[]>;
  // The first row, or undefined.
  one(sql: string, ...params: Value[]): Promise<Row | undefined>;
  // A statement for its effect: how many rows it changed. Use `returning` with one() for new ids.
  run(sql: string, ...params: Value[]): Promise<{ changes: number }>;
  // One transaction: every statement inside `fn` commits together or not at all, and no other
  // writer (in this process or another) lands in between. A tx inside a tx joins the outer one.
  tx<T>(fn: () => Promise<T>): Promise<T>;
  // Called after a commit changed a table, with the table's name. Returns the unsubscribe.
  changes(listener: (table: string) => void): Promise<() => Promise<void>>;
  // Where the data lives, in words (a folder, "memory"), for messages to a person.
  readonly where: string;
  close(): Promise<void>;
}
