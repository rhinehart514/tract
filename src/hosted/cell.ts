// One hosted workspace, in a process of its own (docs/hosted.md): the whole app, for one workspace's
// people and agents, able to reach that workspace's folder and nothing else. It listens on a socket in
// that folder, and answers only the gate (./gate.ts), which knows the word it was started with.

import { timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { createAdaptorServer } from "@hono/node-server";
import { Hono } from "hono";
import { z } from "zod";
import { createGtm } from "../app.ts";
import { pack, unpack } from "../carry.ts";
import { watchEvidence } from "../env/ideas.ts";
import { accessWords } from "../env/access.ts";
import { launchKey } from "../server/guard.ts";
import { createApp } from "../server/http.ts";
import { GtmError } from "../shared/errors.ts";
import { createPGlite, defaultStorePath, migrate, pgliteStore, storeExists } from "../shared/store.ts";
import { youPath } from "../truth/portfolio.ts";
import { ASKS_HEADER, BOX_HEADER, KEYED_HEADER } from "./cells.ts";
import { seal } from "./seal.ts";

const env = (name: string): string => {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is missing.`);
  return v;
};

const main = async (): Promise<void> => {
  seal();
  const box = env("COFORK_BOX");
  const socket = env("COFORK_SOCKET");
  const word = Buffer.from(env("COFORK_WORD"));
  delete process.env.COFORK_WORD;
  for (const d of ["home", "state", "tmp", "businesses"]) mkdirSync(join(box, d), { recursive: true });

  const dir = defaultStorePath();
  const incoming = join(box, "incoming.json");
  // Only a workspace with nothing in it is filled from a file; one that stopped half way starts again.
  if (existsSync(incoming)) rmSync(dir, { recursive: true, force: true });
  const fresh = !storeExists(dir);
  const pg = await createPGlite(dir);
  if (fresh && existsSync(incoming)) {
    await unpack(JSON.parse(readFileSync(incoming, "utf8")) as unknown, pg, { folder: box, you: youPath() });
    rmSync(incoming);
  } else await migrate(pg);
  const gtm = await createGtm(pgliteStore(pg, "this workspace"));

  const control = new Hono()
    .onError((e, c) => c.json({ says: e instanceof GtmError ? e.message : "That didn't work. Try again." }, e instanceof GtmError ? (e.status as 400) : 500))
    .get("/access", async (c) => {
      const [products, access] = await Promise.all([gtm.truth.list(), gtm.statements.access()]);
      return c.json({ products: products.map((p) => ({ id: p.id, name: p.name })), access: access.map((a) => ({ ...a, says: accessWords(a) })) });
    })
    .get("/access/:key", async (c) => c.json({ trail: await gtm.statements.trail(c.req.param("key"), 200) }))
    // The token is in this answer and nowhere else: what's kept is its hash.
    .post("/access", async (c) => {
      const b = z.object({ name: z.string().trim().min(1).max(60), spaces: z.array(z.string()).min(1).max(100).nullable() }).parse(await c.req.json());
      const known = (await gtm.truth.list()).map((p) => p.id);
      const wrong = b.spaces?.find((s) => !known.includes(s));
      if (wrong) throw new GtmError(`There's no business called ${wrong} here.`, 404, "not_found");
      return c.json({ token: (await gtm.statements.addKey({ name: b.name, is: "agent", spaces: b.spaces })).token });
    })
    .post("/access/:key/end", async (c) => {
      await gtm.statements.endKey(z.coerce.number().int().positive().parse(c.req.param("key")));
      return c.json({ ok: true });
    })
    .get("/pack", async (c) => c.json(await pack(gtm.store, { fileOf: (p) => gtm.truth.fileOf(p), you: youPath() })));

  const inside = createApp(gtm, null, gtm.store, { key: launchKey(), port: null, hosted: true });
  const app = new Hono();
  app.use("*", async (c, next) => {
    const given = Buffer.from(c.req.header(BOX_HEADER) ?? "");
    if (given.length !== word.length || !timingSafeEqual(given, word)) return c.json({ says: "Not from here." }, 403);
    return next();
  });
  app.use("*", async (c, next) => {
    if (c.req.header(KEYED_HEADER) !== "1") return next();
    const who = await gtm.statements.speaker(/^Bearer (\S+)$/i.exec(c.req.header("authorization") ?? "")?.[1] ?? "");
    return who?.who.is === "person" ? c.json({ code: "no_key", says: "This key only works where its person is signed in." }, 401) : next();
  });
  app.all("*", (c) => (c.req.header(ASKS_HEADER) === "1" ? control : inside).fetch(c.req.raw));

  const server = createAdaptorServer({ fetch: app.fetch });
  mkdirSync(dirname(socket), { recursive: true });
  rmSync(socket, { force: true });
  await new Promise<void>((ok, no) => {
    server.once("error", no);
    server.listen(socket, ok);
  });
  watchEvidence(gtm).catch(() => undefined);

  let closing = false;
  const close = () => {
    if (closing) return;
    closing = true;
    server.close();
    if ("closeAllConnections" in server) server.closeAllConnections();
    pg.close().then(() => process.exit(0), () => process.exit(1));
  };
  process.on("SIGTERM", close);
  // The gate is gone: nobody can ask for anything any more.
  process.on("disconnect", close);
  process.send?.({ ready: true });
};

main().catch((e: unknown) => {
  const says = e instanceof GtmError ? e.message : "It couldn't be opened.";
  process.stderr.write(`${e instanceof Error ? (e.stack ?? e.message) : String(e)}\n`);
  if (process.send) process.send({ failed: says }, () => process.exit(1));
  else process.exit(1);
});
