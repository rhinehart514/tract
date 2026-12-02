// The invariants of gtm's four contexts, tested through the public interfaces.

import { cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { checkFrame } from "../src/core/checks.ts";
import { renderCitations } from "../src/core/claimtext.ts";
import { removedPhrases } from "../src/core/edits.ts";
import { frameIdOf, refOf, tagLinks } from "../src/core/ref.ts";
import { buildServer } from "../src/mcp/server.ts";
import { openDb } from "../src/shared/db.ts";
import { GtmError } from "../src/shared/errors.ts";
import { diff, extract } from "../src/signal/market.ts";
import { scoreFit } from "../src/signal/sources/find.ts";
import { readPreview } from "../src/signal/previews.ts";
import { fromInit, isReadOnly } from "../src/signal/connectors.ts";
import { overlay, problems } from "../src/core/architecture.ts";

const EXAMPLE = fileURLToPath(new URL("../examples/strelva", import.meta.url));

const copyProduct = (slug: string): string => {
  const dir = mkdtempSync(join(tmpdir(), `gtm-${slug}-`));
  cpSync(EXAMPLE, dir, { recursive: true });
  const p = join(dir, "gtm", "gtm.md");
  writeFileSync(p, readFileSync(p, "utf8").replace("product: strelva", `product: ${slug}`));
  return dir;
};

let gtm: Gtm;
let raw: DatabaseSync;
let dirA: string;

beforeEach(() => {
  raw = openDb(":memory:");
  gtm = createGtm(raw);
  dirA = copyProduct("alpha");
  gtm.truth.register(dirA);
  gtm.truth.register(copyProduct("beta"));
  for (const p of ["alpha", "beta"]) for (const c of gtm.truth.offer(p).claims) gtm.confirmClaim(p, c.id);
});

let n = 0;
const person = (product: string, email: string) =>
  gtm.signal.addSignal({ product, kind: "person", title: "Agency post", sourceUrl: `https://e.example/${(n += 1)}`, entity: { name: "Dana", email } }).signal;

const emailFrame = (product: string, email: string, body = "Dana, saw your post about client repos. Would owner approval help you?") => {
  const f = gtm.canvas.draft([person(product, email).id], "email", "you");
  return gtm.canvas.edit(f.id, { to: email, subject: "client repos", body });
};

const editDecisions = (from: string, to: string) => {
  const p = join(dirA, "DECISIONS.md");
  writeFileSync(p, readFileSync(p, "utf8").replace(from, to));
};

describe("Product Truth", () => {
  it("holds exactly one primary promise", () => {
    const p = join(dirA, "gtm", "gtm.md");
    writeFileSync(p, readFileSync(p, "utf8").replace(/message: .*/, 'message:\n  - "one"\n  - "two"'));
    expect(() => gtm.truth.offer("alpha")).toThrow(/exactly one primary promise/);
  });

  it("verifies claims against their anchors, emits CodeClaimChanged once, and recovers on confirm", () => {
    expect(gtm.truth.offer("alpha").claims.every((c) => c.status === "verified")).toBe(true);
    editDecisions("A change is done only when Strelva sees it live", "A change is done only when Strelva sees it live and logged");
    const claim = () => gtm.truth.offer("alpha").claims.find((c) => c.id === "check");
    expect(claim()?.status).toBe("stale");
    claim();
    expect(gtm.events.recent("alpha").filter((e) => e.type === "CodeClaimChanged")).toHaveLength(1);
    expect(gtm.canvas.alerts("alpha").some((a) => a.kind === "claim_changed")).toBe(true);
    gtm.confirmClaim("alpha", "check");
    expect(claim()?.status).toBe("verified");
    expect(gtm.canvas.alerts("alpha").some((a) => a.kind === "claim_changed")).toBe(false);
  });

  it("marks a claim removed when its phrase disappears, and refuses anchors outside the repo", () => {
    editDecisions("Owners take part without signing up", "Owners sign up");
    expect(gtm.truth.offer("alpha").claims.find((c) => c.id === "owners")?.status).toBe("removed");
    writeFileSync(join(dirA, "gtm", "claims.md"), "- leak: secret (source: ../../etc/hosts)\n");
    expect(gtm.truth.offer("alpha").claims[0]?.status).toBe("removed");
  });

  it("keeps the claim lock out of the truth version", () => {
    const v = gtm.truth.offer("alpha").version;
    gtm.confirmClaim("alpha", "keys");
    expect(gtm.truth.offer("alpha").version).toBe(v);
  });

  it("commits rules to git only by a person, and enforces them as hard checks", () => {
    const p = gtm.truth.propose("alpha", "rule", { scope: "global", kind: "avoid", value: "synergy" }, "Buyers mock it.", "agent");
    expect(gtm.truth.offer("alpha").rules.some((r) => r.value === "synergy")).toBe(false);
    gtm.truth.decide(p.id, "accepted");
    expect(readFileSync(join(dirA, "gtm", "rules.yaml"), "utf8")).toMatch(/synergy/);
    const f = emailFrame("alpha", "a@x.example", "Dana, real synergy here. Would owner approval help you?");
    expect(gtm.canvas.verdict(f.id).blocking.map((c) => c.label)).toContain('Avoid "synergy"');
  });

  it("rewrites gtm.md only when a person accepts an offer change", () => {
    const p = gtm.truth.propose("alpha", "offer", { message: "Ship client changes with the owner's yes." }, "Replies say this.", "agent");
    expect(gtm.truth.offer("alpha").primaryPromise).not.toMatch(/owner's yes\.$/);
    gtm.truth.decide(p.id, "accepted");
    expect(gtm.truth.offer("alpha").primaryPromise).toBe("Ship client changes with the owner's yes.");
  });
});

describe("Strategy Canvas", () => {
  it("never stages on a claim the code no longer backs, override or not", () => {
    const s = gtm.signal.addSignal({ product: "alpha", kind: "community", title: "thread" }).signal;
    const f = gtm.canvas.draft([s.id], "post", "you");
    gtm.canvas.edit(f.id, { body: "Strelva: {check}." });
    editDecisions("A change is done only when Strelva sees it live", "Done means merged");
    expect(() => gtm.canvas.stage(f.id, "I'm sure")).toThrow(/Claims current/);
  });

  it("blocks hard channel limits unless a person overrides with a reason", () => {
    const s = gtm.signal.addSignal({ product: "alpha", kind: "community", title: "thread" }).signal;
    const f = gtm.canvas.draft([s.id], "post", "you");
    gtm.canvas.edit(f.id, { body: "x".repeat(300) });
    expect(() => gtm.canvas.stage(f.id)).toThrow(/override/);
    expect(gtm.canvas.stage(f.id, "Long-form thread on purpose").overrideReason).toBe("Long-form thread on purpose");
  });

  it("voids approval on any edit", () => {
    const f = emailFrame("alpha", "v@x.example");
    const { batchId } = gtm.approveFrame(f.id);
    gtm.canvas.edit(f.id, { body: "Changed. Would owner approval help?" });
    expect(gtm.canvas.frame(f.id).status).toBe("draft");
    expect(() => gtm.sendFrame(batchId, f.id)).toThrow(/changed after approval/);
  });

  it("flags cross-channel drift and category overlap", () => {
    const a = emailFrame("alpha", "d1@x.example");
    gtm.approveFrame(a.id);
    const s = gtm.signal.addSignal({ product: "alpha", kind: "community", title: "t" }).signal;
    const p = gtm.canvas.draft([s.id], "post", "you", "freelancer");
    gtm.canvas.edit(p.id, { body: "Freelancers: ship client edits safely." });
    gtm.approveFrame(p.id);
    // A competitor whose headline is our promise, captured earlier.
    raw.prepare("insert into market_snapshots (product, url, headline, text_hash) values ('alpha', 'https://rival.example', ?, 'h')").run(gtm.truth.offer("alpha").primaryPromise);
    const kinds = gtm.canvas.checkCoherence("alpha").map((x) => x.kind);
    expect(kinds).toContain("cross_channel_drift");
    expect(kinds).toContain("category_overlap");
  });

  it("renders claim citations and tags links with the frame's ref", () => {
    const claims = gtm.truth.offer("alpha").claims;
    expect(renderCitations("{owners}.", claims)).toBe("Owners approve by email and never need an account.");
    expect(tagLinks("see https://strelva.com/docs and https://x.dev/?a=1", "g1z")).toBe("see https://strelva.com/docs?ref=g1z and https://x.dev/?a=1&ref=g1z");
    expect(frameIdOf(refOf(1234))).toBe(1234);
  });
});

describe("Execution & Safety", () => {
  it("locks an account to one open frame across every product and agent", () => {
    emailFrame("alpha", "lock@x.example");
    expect(() => gtm.canvas.draft([person("beta", "LOCK@x.example").id], "email", "agent")).toThrow(/already holds them/);
  });

  it("puts an account in cooldown after a send", () => {
    const f = emailFrame("alpha", "cool@x.example");
    const { batchId } = gtm.approveFrame(f.id);
    gtm.sendFrame(batchId, f.id);
    expect(gtm.canvas.frame(f.id).status).toBe("live");
    expect(() => gtm.canvas.draft([person("beta", "cool@x.example").id], "email", "you")).toThrow(/cooldown/);
  });

  it("never lets anything out without an approved batch", () => {
    const f = emailFrame("alpha", "batch@x.example");
    const b = gtm.execution.stageBatch([f.id], "agent");
    expect(b.state).toBe("pending_human");
    expect(() => gtm.execution.execute(b.id, f.id)).toThrow(/Approve the batch first/);
    const dry = gtm.execution.stageBatch([emailFrame("alpha", "dry@x.example").id], "agent", { submit: false });
    expect(() => gtm.execution.approveBatch(dry.id)).toThrow(/Submit the dry run/);
  });

  it("refuses excluded accounts", () => {
    gtm.execution.ledger.exclude("@rival.example", "competitor");
    expect(() => emailFrame("alpha", "ceo@rival.example")).toThrow(/do-not-contact/);
  });

  it("enforces the daily cap at approval", () => {
    const p = join(dirA, "gtm", "gtm.md");
    writeFileSync(p, readFileSync(p, "utf8").replace("email_per_day: 30", "email_per_day: 1"));
    const ids = [emailFrame("alpha", "c1@x.example").id, emailFrame("alpha", "c2@x.example").id];
    const b = gtm.execution.stageBatch(ids, "agent");
    expect(() => gtm.execution.approveBatch(b.id)).toThrow(/cap of 1/);
  });

  it("hard-stops everything queued for an account the moment it replies", () => {
    const sent = emailFrame("alpha", "r@x.example");
    const { batchId } = gtm.approveFrame(sent.id);
    gtm.sendFrame(batchId, sent.id);
    gtm.recordOutcome(sent.id, "replied", "Looks great but what does it cost?");
    const acct = gtm.execution.ledger.account(sent.entityId ?? 0);
    expect(acct.status).toBe("replied");
    expect(gtm.signal.buyerSignals("alpha")[0]?.category).toBe("price");
    expect(() => gtm.canvas.draft([person("beta", "r@x.example").id], "email", "you")).toThrow(/In conversation with alpha/);
  });
});

describe("Live Signal", () => {
  it("raises an alert when the same objection comes three times in two weeks", () => {
    for (let i = 0; i < 3; i++) gtm.signal.recordBuyerSignal({ product: "alpha", entityId: null, frameId: null, source: "sales_call", quote: "too expensive", category: "price" });
    expect(gtm.canvas.alerts("alpha").some((a) => a.kind === "objection_spike")).toBe(true);
  });

  it("proposes a rule after the same dismissal three times", () => {
    const ids = [1, 2, 3].map(() => gtm.signal.addSignal({ product: "alpha", title: "x", sourceUrl: `https://e.example/d${(n += 1)}` }).signal.id);
    gtm.signal.dismiss(ids, "Not our buyer");
    expect(gtm.truth.proposals("alpha")[0]?.rationale).toMatch(/Not our buyer/);
  });

  it("extracts a page and diffs snapshots", () => {
    const a = extract("<title>Rival</title><meta name='description' content='Fast sites'><h1>Ship sites fast</h1><p>$29/mo</p>");
    const b = extract("<title>Rival</title><meta name='description' content='Fast sites'><h1>Ship sites safely</h1><p>$19/mo</p>");
    expect(a.prices).toEqual(["$29/mo"]);
    expect(diff(a, b).map((d) => d.field)).toEqual(["headline", "prices", "claims"]);
    expect(diff(null, b)).toEqual([]);
  });

  it("diagnoses a conversion drop as the offer when signups hold but payments fall", () => {
    const f = emailFrame("alpha", "funnel@x.example");
    const { batchId } = gtm.approveFrame(f.id);
    gtm.sendFrame(batchId, f.id);
    const at = (days: number) => new Date(Date.now() - days * 86400000).toISOString().replace("T", " ").slice(0, 19);
    const add = (kind: "visit" | "signup" | "paid", count: number, days: number) => {
      for (let i = 0; i < count; i++) gtm.signal.recordResult({ ref: f.ref, kind, source: "test", at: at(days) });
    };
    add("visit", 30, 10);
    add("signup", 6, 10);
    add("paid", 6, 10);
    add("visit", 30, 2);
    add("signup", 6, 2);
    add("paid", 0, 2);
    gtm.signal.checkConversions("alpha");
    const drop = gtm.events.recent("alpha").find((e) => e.type === "ConversionDropped");
    expect(drop).toMatchObject({ diagnosis: "offer" });
  });

  it("scores fit by the offer's language", () => {
    const o = gtm.truth.offer("alpha");
    const play = o.plays[0] ?? { trigger: "" };
    expect(scoreFit("Our agency runs client sites from repos and we use Claude Code on care plans", o, play)).toBeGreaterThan(60);
    expect(scoreFit("New grad internships 2027 list", o, play)).toBeLessThan(40);
  });
});

describe("Memory", () => {
  it("finds whole phrases a person cut", () => {
    expect(removedPhrases("Hi Dana, just checking in on the repo thing. Would it help?", "Hi Dana, would owner approval help?")).toContain("just checking in on the repo thing");
  });

  it("checks frames the same way on both sides", () => {
    const o = gtm.truth.offer("alpha");
    const v = checkFrame({ to: "a@b.co", subject: "repos", title: "", body: "We serve 400 agencies. Want in?" }, { channel: "email", audience: "default", claims: o.claims, rules: o.rules, evidence: [], firstTouch: true });
    expect(v.blocking.map((c) => c.id)).toContain("claims_backed");
  });
});

describe("Agent interface", () => {
  it("exposes the read and safe-write tools, and nothing that approves, overrides, commits or sends", () => {
    const names = Object.keys((buildServer(gtm) as unknown as { _registeredTools: Record<string, unknown> })._registeredTools ?? {});
    expect(names).toEqual(expect.arrayContaining(["get_offer", "get_signals", "get_coherence_alerts", "get_canvas_frame", "draft_frame", "propose_offer_change", "stage_action_batch"]));
    expect(names).toEqual(expect.arrayContaining(["get_architecture", "propose_architecture", "link_evidence", "get_agent_requests", "resolve_agent_request"]));
    expect(names.some((x) => /approve|override|commit|confirm|send|execute|deliver|merge/.test(x))).toBe(false);
  });

  it("errors carry a code agents can branch on", () => {
    try {
      gtm.canvas.frame(99999);
    } catch (e) {
      expect(e).toBeInstanceOf(GtmError);
      expect((e as GtmError).code).toBe("unknown_frame");
    }
  });
});

describe("Storage", () => {
  it("migrates a v1 database (moves) to frames", () => {
    const path = join(mkdtempSync(join(tmpdir(), "gtm-v1-")), "v1.db");
    const old = new DatabaseSync(path);
    old.exec(`
      create table products (id text primary key, name text not null, dir text not null, truth_version text not null);
      create table entities (id integer primary key, kind text not null, name text not null, email text unique, org text, url text unique, owner_product text not null);
      create table signals (id integer primary key, product text not null, kind text not null, title text not null, evidence text not null default '', why_now text not null default '', source_name text not null default 'manual', source_url text, play text, strength integer not null default 50, observed_at text not null default (datetime('now')), themes text not null default '[]', entity_id integer, status text not null default 'open', truth_version text not null, created_at text not null default (datetime('now')), unique (product, source_url));
      create table moves (id integer primary key, product text not null, channel text not null, status text not null default 'draft', title text not null default '', recipient text not null default '', subject text not null default '', body text not null default '', entity_id integer, approved_hash text, approved_at text, sent_at text, outcome text, truth_version text not null, created_at text not null default (datetime('now')), updated_at text not null default (datetime('now')));
      create table move_signals (move_id integer not null, signal_id integer not null, primary key (move_id, signal_id));
      create table notes (id integer primary key, move_id integer not null, author text not null, kind text not null, body text not null, created_at text not null default (datetime('now')));
      create table events (id integer primary key, product text not null, target text not null, action text not null, reason text, created_at text not null default (datetime('now')));
      create table touches (id integer primary key, entity_id integer not null, product text not null, move_id integer, channel text not null, sent_at text not null default (datetime('now')));
      create table rules (id integer primary key, product text not null, text text not null, origin text not null, status text not null default 'proposed', created_at text not null default (datetime('now')));
      insert into products values ('alpha', 'Alpha', '${dirA}', 'x');
      insert into signals (id, product, kind, title, truth_version) values (1, 'alpha', 'person', 'Post', 'x');
      insert into moves (id, product, channel, status, body, truth_version) values (1, 'alpha', 'post', 'sent', 'Hello', 'x');
      insert into move_signals values (1, 1);
      insert into notes (move_id, author, kind, body) values (1, 'agent', 'note', 'why');
    `);
    old.close();
    const g = createGtm(openDb(path));
    const f = g.canvas.frame(1);
    expect(f).toMatchObject({ channel: "post", status: "live", signalIds: [1] });
    expect(g.canvas.notes(1)[0]?.body).toBe("why");
    expect(existsSync(path)).toBe(true);
  });
});

describe("Distribution architecture", () => {
  type Tool = { handler: (args: unknown) => Promise<{ content: { text: string }[] }> };
  const tool = (name: string) => (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools[name] as Tool;

  it("reads production from gtm/architecture.yaml and places every node", () => {
    const a = gtm.truth.architecture("alpha");
    expect(a.nodes.length).toBeGreaterThan(10);
    expect(a.nodes.every((n) => Array.isArray(n.at))).toBe(true);
    expect(problems(a)).toEqual([]);
  });

  it("an agent can write a branch but production only changes when a person merges", async () => {
    const before = gtm.truth.architecture("alpha");
    const next = { ...before, nodes: [...before.nodes, { id: "podcast", kind: "surface" as const, surface: "human" as const, label: "Agency podcast", status: "idea" as const }] };
    const req = gtm.requests.file("alpha", "production", ["home"], "Find a human channel");
    await tool("propose_architecture").handler({ product: "alpha", branch: "podcast", description: "Try a podcast", architecture: next, agent: "claude", request_id: req.id });

    expect(gtm.truth.architecture("alpha").nodes.some((n) => n.id === "podcast")).toBe(false);
    expect(gtm.requests.list("alpha", "open")).toEqual([]);
    const { diff, metrics } = gtm.truth.compare("alpha", "production", "podcast");
    expect(diff.added.map((n) => n.id)).toEqual(["podcast"]);
    expect(metrics[1].surfaces).toBe(metrics[0].surfaces + 1);

    gtm.truth.merge("alpha", "podcast", "you");
    expect(gtm.truth.architecture("alpha").nodes.some((n) => n.id === "podcast")).toBe(true);
    expect(gtm.truth.branches("alpha").some((b) => b.name === "podcast")).toBe(false);
    expect(gtm.events.recent("alpha").some((e) => e.type === "ArchitectureMerged")).toBe(true);
  });

  it("refuses broken graphs and a branch called production", () => {
    const a = gtm.truth.architecture("alpha");
    expect(() => gtm.truth.saveBranch("alpha", { name: "bad", description: "", createdBy: "x", architecture: { ...a, edges: [...a.edges, { from: "home", to: "nowhere" }] } })).toThrow(/nowhere/);
    expect(() => gtm.truth.saveBranch("alpha", { name: "production", description: "", createdBy: "x", architecture: a })).toThrow(GtmError);
  });

  it("compares the example branch and counts evidence", () => {
    const s = gtm.signal.addSignal({ product: "alpha", kind: "person", title: "Need agents to stop breaking client sites", sourceName: "manual" }).signal;
    gtm.truth.linkEvidence("alpha", "mcp-registry", s.id);
    const { diff, metrics } = gtm.truth.compare("alpha", "production", "agents-first");
    expect(diff.added.map((n) => n.id)).toEqual(expect.arrayContaining(["check-tool", "change-receipt", "receipt-loop"]));
    expect(metrics[1].loops).toBeGreaterThan(metrics[0].loops);
    expect(metrics[0].withEvidence).toBe(1);
  });

  it("reads a link preview from Open Graph tags", () => {
    const p = readPreview("https://x.dev/a", `<title>Fallback</title><meta property="og:title" content="Real &amp; title"><meta content="Desc" name="description"><meta property="og:image" content="/og.png">`);
    expect(p).toEqual({ url: "https://x.dev/a", title: "Real & title", description: "Desc", image: "https://x.dev/og.png" });
  });
});

// The architecture an agent sends back: positions left out, as agents do.
const unplaced = <T extends { at?: unknown }>(n: T): Omit<T, "at"> => Object.fromEntries(Object.entries(n).filter(([k]) => k !== "at")) as Omit<T, "at">;

describe("Agents answering requests", () => {
  type Tool = { handler: (args: unknown) => Promise<{ content: { text: string }[] }> };
  const tool = (name: string) => (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools[name] as Tool;

  it("a running request shows progress, is hidden from other agents, and closes when the agent proposes", async () => {
    const r = gtm.requests.file("alpha", "production", [], "Add a podcast");
    gtm.requests.start(r.id, "claude");
    expect(() => gtm.requests.start(r.id, "other")).toThrow(GtmError);
    gtm.requests.progress(r.id, "Reading the map");
    gtm.requests.progress(r.id, "Reading the map");
    gtm.requests.progress(r.id, "Reading the code");
    expect(gtm.requests.get(r.id)).toMatchObject({ status: "running", agent: "claude", progress: "Reading the code", steps: ["Reading the map", "Reading the code"] });
    expect(JSON.parse((await tool("get_agent_requests").handler({ product: "alpha" })).content[0]?.text ?? "[]")).toEqual([]);

    const prod = gtm.truth.architecture("alpha");
    await tool("propose_architecture").handler({
      product: "alpha",
      branch: "pod",
      description: "Podcast",
      architecture: { nodes: [...prod.nodes.map(unplaced), { id: "pod", kind: "surface", surface: "human", label: "Podcast", status: "idea" }], edges: prod.edges },
      agent: "claude",
      request_id: r.id,
    });
    expect(gtm.requests.get(r.id)).toMatchObject({ status: "done", agent: "claude" });
    expect(gtm.requests.fail(r.id, "late").status).toBe("done");
  });

  it("a branch keeps production's positions, so its changes overlay the same map", () => {
    const prod = gtm.truth.architecture("alpha");
    const placed = gtm.truth.saveBranch("alpha", {
      name: "pod",
      description: "",
      createdBy: "claude",
      architecture: { nodes: [...prod.nodes.filter((n) => n.id !== "guides").map(unplaced), { id: "pod", kind: "surface", surface: "human", label: "Podcast", status: "idea" }], edges: prod.edges.filter((e) => e.from !== "guides" && e.to !== "guides") },
    }).architecture;
    const home = (a: typeof prod) => a.nodes.find((n) => n.id === "home")?.at;
    expect(home(placed)).toEqual(home(prod));
    const pod = placed.nodes.find((n) => n.id === "pod")?.at ?? [0, 0];
    expect(prod.nodes.some((n) => n.at?.[0] === pod[0] && n.at?.[1] === pod[1])).toBe(false);

    const o = overlay(prod, placed);
    expect(o.ghosts).toMatchObject({ pod: "new", guides: "removed" });
    expect(o.arch.nodes.some((n) => n.id === "guides")).toBe(true);
  });
});

describe("Branches made before production changed", () => {
  it("never read production's later additions as removals, and merging keeps them", () => {
    const prod = gtm.truth.architecture("alpha");
    gtm.truth.saveBranch("alpha", { name: "later", description: "", createdBy: "claude", architecture: { ...prod, nodes: [...prod.nodes, { id: "pod", kind: "surface", surface: "human", label: "Podcast", status: "idea" }] } });
    gtm.truth.saveProduction("alpha", { ...prod, nodes: [...prod.nodes, { id: "newsletter", kind: "surface", surface: "owned", label: "Newsletter", status: "live" }] });

    const { diff } = gtm.truth.compare("alpha", "production", "later");
    expect(diff.added.map((n) => n.id)).toEqual(["pod"]);
    expect(diff.removed).toEqual([]);

    gtm.truth.merge("alpha", "later", "you");
    const ids = gtm.truth.architecture("alpha").nodes.map((n) => n.id);
    expect(ids).toEqual(expect.arrayContaining(["pod", "newsletter"]));
  });
});

describe("Connectors and readings", () => {
  const init = {
    servers: [
      { name: "claude.ai Vercel", status: "connected" },
      { name: "claude.ai PostHog", status: "connected" },
      { name: "claude.ai Slack", status: "needs-auth" },
      { name: "gtm", status: "connected" },
    ],
    tools: [
      "mcp__claude_ai_Vercel__list_projects",
      "mcp__claude_ai_Vercel__aggregate_pageviews",
      "mcp__claude_ai_Vercel__create_deployment",
      "mcp__claude_ai_Vercel__get_project_env",
      "mcp__claude_ai_Vercel__get_or_create_drive",
      "mcp__claude_ai_Vercel__get_project_deletion_link",
      "mcp__claude_ai_PostHog__exec",
      "mcp__gtm__get_architecture",
    ],
  };
  const fake = (calls: string[] = []) => {
    const g = createGtm(raw, [], async (cwd) => {
      calls.push(cwd);
      return fromInit(init.servers, init.tools);
    });
    g.truth.register(dirA);
    return g;
  };

  it("hands agents only tools whose names can't change, send or expose anything", () => {
    const found = fromInit(init.servers, init.tools);
    const [vercel, posthog, slack] = ["Vercel", "PostHog", "Slack"].map((l) => found.find((c) => c.label === l));
    expect(found.map((c) => c.label)).toEqual(["PostHog", "Vercel", "Slack"]); // connected first
    expect(vercel?.reads).toEqual(["mcp__claude_ai_Vercel__list_projects", "mcp__claude_ai_Vercel__aggregate_pageviews"]);
    expect(vercel?.tools).toBe(6);
    expect(posthog?.reads).toEqual([]);
    expect(slack?.status).toBe("needs-auth");
    expect(fromInit(init.servers, init.tools).some((c) => c.name === "gtm")).toBe(false);
    expect(isReadOnly("mcp__claude_ai_Gmail__search_threads")).toBe(true);
    expect(isReadOnly("mcp__claude_ai_Gmail__send_message")).toBe(false);
    expect(isReadOnly("mcp__claude_ai_Vercel__list_feature_flag_sdk_keys")).toBe(false);
  });

  it("agents read nothing until a person turns a connector on, and never one that can't be limited to reading", async () => {
    const calls: string[] = [];
    const g = fake(calls);
    expect(await g.connectors.granted("alpha", dirA)).toEqual([]);
    expect(calls).toEqual([]); // nothing on: Claude Code isn't even asked
    const list = await g.connectors.grant("alpha", dirA, "claude.ai Vercel", true);
    expect(list.find((c) => c.label === "Vercel")).toMatchObject({ on: true, reads: 2, status: "connected" });
    await expect(g.connectors.grant("alpha", dirA, "claude.ai PostHog", true)).rejects.toThrow(/can't be limited to reading/);
    await expect(g.connectors.grant("alpha", dirA, "claude.ai Nope", true)).rejects.toThrow(/No connector/);
    expect((await g.connectors.granted("alpha", dirA)).map((c) => c.label)).toEqual(["Vercel"]);
    expect(await g.connectors.granted("beta", dirA)).toEqual([]); // per product
    await g.connectors.grant("alpha", dirA, "claude.ai Vercel", false);
    expect(await g.connectors.granted("alpha", dirA)).toEqual([]);
    expect(calls).toHaveLength(1); // discovered once, then cached
  });

  it("an agent puts numbers on production nodes, and the map shows the latest beside the one before", async () => {
    const server = buildServer(gtm);
    const tools = (server as unknown as { _registeredTools: Record<string, { handler: (a: unknown) => Promise<unknown> }> })._registeredTools;
    const node = gtm.workspace("alpha", "production").architecture.nodes[0]?.id ?? "";
    const rec = (value: number) => tools.record_reading?.handler({ product: "alpha", node_id: node, label: "Visits", value, period: "last 7 days", source: "Vercel", agent: "claude" });
    await rec(120);
    await rec(180);
    const r = gtm.workspace("alpha", "production").readings[node];
    expect(r).toEqual([expect.objectContaining({ label: "Visits", value: 180, before: 120, source: "Vercel", period: "last 7 days" })]);
    await tools.record_reading?.handler({ product: "alpha", node_id: node, label: "Visits", value: 900, period: "last 30 days", source: "Vercel", agent: "claude" });
    expect(gtm.workspace("alpha", "production").readings[node]?.[0]).toMatchObject({ value: 900, before: null }); // a different period isn't a trend
    await expect(tools.record_reading?.handler({ product: "alpha", node_id: "not-a-node", label: "Visits", value: 1, source: "Vercel" })).rejects.toThrow(/No node/);
    expect(gtm.workspace("beta", "production").readings).toEqual({});
  });
});
