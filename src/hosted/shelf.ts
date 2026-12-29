// Where hosted workspaces are kept, and who may open each (docs/hosted.md). One folder a workspace:
//
//   <root>/<id>/workspace.json   its name, and the hashes of its sign-in links and sessions. The gate's.
//   <root>/<id>/box/             everything of theirs. Only that workspace's own process opens it.
//   <root>/gone/<id>/            deleted, and kept until the day it says.
//
// Nothing about a business is kept anywhere else, so moving one is moving a folder and erasing one is
// erasing a folder. Whoever keeps workspaces somewhere else writes another `Shelf`.

import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

// How long a deleted workspace can still be brought back. After that nothing of it is left.
export const KEPT_DAYS = 7;
const LINK_HOURS = 1;
const SESSION_DAYS = 30;
const DAY = 86_400_000;

const Pass = z.object({ hash: z.string(), until: z.number() });
const Card = z.object({ id: z.string(), name: z.string(), madeAt: z.string(), goneAt: z.string().nullable(), links: z.array(Pass), sessions: z.array(Pass) });
type Card = z.infer<typeof Card>;
export interface Workspace {
  id: string;
  name: string;
  madeAt: string;
  goneAt: string | null;
}

export interface Shelf {
  create(name: string): Workspace;
  get(id: string): Workspace | null;
  list(): Workspace[];
  // The folder a workspace's own process is held to.
  boxOf(id: string): string;
  // A way in, used once. What's given back is the only copy.
  link(id: string): string;
  enter(link: string): { id: string; session: string } | null;
  who(session: string): Workspace | null;
  leave(session: string): void;
  // Out of reach at once, for everyone; erased `KEPT_DAYS` later.
  remove(id: string): void;
  bringBack(id: string): void;
  // Erases what's past its day. Which ones went.
  sweep(now?: number): string[];
}

const ID = /^[a-z2-7]{16}$/;
const hash = (s: string): string => createHash("sha256").update(s).digest("hex");
const LETTERS = "abcdefghijklmnopqrstuvwxyz234567";
const newId = (): string => [...randomBytes(16)].map((b) => LETTERS[b % 32]).join("");

export const folderShelf = (root: string): Shelf => {
  mkdirSync(join(root, "gone"), { recursive: true, mode: 0o700 });
  const card = (dir: string): Card | null => {
    try {
      return Card.parse(JSON.parse(readFileSync(join(dir, "workspace.json"), "utf8")));
    } catch {
      return null;
    }
  };
  const write = (dir: string, c: Card): void => {
    const next = join(dir, `workspace.json.${process.pid}`);
    writeFileSync(next, JSON.stringify(c, null, 2), { mode: 0o600 });
    renameSync(next, join(dir, "workspace.json"));
  };
  const at = (id: string): string => {
    if (!ID.test(id)) throw new Error("There's no such workspace.");
    return join(root, id);
  };
  const here = (id: string): Card | null => (ID.test(id) ? card(join(root, id)) : null);
  const shown = ({ id, name, madeAt, goneAt }: Card): Workspace => ({ id, name, madeAt, goneAt });
  const need = (id: string): Card => {
    const c = here(id);
    if (!c) throw new Error("There's no such workspace.");
    return c;
  };
  const alive = (ps: Card["links"]) => ps.filter((p) => p.until > Date.now());
  const inside = (dir: string): Card[] => readdirSync(dir).filter((f) => ID.test(f)).flatMap((f) => card(join(dir, f)) ?? []);
  // A pass is the workspace's id and a secret only its holder has.
  const split = (pass: string): { c: Card; h: string } | null => {
    const [id = "", secret = ""] = pass.split(".");
    const c = here(id);
    return c && secret ? { c, h: hash(secret) } : null;
  };
  const give = (id: string): { pass: string; hash: string } => {
    const secret = randomBytes(24).toString("base64url");
    return { pass: `${id}.${secret}`, hash: hash(secret) };
  };
  return {
    create(name) {
      const id = newId();
      mkdirSync(join(at(id), "box"), { recursive: true, mode: 0o700 });
      const c: Card = { id, name: name.trim().slice(0, 80) || "My businesses", madeAt: new Date().toISOString(), goneAt: null, links: [], sessions: [] };
      write(at(id), c);
      return shown(c);
    },
    get: (id) => ((c) => (c ? shown(c) : null))(here(id)),
    list: () => [...inside(root), ...inside(join(root, "gone"))].map(shown).sort((a, b) => a.madeAt.localeCompare(b.madeAt)),
    boxOf: (id) => join(at(id), "box"),
    link(id) {
      const c = need(id);
      const { pass, hash: h } = give(id);
      write(at(id), { ...c, links: [...alive(c.links), { hash: h, until: Date.now() + LINK_HOURS * 3_600_000 }] });
      return pass;
    },
    enter(link) {
      const x = split(link);
      if (!x || !alive(x.c.links).some((l) => l.hash === x.h)) return null;
      const { pass, hash: h } = give(x.c.id);
      write(at(x.c.id), { ...x.c, links: x.c.links.filter((l) => l.hash !== x.h), sessions: [...alive(x.c.sessions), { hash: h, until: Date.now() + SESSION_DAYS * DAY }] });
      return { id: x.c.id, session: pass };
    },
    who(session) {
      const x = split(session);
      return x && alive(x.c.sessions).some((s) => s.hash === x.h) ? shown(x.c) : null;
    },
    leave(session) {
      const x = split(session);
      if (x) write(at(x.c.id), { ...x.c, sessions: x.c.sessions.filter((s) => s.hash !== x.h) });
    },
    remove(id) {
      const c = need(id);
      write(at(id), { ...c, goneAt: new Date().toISOString(), links: [], sessions: [] });
      renameSync(at(id), join(root, "gone", id));
    },
    bringBack(id) {
      const from = join(root, "gone", ID.test(id) ? id : "none");
      const c = card(from);
      if (!c || existsSync(at(id))) throw new Error("It isn't there to bring back.");
      write(from, { ...c, goneAt: null });
      renameSync(from, at(id));
    },
    sweep(now = Date.now()) {
      const past = inside(join(root, "gone")).filter((c) => c.goneAt !== null && Date.parse(c.goneAt) + KEPT_DAYS * DAY <= now);
      for (const c of past) rmSync(join(root, "gone", c.id), { recursive: true, force: true });
      return past.map((c) => c.id);
    },
  };
};
