// How each workspace stands and what was changed in it, by whom. Owns env_workspaces and
// env_workspace_changes. What was asked for is a statement like any other; this is what it came to,
// kept because a person dragging says hundreds of them.

import { arrange, opWords, WorkspaceError, type Op, type Workspace } from "../core/workspace.ts";
import type { Address, Day, Speaks, Who } from "../protocol/types.ts";
import { GtmError } from "../shared/errors.ts";
import { num, numOrNull, str, type Row, type Sql } from "../shared/sql.ts";

export interface KeptWorkspace extends Workspace {
  by: Who;
  day: Day;
  at: string;
}
export interface WorkspaceChange {
  n: number;
  key: string;
  by: Who;
  says: string;
  at: string;
  undone: boolean;
  // It put another one back.
  undoes: number | null;
}
// Refuses a result that wouldn't stand, given what it was before.
type Fits = (after: Workspace, before: Workspace) => void;
type Body = Pick<Workspace, "name" | "goal" | "surfaces" | "away"> & { from: Address | null };
const toKept = (r: Row): KeptWorkspace => ({ id: str(r.id), n: num(r.n), ...(JSON.parse(str(r.body)) as Body), by: { name: str(r.by_name), is: str(r.speaks) as Speaks }, day: str(r.day), at: str(r.at) });
const toChange = (r: Row): WorkspaceChange => ({ n: num(r.n), key: str(r.key), by: { name: str(r.by_name), is: str(r.speaks) as Speaks }, says: str(r.says), at: str(r.at), undone: numOrNull(r.undone_by) !== null, undoes: numOrNull(r.undoes) });

export const createWorkStore = (db: Sql) => {
  const read = async (space: string, id: string): Promise<KeptWorkspace | null> => {
    const r = await db.one("select * from env_workspaces where space = ? and id = ?", space, id);
    return r ? toKept(r) : null;
  };
  const write = async (space: string, w: Workspace, who: { key: string; by: Who; day: Day }, says: string, back: Op[], undoes: number | null) => {
    const body: Body = { name: w.name, goal: w.goal, surfaces: w.surfaces, away: w.away, from: w.from };
    await db.run("insert into env_workspaces (space, id, n, body, by_name, speaks, day) values (?, ?, ?, ?, ?, ?, ?) on conflict (space, id) do update set n = excluded.n, body = excluded.body, at = tract_now()", space, w.id, w.n, JSON.stringify(body), who.by.name, who.by.is, who.day);
    await db.run("insert into env_workspace_changes (space, id, n, key, by_name, speaks, says, back, undoes) values (?, ?, ?, ?, ?, ?, ?, ?, ?)", space, w.id, w.n, who.key, who.by.name, who.by.is, says.slice(0, 300), JSON.stringify(back), undoes);
  };
  const doing = (w: Workspace, ops: Op[]) => {
    try {
      return arrange(w, ops);
    } catch (e) {
      if (e instanceof WorkspaceError) throw new GtmError(e.message, 400, "invalid");
      throw e;
    }
  };
  return {
    read,
    async list(space: string): Promise<KeptWorkspace[]> {
      return (await db.all("select * from env_workspaces where space = ? order by at desc, id", space)).map(toKept);
    },
    async changes(space: string, id: string, limit = 50): Promise<WorkspaceChange[]> {
      return (await db.all("select n, key, by_name, speaks, says, at, undone_by, undoes from env_workspace_changes where space = ? and id = ? order by n desc limit ?", space, id, limit)).map(toChange);
    },
    // Changes what's there now, whoever changed it since this was asked for. `first`: what it is before
    // anyone has changed it. `ok`: refuses a result that wouldn't stand.
    change: (space: string, id: string, ops: Op[], who: { key: string; by: Who; day: Day }, o: { first?: Workspace | null; ok?: Fits } = {}): Promise<{ workspace: Workspace; says: string }> =>
      db.tx(async () => {
        const w = (await read(space, id)) ?? o.first;
        if (!w) throw new GtmError(`There's no workspace ${id} here.`, 404, "not_found");
        const says = opWords(w, ops);
        const { workspace, back } = doing(w, ops);
        o.ok?.(workspace, w);
        await write(space, workspace, who, says, back, null);
        return { workspace, says };
      }),
    make: (space: string, w: Workspace, who: { key: string; by: Who; day: Day }): Promise<void> =>
      db.tx(async () => {
        if (await read(space, w.id)) throw new GtmError(`There's already a workspace called ${w.id}. Arrange that one, or give this another name.`, 409, "invalid");
        await write(space, { ...w, n: 1 }, who, "Made it.", [], null);
      }),
    // Puts back what one change did: the last one that was theirs and still stands, unless it's named.
    // Only what that change touched goes back. `any`: a person may put back anybody's.
    undo: (space: string, id: string, who: { key: string; by: Who; day: Day }, n?: number, o: { any?: boolean; ok?: Fits } = {}): Promise<{ workspace: Workspace; says: string }> =>
      db.tx(async () => {
        const w = await read(space, id);
        const r = n === undefined
          ? await db.one("select * from env_workspace_changes where space = ? and id = ? and key = ? and undone_by is null and undoes is null and back <> '[]' order by n desc limit 1", space, id, who.key)
          : await db.one("select * from env_workspace_changes where space = ? and id = ? and n = ? and (key = ? or ?::int = 1)", space, id, n, who.key, o.any ? 1 : 0);
        const back = r ? (JSON.parse(str(r.back)) as Op[]) : [];
        if (!w || !r || !back.length) throw new GtmError("There's nothing of yours to undo here.", 404, "not_found");
        if (numOrNull(r.undone_by) !== null) throw new GtmError("That was undone already.", 409, "invalid");
        // Taking away what they added would take away what others have put in it since.
        const added = back.flatMap((b) => ("drop" in b ? [b.drop] : []));
        const since = added.length ? await db.all("select back from env_workspace_changes where space = ? and id = ? and n > ? and key <> ? and undone_by is null and undoes is null", space, id, num(r.n), str(r.key)) : [];
        const worked = added.find((a) => since.some((x) => (JSON.parse(str(x.back)) as Op[]).some((b) => ("set" in b && b.set.id === a && Object.keys(b.set).some((k) => !["id", "w", "h"].includes(k))) || ("put" in b && b.put.id === a))));
        if (worked !== undefined) throw new GtmError(`Somebody else has worked on “${w.surfaces.find((s) => s.id === worked)?.name ?? worked}” since it was added. Take it away itself if you don't want it.`, 409, "invalid");
        const { workspace, back: again } = doing(w, back);
        o.ok?.(workspace, w);
        await write(space, workspace, who, `Undid: ${str(r.says)}`, again, num(r.n));
        await db.run("update env_workspace_changes set undone_by = ? where space = ? and id = ? and n = ?", workspace.n, space, id, num(r.n));
        return { workspace, says: `Undid: ${str(r.says)}` };
      }),
  };
};
export type WorkStore = ReturnType<typeof createWorkStore>;
