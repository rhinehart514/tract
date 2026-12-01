// Local HTTP API for the app. Binds to 127.0.0.1 only: this holds prospect data.

import { existsSync, readFileSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { Hono, type Context } from "hono";
import { z } from "zod";
import { GtmError, type Gtm } from "../core/service.ts";
import { TruthError } from "../core/truth.ts";
import { NOT_A_FIT_REASONS, OUTCOMES } from "../core/types.ts";
import { runFind } from "../sources/find.ts";

const WEB_DIR = fileURLToPath(new URL("../../dist/web/", import.meta.url));
const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
};

const Act = z.object({ action: z.enum(["write", "watch", "not_a_fit", "skip", "reopen"]), reason: z.enum(NOT_A_FIT_REASONS).optional() });
const DraftBody = z.object({ to: z.string().max(320), subject: z.string().max(200), body: z.string().max(5000) });
const OutcomeBody = z.object({ outcome: z.enum(OUTCOMES), note: z.string().max(1000).optional() });
const NoteBody = z.object({ body: z.string().min(1).max(2000) });
const RuleBody = z.object({ status: z.enum(["accepted", "rejected"]) });
const SignalBody = z.object({
  product: z.string(),
  title: z.string().min(1).max(200),
  summary: z.string().max(2000).optional(),
  whyNow: z.string().max(500).optional(),
  sourceUrl: z.url().optional(),
  person: z.object({ name: z.string().min(1), email: z.email().optional(), org: z.string().optional() }).optional(),
});

const id = (c: Context): number => {
  const v = Number(c.req.param("id"));
  if (!Number.isInteger(v) || v <= 0) throw new GtmError("Bad id.");
  return v;
};

export const createApp = (gtm: Gtm): Hono => {
  const app = new Hono();

  app.onError((err, c) => {
    if (err instanceof z.ZodError) return c.json({ error: err.issues.map((i) => i.message).join("; ") }, 400);
    if (err instanceof GtmError) return c.json({ error: err.message }, err.status as 400);
    if (err instanceof TruthError) return c.json({ error: err.message }, 422);
    return c.json({ error: err.message || "Something broke." }, 500);
  });

  const detailWithChecks = (cardId: number) => ({ ...gtm.detail(cardId), checks: gtm.checks(cardId) });

  app.get("/api/state", (c) => c.json(gtm.state()));
  app.get("/api/products/:id/truth", (c) => c.json(gtm.truth(c.req.param("id"))));
  app.get("/api/products/:id/plays", (c) => c.json(gtm.playStats(c.req.param("id"))));
  app.post("/api/products/:id/find", async (c) => c.json(await runFind(gtm, c.req.param("id"))));

  app.get("/api/cards/:id", (c) => c.json(detailWithChecks(id(c))));
  app.post("/api/cards/:id/act", async (c) => {
    const b = Act.parse(await c.req.json());
    gtm.act(id(c), b.action, b.reason);
    return c.json(detailWithChecks(id(c)));
  });
  app.put("/api/cards/:id/draft", async (c) => {
    gtm.saveDraft(id(c), DraftBody.parse(await c.req.json()));
    return c.json(detailWithChecks(id(c)));
  });
  app.post("/api/cards/:id/approve", (c) => {
    const r = gtm.approve(id(c));
    return c.json({ ...detailWithChecks(id(c)), composeUrl: r.composeUrl });
  });
  app.post("/api/cards/:id/sent", (c) => {
    gtm.markSent(id(c));
    return c.json(detailWithChecks(id(c)));
  });
  app.post("/api/cards/:id/outcome", async (c) => {
    const b = OutcomeBody.parse(await c.req.json());
    gtm.recordOutcome(id(c), b.outcome, b.note);
    return c.json(detailWithChecks(id(c)));
  });
  app.post("/api/cards/:id/notes", async (c) => {
    gtm.addNote(id(c), "you", "note", NoteBody.parse(await c.req.json()).body);
    return c.json(detailWithChecks(id(c)));
  });
  app.post("/api/rules/:id", async (c) => c.json(gtm.decideRule(id(c), RuleBody.parse(await c.req.json()).status)));
  app.post("/api/signals", async (c) => {
    const b = SignalBody.parse(await c.req.json());
    const { card } = gtm.addSignal({ ...b, sourceName: "manual" });
    return c.json(card);
  });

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
