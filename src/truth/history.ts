// The board's undo history, in Postgres (board_history, src/shared/schema.ts). Each entry is one
// agent change with the whole board as it was before it, per product and GTM (page), oldest first.
// It used to live in the .tract file; a file that still has some gives it up on first read.

import type { Architecture, BoardChange } from "../core/types.ts";
import { foldBoard, type LegacyBoard } from "../core/fold.ts";
import { json, num, str, type Sql } from "../shared/sql.ts";

export interface HistoryEntry extends BoardChange {
  board: Architecture;
}

export interface BoardHistory {
  // Oldest first.
  list(product: string, page: string): Promise<HistoryEntry[]>;
  // Add one, keeping the newest `keep`.
  push(product: string, page: string, e: HistoryEntry, keep: number): Promise<void>;
  // Mark one kept; false when it isn't there.
  settle(product: string, page: string, at: string): Promise<boolean>;
  // Take away the one change made at `at` (an undo); later ones stay.
  remove(product: string, page: string, at: string): Promise<boolean>;
  // A GTM that's gone takes its history with it.
  drop(product: string, page: string): Promise<void>;
  // Rewrite every board the product's history keeps, on every GTM (a subject merge renames its id).
  rewrite(product: string, f: (board: Architecture) => Architecture): Promise<void>;
}

const toEntry = (r: Record<string, unknown>): HistoryEntry & { id: number } => {
  const list = (v: unknown) => json<string[]>(v as string, []);
  const lines = list(r.lines);
  const moved = list(r.moved);
  const frames = list(r.frames);
  return {
    id: num(r.id as number),
    at: str(r.at as string),
    by: str(r.by as string),
    why: str(r.why as string),
    added: list(r.added),
    changed: list(r.changed),
    removed: list(r.removed),
    kept: list(r.kept),
    ...(lines.length ? { lines } : {}),
    ...(moved.length ? { moved } : {}),
    ...(frames.length ? { frames } : {}),
    ...(num(r.settled as number) ? { settled: true as const } : {}),
    ...(r.run ? { run: str(r.run as string) } : {}),
    board: foldBoard(json<LegacyBoard>(r.board as string, { nodes: [] })),
  };
};

export const createBoardHistory = (db: Sql): BoardHistory => {
  const rows = async (product: string, page: string) => (await db.all("select * from board_history where product = ? and page = ? order by id", product, page)).map((r) => toEntry(r));
  return {
    list: async (product, page) => (await rows(product, page)).map((e) => Object.fromEntries(Object.entries(e).filter(([k]) => k !== "id")) as unknown as HistoryEntry),
    async push(product, page, e, keep) {
      await db.tx(async () => {
        await db.run(
          "insert into board_history (product, page, at, by, why, added, changed, removed, kept, lines, moved, frames, settled, run, board) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
          product,
          page,
          e.at,
          e.by,
          e.why,
          JSON.stringify(e.added),
          JSON.stringify(e.changed),
          JSON.stringify(e.removed),
          JSON.stringify(e.kept),
          JSON.stringify(e.lines ?? []),
          JSON.stringify(e.moved ?? []),
          JSON.stringify(e.frames ?? []),
          e.settled ? 1 : 0,
          e.run ?? null,
          JSON.stringify(e.board),
        );
        await db.run("delete from board_history where product = ? and page = ? and id not in (select id from board_history where product = ? and page = ? order by id desc limit ?)", product, page, product, page, keep);
      });
    },
    async settle(product, page, at) {
      return (await db.run("update board_history set settled = 1 where product = ? and page = ? and at = ?", product, page, at)).changes > 0;
    },
    async remove(product, page, at) {
      return (await db.run("delete from board_history where product = ? and page = ? and at = ?", product, page, at)).changes > 0;
    },
    async drop(product, page) {
      await db.run("delete from board_history where product = ? and page = ?", product, page);
    },
    async rewrite(product, f) {
      await db.tx(async () => {
        for (const r of await db.all("select id, board from board_history where product = ?", product)) {
          const was = str(r.board as string);
          const next = JSON.stringify(f(foldBoard(json<LegacyBoard>(was, { nodes: [] }))));
          if (next !== was) await db.run("update board_history set board = ? where id = ?", next, num(r.id as number));
        }
      });
    },
  };
};
