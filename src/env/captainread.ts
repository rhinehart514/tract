// A product's captain as it stands (docs/adr/0069): whether it's on and its limits, read from what a person
// said yes to, and its log. Turning it on is the one thing that counts; nothing stored here can do it.

import { z } from "zod";
import type { Gtm } from "../app.ts";
import { A_DAY_USD, CAPTAIN_MARK, JOB_KINDS, JOBS_A_DAY, type JobKind, type Noticed, type Room, type Work } from "../core/captain.ts";
import { json, num, numOrNull, str, strOrNull, type Row } from "../shared/sql.ts";
import type { Speaker } from "./said.ts";

export const CAPTAIN_KEY = "captain";
// It reads and sees people in its own product and nowhere else, and it's an agent like any other: it can't
// answer, and nothing it says is a person's.
export const captainOf = (product: string): Speaker => ({ key: CAPTAIN_KEY, who: { name: "Captain", is: "agent" }, publicKey: "", reads: [product], speaks: [product], people: [product] });

export const CaptainIn = z.strictObject({
  a_day: z.number().min(0.5).max(20).default(A_DAY_USD).describe("The most it may use in any 24 hours, in dollars of agent work, its own thinking included").meta({ title: "Most a day, in dollars" }),
  jobs: z.number().int().min(0).max(10).default(JOBS_A_DAY).describe("The most pieces of work it may hand out in any 24 hours. 0: it only watches and tells you").meta({ title: "Most work handed out a day" }),
  may: z.array(z.enum(JOB_KINDS)).max(3).default([...JOB_KINDS]).describe("The kinds of work it may hand out").meta({ title: "What it may hand out" }),
  rules: z.string().trim().max(600).default("").describe("What it must never do, or always do").meta({ title: "Your rules" }),
});
export interface Captain {
  on: boolean;
  paused: boolean;
  // The yes it runs on, who gave it and when. Null when it was never on.
  seq: number | null;
  by: string;
  since: string;
  aDay: number;
  jobsADay: number;
  may: JobKind[];
  rules: string;
}
export const CAPTAIN_SWITCHES = ["captain", "captain-pause", "captain-off"];
const OFF: Captain = { on: false, paused: false, seq: null, by: "", since: "", aDay: A_DAY_USD, jobsADay: JOBS_A_DAY, may: [...JOB_KINDS], rules: "" };
export const readCaptain = async (gtm: Gtm, product: string): Promise<Captain> => {
  const wants = await gtm.statements.wants(product, CAPTAIN_SWITCHES);
  if (!wants.length) return OFF;
  const settled = await gtm.statements.settledBy(wants.map((k) => k.seq));
  const done = wants.flatMap((k) => ((s) => (k.s.is === "want" && s?.yes && s.state === "done" ? [{ seq: k.seq, act: k.s.act, input: k.s.input, s }] : []))(settled.get(k.seq))).sort((a, b) => b.s.order - a.s.order);
  const on = done.find((x) => x.act === "captain");
  const limits = on ? CaptainIn.safeParse(on.input ?? {}) : null;
  const last = done[0];
  if (!on || !last || !limits?.success) return OFF;
  return { on: last.act !== "captain-off", paused: last.act === "captain-pause", seq: on.seq, by: on.s.by, since: on.s.at, aDay: limits.data.a_day, jobsADay: limits.data.jobs, may: limits.data.may, rules: limits.data.rules };
};

// ---- its log: each time it woke, and each piece of work it handed out

export interface Entry {
  id: number;
  what: "turn" | "job";
  at: string;
  endedAt: string | null;
  state: "running" | "done" | "failed" | "stopped";
  woke: Noticed[];
  // What it did, in a line. Of a job: the whole of what was asked.
  did: string;
  why: string;
  tell: string;
  title: string;
  kind: string;
  part: string;
  request: number | null;
  change: number | null;
  // The turn that handed it out, and the job it goes on from.
  turn: number | null;
  after: number | null;
  cap: number;
  cost: number | null;
  result: string;
}
const toEntry = (r: Row): Entry => ({
  id: num(r.id), what: str(r.what) as Entry["what"], at: str(r.at), endedAt: strOrNull(r.ended_at), state: str(r.state) as Entry["state"], woke: json<Noticed[]>(r.woke, []), did: str(r.did), why: str(r.why), tell: str(r.tell),
  title: str(r.title), kind: str(r.kind), part: str(r.part), request: numOrNull(r.request), change: numOrNull(r.change), turn: numOrNull(r.turn), after: numOrNull(r.after), cap: num(r.cap), cost: numOrNull(r.cost), result: str(r.result),
});
export const workIn = (e: Entry): Work | null => (e.what === "job" ? json<Work | null>(e.did, null) : null);

const COLUMNS = { woke: "woke", did: "did", why: "why", tell: "tell", title: "title", kind: "kind", part: "part", request: "request", change: "change", turn: "turn", after: "after", cap: "cap", cost: "cost", result: "result" } as const;
type Writes = Partial<Record<keyof typeof COLUMNS, string | number | null>>;
export const addEntry = async (gtm: Gtm, product: string, what: Entry["what"], v: Writes): Promise<number> => {
  const ks = Object.keys(v) as (keyof typeof COLUMNS)[];
  return num((await gtm.store.one(`insert into env_captain (space, what${ks.map((k) => `, ${COLUMNS[k]}`).join("")}) values (?, ?${ks.map(() => ", ?").join("")}) returning id`, product, what, ...ks.map((k) => v[k] ?? null)))?.id);
};
export const noteEntry = async (gtm: Gtm, id: number, v: Writes): Promise<void> => {
  const ks = Object.keys(v) as (keyof typeof COLUMNS)[];
  if (ks.length) await gtm.store.run(`update env_captain set ${ks.map((k) => `${COLUMNS[k]} = ?`).join(", ")} where id = ?`, ...ks.map((k) => v[k] ?? null), id);
};
// Ends it once: whoever gets here second changes nothing, and hears so.
export const endEntry = async (gtm: Gtm, id: number, state: Exclude<Entry["state"], "running">, v: Writes = {}): Promise<boolean> => {
  const ended = (await gtm.store.run("update env_captain set state = ?, ended_at = tract_now() where id = ? and state = 'running'", state, id)).changes > 0;
  if (ended) await noteEntry(gtm, id, v);
  return ended;
};
export const entriesOf = async (gtm: Gtm, product: string, limit = 60): Promise<Entry[]> => (await gtm.store.all("select * from env_captain where space = ? order by id desc limit ?", product, limit)).map(toEntry);
export const entryOf = async (gtm: Gtm, product: string, id: number): Promise<Entry | null> => ((r) => (r ? toEntry(r) : null))(await gtm.store.one("select * from env_captain where space = ? and id = ?", product, id));

// What it has used in the last 24 hours, over every time it was on: turning it off and on gives back nothing.
// What a run didn't say it cost counts as all it could have.
export const roomOf = async (gtm: Gtm, product: string, c: Pick<Captain, "aDay" | "jobsADay">, now = Date.now()): Promise<Room> => {
  const since = new Date(now - 86_400_000).toISOString().slice(0, 19).replace("T", " ");
  const r = await gtm.store.one(
    `select coalesce(sum(case when state <> 'running' then coalesce(cost, cap) else 0 end), 0) as spent, coalesce(sum(case when state = 'running' then cap else 0 end), 0) as held,
       count(*) filter (where what = 'turn') as turns, count(*) filter (where what = 'job') as jobs from env_captain where space = ? and (at >= ? or state = 'running')`,
    product, since,
  );
  return { spent: Number(r?.spent ?? 0), held: Number(r?.held ?? 0), turns: num(r?.turns), jobs: num(r?.jobs), aDay: c.aDay, jobsADay: c.jobsADay };
};

// Requests that are the captain's own: its turns, and the work it handed out.
export const ownRequests = async (gtm: Gtm, product: string): Promise<Set<number>> =>
  new Set((await gtm.store.all("select request from env_captain where space = ? and request is not null order by id desc limit 400", product)).map((r) => num(r.request)));
export const turnText = (id: number): string => `${CAPTAIN_MARK}\nRead what happened and decide (turn ${id}).`;
