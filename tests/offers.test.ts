// Step 8: an offer per GTM, named values in copy, a template approved once after its sample, and
// publishing as a pull request through the person's own gh.

import { markFromBefore } from "../src/truth/yeses.ts";
import { execFileSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { buildServer } from "../src/mcp/server.ts";
import { memoryStore } from "../src/shared/store.ts";
import { parse, stringify } from "yaml";
import { assetHash } from "../src/truth/assets.ts";
import { readDoc } from "../src/truth/files.ts";
import { lookWithGh, watchPullRequests, type PullRequestState } from "../src/truth/pullrequest.ts";

const FIXTURE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
const P = "strelva";

type Tool = { handler: (args: unknown) => Promise<{ content: { text: string }[] }> };
const tools = (g: Gtm) => (buildServer(g) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;

let gtm: Gtm;
let dir: string;
const file = () => join(dir, "strelva.tract");
const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "tract-offers-"));
  cpSync(FIXTURE, dir, { recursive: true });
  gtm = await createGtm(await memoryStore());
  await gtm.truth.register(dir);
});
afterEach(async () => {
  await gtm.close();
});

const failing = async (id: string) => {
  const a = (await gtm.assets.list(P)).find((x) => x.id === id);
  if (!a) throw new Error(`no ${id}`);
  return (await gtm.assets.verdict(P, a)).checks.filter((c) => !c.ok);
};

// A second GTM, "Solo developers", that sells to freelancers at its own price.
const soloGtm = async (): Promise<string> => {
  const id = await gtm.truth.addPage(P, "Solo developers", false);
  await gtm.truth.setGtmOffer(P, id, { message: "Ship client changes safely on your own.", price: "$49 a month", audiences: ["freelancer"] });
  return id;
};

describe("an offer per GTM", () => {
  it("leaves an older file as it was: no price and no GTM offers appear", async () => {
    const before = readFileSync(file(), "utf8");
    const pages = await gtm.truth.pages(P);
    expect(pages.pages[0]?.offer.own).toEqual([]);
    expect(readFileSync(file(), "utf8")).not.toMatch(/^price:|\n\s+offer:\n/m);
    expect((await gtm.truth.offer(P)).price).toBe("");
    // Reading changed nothing a person says.
    expect(before.includes("promise:")).toBe(true);
  });

  it("lets each GTM set its own promise, price and groups, leaving the product's alone", async () => {
    const base = await gtm.truth.offer(P);
    const id = await soloGtm();
    const o = await gtm.truth.offer(P);
    expect(o.primaryPromise).toBe(base.primaryPromise);
    const solo = o.gtms.find((g) => g.id === id);
    expect(solo).toMatchObject({ promise: "Ship client changes safely on your own.", price: "$49 a month", audiences: [{ id: "freelancer" }], own: ["promise", "audiences", "price"] });
    // The offer line it didn't set is the product's.
    expect(solo?.offer).toBe(base.offer);
    expect(o.gtms.find((g) => g.id === "main")?.own).toEqual([]);
    // It's written on the GTM's own entry, open or not.
    await gtm.truth.openPage(P, "main");
    expect(readDoc(file()).pages.find((p) => p.id === id)?.offer).toEqual({ promise: "Ship client changes safely on your own.", audiences: ["freelancer"], price: "$49 a month" });
    // Compare shows each GTM's offer.
    const listed = (await gtm.truth.pages(P)).pages;
    expect(listed.find((p) => p.id === id)?.offer).toMatchObject({ price: "$49 a month", own: ["promise", "audiences", "price"] });
    // An empty value takes it back to the product's.
    await gtm.truth.setGtmOffer(P, id, { price: "" });
    expect((await gtm.truth.offer(P)).gtms.find((g) => g.id === id)?.own).toEqual(["promise", "audiences"]);
  });

  it("refuses a group of buyers that isn't there", async () => {
    const id = await gtm.truth.addPage(P, "Nobody", false);
    await expect(gtm.truth.setGtmOffer(P, id, { audiences: ["landlords"] })).rejects.toThrow(/No group of buyers called "landlords"/);
  });

  it("forks a GTM with its own offer, through the app and through fork_gtm", async () => {
    await soloGtm();
    const copy = await gtm.truth.addPage(P, "Solo, take two", true);
    expect((await gtm.truth.offer(P)).gtms.find((g) => g.id === copy)).toMatchObject({ price: "$49 a month", own: ["promise", "audiences", "price"] });
    const t = tools(gtm);
    const r = await t.fork_gtm?.handler({ product: P, name: "Solo, take three", agent: "claude" });
    const id = JSON.parse(r?.content[0]?.text ?? "{}").page as string;
    expect((await gtm.truth.offer(P)).gtms.find((g) => g.id === id)?.price).toBe("$49 a month");
  });

  it("checks copy against its own GTM's offer: a price only that GTM charges is backed only there", async () => {
    await gtm.assets.save(P, "main-post", { kind: "post", body: "Agencies, it's $49 a month to try it." });
    const id = await soloGtm();
    await gtm.assets.save(P, "solo-post", { kind: "post", body: "Agencies, it's $49 a month to try it." });
    expect((await gtm.assets.list(P)).find((a) => a.id === "solo-post")?.gtm).toBe(id);
    expect((await failing("main-post")).map((c) => c.id)).toContain("claims_backed");
    expect((await failing("solo-post")).map((c) => c.id)).not.toContain("claims_backed");
  });

  it("applies a GTM's audience rule only on that GTM", async () => {
    await gtm.truth.commitRule(P, { scope: "audience:freelancer", kind: "avoid", value: "cheap" });
    await gtm.assets.save(P, "main-post", { kind: "post", body: "A cheap way to let owners say yes." });
    await soloGtm();
    await gtm.assets.save(P, "solo-post", { kind: "post", body: "A cheap way to let owners say yes." });
    const rule = (checks: { id: string; label: string }[]) => checks.filter((c) => /cheap/i.test(c.label) || c.id.startsWith("rule"));
    expect(rule(await failing("main-post"))).toEqual([]);
    expect(rule(await failing("solo-post")).length).toBeGreaterThan(0);
  });

  it("lets an agent propose a GTM's own offer, which a person accepts", async () => {
    const id = await gtm.truth.addPage(P, "Solo developers", false);
    const t = tools(gtm);
    const r = await t.propose_offer_change?.handler({ product: P, gtm: id, price: "$39 a month", audiences: ["freelancer"], rationale: "Freelancers balk at agency pricing.", agent: "claude" });
    const p = JSON.parse(r?.content[0]?.text ?? "{}") as { id: number };
    expect((await gtm.truth.offer(P)).gtms.find((g) => g.id === id)?.price).toBe("");
    await gtm.truth.decide(p.id, "accepted");
    expect((await gtm.truth.offer(P)).gtms.find((g) => g.id === id)).toMatchObject({ price: "$39 a month", own: ["audiences", "price"] });
    await expect(t.propose_offer_change?.handler({ product: P, gtm: "nope", price: "$1", rationale: "x" })).rejects.toThrow(/No GTM "nope"/);
  });
});

describe("named values", () => {
  it("keeps references in the file and fills them in when the words are read", async () => {
    const id = await soloGtm();
    await gtm.assets.save(P, "hero", { kind: "hero", title: "Start for {price}", body: "{promise} Nothing goes live without the owner's yes. {approval}" });
    const a = (await gtm.assets.list(P)).find((x) => x.id === "hero");
    expect(readDoc(file()).assets.hero?.title).toBe("Start for {price}");
    expect(a?.shown.title).toBe("Start for $49 a month");
    expect(a?.shown.body).toContain("Ship client changes safely on your own.");
    expect(a?.values.map((v) => v.id)).toEqual(["price", "promise", "approval"]);
    // Another GTM's price by name.
    await gtm.assets.save(P, "hero", { title: `Or {price.${id}}` });
    expect((await gtm.assets.list(P)).find((x) => x.id === "hero")?.shown.title).toBe("Or $49 a month");
  });

  it("re-renders copy when a price changes and asks for a fresh look at approved copy", async () => {
    const id = await soloGtm();
    await gtm.assets.save(P, "pricing", { kind: "pricing", title: "Pricing", body: "One plan: {price}. Cancel any time.", file: "content/pricing.md" });
    let a = (await gtm.assets.list(P)).find((x) => x.id === "pricing");
    if (!a) throw new Error("no pricing");
    a = await gtm.assets.approve(P, "pricing", a.hash, "short on purpose", a.reads);
    expect(a.approved).not.toBeNull();
    await gtm.truth.setGtmOffer(P, id, { price: "$59 a month" });
    a = (await gtm.assets.list(P)).find((x) => x.id === "pricing");
    expect(a?.shown.body).toBe("One plan: $59 a month. Cancel any time.");
    expect(a?.approved).toBeNull();
    expect(a?.lapsed).toEqual([{ id: "price", was: "$49 a month", now: "$59 a month" }]);
    await expect(gtm.assets.publish(P, "pricing")).rejects.toThrow(/A value in it changed since you approved it/);
    // Words read before the change can't be approved after it.
    await expect(gtm.assets.approve(P, "pricing", a?.hash ?? "", "x", "0000000000000000")).rejects.toThrow(/changed since you read them/);
    expect((await gtm.assets.approve(P, "pricing", a?.hash ?? "", "short on purpose", a?.reads)).approved).not.toBeNull();
    expect((await gtm.assets.publish(P, "pricing")).published?.file).toBe("content/pricing.md");
    expect(readFileSync(join(dir, "content/pricing.md"), "utf8")).toContain("One plan: $59 a month.");
    // A change after publishing shows on the copy: what's out no longer reads as it does now.
    await gtm.truth.setGtmOffer(P, id, { price: "$69 a month" });
    a = (await gtm.assets.list(P)).find((x) => x.id === "pricing");
    expect(a?.published?.reads).not.toBe(a?.reads);
  });

  it("suggest_asset keeps references instead of rendering them", async () => {
    await soloGtm();
    const t = tools(gtm);
    await t.suggest_asset?.handler({ product: P, asset_id: "launch", kind: "post", title: "", body: "Now {price} for solo developers.", why: "Names the price by reference.", agent: "claude" });
    const stored = readDoc(file()).assets.launch;
    expect(stored?.suggested?.body).toBe("Now {price} for solo developers.");
  });

  it("says why each name isn't filled in: a fact still waiting, a price still waiting, no such fact", async () => {
    const t = tools(gtm);
    await t.propose_claim_change?.handler({ product: P, claim: "fast-yes", kind: "fact", text: "Nothing goes live without the owner's yes", proof: "DECISIONS.md#Nothing goes live without it", rationale: "From the decisions.", agent: "claude" });
    await t.propose_offer_change?.handler({ product: P, price: "$59 a month", rationale: "One plan.", agent: "claude" });
    const err = await t.suggest_asset?.handler({ product: P, asset_id: "hero-2", kind: "post", title: "", body: "{fast-yes}. {price}. {nope}.", why: "x", agent: "claude" }).catch((e: Error) => e.message);
    expect(err).toMatch(/\{fast-yes\} is a fact waiting on the person \(#\d+\)/);
    expect(err).toMatch(/\{price\} is empty until the person accepts the offer change waiting on them \(#\d+\)/);
    expect(err).toMatch(/\{nope\} isn't a fact id/);
  });

  it("checks new copy by its suggestion alone, not by the empty words it has until the person accepts", async () => {
    const t = tools(gtm);
    await t.suggest_asset?.handler({ product: P, asset_id: "note", kind: "email", title: "The owner's yes", body: "Nothing goes live without the owner's yes.", why: "x", agent: "claude" });
    // The empty words it holds would fail on their own (no subject, no length).
    expect((await failing("note")).some((c) => c.hard)).toBe(true);
    expect((await gtm.checks(P)).checks.find((c) => c.asset === "note")?.detail ?? "").not.toMatch(/: 0/);
    const listed = JSON.parse((await t.get_assets?.handler({ product: P }))?.content[0]?.text ?? "[]") as { id: string; failing: string[] }[];
    expect(listed.find((a) => a.id === "note")?.failing.filter((f) => !f.startsWith("Suggested words, "))).toEqual([]);
  });

  it("refuses a template whose item leaves one of its names empty, naming the item", async () => {
    const t = tools(gtm);
    const items = [
      { key: "dana", to: "a@example.org", with: { name: "Dana", school: "Maple East" } },
      { key: "lou", to: "b@example.org", with: { name: "Lou" } },
    ];
    await expect(t.suggest_asset?.handler({ product: P, asset_id: "batch", kind: "email", title: "Texts for {item.school}", body: "Hi {item.name}, at {item.school} nothing goes live without the owner's yes.", items, why: "x", agent: "claude" })).rejects.toThrow(/item lou has nothing for \{item\.school\}/);
  });

  it("flags a value that names nothing", async () => {
    await gtm.assets.save(P, "post", { kind: "post", body: "Only {price.nowhere}." });
    expect((await failing("post")).find((c) => c.id === "claims_filled")?.value).toContain("{price.nowhere}");
  });
});

describe("a template approved once after a sample", () => {
  const items = [
    { to: "ana@agency.test", with: { name: "Ana" } },
    { to: "ben@agency.test", with: { name: "Ben" } },
    { to: "cy@agency.test", with: { name: "Cy, who saves 40 hours" } },
    { to: "dee@agency.test", with: { name: "Dee" } },
    { to: "not-an-address", with: { name: "Eve" } },
  ];
  const start = async () => {
    await gtm.assets.save(P, "invite", { kind: "email", title: "A yes for {item.name}", body: "Hi {item.name}, nothing goes live without the owner's yes. Want to try it on one client site?" });
    return gtm.assets.save(P, "invite", { items: items.slice(0, 4).concat({ to: "eve@agency.test", with: { name: "Eve" } }) });
  };

  it("refuses an address that isn't one", async () => {
    await gtm.assets.save(P, "invite", { kind: "email", title: "Hi", body: "Hi {item.name}." });
    await expect(gtm.assets.save(P, "invite", { items })).rejects.toThrow(/isn't an email address/);
  });

  it("shows a sample first, checks every item, and returns the ones that fail on their own", async () => {
    const a = await start();
    expect(a.items).toHaveLength(5);
    // Keys say nothing about who an item goes to.
    const [ana, ben, cy, dee, eve] = a.items.map((i) => i.key);
    expect(a.items.every((i) => /^to-[0-9a-f]{10}$/.test(i.key))).toBe(true);
    expect(a.template?.sample).toEqual([ana, cy, eve]);
    expect(a.template?.touches).toBe("This approves 5 emails to 5 people, each sent from your own account. Sends can't be undone.");
    expect(a.items[0]?.title).toBe("A yes for Ana");
    // The per-piece yes doesn't apply to a template.
    await expect(gtm.assets.approve(P, "invite", a.hash)).rejects.toThrow(/template/);
    // Without the sample it was shown, or what it touches, there's no yes.
    await expect(gtm.assets.approveTemplate(P, "invite", { hash: a.hash, sample: [], touches: a.template?.touches ?? "" })).rejects.toThrow(/Read the sample first/);
    await expect(gtm.assets.approveTemplate(P, "invite", { hash: a.hash, sample: a.template?.sample ?? [], touches: "ok" })).rejects.toThrow(/touches changed/);
    const r = await gtm.assets.approveTemplate(P, "invite", { hash: a.hash, sample: a.template?.sample ?? [], touches: a.template?.touches ?? "" });
    // Cy's line carries a number nothing backs: Cy comes back on its own, the rest are approved.
    expect(r.approved).toEqual([ana, ben, dee, eve]);
    expect(r.held.map((h) => h.key)).toEqual([cy]);
    expect(r.held[0]?.why.join(" ")).toMatch(/Numbers backed/);
    expect(r.asset.items.map((i) => i.state)).toEqual(["approved", "approved", "held", "approved", "approved"]);
    // A held item can't be sent; an approved one can, on its own.
    await expect(gtm.assets.deliver(P, "invite", "copied", cy as string)).rejects.toThrow(/held back/);
    const sent = await gtm.assets.deliver(P, "invite", "copied", ana as string);
    expect(sent.items[0]?.state).toBe("sent");
    // Changing an item's words takes its yes back, and only its.
    const again = await gtm.assets.save(P, "invite", { items: [items[0], { to: "ben@agency.test", with: { name: "Benjamin" } }, items[2], items[3], { to: "eve@agency.test", with: { name: "Eve" } }].map((i) => ({ ...i })) });
    expect(again.items.map((i) => i.state)).toEqual(["sent", "waiting", "held", "approved", "approved"]);
  });

  it("keeps every recipient and fill-in out of the .tract file, in the store instead", async () => {
    const a = await start();
    await gtm.assets.approveTemplate(P, "invite", { hash: a.hash, sample: a.template?.sample ?? [], touches: a.template?.touches ?? "" });
    await gtm.assets.deliver(P, "invite", "copied", a.items[0]?.key as string);
    await gtm.assets.save(P, "intro", { kind: "email", title: "Hello", body: "Nothing goes live without the owner's yes.", to: "zed@client.test" });
    const intro = (await gtm.assets.list(P)).find((x) => x.id === "intro");
    await gtm.assets.approve(P, "intro", intro?.hash as string);
    await gtm.assets.suggest(P, "reply", { kind: "email", to: "yan@client.test", items: [{ to: "xi@client.test", with: { name: "Xi" } }], title: "Re", body: "Hi {item.name}, thanks.", why: "a reply", by: "claude" });
    const text = readFileSync(file(), "utf8");
    expect(text).not.toMatch(/@/);
    for (const word of ["agency\\.test", "client\\.test", "Ana", "Ben", "Benjamin", "Cy", "Dee", "Eve", "Xi", "zed", "yan"]) expect(text, word).not.toMatch(new RegExp(`\\b${word}\\b`));
    // The words keep their placeholders, and the approval its counts.
    expect(text).toContain("{item.name}");
    expect(readDoc(file()).assets.invite?.approved?.template?.count).toEqual({ approved: 4, held: 1 });
    // Everything still reads back whole, from the store.
    const all = await gtm.assets.list(P);
    expect(all.find((x) => x.id === "intro")).toMatchObject({ to: "zed@client.test", approved: { hash: intro?.hash } });
    const invite = all.find((x) => x.id === "invite");
    expect(invite?.items.map((i) => [i.to, i.with.name, i.state])).toEqual([
      ["ana@agency.test", "Ana", "sent"],
      ["ben@agency.test", "Ben", "approved"],
      ["cy@agency.test", "Cy, who saves 40 hours", "held"],
      ["dee@agency.test", "Dee", "approved"],
      ["eve@agency.test", "Eve", "approved"],
    ]);
    expect(all.find((x) => x.id === "reply")).toMatchObject({ to: "yan@client.test", items: [{ to: "xi@client.test", with: { name: "Xi" } }] });
    // The approval still binds the recipient: the same words to someone else need a new yes.
    const moved = await gtm.assets.save(P, "intro", { to: "other@client.test" });
    expect(moved.approved).toBeNull();
  });

  it("moves people an older file holds into the store, losing none, and takes them out of the file", async () => {
    // A file written before: an email's recipient, and a template with items keyed by address, one sent,
    // its approval covering one and holding one back.
    await gtm.assets.save(P, "invite", { kind: "email", title: "A yes for {item.name}", body: "Hi {item.name}, nothing goes live without the owner's yes." });
    await gtm.assets.save(P, "intro", { kind: "email", title: "Hello", body: "Nothing goes live without the owner's yes." });
    const now = await gtm.assets.list(P);
    const hashOf = (title: string, body: string, to: string) => assetHash(title, body, to);
    const invite = now.find((x) => x.id === "invite");
    const sentHash = hashOf("A yes for Ana", "Hi Ana, nothing goes live without the owner's yes.", "ana@agency.test");
    const benHash = hashOf("A yes for Ben", "Hi Ben, nothing goes live without the owner's yes.", "ben@agency.test");
    const introHash = hashOf("Hello", "Nothing goes live without the owner's yes.", "zed@client.test");
    const raw = parse(readFileSync(file(), "utf8")) as { assets: Record<string, Record<string, unknown>> };
    raw.assets.intro = { ...raw.assets.intro, to: "zed@client.test", approved: { hash: introHash, on: "2026-12-01T00:00:00.000Z" } };
    raw.assets.invite = {
      ...raw.assets.invite,
      items: [
        { key: "ana-agency-test", to: "ana@agency.test", with: { name: "Ana" }, delivered: { via: "copied", on: "2026-12-02T00:00:00.000Z", hash: sentHash } },
        { key: "ben-agency-test", to: "ben@agency.test", with: { name: "Ben" } },
        { key: "cy-agency-test", to: "cy@agency.test", with: { name: "Cy" } },
        { key: "vip", with: { name: "Dee" } },
      ],
      approved: { hash: invite?.hash, on: "2026-12-01T00:00:00.000Z", template: { sample: ["ana-agency-test", "ben-agency-test", "vip"], touches: "old", items: { "ben-agency-test": benHash }, held: { "cy-agency-test": ["Numbers backed (40)"] } } },
    };
    writeFileSync(file(), stringify(raw));
    // A store from before approvals were recorded (src/truth/yeses.ts): the file's approvals are kept once.
    await markFromBefore(gtm.store, P);
    // A write that isn't about copy leaves them where they are: nothing is dropped before it's moved.
    await gtm.truth.setGtmOffer(P, "main", { price: "$59 a month" });
    expect(readFileSync(file(), "utf8")).toContain("ana@agency.test");
    const all = await gtm.assets.list(P);
    const text = readFileSync(file(), "utf8");
    expect(text).not.toMatch(/@|agency\.test|agency-test|Ana|Dee/);
    const moved = all.find((x) => x.id === "invite");
    expect(moved?.items.map((i) => [i.to, i.with.name, i.state, i.delivered?.hash ?? null])).toEqual([
      ["ana@agency.test", "Ana", "sent", sentHash],
      ["ben@agency.test", "Ben", "approved", null],
      ["cy@agency.test", "Cy", "held", null],
      [null, "Dee", "waiting", null],
    ]);
    expect(moved?.items[2]?.why).toEqual(["Numbers backed (40)"]);
    // Keys that spelled an address are renamed, the sample with them; a key of its own stays.
    const keys = moved?.items.map((i) => i.key) ?? [];
    expect(keys[3]).toBe("vip");
    expect(keys.slice(0, 3).every((k) => /^to-[0-9a-f]{10}$/.test(k))).toBe(true);
    expect(readDoc(file()).assets.invite?.approved?.template).toEqual({ sample: [keys[0], keys[1], "vip"], touches: "old", count: { approved: 1, held: 1 } });
    // The email keeps its recipient and its approval, which still binds that recipient.
    expect(all.find((x) => x.id === "intro")).toMatchObject({ to: "zed@client.test", approved: { hash: introHash } });
    // Reading again moves nothing twice.
    expect(await gtm.assets.list(P)).toEqual(all);
  });

  it("can't be approved by any agent tool", () => {
    const names = Object.keys(tools(gtm));
    expect(names.some((x) => /approve|template|merge|pull/.test(x))).toBe(false);
  });
});

describe("publishing as a pull request", () => {
  // A repo with an origin whose default branch is main, and a fake gh that writes down what it was asked.
  const setup = (gh: "ok" | "none" | "signed-out" = "ok") => {
    const origin = mkdtempSync(join(tmpdir(), "tract-origin-"));
    git(origin, "init", "-q", "--bare", "-b", "main");
    git(dir, "init", "-q", "-b", "main");
    git(dir, "config", "user.name", "Test");
    git(dir, "config", "user.email", "test@example.test");
    git(dir, "add", "-A");
    git(dir, "commit", "-q", "-m", "start");
    git(dir, "remote", "add", "origin", origin);
    git(dir, "push", "-q", "origin", "main");
    // The person is on a branch of their own, with work in progress.
    git(dir, "checkout", "-q", "-b", "my-work");
    writeFileSync(join(dir, "notes.txt"), "mine\n");
    const bin = mkdtempSync(join(tmpdir(), "tract-gh-"));
    const log = join(bin, "log");
    const script = join(bin, "gh");
    writeFileSync(
      script,
      gh === "none"
        ? ""
        : `#!/bin/sh\necho "$@" >> "${log}"\ncase "$1" in\n  --version) echo "gh version 2.0" ;;\n  auth) ${gh === "signed-out" ? 'echo "not logged in" >&2; exit 1' : 'echo "Logged in"'} ;;\n  pr) echo "https://github.com/example/strelva/pull/7" ;;\n  *) echo "unexpected: $@" >&2; exit 1 ;;\nesac\n`,
    );
    if (gh !== "none") chmodSync(script, 0o755);
    process.env.TRACT_GH = gh === "none" ? join(bin, "missing-gh") : script;
    return { origin, log };
  };
  afterEach(() => {
    delete process.env.TRACT_GH;
  });

  it("writes the file on a new branch and opens a pull request, never touching the default branch", async () => {
    const { origin, log } = setup();
    const mainBefore = git(origin, "rev-parse", "refs/heads/main");
    await gtm.assets.save(P, "hero", { kind: "hero", title: "Your agent builds it", body: "Nothing goes live without the owner's yes. {approval}", file: "content/hero.md" });
    const a = await gtm.assets.publishPullRequest(P, "hero");
    expect(a.pr).toMatchObject({ url: "https://github.com/example/strelva/pull/7", base: "main", file: "content/hero.md" });
    expect(a.pr?.branch).toMatch(/^tract\/hero-[0-9a-f]{7}$/);
    // Origin's main is exactly where it was; the new branch holds the file as it reads.
    expect(git(origin, "rev-parse", "refs/heads/main")).toBe(mainBefore);
    const onBranch = git(origin, "show", `${a.pr?.branch}:content/hero.md`);
    expect(onBranch).toContain("# Your agent builds it");
    expect(onBranch).toContain("Nothing goes live without the owner's yes.");
    expect(onBranch).not.toContain("{approval}");
    // The person's checkout is untouched: same branch, their file still there, no hero file written, no worktree left.
    expect(git(dir, "rev-parse", "--abbrev-ref", "HEAD")).toBe("my-work");
    expect(readFileSync(join(dir, "notes.txt"), "utf8")).toBe("mine\n");
    expect(existsSync(join(dir, "content/hero.md"))).toBe(false);
    expect(git(dir, "worktree", "list").split("\n")).toHaveLength(1);
    expect(git(dir, "branch", "--list", "tract/*")).toBe("");
    // gh was asked to open one pull request against main from Tract's branch, and nothing else.
    const asked = readFileSync(log, "utf8").trim().split("\n");
    expect(asked.filter((l) => l.startsWith("pr "))).toHaveLength(1);
    expect(asked.find((l) => l.startsWith("pr "))).toMatch(new RegExp(`^pr create --head ${a.pr?.branch} --base main `));
    expect(asked.some((l) => /^(pr merge|pr review|api)\b/.test(l))).toBe(false);
    // The same words twice is the same pull request.
    await expect(gtm.assets.publishPullRequest(P, "hero")).rejects.toThrow(/already a pull request/);
  });

  // Something shipped after Tract started following (the "start" commit added the .tract file, so it isn't news).
  const shipOne = () => {
    writeFileSync(join(dir, "approve.ts"), "export const BY_EMAIL = true;\n");
    git(dir, "add", "approve.ts");
    git(dir, "commit", "-q", "-m", "Owners approve by email", "--", "approve.ts");
  };

  it("learns the pull request merged and counts the copy published, so the decision doesn't come back", async () => {
    setup();
    shipOne();
    // gh, as the person's: open, then merged a minute from now.
    let now: PullRequestState | null = { state: "open", at: null };
    const asked: string[] = [];
    await gtm.close();
    gtm = await createGtm(await memoryStore(), undefined, {
      pullRequests: (url) => {
        asked.push(url);
        return Promise.resolve(now);
      },
    });
    await gtm.truth.register(dir);
    const ship = async () => (await gtm.waiting(P)).some((i) => i.kind === "ship");
    expect(await ship()).toBe(true);
    await gtm.assets.save(P, "changelog", { kind: "changelog", title: "What's new", body: "Owners approve by email now.", file: "CHANGELOG.md" });
    const opened = await gtm.assets.publishPullRequest(P, "changelog");
    expect(opened.pr?.state).toBeUndefined();
    // Still open: nothing changes, and it's still waiting on the merge.
    expect((await gtm.assets.list(P)).find((a) => a.id === "changelog")).toMatchObject({ published: null, pr: { url: opened.pr?.url } });
    expect(await ship()).toBe(true);
    const merged = new Date(Date.now() + 60_000).toISOString();
    now = { state: "merged", at: merged };
    const after = (await gtm.assets.list(P)).find((a) => a.id === "changelog");
    expect(after?.pr).toMatchObject({ state: "merged", ended: merged });
    expect(after?.published).toMatchObject({ on: merged, file: "CHANGELOG.md", hash: after?.hash, reads: after?.reads });
    expect(readDoc(file()).assets.changelog?.pr?.state).toBe("merged");
    expect(await ship()).toBe(false);
    // Once it merged it's never asked about again, and the same words can't be opened twice.
    const before = asked.length;
    await gtm.assets.list(P);
    expect(asked.length).toBe(before);
    await expect(gtm.assets.publishPullRequest(P, "changelog")).rejects.toThrow(/already merged/);
  });

  it("says when a pull request was closed without merging, and lets a new one open", async () => {
    setup();
    shipOne();
    let now: PullRequestState | null = null; // gh can't say: nothing changes
    await gtm.close();
    gtm = await createGtm(await memoryStore(), undefined, { pullRequests: () => Promise.resolve(now) });
    await gtm.truth.register(dir);
    await gtm.assets.save(P, "changelog", { kind: "changelog", title: "What's new", body: "Owners approve by email now.", file: "CHANGELOG.md" });
    await gtm.assets.publishPullRequest(P, "changelog");
    expect((await gtm.assets.list(P)).find((a) => a.id === "changelog")?.pr?.state).toBeUndefined();
    now = { state: "closed", at: "2026-12-06T10:00:00Z" };
    const closed = (await gtm.assets.list(P)).find((a) => a.id === "changelog");
    expect(closed).toMatchObject({ published: null, pr: { state: "closed", ended: "2026-12-06T10:00:00Z" } });
    expect((await gtm.waiting(P)).some((i) => i.kind === "ship")).toBe(true);
    const again = await gtm.assets.publishPullRequest(P, "changelog");
    expect(again.pr?.state).toBeUndefined();
  });

  it("asks the person's gh, read-only, at most once every few minutes per pull request", async () => {
    const bin = mkdtempSync(join(tmpdir(), "tract-gh-view-"));
    const log = join(bin, "log");
    const script = join(bin, "gh");
    writeFileSync(script, `#!/bin/sh\necho "$@" >> "${log}"\necho '{"state":"MERGED","mergedAt":"2026-12-05T09:00:00Z","closedAt":"2026-12-05T09:00:00Z"}'\n`);
    chmodSync(script, 0o755);
    process.env.TRACT_GH = script;
    const url = "https://github.com/example/strelva/pull/7";
    expect(await lookWithGh(url, dir)).toEqual({ state: "merged", at: "2026-12-05T09:00:00Z" });
    expect(readFileSync(log, "utf8").trim()).toBe(`pr view ${url} --json state,mergedAt,closedAt`);
    const look = watchPullRequests(lookWithGh, 60_000);
    await look(url, dir);
    await look(url, dir);
    expect(readFileSync(log, "utf8").trim().split("\n")).toHaveLength(2);
    // No gh, or gh that says something else: it can't tell, and says nothing.
    process.env.TRACT_GH = join(bin, "missing-gh");
    expect(await lookWithGh(url, dir)).toBeNull();
  });

  it("says what's missing when gh isn't there or isn't signed in", async () => {
    setup("none");
    await gtm.assets.save(P, "hero", { kind: "hero", title: "Hi", body: "Nothing goes live without the owner's yes.", file: "content/hero.md" });
    await expect(gtm.assets.publishPullRequest(P, "hero")).rejects.toThrow(/gh tool isn't installed/);
  });

  it("says when gh isn't signed in", async () => {
    setup("signed-out");
    await gtm.assets.save(P, "hero", { kind: "hero", title: "Hi", body: "Nothing goes live without the owner's yes.", file: "content/hero.md" });
    await expect(gtm.assets.publishPullRequest(P, "hero")).rejects.toThrow(/isn't signed in/);
  });

  it("won't open one on a fact the code doesn't back", async () => {
    setup();
    await gtm.assets.save(P, "hero", { kind: "hero", title: "Hi", body: "Saves agencies 40 hours a month.", file: "content/hero.md" });
    await expect(gtm.assets.publishPullRequest(P, "hero")).rejects.toThrow(/Fix these first/);
  });
});
