// docs/done.md step 2: a fact only the docs back is confirmed in one step from the draft that uses it,
// and the CLI names the exact command when that's the only red. Step 6: replies to people already in a
// conversation are approved as a batch after a sample; each first touch keeps its own yes, and the
// "it shipped" template follows the same rule. Agents never confirm or approve (docs/adr/0001).

import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { runChecks } from "../src/canvas/gtmchecks.ts";
import { confirmCommand, factsToConfirm, onlyUnconfirmed } from "../src/core/checks.ts";
import { localDay } from "../src/core/dates.ts";
import { isFirstTouch } from "../src/core/firsttouch.ts";
import { batchSample, firstTouchItems, inConversation, OWN_YES, replyBatch, type BatchCopy, type TouchCopy } from "../src/core/replies.ts";
import type { Asset, Claim } from "../src/core/types.ts";
import { buildServer } from "../src/mcp/server.ts";
import { memoryStore } from "../src/shared/store.ts";

// ---- Pure ----

const claim = (id: string, o: Partial<Claim> = {}): Claim => ({ id, text: `Fact ${id}`, anchor: { kind: "path", path: "README.md", raw: "README.md#x", phrase: "x" } as unknown as Claim["anchor"], status: "unverified", confirmedExcerpt: null, currentExcerpt: "x", ...o });

describe("facts a draft waits on", () => {
  it("are the unconfirmed or moved facts it uses that still have proof to read", () => {
    const claims = [claim("docs"), claim("moved", { status: "stale" }), claim("gone", { status: "removed" }), claim("none", { anchor: null }), claim("ok", { status: "verified" }), claim("later", { unchecked: "offline" })];
    const uses = claims.map((c) => ({ claimId: c.id, status: c.status, how: "cited" as const }));
    expect(factsToConfirm(uses, claims).map((c) => c.id)).toEqual(["docs", "moved"]);
  });

  it("are all that stands in the way only when Facts confirmed is the only hard red, and every fact behind it can be confirmed", () => {
    const claims = [claim("docs"), claim("gone", { status: "removed" })];
    const red = { id: "claims_verified", label: "Facts confirmed", value: "1 not confirmed", ok: false, hint: "", hard: true };
    const other = { id: "claims_backed", label: "Numbers backed", value: "$5", ok: false, hint: "", hard: true };
    expect(onlyUnconfirmed({ blocking: [red], claims: [{ claimId: "docs", status: "unverified", how: "cited" }] }, claims)?.map((c) => c.id)).toEqual(["docs"]);
    expect(onlyUnconfirmed({ blocking: [red, other], claims: [{ claimId: "docs", status: "unverified", how: "cited" }] }, claims)).toBeNull();
    // A fact whose proof is gone needs new proof, not a yes.
    expect(onlyUnconfirmed({ blocking: [red], claims: [{ claimId: "docs", status: "unverified", how: "cited" }, { claimId: "gone", status: "removed", how: "cited" }] }, claims)).toBeNull();
    expect(onlyUnconfirmed({ blocking: [], claims: [] }, claims)).toBeNull();
    expect(confirmCommand(["a", "b"])).toBe("cofork facts confirm a b");
  });

  it("cofork ci names the command on a copy red that only a yes clears", () => {
    const asset = { id: "post-1", kind: "post", title: "Launch", shown: { title: "Launch", body: "" }, card: null, delivered: null, failing: ["Facts confirmed: 1 not confirmed"], confirm: ["docs"] } as unknown as Asset & { failing: string[]; confirm: string[] };
    const c = runChecks({ bet: null, board: { nodes: [], edges: [] } as never, assets: [asset], outdated: [], claims: [], readings: {}, links: () => undefined, today: "2026-12-08" });
    expect(c.checks.find((x) => x.id === "copy-post-1")?.detail).toBe(`Facts confirmed: 1 not confirmed. Only your yes is missing: "It's true" in the copy, or cofork facts confirm docs`);
  });
});

const copy = (id: string, o: Partial<BatchCopy> = {}): BatchCopy => ({ id, to: null, replies: [], delivered: null, items: [], body: "Thanks, here's how.", approved: false, ...o });

describe("first touches and the batch", () => {
  // Ana (person 1) was found in a community; Ben (2) emailed you; Cy (3) was found and already got a reply.
  const signals = [
    { id: 10, entityId: 1, kind: "community" },
    { id: 20, entityId: 2, kind: "inbound" },
    { id: 30, entityId: 3, kind: "community" },
    { id: 31, entityId: 3, kind: "community" },
    { id: 40, entityId: null, kind: "community" },
  ];
  const people = [
    { id: 1, email: "ana@x.test" },
    { id: 2, email: "ben@x.test" },
    { id: 3, email: "cy@x.test" },
  ];
  const earlier = copy("hello-cy", { replies: [30], delivered: { on: "2026-12-01T10:00:00Z" }, approved: true });

  it("the batch agrees with firsttouch.ts on who has been told", () => {
    const told = signals.map((x) => ({ ...x, evidence: "", sourceUrl: null }));
    const toAna = copy("re-ana", { replies: [10] });
    const toCy = copy("re-cy", { replies: [31] });
    expect(isFirstTouch(toAna, [earlier, toAna], told, people)).toBe(true);
    expect(isFirstTouch(toCy, [earlier, toCy], told, people)).toBe(false);
    // The earlier reply itself was a first touch when it went.
    expect(isFirstTouch(earlier, [earlier], told, people)).toBe(true);
    // Copy that isn't a reply is never one.
    expect(isFirstTouch(copy("hero"), [], told, people)).toBe(false);
    // An email to Ana's address counts as reaching her.
    const mailed = copy("mail-ana", { to: "Ana <ANA@x.test>", delivered: { on: "2026-12-02T00:00:00Z" } });
    expect(isFirstTouch(toAna, [mailed, toAna], told, people)).toBe(false);
  });

  it("someone who wrote to you first is in a conversation; someone only found is not", () => {
    expect(inConversation(copy("re-ben", { replies: [20] }), [], signals, people)).toBe(true);
    expect(inConversation(copy("re-ana", { replies: [10] }), [], signals, people)).toBe(false);
    expect(inConversation(copy("re-cy", { replies: [31] }), [earlier], signals, people)).toBe(true);
    // A find with nobody behind it, never answered: not yet.
    expect(inConversation(copy("re-40", { replies: [40] }), [], signals, people)).toBe(false);
    // One reply to two people is in a conversation only if both are.
    expect(inConversation(copy("re-both", { replies: [20, 10] }), [], signals, people)).toBe(false);
    // Ben wrote first, but an email to an address nobody knows goes to a stranger: its own yes.
    expect(inConversation(copy("re-ben-stranger", { replies: [20], to: "stranger@example.test" }), [], signals, people)).toBe(false);
  });

  it("splits the replies waiting into the batch and the first touches, with a sample and what the yes touches", () => {
    const all = [earlier, copy("re-ana", { replies: [10] }), copy("re-ben", { replies: [20] }), copy("re-cy", { replies: [31] }), copy("re-done", { replies: [20], approved: true }), copy("re-empty", { replies: [20], body: " " }), copy("re-many", { replies: [20], items: [{ to: "ben@x.test", delivered: null }] })];
    const b = replyBatch(all, signals, people);
    expect(b.ids).toEqual(["re-ben", "re-cy"]);
    expect(b.own).toEqual(["re-ana"]);
    expect(b.sample).toEqual(["re-ben", "re-cy"]);
    expect(b.touches).toBe("This approves 2 replies to 2 people already in a conversation with you. Each opens in its own thread or composer for you to send. Sends can't be undone.");
    expect(batchSample(["a", "b", "c", "d", "e"])).toEqual(["a", "c", "e"]);
  });

  it("a template's item to someone not in a conversation is a first touch; one already sent is never asked about", () => {
    const shipped = { id: "asked-csv", to: null, replies: [10, 20, 31], delivered: null, items: [
      { key: "a", to: "ana@x.test", delivered: null },
      { key: "b", to: "ben@x.test", delivered: null },
      { key: "c", to: "cy@x.test", delivered: null },
      { key: "d", to: "nobody@else.test", delivered: null },
      { key: "e", to: "ana@x.test", delivered: { on: "2026-12-03T00:00:00Z" } },
    ] };
    // Ana got item e already, so a second item to her isn't a first touch any more.
    expect(firstTouchItems(shipped, [earlier as TouchCopy], signals, people)).toEqual(["d"]);
    expect(firstTouchItems({ ...shipped, items: shipped.items.slice(0, 4) }, [earlier as TouchCopy], signals, people)).toEqual(["a", "d"]);
    // A template that answers nobody isn't a reply: none of its items is a first touch.
    expect(firstTouchItems({ ...shipped, replies: [] }, [], signals, people)).toEqual([]);
  });
});

// ---- End to end, on a copy of the fixture ----

const EXAMPLE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
const P = "alpha";
let gtm: Gtm;
let dir: string;
const git = (...a: string[]) => execFileSync("git", ["-C", dir, ...a], { stdio: "ignore", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" } });
type Tool = { handler: (args: unknown) => Promise<{ structuredContent: Record<string, unknown> }> };
const tools = () => Object.keys((buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools);

beforeEach(async () => {
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
  dir = mkdtempSync(join(tmpdir(), "tract-draftfacts-"));
  cpSync(EXAMPLE, dir, { recursive: true });
  const f = join(dir, "strelva.tract");
  writeFileSync(f, readFileSync(f, "utf8").replace("product: strelva", `product: ${P}`));
  git("init", "-q");
  git("add", ".");
  git("commit", "-q", "-m", "First");
  await gtm.truth.register(dir);
});
afterEach(async () => {
  await gtm.close();
});

describe("a fact confirmed from the draft that uses it", () => {
  it("the draft is red only on the fact, ci names the command, and one yes turns it green", async () => {
    // A fact only the docs back: it waits for a person, unlike one the code backs.
    const f = await gtm.truth.addFact(P, "Owners act without an account", "DECISIONS.md#Owners take part without signing up");
    expect(f.status).toBe("unverified");
    await gtm.assets.save(P, "post-owners", { kind: "post", title: "", body: `Your clients approve changes by email. {${f.id}}.` });
    const a = (await gtm.assets.list(P)).find((x) => x.id === "post-owners") as Asset;
    const v = await gtm.assets.verdict(P, a);
    expect(v.blocking.map((c) => c.id)).toEqual(["claims_verified"]);
    const claims = (await gtm.truth.offer(P)).claims;
    expect(onlyUnconfirmed(v, claims)?.map((c) => c.id)).toEqual([f.id]);

    const c = await gtm.checks(P);
    expect(c.checks.find((x) => x.id === "copy-post-owners")?.detail).toContain(`cofork facts confirm ${f.id}`);
    // An agent sees the same red but has no tool that confirms (docs/adr/0001).
    expect(tools().filter((t) => /confirm|approve|send/.test(t))).toEqual([]);

    // The person says it's true: the same path the Inbox and the copy panel use.
    await gtm.confirmClaim(P, f.id);
    const after = await gtm.assets.verdict(P, a);
    expect(after.blocking).toEqual([]);
    expect(after.checks.find((x) => x.id === "claims_verified")).toMatchObject({ ok: true, value: "1 confirmed" });
    expect((await gtm.checks(P)).checks.some((x) => x.id === "copy-post-owners")).toBe(false);
  });

  it("names no command when something else is red too", async () => {
    const f = await gtm.truth.addFact(P, "Owners act without an account", "DECISIONS.md#Owners take part without signing up");
    await gtm.assets.save(P, "post-price", { kind: "post", title: "", body: `It costs $7 a month. {${f.id}}.` });
    const detail = (await gtm.checks(P)).checks.find((x) => x.id === "copy-post-price")?.detail ?? "";
    expect(detail).toContain("Numbers backed");
    expect(detail).not.toContain("cofork facts confirm");
  });
});

const daysAgo = (n: number) => localDay(Date.now() - n * 86_400_000);

describe("replies approved as a batch", () => {
  const say = async (kind: "community" | "inbound", name: string, email: string, n: number) =>
    (await gtm.signal.addSignal({ product: P, kind, title: `Asks about CSV (${n})`, evidence: `Can I get my reports out as a CSV file? (${n})`, sourceName: kind === "inbound" ? "Gmail" : "Reddit", themes: ["CSV"], observedAt: daysAgo(3), entity: { kind: "person", name, email } })).signal.id;

  it("people in a conversation go together after a sample; a first touch waits for its own yes; a failing one comes back on its own", async () => {
    const ana = await say("community", "Ana Ruiz", "ana@agency.test", 1);
    const ben = await say("inbound", "Ben Ode", "ben@agency.test", 2);
    const cy = await say("inbound", "Cy Vale", "cy@studio.test", 3);
    const dee = await say("community", "Dee Park", "dee@shop.test", 4);
    // Dee got a first reply already, and answered.
    await gtm.assets.suggest(P, "hello-dee", { kind: "post", replies: [dee], title: "", body: "You said you want your reports out as a CSV file. What do you export today?", why: "", by: "claude" });
    await gtm.assets.decide(P, "hello-dee", true);
    let hello = (await gtm.assets.list(P)).find((x) => x.id === "hello-dee") as Asset;
    await gtm.assets.approve(P, "hello-dee", hello.hash, undefined, hello.reads);
    await gtm.assets.deliver(P, "hello-dee", "copied");
    hello = (await gtm.assets.list(P)).find((x) => x.id === "hello-dee") as Asset;
    expect(hello.delivered).not.toBeNull();
    const dee2 = await say("community", "Dee Park", "dee@shop.test", 5);

    const reply = async (id: string, signal: number, body: string) => gtm.assets.suggest(P, id, { kind: "post", replies: [signal], title: "", body, why: "", by: "claude" }).then(() => gtm.assets.decide(P, id, true));
    await reply("re-ana", ana, "You said you want your reports out as a CSV file. What do you export today?");
    await reply("re-ben", ben, "You said you want your reports out as a CSV file. Which report do you need first?");
    await reply("re-cy", cy, "You said you want your reports out as a CSV file. It costs $7 a month, is that fine?");
    await reply("re-dee", dee2, "You said you want your reports out as a CSV file. Which report do you need first?");

    const b = await gtm.assets.replies(P);
    expect(b.ids.sort()).toEqual(["re-ben", "re-cy", "re-dee"]);
    expect(b.own).toEqual(["re-ana"]);
    const all = await gtm.assets.list(P);
    const hashes = Object.fromEntries(all.map((a) => [a.id, a.hash]));
    const reads = Object.fromEntries(all.map((a) => [a.id, a.reads]));

    // Skipping the sample, or a stale touches line, is refused.
    await expect(gtm.assets.approveReplies(P, { ids: b.ids, sample: [], touches: b.touches, hashes, reads })).rejects.toMatchObject({ code: "sample_unread" });
    await expect(gtm.assets.approveReplies(P, { ids: b.ids, sample: b.sample, touches: "This approves 1 reply", hashes, reads })).rejects.toMatchObject({ code: "changed" });

    // Words that read differently from what the person saw (a named value changed since) come back on their own.
    const stale = await gtm.assets.approveReplies(P, { ids: b.ids, sample: b.sample, touches: b.touches, hashes, reads: Object.fromEntries(b.ids.map((id) => [id, "0000000000000000"])) });
    expect(stale.approved).toEqual([]);
    expect(stale.held.find((h) => h.id === "re-ben")?.why).toEqual(["The words changed since you read them"]);
    const r = await gtm.assets.approveReplies(P, { ids: b.ids, sample: b.sample, touches: b.touches, hashes, reads });
    expect(r.approved.sort()).toEqual(["re-ben", "re-dee"]);
    expect(r.held).toEqual([{ id: "re-cy", why: [expect.stringContaining("Numbers backed")] }]);
    const now = await gtm.assets.list(P);
    const state = (id: string) => Boolean(now.find((a) => a.id === id)?.approved);
    expect([state("re-ben"), state("re-dee"), state("re-cy"), state("re-ana")]).toEqual([true, true, false, false]);
    // The first touch and the one that came back still wait, each on its own.
    expect((await gtm.assets.replies(P)).ids).toEqual(["re-cy"]);
    expect((await gtm.assets.replies(P)).own).toEqual(["re-ana"]);
    // Approved is not sent: Cofork never sends. Each is delivered by the person.
    expect(now.find((a) => a.id === "re-ben")?.delivered).toBeNull();
  });

  it("an 'it shipped' template leaves out first touches, and each gets its own yes", async () => {
    const ana = await say("community", "Ana Ruiz", "ana@agency.test", 1);
    const ben = await say("inbound", "Ben Ode", "ben@agency.test", 2);
    await gtm.assets.suggest(P, "asked-csv", {
      kind: "email",
      replies: [ana, ben],
      items: [
        { to: "ana@agency.test", with: { name: "Ana" } },
        { to: "ben@agency.test", with: { name: "Ben" } },
      ],
      title: "CSV export is here",
      body: "Hi {item.name}, you asked for a way to get reports out as CSV. It's in now.",
      why: "",
      by: "claude",
    });
    await gtm.assets.decide(P, "asked-csv", true);
    const a = (await gtm.assets.list(P)).find((x) => x.id === "asked-csv") as Asset;
    const [toAna, toBen] = a.items;
    expect((await gtm.assets.replies(P)).items).toEqual({ "asked-csv": [toAna?.key] });
    if (!a.template) throw new Error("not a template");
    const r = await gtm.assets.approveTemplate(P, "asked-csv", { hash: a.hash, sample: a.template.sample, touches: a.template.touches });
    expect(r.approved).toEqual([toBen?.key]);
    expect(r.held).toEqual([{ key: toAna?.key, why: [OWN_YES] }]);

    // Ana's has its own yes, after reading it.
    const one = await gtm.assets.approveItem(P, "asked-csv", toAna?.key ?? "", toAna?.hash ?? "");
    expect(one.items.map((i) => i.state)).toEqual(["approved", "approved"]);
    // Approving the template again keeps her yes.
    const again = (await gtm.assets.list(P)).find((x) => x.id === "asked-csv") as Asset;
    if (!again.template) throw new Error("not a template");
    const r2 = await gtm.assets.approveTemplate(P, "asked-csv", { hash: again.hash, sample: again.template.sample, touches: again.template.touches });
    expect(r2.held).toEqual([]);
  });

  it("a template where every item is a first touch is approved one item at a time", async () => {
    const ana = await say("community", "Ana Ruiz", "ana@agency.test", 1);
    await gtm.assets.suggest(P, "asked-solo", { kind: "email", replies: [ana], items: [{ to: "ana@agency.test", with: { name: "Ana" } }], title: "CSV export is here", body: "Hi {item.name}, you asked for a way to get reports out as CSV. It's in now.", why: "", by: "claude" });
    await gtm.assets.decide(P, "asked-solo", true);
    const a = (await gtm.assets.list(P)).find((x) => x.id === "asked-solo") as Asset;
    if (!a.template) throw new Error("not a template");
    await expect(gtm.assets.approveTemplate(P, "asked-solo", { hash: a.hash, sample: a.template.sample, touches: a.template.touches })).rejects.toMatchObject({ code: "all_held" });
    await expect(gtm.assets.approveItem(P, "asked-solo", a.items[0]?.key ?? "", "0000000000000000")).rejects.toMatchObject({ code: "changed" });
    const done = await gtm.assets.approveItem(P, "asked-solo", a.items[0]?.key ?? "", a.items[0]?.hash ?? "");
    expect(done.items[0]?.state).toBe("approved");
    // Sent on its own, by the person.
    const sent = await gtm.assets.deliver(P, "asked-solo", "copied", a.items[0]?.key);
    expect(sent.items[0]?.state).toBe("sent");
  });
});
