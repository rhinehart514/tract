// The app's local API. Binds to 127.0.0.1 only: it holds personal data. This is
// where a person's clicks arrive, so human-only commands (approve, send, confirm,
// commit, override, exclude) live here and nowhere else.

import { existsSync, readFileSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { Hono, type Context } from "hono";
import { z } from "zod";
import type { Gtm } from "../app.ts";
import type { AgentRunner } from "../canvas/runner.ts";
import { ArchitectureSchema } from "../truth/architecture.ts";
import { CHANNELS, OBJECTIONS, OUTCOMES, RESULT_KINDS, RULE_KINDS, SIGNAL_KINDS } from "../core/types.ts";
import { GtmError } from "../shared/errors.ts";

const WEB_DIR = fileURLToPath(new URL("../../dist/web/", import.meta.url));
const MIME: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };

const Ids = z.array(z.number().int().positive()).min(1).max(500);
const Scope = z.string().regex(/^(global|audience:[a-z0-9-]+|channel:[a-z]+)$/);

const id = (c: Context, name = "id"): number => {
  const v = Number(c.req.param(name));
  if (!Number.isInteger(v) || v <= 0) throw new GtmError("Bad id.");
  return v;
};

export const createApp = (gtm: Gtm, runner: AgentRunner | null = null): Hono => {
  const app = new Hono();
  app.onError((err, c) => {
    if (err instanceof z.ZodError) return c.json({ error: err.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "), code: "invalid" }, 400);
    if (err instanceof GtmError) return c.json({ error: err.message, code: err.code }, err.status as 400);
    return c.json({ error: err.message || "Something broke.", code: "internal" }, 500);
  });
  const body = async <T extends z.ZodType>(c: Context, schema: T): Promise<z.infer<T>> => schema.parse(await c.req.json().catch(() => ({})));

  app.get("/api/state", (c) => c.json(gtm.state()));

  // Product Truth
  app.get("/api/products/:product/offer", (c) => c.json(gtm.truth.offer(c.req.param("product"))));
  app.post("/api/products/:product/claims/:claim/confirm", (c) => {
    gtm.confirmClaim(c.req.param("product"), c.req.param("claim"));
    return c.json(gtm.truth.offer(c.req.param("product")));
  });
  app.post("/api/products/:product/rules", async (c) => {
    const b = await body(c, z.object({ scope: Scope.default("global"), kind: z.enum(RULE_KINDS), value: z.string().min(1).max(300) }));
    return c.json(gtm.truth.commitRule(c.req.param("product"), { scope: b.scope as "global", kind: b.kind, value: b.value }));
  });
  app.post("/api/proposals/:id", async (c) => c.json(gtm.truth.decide(id(c), (await body(c, z.object({ decision: z.enum(["accepted", "rejected"]) }))).decision)));
  app.post("/api/products/:product/find", async (c) => c.json(await gtm.signal.find(c.req.param("product"))));
  app.post("/api/products/:product/market", async (c) => {
    const b = await body(c, z.object({ url: z.url().optional() }));
    const offer = gtm.truth.offer(c.req.param("product"));
    const urls = b.url ? [b.url] : offer.market;
    const out = [];
    for (const u of urls) out.push(await gtm.signal.captureMarket(offer.product, u));
    return c.json(out);
  });
  app.get("/api/products/:product/coherence", (c) => c.json(gtm.canvas.checkCoherence(c.req.param("product"))));

  // Distribution architecture. People edit production directly and merge branches;
  // agents only ever write branches (MCP).
  const P = (c: Context): string => c.req.param("product") ?? "";
  const ws = (product: string, branch: string) => ({ ...gtm.workspace(product, branch), runner: runner?.name ?? null });
  const Branch = z.string().regex(/^[a-z0-9][a-z0-9-]{0,40}$/);
  app.get("/api/products/:product/workspace", (c) => c.json(ws(P(c), Branch.or(z.literal("production")).parse(c.req.query("branch") ?? "production"))));
  app.put("/api/products/:product/architecture", async (c) => {
    const b = await body(c, z.object({ branch: Branch.or(z.literal("production")), architecture: ArchitectureSchema }));
    if (b.branch === "production") gtm.truth.saveProduction(P(c), b.architecture);
    else {
      const old = gtm.truth.branches(P(c)).find((x) => x.name === b.branch);
      gtm.truth.saveBranch(P(c), { name: b.branch, description: old?.description ?? "", createdBy: old?.createdBy ?? "you", architecture: b.architecture });
    }
    return c.json(ws(P(c), b.branch));
  });
  app.post("/api/products/:product/branches", async (c) => {
    const b = await body(c, z.object({ name: Branch, description: z.string().max(300).default(""), from: Branch.or(z.literal("production")).default("production") }));
    if (gtm.truth.branches(P(c)).some((x) => x.name === b.name)) throw new GtmError(`"${b.name}" already exists.`, 409, "branch_exists");
    gtm.truth.saveBranch(P(c), { name: b.name, description: b.description, createdBy: "you", architecture: gtm.truth.architecture(P(c), b.from) });
    return c.json(ws(P(c), b.name));
  });
  app.delete("/api/products/:product/branches/:name", (c) => {
    gtm.truth.dropBranch(P(c), c.req.param("name"));
    return c.json({ ok: true });
  });
  app.post("/api/products/:product/branches/:name/merge", (c) => {
    gtm.truth.merge(P(c), c.req.param("name"), "you");
    return c.json(ws(P(c), "production"));
  });
  app.get("/api/products/:product/compare", (c) => c.json(gtm.truth.compare(P(c), c.req.query("a") ?? "production", c.req.query("b") ?? "production")));
  app.post("/api/products/:product/evidence", async (c) => {
    const b = await body(c, z.object({ nodeId: z.string().min(1), signalId: z.number().int().positive(), linked: z.boolean().default(true) }));
    gtm.signal.signal(b.signalId);
    if (b.linked) gtm.truth.linkEvidence(P(c), b.nodeId, b.signalId);
    else gtm.truth.unlinkEvidence(P(c), b.nodeId, b.signalId);
    return c.json({ ok: true });
  });
  app.post("/api/previews", async (c) => c.json(await gtm.previews.refresh((await body(c, z.object({ url: z.url() }))).url)));
  app.post("/api/products/:product/requests", async (c) => {
    const b = await body(c, z.object({ branch: Branch.or(z.literal("production")), selection: z.array(z.string()).max(50).default([]), instruction: z.string().min(1).max(2000) }));
    const r = gtm.requests.file(P(c), b.branch, b.selection, b.instruction);
    runner?.run(r, gtm.truth.repoOf(P(c)));
    return c.json(gtm.requests.get(r.id));
  });
  // A request that waited (filed while no agent could run) can be started later.
  app.post("/api/requests/:id/run", (c) => {
    if (!runner) throw new GtmError("No local agent: install Claude Code, or answer it from an agent on gtm mcp.", 409, "no_runner");
    const r = gtm.requests.get(id(c));
    runner.run(r, gtm.truth.repoOf(r.product));
    return c.json(gtm.requests.get(r.id));
  });
  // Connectors: which of the person's Claude Code tools agents may read for a product.
  // A person's click only: no MCP tool can grant an agent access.
  app.get("/api/products/:product/connectors", async (c) => c.json(await gtm.connectors.list(P(c), gtm.truth.repoOf(P(c)), c.req.query("refresh") === "1")));
  app.post("/api/products/:product/connectors", async (c) => {
    const b = await body(c, z.object({ name: z.string().min(1).max(120), on: z.boolean() }));
    return c.json(await gtm.connectors.grant(P(c), gtm.truth.repoOf(P(c)), b.name, b.on));
  });
  app.delete("/api/requests/:id", (c) => {
    runner?.stop(id(c));
    gtm.requests.cancel(id(c));
    return c.json({ ok: true });
  });

  // Live Signal
  app.get("/api/signals/:id", (c) => c.json(gtm.signalDetail(id(c))));
  app.post("/api/signals", async (c) => {
    const b = await body(c, z.object({ product: z.string(), kind: z.enum(SIGNAL_KINDS).default("person"), title: z.string().min(1).max(200), evidence: z.string().max(4000).optional(), sourceUrl: z.url().optional() }));
    return c.json(gtm.signal.addSignal({ ...b, sourceName: "manual" }).signal);
  });
  app.post("/api/signals/dismiss", async (c) => {
    const b = await body(c, z.object({ signalIds: Ids, reason: z.string().min(1).max(100) }));
    return c.json(gtm.signal.dismiss(b.signalIds, b.reason));
  });
  app.post("/api/signals/tag", async (c) => {
    const b = await body(c, z.object({ signalIds: Ids, themes: z.array(z.string().min(1).max(40)).min(1).max(6) }));
    return c.json(gtm.signal.tag(b.signalIds, b.themes));
  });
  app.post("/api/signals/:id/reopen", (c) => c.json(gtm.signal.reopen(id(c))));
  app.post("/api/results", async (c) => {
    const b = await body(c, z.object({ ref: z.string(), kind: z.enum(RESULT_KINDS), value: z.number().default(0), at: z.string().optional(), quote: z.string().optional(), source: z.string().default("api") }));
    return c.json(gtm.signal.recordResult(b));
  });
  app.post("/api/buyer-signals", async (c) => {
    const b = await body(c, z.object({ product: z.string(), quote: z.string().min(1).max(2000), category: z.enum(OBJECTIONS), entityId: z.number().int().nullable().default(null), frameId: z.number().int().nullable().default(null) }));
    return c.json(gtm.signal.recordBuyerSignal({ ...b, source: "manual" }));
  });

  // Strategy Canvas
  app.post("/api/frames", async (c) => {
    const b = await body(c, z.object({ signalIds: Ids, channel: z.enum(CHANNELS), audience: z.string().default("default") }));
    return c.json(gtm.frameDetail(gtm.canvas.draft(b.signalIds, b.channel, "you", b.audience).id));
  });
  app.get("/api/frames/:id", (c) => c.json(gtm.frameDetail(id(c))));
  app.put("/api/frames/:id", async (c) => {
    const b = await body(c, z.object({ to: z.string().max(320), subject: z.string().max(200), title: z.string().max(200), body: z.string().max(20000), audience: z.string() }).partial());
    gtm.canvas.edit(id(c), b);
    return c.json(gtm.frameDetail(id(c)));
  });
  app.delete("/api/frames/:id", (c) => {
    gtm.canvas.discard(id(c));
    return c.json({ ok: true });
  });
  app.post("/api/frames/:id/approve", async (c) => c.json(gtm.approveFrame(id(c), (await body(c, z.object({ override: z.string().max(300).optional() }))).override)));
  app.post("/api/frames/:id/outcome", async (c) => {
    const b = await body(c, z.object({ outcome: z.enum(OUTCOMES), quote: z.string().max(2000).optional() }));
    return c.json(gtm.recordOutcome(id(c), b.outcome, b.quote));
  });
  app.post("/api/edits/removed", async (c) => {
    const b = await body(c, z.object({ before: z.string().max(20000), after: z.string().max(20000) }));
    return c.json(gtm.removedPhrases(b.before, b.after));
  });

  // Execution & Safety
  app.get("/api/batches/:id", (c) => c.json(gtm.execution.batch(id(c))));
  app.post("/api/batches/:id/submit", (c) => c.json(gtm.execution.submit(id(c))));
  app.post("/api/batches/:id/approve", (c) => c.json(gtm.execution.approveBatch(id(c))));
  app.post("/api/batches/:id/abort", async (c) => c.json(gtm.execution.abort(id(c), (await body(c, z.object({ reason: z.string().min(1).max(200) }))).reason)));
  app.get("/api/batches/:id/items/:frame/deliveries", (c) => c.json(gtm.execution.deliveries(id(c), id(c, "frame"))));
  app.post("/api/batches/:id/items/:frame/send", (c) => c.json(gtm.sendFrame(id(c), id(c, "frame"))));
  app.get("/api/accounts/:id", (c) => c.json({ account: gtm.execution.ledger.account(id(c)), timeline: gtm.timeline(id(c)) }));
  app.post("/api/accounts/:id/status", async (c) => c.json(gtm.execution.ledger.setStatus(id(c), (await body(c, z.object({ status: z.enum(["cold", "customer", "do_not_contact"]) }))).status)));
  app.get("/api/exclusions", (c) => c.json(gtm.execution.ledger.exclusions()));
  app.post("/api/exclusions", async (c) => {
    const b = await body(c, z.object({ pattern: z.string().min(1).max(200), reason: z.string().max(200).default("") }));
    return c.json(gtm.execution.ledger.exclude(b.pattern, b.reason));
  });
  app.delete("/api/exclusions/:id", (c) => {
    gtm.execution.ledger.unexclude(id(c));
    return c.json({ ok: true });
  });

  // The built web app; anything that isn't a file falls back to index.html.
  app.get("*", (c) => {
    const rel = normalize(c.req.path).replace(/^\/+/, "");
    let file = join(WEB_DIR, rel);
    if (!file.startsWith(WEB_DIR) || !existsSync(file) || rel === "") file = join(WEB_DIR, "index.html");
    if (!existsSync(file)) return c.text("The app isn't built. Run `pnpm build` in the gtm repo.", 500);
    return c.body(readFileSync(file), 200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
  });
  return app;
};

export const startServer = (gtm: Gtm, port: number, runner: AgentRunner | null = null): Promise<string> =>
  new Promise((resolve) => {
    serve({ fetch: createApp(gtm, runner).fetch, hostname: "127.0.0.1", port }, (info) => resolve(`http://127.0.0.1:${info.port}`));
  });
