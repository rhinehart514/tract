// The one door to every hosted workspace (docs/hosted.md). It knows who is signed in to which workspace
// and passes them through to that workspace's own process. It never reads what goes by, and keeps
// nothing about anybody's business.
//
//   /                 the app, for whoever is signed in
//   /workspace        who has access, everything as one file, and deleting it
//   /w/<id>/mcp       an agent, with a key of its own
//   /w/<id>/tract/v0  the protocol, with a key

import { createServer, request, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { z } from "zod";
import { DOOR } from "../env/door.ts";
import { ASKS_HEADER, BOX_HEADER, KEYED_HEADER, type Cell, type Cells } from "./cells.ts";
import { enterPage, outsidePage, workspacePage, type Page } from "./pages.ts";
import type { Shelf, Workspace } from "./shelf.ts";

const MOST = 20_000_000;
const HOP = new Set(["connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "te", "trailer", "transfer-encoding", "upgrade"]);

class Refused extends Error {
  readonly status: number;
  constructor(status: number, says: string) {
    super(says);
    this.status = status;
  }
}

export const createGate = (o: { shelf: Shelf; cells: Cells; origin: string }): Server => {
  const { shelf, cells } = o;
  const own = new URL(o.origin);
  const secure = own.protocol === "https:";
  const COOKIE = secure ? "__Host-cofork" : "cofork";

  const headers = (res: ServerResponse): void => {
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("referrer-policy", "no-referrer");
    if (secure) res.setHeader("strict-transport-security", "max-age=31536000");
  };
  const json = (res: ServerResponse, status: number, body: unknown): void => {
    res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));
  };
  const show = (res: ServerResponse, status: number, p: Page): void => {
    res.writeHead(status, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "content-security-policy": p.csp }).end(p.html);
  };
  const cookie = (value: string, seconds: number): string => `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${secure ? "; Secure" : ""}`;
  const session = (req: IncomingMessage): string => (req.headers.cookie ?? "").split(";").map((c) => c.trim().split("=")).find(([k]) => k === COOKIE)?.[1] ?? "";

  const bodyOf = async (req: IncomingMessage): Promise<unknown> => {
    if (!/^application\/json\b/i.test(req.headers["content-type"] ?? "")) throw new Refused(415, "Send the body as application/json.");
    let text = "";
    for await (const part of req) {
      text += String(part);
      if (text.length > 10_000) throw new Refused(413, "That's too much at once.");
    }
    try {
      return JSON.parse(text);
    } catch {
      throw new Refused(400, "The body isn't valid JSON.");
    }
  };
  const read = async <T>(schema: z.ZodType<T>, req: IncomingMessage): Promise<T> => {
    const r = schema.safeParse(await bodyOf(req));
    if (!r.success) throw new Refused(400, "Something is missing.");
    return r.data;
  };

  // To a workspace's own process and back, as it comes: nothing here reads or keeps the body.
  const pass = (req: IncomingMessage, res: ServerResponse, cell: Cell, to: string, change: (h: Map<string, string | string[] | undefined>) => void): Promise<void> =>
    new Promise((done) => {
      const h = new Map(Object.entries(req.headers).filter(([k]) => !HOP.has(k) && k !== "cookie" && k !== ASKS_HEADER && k !== KEYED_HEADER));
      h.set(BOX_HEADER, cell.word);
      h.set("host", "127.0.0.1");
      change(h);
      let size = 0;
      const finish = () => {
        cell.release();
        done();
      };
      const up = request({ socketPath: cell.socket, path: to, method: req.method, headers: Object.fromEntries(h) }, (from) => {
        for (const [k, v] of Object.entries(from.headers)) if (v !== undefined && !HOP.has(k) && k !== "set-cookie") res.setHeader(k, v);
        res.writeHead(from.statusCode ?? 502);
        from.pipe(res);
        from.once("error", () => res.destroy());
      });
      res.once("close", () => {
        up.destroy();
        finish();
      });
      up.once("error", () => {
        if (!res.headersSent) json(res, 502, { code: "failed", says: "This workspace stopped answering. Try again." });
        else res.destroy();
      });
      req.on("data", (c: Buffer) => {
        size += c.length;
        if (size > MOST) {
          up.destroy();
          if (!res.headersSent) json(res, 413, { code: "invalid", says: "That's too much at once: 20 MB at most." });
        }
      });
      req.pipe(up);
    });
  // One of the gate's own questions to a workspace.
  const ask = async (id: string, method: string, path: string, body?: unknown): Promise<{ status: number; body: unknown }> => {
    const cell = await cells.open(id);
    try {
      return await new Promise((ok, no) => {
        const text = body === undefined ? "" : JSON.stringify(body);
        const up = request({ socketPath: cell.socket, path, method, headers: { [BOX_HEADER]: cell.word, [ASKS_HEADER]: "1", host: "127.0.0.1", ...(text ? { "content-type": "application/json", "content-length": Buffer.byteLength(text) } : {}) } }, (r) => {
          let got = "";
          r.setEncoding("utf8").on("data", (c: string) => (got += c)).once("end", () => {
            try {
              ok({ status: r.statusCode ?? 502, body: JSON.parse(got) as unknown });
            } catch (e) {
              no(e instanceof Error ? e : new Error(String(e)));
            }
          }).once("error", no);
        });
        up.once("error", no);
        up.end(text);
      });
    } finally {
      cell.release();
    }
  };

  const agent = async (req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> => {
    const [, , id = "", ...rest] = url.pathname.split("/");
    const path = `/${rest.join("/")}`;
    const to = path === "/mcp" ? `${DOOR}/mcp` : path === DOOR || path.startsWith(`${DOOR}/`) ? path : null;
    // A deleted workspace, one that never was and a path that isn't one all answer the same.
    if (!to || !shelf.get(id)) throw new Refused(404, "There's nothing here.");
    // Nobody wakes a workspace without at least holding something that looks like a key.
    if (req.method !== "OPTIONS" && !/^Bearer tract_\S+$/i.test(req.headers.authorization ?? "")) throw new Refused(401, "A key goes with every request: Authorization: Bearer <key>. A person makes one on their workspace's page.");
    await pass(req, res, await cells.open(id), `${to}${url.search}`, (h) => {
      h.set(KEYED_HEADER, "1");
    });
  };

  const workspace = async (req: IncomingMessage, res: ServerResponse, path: string, w: Workspace): Promise<void> => {
    const write = req.method === "POST";
    if (path === "/workspace" && !write) return show(res, 200, workspacePage(w, own.origin));
    if (path === "/workspace/export" && !write) {
      res.setHeader("content-disposition", `attachment; filename="cofork-${new Date().toISOString().slice(0, 10)}.json"`);
      return pass(req, res, await cells.open(w.id), "/pack", (h) => {
        h.set(ASKS_HEADER, "1");
      });
    }
    if (path === "/workspace/delete" && write) {
      const { name } = await read(z.object({ name: z.string() }), req);
      if (name.trim() !== w.name) throw new Refused(400, `Type ${w.name} to delete it.`);
      // Its door is shut before anything else, so nobody comes in while it stops.
      closed.add(w.id);
      try {
        await cells.stop(w.id);
        shelf.remove(w.id);
      } finally {
        closed.delete(w.id);
      }
      res.setHeader("set-cookie", cookie("", 0));
      return json(res, 200, { ok: true });
    }
    const m = /^\/workspace\/access(?:\/([\w%:.-]+?)(\/end)?)?$/.exec(path);
    if (!m || (m[2] !== undefined && !write) || (m[1] !== undefined && m[2] === undefined && write)) throw new Refused(404, "There's nothing here.");
    const r = await ask(w.id, write ? "POST" : "GET", path.slice("/workspace".length), write ? await bodyOf(req) : undefined);
    json(res, r.status, r.body);
  };

  const closed = new Set<string>();
  const answer = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    headers(res);
    const url = new URL(req.url ?? "/", own);
    const path = url.pathname;
    if (path === "/up") return json(res, 200, { ok: true });
    if (path.startsWith("/w/")) {
      if (closed.has(path.split("/")[2] ?? "")) throw new Refused(404, "There's nothing here.");
      return agent(req, res, url);
    }
    // From here on a cookie says who it is, so only pages of this very site may ask.
    if (req.headers.host !== own.host) throw new Refused(421, "That isn't this site's address.");
    const reads = req.method === "GET" || req.method === "HEAD";
    if (!reads && req.headers.origin !== own.origin) throw new Refused(403, "Cofork doesn't take requests from other websites.");
    if (path === "/enter") {
      if (reads) return show(res, 200, enterPage());
      const { link } = await read(z.object({ link: z.string().max(200) }), req);
      const got = shelf.enter(link);
      if (!got) throw new Refused(401, "This link has been used or is too old. Ask for a new one.");
      res.setHeader("set-cookie", cookie(got.session, 30 * 86_400));
      return json(res, 200, { ok: true });
    }
    const s = session(req);
    const w = shelf.who(s);
    if (!w || closed.has(w.id)) return path.startsWith("/api/") || !reads ? json(res, 401, { says: "You're not signed in.", error: "You're not signed in.", code: "signed_out" }) : show(res, 401, outsidePage());
    if (path === "/leave" && !reads) {
      shelf.leave(s);
      res.setHeader("set-cookie", cookie("", 0));
      return json(res, 200, { ok: true });
    }
    if (path === "/workspace" || path.startsWith("/workspace/")) return workspace(req, res, path, w);
    // The app checks each request came from its own page (src/server/guard.ts): that was just done here.
    await pass(req, res, await cells.open(w.id), `${path}${url.search}`, (h) => {
      h.delete("origin");
      h.delete("referer");
    });
  };

  return createServer((req, res) => {
    answer(req, res).catch((e: unknown) => {
      if (res.headersSent) return void res.destroy();
      if (e instanceof Refused) return json(res, e.status, { code: "refused", says: e.message, error: e.message });
      process.stderr.write(`${e instanceof Error ? (e.stack ?? e.message) : String(e)}\n`);
      json(res, 503, { code: "failed", says: "This workspace couldn't be opened. Try again in a minute.", error: "This workspace couldn't be opened. Try again in a minute." });
    });
  });
};
