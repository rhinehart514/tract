// The board's undo history lives in Postgres (src/truth/history.ts), not in the .tract file, so a spec
// that puts the file back puts the history back too, through the store host the server uses.
import { RUN_DIR } from "../playwright.config.ts";
import type { Row, WorkspaceStore } from "../src/core/store.ts";
import { connectStore } from "../src/shared/storehost.ts";

let store: Promise<WorkspaceStore> | null = null;
const db = () => (store ??= connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` }));
const COLUMNS = ["id", "product", "page", "at", "by", "why", "added", "changed", "removed", "kept", "lines", "moved", "settled", "run", "board"] as const;

export const history = {
  snapshot: async (): Promise<Row[]> => (await db()).all("select * from board_history order by id"),
  async restore(rows: Row[]): Promise<void> {
    const s = await db();
    await s.tx(async () => {
      await s.run("delete from board_history");
      for (const r of rows) await s.run(`insert into board_history (${COLUMNS.join(", ")}) overriding system value values (${COLUMNS.map(() => "?").join(", ")})`, ...COLUMNS.map((c) => r[c] ?? null));
    });
  },
  // Claude's changes as they land: waiting for the person's keep.
  unsettle: async (): Promise<void> => void (await (await db()).run("update board_history set settled = 0")),
  settled: async (): Promise<number> => Number((await (await db()).one("select count(*) as n from board_history where settled = 1"))?.n ?? 0),
};
