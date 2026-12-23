// The invariants of Tract's three contexts, tested through the public interfaces.

import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, GMAIL_ASKED, type Gtm } from "../src/app.ts";
import { checkCopy } from "../src/core/checks.ts";
import { claimsUsed, excerpt, renderCitations, unbackedFigures } from "../src/core/claimtext.ts";
import { removedPhrases, swappedPhrases } from "../src/core/edits.ts";
import { tagLinks } from "../src/core/ref.ts";
import { audienceOf } from "../src/core/rulecheck.ts";
import { buildServer } from "../src/mcp/server.ts";
import { type Primitive, PRIMITIVES, TOOL_PRIMITIVES } from "../src/mcp/primitives.ts";
import { ArchitectureSchema } from "../src/truth/architecture.ts";
import { z } from "zod";
import { createApp } from "../src/server/http.ts";
import { SAVED_IN_GMAIL } from "../src/canvas/runner.ts";
import { openSqlite } from "../src/shared/sqlite.ts";
import { memoryStore } from "../src/shared/store.ts";
import type { WorkspaceStore } from "../src/core/store.ts";
import { GtmError } from "../src/shared/errors.ts";
import { readPreview } from "../src/signal/previews.ts";
import { discoverWithSdk, fromInit, isReadOnly, type StatusQueryFn } from "../src/signal/connectors.ts";
import { findTract, readDoc, updateDoc } from "../src/truth/files.ts";
import { expandHome, hookInstalled, hookLine, installHook, startRepo } from "../src/truth/start.ts";
import { movedTo, parseAnchor, readAnchor } from "../src/truth/anchors.ts";
import { unannounced } from "../src/truth/shipped.ts";
import { execFileSync } from "node:child_process";
import { findRepos } from "../src/server/repos.ts";
import { checkOffer } from "../src/truth/check.ts";
import { readYou, writeYou } from "../src/truth/portfolio.ts";
import { layout, problems } from "../src/core/architecture.ts";
import type { AssetKind, Offer } from "../src/core/types.ts";
import type { AgentRunner } from "../src/canvas/runner.ts";

const EXAMPLE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));

const copyProduct = (slug: string): string => {
  const dir = mkdtempSync(join(tmpdir(), `gtm-${slug}-`));
  cpSync(EXAMPLE, dir, { recursive: true });
  const p = join(dir, "strelva.tract");
  writeFileSync(p, readFileSync(p, "utf8").replace("product: strelva", `product: ${slug}`));
  return dir;
};

let gtm: Gtm;
let raw: WorkspaceStore;
let dirA: string;

beforeEach(async () => {
  raw = await memoryStore();
  gtm = await createGtm(raw);
  dirA = copyProduct("alpha");
  await gtm.truth.register(dirA);
  await gtm.truth.register(copyProduct("beta"));
  for (const p of ["alpha", "beta"]) for (const c of (await gtm.truth.offer(p)).claims) (await gtm.confirmClaim(p, c.id));
});
afterEach(async () => {
  await gtm.close();
});

let n = 0;
const person = async (product: string, email: string) => (await gtm.signal.addSignal({ product, kind: "person", title: "Agency post", sourceUrl: `https://e.example/${(n += 1)}`, entity: { name: "Dana", email } })).signal;

// Copy written the way a person writes it: Claude suggests, the person accepts.
const write = async (product: string, id: string, kind: AssetKind, w: { title?: string; body: string; to?: string; replies?: number[] }) => {
  await gtm.assets.suggest(product, id, { kind, title: w.title ?? "", body: w.body, why: "test", by: "you", to: w.to ?? null, replies: w.replies });
  return await gtm.assets.decide(product, id, true);
};
const hashOf = async (product: string, id: string) => (await gtm.assets.list(product)).find((a) => a.id === id)?.hash ?? "";
const approve = async (product: string, id: string, override?: string) => (await gtm.assets.approve(product, id, (await hashOf(product, id)), override));
const email = async (product: string, id: string, to: string, body = "Dana, saw your post about client repos. Would owner approval help you?") =>
  await write(product, id, "email", { title: "client repos", body, to, replies: [(await person(product, to)).id] });

const editDecisions = (from: string, to: string) => {
  const p = join(dirA, "DECISIONS.md");
  writeFileSync(p, readFileSync(p, "utf8").replace(from, to));
};

describe("Product Truth", () => {
  it("holds exactly one primary promise", async () => {
    const p = findTract(dirA);
    writeFileSync(p, readFileSync(p, "utf8").replace(/^promise: .*/m, 'promise:\n  - "one"\n  - "two"'));
    await expect(gtm.truth.offer("alpha")).rejects.toThrow(/exactly one promise/);
  });

  it("verifies claims against their anchors, emits CodeClaimChanged once, and recovers on confirm", async () => {
    expect((await gtm.truth.offer("alpha")).claims.every((c) => c.status === "verified")).toBe(true);
    editDecisions("A change is done only when Strelva sees it live", "A change is done only when Strelva sees it live and logged");
    const claim = async () => (await gtm.truth.offer("alpha")).claims.find((c) => c.id === "check");
    expect((await claim())?.status).toBe("stale");
    await claim();
    expect((await gtm.events.recent("alpha")).filter((e) => e.type === "CodeClaimChanged")).toHaveLength(1);
    expect((await gtm.canvas.alerts("alpha")).some((a) => a.kind === "claim_changed")).toBe(true);
    await gtm.confirmClaim("alpha", "check");
    expect((await claim())?.status).toBe("verified");
    expect((await gtm.canvas.alerts("alpha")).some((a) => a.kind === "claim_changed")).toBe(false);
  });

  it("marks a claim removed when its phrase disappears, and refuses anchors outside the repo", async () => {
    editDecisions("Owners take part without signing up", "Owners sign up");
    expect((await gtm.truth.offer("alpha")).claims.find((c) => c.id === "owners")?.status).toBe("removed");
    updateDoc(findTract(dirA), (d) => {
      d.facts = [{ id: "leak", says: "secret", proof: "../../etc/hosts" }];
    });
    expect((await gtm.truth.offer("alpha")).claims[0]?.status).toBe("removed");
  });

  it("keeps the claim lock out of the truth version", async () => {
    const v = (await gtm.truth.offer("alpha")).version;
    await gtm.confirmClaim("alpha", "keys");
    expect((await gtm.truth.offer("alpha")).version).toBe(v);
  });

  it("commits rules to git only by a person, and enforces them as hard checks", async () => {
    const p = await gtm.truth.propose("alpha", "rule", { scope: "global", kind: "avoid", value: "synergy" }, "Buyers mock it.", "agent");
    expect((await gtm.truth.offer("alpha")).rules.some((r) => r.value === "synergy")).toBe(false);
    await gtm.truth.decide(p.id, "accepted");
    expect(readFileSync(findTract(dirA), "utf8")).toMatch(/synergy/);
    const a = await email("alpha", "syn", "a@x.example", "Dana, real synergy here. Would owner approval help you?");
    expect((await gtm.assets.verdict("alpha", a)).blocking.map((c) => c.label)).toContain('Avoid "synergy"');
  });

  it("checks copy against the audience its card is for, so an audience rule applies", async () => {
    const p = await gtm.truth.propose("alpha", "rule", { scope: "audience:agency-owners", kind: "avoid", value: "hustle" }, "Owners don't hustle.", "agent");
    await gtm.truth.decide(p.id, "accepted");
    const body = "Stop the hustle: every client change gets the owner's yes.";
    await gtm.assets.suggest("alpha", "home-hero", { kind: "hero", card: "home", title: "Ship safely", body, why: "test", by: "you" });
    await gtm.assets.suggest("alpha", "guides-hero", { kind: "hero", card: "guides", title: "Ship safely", body, why: "test", by: "you" });
    const labels = async (id: string) => (await gtm.assets.verdict("alpha", (await gtm.assets.decide("alpha", id, true)))).blocking.map((c) => c.label);
    expect(await labels("home-hero")).toContain('Avoid "hustle"');
    expect(await labels("guides-hero")).not.toContain('Avoid "hustle"');
    // An audience card counts as itself; a card linked to one takes its audience.
    const board = await gtm.truth.architecture("alpha");
    expect(audienceOf(board, "agency-owners")).toBe("agency-owners");
    expect(audienceOf(board, "is-my-site-ok")).toBe("agency-owners");
    expect(audienceOf(board, null)).toBe("default");
  });

  it("rewrites the promise only when a person accepts an offer change", async () => {
    const p = await gtm.truth.propose("alpha", "offer", { message: "Ship client changes with the owner's yes." }, "Replies say this.", "agent");
    expect((await gtm.truth.offer("alpha")).primaryPromise).not.toMatch(/owner's yes\.$/);
    await gtm.truth.decide(p.id, "accepted");
    expect((await gtm.truth.offer("alpha")).primaryPromise).toBe("Ship client changes with the owner's yes.");
  });
});

describe("Approving words that go out", () => {
  it("never approves on a fact the code no longer backs, reason or not", async () => {
    await write("alpha", "post-check", "post", { body: "Strelva: {check}." });
    editDecisions("A change is done only when Strelva sees it live", "Done means merged");
    await expect(approve("alpha", "post-check", "I'm sure")).rejects.toThrow(/Fix these first/);
    expect((await gtm.assets.list("alpha")).find((a) => a.id === "post-check")?.approved).toBeNull();
  });

  it("blocks a word or length limit unless a person gives a reason", async () => {
    await write("alpha", "long-page", "page", { title: "x".repeat(90), body: "A page." });
    await expect(approve("alpha", "long-page")).rejects.toThrow(/with a reason/);
    await expect(approve("alpha", "long-page", "  ")).rejects.toThrow(/with a reason/);
    expect((await approve("alpha", "long-page", "Long title on purpose")).approved).toMatchObject({ override: "Long title on purpose" });
  });

  it("lets a long post through: X stops at 280, Bluesky at 300", async () => {
    const v = checkCopy({ to: "", subject: "", title: "", body: "Show HN: a thing. ".repeat(30) }, { channel: "post", audience: "default", claims: [], rules: [], evidence: [], firstTouch: false });
    expect(v.checks.find((c) => c.id === "post_len")?.ok).toBe(false);
    expect(v.blocking.map((c) => c.id)).not.toContain("post_len");
  });

  it("warns about a fact only your docs state", async () => {
    const claims = [{ id: "approval", text: "Owners approve every change by email.", status: "verified", anchor: { kind: "file", raw: "README.md", path: "README.md" } }] as never;
    const v = checkCopy({ to: "", subject: "", title: "", body: "Owners approve every change by email." }, { channel: "post", audience: "default", claims, rules: [], evidence: [], firstTouch: false });
    expect(v.checks.find((c) => c.id === "facts_on_paper")?.ok).toBe(false);
  });

  it("matches numbers whole, and keeps a citation that stands in for the claim", async () => {
    const claims = [
      { id: "setup", text: "Setup takes 5 minutes", status: "verified" },
      { id: "teams", text: "Used by 50 teams", status: "unverified" },
      { id: "saved", text: "Teams save 6 hours a week", status: "verified" },
    ] as never;
    expect(claimsUsed("Fast: {setup}.", claims).map((u) => u.claimId)).toEqual(["setup"]);
    expect(unbackedFigures("3x faster", ["SOC 2 since 2023"])).toEqual(["3"]);
    expect(unbackedFigures("Dec 2: receipts. 2026-12-02. v1.4.0 shipped in 2026.", [])).toEqual([]);
    expect(unbackedFigures("$1,200 a year", ["costs $1200 a year"])).toEqual([]);
    expect(renderCitations("Teams that use Tract save time: {saved}", claims)).toBe("Teams that use Tract save time: Teams save 6 hours a week");
  });

  it("asks a person to look when a draft might contradict a fact, and lets the fact itself through", async () => {
    const claims = [{ id: "no-creds", text: "The agent never handles a client's credentials.", status: "verified" }] as never;
    const ctx = { channel: "post" as const, audience: "default", claims, rules: [], evidence: [], firstTouch: false };
    const against = checkCopy({ to: "", subject: "", title: "", body: "The agent sees your client's passwords so it can log in for you." }, ctx);
    expect(against.checks.find((c) => c.id === "claims_contradict")?.ok).toBe(false);
    const quoted = checkCopy({ to: "", subject: "", title: "", body: "Good news: the agent never handles a client's credentials." }, ctx);
    expect(quoted.checks.find((c) => c.id === "claims_contradict")?.ok).toBe(true);
    expect(quoted.checks.find((c) => c.id === "claims_reworded")?.ok).toBe(true);
  });

  it("never calls a person's own words, said back to them, a claim of yours", () => {
    const claims = [{ id: "by-email", text: "Owners approve by email and never need an account", status: "verified" }] as never;
    const ctx = { channel: "email" as const, audience: "default", claims, rules: [], evidence: [], firstTouch: true };
    const ok = (body: string) => checkCopy({ to: "", subject: "", title: "", body }, ctx).checks.find((c) => c.id === "claims_contradict")?.ok;
    expect(ok("You said clients approve in Slack, in email and in calls. Which one bites you most?")).toBe(true);
    // Answering them is a claim again.
    expect(ok("You said clients approve by email, but we do it in Slack.")).toBe(false);
  });

  it("never calls the product's own promise a contradiction of its facts", () => {
    const claims = [{ id: "no-creds", text: "The agent never handles a client's credentials.", status: "verified" }] as never;
    const promise = "Your agent can build each client exactly what they need. Strelva lets you sell it to the next fifty, safely.";
    const ctx = { channel: "post" as const, audience: "default", claims, rules: [], evidence: [], firstTouch: false, known: ["Strelva", promise, "An agent that builds for each client"] };
    expect(checkCopy({ to: "", subject: "", title: "", body: promise }, ctx).checks.find((c) => c.id === "claims_contradict")?.ok).toBe(true);
    // Other words still get a look.
    expect(checkCopy({ to: "", subject: "", title: "", body: "Your agent can log in with each client's password." }, ctx).checks.find((c) => c.id === "claims_contradict")?.ok).toBe(false);
  });

  it("prints a cited fact once, and asks a person to check a reworded one", async () => {
    const claims = [{ id: "by-email", text: "Owners approve every change by email before it ships.", status: "verified" }] as never;
    expect(renderCitations("Owners approve every change by email before it ships {by-email}. That's it.", claims)).toBe("Owners approve every change by email before it ships. That's it.");
    expect(renderCitations("Here's how: {by-email}", claims)).toBe("Here's how: Owners approve every change by email before it ships.");
    const v = checkCopy({ to: "", subject: "", title: "", body: "Owners approve every change by text message before it ships." }, { channel: "post", audience: "default", claims, rules: [], evidence: [], firstTouch: false });
    expect(v.checks.find((c) => c.id === "claims_reworded")?.ok).toBe(false);
  });

  it("takes the approval back on any edit, and won't send what changed", async () => {
    await email("alpha", "void", "v@x.example");
    expect((await approve("alpha", "void")).approved).not.toBeNull();
    const edited = await gtm.assets.save("alpha", "void", { body: "Changed. Would owner approval help?" });
    expect(edited.approved).toBeNull();
    await expect(gtm.assets.deliver("alpha", "void", "copied")).rejects.toThrow(/Approve it first/);
    // A new recipient is a new yes too.
    await approve("alpha", "void");
    expect((await gtm.assets.save("alpha", "void", { to: "someone@else.example" })).approved).toBeNull();
  });

  it("an email needs its recipient before it can be approved", async () => {
    await write("alpha", "no-to", "email", { title: "hi", body: "Dana, would owner approval help you?" });
    await expect(approve("alpha", "no-to")).rejects.toThrow(/recipient/);
  });

  it("warns when copy states a fact whose proof changed, and blocks once that copy is out", async () => {
    await write("alpha", "says-check", "post", { body: "Strelva: {check}." });
    await approve("alpha", "says-check");
    await gtm.assets.deliver("alpha", "says-check", "copied");
    editDecisions("A change is done only when Strelva sees it live", "Done means merged");
    await gtm.truth.offer("alpha");
    const pvp = (await gtm.canvas.alerts("alpha")).find((a) => a.kind === "promise_vs_product");
    expect(pvp).toMatchObject({ severity: "block" });
    expect(pvp?.message).toMatch(/already out/);
  });

  it("renders fact citations and tags links with the copy's id", async () => {
    const claims = (await gtm.truth.offer("alpha")).claims;
    expect(renderCitations("{owners}.", claims)).toBe("Owners approve by email and never need an account.");
    expect(tagLinks("see https://strelva.com/docs and https://x.dev/?a=1", "launch")).toBe("see https://strelva.com/docs?ref=launch and https://x.dev/?a=1&ref=launch");
  });
});

describe("Sending an approved post or email", () => {
  // As the runner records it: Gmail's own successful answer, then Claude's reply.
  const gmailDone = async (id: string, confirmed = true) => {
    const r = await gtm.assets.mail("alpha", id);
    await gtm.requests.start(r.id, "claude");
    if (confirmed) (await gtm.requests.progress(r.id, SAVED_IN_GMAIL));
    return await gtm.requests.resolve(r.id, "It's in your Gmail drafts.");
  };

  it("puts only an approved, unchanged email in Gmail drafts, with the facts in words", async () => {
    await email("alpha", "m", "m@x.example", "Dana, {owners} Would that help?");
    await expect(gtm.assets.mail("alpha", "m")).rejects.toThrow(/Approve it first/);
    await approve("alpha", "m");
    const r = await gtm.assets.mail("alpha", "m");
    expect(r).toMatchObject({ asked: GMAIL_ASKED, selection: ["asset:m"], status: "open" });
    expect(r.instruction).toMatch(/exactly ONE Gmail draft/);
    expect(r.instruction).toMatch(/Never send/);
    expect(r.instruction).toContain("To: m@x.example");
    expect(r.instruction).toContain("Subject: client repos");
    expect(r.instruction).toContain("Dana, Owners approve by email and never need an account");
    expect(r.instruction).not.toContain("{owners}");
    // Asking twice while it's on its way files nothing new: one draft, not two.
    expect((await gtm.assets.mail("alpha", "m")).id).toBe(r.id);
    await gtm.assets.save("alpha", "m", { body: "Dana, changed my mind. Would owner approval help?" });
    await expect(gtm.assets.mail("alpha", "m")).rejects.toThrow(/Approve it first/);
  });

  it("knows an approved post is out when a result comes back on its link, so nobody has to say so", async () => {
    await write("alpha", "launch", "post", { body: "Owners see each change before it ships." });
    // Before a yes, a result on its ref proves nothing about these words.
    await gtm.recordOutcome({ product: "alpha", ref: "launch", kind: "visit", value: 1, currency: null, observedAt: "2026-12-06", source: "PostHog", sourceRef: "q1", key: null, event: null, createdBy: "agent" });
    expect((await gtm.assets.list("alpha")).find((a) => a.id === "launch")?.delivered ?? null).toBeNull();
    await approve("alpha", "launch");
    await gtm.recordOutcome({ product: "alpha", ref: "launch", kind: "visit", value: 3, currency: null, observedAt: "2026-12-07", source: "PostHog", sourceRef: "q2", key: null, event: null, createdBy: "agent" });
    expect((await gtm.assets.list("alpha")).find((a) => a.id === "launch")?.delivered?.via).toBe("seen");
    expect((await gtm.waiting("alpha")).some((t) => t.id === "copy-launch")).toBe(false);
    expect((await gtm.activity.list("alpha")).some((e) => /is out: a result came back on its link/.test(e.said))).toBe(true);
  });

  it("refuses Gmail for anything that isn't an email, and publishing for a post", async () => {
    await write("alpha", "p", "post", { body: "Owners see each change before it ships." });
    await approve("alpha", "p");
    await expect(gtm.assets.mail("alpha", "p")).rejects.toThrow(/Only an email/);
    await expect(gtm.assets.publish("alpha", "p")).rejects.toThrow(/isn't published into the repo/);
  });

  it("marks an email sent only once Gmail confirmed the draft, and answers what it replies to", async () => {
    const a = await email("alpha", "g", "g@x.example");
    await approve("alpha", "g");
    await expect(gtm.assets.deliver("alpha", "g", "gmail")).rejects.toThrow(/hasn't confirmed/);
    const r = await gtm.assets.mail("alpha", "g");
    await expect(gtm.assets.deliver("alpha", "g", "gmail")).rejects.toThrow(/hasn't confirmed/);
    await gtm.requests.start(r.id, "claude");
    await gtm.requests.fail(r.id, "Gmail isn't connected to Claude.");
    await expect(gtm.assets.deliver("alpha", "g", "gmail")).rejects.toThrow(/hasn't confirmed/);
    // Claude saying it's done, without Gmail confirming the draft, doesn't count.
    await gmailDone("g", false);
    await expect(gtm.assets.deliver("alpha", "g", "gmail")).rejects.toThrow(/hasn't confirmed/);
    await gmailDone("g");
    const d = await gtm.assets.deliver("alpha", "g", "gmail");
    expect(d.delivered).toMatchObject({ via: "gmail", hash: d.hash });
    expect((await gtm.signal.signal(a.replies[0] ?? 0)).status).toBe("answered");
    await expect(gtm.assets.deliver("alpha", "g", "gmail")).rejects.toThrow(/Already sent/);
  });

  it("a post you copied and posted yourself is sent, and stays as it was", async () => {
    await write("alpha", "copied", "post", { body: "Owners see each change before it ships." });
    await approve("alpha", "copied");
    expect((await gtm.assets.deliver("alpha", "copied", "copied")).delivered?.via).toBe("copied");
    await expect(gtm.assets.save("alpha", "copied", { body: "Too late" })).rejects.toThrow(/out/);
    await expect(gtm.assets.suggest("alpha", "copied", { title: "", body: "Again", why: "x", by: "agent" })).rejects.toThrow(/already out/);
  });
});

describe("Live Signal", () => {
  it("proposes a rule after the same dismissal three times", async () => {
    const ids: number[] = [];
    for (let i = 0; i < 3; i++) ids.push((await gtm.signal.addSignal({ product: "alpha", title: "x", sourceUrl: `https://e.example/d${(n += 1)}` })).signal.id);
    await gtm.signal.dismiss(ids, "Not our buyer");
    expect((await gtm.truth.proposals("alpha"))[0]?.rationale).toMatch(/Not our buyer/);
  });

  it("dismisses all or nothing, and counts each signal once toward its reason", async () => {
    const ids: number[] = [];
    for (let i = 0; i < 3; i++) ids.push((await gtm.signal.addSignal({ product: "alpha", title: "x", sourceUrl: `https://e.example/d${(n += 1)}` })).signal.id);
    const [a = 0, b = 0, c = 0] = ids;
    // One bad id: nothing is written, not even for the good ones before it.
    await expect(gtm.signal.dismiss([a, b, 999_999], "Not our buyer")).rejects.toThrow(/No signal 999999/);
    expect((await gtm.signal.signal(a)).status).toBe("open");
    expect(await gtm.store.all("select * from clicks where action = 'dismiss'")).toHaveLength(0);
    // The same signals twice, and one id repeated in a call: still two signals.
    await gtm.signal.dismiss([a, b, b], "Not our buyer");
    await gtm.signal.dismiss([a], "Not our buyer");
    expect(await gtm.truth.proposals("alpha")).toHaveLength(0);
    // The third signal is the third: the rule is proposed once, and says 3.
    await gtm.signal.dismiss([c, a], "Not our buyer");
    const rules = (await gtm.truth.proposals("alpha")).filter((p) => p.kind === "rule");
    expect(rules).toHaveLength(1);
    expect(rules[0]?.rationale).toBe('Dismissed 3 times as "Not our buyer".');
  });
});

describe("Memory", () => {
  it("finds whole phrases a person cut", async () => {
    expect(removedPhrases("Hi Dana, just checking in on the repo thing. Would it help?", "Hi Dana, would owner approval help?")).toContain("just checking in on the repo thing");
  });

  it("checks copy the same way on both sides", async () => {
    const o = await gtm.truth.offer("alpha");
    const v = checkCopy(
      { to: "a@b.co", subject: "repos", title: "", body: "We serve 400 agencies. Want in?" },
      { channel: "email", audience: "default", claims: o.claims, rules: o.rules, evidence: [], firstTouch: true },
    );
    expect(v.blocking.map((c) => c.id)).toContain("claims_backed");
  });
});

describe("Agent interface", () => {
  it("exposes the read and safe-write tools, and nothing that approves, overrides, commits or sends", async () => {
    const names = Object.keys((buildServer(gtm) as unknown as { _registeredTools: Record<string, unknown> })._registeredTools ?? {});
    expect(names).toEqual(expect.arrayContaining(["get_offer", "get_signals", "get_coherence_alerts", "get_assets", "suggest_asset", "propose_offer_change"]));
    expect(names).toEqual(expect.arrayContaining(["get_architecture", "propose_architecture", "link_evidence", "resolve_agent_request", "get_channels", "get_channel"]));
    expect(names.some((x) => /approve|override|commit|confirm|send|execute|deliver|merge|mail|gmail/.test(x))).toBe(false);
    for (const gone of ["stage_action_batch", "get_account", "record_result", "record_buyer_signal", "find", "draft_frame", "list_frames", "get_canvas_frame", "add_note", "get_agent_requests", "capture_market_snapshot"]) expect(names).not.toContain(gone);
  });

  it("sits every tool on one of the four primitives, with its annotations, and only reads are read-only", async () => {
    type Listed = { title?: string; annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean; openWorldHint?: boolean }; _meta?: Record<string, unknown> };
    const tools = (buildServer(gtm) as unknown as { _registeredTools: Record<string, Listed> })._registeredTools;
    const names = Object.keys(tools);
    expect(names.length).toBeGreaterThan(40);
    expect(Object.keys(TOOL_PRIMITIVES).sort()).toEqual([...names].sort());
    for (const [name, t] of Object.entries(tools)) {
      const p = t._meta?.["tract/primitive"] as Primitive;
      expect(t.title, name).toMatch(new RegExp(`^${PRIMITIVES[p].title}: `));
      expect(t.annotations?.readOnlyHint, name).toBe(p === "read" || p === "check");
      expect(t.annotations?.openWorldHint, name).toBe(name === "get_checks");
    }
  });

  // Codex sent a card's at as ["120", "40"] (runs/2026-12-16-63dadc0.json): its harness didn't read the tuple's types.
  it("reads a board point as two numbers, taking numbers written as strings, and says so in the schema", () => {
    const node = { id: "a", kind: "audience", label: "A" };
    expect(ArchitectureSchema.parse({ nodes: [{ ...node, at: ["120", -40.5] }] }).nodes[0]?.at).toEqual([120, -40.5]);
    expect(ArchitectureSchema.safeParse({ nodes: [{ ...node, at: ["left", 1] }] }).success).toBe(false);
    expect(ArchitectureSchema.safeParse({ nodes: [{ ...node, at: [1] }] }).success).toBe(false);
    const at = (z.toJSONSchema(ArchitectureSchema, { io: "input" }) as unknown as { properties: { nodes: { items: { properties: { at: { type: string; items: unknown } } } } } }).properties.nodes.items.properties.at;
    expect(at.type).toBe("array");
    expect(JSON.stringify(at.items)).toContain('"number"');
  });

  it("errors carry a code agents can branch on", async () => {
    expect.assertions(2);
    try {
      await gtm.signal.signal(99999);
    } catch (e) {
      expect(e).toBeInstanceOf(GtmError);
      expect((e as GtmError).code).toBe("unknown_signal");
    }
  });
});

describe("Storage", () => {
  it("v4 drops the drafts and snapshot tables, keeping any rows beside the database first", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "tract-v3-")), "v3.db");
    const old = new DatabaseSync(path);
    old.exec(`
      create table frames (id integer primary key, product text not null, body text not null default '');
      create table frame_signals (frame_id integer not null, signal_id integer not null);
      create table frame_notes (id integer primary key, frame_id integer not null, body text not null);
      create table market_snapshots (id integer primary key, product text not null, url text not null);
      create table canvas_alerts (id integer primary key, product text not null, kind text not null, key text not null unique, severity text not null, message text not null, refs text not null default '[]', at text not null default (datetime('now')), resolved_at text);
      insert into frames (product, body) values ('alpha', 'An old draft');
      insert into canvas_alerts (product, kind, key, severity, message) values ('alpha', 'cross_channel_drift', 'd', 'warn', 'x'), ('alpha', 'claim_changed', 'c', 'block', 'y');
    `);
    old.close();
    const db = openSqlite(path);
    expect(db.prepare("select name from sqlite_master where name in ('frames', 'frame_signals', 'frame_notes', 'market_snapshots')").all()).toEqual([]);
    expect(JSON.parse(readFileSync(`${path}.v4-dropped.json`, "utf8")).frames[0].body).toBe("An old draft");
    expect(db.prepare("select kind from canvas_alerts").all()).toEqual([{ kind: "claim_changed" }]);
    expect(db.prepare("select value from meta where key = 'schema'").get()).toEqual({ value: "5" });
  });

  it("reading the app's state writes nothing", async () => {
    // Every write to any table raises a change notice (src/shared/schema.ts): none may arrive.
    const changed: string[] = [];
    const off = await raw.changes((t) => changed.push(t));
    await gtm.state();
    await gtm.workspace("alpha");
    await new Promise((r) => setTimeout(r, 50));
    await off();
    expect(changed).toEqual([]);
  });
});

describe("Distribution architecture", () => {
  type Tool = { handler: (args: unknown) => Promise<{ content: { text: string }[] }> };
  const tool = (name: string) => (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools[name] as Tool;

  it("reads the board from the .tract file and places every block", async () => {
    const a = await gtm.truth.architecture("alpha");
    expect(a.nodes.length).toBeGreaterThan(10);
    expect(a.nodes.every((n) => Array.isArray(n.at))).toBe(true);
    expect(problems(a)).toEqual([]);
  });

  it("an agent can only suggest copy: the words change when a person accepts", async () => {
    const req = await gtm.requests.file("alpha", [], "Write the hero");
    const out = await tool("suggest_asset").handler({ product: "alpha", asset_id: "hero", kind: "hero", title: "Every change, approved", body: "Your client says yes first.", why: "From the promise", agent: "claude", request_id: req.id });
    expect(out.content[0]?.text).toContain("Your client says yes first.");
    expect((await gtm.assets.list("alpha")).find((a) => a.id === "hero")?.body).toBe("");
    expect((await gtm.requests.get(req.id)).status).toBe("done");
    const read = await tool("get_assets").handler({ product: "alpha" });
    expect(read.content[0]?.text).toContain("suggested");
    await expect(tool("suggest_asset").handler({ product: "alpha", asset_id: "new-one", title: "", body: "Hi", why: "", agent: "claude" })).rejects.toThrow(/give its kind/);
  });

  it("Claude changes the board directly, never your cards, and you can undo it", async () => {
    const before = await gtm.truth.architecture("alpha");
    // The example's old suggestion set was applied when it was registered.
    const earlier = (await gtm.truth.history("alpha")).length;
    const home = before.nodes.find((n) => n.id === "home");
    // Cards from before Tract knew who wrote them are yours.
    expect(home?.by).toBeUndefined();
    const next = {
      edges: before.edges,
      nodes: [...before.nodes.map((n) => (n.id === "home" ? { ...n, label: "Claude's home" } : n)), { id: "podcast", kind: "surface" as const, surface: "human" as const, label: "Agency podcast", status: "idea" as const }],
    };
    const req = await gtm.requests.file("alpha", ["home"], "Find a human channel");
    const out = await tool("propose_architecture").handler({ product: "alpha", description: "Try a podcast", architecture: next, agent: "claude", request_id: req.id });
    expect(out.content[0]?.text).toMatch(/added 1/);
    const after = await gtm.truth.architecture("alpha");
    expect(after.nodes.find((n) => n.id === "podcast")).toMatchObject({ by: "claude" });
    expect(after.nodes.find((n) => n.id === "home")?.label).toBe(home?.label);
    expect((await gtm.requests.get(req.id)).response).toMatch(/Left 1 of the person's cards/);
    const [change] = await gtm.truth.history("alpha");
    expect(change).toMatchObject({ by: "claude", why: "Try a podcast", added: ["podcast"], kept: ["home"] });

    // Your edit to Claude's card makes it yours; undoing Claude's change keeps your edit.
    await gtm.truth.saveProduction("alpha", { ...after, nodes: after.nodes.map((n) => (n.id === "podcast" ? { ...n, label: "Our podcast" } : n)) });
    expect((await gtm.truth.architecture("alpha")).nodes.find((n) => n.id === "podcast")?.by).toBe("you");
    await gtm.truth.undo("alpha", change?.at ?? "");
    expect((await gtm.truth.architecture("alpha")).nodes.find((n) => n.id === "podcast")?.label).toBe("Our podcast");
    expect(await gtm.truth.history("alpha")).toHaveLength(earlier);

    // Claude's own card it can change and remove; an undo takes that back too.
    const mine = await gtm.truth.applyByAgent("alpha", { ...before, nodes: [...before.nodes, { id: "pod2", kind: "surface", surface: "human", label: "Pod", status: "idea" }] }, "claude", "Add");
    await gtm.truth.applyByAgent("alpha", before, "claude", "Take it out again");
    expect((await gtm.truth.architecture("alpha")).nodes.some((n) => n.id === "pod2")).toBe(false);
    await gtm.truth.undo("alpha", (await gtm.truth.history("alpha"))[0]?.at ?? "");
    expect((await gtm.truth.architecture("alpha")).nodes.some((n) => n.id === "pod2")).toBe(true);
    expect(mine.added).toEqual(["pod2"]);
    await expect(gtm.truth.undo("alpha", "never")).rejects.toThrow(/can't be undone/);
  });

  it("keeping Claude's change is saved in the .tract file, for every window, and it stays undoable", async () => {
    const before = await gtm.truth.architecture("alpha");
    await gtm.truth.applyByAgent("alpha", { ...before, nodes: [...before.nodes, { id: "pod3", kind: "surface", surface: "human", label: "Pod", status: "idea" }] }, "claude", "Add a pod");
    const [change] = await gtm.truth.history("alpha");
    expect(change?.settled).toBeUndefined();
    expect(readFileSync((await gtm.truth.fileOf("alpha")), "utf8")).not.toMatch(/settled/);

    await gtm.truth.keep("alpha", change?.at ?? "");
    expect((await gtm.truth.history("alpha"))[0]).toMatchObject({ at: change?.at, settled: true, added: ["pod3"] });
    expect((await gtm.workspace("alpha")).history[0]?.settled).toBe(true);
    expect(readFileSync((await gtm.truth.fileOf("alpha")), "utf8")).toMatch(/settled: true/);
    await expect(gtm.truth.keep("alpha", "never")).rejects.toThrow(/nothing to keep/);

    // Kept still undoes.
    await gtm.truth.undo("alpha", change?.at ?? "");
    expect((await gtm.truth.architecture("alpha")).nodes.some((n) => n.id === "pod3")).toBe(false);
  });

  it("refuses a broken board", async () => {
    const a = await gtm.truth.architecture("alpha");
    await expect(gtm.truth.applyByAgent("alpha", { ...a, edges: [...a.edges, { from: "home", to: "nowhere" }] }, "claude", "x")).rejects.toThrow(/nowhere/);
    await expect(gtm.truth.saveProduction("alpha", { ...a, edges: [...a.edges, { from: "home", to: "nowhere" }] })).rejects.toThrow(/nowhere/);
  });

  it("pins evidence to a card", async () => {
    const s = (await gtm.signal.addSignal({ product: "alpha", kind: "person", title: "Need agents to stop breaking client sites", sourceName: "manual" })).signal;
    await gtm.truth.linkEvidence("alpha", "mcp-registry", s.id);
    expect((await gtm.truth.evidence("alpha")).get("mcp-registry")).toEqual([s.id]);
  });

  it("applies Claude's suggestion sets from older files once, each one undoable", async () => {
    const file = findTract(dirA);
    const board = await gtm.truth.architecture("alpha");
    updateDoc(file, (d) => {
      d.versions = { "first-board": { description: "First board", by: "claude", board: { nodes: [...board.nodes, { id: "pod", kind: "surface", surface: "human", label: "Podcast", status: "idea" }], edges: board.edges } } };
    });
    await gtm.truth.register(dirA);
    expect((await gtm.truth.architecture("alpha")).nodes.some((n) => n.id === "pod")).toBe(true);
    expect(readDoc(file).versions).toEqual({});
    expect((await gtm.truth.history("alpha"))[0]).toMatchObject({ why: "First board", added: ["pod"] });
  });

  it("reads a link preview from Open Graph tags", async () => {
    const p = readPreview("https://x.dev/a", `<title>Fallback</title><meta property="og:title" content="Real &amp; title"><meta content="Desc" name="description"><meta property="og:image" content="/og.png">`);
    expect(p).toEqual({ url: "https://x.dev/a", title: "Real & title", description: "Desc", image: "https://x.dev/og.png" });
  });
});

// The architecture an agent sends back: positions left out, as agents do.
const unplaced = <T extends { at?: unknown }>(n: T): Omit<T, "at"> => Object.fromEntries(Object.entries(n).filter(([k]) => k !== "at")) as Omit<T, "at">;

describe("Agents answering requests", () => {
  type Tool = { handler: (args: unknown) => Promise<{ content: { text: string }[] }> };
  const tool = (name: string) => (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools[name] as Tool;

  it("a running request shows progress; a board change joins it and the run's end closes it", async () => {
    const r = await gtm.requests.file("alpha", [], "Add a podcast");
    await gtm.requests.start(r.id, "claude");
    await expect(gtm.requests.start(r.id, "other")).rejects.toThrow(GtmError);
    await gtm.requests.progress(r.id, "Reading the map");
    await gtm.requests.progress(r.id, "Reading the map");
    await gtm.requests.progress(r.id, "Reading the code");
    expect(await gtm.requests.get(r.id)).toMatchObject({ status: "running", agent: "claude", progress: "Reading the code", steps: ["Reading the map", "Reading the code"] });

    const prod = await gtm.truth.architecture("alpha");
    await tool("propose_architecture").handler({
      product: "alpha",
      description: "Podcast",
      architecture: { nodes: [...prod.nodes.map(unplaced), { id: "pod", kind: "surface", surface: "human", label: "Podcast", status: "idea" }], edges: prod.edges },
      agent: "claude",
      request_id: r.id,
    });
    expect(await gtm.requests.get(r.id)).toMatchObject({ status: "running", agent: "claude", steps: ["Reading the map", "Reading the code", expect.stringMatching(/^Podcast \(added 1/) as unknown] });
    await gtm.requests.progress(r.id, "Writing the answer");
    expect((await gtm.requests.resolve(r.id, "Added a podcast.")).status).toBe("done");
    expect((await gtm.requests.fail(r.id, "late")).status).toBe("done");
    // A new card from an agent lands in its column, never on top of another.
    const placed = await gtm.truth.architecture("alpha");
    const pod = placed.nodes.find((n) => n.id === "pod")?.at ?? [0, 0];
    expect(placed.nodes.filter((n) => n.id !== "pod").some((n) => n.at?.[0] === pod[0] && n.at?.[1] === pod[1])).toBe(false);
  });

  it("asking the same thing twice while it's on its way files it once", async () => {
    const a = await gtm.requests.file("alpha", ["home"], "Write the hero", "Write it");
    expect((await gtm.requests.file("alpha", ["home"], "Write the hero", "Write it")).id).toBe(a.id);
    expect((await gtm.requests.file("alpha", [], "Write the hero")).id).not.toBe(a.id);
    await gtm.requests.resolve(a.id, "Done");
    expect((await gtm.requests.file("alpha", ["home"], "Write the hero")).id).not.toBe(a.id);
  });

  it("a request left running when Tract stopped can be asked again", async () => {
    const r = await gtm.requests.file("alpha", [], "Find people");
    await gtm.requests.start(r.id, "claude");
    expect(await gtm.requests.recover()).toBe(1);
    expect(await gtm.requests.get(r.id)).toMatchObject({ status: "failed" });
    expect((await gtm.requests.get(r.id)).response).toMatch(/Ask again/);
  });
});

describe("Connectors and readings", () => {
  const init = {
    servers: [
      { name: "claude.ai Vercel", status: "connected" },
      { name: "claude.ai PostHog", status: "connected" },
      { name: "claude.ai Slack", status: "needs-auth" },
      { name: "claude.ai Zapier", status: "connected" },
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
      "mcp__claude_ai_Zapier__exec",
      "mcp__gtm__get_architecture",
    ],
  };
  const fake = async (calls: string[] = []) => {
    const g = await createGtm(raw, async (cwd) => {
      calls.push(cwd);
      return fromInit(init.servers, init.tools);
    });
    await g.truth.register(dirA);
    return g;
  };

  it("hands agents only tools whose names can't change, send or expose anything", async () => {
    const found = fromInit(init.servers, init.tools);
    const [vercel, posthog, slack] = ["Vercel", "PostHog", "Slack"].map((l) => found.find((c) => c.label === l));
    expect(found.map((c) => c.label)).toEqual(["PostHog", "Vercel", "Zapier", "Slack"]); // connected first
    expect(vercel?.reads).toEqual(["mcp__claude_ai_Vercel__list_projects", "mcp__claude_ai_Vercel__aggregate_pageviews"]);
    expect(vercel?.tools).toBe(6);
    expect(vercel?.says).toBeUndefined();
    // PostHog's catch-all "exec" is handed over only because a read policy holds every command to reading.
    expect(posthog?.reads).toEqual(["mcp__claude_ai_PostHog__exec"]);
    expect(posthog?.says).toMatch(/Can't create, change, switch or delete anything/);
    // A catch-all with no read policy is still never handed over.
    expect(found.find((c) => c.label === "Zapier")?.reads).toEqual([]);
    expect(slack?.status).toBe("needs-auth");
    expect(fromInit(init.servers, init.tools).some((c) => c.name === "gtm")).toBe(false);
    expect(isReadOnly("mcp__claude_ai_Gmail__search_threads")).toBe(true);
    expect(isReadOnly("mcp__claude_ai_Gmail__send_message")).toBe(false);
    expect(isReadOnly("mcp__claude_ai_Vercel__list_feature_flag_sdk_keys")).toBe(false);
  });

  it("lists connectors through the Agent SDK without a message, a model call or the person's settings", async () => {
    const asked: { options: Record<string, unknown>; said: number }[] = [];
    let polls = 0;
    // Claude Code's claude.ai connectors arrive a moment after start, then connect one by one.
    const statuses = [
      [],
      [{ name: "claude.ai Vercel", status: "pending" }],
      [
        { name: "claude.ai Vercel", status: "connected", tools: [{ name: "list_projects" }, { name: "create_deployment" }, { name: "aggregate_pageviews" }] },
        { name: "claude.ai PostHog", status: "connected", tools: [{ name: "exec" }] },
        { name: "claude.ai Gmail", status: "connected", tools: [{ name: "search_threads" }, { name: "send_message" }, { name: "create_draft" }] },
        { name: "claude.ai Slack", status: "needs-auth" },
      ],
    ];
    const fake: StatusQueryFn = ({ prompt, options }) => {
      const run = { options, said: 0 };
      asked.push(run);
      // Anything the prompt yields would be a message to the model.
      prompt[Symbol.asyncIterator]()
        .next()
        .then((r) => {
          if (!r.done) run.said += 1;
        })
        .catch(() => undefined);
      const abort = options.abortController as AbortController;
      const stopped = new Promise<IteratorResult<{ type: string }>>((r) => abort.signal.addEventListener("abort", () => r({ done: true, value: undefined })));
      return {
        initializationResult: () => Promise.resolve({}),
        mcpServerStatus: () => Promise.resolve(statuses[Math.min(polls++, statuses.length - 1)] ?? []),
        [Symbol.asyncIterator]: () => ({ next: () => stopped }),
      };
    };
    const found = await discoverWithSdk(fake, { pollMs: 1 })("/repo");
    expect(asked).toHaveLength(1);
    expect(asked[0]?.said).toBe(0); // no message, so no model call and no cost
    expect(asked[0]?.options).toMatchObject({ cwd: "/repo", settingSources: [], tools: [], persistSession: false });
    expect((asked[0]?.options.abortController as AbortController).signal.aborted).toBe(true); // stopped once listed
    expect(found.map((c) => c.label)).toEqual(["Gmail", "PostHog", "Vercel", "Slack"]);
    // The same read-only filter by exact name: no send, no deploy; PostHog's one "exec" tool comes under its read policy.
    expect(found.find((c) => c.label === "Vercel")?.reads).toEqual(["mcp__claude_ai_Vercel__list_projects", "mcp__claude_ai_Vercel__aggregate_pageviews"]);
    expect(found.find((c) => c.label === "Gmail")).toMatchObject({ reads: ["mcp__claude_ai_Gmail__search_threads"], mailDraft: "mcp__claude_ai_Gmail__create_draft", tools: 3 });
    expect(found.find((c) => c.label === "PostHog")).toMatchObject({ reads: ["mcp__claude_ai_PostHog__exec"], tools: 1 });
    expect(found.find((c) => c.label === "Slack")?.status).toBe("needs-auth");
  });

  it("says plainly when Claude Code can't start to list connectors", async () => {
    const broken: StatusQueryFn = () => {
      throw new Error("spawn claude ENOENT");
    };
    await expect(discoverWithSdk(broken)("/repo")).rejects.toThrow(/isn't installed/);
  });

  it("agents read nothing until a person turns a connector on, and never one that can't be limited to reading", async () => {
    const calls: string[] = [];
    const g = await fake(calls);
    expect(await g.connectors.granted("alpha", dirA)).toEqual([]);
    expect(calls).toEqual([]); // nothing on: Claude Code isn't even asked
    const list = await g.connectors.grant("alpha", dirA, "claude.ai Vercel", true);
    expect(list.find((c) => c.label === "Vercel")).toMatchObject({ on: true, reads: 2, status: "connected" });
    await expect(g.connectors.grant("alpha", dirA, "claude.ai Zapier", true)).rejects.toThrow(/can't be limited to reading/);
    // PostHog is granted like any other tool, by the person, and says plainly what it can read.
    const ph = await g.connectors.grant("alpha", dirA, "claude.ai PostHog", true);
    expect(ph.find((c) => c.label === "PostHog")).toMatchObject({ on: true, reads: 1, says: expect.stringMatching(/read-only SQL/) });
    await g.connectors.grant("alpha", dirA, "claude.ai PostHog", false);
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
    const node = (await gtm.workspace("alpha")).architecture.nodes[0]?.id ?? "";
    const rec = (value: number) => tools.record_reading?.handler({ product: "alpha", node_id: node, label: "Visits", value, period: "last 7 days", source: "Vercel", agent: "claude" });
    await rec(120);
    await rec(180);
    const r = (await gtm.workspace("alpha")).readings[node];
    expect(r).toEqual([expect.objectContaining({ label: "Visits", value: 180, before: 120, source: "Vercel", period: "last 7 days" })]);
    await tools.record_reading?.handler({ product: "alpha", node_id: node, label: "Visits", value: 900, period: "last 30 days", source: "Vercel", agent: "claude" });
    expect((await gtm.workspace("alpha")).readings[node]?.[0]).toMatchObject({ value: 900, before: null }); // a different period isn't a trend
    await expect(tools.record_reading?.handler({ product: "alpha", node_id: "not-a-node", label: "Visits", value: 1, source: "Vercel" })).rejects.toThrow(/No node/);
    expect((await gtm.workspace("beta")).readings).toEqual({});
    expect((await gtm.workspace("alpha")).readings[node]?.[0]?.history).toEqual([900]); // history stays within one period
  });

  it("keeps a number's recent history, oldest first, for its sparkline", async () => {
    const node = (await gtm.workspace("alpha")).architecture.nodes[0]?.id ?? "";
    for (const v of [3, 5, 8]) (await gtm.readings.record({ product: "alpha", nodeId: node, label: "Sign-ups", value: v, period: "last 7 days", source: "Stripe" }));
    expect((await gtm.workspace("alpha")).readings[node]?.[0]).toMatchObject({ value: 8, before: 5, history: [3, 5, 8] });
  });
});

describe("The board around the map", () => {
  const handlers = () => (buildServer(gtm) as unknown as { _registeredTools: Record<string, { handler: (a: unknown) => Promise<unknown> }> })._registeredTools;
  const first = async () => (await gtm.workspace("alpha")).architecture.nodes[0]?.id ?? "";

  it("Claude's brief on a block replaces the last one, and only lands on real blocks", async () => {
    const tools = handlers();
    await tools.write_brief?.handler({ product: "alpha", node_id: (await first()), text: "Your main buyers.", agent: "claude" });
    await tools.write_brief?.handler({ product: "alpha", node_id: (await first()), text: "Your main buyers, and they reply.", agent: "claude" });
    await tools.write_brief?.handler({ product: "alpha", node_id: "", text: "Agencies find you through the free check.", agent: "claude" });
    const b = (await gtm.workspace("alpha")).briefs;
    expect(b[(await first())]).toMatchObject({ text: "Your main buyers, and they reply.", agent: "claude" });
    expect(b[""]?.text).toBe("Agencies find you through the free check.");
    await expect(tools.write_brief?.handler({ product: "alpha", node_id: "nope", text: "x", agent: "claude" })).rejects.toThrow(/No node/);
    expect((await gtm.workspace("beta")).briefs).toEqual({});
  });
});

describe("Starting a product", () => {
  const handlers = () => (buildServer(gtm) as unknown as { _registeredTools: Record<string, { handler: (a: unknown) => Promise<{ content: { text: string }[] }> }> })._registeredTools;
  const bareRepo = (): string => {
    const dir = mkdtempSync(join(tmpdir(), "gtm-bare-"));
    writeFileSync(join(dir, "README.md"), "# Tidy\nTidy checks every client site every night and emails the owner a fix.\n");
    writeFileSync(join(dir, "pricing.ts"), "export const PRO = 49; // dollars a month per agency\n");
    return dir;
  };
  const draft = {
    name: "Tidy",
    promise: "Every client site checked every night, with the fix in your inbox.",
    buyer: "Agency owners running 5-50 client sites",
    offer: "Nightly checks for $49 a month",
    audiences: [{ id: "agency-owners", who: "Agency owners running client sites" }],
    claims: [
      { id: "nightly", text: "Checks every client site every night", source: "README.md#every client site every night" },
      { id: "price", text: "$49 a month per agency", source: "pricing.ts#PRO = 49" },
    ],
    agent: "claude",
  };

  it("an agent drafts the .tract file from the code; facts the code proves are checked, the rest wait for a person", async () => {
    const dir = bareRepo();
    const out = JSON.parse((await handlers().start_product?.handler({ dir, ...draft }))?.content[0]?.text ?? "{}") as { product: string; claims: { id: string; status: string }[] };
    expect(out.product).toBe("tidy");
    expect(out.claims.map((c) => c.status)).toEqual(["unverified", "verified"]);
    expect((await gtm.truth.offer("tidy")).primaryPromise).toBe(draft.promise);
    expect(readDoc(join(dir, "tidy.tract")).facts.find((f) => f.id === "price")).toMatchObject({ says: "$49 a month per agency", proof: "pricing.ts#PRO = 49", confirmed: { excerpt: expect.stringContaining("PRO = 49") } });
    expect(readFileSync(join(dir, ".ignore"), "utf8")).toContain("*.tract"); // coding agents skip it
    const list = JSON.parse((await handlers().list_products?.handler({}))?.content[0]?.text ?? "[]") as { id: string; claimsToCheck: number; board: string }[];
    expect(list.find((p) => p.id === "tidy")).toMatchObject({ claimsToCheck: 1, board: "http://127.0.0.1:4317/#/p/tidy" });
  });

  it("refuses facts that don't point at real code, and never overwrites an existing .tract file", async () => {
    const dir = bareRepo();
    await expect(handlers().start_product?.handler({ dir, ...draft, claims: [{ id: "fast", text: "Checks in a second", source: "README.md#in one second" }] })).rejects.toThrow(
      /don't point at real code.*phrase not found/,
    );
    expect(existsSync(join(dir, "tidy.tract"))).toBe(false); // nothing half-written
    await expect(handlers().start_product?.handler({ dir: dirA, ...draft })).rejects.toThrow(/already has a .tract file/);
    await expect(handlers().start_product?.handler({ dir: "relative/path", ...draft })).rejects.toThrow(/full path/);
    await expect(handlers().start_product?.handler({ dir: bareRepo(), ...draft, name: "Alpha" })).rejects.toThrow(/already lives at/); // never takes over another repo's product
  });

  it("a board link names a real block, or nothing at all", async () => {
    await expect(handlers().open_board?.handler({ product: "alpha", block: "not-a-block" })).rejects.toThrow(/No card "not-a-block"/);
    await expect(handlers().open_board?.handler({ product: "nope" })).rejects.toThrow(/Unknown product/);
  });
});

describe("The .tract file", () => {
  it("check fails a fact whose proof changed, and says when a test date has passed", async () => {
    expect(checkOffer(await gtm.truth.offer("alpha")).filter((f) => f.level === "fail")).toEqual([]);
    editDecisions("A change is done only when Strelva sees it live", "A change is done whenever");
    const found = checkOffer(await gtm.truth.offer("alpha"));
    expect(found.some((f) => f.level === "fail" && /proof gone|changed since you checked/.test(f.what))).toBe(true);
    await gtm.truth.setBet("alpha", { stage: "testing", says: "Agencies pay to let agents edit client sites", test: { by: "2026-01-05", pass: "3 paying" }, primary: "Sign-ups", log: [] });
    expect(checkOffer((await gtm.truth.offer("alpha")), "2026-02-01").some((f) => /test ended on 2026-01-05/.test(f.what))).toBe(true);
  });

  it("a person adds a fact from the terminal, and a renamed file says where its proof went", async () => {
    const repo = mkdtempSync(join(tmpdir(), "gtm-facts-"));
    const git = (...a: string[]) => execFileSync("git", ["-C", repo, ...a], { stdio: "ignore", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" } });
    git("init", "-q");
    mkdirSync(join(repo, "src"));
    writeFileSync(join(repo, "src", "deploy.js"), "// swap\nexec('mv -T /srv/next /srv/current');\n");
    startRepo(repo, { name: "Canal" });
    git("add", "-A");
    git("commit", "-q", "-m", "first");
    const { product } = await gtm.truth.register(repo);
    expect((await gtm.truth.offer(product)).claims).toEqual([]);
    // The proof must be in the code now.
    await expect(gtm.truth.addFact(product, "Swaps releases atomically", "src/deploy.js#ln -s")).rejects.toThrow(`"ln -s" isn't in src/deploy.js. Use words that appear in that file`);
    await expect(gtm.truth.addFact(product, "Swaps releases atomically", "src/deploy.js")).rejects.toThrow(/path#phrase/);
    const added = await gtm.truth.addFact(product, "Swaps releases atomically", "src/deploy.js#mv -T /srv/next");
    expect(added).toMatchObject({ id: "swaps-releases-atomically", status: "verified", currentExcerpt: "exec('mv -T /srv/next /srv/current');" });
    expect((await gtm.truth.addFact(product, "Swaps releases atomically, again", "src/deploy.js#swap")).id).toBe("swaps-releases-atomically-again");
    await gtm.truth.dropClaim(product, "swaps-releases-atomically-again");

    // A pure rename: the words are still there, so the check says where they went and the fix.
    git("mv", "src/deploy.js", "src/release.js");
    const gone = await gtm.truth.inspect(repo);
    expect(gone.claims[0]?.status).toBe("removed");
    expect(movedTo(repo, gone.claims[0]?.anchor ?? { kind: "url", raw: "", url: "" })).toBe("src/release.js");
    const found = checkOffer(gone, undefined, (c) => (c.anchor ? movedTo(repo, c.anchor) : null));
    expect(found.filter((f) => f.level === "fail").map((f) => f.what)).toEqual([`“Swaps releases atomically”: src/deploy.js was renamed to src/release.js, and the proof is still there. Point the fact at it: tract facts move swaps-releases-atomically src/release.js`]);
    // Without a rename the fail still says what to run.
    expect(checkOffer(gone)[0]?.what).toMatch(/tract facts move swaps-releases-atomically <file>#<words>.*tract facts drop swaps-releases-atomically/);
    const moved = await gtm.moveProof(product, "swaps-releases-atomically", "src/release.js");
    expect(moved).toMatchObject({ status: "verified", anchor: { raw: "src/release.js#mv -T /srv/next" } });
    expect(checkOffer(await gtm.truth.offer(product)).filter((f) => f.level === "fail")).toEqual([]);
  });

  it("an empty promise is a warning, not a placeholder", async () => {
    const o = await gtm.truth.offer("alpha");
    expect(checkOffer({ ...o, primaryPromise: "" }).map((f) => f.what)).toContain("No promise written yet: the one thing every buyer should remember.");
  });

  it("the portfolio shows each product's bet, days left, its number and the one thing due", async () => {
    await gtm.truth.setBet("alpha", { stage: "testing", says: "Agencies pay", test: { by: "2026-12-20", pass: "3 paying" }, primary: "Sign-ups per week", log: [] });
    const node = (await gtm.truth.architecture("alpha")).nodes[0]?.id ?? "";
    await gtm.readings.record({ product: "alpha", nodeId: node, label: "Sign-ups", value: 7, period: "last 7 days", source: "PostHog" });
    const row = (await gtm.portfolio("2026-12-10")).find((r) => r.product === "alpha");
    expect(row).toMatchObject({ daysLeft: 10, primary: { label: "Sign-ups", value: 7 }, bet: { stage: "testing", says: "Agencies pay" } });
    expect((await gtm.portfolio("2026-12-25")).find((r) => r.product === "alpha")?.due).toMatch(/test ended 5d ago/);
    expect(readFileSync(findTract(dirA), "utf8")).toMatch(/bet:\n {2}stage: testing/); // the bet lives in the file
  });

  it("you.tract holds the buyer every product shares, and starts empty", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "gtm-you-")), "you.tract");
    expect(readYou(path)).toEqual({ name: "", buyer: "", channels: [], communities: [], voice: [] });
    writeYou({ name: "Jacob", buyer: "Agency owners running client sites", channels: ["X"], communities: ["r/webdev"], voice: ["Plain words"] }, path);
    expect(readYou(path).buyer).toBe("Agency owners running client sites");
  });
});

describe("Finding your repos", () => {
  it("lists real repos from Claude Code's history and your code folders, newest first, skipping worktrees and scratch", async () => {
    const home = mkdtempSync(join(tmpdir(), "gtm-home-"));
    const repo = (p: string) => {
      mkdirSync(join(home, p, ".git", "hooks"), { recursive: true });
      return join(home, p);
    };
    const app = repo("Projects/app");
    repo("Projects/old");
    mkdirSync(join(home, "Projects", "notes")); // not a repo
    const wt = join(home, ".t3", "worktrees", "app-x");
    mkdirSync(wt, { recursive: true });
    writeFileSync(join(wt, ".git"), "gitdir: elsewhere"); // a worktree
    const side = repo("side/tool");
    const proj = join(home, ".claude", "projects", "-side-tool");
    mkdirSync(proj, { recursive: true });
    writeFileSync(join(proj, "s.jsonl"), `{"type":"x"}\n{"cwd":"${side}","type":"user"}\n`);
    writeFileSync(join(app, "app.tract"), "tract: 1\n");
    const found = findRepos(home);
    expect(found.map((r) => r.name).sort()).toEqual(["app", "old", "tool"]);
    expect(found.find((r) => r.name === "app")?.tract).toBe(true);
    expect(installHook(app)).toBe("added");
    expect(installHook(app)).toBe("already");
    expect(readFileSync(join(app, ".git", "hooks", "pre-commit"), "utf8")).toContain("tract check --staged || exit 1");
    expect(installHook(join(home, "Projects", "notes"))).toBe("no-git");
  });
});

describe("Draft checks catch what a draft really says", () => {
  const claims = [
    { id: "approval", text: "Nothing goes live without the owner's yes on the exact version they saw", anchor: null, status: "stale" as const, confirmedExcerpt: null, currentExcerpt: null },
    { id: "agents", text: "Works with Claude Code, Codex or Cursor", anchor: null, status: "verified" as const, confirmedExcerpt: null, currentExcerpt: null },
  ];
  const ctx = { channel: "email" as const, audience: "default", claims, rules: [], evidence: [], firstTouch: false, known: ["Strelva"] };

  it("blocks a draft that restates a fact that's no longer confirmed, even in other words", async () => {
    const v = checkCopy({ to: "pat@x.example", subject: "Client sites", title: "", body: "Hi Pat, with Strelva nothing goes live without the owner's yes. Want a look?" }, ctx);
    expect(v.claims).toContainEqual({ claimId: "approval", status: "stale", how: "paraphrased" });
    expect(v.blocking.map((c) => c.id)).toContain("claims_verified");
    const loose = checkCopy({ to: "pat@x.example", subject: "", title: "", body: "Hi Pat. Nothing goes live until your client says yes." }, ctx);
    expect(loose.claims.map((c) => c.claimId)).toContain("approval");
  });

  it("flags names no fact backs, without blocking", async () => {
    const v = checkCopy({ to: "pat@x.example", subject: "", title: "", body: "Hi Pat, Strelva works with Windsurf and Lovable, and with Cursor. Want a look?" }, ctx);
    const names = v.checks.find((c) => c.id === "names_known");
    expect(names).toMatchObject({ ok: false, hard: false });
    expect(names?.value).toBe("Windsurf, Lovable");
  });
});

describe("Facts and their warnings agree", () => {
  it("a fact whose proof went is an alert on the first read, before anything else looked, and only once", async () => {
    editDecisions("Owners take part without signing up", "Owners sign up");
    const changed = async () => (await gtm.canvas.alerts("alpha")).filter((a) => a.kind === "claim_changed");
    expect(await changed()).toHaveLength(1);
    expect((await changed())[0]?.message).toMatch(/its proof (is gone from|changed in) the code/);
  });

  it("a warning about a fact goes away once its proof matches again", async () => {
    editDecisions("Owners take part without signing up", "Owners sign up");
    await gtm.truth.offer("alpha");
    expect((await gtm.canvas.alerts("alpha")).some((a) => a.kind === "claim_changed")).toBe(true);
    editDecisions("Owners sign up", "Owners take part without signing up");
    await gtm.truth.offer("alpha");
    expect((await gtm.canvas.alerts("alpha")).some((a) => a.kind === "claim_changed")).toBe(false);
  });
});

describe("Facts proven by code", () => {
  it("are checked the first time Tract sees them; facts only docs back wait for a person", async () => {
    const dir = copyProduct("gamma");
    writeFileSync(join(dir, "pricing.ts"), "export const PRICE = '$19 a month';\n");
    updateDoc(findTract(dir), (d) => {
      d.facts = [
        { id: "price", says: "It costs $19 a month.", proof: "pricing.ts#$19 a month" },
        { id: "owners", says: "Owners approve by email.", proof: "DECISIONS.md#Owners take part without signing up" },
      ];
    });
    const claims = (await gtm.truth.register(dir)).claims;
    expect(claims.find((c) => c.id === "price")?.status).toBe("verified");
    expect(claims.find((c) => c.id === "owners")?.status).toBe("unverified");
    // The commit check's read changes nothing.
    expect((await gtm.truth.inspect(dir)).claims.find((c) => c.id === "price")?.status).toBe("verified");
  });
});

describe("Public copy in the .tract file", () => {
  const hashOf = async (id: string) => (await gtm.assets.list("alpha")).find((a) => a.id === id)?.hash ?? "";

  it("goes from Claude's suggestion to your approval to a file in the repo", async () => {
    // A headline repeated as the body's first line is dropped from the body.
    const s = await gtm.assets.suggest("alpha", "hero", { kind: "hero", title: "Every change, approved", body: "Every change, approved\n\nYour client says yes before anything ships.", why: "From the promise", by: "claude" });
    expect(s.body).toBe("");
    expect(s.suggested?.body).toContain("Your client says yes");
    const kept = await gtm.assets.decide("alpha", "hero", true);
    expect(kept.body).toContain("Your client says yes");
    expect(kept.suggested).toBeNull();
    await gtm.assets.save("alpha", "hero", { file: "content/hero.md" });
    await expect(gtm.assets.publish("alpha", "hero")).rejects.toThrow(/Approve it first/);
    await gtm.assets.approve("alpha", "hero", (await hashOf("hero")));
    const out = await gtm.assets.publish("alpha", "hero");
    expect(out.published?.file).toBe("content/hero.md");
    expect(readFileSync(join(dirA, "content", "hero.md"), "utf8")).toBe("# Every change, approved\n\nYour client says yes before anything ships.\n");
    // It lives in the .tract file, so it's in git.
    expect(readFileSync((await gtm.truth.fileOf("alpha")), "utf8")).toContain("Your client says yes");
  });

  it("never overwrites a file Tract didn't write, unless you say replace", async () => {
    writeFileSync(join(dirA, "CHANGELOG.md"), "# My own notes\n");
    await gtm.assets.save("alpha", "changelog", { kind: "changelog", body: "Dec 2: receipts.", file: "CHANGELOG.md" });
    await gtm.assets.approve("alpha", "changelog", (await hashOf("changelog")));
    await expect(gtm.assets.publish("alpha", "changelog")).rejects.toThrow(/didn't write/);
    expect(readFileSync(join(dirA, "CHANGELOG.md"), "utf8")).toBe("# My own notes\n");
    await gtm.assets.publish("alpha", "changelog", true);
    expect(readFileSync(join(dirA, "CHANGELOG.md"), "utf8")).toBe("Dec 2: receipts.\n");
    // Tract's own file: republishing new words needs no second yes. A hand edit there does.
    await gtm.assets.save("alpha", "changelog", { body: "Dec 3: undo." });
    await gtm.assets.approve("alpha", "changelog", (await hashOf("changelog")));
    await gtm.assets.publish("alpha", "changelog");
    writeFileSync(join(dirA, "CHANGELOG.md"), "Dec 3: undo.\nmy edit\n");
    await gtm.assets.save("alpha", "changelog", { body: "Dec 4: more." });
    await gtm.assets.approve("alpha", "changelog", (await hashOf("changelog")));
    await expect(gtm.assets.publish("alpha", "changelog")).rejects.toThrow(/didn't write/);
  });

  it("doesn't print the heading twice when the words already open with one", async () => {
    await gtm.assets.save("alpha", "log", { kind: "changelog", title: "Changelog", body: "# Changelog\n\nDec 2: receipts.", file: "LOG.md" });
    await gtm.assets.approve("alpha", "log", (await hashOf("log")));
    await gtm.assets.publish("alpha", "log");
    expect(readFileSync(join(dirA, "LOG.md"), "utf8")).toBe("# Changelog\n\nDec 2: receipts.\n");
  });

  it("takes the approval back on any edit, and refuses words that changed under you", async () => {
    await gtm.assets.save("alpha", "post", { kind: "post", body: "A first version." });
    const seen = await hashOf("post");
    await gtm.assets.save("alpha", "post", { body: "A second version." });
    await expect(gtm.assets.approve("alpha", "post", seen)).rejects.toThrow(/changed since you read them/);
    await gtm.assets.approve("alpha", "post", (await hashOf("post")));
    expect((await gtm.assets.list("alpha")).find((a) => a.id === "post")?.approved).not.toBeNull();
    await gtm.assets.save("alpha", "post", { body: "A third version." });
    expect((await gtm.assets.list("alpha")).find((a) => a.id === "post")?.approved).toBeNull();
  });

  it("marks a suggestion written against older words, and lets you reject it", async () => {
    await gtm.assets.save("alpha", "email", { kind: "email", body: "Welcome aboard." });
    await gtm.assets.suggest("alpha", "email", { title: "", body: "Welcome. Here's your first step.", why: "Shorter", by: "claude" });
    await gtm.assets.save("alpha", "email", { body: "Welcome aboard, friend." });
    expect((await gtm.assets.list("alpha")).find((a) => a.id === "email")?.suggested?.stale).toBe(true);
    expect((await gtm.assets.decide("alpha", "email", false)).body).toBe("Welcome aboard, friend.");
    await expect(gtm.assets.decide("alpha", "email", false)).rejects.toThrow(/no suggestion/);
  });

  it("won't approve a number no fact backs, or new copy without a kind", async () => {
    await gtm.assets.save("alpha", "pricing", { kind: "pricing", body: "Used by 4,000 agencies." });
    await expect(gtm.assets.approve("alpha", "pricing", (await hashOf("pricing")))).rejects.toThrow(/Fix these first/);
    await expect(gtm.assets.suggest("alpha", "nameless", { title: "", body: "Hi", why: "", by: "claude" })).rejects.toThrow(/give its kind/);
    await expect(gtm.assets.save("alpha", "nameless", { body: "Hi" })).rejects.toThrow(/what kind of copy/);
  });

  it("only publishes inside the repo", async () => {
    await gtm.assets.save("alpha", "page", { kind: "page", body: "Hello." });
    for (const bad of ["../outside.md", "/etc/x.md", ".git/hooks/x", "alpha.tract", "a/../../x.md"]) await expect(gtm.assets.save("alpha", "page", { file: bad }), bad).rejects.toThrow(GtmError);
    const elsewhere = mkdtempSync(join(tmpdir(), "tract-out-"));
    symlinkSync(elsewhere, join(dirA, "linked"));
    await expect(gtm.assets.save("alpha", "page", { file: "linked/x.md" })).rejects.toThrow(/outside the repo/);
  });

  it("spots a swap you made by hand", async () => {
    expect(swappedPhrases("We leverage agents to ship.", "We use agents to ship.")).toEqual([{ from: "leverage", to: "use" }]);
    expect(swappedPhrases("A whole paragraph about one thing entirely.", "Something completely different now here instead.")).toEqual([]);
  });

  it("turns a swap you made by hand into a rule drafts must follow", async () => {
    const v = checkCopy({ to: "", subject: "", title: "", body: "We leverage agents." }, { channel: "post", audience: "default", claims: [], rules: [{ id: "r9", scope: "global", kind: "replace", value: "leverage -> use", source: "human", version: 1 }], evidence: [], firstTouch: false });
    expect(v.blocking.map((c) => c.label)).toContain('Say "use", not "leverage"');
  });
});

describe("Customer words and the live product, over HTTP", () => {
  const call = (app: ReturnType<typeof createApp>, method: string, path: string, body?: unknown) =>
    app.request(path, { method, headers: { "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });

  it("pins a buyer's exact words to a card, keeps them out of Finds, and lets copy be checked against them", async () => {
    const app = createApp(gtm);
    const card = (await gtm.truth.architecture("alpha")).nodes[0]?.id ?? "";
    const r = await call(app, "POST", "/api/products/alpha/said", { card, quote: "I lose a day every time a client asks what changed", source: "call with Dana" });
    expect(r.status).toBe(200);
    const ws = await gtm.workspace("alpha");
    expect(ws.said[card]?.map((q) => q.quote)).toEqual(["I lose a day every time a client asks what changed"]);
    // A quote you brought in is a note to write from, not a lead to answer.
    expect((await gtm.signal.signals({ product: "alpha", status: "open" })).some((s) => s.evidence.startsWith("I lose a day"))).toBe(false);
    await gtm.assets.save("alpha", "hero", { kind: "hero", title: "Ship faster", body: "The best tool for teams." });
    const generic = await gtm.assets.verdict("alpha", (await gtm.assets.list("alpha"))[0] ?? { kind: "hero", title: "", body: "" });
    expect(generic.checks.find((c) => c.id === "buyer_words")?.ok).toBe(false);
    const grounded = await gtm.assets.verdict("alpha", { kind: "hero", title: "Stop losing a day", body: "When a client asks what changed, show them." });
    expect(grounded.checks.find((c) => c.id === "buyer_words")?.ok).toBe(true);
    const id = ws.said[card]?.[0]?.id ?? 0;
    await call(app, "POST", "/api/products/alpha/said", { card, quote: "I would pay 47 a month for this", source: "call" });
    const backed = async () => (await gtm.assets.verdict("alpha", { kind: "page", title: "Pricing", body: "Agencies pay 47 a month." })).checks.find((c) => c.id === "claims_backed")?.ok;
    expect(await backed()).toBe(true);
    const paid = (await gtm.workspace("alpha")).said[card]?.find((q) => q.quote.includes("47"))?.id ?? 0;
    await call(app, "DELETE", `/api/products/alpha/said/${paid}?card=${card}`);
    // Taken off the card, it no longer backs the number.
    expect(await backed()).toBe(false);
    expect((await call(app, "DELETE", `/api/products/alpha/said/${id}?card=${card}`)).status).toBe(200);
    expect((await gtm.workspace("alpha")).said[card] ?? []).toEqual([]);
  });

  it("refuses a quote for a card that isn't there, or with no words", async () => {
    const app = createApp(gtm);
    expect((await call(app, "POST", "/api/products/alpha/said", { card: "nope", quote: "Real words here" })).status).toBe(400);
    const card = (await gtm.truth.architecture("alpha")).nodes[0]?.id ?? "";
    expect((await call(app, "POST", "/api/products/alpha/said", { card, quote: "  " })).status).toBe(400);
  });

  it("runs the copy loop over HTTP and turns bad input into plain errors", async () => {
    const app = createApp(gtm);
    expect((await call(app, "PUT", "/api/products/alpha/assets/Bad_Name", { kind: "post", body: "x" })).status).toBe(400);
    expect((await call(app, "PUT", "/api/products/alpha/assets/launch", { kind: "page", title: "Receipts", body: "We shipped receipts.", file: "../x.md" })).status).toBe(400);
    expect((await call(app, "PUT", "/api/products/alpha/assets/launch", { kind: "page", title: "Receipts", body: "We shipped receipts.", file: "posts/launch.md" })).status).toBe(200);
    const listed = (await (await call(app, "GET", "/api/products/alpha/assets")).json()) as { id: string; hash: string; verdict: { checks: unknown[] } }[];
    const launch = listed.find((a) => a.id === "launch");
    expect(launch?.verdict.checks.length).toBeGreaterThan(0);
    expect((await call(app, "POST", "/api/products/alpha/assets/launch/publish")).status).toBe(409);
    expect((await call(app, "POST", "/api/products/alpha/assets/launch/approve", { hash: "0000000000000000" })).status).toBe(409);
    expect((await call(app, "POST", "/api/products/alpha/assets/launch/approve", { hash: launch?.hash })).status).toBe(200);
    expect((await call(app, "POST", "/api/products/alpha/assets/launch/publish")).status).toBe(200);
    expect(readFileSync(join(dirA, "posts", "launch.md"), "utf8")).toContain("We shipped receipts.");
    expect((await call(app, "POST", "/api/products/alpha/assets/missing/suggestion", { accept: true })).status).toBe(404);
  });
});

describe("The commit gate", () => {
  it("never registers the repo it checks, so a copy can't take over the real product", async () => {
    const copy = mkdtempSync(join(tmpdir(), "tract-copy-"));
    cpSync(dirA, copy, { recursive: true });
    const before = (await gtm.truth.list()).find((p) => p.id === "alpha")?.dir;
    expect((await gtm.truth.inspect(copy)).product).toBe("alpha");
    expect((await gtm.truth.list()).find((p) => p.id === "alpha")?.dir).toBe(before);
  });

  it("judges what's being committed, not the files on disk", async () => {
    const repo = mkdtempSync(join(tmpdir(), "tract-gate-"));
    const git = (...a: string[]) => execFileSync("git", ["-C", repo, ...a], { stdio: "ignore", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" } });
    git("init", "-q");
    writeFileSync(join(repo, "pricing.ts"), "export const KIT = '$295 at checkout';\n");
    git("add", ".");
    git("commit", "-q", "-m", "first");
    const anchor = parseAnchor("pricing.ts#$295 at checkout");
    if (!anchor) throw new Error("no anchor");
    // The bad price is staged; the file on disk was put back.
    writeFileSync(join(repo, "pricing.ts"), "export const KIT = '$299 at checkout';\n");
    git("add", "pricing.ts");
    writeFileSync(join(repo, "pricing.ts"), "export const KIT = '$295 at checkout';\n");
    expect(readAnchor(repo, anchor).found).toBe(true);
    process.env.TRACT_STAGED = "1";
    try {
      expect(readAnchor(repo, anchor).found).toBe(false);
    } finally {
      delete process.env.TRACT_STAGED;
    }
  });

  it("reads the .tract file as it's being committed too: a confirmation left unstaged isn't in the commit", async () => {
    const repo = copyProduct("gate");
    const git = (...a: string[]) => execFileSync("git", ["-C", repo, ...a], { stdio: "ignore", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" } });
    git("init", "-q");
    git("add", ".");
    git("commit", "-q", "-m", "first");
    const p = findTract(repo);
    const staged = readFileSync(p, "utf8");
    writeFileSync(p, staged.replace(/^name: .*/m, "name: Changed on disk"));
    expect(readDoc(p).name).toBe("Changed on disk");
    process.env.TRACT_STAGED = "1";
    try {
      expect(readDoc(p).name).toBe("Strelva");
    } finally {
      delete process.env.TRACT_STAGED;
    }
  });
});

describe("What you shipped", () => {
  it("lists commits since the changelog went out, without merges or housekeeping", async () => {
    const repo = mkdtempSync(join(tmpdir(), "tract-git-"));
    const git = (...a: string[]) => execFileSync("git", ["-C", repo, ...a], { stdio: "ignore", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" } });
    git("init", "-q");
    writeFileSync(join(repo, "shop.tract"), "product: shop\n");
    git("add", ".");
    git("commit", "-q", "-m", "Start following");
    for (const m of ["Add receipts for every change", "chore: bump deps", "test: cover receipts", "Let owners undo a change"]) {
      writeFileSync(join(repo, "f.txt"), m);
      git("add", ".");
      git("commit", "-q", "-m", m);
    }
    // Saving the go-to-market itself (the .tract file alone) is not shipped work.
    writeFileSync(join(repo, "shop.tract"), "product: shop\nbet: x\n");
    git("add", ".");
    git("commit", "-q", "-m", "after first open");
    const r = unannounced(repo, null);
    expect(r.problem).toBeNull();
    expect(r.commits.map((c) => c.subject)).toEqual(["Let owners undo a change", "Add receipts for every change"]);
    expect(unannounced(repo, new Date(Date.now() + 60_000).toISOString()).commits).toEqual([]);
    expect(unannounced(mkdtempSync(join(tmpdir(), "tract-nogit-")), null)).toEqual({ commits: [], problem: null });
  });
});

describe("Board layout", () => {
  it("a kept block without a place goes under its column, never on top of another", async () => {
    const placed = layout({ nodes: [{ id: "a", kind: "audience", label: "A", status: "live" }, { id: "b", kind: "audience", label: "B", status: "live" }], edges: [] });
    const next = layout({ ...placed, nodes: [...placed.nodes, { id: "c", kind: "audience", label: "C", status: "idea" }] });
    const spots = next.nodes.map((n) => JSON.stringify(n.at));
    expect(new Set(spots).size).toBe(3);
  });
});

describe("The bet saves as you write it", () => {
  it("keeps a deadline written before its pass line, and the reverse", async () => {
    await gtm.truth.setBet("alpha", { stage: "testing", says: "Agencies pay", test: { by: "2027-01-05", pass: "" }, primary: "", log: [] });
    expect((await gtm.truth.offer("alpha")).bet?.test).toEqual({ by: "2027-01-05", pass: "" });
    await gtm.truth.setBet("alpha", { stage: "testing", says: "Agencies pay", test: { by: "", pass: "3 paying" }, primary: "", log: [] });
    expect((await gtm.truth.offer("alpha")).bet?.test).toEqual({ by: "", pass: "3 paying" });
  });
});

describe("Approving after an edit", () => {
  it("approved copy that was edited can be approved again", async () => {
    await email("alpha", "re", "re@x.example");
    const first = await approve("alpha", "re");
    expect(first.approved).not.toBeNull();
    expect((await gtm.assets.save("alpha", "re", { body: `${first.body} One more line.` })).approved).toBeNull();
    const second = await approve("alpha", "re");
    expect(second.approved?.hash).not.toBe(first.approved?.hash);
  });
});

describe("Delivering over HTTP", () => {
  const call = (app: ReturnType<typeof createApp>, method: string, path: string, body?: unknown) =>
    app.request(path, { method, headers: { "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });

  it("approves in one step, and without Claude Code says plainly that Gmail can't be used", async () => {
    const app = createApp(gtm);
    await email("alpha", "h", "h@x.example");
    const base = "/api/products/alpha/assets/h";
    expect((await call(app, "POST", `${base}/approve`, { hash: (await hashOf("alpha", "h")), override: "x".repeat(400) })).status).toBe(400);
    const approved = await call(app, "POST", `${base}/approve`, { hash: (await hashOf("alpha", "h")) });
    expect(approved.status).toBe(200);
    expect(((await approved.json()) as { approved: unknown }).approved).not.toBeNull();
    const r = await call(app, "POST", `${base}/gmail`);
    expect(r.status).toBe(409);
    expect(((await r.json()) as { error: string }).error).toMatch(/Claude Code/);
    expect((await gtm.requests.list("alpha")).some((x) => x.asked === GMAIL_ASKED)).toBe(false);
    expect((await call(app, "POST", `${base}/delivered`, { via: "gmail" })).status).toBe(409);
    expect((await call(app, "POST", `${base}/delivered`, { via: "fax" })).status).toBe(400);
    expect((await call(app, "POST", `${base}/delivered`, { via: "copied" })).status).toBe(200);
    expect((await gtm.assets.list("alpha")).find((a) => a.id === "h")?.delivered?.via).toBe("copied");
  });

  it("credits the app's own first-open layout to Tract, and your edits to you", async () => {
    const app = createApp(gtm);
    const board = await gtm.truth.architecture("alpha");
    const tidied = { ...board, frames: [{ id: "lane-0", label: "Market", at: [0, 0] as [number, number], size: [400, 300] as [number, number] }] };
    expect((await call(app, "PUT", "/api/products/alpha/architecture", { architecture: tidied, base: board, by: "tract" })).status).toBe(200);
    expect((await gtm.workspace("alpha")).activity[0]?.who).toBe("Tract");
    const moved = { ...tidied, frames: [...tidied.frames, { id: "frame-2", label: "Mine", at: [900, 0] as [number, number], size: [200, 200] as [number, number] }] };
    expect((await call(app, "PUT", "/api/products/alpha/architecture", { architecture: moved, base: tidied })).status).toBe(200);
    expect((await gtm.workspace("alpha")).activity[0]?.who).toBe("you");
  });

  it("drops the routes for sending, batches, accounts, results, keyword finds and drafts", async () => {
    const app = createApp(gtm);
    for (const [method, path] of [
      ["POST", "/api/products/alpha/find"],
      ["POST", "/api/results"],
      ["POST", "/api/buyer-signals"],
      ["GET", "/api/exclusions"],
      ["POST", "/api/signals/tag"],
      ["POST", "/api/frames/1/outcome"],
      ["POST", "/api/frames"],
      ["POST", "/api/frames/1/approve"],
    ] as const) {
      const r = await call(app, method, path, method === "POST" ? {} : undefined);
      // Unknown API paths fall through to the web app, never to a handler.
      expect(r.headers.get("content-type") ?? "").not.toMatch(/json/);
    }
  });
});

describe("the inspector's proof and the top bar's commit check", () => {
  it("shows a fact's proof as words, not the code around them", async () => {
    expect(excerpt('<li><?= $check ?>Return the kit within 60 days</li>')).toBe("Return the kit within 60 days");
    expect(excerpt("<div><h3>New install</h3><p")).toBe("New install");
    expect(excerpt("Plain words stay as they are.")).toBe("Plain words stay as they are.");
  });

  it("knows whether a repo's commits run tract check", async () => {
    const dir = mkdtempSync(join(tmpdir(), "tract-gate-"));
    expect(hookInstalled(dir)).toBe(false);
    mkdirSync(join(dir, ".git", "hooks"), { recursive: true });
    expect(hookInstalled(dir)).toBe(false);
    installHook(dir);
    expect(hookInstalled(dir)).toBe(true);
  });

  it("runs the install that wrote the hook, falls back to tract on PATH, and brings an older hook up to date", async () => {
    const dir = mkdtempSync(join(tmpdir(), "tract-gate-"));
    mkdirSync(join(dir, ".git", "hooks"), { recursive: true });
    const hook = join(dir, ".git", "hooks", "pre-commit");
    writeFileSync(hook, `#!/bin/sh\necho mine\n\n# Tract: block commits that make a fact untrue.\nif command -v tract >/dev/null 2>&1; then tract check --staged || exit 1; else echo "tract isn't installed, so this commit's facts weren't checked." >&2; fi\n`);
    expect(installHook(dir)).toBe("added");
    const text = readFileSync(hook, "utf8");
    expect(text).toContain("echo mine");
    expect(text).toContain(hookLine());
    const bin = fileURLToPath(new URL("../bin/tract.mjs", import.meta.url));
    expect(text).toContain(`'${process.execPath}' '${bin}' check --staged || exit 1; elif [ -f '${bin}' ] && command -v node >/dev/null 2>&1; then node '${bin}' check --staged || exit 1; elif command -v tract`);
    expect(text.match(/check --staged/g)).toHaveLength(3);
    expect(installHook(dir)).toBe("already");
    // A path with a quote in it stays one word to the shell.
    expect(hookLine("/x/no'de", "/b/tract.mjs")).toContain(`'/x/no'\\''de'`);
  });
});

describe("What waits on you", () => {
  it("lists only what needs a person: the bet, words to send, facts nothing proves, what someone said", async () => {
    const kinds = async () => (await gtm.waiting("alpha", "2026-12-02")).map((i) => i.kind);
    expect(await kinds()).toContain("bet");
    expect(await kinds()).not.toContain("fact");
    await write("alpha", "w-post", "post", { body: "Owners see each change before it ships." });
    expect(await kinds()).not.toContain("copy");
    await approve("alpha", "w-post");
    expect((await gtm.waiting("alpha")).find((i) => i.kind === "copy")).toMatchObject({ title: "Send the post", ref: { asset: "w-post" } });
    await gtm.assets.deliver("alpha", "w-post", "copied");
    expect(await kinds()).not.toContain("copy");
    const said = (await gtm.signal.addSignal({ product: "alpha", kind: "person", title: "Post", evidence: "I'd pay to stop agents breaking client sites", sourceUrl: "https://e.example/said" })).signal;
    expect((await gtm.waiting("alpha")).find((i) => i.kind === "find")?.ref).toEqual({ signal: said.id });
    await gtm.truth.linkEvidence("alpha", "home", said.id);
    expect(await kinds()).not.toContain("find");
    editDecisions("Owners take part without signing up", "Owners sign up");
    expect((await gtm.waiting("alpha")).find((i) => i.ref?.claim === "owners")).toMatchObject({ id: "fact-lost-owners", title: expect.stringMatching(/has no proof/) });
    await gtm.truth.setBet("alpha", { stage: "testing", says: "Agencies pay", test: { by: "2026-12-01", pass: "3 paying" }, primary: "", log: [] });
    expect((await kinds())[0]).toBe("call");
    // A repo without the commit check asks for it once; with it, the ask is gone.
    expect(await kinds()).toContain("setup");
    mkdirSync(join(dirA, ".git", "hooks"), { recursive: true });
    installHook(dirA);
    expect(await kinds()).not.toContain("setup");
    expect((await gtm.state()).products.find((p) => p.id === "alpha")?.waiting).toBe((await gtm.waiting("alpha")).length);
  });
});

// One edit carried onto a board that moved on: what the edit changed lands, the rest stays.
import { rebase } from "../src/core/architecture.ts";
describe("rebase", () => {
  const card = (id: string, label: string) => ({ id, kind: "surface" as const, label, status: "idea" as const, at: [0, 0] as [number, number] });
  const base = { nodes: [card("a", "A"), card("b", "B")], edges: [{ from: "a", to: "b" }] };
  it("keeps a change made elsewhere when an older window saves", async () => {
    const now = { ...base, nodes: [card("a", "A"), card("b", "B by Claude")] };
    const mine = { ...base, nodes: [card("a", "A renamed"), card("b", "B")] };
    expect(rebase(now, base, mine).nodes.map((n) => n.label)).toEqual(["A renamed", "B by Claude"]);
  });
  it("undoes only its own edit", async () => {
    const after = { ...base, nodes: [card("a", "A renamed"), card("b", "B")] };
    const now = { ...after, nodes: [card("a", "A renamed"), card("b", "B by Claude"), card("c", "C")] };
    expect(rebase(now, after, base).nodes.map((n) => n.label)).toEqual(["A", "B by Claude", "C"]);
  });
  it("adds and deletes cards and links, and drops links to cards that are gone", async () => {
    const mine = { nodes: [card("a", "A"), card("c", "C")], edges: [{ from: "a", to: "c" }] };
    const r = rebase(base, base, mine);
    expect(r.nodes.map((n) => n.id)).toEqual(["a", "c"]);
    expect(r.edges).toEqual([{ from: "a", to: "c" }]);
  });
});

describe("Fixing a fact the code moved", () => {
  type Tool = { handler: (args: unknown) => Promise<{ content: { text: string }[] }>; description?: string };
  const tools = () => (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
  const call = (app: ReturnType<typeof createApp>, method: string, path: string, body?: unknown) =>
    app.request(path, { method, headers: { "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const code = (file: string, text: string) => {
    mkdirSync(join(dirA, "src"), { recursive: true });
    writeFileSync(join(dirA, "src", file), text);
  };
  const fact = async () => (await gtm.truth.offer("alpha")).claims.find((c) => c.id === "drops-noise");

  // A fact the code proves, then a change that moves its proof somewhere else.
  beforeEach(async () => {
    code("filter.ts", "export const dropNoise = (xs: string[]) => xs.filter(Boolean);\n");
    updateDoc(findTract(dirA), (d) => {
      d.facts = [...d.facts, { id: "drops-noise", says: "Drops the noise from every feed", proof: "src/filter.ts#dropNoise" }];
    });
    expect((await fact())?.status).toBe("verified");
    code("filter.ts", "export const keep = 1;\n");
    code("clean.ts", "export const skipNoise = (xs: string[]) => xs.filter(Boolean);\n");
    expect((await fact())?.status).toBe("removed");
  });

  it("accepting a new proof rewrites the fact, checks it again like a new one, and clears its alert", async () => {
    expect((await gtm.canvas.alerts("alpha")).some((a) => a.kind === "claim_changed" && a.refs.includes("claim:drops-noise"))).toBe(true);
    const p = await gtm.truth.propose("alpha", "fact", { claim: "drops-noise", proof: "src/clean.ts#skipNoise", text: "Skips the noise in every feed" }, "The filter moved to clean.ts. It now skips instead of drops.", "claude");
    // Nothing changes until a person accepts.
    expect((await fact())?.anchor?.raw).toBe("src/filter.ts#dropNoise");
    await gtm.truth.decide(p.id, "accepted");
    expect(await fact()).toMatchObject({ text: "Skips the noise in every feed", status: "verified", anchor: { raw: "src/clean.ts#skipNoise" } });
    expect(readDoc(findTract(dirA)).facts.find((f) => f.id === "drops-noise")).toMatchObject({ proof: "src/clean.ts#skipNoise", confirmed: { excerpt: expect.stringContaining("skipNoise") } });
    expect((await gtm.canvas.alerts("alpha")).some((a) => a.kind === "claim_changed" && a.refs.includes("claim:drops-noise"))).toBe(false);
    expect((await gtm.truth.proposals("alpha")).find((x) => x.id === p.id)?.status).toBe("accepted");
  });

  it("a proof only docs back waits for a person after it's accepted", async () => {
    const p = await gtm.truth.propose("alpha", "fact", { claim: "drops-noise", proof: "DECISIONS.md#Owners take part without signing up" }, "Only the decisions say it now.", "claude");
    await gtm.truth.decide(p.id, "accepted");
    expect((await fact())?.status).toBe("unverified");
    expect((await gtm.waiting("alpha")).find((i) => i.ref?.claim === "drops-noise")?.title).toMatch(/^Is this true\?/);
  });

  it("refuses a proof that isn't in the code, at once and again when accepting, and keeps it open", async () => {
    await expect(gtm.truth.propose("alpha", "fact", { claim: "drops-noise", proof: "src/clean.ts#notThere" }, "x", "claude")).rejects.toThrow(/isn't in the code/);
    await expect(gtm.truth.propose("alpha", "fact", { claim: "nope", drop: true }, "x", "claude")).rejects.toThrow(/isn't in the .tract file/);
    const p = await gtm.truth.propose("alpha", "fact", { claim: "drops-noise", proof: "src/clean.ts#skipNoise" }, "Moved.", "claude");
    code("clean.ts", "export const gone = 1;\n");
    const err = await (async () => {
      try {
        await gtm.truth.decide(p.id, "accepted");
        return null;
      } catch (e) {
        return e;
      }
    })();
    expect(err).toBeInstanceOf(GtmError);
    expect((err as GtmError).message).toMatch(/new proof isn't in the code \(src\/clean.ts#skipNoise: phrase not found\)/);
    expect((await gtm.truth.proposals("alpha")).find((x) => x.id === p.id)?.status).toBe("open");
    expect((await fact())?.anchor?.raw).toBe("src/filter.ts#dropNoise");
  });

  it("dropping ends the fact and keeps its history in the file; rejecting just closes it", async () => {
    const keep = await gtm.truth.propose("alpha", "fact", { claim: "drops-noise", text: "Filters the feed" }, "Reworded.", "claude");
    await gtm.truth.decide(keep.id, "rejected");
    expect((await fact())?.text).toBe("Drops the noise from every feed");
    const other = await gtm.truth.propose("alpha", "fact", { claim: "drops-noise", text: "Filters the feed" }, "Reworded.", "claude");
    const drop = await gtm.truth.propose("alpha", "fact", { claim: "drops-noise", drop: true }, "The product stopped doing it.", "claude");
    await gtm.truth.decide(drop.id, "accepted");
    expect(await fact()).toBeUndefined();
    // Nothing reads it as current, but its words and who made them stay in `dropped`.
    expect(readDoc(findTract(dirA)).facts.some((f) => f.id === "drops-noise")).toBe(false);
    expect(readDoc(findTract(dirA)).dropped.find((f) => f.id === "drops-noise")).toMatchObject({ says: "Drops the noise from every feed", by: "you", droppedBy: "claude", until: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
    // A suggestion about a fact that's gone has nothing left to change.
    expect((await gtm.truth.proposals("alpha")).find((x) => x.id === other.id)?.status).toBe("rejected");
    expect((await gtm.canvas.alerts("alpha")).some((a) => a.refs.includes("claim:drops-noise"))).toBe(false);
  });

  it("while Claude's fix waits, the fix stands in for the fact; copy already out that says the old words stays flagged until it goes out again", async () => {
    updateDoc(findTract(dirA), (d) => {
      d.assets = { ...d.assets, "launch-post": { kind: "post", title: "", body: "Tract drops the noise from every feed.", published: { hash: "out-1", on: "2026-12-01", file: "posts/launch.md" } } };
    });
    const p = await gtm.truth.propose("alpha", "fact", { claim: "drops-noise", proof: "src/clean.ts#skipNoise", text: "Skips the noise in every feed" }, "Moved.", "claude");
    const ids = (await gtm.waiting("alpha")).map((i) => i.id);
    expect(ids).toContain(`proposal-${p.id}`);
    expect(ids).not.toContain("fact-lost-drops-noise");
    await gtm.truth.decide(p.id, "accepted");
    const flag = async () => (await gtm.waiting("alpha")).find((i) => i.kind === "alert" && i.ref?.asset === "launch-post");
    expect((await flag())?.title).toMatch(/^The post is out and still says “Drops the noise from every feed”, which is no longer true/);
    // It goes out again with new words: the flag ends.
    updateDoc(findTract(dirA), (d) => {
      const a = d.assets["launch-post"];
      if (a) d.assets["launch-post"] = { ...a, body: "Tract skips the noise in every feed.", published: { hash: "out-2", on: "2026-12-03", file: "posts/launch.md" } };
    });
    expect(await flag()).toBeUndefined();
  });

  it("Claude proposes it over MCP; it never changes the file itself", async () => {
    const t = tools();
    expect(Object.keys(t)).toContain("propose_fact_change");
    expect(t.propose_fact_change?.description).toMatch(/^Superseded by propose_claim_change.*When code changed what a fact says or where it's proven/);
    expect(t.propose_rule?.description).not.toMatch(/gtm\/rules.yaml/);
    expect(t.propose_offer_change?.description).not.toMatch(/gtm.md/);
    const req = await gtm.requests.file("alpha", [], "Where did the noise filter go?");
    const out = await t.propose_fact_change?.handler({ product: "alpha", claim: "drops-noise", proof: "src/clean.ts#skipNoise", rationale: "It moved to clean.ts. Same behaviour.", agent: "claude", request_id: req.id });
    const p = (JSON.parse(out?.content[0]?.text ?? "{}") as { proposed: { id: number; kind: string; status: string } }).proposed;
    expect(p).toMatchObject({ kind: "fact", status: "open" });
    expect((await gtm.requests.get(req.id)).status).toBe("done");
    expect((await fact())?.anchor?.raw).toBe("src/filter.ts#dropNoise");
    await expect(t.propose_fact_change?.handler({ product: "alpha", claim: "drops-noise", rationale: "x", agent: "claude" })).rejects.toThrow(/new words, a new proof, or drop/);
    await expect(t.propose_fact_change?.handler({ product: "alpha", claim: "drops-noise", proof: "src/clean.ts", rationale: "x", agent: "claude" })).rejects.toThrow(/path#phrase/);
    await expect(t.propose_fact_change?.handler({ product: "alpha", claim: "drops-noise", proof: "src/clean.ts#nowhere", rationale: "x", agent: "claude" })).rejects.toThrow(/isn't in the code/);
    // The person accepts it in the app, through the proposal route every suggestion uses.
    const r = await call(createApp(gtm), "POST", `/api/proposals/${p.id}`, { decision: "accepted" });
    expect(r.status).toBe(200);
    expect((await fact())?.status).toBe("verified");
  });

  it("the gate shows Claude's fixes in the fact's place, in words, never an id", async () => {
    await gtm.truth.propose("alpha", "fact", { claim: "drops-noise", proof: "src/clean.ts#skipNoise" }, "It moved to clean.ts. Same behaviour otherwise.", "claude");
    await gtm.truth.propose("alpha", "fact", { claim: "drops-noise", drop: true }, "Gone from the product.", "claude");
    // Copy that states the fact, and copy Claude wrote with no title yet.
    await write("alpha", "homepage-hero", "hero", { body: "Drops the noise from every feed." });
    await gtm.assets.suggest("alpha", "launch-post", { kind: "post", title: "", body: "New: drops the noise from every feed.", why: "A launch post.", by: "claude" });
    const items = await gtm.waiting("alpha");
    // While a fix waits, the fact itself isn't a second thing to decide.
    expect(items.some((i) => i.id === "fact-lost-drops-noise")).toBe(false);
    const at = items.findIndex((i) => i.kind === "proposal" && i.ref?.claim === "drops-noise") - 1;
    expect(items[at + 1]).toMatchObject({ kind: "proposal", title: "Claude suggests: “Drops the noise from every feed” now proven by src/clean.ts", sub: "It moved to clean.ts." });
    expect(items[at + 2]).toMatchObject({ kind: "proposal", title: "Claude suggests dropping “Drops the noise from every feed”", sub: "Gone from the product." });
    expect(items.find((i) => i.ref?.asset === "launch-post" && i.kind === "copy")?.title).toBe("Read Claude's words for the post");
    expect(items.find((i) => i.kind === "alert")?.title).toMatch(/^The homepage hero says “Drops the noise from every feed”, but its proof is gone/);
    for (const i of items) expect(`${i.title} ${i.sub}`).not.toMatch(/drops-noise|homepage-hero|launch-post/);
    for (const a of (await gtm.canvas.alerts("alpha"))) expect(a.message).not.toMatch(/drops-noise|homepage-hero/);
  });

  it("a person drops a fact over HTTP and gets the offer back", async () => {
    const app = createApp(gtm);
    const r = await call(app, "DELETE", "/api/products/alpha/claims/drops-noise");
    expect(r.status).toBe(200);
    expect(((await r.json()) as Offer).claims.some((c) => c.id === "drops-noise")).toBe(false);
    expect(await fact()).toBeUndefined();
    const again = await call(app, "DELETE", "/api/products/alpha/claims/drops-noise");
    expect(again.status).toBe(404);
    expect(((await again.json()) as { code: string }).code).toBe("unknown_claim");
  });
});

describe("Paths as people type them", () => {
  const call = (app: ReturnType<typeof createApp>, method: string, path: string, body?: unknown) =>
    app.request(path, { method, headers: { "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const withHome = async (f: (home: string) => Promise<void>) => {
    const home = mkdtempSync(join(tmpdir(), "tract-home-"));
    const was = process.env.HOME;
    process.env.HOME = home;
    try {
      await f(home);
    } finally {
      process.env.HOME = was;
    }
  };

  it("reads a leading ~/ as the home folder", async () => {
    await withHome(async (home) => {
      expect(expandHome("~/code/app/")).toBe(join(home, "code", "app"));
      expect(expandHome("~")).toBe(home);
      expect(expandHome(" /abs/path ")).toBe("/abs/path");
      expect(expandHome("/")).toBe("/");
      expect(expandHome("a~/b")).toBe("a~/b");
    });
  });

  it("register and start take ~/ paths, and start says the commit check is on", async () => {
    await withHome(async (home) => {
      const repo = join(home, "gamma");
      cpSync(EXAMPLE, repo, { recursive: true });
      const p = join(repo, "strelva.tract");
      writeFileSync(p, readFileSync(p, "utf8").replace("product: strelva", "product: gamma"));
      const app = createApp(gtm);
      const reg = await call(app, "POST", "/api/register", { dir: "~/gamma" });
      expect(await reg.json()).toEqual({ product: "gamma" });
      expect((await gtm.truth.list()).find((x) => x.id === "gamma")?.dir).toBe(repo);
      expect(await (await call(app, "GET", "/api/start?dir=~/gamma")).json()).toEqual({ run: null, product: "gamma", hook: false });
      mkdirSync(join(repo, ".git", "hooks"), { recursive: true });
      installHook(repo);
      expect(await (await call(app, "GET", "/api/start?dir=~/gamma")).json()).toMatchObject({ hook: true });
      expect(await (await call(app, "GET", "/api/start")).json()).toEqual({ run: null, product: null, hook: false });

      // Starting from the app: the runner gets the full path.
      const fresh = join(home, "delta");
      mkdirSync(fresh);
      const started: string[] = [];
      const runner: AgentRunner = {
        name: "fake",
        run: () => Promise.resolve(),
        stop: () => undefined,
        mail: () => Promise.resolve(),
        collect: () => Promise.resolve({ output: null, error: "", costUsd: null, model: "", calls: [] }),
        change: () => Promise.resolve({ output: null, error: "", costUsd: null, durationMs: null, model: "", calls: [] }),
        prove: () => Promise.resolve({ output: null, error: "", costUsd: null, model: "", calls: [] }),
        start: (dir) => {
          started.push(dir);
          return { dir, status: "running", step: "Reading the repo", error: "", branches: 0 };
        },
        starting: () => null,
      };
      const s = await call(createApp(gtm, runner), "POST", "/api/start", { dir: "~/delta/" });
      expect(s.status).toBe(200);
      expect(started).toEqual([fresh]);
    });
  });
});
