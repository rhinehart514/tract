// What has been said through the protocol, by whom, and what became of it (docs/adr/0036). Owns
// env_statements, env_keys and env_settled. A statement is kept word for word and never changed; what
// it means is worked out when someone looks.

import { createHash, randomBytes } from "node:crypto";
import type { Change, Reading } from "../core/record.ts";
import { redact } from "../core/workask.ts";
import { addressOf, partsOfAddress } from "../protocol/client.ts";
import { canonical } from "../protocol/sign.ts";
import type { Day, Pack, Speaks, Statement, Who } from "../protocol/types.ts";
import { GtmError } from "../shared/errors.ts";
import { json, num, str, strOrNull, type Row, type Sql } from "../shared/sql.ts";

// Whoever is on the other end, as Tract knows them: nothing here comes from what they say about themselves.
export interface Speaker {
  // What their statements are kept under: "3" for a key, "mcp:Claude Code" for an agent on this machine.
  key: string;
  who: Who;
  // The public half of a key a person signs with; "" for anyone who can't answer.
  publicKey: string;
  // The spaces they may read, speak in, and see people in. Null: all of them.
  reads: string[] | null;
  speaks: string[] | null;
  people: string[] | null;
}
export const allows = (spaces: string[] | null, space: string): boolean => spaces === null || spaces.includes(space);

export interface Kept {
  seq: number;
  key: string;
  by: Who;
  day: Day;
  at: string;
  s: Statement;
}
export type SettledState = "no" | "started" | "approved" | "done" | "failed";
export interface Settled {
  want: number;
  yes: boolean;
  by: string;
  state: SettledState;
  says: string;
  at: string;
  // Which came first, among answers: later is larger.
  order: number;
  // What the yes was over: a plan's digest, or the mark of a yes given ahead. "" when it needed none.
  over: string;
}
export interface GrantedPack {
  // "~" for every product, or the one product it teaches kinds of record to.
  space: string;
  pack: Pack;
  // Who asked for it: its numbers and its acts are theirs to file and do.
  key: string;
  // A person said its numbers may be judged.
  judge: boolean;
  want: number;
}
// A pack's act in a person's words, with whose it is: "run an ad (Ads, which spends money)".
export const packActWords = (packs: GrantedPack[], act: string): string => {
  for (const g of packs) for (const a of g.pack.acts ?? []) if (a.id === act) return `${a.label.charAt(0).toLowerCase()}${a.label.slice(1)} (${g.pack.name}${a.spends ? ", which spends money" : ""})`;
  return act;
};

// An address is a person's, and goes no further than whoever may see people where it was said. What was
// learned about them can.
export const noAddresses = (s: string): string => s.replace(/[^\s@<>()"“”,;:]+@[^\s@<>()"“”,;:]+\.[\p{L}\d-]{2,}/gu, "(an email address)");
export const saidAt = (space: string, seq: number): string => addressOf(space, "said", String(seq));
// The number in what was said's address, written the one way it's given out.
export const seqOf = (id: string): number | null => (/^[1-9]\d{0,14}$/.test(id) ? Number(id) : null);
// An address the one way it's written, however it was typed: one thing has one address.
export const plainAddress = (at: string): string => {
  if (at.split("/").length > 3) throw new GtmError(`An address is up to three parts, each URL-encoded: ${addressOf("acme", "page", "/prices")}. ${at.slice(0, 200)} has more.`, 400, "invalid");
  const { space, kind, id } = partsOfAddress(at);
  return id ? addressOf(space, kind, id) : kind ? addressOf(space, kind) : space ? addressOf(space) : "";
};
// An address in a text, and not the start of a longer one: idea/1 isn't idea/12.
export const names = (text: string, at: string): boolean => {
  for (let i = text.indexOf(at); i >= 0; i = text.indexOf(at, i + 1)) if (!/[\w-]/.test(text[i + at.length] ?? "")) return true;
  return false;
};
// The path a page's address stands for; null when it isn't a page's.
export const pathOfPage = (at: string): string | null => {
  const p = partsOfAddress(at);
  return p.kind === "page" && p.id.startsWith("/") ? p.id : null;
};

const toKept = (r: Row): Kept => ({ seq: num(r.seq), key: str(r.key), by: { name: str(r.name), is: str(r.speaks) as Speaks }, day: str(r.day), at: str(r.said_at), s: JSON.parse(str(r.body)) as Statement });
const toSettled = (r: Row): Settled => ({ want: num(r.want), yes: num(r.yes) === 1, by: str(r.by_name), state: str(r.state) as SettledState, says: str(r.says), at: str(r.at), order: num(r.seq), over: str(r.digest) });
const refOf = (s: Statement): string => plainAddress(s.is === "answer" ? s.to : s.is === "unsay" ? s.of : s.is === "think" ? s.about : s.is === "did" ? (s.for ?? "") : s.is === "want" ? (s.on ?? "") : "");
// Moving things about in a workspace: its own history has them (./workspaces.ts).
const QUIET = new Set(["arrange", "undo-change"]);
const otherWords = (space: string, r: Row): GtmError => new GtmError(`You already said something else with this id [${saidAt(space, num(r.seq))}]. If that's the same thing, it's kept and there's nothing to do. If not, give this one a new id.`, 409, "same_id");
const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");

// What a step carries is whatever a tool was given and gave back, so a key in it never reaches the store.
const clean = (v: unknown): unknown => (typeof v === "string" ? redact(v) : Array.isArray(v) ? v.map(clean) : typeof v === "object" && v !== null ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x)])) : v);
// What was brought in is kept once, taken apart, by whoever keeps those (./broughtstore.ts): here it's
// how long it was and its mark, so the same words are still the same statement.
const marked = (text: string): string => `${text.length.toLocaleString("en-US")} characters, sha256:${hashOf(text)}`;
const bodyOf = (s: Statement): string =>
  canonical(s.is === "want" && s.act === "step" ? { ...s, input: clean(s.input) as Record<string, unknown> } : s.is === "want" && s.act === "import" && typeof s.input?.text === "string" ? { ...s, input: { ...s.input, text: marked(s.input.text) } } : s);
export interface Access {
  key: string;
  name: string;
  is: Speaks;
  // The products it may read and speak in; null is all of them.
  spaces: string[] | null;
  since: string | null;
  endedAt: string | null;
  looks: number;
  said: number;
  last: string | null;
}
export const createSaid = (db: Sql) => {
  const settledBy = async (wants: number[]): Promise<Map<number, Settled>> => new Map((wants.length ? await db.all("select * from env_settled where want in (select value::bigint from json_array_elements_text(?::json))", JSON.stringify(wants)) : []).map((r) => [num(r.want), toSettled(r)]));
  // Everything said in a space, newest first, less what was taken back and the taking back itself.
  // (`at_ref <> ''` below is what lets the partial index be used.)
  // `numbers`: of what was seen, only what carries numbers. `named`: only what says who. `payments`: only what lists some. `open`: only wants nobody has answered.
  const list = async (space: string, o: { is?: Statement["is"][]; before?: number; limit?: number; numbers?: boolean; named?: boolean; payments?: boolean; open?: boolean } = {}): Promise<Kept[]> =>
    (
      await db.all(
        `select * from env_statements e where space = ? and quiet = 0 and is_a in (select json_array_elements_text(?::json)) and seq < ?
           and not exists (select 1 from env_statements u where u.is_a = 'unsay' and u.at_ref <> '' and u.key = e.key and u.at_ref = e.space || '/said/' || e.seq)
           ${o.numbers ? `and (is_a <> 'saw' or body like '%"numbers":[%')` : ""}${o.named ? ` and body like '%"who":%'` : ""}${o.payments ? ` and body like '%"payments":[%'` : ""}${o.open ? " and not exists (select 1 from env_settled s where s.want = e.seq)" : ""}
         order by seq desc limit ?`,
        space,
        JSON.stringify(o.is ?? ["saw", "did", "think", "want", "answer"]),
        o.before ?? Number.MAX_SAFE_INTEGER,
        o.limit ?? 100_000,
      )
    ).map(toKept);
  // Readings of packs' records and guesses at them, oldest first, less what was taken back. What was said
  // never changes, so what's been read is held and only what's new is fetched: thousands of readings are
  // looked through on every one that's added. Counted each time, in case a business was moved or removed.
  const readings = new Map<string, { last: number; seen: number; rows: Kept[] }>();
  const records = async (space: string): Promise<Kept[]> => {
    const had = readings.get(space);
    const [n, fresh, back] = await Promise.all([
      db.one("select count(*) as n from env_statements where space = ? and seq <= ?", space, had?.last ?? 0),
      db.all(`select * from env_statements where space = ? and seq > ? and is_a in ('saw', 'think') and (body like '%"record":{%' or body like '%"fields":{%') order by seq`, space, had?.last ?? 0),
      db.all("select key, at_ref from env_statements where space = ? and is_a = 'unsay' and at_ref <> ''", space),
    ]);
    if (had && num(n?.n) !== had.seen) {
      readings.delete(space);
      return records(space);
    }
    const rows = [...(had?.rows ?? []), ...fresh.map(toKept)];
    const last = rows.at(-1)?.seq ?? 0;
    if (fresh.length) readings.set(space, { last, seen: num((await db.one("select count(*) as n from env_statements where space = ? and seq <= ?", space, last))?.n), rows });
    const taken = new Set(back.map((r) => `${str(r.key)} ${str(r.at_ref)}`));
    return taken.size ? rows.filter((k) => !taken.has(`${k.key} ${saidAt(space, k.seq)}`)) : rows;
  };
  const granted = async (): Promise<GrantedPack[]> => {
    const rows = (await db.all("select e.* from env_statements e join env_settled s on s.want = e.seq where e.is_a = 'want' and (e.body like '%\"act\":\"pack\"%' or e.body like '%\"act\":\"drop-pack\"%') and s.state = 'done' order by s.at, e.seq")).map(toKept);
    const by = new Map<string, GrantedPack>();
    for (const k of rows) {
      if (k.s.is !== "want" || (k.s.act !== "pack" && k.s.act !== "drop-pack")) continue;
      const i = k.s.input as { pack?: Pack; judge?: boolean; id?: string } | undefined;
      if (k.s.act === "drop-pack") by.delete(`${k.s.space} ${i?.id ?? ""}`);
      else if (i?.pack) by.set(`${k.s.space} ${i.pack.id}`, { space: k.s.space, pack: i.pack, key: k.key, judge: i.judge === true, want: k.seq });
    }
    return [...by.values()];
  };
  const packs = async (): Promise<GrantedPack[]> => (await granted()).filter((g) => g.space === "~");
  // The packs that teach one product a kind of record: its own, and those every product has.
  const kindPacks = async (space: string): Promise<GrantedPack[]> => (await granted()).filter((g) => g.pack.kinds?.length && (g.space === "~" || g.space === space));
  return {
    // ---- keys
    async addKey(k: { name: string; is: Speaks; publicKey?: string; spaces?: string[] | null }): Promise<{ token: string; id: number }> {
      const token = `tract_${randomBytes(24).toString("base64url")}`;
      const r = await db.one("insert into env_keys (name, speaks, token_hash, public_key, spaces) values (?, ?, ?, ?, ?) returning id", k.name.trim().slice(0, 60), k.is, hashOf(token), k.is === "person" ? (k.publicKey ?? "") : "", k.spaces ? JSON.stringify(k.spaces) : "");
      return { token, id: num(r?.id) };
    },
    // The same person's key with a new private half: one that was only ever in a page's memory went with
    // the page (the Mac app's). What they said under it stays theirs. Null when there's no such key.
    async turnKey(was: string, publicKey: string): Promise<{ token: string } | null> {
      const token = `tract_${randomBytes(24).toString("base64url")}`;
      const r = await db.one("update env_keys set token_hash = ?, public_key = ? where token_hash = ? and speaks = 'person' and ended_at is null returning id", hashOf(token), publicKey, hashOf(was));
      return r ? { token } : null;
    },
    async endKey(id: number): Promise<void> {
      await db.run("update env_keys set ended_at = tract_now() where id = ? and ended_at is null", id);
    },
    async keys(): Promise<{ id: number; name: string; is: Speaks; spaces: string[] | null; madeAt: string; endedAt: string | null }[]> {
      return (await db.all("select * from env_keys order by id")).map((r) => ({ id: num(r.id), name: str(r.name), is: str(r.speaks) as Speaks, spaces: r.spaces ? json<string[]>(r.spaces, []) : null, madeAt: str(r.made_at), endedAt: strOrNull(r.ended_at) }));
    },
    async speaker(token: string): Promise<Speaker | null> {
      const r = token ? await db.one("select * from env_keys where token_hash = ? and ended_at is null", hashOf(token)) : undefined;
      if (!r) return null;
      const spaces = r.spaces ? json<string[]>(r.spaces, []) : null;
      return { key: str(r.id), who: { name: str(r.name), is: str(r.speaks) as Speaks }, publicKey: str(r.public_key), reads: spaces, speaks: spaces, people: spaces };
    },

    // ---- who looked at what (docs/adr/0048)
    async looked(from: Speaker, at: string, kind: string): Promise<void> {
      await db.run("insert into env_looks (key, name, speaks, space, at_ref, kind) values (?, ?, ?, ?, ?, ?)", from.key, from.who.name, from.who.is, at ? partsOfAddress(at).space : "", at, kind);
    },
    // Everyone who has looked or spoken, or can: each key, and each agent on this computer by the name it gives.
    async access(space?: string): Promise<Access[]> {
      const here = space === undefined ? "" : "where space in (?, '')";
      const p = space === undefined ? [] : [space];
      const [keys, looks, spoke] = await Promise.all([
        db.all("select * from env_keys where speaks <> 'person' order by id"),
        db.all(`select key, max(name) as name, max(speaks) as speaks, count(*) as n, max(at) as last from env_looks ${here} group by key`, ...p),
        db.all(`select key, max(name) as name, max(speaks) as speaks, count(*) as n, max(said_at) as last from env_statements where speaks <> 'person' ${space === undefined ? "" : "and space = ?"} group by key`, ...p),
      ]);
      const by = new Map<string, Access>();
      for (const r of keys) {
        const spaces = r.spaces ? json<string[]>(r.spaces, []) : null;
        if (space !== undefined && spaces && !spaces.includes(space)) continue;
        by.set(str(r.id), { key: str(r.id), name: str(r.name), is: str(r.speaks) as Speaks, spaces, since: str(r.made_at), endedAt: strOrNull(r.ended_at), looks: 0, said: 0, last: null });
      }
      const of = (r: Row): Access => {
        let a = by.get(str(r.key));
        if (!a) by.set(str(r.key), (a = { key: str(r.key), name: str(r.name), is: str(r.speaks) as Speaks, spaces: null, since: null, endedAt: null, looks: 0, said: 0, last: null }));
        if (str(r.last) > (a.last ?? "")) a.last = str(r.last);
        return a;
      };
      for (const r of looks) of(r).looks = num(r.n);
      for (const r of spoke) of(r).said = num(r.n);
      return [...by.values()].sort((a, b) => (b.last ?? b.since ?? "").localeCompare(a.last ?? a.since ?? ""));
    },
    // What one of them read and said, newest first.
    async trail(key: string, limit = 100, space?: string): Promise<{ at: string; did: "looked" | "said"; what: string }[]> {
      return (
        await db.all(
          `select * from (select at, 'looked' as did, case when at_ref = '' then 'everything' else at_ref end || case when kind = '' then '' else ', kind ' || kind end as what, id as n from env_looks where key = ? and (?::text is null or space in (?, ''))
             union all select said_at as at, 'said' as did, space || '/said/' || seq as what, seq as n from env_statements where key = ? and (?::text is null or space = ?)) t order by at desc, n desc limit ?`,
          key, space ?? null, space ?? "", key, space ?? null, space ?? "", limit,
        )
      ).map((r) => ({ at: str(r.at), did: str(r.did) as "looked" | "said", what: str(r.what) }));
    },

    // ---- statements
    // The same id with the same words is the same statement; with other words it's refused.
    async keep(from: Speaker, s: Statement, today: Day): Promise<{ seq: number; had: boolean }> {
      const body = bodyOf(s);
      const r = await db.one("insert into env_statements (space, id, key, name, speaks, is_a, at_ref, body, day, quiet) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) on conflict (key, id) do nothing returning seq", s.space, s.id, from.key, from.who.name, from.who.is, s.is, refOf(s), body, today, s.is === "want" && QUIET.has(s.act) ? 1 : 0);
      if (r) return { seq: num(r.seq), had: false };
      const was = await db.one("select space, seq, body from env_statements where key = ? and id = ?", from.key, s.id);
      if (was && str(was.body) !== body) throw otherWords(str(was.space), was);
      return { seq: num(was?.seq), had: true };
    },
    // Whether this very statement is already here, by its place. Other words under its id are refused.
    async had(from: Speaker, s: Statement): Promise<number | null> {
      const was = await db.one("select space, seq, body from env_statements where key = ? and id = ?", from.key, s.id);
      if (was && str(was.body) !== bodyOf(s)) throw otherWords(str(was.space), was);
      return was ? num(was.seq) : null;
    },
    list,
    // Wants of these acts only, newest first, less what was taken back: a month of asks is never read whole.
    async wants(space: string, acts: string[], items?: number[]): Promise<Kept[]> {
      return (
        await db.all(
          `select * from env_statements e where space = ? and is_a = 'want' and (body::json->>'act') in (select json_array_elements_text(?::json))
             and (?::text is null or (body::json->'input'->>'item') in (select json_array_elements_text(?::json)))
             and not exists (select 1 from env_statements u where u.is_a = 'unsay' and u.at_ref <> '' and u.key = e.key and u.at_ref = e.space || '/said/' || e.seq)
           order by seq desc`,
          space,
          JSON.stringify(acts),
          items ? "y" : null,
          JSON.stringify((items ?? []).map(String)),
        )
      ).map(toKept);
    },
    // The same across every business at once, so reading fifty is one question, not fifty.
    async wantsIn(spaces: string[], acts: string[]): Promise<Kept[]> {
      return (
        await db.all(
          `select * from env_statements e where space in (select json_array_elements_text(?::json)) and is_a = 'want' and (body::json->>'act') in (select json_array_elements_text(?::json))
             and not exists (select 1 from env_statements u where u.is_a = 'unsay' and u.at_ref <> '' and u.key = e.key and u.at_ref = e.space || '/said/' || e.seq)
           order by seq desc`,
          JSON.stringify(spaces),
          JSON.stringify(acts),
        )
      ).map(toKept);
    },
    // Words read and things that happened with who said them, across businesses.
    async namedIn(spaces: string[]): Promise<Kept[]> {
      return (
        await db.all(
          `select * from env_statements e where space in (select json_array_elements_text(?::json)) and is_a = 'saw' and quiet = 0 and body like '%"who":%'
             and not exists (select 1 from env_statements u where u.is_a = 'unsay' and u.at_ref <> '' and u.key = e.key and u.at_ref = e.space || '/said/' || e.seq)
           order by seq desc`,
          JSON.stringify(spaces),
        )
      ).map(toKept);
    },
    async one(space: string, seq: number): Promise<Kept | null> {
      const r = await db.one("select * from env_statements where space = ? and seq = ?", space, seq);
      return r ? toKept(r) : null;
    },
    // What was said about, for or in answer to one address, oldest first.
    async about(at: string): Promise<Kept[]> {
      const p = partsOfAddress(at);
      return (await list(p.space)).filter((k) => refOf(k.s) === at || (k.s.is === "want" && k.s.for !== undefined && plainAddress(k.s.for) === at)).reverse();
    },
    async unsaid(at: string): Promise<boolean> {
      return (await db.one("select 1 as one from env_statements where is_a = 'unsay' and at_ref <> '' and at_ref = ?", at)) !== undefined;
    },

    // ---- what became of a want
    settledBy,
    // The first answer is the answer: false when there already was one.
    async settle(want: number, a: { yes: boolean; by: string; digest: string; state: SettledState }): Promise<boolean> {
      return (await db.run("insert into env_settled (want, yes, by_name, digest, state) values (?, ?, ?, ?, ?) on conflict (want) do nothing", want, a.yes ? 1 : 0, a.by, a.digest, a.state)).changes > 0;
    },
    async became(want: number, state: SettledState, says: string): Promise<void> {
      await db.run("update env_settled set state = ?, says = ? where want = ?", state, says.slice(0, 1000), want);
    },
    // How many asks one standing yes has covered in the last hours.
    async settledUnder(mark: string, hours: number): Promise<number> {
      return num((await db.one("select count(*) as n from env_settled where digest = ? and at >= ?", mark, new Date(Date.now() - hours * 3_600_000).toISOString().slice(0, 19).replace("T", " ")))?.n);
    },
    // What was thought in any space, newest first, less what was taken back.
    async thoughts(limit = 1000): Promise<Kept[]> {
      return (await db.all("select * from env_statements e where is_a = 'think' and not exists (select 1 from env_statements u where u.is_a = 'unsay' and u.at_ref <> '' and u.key = e.key and u.at_ref = e.space || '/said/' || e.seq) order by seq desc limit ?", limit)).map(toKept);
    },
    packs,
    granted,
    kindPacks,
    records,

    // What the record judges with: changes anyone said they made, and numbers from a pack a person
    // trusted, filed by the one who asked for it. Worked out on read, so taking either back is enough.
    async forRecord(product: string, site: string | null): Promise<{ mark: string; read: string; changes: Change[]; readings: Reading[] }> {
      const [m, granted, said] = await Promise.all([db.one("select (select coalesce(max(seq), 0) from env_statements) as s, (select max(at) from env_settled) as t"), packs(), list(product, { is: ["did", "saw"], numbers: true })]);
      const readings = new Map<string, Reading>();
      let read = "";
      for (const k of [...said].reverse()) {
        if (k.s.is !== "saw" || !k.s.numbers || !site) continue;
        for (const n of k.s.numbers) {
          const g = granted.find((x) => x.judge && x.key === k.key && x.pack.metrics?.some((y) => y.id === n.metric));
          const metric = g?.pack.metrics?.find((y) => y.id === n.metric);
          if (!g || metric?.adds !== "sum" || metric.good !== "up") continue;
          const about = n.about ? pathOfPage(n.about) : "";
          if (about === null) continue;
          if (k.day > read) read = k.day;
          readings.set(`${n.metric}\x1f${about}\x1f${n.day}`, { site, source: g.pack.name, metric: metric.many, about, day: n.day, value: n.value });
        }
      }
      // Carrying out something asked for is only a change to the product when it says which pages it changed.
      const changes = said.flatMap((k): Change[] => (k.s.is === "did" && !k.s.failed && (!k.s.for || k.s.about?.length) ? [{ id: `s${k.seq}`, day: k.s.day, says: k.s.says, about: (k.s.about ?? []).flatMap((a) => pathOfPage(a) ?? []), source: k.by.name, told: k.day }] : []));
      return { mark: `${num(m?.s)} ${str(m?.t)}`, read, changes, readings: [...readings.values()] };
    },
  };
};
export type Said = ReturnType<typeof createSaid>;
