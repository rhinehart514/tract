// Local HTTP API for the app. Binds to 127.0.0.1 only: this holds prospect data.

import { existsSync, readFileSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { Hono, type Context } from "hono";
import { z } from "zod";
import { GtmError, type Gtm } from "../core/service.ts";
import { TruthError } from "../core/truth.ts";
import { CHANNELS, DISMISS_REASONS, OUTCOMES, SIGNAL_KINDS } from "../core/types.ts";
import { runFind } from "../sources/find.ts";

const WEB_DIR = fileURLToPath(new URL("../../dist/web/", import.meta.url));
const MIME: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };

const Ids = z.array(z.number().int().positive()).min(1).max(200);
const Respond = z.object({ signalIds: Ids, channel: z.enum(CHANNELS) });
const Dismiss = z.object({ signalIds: Ids, reason: z.enum(DISMISS_REASONS) });
const Tag = z.object({ signalIds: Ids, themes: z.array(z.string().min(1).max(40)).max(6), mode: z.enum(["add", "set"]).default("add") });
const Draft = z.object({ to: z.string().max(320), subject: z.string().max(200), title: z.string().max(200), body: z.string().max(20000) }).partial();
const OutcomeBody = z.object({ outcome: z.enum(OUTCOMES), note: z.string().max(1000).optional() });
const NoteBody = z.object({ body: z.string().min(1).max(2000) });
const RuleBody = z.object({ status: z.enum(["accepted", "rejected"]) });
const SignalBody = z.object({
  product: z.string(),
  kind: z.enum(SIGNAL_KINDS).default("person"),
  title: z.string().min(1).max(200),
  evidence: z.string().max(4000).optional(),
  whyNow: z.string().max(500).optional(),
  sourceUrl: z.url().optional(),
  themes: z.array(z.string()).max(6).optional(),
  entity: z.object({ name: z.string().min(1), email: z.email().optional(), org: z.string().optional() }).optional(),
});

const id = (c: Context): number => {
  const v = Number(c.req.param("id"));
  if (!Number.isInteger(v) || v <= 0) throw new GtmError("Bad id.");
  return v;
};

export const createApp = (gtm: Gtm): Hono => {
  const app = new Hono();

  app.onError((err, c) => {
    if (err instanceof z.ZodError) return c.json({ error: err.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") }, 400);
    if (err instanceof GtmError) return c.json({ error: err.message }, err.status as 400);
    if (err instanceof TruthError) return c.json({ error: err.message }, 422);
    return c.json({ error: err.message || "Something broke." }, 500);
  });

  const move = (moveId: number) => ({ ...gtm.moveDetail(moveId), checks: gtm.checks(moveId) });

  app.get("/api/state", (c) => c.json(gtm.state()));
  app.get("/api/products/:id/truth", (c) => c.json(gtm.truth(c.req.param("id"))));
  app.get("/api/products/:id/plays", (c) => c.json(gtm.playStats(c.req.param("id"))));
  app.post("/api/products/:id/find", async (c) => c.json(await runFind(gtm, c.req.param("id"))));

  app.get("/api/signals/:id", (c) => c.json(gtm.signalDetail(id(c))));
  app.post("/api/signals", async (c) => c.json(gtm.addSignal({ ...SignalBody.parse(await c.req.json()), sourceName: "manual" }).signal));
  app.post("/api/signals/dismiss", async (c) => {
    const b = Dismiss.parse(await c.req.json());
    return c.json(gtm.dismiss(b.signalIds, b.reason));
  });
  app.post("/api/signals/tag", async (c) => {
    const b = Tag.parse(await c.req.json());
    return c.json(gtm.tagSignals(b.signalIds, b.themes, b.mode));
  });
  app.post("/api/signals/:id/reopen", (c) => c.json(gtm.reopen(id(c))));

  app.post("/api/moves", async (c) => {
    const b = Respond.parse(await c.req.json());
    const d = gtm.createMove(b.signalIds, b.channel);
    return c.json(move(d.move.id));
  });
  app.get("/api/moves/:id", (c) => c.json(move(id(c))));
  app.put("/api/moves/:id", async (c) => {
    gtm.saveMove(id(c), Draft.parse(await c.req.json()));
    return c.json(move(id(c)));
  });
  app.delete("/api/moves/:id", (c) => {
    gtm.discard(id(c));
    return c.json({ ok: true });
  });
  app.post("/api/moves/:id/approve", (c) => {
    gtm.approve(id(c));
    return c.json(move(id(c)));
  });
  app.post("/api/moves/:id/delivered", (c) => {
    gtm.delivered(id(c));
    return c.json(move(id(c)));
  });
  app.post("/api/moves/:id/outcome", async (c) => {
    const b = OutcomeBody.parse(await c.req.json());
    gtm.recordOutcome(id(c), b.outcome, b.note);
    return c.json(move(id(c)));
  });
  app.post("/api/moves/:id/notes", async (c) => {
    gtm.addNote(id(c), "you", "note", NoteBody.parse(await c.req.json()).body);
    return c.json(move(id(c)));
  });
  app.post("/api/rules/:id", async (c) => c.json(gtm.decideRule(id(c), RuleBody.parse(await c.req.json()).status)));

  // The built web app. Anything that isn't a file falls back to index.html.
  app.get("*", (c) => {
    const rel = normalize(c.req.path).replace(/^\/+/, "");
    let file = join(WEB_DIR, rel);
    if (!file.startsWith(WEB_DIR) || !existsSync(file) || rel === "") file = join(WEB_DIR, "index.html");
    if (!existsSync(file)) return c.text("The app isn't built. Run `pnpm build` in the gtm repo.", 500);
    return c.body(readFileSync(file), 200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
  });

  return app;
};

export const startServer = (gtm: Gtm, port: number): Promise<string> =>
  new Promise((resolve) => {
    serve({ fetch: createApp(gtm).fetch, hostname: "127.0.0.1", port }, (info) => resolve(`http://127.0.0.1:${info.port}`));
  });
