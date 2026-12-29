// The protocol over HTTP: POST look, POST say, and GET for what this is. A key goes with every
// request (Authorization: Bearer), so a page the person has open can't use it by accident, and a
// program written by someone else can, from anywhere, with a key the person made for it. An agent that
// speaks MCP finds the same two verbs at /mcp (docs/adr/0048).

import { Hono } from "hono";
import { cors } from "hono/cors";
import { PROTOCOL } from "../protocol/types.ts";
import { GtmError } from "../shared/errors.ts";
import { LookIn, SayIn, type Env } from "./index.ts";
import type { Said, Speaker } from "./said.ts";

export const DOOR = "/tract/v0";
const MOST = 2_000_000;

// `mcp`: the same two verbs for an agent that speaks MCP, at /mcp, as whoever the key is.
export const createDoor = (env: Env, said: Said, mcp?: (req: Request, from: Speaker, still: () => Promise<Speaker>) => Promise<Response>) => {
  const app = new Hono<{ Variables: { from: Speaker; still: () => Promise<Speaker> } }>();
  app.onError((e, c) => {
    if (e instanceof GtmError) return c.json({ code: e.code, says: e.message }, e.status as 400);
    return c.json({ code: "internal", says: "Something went wrong in Tract. Try again.", detail: e.message.slice(0, 500) }, 500);
  });
  app.use("*", cors({ origin: "*", allowMethods: ["GET", "POST"], allowHeaders: ["authorization", "content-type"], maxAge: 86_400 }));
  app.get("/", (c) => c.json({ protocol: PROTOCOL, says: "Tract: what a product is, what was done to it and what came of it. POST look to read, POST say to add. Both need a key: Authorization: Bearer <key>. A person makes one with `tract key add <name>`.", verbs: ["look", "say"] }));
  const ENDED = { code: "no_key", says: "This key has been ended." };
  app.use("*", async (c, next) => {
    const token = /^Bearer (\S+)$/i.exec(c.req.header("authorization") ?? "")?.[1] ?? "";
    const from = await said.speaker(token);
    if (!from) return c.json({ code: "no_key", says: token ? "This key isn't one of ours, or it has been ended." : "A key goes with every request: Authorization: Bearer <key>. A person makes one with `tract key add <name>`." }, 401);
    c.set("from", from);
    // Asked again by whatever goes on answering after this has begun: a stream, a look that waits.
    c.set("still", async () => {
      const now = await said.speaker(token);
      if (!now) throw new GtmError(ENDED.says, 401, ENDED.code);
      return now;
    });
    if (Number(c.req.header("content-length") ?? 0) > MOST) return c.json({ code: "invalid", says: "That's too much at once: 2 MB at most." }, 413);
    await next();
    // A look can wait a while for something to change. Ended meanwhile, the key gets none of it.
    if (!(await said.speaker(token))) c.res = Response.json(ENDED, { status: 401 });
  });
  const body = async (c: { req: { text(): Promise<string> } }): Promise<unknown> => {
    const text = await c.req.text();
    if (text.length > MOST) throw new GtmError("That's too much at once: 2 MB at most.", 413, "invalid");
    try {
      return text.trim() ? JSON.parse(text) : {};
    } catch {
      throw new GtmError("The body isn't valid JSON.", 400, "invalid");
    }
  };
  const read = <T>(r: { success: true; data: T } | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } }): T => {
    if (r.success) return r.data;
    throw new GtmError(r.error.issues.map((i) => `${i.path.join(".") || "it"}: ${i.message}`).join("; "), 400, "invalid");
  };
  app.post("/look", async (c) => c.json(await env.look(read(LookIn.safeParse(await body(c))), c.get("from"), c.req.raw.signal), 200, { "cache-control": "no-store" }));
  app.post("/say", async (c) => c.json({ receipts: await env.say(read(SayIn.safeParse(await body(c))).say, c.get("from")) }));
  if (mcp) app.all("/mcp", async (c) => {
    // A person's key signs answers, and an agent never holds one.
    if (c.get("from").who.is === "person") return c.json({ code: "not_allowed", says: "This is a person's key. An agent needs one of its own." }, 403);
    return mcp(c.req.raw, c.get("from"), c.get("still"));
  });
  app.all("*", (c) => c.json({ code: "not_found", says: "There are two verbs: POST look and POST say." }, 404));
  return app;
};
