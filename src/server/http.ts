// The app's local API. Binds to 127.0.0.1 only: it holds personal data. This is
// where a person's clicks arrive, so human-only commands (approve, confirm,
// commit, override, mark delivered) live here and nowhere else. Nothing here sends.
//
// Routes are chained so `AppType` carries every path, input and answer to the web
// app's typed client (web/src/lib/api.ts): change a route here and the app stops compiling.

import { SAID_KINDS } from "../core/said.ts";
import { primaryOf } from "../core/bet.ts";
import { existsSync, readFileSync } from "node:fs";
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
import { doing, type AgentRunner } from "../canvas/runner.ts";
import { fillBranches, noteJob, pullNow } from "../canvas/schedule.ts";
import { ArchitectureSchema } from "../truth/architecture.ts";
import { BindingSchema, devCopyOf, findTract } from "../truth/files.ts";
import { GtmOfferEdit } from "../truth/index.ts";
import { restoreLost } from "../truth/lost.ts";
import { CanvasSchema, readScratch, writeScratch } from "../truth/scratch.ts";
import { calibrationOf, cardPages } from "../core/branches.ts";
import { localDay } from "../core/dates.ts";
import { readYou, writeYou } from "../truth/portfolio.ts";
import { checkStartable, expandHome, hookInstalled, installHook, startRepo } from "../truth/start.ts";
import { findRepos } from "./repos.ts";
import { createDoor, DOOR } from "../env/door.ts";
import { createEnv } from "../env/index.ts";
import { watchEvidence } from "../env/ideas.ts";
import { FILL_ASKED } from "./launch.ts";
import { createLive } from "./live.ts";
import { guard, launchKey, withKey, type Guard } from "./guard.ts";
import { ASSET_KINDS, STAGES, RULE_KINDS } from "../core/types.ts";
import { EVERY } from "../core/lists.ts";
import { GtmError } from "../shared/errors.ts";
import { build, buildLabel, running, skewOf } from "../shared/build.ts";
import { serial } from "../shared/serial.ts";
import { str } from "../shared/sql.ts";
import { withYesSource } from "../shared/yes.ts";
import type { ActivityKind } from "../core/types.ts";
import type { WorkspaceStore } from "../core/store.ts";

// Writes that are a person's yes: they decide what an agent asked for, let something out, spend, grant,
// or say what's true. Each says what a yes from outside the app's page is called in Activity. A write
// route is here or in NOT_A_YES (tests/holes.test.ts), so a new one has to say which it is.
export const YESES: Record<string, { kind: ActivityKind; said: string }> = {
  "POST /api/products/:product/claims/:claim/confirm": { kind: "fact", said: "A fact was confirmed" },
  "DELETE /api/products/:product/claims/:claim": { kind: "fact", said: "A fact was dropped" },
  "POST /api/products/:product/rules": { kind: "page", said: "A rule was added" },
  "POST /api/proposals/:id": { kind: "proposal", said: "A suggestion was decided" },
  "POST /api/products/:product/assets/:asset/suggestion": { kind: "copy", said: "Suggested words were decided" },
  "POST /api/products/:product/assets/:asset/approve": { kind: "copy", said: "Copy was approved" },
  "POST /api/products/:product/assets/:asset/approve-template": { kind: "copy", said: "Copy was approved" },
  "POST /api/products/:product/assets/:asset/items/:item/approve": { kind: "copy", said: "Copy was approved" },
  "POST /api/products/:product/replies/approve": { kind: "copy", said: "Copy was approved" },
  "POST /api/products/:product/assets/:asset/delivered": { kind: "copy", said: "Copy was marked sent" },
  "POST /api/products/:product/assets/:asset/publish": { kind: "copy", said: "Copy was published" },
  "POST /api/products/:product/assets/:asset/pull-request": { kind: "copy", said: "Copy was published" },
  "POST /api/products/:product/assets/:asset/gmail": { kind: "copy", said: "Copy was put in Gmail drafts" },
  "POST /api/products/:product/communities/resume": { kind: "page", said: "A paused community was resumed" },
  "PUT /api/products/:product/pages/:page/offer": { kind: "page", said: "The offer was changed" },
  "PUT /api/products/:product/branches/:page/prediction": { kind: "bet", said: "A prediction was written" },
  "POST /api/products/:product/branches/:page/merge": { kind: "page", said: "A branch was merged" },
  "PUT /api/products/:product/bet": { kind: "bet", said: "The bet was changed" },
  "POST /api/products/:product/advice/adopt": { kind: "advice", said: "An agent's advice was taken" },
  "POST /api/products/:product/changes": { kind: "proposal", said: "A change to the code was started" },
  "POST /api/products/:product/asks/build": { kind: "proposal", said: "A change to the code was started" },
  "POST /api/changes/:id/start": { kind: "proposal", said: "A change to the code was started" },
  "DELETE /api/changes/:id": { kind: "proposal", said: "A change to the code was turned down" },
  "POST /api/products/:product/asks/shipped": { kind: "page", said: "Something was said to have shipped" },
  "PUT /api/products/:product/trust": { kind: "keep", said: "Trust for agent changes was set" },
  "POST /api/products/:product/runs/:run/keep": { kind: "keep", said: "Changes were kept" },
  "POST /api/products/:product/history/keep": { kind: "keep", said: "Changes were kept" },
  "POST /api/products/:product/connectors": { kind: "keep", said: "What agents may read was changed" },
  "POST /api/portfolio/connectors": { kind: "keep", said: "What agents may read was changed" },
  "PUT /api/portfolio/budget": { kind: "keep", said: "The daily budget for agent work was changed" },
  "POST /api/key": { kind: "keep", said: "A key that can say yes for you was made" },
};
const YES_ROUTES = Object.entries(YESES).map(([route, what]) => {
  const [method = "", path = ""] = route.split(" ");
  return { method, path: new RegExp(`^${path.replace(/:[a-z]+/g, "([^/]+)")}$`), route, what };
});

// Every other write, and why it isn't a yes.
export const NOT_A_YES: Record<string, string[]> = {
  "a person's own edit, which nothing goes out on": [
    "PUT /api/products/:product/architecture",
    "PUT /api/products/:product/things/layout",
    "PUT /api/products/:product/scratch",
    "PUT /api/products/:product/assets/:asset",
    "DELETE /api/products/:product/assets/:asset",
    "POST /api/products/:product/pages",
    "POST /api/products/:product/pages/:page/open",
    "PATCH /api/products/:product/pages/:page",
    "DELETE /api/products/:product/pages/:page",
    "POST /api/products/:product/branches",
    "POST /api/products/:product/checkpoints",
    "DELETE /api/products/:product/advice",
    "PUT /api/you",
  ],
  "puts something back as it was": ["POST /api/products/:product/restore", "POST /api/products/:product/history/undo", "POST /api/products/:product/runs/:run/undo", "POST /api/products/:product/checkpoints/:id/restore"],
  "writes down what was heard or came back": ["POST /api/products/:product/said", "DELETE /api/products/:product/said/:id", "POST /api/products/:product/results/said", "POST /api/signals/dismiss", "POST /api/signals/:id/reopen"],
  "asks an agent for work: it shows as asked, within the day's budget": [
    "POST /api/products/:product/requests",
    "POST /api/requests/:id/run",
    "DELETE /api/requests/:id",
    "POST /api/products/:product/lists/:card/job",
    "POST /api/products/:product/lists/:card/fill",
    "POST /api/products/:product/branches/fill",
    "POST /api/products/:product/results/pull",
    "POST /api/start",
  ],
  "sets a product up, or reads a page": ["POST /api/start/blank", "POST /api/register", "DELETE /api/products/:product", "POST /api/products/:product/commit-check", "POST /api/portfolio/commit-check", "POST /api/previews"],
  "the protocol's own door, where a yes is a signature": ["POST /tract/v0/look", "POST /tract/v0/say"],
};

// Writes that wait on the outside world, so they don't queue behind each other or hold others up.
const OUTSIDE = /^\/api\/(previews$|portfolio\/connectors$|products\/[^/]+\/(results\/pull|connectors)$)/;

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
    if (!result.success) throw new GtmError(issues(result.error), 400, "invalid");
  });

// A write's body is JSON (the guard refuses any other type); a missing one counts as {} so the
// schema's defaults apply, as this API always has. Unreadable JSON is a 400.
const emptyJson: MiddlewareHandler = async (c, next) => {
  if (c.req.method === "GET" || c.req.method === "HEAD") return next();
  const text = await c.req.text();
  if (text.trim()) {
    try {
      JSON.parse(text);
    } catch {
      return c.json({ error: "The body isn't valid JSON.", code: "invalid" }, 400);
    }
  }
  const headers = new Headers(c.req.raw.headers);
  headers.set("content-type", "application/json");
  c.req.raw = new Request(c.req.raw.url, { method: c.req.method, headers, body: text.trim() ? text : "{}", signal: c.req.raw.signal });
  c.req.bodyCache = {};
  return next();
};

// `store`: the store /api/events listens to; null (tests) watches the products' .tract files only.
// `door`: the launch key and port the guard checks (src/server/guard.ts). Tests leave it open.
export const createApp = (gtm: Gtm, runner: AgentRunner | null = null, store: WorkspaceStore | null = null, door: Guard = { key: null, port: null }) => {
  const writes = serial();
  const live = createLive({ products: () => gtm.truth.list(), store, starting: (dir) => runner?.starting(dir) ?? null });
  const ws = async (product: string) => ({ ...(await gtm.workspace(product)), runner: runner?.name ?? null });
  const pageOf = async (product: string) => (await gtm.truth.pages(product)).page;
  // The products a yes was about: the one it names, the one its suggestion or change belongs to, or
  // every one when it reaches them all (the budget, a key).
  const touchedBy = async (route: string, first: string, body: () => Promise<{ products: string[] }>): Promise<string[]> => {
    if (route.includes("/:product/")) return [first];
    if (route.includes("/proposals/")) return (await gtm.truth.proposals()).filter((p) => p.id === Number(first)).map((p) => p.product);
    if (route.includes("/changes/")) return [(await gtm.changes.get(Number(first))).product];
    if (route.endsWith("/connectors")) return (await body()).products;
    return (await gtm.truth.list()).map((p) => p.id);
  };
  // A .tract file that changed and nobody here wrote it (a git checkout, a hand edit, an agent
  // editing the YAML): once writes settle, the feed says what changed. Writers that record their
  // own line (this server, tract mcp) leave nothing new to say.
  const settling = new Map<string, ReturnType<typeof setTimeout>>();
  let watching = false;
  const watchOutside = async () => {
    if (watching) return;
    watching = true;
    for (const p of await gtm.truth.list()) {
      try {
        await gtm.baseline(p.id);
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
          // A file mid-edit or broken says so on the board; the feed waits for a readable one.
          gtm.observe(p, "file", { lead: "The file changed outside Tract" }).catch(() => undefined);
        }, 1500),
      );
    });
  };
  // Starting a product from the app: Claude reads the repo and drafts its .tract file and the first board.
  // `hook`: commits in that repo are now checked against the facts (starting turns it on).
  const startOf = async (dir: string) => ({ run: runner?.starting(dir) ?? null, product: (await gtm.truth.list()).find((p) => p.dir === dir)?.id ?? null, hook: isAbsolute(dir) && hookInstalled(dir) });

  const app = new Hono()
    .onError((err, c) => {
      if (err instanceof z.core.$ZodError) return c.json({ error: issues(err), code: "invalid" }, 400);
      if (err instanceof GtmError) return c.json({ error: err.message, code: err.code }, err.status as 400);
      if (err instanceof HTTPException) return c.json({ error: err.message, code: "invalid" }, err.status);
      // Anything else is Tract's own fault (a query, the store, an SDK): a plain line for the screen,
      // and the raw text in `detail`, which the app folds away.
      return c.json({ error: "Something went wrong in Tract. Try again; if it keeps happening, the details say why.", code: "internal", detail: (err.message || String(err)).slice(0, 2000) }, 500);
    })
    .use("/api/*", guard(door))
    .use("/api/*", emptyJson)
    // Writes run one at a time, in order (src/shared/serial.ts), except the few that wait on the
    // outside world (an agent's pull, a page, the connector list): those never held the others up.
    .use("/api/*", async (c, next) => {
      if (c.req.method === "GET" || c.req.method === "HEAD" || OUTSIDE.test(c.req.path)) return next();
      return writes(() => next());
    })
    // A person's yes records where it came from (src/truth/yeses.ts). The app's page is a browser, and
    // a browser marks its own requests (Sec-Fetch-Site, Sec-Fetch-Mode); curl, a script or an agent that
    // read the launch key from the page doesn't, unless it sets out to fake them. Server-side there's no
    // way to see an agent's environment, so a yes without the marks still goes through (the browser tests
    // drive the API this way) but is recorded as "api" and flagged in Activity for the person to check.
    .use("/api/*", async (c, next) => {
      const yes = YES_ROUTES.find((r) => r.method === c.req.method && r.path.test(c.req.path));
      if (!yes) return next();
      const browser = c.req.header("sec-fetch-site") === "same-origin" && c.req.header("sec-fetch-mode") !== undefined;
      await withYesSource({ via: browser ? "app" : "api", flagged: !browser }, () => next());
      if (browser || c.res.status >= 400) return;
      const products = await touchedBy(yes.route, decodeURIComponent(yes.path.exec(c.req.path)?.[1] ?? ""), () => c.req.json<{ products: string[] }>()).catch(() => []);
      for (const product of products)
        await gtm.activity.record(product, { page: await pageOf(product).catch(() => undefined), who: "Not the app", kind: yes.what.kind, said: `${yes.what.said} through Tract's API, not from the app's page. If that wasn't you, undo it and look at what can reach Tract on this computer.` }).catch(() => undefined);
    })

    // lean=1: the menu only (what the app reads); without it, every find and person too, as before.
    .get("/api/state", valid("query", z.object({ lean: z.string().optional() })), async (c) => c.json(await gtm.state({ lean: c.req.valid("query").lean === "1" })))

    // Which code this server runs, which code every other Tract process runs when it differs, and the
    // products a dev build wrote a copy of instead of the real file (src/shared/build.ts, src/truth/files.ts).
    .get("/api/build", async (c) => {
      const all = running();
      const me = all.find((r) => r.pid === process.pid) ?? { role: "app" as const, pid: process.pid, started: "", dev: process.env.TRACT_DEV === "1", build: build() };
      const devCopies = (await gtm.truth.list()).flatMap((p) => {
        try {
          const file = findTract(p.dir);
          return existsSync(devCopyOf(file).copy) ? [{ product: p.id, name: p.name, file }] : [];
        } catch {
          return [];
        }
      });
      return c.json({ commit: me.build.commit, label: buildLabel(me.build), dev: me.dev, skew: skewOf(me, all), devCopies });
    })

    // What changed, pushed: { product, kind } per change (see live.ts), and a comment every 20s.
    .get("/api/events", (c) =>
      streamSSE(c, async (stream) => {
        await watchOutside();
        const off = live.subscribe((e) => {
          stream.writeSSE({ event: "change", data: JSON.stringify(e) }).catch(() => undefined);
        });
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
    .get("/api/products/:product/offer", async (c) => c.json(await gtm.truth.offer(c.req.param("product"))))
    .post("/api/products/:product/claims/:claim/confirm", async (c) => {
      await gtm.confirmClaim(c.req.param("product"), c.req.param("claim"));
      return c.json(await gtm.truth.offer(c.req.param("product")));
    })
    // A person takes a fact out of the .tract file. Agents can only suggest it (propose_fact_change).
    .delete("/api/products/:product/claims/:claim", async (c) => {
      await gtm.dropClaim(c.req.param("product"), c.req.param("claim").toLowerCase());
      return c.json(await gtm.truth.offer(c.req.param("product")));
    })
    .post("/api/products/:product/rules", valid("json", z.object({ scope: Scope.default("global"), kind: z.enum(RULE_KINDS), value: z.string().min(1).max(300) })), async (c) => {
      const b = c.req.valid("json");
      return c.json(await gtm.truth.commitRule(c.req.param("product"), { scope: b.scope as "global", kind: b.kind, value: b.value }));
    })
    .post("/api/proposals/:id", valid("json", z.object({ decision: z.enum(["accepted", "rejected"]) })), async (c) => c.json(await gtm.truth.decide(id(c.req.param("id")), c.req.valid("json").decision)))

    // The canvas of real things: pages with proof under each sentence, rivals, and where you put them.
    .get("/api/products/:product/things", async (c) => c.json(await gtm.things(c.req.param("product"))))
    // A card's list: its rows for the table, its job's switch, and a run now. Tract only finds and
    // saves; the person drops rows, and nothing is ever sent.
    .get("/api/products/:product/lists/:card", async (c) => c.json(await gtm.listRows(c.req.param("product"), c.req.param("card"))))
    .post("/api/products/:product/lists/:card/job", valid("json", z.object({ on: z.boolean(), every: z.enum(EVERY) }).nullable()), async (c) => {
      await gtm.setJob(c.req.param("product"), c.req.param("card"), c.req.valid("json"));
      return c.json(await gtm.lists(c.req.param("product")));
    })
    .post("/api/products/:product/lists/:card/fill", async (c) => {
      const P = c.req.param("product");
      const r = await gtm.fillRequest(P, c.req.param("card"));
      if (r.status === "open") await runner?.run(r, await gtm.truth.repoOf(P));
      return c.json(await gtm.requests.get(r.id));
    })
    .put("/api/products/:product/things/layout", valid("json", z.object({ moves: z.record(z.string().max(120), z.tuple([z.number().finite(), z.number().finite()])) })), async (c) =>
      c.json({ layout: await gtm.setThingsLayout(c.req.param("product"), c.req.valid("json").moves) }),
    )
    // A page's picture. Never changes once taken, so it's cached for good.
    .get("/api/shots/:id", async (c) => {
      const img = await gtm.shots.image(id(c.req.param("id")));
      if (!img) throw new GtmError("No such picture.", 404, "unknown_shot");
      return c.body(new Uint8Array(img.data), 200, { "content-type": img.mime, "cache-control": "private, max-age=31536000, immutable" });
    })

    // The board. People edit it here; Claude edits it over MCP, and its edits can be undone here.
    .get("/api/products/:product/workspace", async (c) => c.json(await ws(c.req.param("product"))))
    // Where each person or company stands with the product, derived each time (core/relationships.ts).
    // People data, served only to the app on this machine.
    .get("/api/products/:product/people", async (c) => {
      const product = c.req.param("product");
      await gtm.truth.repoOf(product);
      return c.json({ product, relationships: await gtm.relationships(product), asks: await gtm.asks(product) });
    })
    // A result in one sentence, typed by the person ("Dee replied", "Sam paid $49"). A question back
    // with its choices when the sentence is unclear; the app sends it again with the choice.
    .post("/api/products/:product/results/said", valid("json", z.object({ sentence: z.string().trim().min(1).max(500), who: z.number().int().optional(), kind: z.enum(SAID_KINDS).optional(), ref: z.string().max(200).optional() })), async (c) => {
      const product = c.req.param("product");
      await gtm.truth.repoOf(product);
      const { sentence, ...choice } = c.req.valid("json");
      return c.json(await gtm.said(product, sentence, choice));
    })
    // A person's edit: cards they change become theirs, and Claude leaves those alone.
    // With `base`, the board the edit was made on, only what the edit changed is written.
    // `by: "tract"`: the app did it on its own (the first-open layout), so Activity credits Tract.
    .put("/api/products/:product/architecture", valid("json", z.object({ architecture: ArchitectureSchema, base: ArchitectureSchema.optional(), by: z.literal("tract").optional() })), async (c) => {
      const b = c.req.valid("json");
      await gtm.baseline(c.req.param("product"));
      await gtm.truth.saveProduction(c.req.param("product"), b.architecture, b.base);
      await gtm.observe(c.req.param("product"), b.by === "tract" ? "Tract" : "you");
      return c.json(await ws(c.req.param("product")));
    })
    // A product whose .tract file was deleted: put it back from git (working tree only), or stop tracking it.
    .post("/api/products/:product/restore", async (c) => {
      const repo = await gtm.truth.repoOf(c.req.param("product"));
      const lost = restoreLost(repo);
      await gtm.truth.register(repo);
      return c.json(lost);
    })
    .delete("/api/products/:product", async (c) => {
      await gtm.truth.forget(c.req.param("product"));
      return c.json({ ok: true });
    })
    // The GTMs in the product's file, like pages in a design file. Opening one makes it the board
    // everything works on (this app, and Claude over MCP).
    .post("/api/products/:product/pages", valid("json", z.object({ name: z.string().min(1).max(80), copy: z.boolean().default(false) })), async (c) => {
      const b = c.req.valid("json");
      const P = c.req.param("product");
      const was = await gtm.truth.pages(P);
      const from = was.pages.find((x) => x.id === was.page)?.name ?? "";
      await gtm.truth.addPage(P, b.name, b.copy);
      await gtm.activity.record(P, { page: await pageOf(P), who: "you", kind: "page", said: b.copy ? `Copied “${from}” into a new branch, “${b.name.trim()}”` : `Made a new branch, “${b.name.trim()}”` });
      await gtm.observe(P, "you");
      return c.json(await ws(P));
    })
    .post("/api/products/:product/pages/:page/open", async (c) => {
      await gtm.truth.openPage(c.req.param("product"), c.req.param("page"));
      await gtm.observe(c.req.param("product"), "you");
      return c.json(await ws(c.req.param("product")));
    })
    .patch("/api/products/:product/pages/:page", valid("json", z.object({ name: z.string().min(1).max(80) })), async (c) => {
      await gtm.truth.renamePage(c.req.param("product"), c.req.param("page"), c.req.valid("json").name);
      return c.json(await ws(c.req.param("product")));
    })
    // A GTM's own offer: its promise, price, offer line and groups of buyers. An empty value takes one back.
    .put("/api/products/:product/pages/:page/offer", valid("json", GtmOfferEdit), async (c) => {
      const P = c.req.param("product");
      const page = c.req.param("page");
      await gtm.truth.setGtmOffer(P, page, c.req.valid("json"));
      const name = (await gtm.truth.pages(P)).pages.find((x) => x.id === page)?.name ?? page;
      await gtm.activity.record(P, { page, who: "you", kind: "page", said: `Changed the offer for “${name}”` });
      await gtm.observe(P, "you");
      return c.json(await ws(P));
    })
    .delete("/api/products/:product/pages/:page", async (c) => {
      await gtm.truth.removePage(c.req.param("product"), c.req.param("page"));
      return c.json(await ws(c.req.param("product")));
    })
    // The person turns on the commit check for a product's repo (a pre-commit hook; nothing else changes).
    .post("/api/products/:product/commit-check", async (c) => {
      const r = installHook(await gtm.truth.repoOf(c.req.param("product")));
      if (r === "no-git") throw new GtmError("This folder isn't a git repo, so there's no commit to check.", 409, "no_git");
      return c.json(await ws(c.req.param("product")));
    })
    // Undo one of Claude's changes to the board (and any it made after).
    .post("/api/products/:product/history/undo", valid("json", z.object({ at: z.string().max(40) })), async (c) => {
      const product = c.req.param("product");
      const { at } = c.req.valid("json");
      // A change on a branch that isn't open is undone there; the open one stays open.
      const [open, on] = [await pageOf(product), (await gtm.truth.histories(product)).find((h) => h.at === at)?.page];
      if (on && on !== open) await gtm.truth.undoOn(product, on, at);
      else await gtm.truth.undo(product, at);
      await gtm.observe(c.req.param("product"), "you", { lead: "Undid an agent's change" });
      return c.json(await ws(c.req.param("product")));
    })
    // Keep one of Claude's changes: its cards stop being marked, in every window.
    .post("/api/products/:product/history/keep", valid("json", z.object({ at: z.string().max(40) })), async (c) => {
      await gtm.truth.keep(c.req.param("product"), c.req.valid("json").at);
      await gtm.activity.record(c.req.param("product"), { page: await pageOf(c.req.param("product")), who: "you", kind: "keep", said: "Kept an agent's change" });
      return c.json(await ws(c.req.param("product")));
    })
    // Watching the GTM: its checks (links checked now, up to a few seconds), a run kept or undone
    // as one, the trust switch, checkpoints, and the day's boards to replay.
    .get("/api/products/:product/checks", async (c) => c.json(await gtm.checksNow(c.req.param("product"))))
    .post("/api/products/:product/runs/:run/keep", async (c) => {
      await gtm.keepRun(c.req.param("product"), c.req.param("run"));
      return c.json(await ws(c.req.param("product")));
    })
    .post("/api/products/:product/runs/:run/undo", async (c) => {
      await gtm.undoRun(c.req.param("product"), c.req.param("run"));
      return c.json(await ws(c.req.param("product")));
    })
    // Only a person sets this, here. No agent tool can.
    .put("/api/products/:product/trust", valid("json", z.object({ on: z.boolean() })), async (c) => {
      await gtm.setTrusted(c.req.param("product"), c.req.valid("json").on);
      return c.json(await ws(c.req.param("product")));
    })
    .post("/api/products/:product/checkpoints", valid("json", z.object({ name: z.string().max(80).default("") })), async (c) => {
      const P = c.req.param("product");
      await gtm.activity.saveCheckpoint(P, await pageOf(P), c.req.valid("json").name, "you", await gtm.truth.architecture(P));
      return c.json(await ws(P));
    })
    .post("/api/products/:product/checkpoints/:id/restore", async (c) => {
      await gtm.restoreCheckpoint(c.req.param("product"), id(c.req.param("id")), "you");
      return c.json(await ws(c.req.param("product")));
    })
    // From `since` (the start of the person's own day, which only their browser knows), else the last `hours`.
    .get("/api/products/:product/replay", valid("query", z.object({ hours: z.coerce.number().min(1).max(24 * 14).default(24), since: z.iso.datetime({ offset: true }).optional() })), async (c) => {
      const P = c.req.param("product");
      const q = c.req.valid("query");
      return c.json(await gtm.activity.snapshots(P, await pageOf(P), q.since ? new Date(q.since).toISOString() : new Date(Date.now() - q.hours * 3600_000).toISOString()));
    })
    .post("/api/previews", valid("json", z.object({ url: z.url() })), async (c) => c.json(await gtm.previews.refresh(c.req.valid("json").url)))
    .post(
      "/api/products/:product/requests",
      valid("json", z.object({ selection: z.array(z.string()).max(50).default([]), instruction: z.string().min(1).max(2000), asked: z.string().max(300).default("") })),
      async (c) => {
        const P = c.req.param("product");
        const b = c.req.valid("json");
        const r = await gtm.requests.file(P, b.selection, b.instruction, b.asked);
        await runner?.run(r, await gtm.truth.repoOf(P));
        return c.json(await gtm.requests.get(r.id));
      },
    )
    // A request that waited (filed while no agent could run) can be started later.
    .post("/api/requests/:id/run", async (c) => {
      if (!runner) throw new GtmError("No local agent: install Claude Code, or answer it from an agent on tract mcp.", 409, "no_runner");
      const r = await gtm.requests.get(id(c.req.param("id")));
      await runner.run(r, await gtm.truth.repoOf(r.product));
      return c.json(await gtm.requests.get(r.id));
    })
    // Connectors: which of the person's Claude Code tools agents may read for a product.
    // A person's click only: no MCP tool can grant an agent access.
    .get("/api/products/:product/connectors", valid("query", z.object({ refresh: z.string().optional() })), async (c) => {
      const P = c.req.param("product");
      return c.json(await gtm.connectors.list(P, await gtm.truth.repoOf(P), c.req.valid("query").refresh === "1"));
    })
    .post("/api/products/:product/connectors", valid("json", z.object({ name: z.string().min(1).max(120), on: z.boolean() })), async (c) => {
      const P = c.req.param("product");
      const b = c.req.valid("json");
      return c.json(await gtm.connectors.grant(P, await gtm.truth.repoOf(P), b.name, b.on));
    })
    // The record: what each change did, and what broke.
    .get("/api/products/:product/happened", valid("query", z.object({ pages: z.string().max(2000).optional() })), async (c) => {
      const pages = c.req.valid("query").pages?.split(",").filter((p) => p.startsWith("/"));
      return c.json(await gtm.record.happened({ product: c.req.param("product"), ...(pages?.length ? { pages } : {}) }));
    })
    // The portfolio: you across every product, and where each one stands.
    // `runner`: the agent Tract can start here, or null when only an agent on tract mcp answers asks.
    .get("/api/portfolio", async (c) => c.json({ you: readYou(), ...(await gtm.home()), budget: await gtm.budget.today(), runner: runner?.name ?? null }))
    // One product's row, its decisions and its menu line: what the home reads again when only it changed.
    .get("/api/portfolio/:product", async (c) => c.json(await gtm.portfolioRow(c.req.param("product"))))
    // Setup for many products in one step, for the products the person chose.
    .post("/api/portfolio/commit-check", valid("json", z.object({ products: z.array(z.string().min(1).max(120)).min(1).max(1000) })), async (c) => {
      const done: string[] = [];
      const skipped: { product: string; why: string }[] = [];
      for (const p of c.req.valid("json").products) {
        try {
          if (installHook(await gtm.truth.repoOf(p)) === "no-git") skipped.push({ product: p, why: "not a git repo" });
          else done.push(p);
        } catch (e) {
          skipped.push({ product: p, why: e instanceof Error ? e.message : String(e) });
        }
      }
      return c.json({ done, skipped });
    })
    .post("/api/portfolio/connectors", valid("json", z.object({ name: z.string().min(1).max(120), on: z.boolean(), products: z.array(z.string().min(1).max(120)).min(1).max(1000) })), async (c) => {
      const b = c.req.valid("json");
      const products = [];
      for (const p of b.products) products.push({ id: p, repo: await gtm.truth.repoOf(p) });
      return c.json({ granted: await gtm.connectors.grantMany(products, b.name, b.on) });
    })
    // One daily budget for agent work across every product.
    .put("/api/portfolio/budget", valid("json", z.object({ daily: z.number().min(0).max(10_000) })), async (c) => {
      await gtm.budget.setDaily(c.req.valid("json").daily);
      return c.json(await gtm.budget.today());
    })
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
    .get("/api/products/:product/assets", async (c) => {
      const P = c.req.param("product");
      const out = [];
      for (const a of await gtm.assets.list(P)) out.push({ ...a, verdict: await gtm.assets.verdict(P, a) });
      return c.json(out);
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
          // A template's items: who each goes to and what fills it in.
          items: z.array(z.object({ key: z.string().max(60).optional(), to: z.string().max(320).nullable().optional(), with: z.record(z.string().max(40), z.string().max(400)).optional() })).max(500).nullable().optional(),
        }),
      ),
      async (c) => c.json(await gtm.assets.save(c.req.param("product"), AssetId.parse(c.req.param("asset")), c.req.valid("json"))),
    )
    .delete("/api/products/:product/assets/:asset", async (c) => {
      await gtm.assets.remove(c.req.param("product"), AssetId.parse(c.req.param("asset")));
      return c.json({ ok: true as const });
    })
    .post("/api/products/:product/assets/:asset/suggestion", valid("json", z.object({ accept: z.boolean() })), async (c) =>
      c.json(await gtm.assets.decide(c.req.param("product"), AssetId.parse(c.req.param("asset")), c.req.valid("json").accept)),
    )
    .post("/api/products/:product/assets/:asset/approve", valid("json", z.object({ hash: z.string().regex(/^[0-9a-f]{16}$/), reads: z.string().regex(/^[0-9a-f]{16}$/).optional(), override: z.string().max(300).optional() })), async (c) => {
      const b = c.req.valid("json");
      return c.json(await gtm.assets.approve(c.req.param("product"), AssetId.parse(c.req.param("asset")), b.hash, b.override, b.reads));
    })
    // A template approved once, after the person read its sample and what the yes touches (docs/adr/0010).
    // Person-only: no MCP tool reaches this.
    .post(
      "/api/products/:product/assets/:asset/approve-template",
      valid("json", z.object({ hash: z.string().regex(/^[0-9a-f]{16}$/), sample: z.array(z.string().max(60)).max(3), touches: z.string().max(400) })),
      async (c) => c.json(await gtm.assets.approveTemplate(c.req.param("product"), AssetId.parse(c.req.param("asset")), c.req.valid("json"))),
    )
    // One item of a template approved on its own: a first touch, which the template's yes leaves out.
    // Person-only: no MCP tool reaches this.
    .post("/api/products/:product/assets/:asset/items/:item/approve", valid("json", z.object({ hash: z.string().regex(/^[0-9a-f]{16}$/) })), async (c) =>
      c.json(await gtm.assets.approveItem(c.req.param("product"), AssetId.parse(c.req.param("asset")), c.req.param("item").slice(0, 60), c.req.valid("json").hash)),
    )
    // The replies waiting for a yes: the batch of people already in a conversation, and the first touches.
    .get("/api/products/:product/replies", async (c) => c.json(await gtm.assets.replies(c.req.param("product"))))
    // The batch approved once, after the person read its sample and what the yes touches (docs/adr/0010).
    // Person-only: no MCP tool reaches this. Every reply is still checked; a failing one comes back on its own.
    .post(
      "/api/products/:product/replies/approve",
      valid("json", z.object({ ids: z.array(z.string().max(80)).max(200), sample: z.array(z.string().max(80)).max(3), touches: z.string().max(400), hashes: z.record(z.string().max(80), z.string().regex(/^[0-9a-f]{16}$/)), reads: z.record(z.string().max(80), z.string().regex(/^[0-9a-f]{16}$/)) })),
      async (c) => c.json(await gtm.assets.approveReplies(c.req.param("product"), c.req.valid("json"))),
    )
    // Write the file on a new branch and open a pull request through the person's own gh. Merging is their yes.
    .post("/api/products/:product/assets/:asset/pull-request", async (c) => c.json(await gtm.assets.publishPullRequest(c.req.param("product"), AssetId.parse(c.req.param("asset")))))
    // An approved email goes into the person's Gmail drafts through Claude's Gmail connector. Never sent.
    .post("/api/products/:product/assets/:asset/gmail", async (c) => {
      if (!runner || !doing(runner, "mail")) throw new GtmError("Putting it in Gmail needs Claude Code on this computer. Copy the text or open it in Gmail instead.", 409, "no_runner");
      const r = await gtm.assets.mail(c.req.param("product"), AssetId.parse(c.req.param("asset")));
      if (r.status === "open") await runner.mail(r, await gtm.truth.repoOf(r.product));
      return c.json(await gtm.requests.get(r.id));
    })
    .post("/api/products/:product/assets/:asset/delivered", valid("json", z.object({ via: z.enum(["gmail", "copied"]), item: z.string().max(60).optional() })), async (c) =>
      c.json(await gtm.assets.deliver(c.req.param("product"), AssetId.parse(c.req.param("asset")), c.req.valid("json").via, c.req.valid("json").item)),
    )
    // A person resumes a community a removal, flag or "is this a bot?" paused. Never over MCP.
    .post("/api/products/:product/communities/resume", valid("json", z.object({ community: z.string().min(3).max(300) })), async (c) => {
      await gtm.resumeCommunity(c.req.param("product"), c.req.valid("json").community);
      return c.json({ ok: true });
    })
    .post("/api/products/:product/assets/:asset/publish", valid("json", z.object({ replace: z.boolean().default(false) })), async (c) =>
      c.json(await gtm.assets.publish(c.req.param("product"), AssetId.parse(c.req.param("asset")), c.req.valid("json").replace)),
    )

    // What buyers said, in their exact words, pinned to the card it's about. A quote you
    // bring in (an interview, a support email) is a note to write from, not someone to answer.
    .post(
      "/api/products/:product/said",
      valid("json", z.object({ card: z.string().max(80), quote: z.string().trim().min(3, "Paste what they said, in their words.").max(1000), source: z.string().trim().max(120).default(""), url: z.url().optional() })),
      async (c) => {
        const P = c.req.param("product");
        const b = c.req.valid("json");
        if (!(await gtm.truth.architecture(P)).nodes.some((n) => n.id === b.card)) throw new GtmError(`No card "${b.card}" on the board.`, 400, "no_card");
        const { signal } = await gtm.signal.addSignal({ product: P, kind: "inbound", title: b.quote.slice(0, 80), evidence: b.quote, sourceName: b.source || "you", ...(b.url ? { sourceUrl: b.url } : {}) });
        await gtm.signal.setStatus([signal.id], "answered");
        await gtm.truth.linkEvidence(P, b.card, signal.id);
        return c.json({ id: signal.id });
      },
    )
    .delete("/api/products/:product/said/:id", valid("query", z.object({ card: z.string().max(80).default("") })), async (c) => {
      await gtm.truth.unlinkEvidence(c.req.param("product"), c.req.valid("query").card, id(c.req.param("id")));
      return c.json({ ok: true as const });
    })

    // You did Claude's advised next step (or don't want it): Today goes back to its own.
    .delete("/api/products/:product/advice", valid("query", z.object({ node: z.string().max(80).default("") })), async (c) => {
      await gtm.board.brief(c.req.param("product"), c.req.valid("query").node, "", "you", "");
      return c.json({ ok: true as const });
    })
    .post("/api/products/:product/advice/adopt", valid("query", z.object({ node: z.string().max(80).default("") })), async (c) => {
      await gtm.board.adopt(c.req.param("product"), c.req.valid("query").node);
      return c.json({ ok: true as const });
    })
    // What the product is and could become (adr 0032).
    .get("/api/products/:product/becoming", async (c) => c.json(await gtm.becoming.read(c.req.param("product"))))
    // Main and its branches: each GTM page with its people, its prediction against what came back,
    // and what Tract would do (adr 0023).
    .get("/api/products/:product/branches", async (c) => {
      const P = c.req.param("product");
      const [branches, { pages }, boards] = await Promise.all([gtm.branches(P), gtm.truth.pages(P), gtm.truth.boards(P)]);
      return c.json({ branches, calibration: calibrationOf(branches, localDay()), cards: Object.fromEntries(cardPages({ pages, boards })) });
    })
    // A person starts a branch from main, the same draft an agent's branch_from_main makes: main's
    // board, one thing changed (buyer, promise or price) and a card of its own saying who to look for.
    .post(
      "/api/products/:product/branches",
      valid("json", z.object({ name: z.string().trim().min(1).max(60), buyer: z.string().max(120).optional(), promise: z.string().max(200).optional(), price: z.string().max(80).optional(), find: z.string().trim().min(1).max(300) })),
      async (c) => {
        const P = c.req.param("product");
        const draft = c.req.valid("json");
        const b = await gtm.truth.startBranch(P, draft);
        await gtm.activity.record(P, { page: b.page, who: "you", kind: "page", said: `Branched “${draft.name}” from main: its own ${b.changes}` });
        await gtm.setJob(P, b.card, { on: true, every: "day" });
        await gtm.observe(P, "you");
        return c.json({ page: b.page, branches: await gtm.branches(P) });
      },
    )
    // The scratch layer over the branches view: your notes in a JSON Canvas file beside the .tract
    // file. A write names the version it read; a newer file refuses it (409) instead of losing a note.
    .get("/api/products/:product/scratch", async (c) => c.json(readScratch(await gtm.truth.fileOf(c.req.param("product")))))
    .put("/api/products/:product/scratch", valid("json", z.object({ canvas: CanvasSchema, base: z.string().max(16) })), async (c) => {
      const { canvas, base } = c.req.valid("json");
      return c.json(writeScratch(await gtm.truth.fileOf(c.req.param("product")), canvas, base));
    })
    // The person writes a branch's prediction (its bet), here from Compare's suggestion. Never over MCP.
    .put(
      "/api/products/:product/branches/:page/prediction",
      valid("json", z.object({ says: Line.refine((x) => x.trim().length > 0, "Say what you expect."), test: z.object({ by: z.string().regex(DATE, "Use a date like 2027-01-05."), pass: z.string().trim().min(1).max(200) }) })),
      async (c) => {
        const P = c.req.param("product");
        const id = c.req.param("page");
        await gtm.truth.writePrediction(P, id, c.req.valid("json"));
        await gtm.activity.record(P, { page: id, who: "you", kind: "bet", said: "Wrote the prediction" });
        return c.json({ branches: await gtm.branches(P) });
      },
    )
    // Find people for each new branch's own card now, once, within the day's budget. Tract only finds
    // and saves; nothing is sent. `tract start` asks for it once the board answers.
    .post("/api/products/:product/branches/fill", async (c) => {
      const P = c.req.param("product");
      if (!runner) throw new GtmError("Finding people needs Claude Code on this computer.", 409, "no_runner");
      return c.json({ fills: await fillBranches(gtm, runner, P) });
    })
    // A person's call: merge a branch someone paid on into main. Never over MCP (adr 0001).
    .post("/api/products/:product/branches/:page/merge", valid("json", z.object({ why: z.string().max(300).default("") })), async (c) => {
      const P = c.req.param("product");
      const id = c.req.param("page");
      const branches = await gtm.mergeBranch(P, id, c.req.valid("json").why);
      const name = branches.find((b) => b.id === id)?.name ?? id;
      await gtm.activity.record(P, { page: id, who: "you", kind: "page", said: `Merged “${name}” into main` });
      return c.json({ branches });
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
          log: z.array(z.object({ on: z.string().max(40), stage: z.enum(STAGES), why: z.string().max(300).default(""), n: z.number().int().min(0).max(1_000_000).optional(), by: z.string().max(80).optional() })).max(200).default([]),
          // Earlier checks on the way. Left out, they stay as last saved; [] clears them.
          checkpoints: z.array(z.object({ by: Day, atLeast: z.number().int().min(0).max(1_000_000) })).max(12).optional(),
          // What counts toward the number, how, and from where. Left out, it stays as last saved; null clears it.
          binding: BindingSchema.nullable().optional(),
        }),
      ),
      async (c) => {
        const P = c.req.param("product");
        const b = c.req.valid("json");
        const was = (await gtm.truth.offer(P)).bet;
        // A call on a bet a tool counts is made at the tool's number, not the last hand count.
        const reading = primaryOf(b.primary, Object.values(await gtm.readings.latest(P)).flat());
        const log = reading ? b.log.map((e, i) => (i >= (was?.log.length ?? 0) && e.n === undefined ? { ...e, n: reading.value } : e)) : b.log;
        const checkpoints = b.checkpoints ?? was?.checkpoints;
        const binding = b.binding === undefined ? (was?.binding ?? null) : b.binding;
        const saved = await gtm.truth.setBet(P, { ...b, log, count: b.count === undefined ? (was?.count ?? null) : b.count, checkpoints: checkpoints?.length ? checkpoints : undefined, binding });
        const said =
          b.stage !== (was?.stage ?? "testing") ? `Called the bet: ${b.stage === "killed" ? "killed it" : b.stage === "scaling" ? "keep and scale" : b.stage}` : b.count && b.count.n !== was?.count?.n ? `Counted ${b.count.n} for the bet` : b.binding !== undefined && JSON.stringify(b.binding) !== JSON.stringify(was?.binding ?? null) ? (b.binding ? `Chose what counts the bet: ${b.binding.unit || "its number"}${b.binding.from ? `, from ${b.binding.from === "you" ? "your own count" : b.binding.from}` : ""}` : "Cleared what counts the bet") : b.says !== (was?.says ?? "") ? "Rewrote the bet" : (b.test?.pass ?? "") !== (was?.test?.pass ?? "") || (b.test?.by ?? "") !== (was?.test?.by ?? "") ? "Changed the bet's test" : "";
        if (said) await gtm.activity.record(P, { page: await pageOf(P), who: "you", kind: "bet", said });
        return c.json(saved);
      },
    )

    // Pull what came back by ref from the tools the person granted (read-only, Haiku, a few cents,
    // within the product's daily ceiling). Nothing is sent or changed: results are stored and the
    // bet's count fills in from them.
    .post("/api/products/:product/results/pull", async (c) => {
      const P = c.req.param("product");
      await gtm.truth.repoOf(P);
      const r = await pullNow(gtm, runner, P);
      return c.json({ ok: r.ok, recorded: r.recorded, note: r.note, missing: r.missing, costUsd: r.costUsd, since: r.since });
    })

    .post(
      "/api/start",
      valid(
        "json",
        z.object({ dir: Dir }),
      ),
      async (c) => {
        const { dir } = c.req.valid("json");
        if (!runner || !doing(runner, "start")) throw new GtmError("Starting from the app needs Claude Code on this computer. Or run `tract init` in the repo.", 409, "no_runner");
        checkStartable(dir);
        // Once main and its branches are drafted, each branch starts finding its people.
        runner.start(dir, async (s) => {
          const product = s.status === "done" ? (await gtm.truth.list()).find((p) => p.dir === dir)?.id : undefined;
          if (product) await fillBranches(gtm, runner, product).catch(() => undefined);
        });
        live.track(dir);
        return c.json(await startOf(dir));
      },
    )
    // Without Claude Code (or by choice): a blank .tract file and an empty board to fill by hand.
    .post("/api/start/blank", valid("json", z.object({ dir: Dir })), async (c) => {
      const { dir } = c.req.valid("json");
      startRepo(dir);
      return c.json({ product: (await gtm.truth.register(dir)).product });
    })
    // Your repos, most recently used first, with the product each one already is.
    .get("/api/repos", async (c) => {
      const products = await gtm.truth.list();
      return c.json(findRepos().map((r) => ({ ...r, product: products.find((p) => p.dir.toLowerCase() === r.dir.toLowerCase())?.id ?? null })));
    })
    // A repo that already has a .tract file joins in one click.
    // Its facts only the docs back are then looked for in the code, in the background.
    .post("/api/register", valid("json", z.object({ dir: Dir })), async (c) => {
      const { product } = await gtm.truth.register(c.req.valid("json").dir);
      if (runner && process.env.TRACT_PROVE !== "off") gtm.proveFacts(product, runner).catch(() => undefined);
      return c.json({ product });
    })
    .get("/api/start", valid("query", z.object({ dir: z.string().max(500).default("").transform(expandHome) })), async (c) => c.json(await startOf(c.req.valid("query").dir)))

    // Changing the product: the person asks for a change, or says yes to one an agent proposed, and
    // Claude prepares a pull request in the product's repo. Merging it is their yes; no agent can start one.
    .post(
      "/api/products/:product/changes",
      valid("json", z.object({ title: z.string().min(3).max(120), change: z.string().min(10).max(4000), why: z.string().max(2000).default(""), card: z.string().max(80).default("") })),
      async (c) => {
        const b = c.req.valid("json");
        const made = await gtm.changes.propose(c.req.param("product"), { ...b, by: "you" });
        return c.json(await gtm.changes.start(made.id, runner));
      },
    )
    // Build what people asked for: the person's yes starts a change that remembers who asked, and its
    // merge drafts "it shipped" to them (docs/done.md step 10).
    .post("/api/products/:product/asks/build", valid("json", z.object({ theme: z.string().min(1).max(80) })), async (c) => c.json(await gtm.buildAsk(c.req.param("product"), c.req.valid("json").theme, runner)))
    // The person's word on a suggestion that something already out shipped an ask (words only suggest it).
    .post("/api/products/:product/asks/shipped", valid("json", z.object({ theme: z.string().min(1).max(80), shipped: z.boolean() })), async (c) => {
      const b = c.req.valid("json");
      return c.json({ change: await gtm.settleShipped(c.req.param("product"), b.theme, b.shipped) });
    })
    .post("/api/changes/:id/start", async (c) => c.json(await gtm.changes.start(id(c.req.param("id")), runner)))
    .delete("/api/changes/:id", async (c) => c.json(await gtm.changes.dismiss(id(c.req.param("id")))))
    .delete("/api/requests/:id", async (c) => {
      runner?.stop(id(c.req.param("id")));
      await gtm.requests.cancel(id(c.req.param("id")));
      return c.json({ ok: true as const });
    })

    // This page as a client of the protocol: its person signs with a key only this browser holds, and
    // this launch's key vouches for it, as it does for every click here.
    .post("/api/key", valid("json", z.object({ public: z.string().min(40).max(400), name: z.string().trim().min(1).max(60).default("You") })), async (c) => {
      const b = c.req.valid("json");
      return c.json({ token: (await gtm.statements.addKey({ name: b.name, is: "person", publicKey: b.public })).token });
    })

    // Live Signal
    .post("/api/signals/dismiss", valid("json", z.object({ signalIds: Ids, reason: z.string().min(1).max(100) })), async (c) => {
      const b = c.req.valid("json");
      return c.json(await gtm.signal.dismiss(b.signalIds, b.reason));
    })
    .post("/api/signals/:id/reopen", async (c) => c.json(await gtm.signal.reopen(id(c.req.param("id")))));

  // The protocol's own door (src/env/door.ts). It has its own keys, so the guard above isn't on it.
  app.route(DOOR, createDoor(createEnv(gtm, { runner: () => runner, turn: writes }), gtm.statements));

  // The built web app. Hashed files under /assets never change, so they cache for a year;
  // index.html always revalidates so a new build shows on the next load. Any other path
  // that isn't /api falls back to index.html (the app routes by hash).
  // index.html is read once and served with the launch key in it, never cached; every other built file as it is.
  let statics: { files: MiddlewareHandler; index: string } | null = null;
  const built = () => {
    if (!statics && existsSync(join(WEB_DIR, "index.html"))) {
      const onFound = (path: string, c: { header: (k: string, v: string) => void }) => c.header("cache-control", path.includes("/assets/") ? "public, max-age=31536000, immutable" : "no-cache");
      statics = { files: serveStatic({ root: WEB_DIR, onFound }), index: withKey(readFileSync(join(WEB_DIR, "index.html"), "utf8"), door.key) };
    }
    return statics;
  };
  // Not built (the Vite dev server serves the app): a plain page that still carries the key, which
  // web/vite.config.ts reads and puts in the page it serves.
  const unbuilt = withKey("<!doctype html><html><head><title>Tract</title></head><body>The app isn't built. Run `pnpm build` in the gtm repo.</body></html>", door.key);
  app.get("*", async (c, next) => {
    if (c.req.path.startsWith("/api/") || c.req.path.startsWith(DOOR)) return next();
    const s = built();
    if (!s) return c.html(unbuilt, 500, { "cache-control": "no-store" });
    const page = () => c.html(s.index, 200, { "cache-control": "no-store" });
    if (c.req.path === "/" || c.req.path.endsWith(".html")) return page();
    return (await s.files(c, async () => undefined)) ?? page();
  });
  return app;
};

export type AppType = ReturnType<typeof createApp>;

// `tract start` asks for each branch's people as it ends (askForPeople, ./launch.ts). Whichever server
// takes the ask off the store runs it, so two never both do. Returns what stops the watching.
export const watchFills = async (gtm: Gtm, runner: AgentRunner): Promise<() => Promise<void>> => {
  const once = serial();
  const look = () =>
    once(async () => {
      for (const { product: p } of await gtm.store.all("select product from product_settings where key = ?", FILL_ASKED)) {
        const product = str(p);
        if (!(await gtm.store.one("delete from product_settings where product = ? and key = ? returning product", product, FILL_ASKED))) continue;
        await fillBranches(gtm, runner, product).catch((e: unknown) => noteJob(gtm, product, "fill", `Couldn't start finding people: ${e instanceof Error ? e.message : String(e)}`));
      }
    });
  const off = await gtm.store.changes((table) => {
    if (table === "product_settings" || table === "*") look().catch(() => undefined);
  });
  await look().catch(() => undefined);
  return off;
};

// Rejects when the port can't be had (EADDRINUSE: another program, or Tract already running there).
export const startServer = (gtm: Gtm, port: number, runner: AgentRunner | null = null): Promise<string> =>
  new Promise((resolve, reject) => {
    // The home asks this of every product first thing: worked out now, it's there when the app opens.
    void gtm.truth.list().then(async (ps) => {
      for (const p of ps) await gtm.record.happened({ product: p.id }).catch(() => undefined);
    }, () => undefined);
    const server = serve({ fetch: createApp(gtm, runner, gtm.store, { key: launchKey(), port }).fetch, hostname: "127.0.0.1", port }, (info) => {
      if (runner) watchFills(gtm, runner).catch(() => undefined);
      watchEvidence(gtm).catch(() => undefined);
      resolve(`http://127.0.0.1:${info.port}`);
    });
    server.once("error", reject);
  });
