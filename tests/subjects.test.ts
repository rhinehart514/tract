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
const shown = async (id: string) => (await gtm.workspace("alpha")).cards.find((c) => c.id === id);
const subject = async (id: string): Promise<Subject | undefined> => (await gtm.truth.subjects("alpha")).find((s) => s.id === id);
const edit = async (change: (a: Architecture) => Architecture) => {
  const base = await gtm.truth.architecture("alpha");
  await gtm.truth.saveProduction("alpha", change(structuredClone(base)), base);
};
const value = (id: string, of: string, at: [number, number] = [0, 900]): ArchNode => ({ id, kind: "named", label: "", value: `subject:${of}`, at });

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
  it("load with each audience, rival and partner card a value showing its subject, and a read writes nothing", async () => {
    const fresh = copyOf("fresh");
    const path = join(fresh, "strelva.tract");
    const before = readFileSync(path, "utf8");
    const d = readDoc(path);
    expect(readFileSync(path, "utf8")).toBe(before);
    // The offer's audiences became subjects with the same ids; audience, competitor and partner cards got theirs.
    expect(d.subjects.map((s) => [s.id, s.kind])).toEqual([
      ["agency-owner", "audience"],
      ["freelancer", "audience"],
      ["agency-owners", "audience"],
      ["freelancers", "audience"],
      ["agents", "audience"],
      ["webflow-agencies", "rival"],
      ["vercel", "partner"],
    ]);
    expect(d.board.nodes.find((n) => n.id === "agency-owners")).toMatchObject({ kind: "named", value: "subject:agency-owners", label: "" });
    expect(d.board.nodes.find((n) => n.id === "webflow-agencies")).toMatchObject({ kind: "named", value: "subject:webflow-agencies" });
    expect(d.subjects.find((s) => s.id === "agency-owners")).toMatchObject({ name: "Agency owners", about: "Run 5-50 client sites and answer for every change." });
  });

  it("write the new shape only when written, and read back the same", async () => {
    const before = await gtm.truth.architecture("alpha");
    writeDoc(file(), readDoc(file()));
    const text = readFileSync(file(), "utf8");
    const y = parse(text) as { audiences?: unknown; subjects: Subject[]; board: { nodes: Record<string, unknown>[]; edges?: unknown } };
    expect(y.audiences).toBeUndefined();
    expect(y.board.edges).toBeUndefined();
    expect(y.subjects.find((s) => s.id === "agency-owners")).toEqual({ id: "agency-owners", kind: "audience", name: "Agency owners", about: "Run 5-50 client sites and answer for every change." });
    // A value card holds only its pointer.
    expect(y.board.nodes.find((n) => n.id === "agency-owners")).toEqual({ id: "agency-owners", kind: "named", value: "subject:agency-owners" });
    expect((await gtm.truth.architecture("alpha")).nodes.map((n) => [n.id, n.kind, n.value ?? null])).toEqual(before.nodes.map((n) => [n.id, n.kind, n.value ?? null]));
    // Writing again changes nothing.
    writeDoc(file(), readDoc(file()));
    expect(readFileSync(file(), "utf8")).toBe(text);
  });

  it("include this repo's own file", async () => {
    const d = readDoc(SELF);
    const old = parse(readFileSync(SELF, "utf8")) as { audiences?: { id: string; who: string }[] };
    for (const a of old.audiences ?? []) expect(d.subjects.find((s) => s.id === a.id)).toMatchObject({ kind: "audience", name: a.who });
  });
});

describe("one audience", () => {
  it("keeps an audience-scoped rule working on copy for the card that shows the group", async () => {
    const p = await gtm.truth.propose("alpha", "rule", { scope: "audience:agency-owners", kind: "avoid", value: "hustle" }, "Owners don't hustle.", "agent");
    await gtm.truth.decide(p.id, "accepted");
    const body = "Stop the hustle: every client change gets the owner's yes.";
    await gtm.assets.suggest("alpha", "home-hero", { kind: "hero", card: "agency-owners", title: "Ship safely", body, why: "test", by: "you" });
    const labels = async () => (await gtm.assets.verdict("alpha", (await gtm.assets.list("alpha")).find((a) => a.id === "home-hero") ?? { kind: "hero", title: "", body: "" })).blocking.map((c) => c.label);
    await gtm.assets.decide("alpha", "home-hero", true);
    expect(await labels()).toContain('Avoid "hustle"');
    expect(audienceOf(await gtm.truth.architecture("alpha"), "agency-owners")).toBe("agency-owners");
  });

  it("reads a value card's name and line from its subject", async () => {
    await edit((a) => ({ ...a, nodes: [...a.nodes, value("owners-again", "agency-owners")] }));
    expect(await shown("owners-again")).toMatchObject({ kind: "named", value: "subject:agency-owners", label: "Agency owners", reads: "Run 5-50 client sites and answer for every change." });
    expect((await gtm.subjects("alpha")).find((s) => s.id === "agency-owners")?.cards.sort()).toEqual(["agency-owners", "owners-again"]);
  });

  it("keeps the subject when its card is deleted, and a new card can show it again", async () => {
    await edit((a) => ({ ...a, nodes: a.nodes.filter((n) => n.id !== "freelancers" && n.on !== "freelancers") }));
    expect(await card("freelancers")).toBeUndefined();
    expect(await subject("freelancers")).toMatchObject({ kind: "audience", name: "Freelance developers" });
    expect((await gtm.subjects("alpha")).find((s) => s.id === "freelancers")?.cards).toEqual([]);
    await edit((a) => ({ ...a, nodes: [...a.nodes, value("devs", "freelancers")] }));
    expect((await shown("devs")) as { label?: string }).toMatchObject({ label: "Freelance developers" });
  });
});

describe("rivals and partners", () => {
  it("keep their address's domain as an external id, joined to the company record with that domain", async () => {
    await gtm.truth.addSubjects("alpha", [{ id: "webflow", kind: "rival", name: "Webflow", url: "https://www.webflow.com/agencies" }]);
    expect(await subject("webflow")).toMatchObject({ kind: "rival", url: "https://www.webflow.com/agencies", domain: "webflow.com" });
    expect((await gtm.subjects("alpha")).find((s) => s.id === "webflow")?.entity).toBeNull();
    const { signal } = await gtm.signal.addSignal({ product: "alpha", kind: "market", title: "Webflow raised prices", sourceUrl: "https://webflow.com/pricing", entity: { kind: "company", name: "Webflow", url: "https://webflow.com" } });
    expect((await gtm.subjects("alpha")).find((s) => s.id === "webflow")?.entity).toBe(signal.entityId);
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
    expect(await card("agency-owners")).toMatchObject({ value: "subject:agency-owner" });
    expect(await shown("agency-owners")).toMatchObject({ label: "Owner of a code-first agency running client sites on monthly care plans" });
    expect((await gtm.truth.offer("alpha")).rules.find((r) => r.value === "hustle")?.scope).toBe("audience:agency-owner");
    expect(audienceOf(await gtm.truth.architecture("alpha"), "agency-owners")).toBe("agency-owner");
    // The rule still reaches copy for that audience.
    await gtm.assets.suggest("alpha", "home-hero", { kind: "hero", card: "agency-owners", title: "Ship", body: "No hustle.", why: "t", by: "you" });
    expect((await gtm.assets.verdict("alpha", await gtm.assets.decide("alpha", "home-hero", true))).blocking.map((c) => c.label)).toContain('Avoid "hustle"');
    // The old id still resolves.
    await edit((a) => ({ ...a, nodes: [...a.nodes, value("owners-2", "agency-owners", [0, 1400])] }));
    expect(await shown("owners-2")).toMatchObject({ kind: "named", label: "Owner of a code-first agency running client sites on monthly care plans" });
  });

  it("rewrites the boards undo keeps, so undoing an agent's change never brings the old id back", async () => {
    const board = await gtm.truth.architecture("alpha");
    const change = await gtm.truth.applyByAgent("alpha", { ...board, nodes: [...board.nodes, value("owners-x", "agency-owner")] }, "claude", "show owners");
    await gtm.truth.mergeSubjects("alpha", "agency-owners", "agency-owner");
    const stored = await raw.all("select board from board_history where product = 'alpha'");
    expect(stored.length).toBeGreaterThan(0);
    for (const r of stored) expect(String(r.board)).not.toContain('"value":"subject:agency-owners"');
    await gtm.truth.undo("alpha", change.at);
    expect((await card("agency-owners"))?.value).toBe("subject:agency-owner");
  });

  it("refuses two different kinds, as a pure function too", async () => {
    await expect(gtm.truth.mergeSubjects("alpha", "webflow-agencies", "agency-owner")).rejects.toThrow(/same kind/);
    const w = { subjects: [{ id: "a", kind: "rival", name: "A", domain: "a.com" }, { id: "b", kind: "rival", name: "B" }] as Subject[], boards: [{ nodes: [{ value: "subject:a" as const }, { value: "price" as const }] }], rules: [{ scope: "audience:a" }], claims: [{ subject: "a" }, {}] };
    const m = mergeSubjects(w, "a", "b", "2026-12-06");
    expect(m.subjects).toEqual([{ id: "b", kind: "rival", name: "B", domain: "a.com", mergedFrom: [{ id: "a", name: "A", on: "2026-12-06" }] }]);
    expect(m.boards[0]?.nodes.map((n) => n.value)).toEqual(["subject:b", "price"]);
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
    expect((await card("agency-owners"))?.value).toBe("subject:agency-owner");
    await expect(t.propose_same_subject?.handler({ product: "alpha", from: "webflow-agencies", into: "agency-owner", rationale: "x" })).rejects.toThrow(/same kind/);
  });
});

describe("agents", () => {
  it("can show subjects on the board, and never one that isn't there", async () => {
    const board = await gtm.truth.architecture("alpha");
    const change = await gtm.truth.applyByAgent("alpha", { ...board, nodes: [...board.nodes, value("owners-c", "agency-owners")] }, "claude", "show owners");
    expect(change.added).toEqual(["owners-c"]);
    expect(await shown("owners-c")).toMatchObject({ label: "Agency owners" });
    const next = await gtm.truth.architecture("alpha");
    await expect(gtm.truth.applyByAgent("alpha", { ...next, nodes: [...next.nodes, value("ghost", "nobody")] }, "claude", "x")).rejects.toThrow(/isn't a subject/);
  });

  it("see subject ids in the board, the offer and claims", async () => {
    const t = tools(gtm);
    const arch = JSON.parse((await t.get_architecture?.handler({ product: "alpha" }))?.content[0]?.text ?? "{}") as { subjects: { id: string }[]; architecture: Architecture };
    expect(arch.subjects.map((s) => s.id)).toContain("webflow-agencies");
    expect(arch.architecture.nodes.find((n) => n.id === "webflow-agencies")?.value).toBe("subject:webflow-agencies");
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
