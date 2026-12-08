// The product seam (docs/adr/0023): copy read inside the product (the onboarding frame) and about it (an
// assistant's answer), and the activation events the product's own code sends, as proof.

import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { countedFit, resolveCards } from "../src/core/cards.ts";
import { CHANNEL_DEFS } from "../src/core/channels.ts";
import { FRAME_SPECS, FRAMES, INDEX } from "../src/core/distribution.ts";
import { activationPromise, boardChecks, type FlagInput } from "../src/core/flagchecks.ts";
import type { GtmOffer } from "../src/core/offers.ts";
import { proofPage } from "../src/core/proof.ts";
import type { Anchor, ArchNode, Architecture, Asset, Claim, Offer } from "../src/core/types.ts";
import { memoryStore } from "../src/shared/store.ts";
import { codeFiles, eventSent, parseAnchor, readAnchor } from "../src/truth/anchors.ts";
import { updateDoc } from "../src/truth/files.ts";

const EXAMPLE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));

const repoWith = (files: Record<string, string>): string => {
  const dir = mkdtempSync(join(tmpdir(), "tract-seam-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
};

// ------------------------------------------------------------------ finding the event

describe("where the code sends an event", () => {
  const styles: [string, string][] = [
    ["PostHog", `posthog.capture("signup_completed", { plan })`],
    ["PostHog, optional", `posthog?.capture('signup_completed')`],
    ["Segment", `analytics.track("signup_completed", { plan })`],
    ["Mixpanel", "mixpanel.track(`signup_completed`)"],
    ["gtag", `gtag("event", "signup_completed", { value: 1 })`],
    ["Amplitude", `amplitude.logEvent("signup_completed")`],
    ["Amplitude track", `amplitude.track("signup_completed")`],
    ["Firebase", `logEvent(analytics, "signup_completed")`],
    ["a bare track()", `track("signup_completed")`],
    ["a server SDK", `client.capture({ distinctId: user.id, event: "signup_completed" })`],
  ];
  for (const [name, line] of styles)
    it(`finds a ${name} call`, () => {
      const repo = repoWith({ "src/app/onboarding.tsx": `import x from "y";\n\nexport function done() {\n  ${line};\n}\n` });
      expect(eventSent(repo, "signup_completed")).toEqual({ file: "src/app/onboarding.tsx", line: 4, text: `${line};`, how: "call" });
    });

  it("falls back to the name as a plain string, for an event sent through the product's own wrapper", () => {
    const repo = repoWith({ "lib/events.ts": `export const EVENTS = {\n  done: "signup_completed",\n};\n` });
    expect(eventSent(repo, "signup_completed")).toMatchObject({ file: "lib/events.ts", line: 2, how: "string" });
  });

  it("prefers a call to a plain string, and never a longer name that starts the same", () => {
    const repo = repoWith({ "a/names.ts": `const n = "signup_completed";\n`, "b/send.ts": `send("signup_completed_twice");\nposthog.capture("signup_completed");\n` });
    expect(eventSent(repo, "signup_completed")).toMatchObject({ file: "b/send.ts", line: 2, how: "call" });
    expect(eventSent(repo, "signup_complete")).toBeNull();
  });

  it("leaves out dependencies, build output, tests and other files", () => {
    const send = `posthog.capture("signup_completed");\n`;
    const repo = repoWith({ "node_modules/sdk/index.js": send, "dist/app.js": send, ".next/x.js": send, "tests/a.test.ts": send, "src/a.test.ts": send, "src/a.spec.tsx": send, "e2e/flow.ts": send, "README.md": send, "src/app.py": send });
    expect(codeFiles(repo)).toEqual([]);
    expect(eventSent(repo, "signup_completed")).toBeNull();
    writeFileSync(join(repo, "src/real.ts"), send);
    expect(eventSent(repo, "signup_completed")).toMatchObject({ file: "src/real.ts", line: 1 });
  });

  it("an anchor read with the repo says where; the fingerprint follows the line, not its number", () => {
    const repo = repoWith({ "src/app/onboarding.tsx": `posthog.capture("signup_completed");\n` });
    const a = parseAnchor("event:signup_completed", repo);
    expect(a).toEqual({ kind: "event", raw: "event:signup_completed", event: "signup_completed", file: "src/app/onboarding.tsx:1" });
    expect(parseAnchor("event:signup_completed")).toMatchObject({ file: "" });
    if (!a) throw new Error("no anchor");
    const first = readAnchor(repo, a);
    expect(first).toMatchObject({ found: true, excerpt: `posthog.capture("signup_completed");` });
    // Moved down, the same line: the same fingerprint.
    writeFileSync(join(repo, "src/app/onboarding.tsx"), `// a comment\n\nposthog.capture("signup_completed");\n`);
    const moved = readAnchor(repo, a);
    expect(moved.found && first.found && moved.fingerprint === first.fingerprint).toBe(true);
    // Changed: a different one.
    writeFileSync(join(repo, "src/app/onboarding.tsx"), `posthog.capture("signup_completed", { plan });\n`);
    const changed = readAnchor(repo, a);
    expect(changed.found && first.found && changed.fingerprint !== first.fingerprint).toBe(true);
    // Gone.
    writeFileSync(join(repo, "src/app/onboarding.tsx"), `export {};\n`);
    expect(readAnchor(repo, a)).toEqual({ found: false, why: "nothing in the code sends signup_completed" });
  });
});

// ------------------------------------------------------------------ statuses, end to end

describe("an event fact, end to end", () => {
  let gtm: Gtm;
  let dir: string;
  const send = (line: string) => writeFileSync(join(dir, "src/app/onboarding.tsx"), `export function Onboarding() {\n  const done = () => ${line};\n  return null;\n}\n`);
  beforeEach(async () => {
    gtm = await createGtm(await memoryStore());
    dir = mkdtempSync(join(tmpdir(), "tract-seam-e2e-"));
    cpSync(EXAMPLE, dir, { recursive: true });
    const file = join(dir, "strelva.tract");
    writeFileSync(file, readFileSync(file, "utf8").replace("product: strelva", "product: ev"));
    mkdirSync(join(dir, "src/app"), { recursive: true });
    send(`posthog.capture("site_connected")`);
    updateDoc(file, (d) => {
      d.facts.push({ id: "first-site", says: "People connect their first site on the first screen", proof: "event:site_connected" });
    });
    await gtm.truth.register(dir);
  });
  afterEach(async () => {
    await gtm.close();
  });
  const fact = async () => (await gtm.offerNow("ev")).claims.find((c) => c.id === "first-site");

  it("is verified where it's sent, stale when that line changes, removed when nothing sends it", async () => {
    expect(await fact()).toMatchObject({ status: "verified", anchor: { kind: "event", event: "site_connected", file: "src/app/onboarding.tsx:2" }, currentExcerpt: `const done = () => posthog.capture("site_connected");` });
    send(`posthog.capture("site_connected", { from: "onboarding" })`);
    expect((await fact())?.status).toBe("stale");
    send(`null`);
    expect(await fact()).toMatchObject({ status: "removed", anchor: { file: "" } });
  });

  it("a proposed event proof must be sent by the code", async () => {
    await expect(gtm.truth.propose("ev", "claim", { claim: "paid", kind: "fact", text: "People pay", proof: "event:checkout_paid" }, "why", "claude")).rejects.toThrow(/nothing in the code sends checkout_paid/);
    const p = await gtm.truth.propose("ev", "claim", { claim: "again", kind: "fact", text: "People connect a site", proof: "event:site_connected" }, "why", "claude");
    expect(p.status).toBe("open");
  });
});

// ------------------------------------------------------------------ words

describe("the proof page says where an event is sent", () => {
  const ev = (file: string): Anchor => ({ kind: "event", raw: "event:signup_completed", event: "signup_completed", file });
  it("as a file and line, linked, or plainly that nothing sends it", () => {
    const page = proofPage({ name: "Alpha", facts: [{ text: "People finish sign-up", status: "verified", anchor: ev("src/app/onboarding.tsx:42") }, { text: "People invite a teammate", status: "removed", anchor: ev("") }], bet: null, commit: null, today: "2026-12-08" });
    expect(page).toContain("[signup_completed, sent in src/app/onboarding.tsx:42](src/app/onboarding.tsx#L42)");
    expect(page).toContain("signup_completed, which no code sends");
  });
});

// ------------------------------------------------------------------ checks

const asset = (over: Partial<Asset> & { id: string }): Asset => ({
  kind: "hero", card: null, title: "", body: "", file: null, approved: null, published: null, suggested: null, hash: "h", to: null, replies: [], delivered: null, gtm: null,
  shown: { title: over.title ?? "", body: over.body ?? "" }, reads: "r", values: [], lapsed: [], items: [], template: null, pr: null, ...over,
});
const eventClaim = (id: string, status: Claim["status"], file = "src/app/onboarding.tsx:2"): Claim => ({ id, text: "People connect their first site", anchor: { kind: "event", raw: `event:${id}`, event: "site_connected", file }, status, confirmedExcerpt: "x", currentExcerpt: "x" });
const gtm0: GtmOffer = { id: "production", name: "Main", promise: "Undo any change your agent makes", offer: "One plan", price: "$19 a month", audiences: [], own: [] };
const offer: Offer = { product: "alpha", name: "Alpha", primaryPromise: gtm0.promise, pillars: [], audiences: [], offer: gtm0.offer, price: gtm0.price, disqualifiers: [], gtms: [gtm0], claims: [], pricingTiers: [], held: [], rules: [], bet: null, version: "v", dir: "/x" };
const node = (id: string, over: Partial<ArchNode>): ArchNode => ({ id, kind: "note", label: id, on: "f1", at: [0, 0], ...over });
const inputOf = (nodes: ArchNode[], assets: Asset[], claims: Claim[]): FlagInput => {
  const board: Architecture = { nodes, frames: [{ id: "f1", label: "Seam", at: [-10, -10], size: [900, 900] }] };
  return { board, cards: resolveCards({ board, offer: gtm0, claims, assets, readings: {}, results: {}, bet: null }), assets, claims, offer: { ...offer, claims }, gtm: gtm0 };
};

describe("checks on event facts and the first screen", () => {
  it("proof and drift say what happened to the event", () => {
    const gone = eventClaim("first-site", "removed", "");
    const a = asset({ id: "welcome", title: "Your sites, safe", body: "{first-site}." });
    const flags = boardChecks(inputOf([node("f", { kind: "fact", claim: "first-site" }), node("c", { kind: "copy", copy: "welcome", frame: "onboarding" })], [a], [gone]), { board: true }, ["proof", "drift"]);
    expect(flags.map((f) => [f.card, f.check, f.says])).toEqual([
      ["f", "proof", "No code sends site_connected any more."],
      ["c", "drift", "Uses “People connect their first site”, but no code sends site_connected any more."],
    ]);
    const changed = boardChecks(inputOf([node("f", { kind: "fact", claim: "first-site" })], [], [eventClaim("first-site", "stale")]), { board: true }, ["proof"]);
    expect(changed[0]?.says).toBe("The line that sends site_connected changed; check it still holds.");
  });

  it("finds the words that promise a step", () => {
    expect(activationPromise("Connect a site in 2 minutes")).toBe("in 2 minutes");
    expect(activationPromise("Send your first approval")).toBe("your first approval");
    expect(activationPromise("It takes a few minutes")).toBe("takes a few minutes");
    expect(activationPromise("Under 3 clicks to go")).toBe("Under 3 clicks");
    expect(activationPromise("Every change waits for the owner")).toBeNull();
  });

  it("a promise on the first screen with no event fact behind it gets a trail flag; citing one clears it", () => {
    const loose = asset({ id: "welcome", title: "Connect your first site", body: "- Add the site" });
    const backed = asset({ id: "welcome", title: "Connect your first site", body: "{first-site}.\n- Add the site" });
    const elsewhere = asset({ id: "welcome", title: "Connect your first site", body: "- Add the site" });
    const claims = [eventClaim("first-site", "verified")];
    const run = (a: Asset, frame: "onboarding" | "hero-desktop", cs: Claim[] = claims) => boardChecks(inputOf([node("c", { kind: "copy", copy: a.id, frame })], [a], cs), { board: true }, ["trail"]);
    expect(run(loose, "onboarding")).toEqual([{ card: "c", level: "warn", check: "trail", says: "“your first site” promises a step, and no event fact backs it: cite the event the product sends when it happens.", cites: ["c", "welcome"] }]);
    expect(run(backed, "onboarding")).toEqual([]);
    // Only the product's own first screen is held to it.
    expect(run(elsewhere, "hero-desktop")).toEqual([]);
    // A fact with other proof doesn't count.
    const fileFact: Claim = { ...eventClaim("first-site", "verified"), anchor: { kind: "file", raw: "src/a.ts", path: "src/a.ts" } };
    expect(run(backed, "onboarding", [fileFact])).toHaveLength(1);
  });
});

// ------------------------------------------------------------------ the frames

describe("the seam's frames", () => {
  it("cut only by sourced, dated limits", () => {
    for (const f of FRAMES)
      for (const c of FRAME_SPECS[f].cuts) {
        const l = INDEX[FRAME_SPECS[f].channel].limits.find((x) => x.id === c.limit);
        expect(l, `${f} cuts by ${c.limit}`).toBeDefined();
        expect(l?.source).toMatch(/^https:\/\//);
        expect(l?.checkedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      }
    expect(FRAME_SPECS.onboarding.cuts).toEqual([{ field: "bullets", limit: "checklist_items" }]);
    expect(FRAME_SPECS["ai-answer"].cuts).toEqual([{ field: "body", limit: "snippet_len" }]);
  });

  it("the first screen cuts its checklist past five; the answer cuts its snippet past 160", () => {
    const six = countedFit("onboarding", { title: "Connect your first site", body: "One line.\n- a\n- b\n- c\n- d\n- e\n- f" });
    expect(six.cut).toEqual([{ field: "bullets", limit: "checklist_items", n: 6, max: 5, unit: "items", over: true }]);
    expect(countedFit("onboarding", { title: "x", body: "- a\n- b" }).cut[0]?.over).toBe(false);
    expect(countedFit("ai-answer", { title: "Strelva", body: "a".repeat(161) }).cut[0]).toMatchObject({ n: 161, max: 160, over: true });
  });

  it("a hero's or a page's own checks don't read the frames' limits", () => {
    const t = { to: "", subject: "", title: "Connect", body: `${"a".repeat(200)}\n- a\n- b\n- c\n- d\n- e\n- f` };
    expect(CHANNEL_DEFS.hero.limits(t).map((c) => c.id)).not.toContain("checklist_items");
    expect(CHANNEL_DEFS.page.limits(t).map((c) => c.id)).not.toContain("snippet_len");
  });
});
