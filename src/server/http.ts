// The app's local API. Binds to 127.0.0.1 only: it holds personal data. This is
// where a person's clicks arrive, so human-only commands (approve, confirm,
// commit, override, mark delivered) live here and nowhere else. Nothing here sends.
//
// Routes are chained so `AppType` carries every path, input and answer to the web
// app's typed client (web/src/lib/api.ts): change a route here and the app stops compiling.

import { primaryOf } from "../core/bet.ts";
import { existsSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { zValidator } from "@hono/zod-validator";
import { Hono, type MiddlewareHandler, type ValidationTargets } from "hono";
import { HTTPException } from "hono/http-exception";
import { streamSSE } from "hono/streaming";
import { z } from "zod";
import type { Gtm } from "../app.ts";
import type { AgentRunner } from "../canvas/runner.ts";
import { pullNow } from "../canvas/schedule.ts";
import { ArchitectureSchema } from "../truth/architecture.ts";
import { restoreLost } from "../truth/lost.ts";
import { readYou, writeYou } from "../truth/portfolio.ts";
import { checkStartable, expandHome, hookInstalled, installHook, startRepo } from "../truth/start.ts";
import { findRepos } from "./repos.ts";
import { createLive } from "./live.ts";
import { ASSET_KINDS, STAGES, RULE_KINDS } from "../core/types.ts";
import { GtmError } from "../shared/errors.ts";
import { defaultDbPath } from "../shared/db.ts";

const WEB_DIR = fileURLToPath(new URL("../../dist/web/", import.meta.url));
const HEARTBEAT_MS = 20_000;

const Ids = z.array(z.number().int().positive()).min(1).max(500);
const Scope = z.string().regex(/^(global|audience:[a-z0-9-]+|channel:[a-z]+)$/);
const Line = z
  .string()
  .max(300)
  .transform((s) => s.trim());
// Public copy in the .tract file. People write and approve; agents only suggest (MCP).
const AssetId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,60}$/, "Use lowercase-with-dashes for the copy's name.");
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const Day = z.string().regex(DATE);
// A repo folder as typed: "~/code/app" is the person's home folder.
const Dir = z.string().min(1).max(500).transform(expandHome);

const id = (raw: string): number => {
  const v = Number(raw);
  if (!Number.isInteger(v) || v <= 0) throw new GtmError("Bad id.");
  return v;
};

const issues = (e: z.core.$ZodError): string => e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");

// Input checked at the door. A failure throws, so onError answers it like any other
// bad input (400, code "invalid") and the typed client sees only the success shape.
const valid = <T extends z.ZodType, Target extends keyof ValidationTargets>(target: Target, schema: T) =>
  zValidator(target, schema, (result) => {
    if (!result.success) throw result.error;
  });

const jsonOr = (text: string, fallback: unknown): unknown => {
  if (!text.trim()) return fallback;
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
};

// A body is read as JSON whatever its content type, and a missing or unreadable one
// counts as {} (the schema's defaults then apply), as this API always has.
const anyJson: MiddlewareHandler = async (c, next) => {
  if (c.req.method === "GET" || c.req.method === "HEAD") return next();
  const body = jsonOr(await c.req.text(), {});
  const headers = new Headers(c.req.raw.headers);
  headers.set("content-type", "application/json");
  c.req.raw = new Request(c.req.raw.url, { method: c.req.method, headers, body: JSON.stringify(body), signal: c.req.raw.signal });
  c.req.bodyCache = {};
  return next();
};

// `dbPath` is the database /api/events watches; null (tests) watches the products' .tract files only.
export const createApp = (gtm: Gtm, runner: AgentRunner | null = null, dbPath: string | null = null) => {
  const live = createLive({ products: () => gtm.truth.list(), dbPath, starting: (dir) => runner?.starting(dir) ?? null });
  const ws = (product: string) => ({ ...gtm.workspace(product), runner: runner?.name ?? null });
  // A .tract file that changed and nobody here wrote it (a git checkout, a hand edit, an agent
  // editing the YAML): once writes settle, the feed says what changed. Writers that record their
  // own line (this server, tract mcp) leave nothing new to say.
  const settling = new Map<string, ReturnType<typeof setTimeout>>();
  let watching = false;
  const watchOutside = () => {
    if (watching) return;
    watching = true;
    for (const p of gtm.truth.list()) {
      try {
        gtm.baseline(p.id);
      } catch {
        // A product whose file is gone or broken says so on its own; there's no board to remember.
      }
    }
    live.subscribe((e) => {
      if (e.kind !== "file" || !e.product) return;
      const p = e.product;
      clearTimeout(settling.get(p));
      settling.set(
        p,
        setTimeout(() => {
          settling.delete(p);
          try {
            gtm.observe(p, "file", { lead: "The file changed outside Tract" });
          } catch {
            // A file mid-edit or broken says so on the board; the feed waits for a readable one.
          }
        }, 1500),
      );
    });
  };
  // Starting a product from the app: Claude reads the repo and drafts its .tract file and the first board.
  // `hook`: commits in that repo are now checked against the facts (starting turns it on).
  const startOf = (dir: string) => ({ run: runner?.starting(dir) ?? null, product: gtm.truth.list().find((p) => p.dir === dir)?.id ?? null, hook: isAbsolute(dir) && hookInstalled(dir) });

  const app = new Hono()
    .onError((err, c) => {
      if (err instanceof z.core.$ZodError) return c.json({ error: issues(err), code: "invalid" }, 400);
      if (err instanceof GtmError) return c.json({ error: err.message, code: err.code }, err.status as 400);
      if (err instanceof HTTPException) return c.json({ error: err.message, code: "invalid" }, err.status);
      return c.json({ error: err.message || "Something broke.", code: "internal" }, 500);
    })
    .use("/api/*", anyJson)

    .get("/api/state", (c) => c.json(gtm.state()))

    // What changed, pushed: { product, kind } per change (see live.ts), and a comment every 20s.
    .get("/api/events", (c) =>
      streamSSE(c, async (stream) => {
        watchOutside();
        const off = live.subscribe((e) => void stream.writeSSE({ event: "change", data: JSON.stringify(e) }));
        stream.onAbort(off);
        await stream.writeSSE({ event: "ready", data: "{}" });
        while (!stream.aborted) {
          await stream.sleep(HEARTBEAT_MS);
          if (!stream.aborted) await stream.write(": heartbeat\n\n");
        }
        off();
      }),
    )

    // Product Truth
    .get("/api/products/:product/offer", (c) => c.json(gtm.truth.offer(c.req.param("product"))))
    .post("/api/products/:product/claims/:claim/confirm", (c) => {
      gtm.confirmClaim(c.req.param("product"), c.req.param("claim"));
      return c.json(gtm.truth.offer(c.req.param("product")));
    })
    // A person takes a fact out of the .tract file. Agents can only suggest it (propose_fact_change).
    .delete("/api/products/:product/claims/:claim", (c) => {
      gtm.dropClaim(c.req.param("product"), c.req.param("claim").toLowerCase());
      return c.json(gtm.truth.offer(c.req.param("product")));
    })
    .post("/api/products/:product/rules", valid("json", z.object({ scope: Scope.default("global"), kind: z.enum(RULE_KINDS), value: z.string().min(1).max(300) })), (c) => {
      const b = c.req.valid("json");
      return c.json(gtm.truth.commitRule(c.req.param("product"), { scope: b.scope as "global", kind: b.kind, value: b.value }));
    })
    .post("/api/proposals/:id", valid("json", z.object({ decision: z.enum(["accepted", "rejected"]) })), (c) => c.json(gtm.truth.decide(id(c.req.param("id")), c.req.valid("json").decision)))

    // The board. People edit it here; Claude edits it over MCP, and its edits can be undone here.
    .get("/api/products/:product/workspace", (c) => c.json(ws(c.req.param("product"))))
    // A person's edit: cards they change become theirs, and Claude leaves those alone.
    // With `base`, the board the edit was made on, only what the edit changed is written.
    .put("/api/products/:product/architecture", valid("json", z.object({ architecture: ArchitectureSchema, base: ArchitectureSchema.optional() })), (c) => {
      const b = c.req.valid("json");
      gtm.baseline(c.req.param("product"));
      gtm.truth.saveProduction(c.req.param("product"), b.architecture, b.base);
      gtm.observe(c.req.param("product"), "you");
      return c.json(ws(c.req.param("product")));
    })
    // A product whose .tract file was deleted: put it back from git (working tree only), or stop tracking it.
    .post("/api/products/:product/restore", (c) => {
      const lost = restoreLost(gtm.truth.repoOf(c.req.param("product")));
      gtm.truth.register(gtm.truth.repoOf(c.req.param("product")));
      return c.json(lost);
    })
    .delete("/api/products/:product", (c) => {
      gtm.truth.forget(c.req.param("product"));
      return c.json({ ok: true });
    })
    // The GTMs in the product's file, like pages in a design file. Opening one makes it the board
    // everything works on (this app, and Claude over MCP).
    .post("/api/products/:product/pages", valid("json", z.object({ name: z.string().min(1).max(80), copy: z.boolean().default(false) })), (c) => {
      const b = c.req.valid("json");
      const P = c.req.param("product");
      const from = gtm.truth.pages(P).pages.find((x) => x.id === gtm.truth.pages(P).page)?.name ?? "";
      gtm.truth.addPage(P, b.name, b.copy);
      gtm.activity.record(P, { page: gtm.truth.pages(P).page, who: "you", kind: "page", said: b.copy ? `Forked “${from}” into “${b.name.trim()}”` : `Made a new GTM, “${b.name.trim()}”` });
      gtm.observe(P, "you");
      return c.json(ws(P));
    })
    .post("/api/products/:product/pages/:page/open", (c) => {
      gtm.truth.openPage(c.req.param("product"), c.req.param("page"));
      gtm.observe(c.req.param("product"), "you");
      return c.json(ws(c.req.param("product")));
    })
    .patch("/api/products/:product/pages/:page", valid("json", z.object({ name: z.string().min(1).max(80) })), (c) => {
      gtm.truth.renamePage(c.req.param("product"), c.req.param("page"), c.req.valid("json").name);
      return c.json(ws(c.req.param("product")));
    })
    .delete("/api/products/:product/pages/:page", (c) => {
      gtm.truth.removePage(c.req.param("product"), c.req.param("page"));
      return c.json(ws(c.req.param("product")));
    })
    // The person turns on the commit check for a product's repo (a pre-commit hook; nothing else changes).
    .post("/api/products/:product/commit-check", (c) => {
      const r = installHook(gtm.truth.repoOf(c.req.param("product")));
      if (r === "no-git") throw new GtmError("This folder isn't a git repo, so there's no commit to check.", 409, "no_git");
      return c.json(ws(c.req.param("product")));
    })
    // Undo one of Claude's changes to the board (and any it made after).
    .post("/api/products/:product/history/undo", valid("json", z.object({ at: z.string().max(40) })), (c) => {
      gtm.truth.undo(c.req.param("product"), c.req.valid("json").at);
      gtm.observe(c.req.param("product"), "you", { lead: "Undid an agent's change" });
      return c.json(ws(c.req.param("product")));
    })
    // Keep one of Claude's changes: its cards stop being marked, in every window.
    .post("/api/products/:product/history/keep", valid("json", z.object({ at: z.string().max(40) })), (c) => {
      gtm.truth.keep(c.req.param("product"), c.req.valid("json").at);
      gtm.activity.record(c.req.param("product"), { page: gtm.truth.pages(c.req.param("product")).page, who: "you", kind: "keep", said: "Kept an agent's change" });
      return c.json(ws(c.req.param("product")));
    })
    // Watching the GTM: its checks (links checked now, up to a few seconds), a run kept or undone
    // as one, the trust switch, checkpoints, and the day's boards to replay.
    .get("/api/products/:product/checks", async (c) => c.json(await gtm.checksNow(c.req.param("product"))))
    .post("/api/products/:product/runs/:run/keep", (c) => {
      gtm.keepRun(c.req.param("product"), c.req.param("run"));
      return c.json(ws(c.req.param("product")));
    })
    .post("/api/products/:product/runs/:run/undo", (c) => {
      gtm.undoRun(c.req.param("product"), c.req.param("run"));
      return c.json(ws(c.req.param("product")));
    })
    // Only a person sets this, here. No agent tool can.
    .put("/api/products/:product/trust", valid("json", z.object({ on: z.boolean() })), (c) => {
      gtm.setTrusted(c.req.param("product"), c.req.valid("json").on);
      return c.json(ws(c.req.param("product")));
    })
    .post("/api/products/:product/checkpoints", valid("json", z.object({ name: z.string().max(80).default("") })), (c) => {
      const P = c.req.param("product");
      gtm.activity.saveCheckpoint(P, gtm.truth.pages(P).page, c.req.valid("json").name, "you", gtm.truth.architecture(P));
      return c.json(ws(P));
    })
    .post("/api/products/:product/checkpoints/:id/restore", (c) => {
      gtm.restoreCheckpoint(c.req.param("product"), id(c.req.param("id")), "you");
      return c.json(ws(c.req.param("product")));
    })
    // From `since` (the start of the person's own day, which only their browser knows), else the last `hours`.
    .get("/api/products/:product/replay", valid("query", z.object({ hours: z.coerce.number().min(1).max(24 * 14).default(24), since: z.iso.datetime({ offset: true }).optional() })), (c) => {
      const P = c.req.param("product");
      const q = c.req.valid("query");
      return c.json(gtm.activity.snapshots(P, gtm.truth.pages(P).page, q.since ? new Date(q.since).toISOString() : new Date(Date.now() - q.hours * 3600_000).toISOString()));
    })
    .post("/api/previews", valid("json", z.object({ url: z.url() })), async (c) => c.json(await gtm.previews.refresh(c.req.valid("json").url)))
    .post(
      "/api/products/:product/requests",
      valid("json", z.object({ selection: z.array(z.string()).max(50).default([]), instruction: z.string().min(1).max(2000), asked: z.string().max(300).default("") })),
      (c) => {
        const P = c.req.param("product");
        const b = c.req.valid("json");
        const r = gtm.requests.file(P, b.selection, b.instruction, b.asked);
        runner?.run(r, gtm.truth.repoOf(P));
        return c.json(gtm.requests.get(r.id));
      },
    )
    // A request that waited (filed while no agent could run) can be started later.
    .post("/api/requests/:id/run", (c) => {
      if (!runner) throw new GtmError("No local agent: install Claude Code, or answer it from an agent on tract mcp.", 409, "no_runner");
      const r = gtm.requests.get(id(c.req.param("id")));
      runner.run(r, gtm.truth.repoOf(r.product));
      return c.json(gtm.requests.get(r.id));
    })
    // Connectors: which of the person's Claude Code tools agents may read for a product.
    // A person's click only: no MCP tool can grant an agent access.
    .get("/api/products/:product/connectors", valid("query", z.object({ refresh: z.string().optional() })), async (c) => {
      const P = c.req.param("product");
      return c.json(await gtm.connectors.list(P, gtm.truth.repoOf(P), c.req.valid("query").refresh === "1"));
    })
    .post("/api/products/:product/connectors", valid("json", z.object({ name: z.string().min(1).max(120), on: z.boolean() })), async (c) => {
      const P = c.req.param("product");
      const b = c.req.valid("json");
      return c.json(await gtm.connectors.grant(P, gtm.truth.repoOf(P), b.name, b.on));
    })
    // The portfolio: you across every product, and where each one stands.
    .get("/api/portfolio", (c) => c.json({ you: readYou(), products: gtm.portfolio() }))
    .put(
      "/api/you",
      valid(
        "json",
        z.object({ name: Line.default(""), buyer: Line.default(""), channels: z.array(Line).max(10).default([]), communities: z.array(Line).max(10).default([]), voice: z.array(Line).max(20).default([]) }),
      ),
      (c) => {
        const b = c.req.valid("json");
        const clean = (xs: string[]) => xs.filter(Boolean);
        return c.json(writeYou({ ...b, channels: clean(b.channels), communities: clean(b.communities), voice: clean(b.voice) }));
      },
    )
    .get("/api/products/:product/assets", (c) => {
      const P = c.req.param("product");
      return c.json(gtm.assets.list(P).map((a) => ({ ...a, verdict: gtm.assets.verdict(P, a) })));
    })
    .put(
      "/api/products/:product/assets/:asset",
      valid(
        "json",
        z.object({
          kind: z.enum(ASSET_KINDS).optional(),
          card: z.string().max(80).nullable().optional(),
          title: z.string().max(300).optional(),
          body: z.string().max(20000).optional(),
          file: z.string().max(300).nullable().optional(),
          to: z.string().max(320).nullable().optional(),
        }),
      ),
      (c) => c.json(gtm.assets.save(c.req.param("product"), AssetId.parse(c.req.param("asset")), c.req.valid("json"))),
    )
    .delete("/api/products/:product/assets/:asset", (c) => {
      gtm.assets.remove(c.req.param("product"), AssetId.parse(c.req.param("asset")));
      return c.json({ ok: true as const });
    })
    .post("/api/products/:product/assets/:asset/suggestion", valid("json", z.object({ accept: z.boolean() })), (c) =>
      c.json(gtm.assets.decide(c.req.param("product"), AssetId.parse(c.req.param("asset")), c.req.valid("json").accept)),
    )
    .post("/api/products/:product/assets/:asset/approve", valid("json", z.object({ hash: z.string().regex(/^[0-9a-f]{16}$/), override: z.string().max(300).optional() })), (c) => {
      const b = c.req.valid("json");
      return c.json(gtm.assets.approve(c.req.param("product"), AssetId.parse(c.req.param("asset")), b.hash, b.override));
    })
    // An approved email goes into the person's Gmail drafts through Claude's Gmail connector. Never sent.
    .post("/api/products/:product/assets/:asset/gmail", (c) => {
      if (!runner) throw new GtmError("Putting it in Gmail needs Claude Code on this computer. Copy the text or open it in Gmail instead.", 409, "no_runner");
      const r = gtm.assets.mail(c.req.param("product"), AssetId.parse(c.req.param("asset")));
      if (r.status === "open") runner.mail(r, gtm.truth.repoOf(r.product));
      return c.json(gtm.requests.get(r.id));
    })
    .post("/api/products/:product/assets/:asset/delivered", valid("json", z.object({ via: z.enum(["gmail", "copied"]) })), (c) =>
      c.json(gtm.assets.deliver(c.req.param("product"), AssetId.parse(c.req.param("asset")), c.req.valid("json").via)),
    )
    .post("/api/products/:product/assets/:asset/publish", valid("json", z.object({ replace: z.boolean().default(false) })), (c) =>
      c.json(gtm.assets.publish(c.req.param("product"), AssetId.parse(c.req.param("asset")), c.req.valid("json").replace)),
    )

    // What buyers said, in their exact words, pinned to the card it's about. A quote you
    // bring in (an interview, a support email) is a note to write from, not someone to answer.
    .post(
      "/api/products/:product/said",
      valid("json", z.object({ card: z.string().max(80), quote: z.string().trim().min(3, "Paste what they said, in their words.").max(1000), source: z.string().trim().max(120).default(""), url: z.url().optional() })),
      (c) => {
        const P = c.req.param("product");
        const b = c.req.valid("json");
        if (!gtm.truth.architecture(P).nodes.some((n) => n.id === b.card)) throw new GtmError(`No card "${b.card}" on the board.`, 400, "no_card");
        const { signal } = gtm.signal.addSignal({ product: P, kind: "inbound", title: b.quote.slice(0, 80), evidence: b.quote, sourceName: b.source || "you", ...(b.url ? { sourceUrl: b.url } : {}) });
        gtm.signal.setStatus([signal.id], "answered");
        gtm.truth.linkEvidence(P, b.card, signal.id);
        return c.json({ id: signal.id });
      },
    )
    .delete("/api/products/:product/said/:id", valid("query", z.object({ card: z.string().max(80).default("") })), (c) => {
      gtm.truth.unlinkEvidence(c.req.param("product"), c.req.valid("query").card, id(c.req.param("id")));
      return c.json({ ok: true as const });
    })

    // You did Claude's advised next step (or don't want it): Today goes back to its own.
    .delete("/api/products/:product/advice", valid("query", z.object({ node: z.string().max(80).default("") })), (c) => {
      gtm.board.brief(c.req.param("product"), c.req.valid("query").node, "", "you", "");
      return c.json({ ok: true as const });
    })
    .post("/api/products/:product/advice/adopt", valid("query", z.object({ node: z.string().max(80).default("") })), (c) => {
      gtm.board.adopt(c.req.param("product"), c.req.valid("query").node);
      return c.json({ ok: true as const });
    })
    // A person's call: the bet a product makes, the test that decides it, keep, kill or scale.
    .put(
      "/api/products/:product/bet",
      valid(
        "json",
        z.object({
          stage: z.enum(STAGES),
          says: Line.default(""),
          test: z
            .object({ by: z.union([z.string().regex(DATE, "Use a date like 2027-01-05."), z.literal("")]).default(""), pass: z.string().max(200).default("") })
            .nullable()
            .default(null),
          primary: Line.default(""),
          // Left out, the count stays as last saved: a keep/kill call never undoes a count typed a moment before.
          count: z.object({ n: z.number().int().min(0).max(1_000_000), on: Day }).nullable().optional(),
          log: z.array(z.object({ on: z.string().max(40), stage: z.enum(STAGES), why: z.string().max(300).default(""), n: z.number().int().min(0).max(1_000_000).optional() })).max(200).default([]),
          // Earlier checks on the way. Left out, they stay as last saved; [] clears them.
          checkpoints: z.array(z.object({ by: Day, atLeast: z.number().int().min(0).max(1_000_000) })).max(12).optional(),
        }),
      ),
      (c) => {
        const P = c.req.param("product");
        const b = c.req.valid("json");
        const was = gtm.truth.offer(P).bet;
        // A call on a bet a tool counts is made at the tool's number, not the last hand count.
        const reading = primaryOf(b.primary, Object.values(gtm.readings.latest(P)).flat());
        const log = reading ? b.log.map((e, i) => (i >= (was?.log.length ?? 0) && e.n === undefined ? { ...e, n: reading.value } : e)) : b.log;
        const checkpoints = b.checkpoints ?? was?.checkpoints;
        const saved = gtm.truth.setBet(P, { ...b, log, count: b.count === undefined ? (was?.count ?? null) : b.count, checkpoints: checkpoints?.length ? checkpoints : undefined });
        const said =
          b.stage !== (was?.stage ?? "testing") ? `Called the bet: ${b.stage === "killed" ? "killed it" : b.stage === "scaling" ? "keep and scale" : b.stage}` : b.count && b.count.n !== was?.count?.n ? `Counted ${b.count.n} for the bet` : b.says !== (was?.says ?? "") ? "Rewrote the bet" : (b.test?.pass ?? "") !== (was?.test?.pass ?? "") || (b.test?.by ?? "") !== (was?.test?.by ?? "") ? "Changed the bet's test" : "";
        if (said) gtm.activity.record(P, { page: gtm.truth.pages(P).page, who: "you", kind: "bet", said });
        return c.json(saved);
      },
    )

    // Pull what came back by ref from the tools the person granted (read-only, Haiku, a few cents,
    // within the product's daily ceiling). Nothing is sent or changed: results are stored and the
    // bet's count fills in from them.
    .post("/api/products/:product/results/pull", async (c) => {
      const P = c.req.param("product");
      gtm.truth.repoOf(P);
      const r = await pullNow(gtm, runner, P);
      return c.json({ ok: r.ok, recorded: r.recorded, note: r.note, missing: r.missing, costUsd: r.costUsd, since: r.since });
    })

    .post(
      "/api/start",
      valid(
        "json",
        z.object({ dir: Dir }),
      ),
      (c) => {
        const { dir } = c.req.valid("json");
        if (!runner) throw new GtmError("Starting from the app needs Claude Code on this computer. Or run `tract init` in the repo.", 409, "no_runner");
        checkStartable(dir);
        runner.start(dir);
        live.track(dir);
        return c.json(startOf(dir));
      },
    )
    // Without Claude Code (or by choice): a blank .tract file and an empty board to fill by hand.
    .post("/api/start/blank", valid("json", z.object({ dir: Dir })), (c) => {
      const { dir } = c.req.valid("json");
      startRepo(dir);
      return c.json({ product: gtm.truth.register(dir).product });
    })
    // Your repos, most recently used first, with the product each one already is.
    .get("/api/repos", (c) => {
      const products = gtm.truth.list();
      return c.json(findRepos().map((r) => ({ ...r, product: products.find((p) => p.dir.toLowerCase() === r.dir.toLowerCase())?.id ?? null })));
    })
    // A repo that already has a .tract file joins in one click.
    .post("/api/register", valid("json", z.object({ dir: Dir })), (c) => c.json({ product: gtm.truth.register(c.req.valid("json").dir).product }))
    .get("/api/start", valid("query", z.object({ dir: z.string().max(500).default("").transform(expandHome) })), (c) => c.json(startOf(c.req.valid("query").dir)))

    .delete("/api/requests/:id", (c) => {
      runner?.stop(id(c.req.param("id")));
      gtm.requests.cancel(id(c.req.param("id")));
      return c.json({ ok: true as const });
    })

    // Live Signal
    .post("/api/signals/dismiss", valid("json", z.object({ signalIds: Ids, reason: z.string().min(1).max(100) })), (c) => {
      const b = c.req.valid("json");
      return c.json(gtm.signal.dismiss(b.signalIds, b.reason));
    })
    .post("/api/signals/:id/reopen", (c) => c.json(gtm.signal.reopen(id(c.req.param("id")))));

  // The built web app. Hashed files under /assets never change, so they cache for a year;
  // index.html always revalidates so a new build shows on the next load. Any other path
  // that isn't /api falls back to index.html (the app routes by hash).
  let statics: { files: MiddlewareHandler; index: MiddlewareHandler } | null = null;
  const built = () => {
    if (!statics && existsSync(WEB_DIR)) {
      const onFound = (path: string, c: { header: (k: string, v: string) => void }) =>
        c.header("cache-control", path.includes("/assets/") && !path.endsWith(".html") ? "public, max-age=31536000, immutable" : "no-cache");
      statics = { files: serveStatic({ root: WEB_DIR, onFound }), index: serveStatic({ path: join(WEB_DIR, "index.html"), onFound }) };
    }
    return statics;
  };
  app.get("*", async (c, next) => {
    if (c.req.path.startsWith("/api/")) return next();
    const s = built();
    if (!s) return c.text("The app isn't built. Run `pnpm build` in the gtm repo.", 500);
    const file = await s.files(c, async () => undefined);
    if (file) return file;
    return (await s.index(c, async () => undefined)) ?? c.text("The app isn't built. Run `pnpm build` in the gtm repo.", 500);
  });
  return app;
};

export type AppType = ReturnType<typeof createApp>;

export const startServer = (gtm: Gtm, port: number, runner: AgentRunner | null = null, dbPath: string = defaultDbPath()): Promise<string> =>
  new Promise((resolve) => {
    serve({ fetch: createApp(gtm, runner, dbPath).fetch, hostname: "127.0.0.1", port }, (info) => resolve(`http://127.0.0.1:${info.port}`));
  });
