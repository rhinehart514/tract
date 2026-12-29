// The pages Cofork put live, and what opening each one last found. Owns env_live.

import { randomUUID } from "node:crypto";
import type { Host } from "../core/live.ts";
import type { Day, Who } from "../protocol/types.ts";
import { realHosting, type Hosting } from "../signal/live.ts";
import { json, num, str, type Row, type Sql } from "../shared/sql.ts";

// coming: on its way down, and said to be down only once that's been seen from outside.
export type LiveState = "going" | "up" | "down" | "changed" | "coming" | "away";
export interface Live {
  space: string;
  // Its name on the host, and what its links carry, so what comes back counts by it.
  name: string;
  host: Host;
  title: string;
  url: string;
  // The surface it was made in, and which version of it is out there.
  surface: string;
  page: string;
  mark: string;
  // The version that was there until this one, so an update that stopped halfway is told from a stranger's page.
  before: string;
  // What the host calls the place Cofork made. Only that very one is ever written to again.
  whose: string;
  links: string[];
  state: LiveState;
  says: string;
  by: Who;
  day: Day;
  checked: string;
}
const liveOf = (r: Row): Live => ({ space: str(r.space), name: str(r.name), host: str(r.host) as Host, title: str(r.title), url: str(r.url), surface: str(r.surface), page: str(r.page), mark: str(r.mark), before: str(r.before), whose: str(r.whose), links: json<string[]>(r.links, []), state: str(r.state) as LiveState, says: str(r.says), by: { name: str(r.by_name), is: str(r.speaks) as Who["is"] }, day: str(r.day), checked: str(r.checked_at) });

const SOON = 10 * 60_000;
const LATER = 6 * 3_600_000;
// How long a name is one publish's alone without a word from it. It says so every minute, so one that was
// killed gives the name back soon.
const HOLD = 3 * 60_000;
const until = (): string => new Date(Date.now() + HOLD).toISOString();

export interface Turn {
  was: Live | null;
  // Kept only while the turn is still this one's.
  keep(l: Live): Promise<void>;
  // Given back. `forget`: nothing went out, so it's as if it was never asked.
  end(forget?: boolean): Promise<void>;
}
export const createLiveStore = (db: Sql, hosting: Hosting = realHosting) => {
  const read = async (name: string): Promise<Live | null> => {
    const r = await db.one("select * from env_live where name = ?", name);
    return r ? liveOf(r) : null;
  };
  return {
    hosting,
    list: async (space: string): Promise<Live[]> => (await db.all("select * from env_live where space = ? order by at desc, name", space)).map(liveOf),
    // A name is one page on a host, whichever business it's for.
    read,
    // One publish or take-down of a name at a time, whichever process it's in. "taken": another business or
    // host has the name. "busy": something is going on with it now.
    turn: (first: Live): Promise<Turn | "taken" | "busy"> =>
      db.tx(async () => {
        const now = new Date().toISOString();
        const id = randomUUID();
        await db.run("insert into env_live (name, space, host, title, page, mark, state, says, by_name, speaks, day) values (?, ?, ?, ?, ?, ?, 'going', ?, ?, ?, ?) on conflict (name) do nothing", first.name, first.space, first.host, first.title, "", "", first.says, first.by.name, first.by.is, first.day);
        const got = await db.one("update env_live set held = ?, held_until = ? where name = ? and space = ? and host = ? and held_until < ? returning *", id, until(), first.name, first.space, first.host, now);
        if (!got) return ((r) => (r && (r.space !== first.space || r.host !== first.host) ? "taken" : "busy"))(await read(first.name));
        const was = str(got.mark) ? liveOf(got) : null;
        const timer = setInterval(() => { db.run("update env_live set held_until = ? where name = ? and held = ?", until(), first.name, id).catch(() => undefined); }, 60_000);
        timer.unref();
        return {
          was,
          async keep(l) {
            await db.run("update env_live set title = ?, url = ?, surface = ?, page = ?, mark = ?, before = ?, whose = ?, links = ?, state = ?, says = ?, by_name = ?, speaks = ?, day = ?, checked_at = ? where name = ? and held = ?", l.title, l.url, l.surface, l.page, l.mark, l.before, l.whose, JSON.stringify(l.links), l.state, l.says, l.by.name, l.by.is, l.day, l.checked, l.name, id);
          },
          async end(forget = false) {
            clearInterval(timer);
            if (forget && !was) await db.run("delete from env_live where name = ? and held = ?", first.name, id);
            else await db.run("update env_live set held = '', held_until = '' where name = ? and held = ?", first.name, id);
          },
        } satisfies Turn;
      }),
    // Only when it's still the version that was opened, and nobody is putting up another.
    async found(l: Live, state: LiveState, says: string, now = new Date()): Promise<boolean> {
      return num((await db.run("update env_live set state = ?, says = ?, checked_at = ? where name = ? and mark = ? and state <> 'away' and held_until < ?", state, says, now.toISOString(), l.name, l.mark, new Date().toISOString())).changes) > 0;
    },
    // What's due another look: one that isn't right yet soon, one that is a few times a day.
    async due(now = Date.now()): Promise<Live[]> {
      return (await db.all("select * from env_live where state <> 'away' and held_until < ?", new Date(now).toISOString())).map(liveOf).filter((l) => now - (Date.parse(l.checked) || 0) > (l.state === "up" ? LATER : SOON));
    },
  };
};
export type LiveStore = ReturnType<typeof createLiveStore>;
