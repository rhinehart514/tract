// Subjects: real things exist once and everything references them (docs/adr/0012, architecture step 5).

import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { audienceOf } from "../src/core/rulecheck.ts";
import { domainOf, likelySame, mergeSubjects } from "../src/core/subjects.ts";
import type { ArchNode, Architecture, Subject } from "../src/core/types.ts";
import { buildServer } from "../src/mcp/server.ts";
import { memoryStore } from "../src/shared/store.ts";
import { findTract, readDoc, writeDoc } from "../src/truth/files.ts";

const FIXTURE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
const SELF = fileURLToPath(new URL("../tract.tract", import.meta.url));

const copyOf = (slug: string): string => {
  const dir = mkdtempSync(join(tmpdir(), `subjects-${slug}-`));
  cpSync(FIXTURE, dir, { recursive: true });
  const p = join(dir, "strelva.tract");
  writeFileSync(p, readFileSync(p, "utf8").replace("product: strelva", `product: ${slug}`));
  return dir;
};

type Tool = { handler: (args: unknown) => Promise<{ content: { text: string }[]; structuredContent?: unknown; isError?: boolean }> };
const tools = (g: Gtm) => (buildServer(g) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;

let gtm: Gtm;
let raw: Awaited<ReturnType<typeof memoryStore>>;
let dir: string;
const file = () => findTract(dir);
const card = async (id: string): Promise<ArchNode | undefined> => (await gtm.truth.architecture("alpha")).nodes.find((n) => n.id === id);
const subject = async (id: string): Promise<Subject | undefined> => (await gtm.truth.subjects("alpha")).find((s) => s.id === id);
const cards = (a: Architecture) => a.nodes.map((n) => [n.id, n.kind, n.label, n.notes ?? null, n.url ?? null, n.status]);
const edit = async (change: (a: Architecture) => Architecture) => {
  const base = await gtm.truth.architecture("alpha");
  await gtm.truth.saveProduction("alpha", change(structuredClone(base)), base);
};

beforeEach(async () => {
  raw = await memoryStore();
  gtm = await createGtm(raw);
  dir = copyOf("alpha");
  await gtm.truth.register(dir);
});
afterEach(async () => {
  await gtm.close();
});

describe("older files", () => {
  it("load with every card the same, and a read writes nothing", async () => {
    const fresh = copyOf("fresh");
    const path = join(fresh, "strelva.tract");
    const before = readFileSync(path, "utf8");
    const old = parse(before) as { board: { nodes: { id: string; label: string; notes?: string; url?: string }[] } };
    const d = readDoc(path);
    expect(readFileSync(path, "utf8")).toBe(before);
    expect(d.board.nodes.map((n) => [n.id, n.label, n.notes ?? null, n.url ?? null])).toEqual(old.board.nodes.map((n) => [n.id, n.label, n.notes ?? null, n.url ?? null]));
    // The offer's audiences became subjects with the same ids; audience, competitor and partner cards reference theirs.
    expect(d.subjects.map((s) => [s.id, s.kind])).toEqual([
      ["agency-owner", "audience"],
      ["freelancer", "audience"],
      ["agency-owners", "audience"],
      ["freelancers", "audience"],
      ["agents", "audience"],
      ["webflow-agencies", "rival"],
      ["vercel", "partner"],
    ]);
    expect(d.board.nodes.find((n) => n.id === "home")?.audience).toBe("agency-owners");
  });

  it("write the new shape only when written, and read back the same", async () => {
    const before = cards(await gtm.truth.architecture("alpha"));
    writeDoc(file(), readDoc(file()));
    const text = readFileSync(file(), "utf8");
    const y = parse(text) as { audiences?: unknown; subjects: Subject[]; board: { nodes: Record<string, unknown>[] } };
    expect(y.audiences).toBeUndefined();
    expect(y.subjects.find((s) => s.id === "agency-owners")).toEqual({ id: "agency-owners", kind: "audience", name: "Agency owners", about: "Run 5-50 client sites and answer for every change." });
    // A card that shows a subject holds only the reference.
    const stored = y.board.nodes.find((n) => n.id === "agency-owners");
    expect(stored).toMatchObject({ id: "agency-owners", kind: "audience", status: "live", subject: "agency-owners" });
    expect(Object.keys(stored ?? {}).filter((k) => ["label", "notes", "url"].includes(k))).toEqual([]);
    expect(cards(await gtm.truth.architecture("alpha"))).toEqual(before);
    // Writing again changes nothing.
    writeDoc(file(), readDoc(file()));
    expect(readFileSync(file(), "utf8")).toBe(text);
  });

  it("include this repo's own file", async () => {
    const d = readDoc(SELF);
    const old = parse(readFileSync(SELF, "utf8")) as { audiences: { id: string; who: string }[] };
    expect(d.subjects.filter((s) => s.kind === "audience").map((s) => ({ id: s.id, who: s.name }))).toEqual(old.audiences);
  });

  it("resolve an audience written as a group's name to its subject", async () => {
    const fresh = copyOf("named");
    const path = join(fresh, "strelva.tract");
    writeFileSync(path, readFileSync(path, "utf8").replace("audience: freelancers", "audience: Freelance developers").replace("audience: agents\n      perception: An agent", "audience: Indie hackers\n      perception: An agent"));
    const d = readDoc(path);
    expect(d.board.nodes.find((n) => n.id === "guides")?.audience).toBe("freelancers");
    expect(d.board.nodes.find((n) => n.id === "llms-txt")?.audience).toBe("indie-hackers");
    expect(d.subjects.find((s) => s.id === "indie-hackers")).toMatchObject({ kind: "audience", name: "Indie hackers" });
  });
});

describe("one audience", () => {
  it("keeps an audience-scoped rule working, before and after the file is rewritten", async () => {
    const p = await gtm.truth.propose("alpha", "rule", { scope: "audience:agency-owners", kind: "avoid", value: "hustle" }, "Owners don't hustle.", "agent");
    await gtm.truth.decide(p.id, "accepted");
    const body = "Stop the hustle: every client change gets the owner's yes.";
    await gtm.assets.suggest("alpha", "home-hero", { kind: "hero", card: "home", title: "Ship safely", body, why: "test", by: "you" });
    const labels = async () => (await gtm.assets.verdict("alpha", (await gtm.assets.list("alpha")).find((a) => a.id === "home-hero") ?? { kind: "hero", title: "", body: "" })).blocking.map((c) => c.label);
    await gtm.assets.decide("alpha", "home-hero", true);
    expect(await labels()).toContain('Avoid "hustle"');
    expect(parse(readFileSync(file(), "utf8")).subjects).toBeDefined();
    expect(await labels()).toContain('Avoid "hustle"');
    expect(audienceOf((await gtm.truth.architecture("alpha")), "agency-owners")).toBe("agency-owners");
  });

  it("renames every card that shows a subject when one is renamed, and the offer with it", async () => {
    // A second card for the same group, on the board by reference only.
    await edit((a) => ({ ...a, nodes: [...a.nodes, { id: "owners-again", kind: "audience", label: "", status: "idea", subject: "agency-owners", at: [900, 900] }] }));
    expect((await card("owners-again"))?.label).toBe("Agency owners");
    await edit((a) => ({ ...a, nodes: a.nodes.map((n) => (n.id === "agency-owners" ? { ...n, label: "Agency owners (5-50 sites)", notes: "They answer for every change." } : n)) }));
    expect(await subject("agency-owners")).toMatchObject({ name: "Agency owners (5-50 sites)", about: "They answer for every change." });
    expect(await card("owners-again")).toMatchObject({ label: "Agency owners (5-50 sites)", notes: "They answer for every change." });
    expect((await gtm.truth.offer("alpha")).audiences.find((a) => a.id === "agency-owners")?.who).toBe("Agency owners (5-50 sites)");
    // The rename sits once in the file.
    expect(readFileSync(file(), "utf8").match(/Agency owners \(5-50 sites\)/g)).toHaveLength(1);
  });

  it("keeps the subject when its card is deleted, and a new card can show it again", async () => {
    await edit((a) => ({ nodes: a.nodes.filter((n) => n.id !== "freelancers"), edges: a.edges.filter((e) => e.from !== "freelancers" && e.to !== "freelancers"), ...(a.frames ? { frames: a.frames } : {}) }));
    expect(await card("freelancers")).toBeUndefined();
    expect(await subject("freelancers")).toMatchObject({ kind: "audience", name: "Freelance developers" });
    expect((await gtm.subjects("alpha")).find((s) => s.id === "freelancers")?.cards).toEqual([]);
    await edit((a) => ({ ...a, nodes: [...a.nodes, { id: "devs", kind: "audience", label: "", status: "idea", subject: "freelancers", at: [0, 900] }] }));
    expect((await card("devs"))?.label).toBe("Freelance developers");
  });

  it("gives a new audience card its own subject", async () => {
    await edit((a) => ({ ...a, nodes: [...a.nodes, { id: "landlords", kind: "audience", label: "Landlords", status: "idea", at: [0, 1200] }] }));
    expect((await card("landlords"))?.subject).toBe("landlords");
    expect(await subject("landlords")).toMatchObject({ kind: "audience", name: "Landlords" });
  });
});

describe("rivals and partners", () => {
  it("keep their address's domain as an external id, joined to the company record with that domain", async () => {
    await edit((a) => ({ ...a, nodes: a.nodes.map((n) => (n.id === "webflow-agencies" ? { ...n, url: "https://www.webflow.com/agencies" } : n)) }));
    expect(await subject("webflow-agencies")).toMatchObject({ kind: "rival", url: "https://www.webflow.com/agencies", domain: "webflow.com" });
    expect((await gtm.subjects("alpha")).find((s) => s.id === "webflow-agencies")?.entity).toBeNull();
    const { signal } = await gtm.signal.addSignal({ product: "alpha", kind: "market", title: "Webflow raised prices", sourceUrl: "https://webflow.com/pricing", entity: { kind: "company", name: "Webflow", url: "https://webflow.com" } });
    expect((await gtm.subjects("alpha")).find((s) => s.id === "webflow-agencies")?.entity).toBe(signal.entityId);
    expect(domainOf("WWW.Example.co.uk/path")).toBe("example.co.uk");
  });
});

describe("merging", () => {
  it("moves every reference and keeps the history", async () => {
    const p = await gtm.truth.propose("alpha", "rule", { scope: "audience:agency-owners", kind: "avoid", value: "hustle" }, "x", "agent");
    await gtm.truth.decide(p.id, "accepted");
    const left = await gtm.truth.mergeSubjects("alpha", "agency-owners", "agency-owner");
    expect(left.mergedFrom).toEqual([{ id: "agency-owners", name: "Agency owners", on: expect.any(String) }]);
    expect(left.about).toBe("Run 5-50 client sites and answer for every change.");
    expect(await subject("agency-owners")).toBeUndefined();
    // The card keeps its place and id, and shows the subject that's left.
    expect(await card("agency-owners")).toMatchObject({ subject: "agency-owner", label: "Owner of a code-first agency running client sites on monthly care plans" });
    expect((await card("home"))?.audience).toBe("agency-owner");
    expect((await gtm.truth.offer("alpha")).rules.find((r) => r.value === "hustle")?.scope).toBe("audience:agency-owner");
    expect(audienceOf((await gtm.truth.architecture("alpha")), "home")).toBe("agency-owner");
    // The rule still reaches copy for that audience.
    await gtm.assets.suggest("alpha", "home-hero", { kind: "hero", card: "home", title: "Ship", body: "No hustle.", why: "t", by: "you" });
    expect((await gtm.assets.verdict("alpha", (await gtm.assets.decide("alpha", "home-hero", true)))).blocking.map((c) => c.label)).toContain('Avoid "hustle"');
    // The old id still resolves.
    await edit((a) => ({ ...a, nodes: [...a.nodes, { id: "owners-2", kind: "audience", label: "", status: "idea", subject: "agency-owners", at: [0, 1400] }] }));
    expect((await card("owners-2"))?.subject).toBe("agency-owner");
  });

  it("rewrites the boards undo keeps, so undoing an agent's change never brings the old id back", async () => {
    const board = await gtm.truth.architecture("alpha");
    const change = await gtm.truth.applyByAgent("alpha", { ...board, nodes: [...board.nodes, { id: "owners-x", kind: "audience", label: "", status: "idea", subject: "agency-owner" }] }, "claude", "show owners");
    await gtm.truth.mergeSubjects("alpha", "agency-owners", "agency-owner");
    const stored = await raw.all("select board from board_history where product = 'alpha'");
    expect(stored.length).toBeGreaterThan(0);
    for (const r of stored) expect(String(r.board)).not.toContain('"subject":"agency-owners"');
    await gtm.truth.undo("alpha", change.at);
    expect((await card("agency-owners"))?.subject).toBe("agency-owner");
  });

  it("refuses two different kinds, as a pure function too", async () => {
    await expect(gtm.truth.mergeSubjects("alpha", "webflow-agencies", "agency-owner")).rejects.toThrow(/same kind/);
    const w = { subjects: [{ id: "a", kind: "rival", name: "A", domain: "a.com" }, { id: "b", kind: "rival", name: "B" }] as Subject[], boards: [{ nodes: [{ subject: "a" }, { audience: "x" }] }], rules: [{ scope: "audience:a" }], claims: [{ subject: "a" }, {}] };
    const m = mergeSubjects(w, "a", "b", "2026-12-06");
    expect(m.subjects).toEqual([{ id: "b", kind: "rival", name: "B", domain: "a.com", mergedFrom: [{ id: "a", name: "A", on: "2026-12-06" }] }]);
    expect(m.boards[0]?.nodes[0]?.subject).toBe("b");
    expect(m.rules[0]?.scope).toBe("audience:b");
    expect(m.claims[0]?.subject).toBe("b");
    expect(likelySame([{ id: "agency-owner", kind: "audience", name: "Owners" }, { id: "agency-owners", kind: "audience", name: "Agency owners" }, { id: "x", kind: "rival", name: "Owners" }])).toEqual([["agency-owner", "agency-owners"]]);
  });

  it("is only proposed by an agent; a person's yes folds them", async () => {
    const t = tools(gtm);
    const list = await t.get_subjects?.handler({ product: "alpha" });
    const out = list?.structuredContent as { subjects: { id: string; cards: string[] }[]; maybeSame: { a: string; b: string }[] };
    expect(out.subjects.find((s) => s.id === "agency-owners")?.cards).toEqual(["agency-owners"]);
    expect(out.maybeSame).toContainEqual({ a: "agency-owner", b: "agency-owners" });
    await t.propose_same_subject?.handler({ product: "alpha", from: "agency-owners", into: "agency-owner", rationale: "One group written twice.", agent: "claude" });
    // Nothing moved yet.
    expect(await subject("agency-owners")).toBeDefined();
    const item = (await gtm.waiting("alpha")).find((w) => w.kind === "proposal");
    expect(item?.title).toBe("“Agency owners” and “Owner of a code-first agency running client sites on monthly care plans” are the same: keep “Owner of a code-first agency running client sites on monthly care plans”");
    await gtm.truth.decide(item?.ref?.proposal ?? 0, "accepted");
    expect(await subject("agency-owners")).toBeUndefined();
    expect((await card("agency-owners"))?.subject).toBe("agency-owner");
    await expect(t.propose_same_subject?.handler({ product: "alpha", from: "webflow-agencies", into: "agency-owner", rationale: "x" })).rejects.toThrow(/same kind/);
  });
});

describe("agents", () => {
  it("can reference subjects on the board but never rename one a person's card shows", async () => {
    const board = await gtm.truth.architecture("alpha");
    const change = await gtm.truth.applyByAgent("alpha", { ...board, nodes: [...board.nodes, { id: "owners-c", kind: "audience", label: "", status: "idea", subject: "agency-owners" }] }, "claude", "show owners");
    expect(change.added).toEqual(["owners-c"]);
    expect((await card("owners-c"))?.label).toBe("Agency owners");
    const next = await gtm.truth.architecture("alpha");
    const second = await gtm.truth.applyByAgent("alpha", { ...next, nodes: next.nodes.map((n) => (n.id === "owners-c" ? { ...n, label: "Busy agency owners" } : n)) }, "claude", "rename");
    expect(second.kept).toContain("owners-c");
    expect((await subject("agency-owners"))?.name).toBe("Agency owners");
    await expect(gtm.truth.applyByAgent("alpha", { ...next, nodes: [...next.nodes, { id: "ghost", kind: "competitor", label: "", status: "idea", subject: "nobody" }] }, "claude", "x")).rejects.toThrow(/isn't a subject/);
    await expect(gtm.truth.applyByAgent("alpha", { ...next, nodes: [...next.nodes, { id: "wrong", kind: "competitor", label: "", status: "idea", subject: "freelancers" }] }, "claude", "x")).rejects.toThrow(/is a competitor card/);
  });

  it("see subject ids in the board, the offer and claims", async () => {
    const t = tools(gtm);
    const arch = JSON.parse((await t.get_architecture?.handler({ product: "alpha" }))?.content[0]?.text ?? "{}") as { subjects: { id: string }[]; architecture: Architecture };
    expect(arch.subjects.map((s) => s.id)).toContain("webflow-agencies");
    expect(arch.architecture.nodes.find((n) => n.id === "webflow-agencies")?.subject).toBe("webflow-agencies");
    await t.propose_claim_change?.handler({ product: "alpha", claim: "owners-approve", kind: "decision", text: "Owners approve, agencies pay.", subject: "agency-owners", rationale: "From calls.", agent: "claude" });
    const p = (await gtm.truth.proposals("alpha")).find((x) => x.kind === "claim");
    await gtm.truth.decide(p?.id ?? 0, "accepted");
    const offer = (await t.get_offer?.handler({ product: "alpha" }))?.structuredContent as { held: { id: string; subject?: string }[]; audiences: { id: string }[] };
    expect(offer.held.find((c) => c.id === "owners-approve")?.subject).toBe("agency-owners");
    expect(offer.audiences.map((a) => a.id)).toEqual(["default", "agency-owner", "freelancer", "agency-owners", "freelancers", "agents"]);
    expect((await gtm.subjects("alpha")).find((s) => s.id === "agency-owners")?.claims).toEqual(["owners-approve"]);
    await expect(t.propose_claim_change?.handler({ product: "alpha", claim: "x-y", kind: "decision", text: "Something true.", subject: "nobody", rationale: "x" })).rejects.toThrow(/No subject "nobody"/);
  });

  it("can add a channel subject alongside a board change", async () => {
    const board = await gtm.truth.architecture("alpha");
    await tools(gtm).propose_architecture?.handler({ product: "alpha", description: "Add the Bluesky channel.", architecture: board, subjects: [{ id: "bluesky", kind: "channel", name: "Bluesky", channel: "post", url: "https://bsky.app" }], agent: "claude" });
    expect(await subject("bluesky")).toEqual({ id: "bluesky", kind: "channel", name: "Bluesky", channel: "post", url: "https://bsky.app", domain: "bsky.app" });
  });
});
