// Where each signal is in a flow, the steps it took, and whose turn it is (docs/adr/0042). Owns
// flow_items, flow_moves and flow_wakes. Every step is taken by whoever read the step before it, so two
// Tracts working on the same store move a thing once.

import type { Walker } from "../core/flow.ts";
import { json, num, numOrNull, str, strOrNull, type Row, type Sql } from "../shared/sql.ts";

// going: the next pass moves it. waiting: until `due`. agent: an agent's turn. person: a yes. post: said
// yes to, and theirs to post. theirs: up to whoever it's about. done: it arrived. stopped: it ended early, and `why` says how.
export type ItemState = "going" | "waiting" | "agent" | "person" | "post" | "theirs" | "done" | "stopped";
export const LIVE: ItemState[] = ["going", "waiting", "agent", "person", "post", "theirs"];
export interface Item {
  id: number;
  space: string;
  flow: string;
  // The signal's own id, and its sort and name as they were when it started.
  signal: string;
  sort: string;
  name: string;
  // The turn-on it's running under: that want's number.
  turn: number;
  state: ItemState;
  why: string;
  walker: Walker;
  due: string | null;
  // Goes up by one each time it's saved. The step after this one is only taken from here.
  step: number;
  startedAt: string;
  movedAt: string;
}
export interface Move {
  item: number;
  step: number;
  from: string;
  to: string;
  why: string;
  by: string;
  at: string;
}
export type WakeState = "open" | "taken" | "back" | "off";
export interface Wake {
  id: number;
  item: number;
  step: number;
  space: string;
  flow: string;
  turn: number;
  box: string;
  // The work: what to do, or which of these rules fits.
  ask: { job: string } | { judge: string[] };
  state: WakeState;
  // Who has it, until when: a speaker's key, or TRACTS for Tract's own runner.
  key: string;
  by: string;
  until: string | null;
  request: number | null;
  // What it may still cost and what it did, in dollars.
  held: number;
  cost: number | null;
  back: Back | null;
  // The want a person's yes on it goes to, when the box asks first.
  want: number | null;
  madeAt: string;
  takenAt: string | null;
  backAt: string | null;
}
export interface Back {
  says: string;
  // Words that would go to somebody, exactly as they'd read them.
  words?: string;
  url?: string;
  facts?: Record<string, string | number | boolean>;
  // Who to add to the list this box looks after.
  rows?: Record<string, string | number>[];
  // Which of the rules asked about hold.
  fits?: string[];
  failed?: true;
}
export const TRACTS = "tract";
export const refOfItem = (id: number): string => `f${id}`;
export const itemOfRef = (ref: string): number | null => (/^f[1-9]\d{0,14}$/.test(ref) ? Number(ref.slice(1)) : null);

const toItem = (r: Row): Item => ({ id: num(r.id), space: str(r.space), flow: str(r.flow), signal: str(r.signal), sort: str(r.sort), name: str(r.name), turn: num(r.turn), state: str(r.state) as ItemState, why: str(r.why), walker: JSON.parse(str(r.walker)) as Walker, due: strOrNull(r.due), step: num(r.step), startedAt: str(r.started_at), movedAt: str(r.moved_at) });
const toMove = (r: Row): Move => ({ item: num(r.item), step: num(r.step), from: str(r.from_box), to: str(r.to_box), why: str(r.why), by: str(r.by_name), at: str(r.at) });
const toWake = (r: Row): Wake => ({ id: num(r.id), item: num(r.item), step: num(r.step), space: str(r.space), flow: str(r.flow), turn: num(r.turn), box: str(r.box), ask: JSON.parse(str(r.ask)) as Wake["ask"], state: str(r.state) as WakeState, key: str(r.key), by: str(r.by_name), until: strOrNull(r.ends), request: numOrNull(r.request), held: num(r.held), cost: numOrNull(r.cost), back: json<Back | null>(r.back || null, null), want: numOrNull(r.want), madeAt: str(r.made_at), takenAt: strOrNull(r.taken_at), backAt: strOrNull(r.back_at) });
const ISO = `'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'`;
const ITEM = `i.*, to_char(i.due_at at time zone 'utc', ${ISO}) as due`;
const WAKE = `w.*, to_char(w.until at time zone 'utc', ${ISO}) as ends`;

export const createFlowStore = (db: Sql) => ({
  // ---- items
  // Null when this signal has been through this flow already.
  async start(i: Pick<Item, "space" | "flow" | "signal" | "sort" | "name" | "turn" | "walker">): Promise<Item | null> {
    const r = await db.one("insert into flow_items (space, flow, signal, sort, name, turn, state, walker) values (?, ?, ?, ?, ?, ?, 'going', ?) on conflict (space, flow, signal) do nothing returning id", i.space, i.flow, i.signal, i.sort, i.name.slice(0, 300), i.turn, JSON.stringify(i.walker));
    return r ? this.item(num(r.id)) : null;
  },
  async item(id: number): Promise<Item | null> {
    const r = await db.one(`select ${ITEM} from flow_items i where id = ?`, id);
    return r ? toItem(r) : null;
  },
  // All of them unless a limit is asked for: one left out would never move again.
  async items(space: string, o: { flow?: string; live?: boolean; limit?: number } = {}): Promise<Item[]> {
    return (await db.all(`select ${ITEM} from flow_items i where space = ? and (?::text is null or flow = ?) and (not ?::boolean or state in ('going','waiting','agent','person','post','theirs')) order by id desc limit ?`, space, o.flow ?? null, o.flow ?? null, o.live ? "true" : "false", o.limit ?? null)).map(toItem);
  },
  // Saves where it is now, with the step that took it there. False when someone else moved it first, and
  // then nothing is written. Call it inside a transaction with whatever has to happen with it.
  async save(was: Item, now: Pick<Item, "state" | "why" | "walker" | "due"> & { turn?: number }, move?: { to: string; why: string; by: string }): Promise<Item | null> {
    return db.tx(async () => {
      const r = await db.one("update flow_items set state = ?, why = ?, walker = ?, due_at = ?::timestamptz, turn = ?, step = step + 1, moved_at = tract_now() where id = ? and step = ? returning id", now.state, now.why.slice(0, 1000), JSON.stringify(now.walker), now.due, now.turn ?? was.turn, was.id, was.step);
      if (!r) return null;
      if (move) await db.run("insert into flow_moves (item, step, from_box, to_box, why, by_name) values (?, ?, ?, ?, ?, ?)", was.id, was.step + 1, was.walker.at, move.to, move.why.slice(0, 1000), move.by);
      return this.item(was.id);
    });
  },
  async moves(items: number[]): Promise<Move[]> {
    return items.length ? (await db.all("select * from flow_moves where item in (select value::bigint from json_array_elements_text(?::json)) order by id", JSON.stringify(items))).map(toMove) : [];
  },

  // Every signal this flow has ever had: it takes each one once.
  async had(space: string, flow: string): Promise<Set<string>> {
    return new Set((await db.all("select signal from flow_items where space = ? and flow = ?", space, flow)).map((r) => str(r.signal)));
  },

  // ---- passes
  // One pass at a time per product, held until `ends`. False when another process has it.
  async lease(space: string, owner: string, now: number, ms: number): Promise<boolean> {
    return (await db.run("insert into flow_leases (space, owner, ends) values (?, ?, ?) on conflict (space) do update set owner = excluded.owner, ends = excluded.ends where flow_leases.ends < ?", space, owner, new Date(now + ms).toISOString(), new Date(now).toISOString())).changes > 0;
  },
  // Only your own: a pass that ran long doesn't drop the one that took over.
  async unlease(space: string, owner: string): Promise<void> {
    await db.run("delete from flow_leases where space = ? and owner = ?", space, owner);
  },

  // ---- wakes
  async wake(w: Pick<Wake, "item" | "step" | "space" | "flow" | "turn" | "box" | "ask">): Promise<Wake | null> {
    const r = await db.one("insert into flow_wakes (item, step, space, flow, turn, box, ask, state) values (?, ?, ?, ?, ?, ?, ?, 'open') on conflict (item, step) do nothing returning id", w.item, w.step, w.space, w.flow, w.turn, w.box, JSON.stringify(w.ask));
    return r ? this.oneWake(num(r.id)) : null;
  },
  async oneWake(id: number): Promise<Wake | null> {
    const r = await db.one(`select ${WAKE} from flow_wakes w where id = ?`, id);
    return r ? toWake(r) : null;
  },
  async wakes(space: string, o: { flow?: string; state?: WakeState[]; items?: number[]; turn?: number } = {}): Promise<Wake[]> {
    return (await db.all(`select ${WAKE} from flow_wakes w where space = ? and (?::text is null or flow = ?) and (?::text is null or state in (select json_array_elements_text(?::json))) and (?::text is null or item in (select value::bigint from json_array_elements_text(?::json))) and (?::bigint is null or turn = ?) order by id`, space, o.flow ?? null, o.flow ?? null, o.state ? "y" : null, JSON.stringify(o.state ?? []), o.items ? "y" : null, JSON.stringify(o.items ?? []), o.turn ?? null, o.turn ?? null)).map(toWake);
  },
  // One agent gets it: open, or taken by someone whose hour is up. False when somebody has it. What was
  // set aside for whoever let the hour run out counts as spent.
  async take(id: number, who: { key: string; by: string; ms: number; request?: number; held?: number }): Promise<boolean> {
    return (await db.run("update flow_wakes set state = 'taken', key = ?, by_name = ?, until = now() + (?::double precision * interval '1 millisecond'), request = ?, cost = coalesce(cost, 0) + held, held = ?, taken_at = tract_now() where id = ? and (state = 'open' or (state = 'taken' and until < now()))", who.key, who.by, who.ms, who.request ?? null, who.held ?? 0, id)).changes > 0;
  },
  // Turned on again with this still going on: what it costs counts against the new turn-on.
  async carry(item: number, turn: number): Promise<void> {
    await db.run("update flow_wakes set turn = ? where item = ? and (state in ('open', 'taken') or request is not null)", turn, item);
  },
  // Handed back once. `key` null: whoever has it. A run Tract started (`request`) isn't priced yet, so
  // what was set aside for it stays set aside until `settle` says what it cost.
  async handBack(id: number, key: string | null, back: Back, cost: number | null = null): Promise<boolean> {
    return (await db.run("update flow_wakes set state = 'back', back = ?, cost = coalesce(cost, 0) + case when request is null then coalesce(?::double precision, held) else 0 end, held = case when request is null then 0 else held end, back_at = tract_now() where id = ? and state = 'taken' and (?::text is null or key = ?)", JSON.stringify(back), cost, id, key, key)).changes > 0;
  },
  // The run that handed it back is over. A cost nobody knows counts as all that was set aside.
  async settle(id: number, cost: number | null): Promise<void> {
    await db.run("update flow_wakes set cost = coalesce(cost, 0) + coalesce(?::double precision, held), held = 0, request = null where id = ? and state = 'back' and request is not null", cost, id);
  },
  // Let go without doing it: what it cost stays counted, and somebody else can take it.
  async letGo(id: number, cost: number): Promise<boolean> {
    return (await db.run("update flow_wakes set state = 'open', key = '', by_name = '', until = null, request = null, cost = coalesce(cost, 0) + ?, held = 0 where id = ? and state = 'taken'", cost, id)).changes > 0;
  },
  // The agent Tract had on a called-off wake has been told to stop.
  async stopped(id: number): Promise<void> {
    await db.run("update flow_wakes set request = null where id = ? and state = 'off'", id);
  },
  async callOff(id: number, cost = 0): Promise<void> {
    await db.run("update flow_wakes set state = 'off', cost = coalesce(cost, 0) + ?, held = 0 where id = ? and state in ('open', 'taken')", cost, id);
  },
  // The words changed or the ask did: which want a person's yes now goes to, and what it says.
  async asked(id: number, want: number | null, back?: Back): Promise<void> {
    await db.run("update flow_wakes set want = ?, back = coalesce(?::text, back) where id = ?", want, back ? JSON.stringify(back) : null, id);
  },
  // What each turn has cost and could still cost.
  async money(space: string, turn: number): Promise<{ spent: number; held: number }> {
    return (await this.moneyByTurn(space)).get(turn) ?? { spent: 0, held: 0 };
  },
  // Every turn in one read: each flow's money is shown together.
  async moneyByTurn(space: string): Promise<Map<number, { spent: number; held: number }>> {
    return new Map((await db.all("select turn, coalesce(sum(cost), 0) as spent, coalesce(sum(held), 0) as held from flow_wakes where space = ? group by turn", space)).map((r) => [num(r.turn), { spent: num(r.spent), held: num(r.held) }]));
  },
  // What agents have cost each flow in all, every time it was on.
  async costByFlow(space: string): Promise<Map<string, number>> {
    return new Map((await db.all("select flow, coalesce(sum(cost), 0) as spent from flow_wakes where space = ? group by flow", space)).map((r) => [str(r.flow), num(r.spent)]));
  },
  // How many signals each flow has taken in over the last 24 hours.
  async startedToday(space: string, flow: string): Promise<number> {
    return (await this.takenToday(space)).get(flow) ?? 0;
  },
  async takenToday(space: string): Promise<Map<string, number>> {
    return new Map((await db.all("select flow, count(*) as n from flow_items where space = ? and started_at::timestamp > (now() at time zone 'utc') - interval '24 hours' group by flow", space)).map((r) => [str(r.flow), num(r.n)]));
  },
  // Every signal of one sort that has been acted on, in any of these spaces: what the track record is made of.
  async acted(sorts: string[], spaces: string[] | null): Promise<Pick<Item, "id" | "space" | "sort" | "state" | "startedAt">[]> {
    return (await db.all("select distinct i.id, i.space, i.sort, i.state, i.started_at from flow_items i join flow_wakes w on w.item = i.id and w.state = 'back' where i.sort in (select json_array_elements_text(?::json)) and (?::text is null or i.space in (select json_array_elements_text(?::json)))", JSON.stringify(sorts), spaces ? "y" : null, JSON.stringify(spaces ?? []))).map((r) => ({ id: num(r.id), space: str(r.space), sort: str(r.sort), state: str(r.state) as ItemState, startedAt: str(r.started_at) }));
  },
});
export type FlowStore = ReturnType<typeof createFlowStore>;
