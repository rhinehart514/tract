// Readings: numbers from connected tools, each measuring one node on the map
// (visits to a page, signups from a listing). Every reading is kept; the map shows
// the latest per label beside the one before it, and its recent history, over the same period.

import type { Reading } from "../core/types.ts";
import { num, numOrNull, str, type Sql } from "../shared/sql.ts";

export interface ReadingInput {
  product: string;
  nodeId: string;
  label: string;
  value: number;
  period: string;
  source: string;
}

export interface Readings {
  record(r: ReadingInput): Promise<Reading>;
  latest(product: string): Promise<Record<string, Reading[]>>;
}

export const createReadings = (db: Sql): Readings => {
  const latest = async (product: string): Promise<Record<string, Reading[]>> => {
    const rows = await db.all(
      `select r.*, (select value from signal_readings p where p.product = r.product and p.node_id = r.node_id and p.label = r.label and p.period = r.period and p.id < r.id order by p.id desc limit 1) as before
       from signal_readings r
       where r.product = ? and r.id in (select max(id) from signal_readings where product = ? group by node_id, label)
       order by r.id desc`,
      product,
      product,
    );
    const out: Record<string, Reading[]> = {};
    for (const r of rows) {
      const history = (await db.all("select value from signal_readings where product = ? and node_id = ? and label = ? and period = ? and id <= ? order by id desc limit 12", product, r.node_id ?? "", r.label ?? "", r.period ?? "", r.id ?? 0))
        .map((h) => num(h.value))
        .reverse();
      const reading: Reading = { nodeId: str(r.node_id), label: str(r.label), value: num(r.value), period: str(r.period), source: str(r.source), at: str(r.at), before: numOrNull(r.before), history };
      (out[reading.nodeId] ??= []).push(reading);
    }
    return out;
  };

  return {
    async record(r) {
      await db.run("insert into signal_readings (product, node_id, label, value, period, source) values (?, ?, ?, ?, ?, ?)", r.product, r.nodeId, r.label.trim(), r.value, r.period.trim(), r.source.trim());
      const mine = (await latest(r.product))[r.nodeId]?.find((x) => x.label === r.label.trim());
      if (!mine) throw new Error("The reading wasn't stored.");
      return mine;
    },
    latest,
  };
};
