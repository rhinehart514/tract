// Claims with time and authorship (docs/adr/0012, architecture step 4): every claim has a kind,
// since when it has said this and who made it; a change supersedes, never overwrites.

import { cpSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parse } from "yaml";
import { createGtm, type Gtm } from "../src/app.ts";
import { localDay, shortDay, sinceLine } from "../src/core/dates.ts";
import { OfferSchema } from "../src/mcp/claims.ts";
import { buildServer } from "../src/mcp/server.ts";
import { memoryStore } from "../src/shared/store.ts";
import { findTract, readDoc, readTruth, updateDoc, writeDoc } from "../src/truth/files.ts";

const STRELVA = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
const ROOT = fileURLToPath(new URL("..", import.meta.url));
// The local day, as the file writes it (src/core/dates.ts), not the UTC one.
const today = localDay();

const copyOf = (from: string, slug: string): string => {
  const dir = mkdtempSync(join(tmpdir(), `claims-${slug}-`));
  cpSync(from, dir, { recursive: true });
  const p = join(dir, "strelva.tract");
  writeFileSync(p, readFileSync(p, "utf8").replace("product: strelva", `product: ${slug}`));
  return dir;
};

type Tool = { handler: (args: unknown) => Promise<{ content: { text: string }[]; structuredContent?: unknown }> };
const tools = (g: Gtm) => (buildServer(g) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;

let gtm: Gtm;
let dir: string;
const file = () => findTract(dir);
const claim = async (id: string) => {
  const o = await gtm.truth.offer("alpha");
  return [...o.claims, ...o.held].find((c) => c.id === id);
};

beforeEach(async () => {
  gtm = await createGtm(await memoryStore());
  dir = copyOf(STRELVA, "alpha");
  await gtm.truth.register(dir);
});
afterEach(async () => {
  await gtm.close();
});

describe("older files load unchanged", () => {
  // Every file the browser tests and this repo use, and the one this product's own GTM lives in.
  const files = [join(STRELVA, "strelva.tract"), join(ROOT, "tract.tract")];

  it.each(files)("%s: every fact is a fact, since the day it was confirmed, by you", (path) => {
    const d = readDoc(path);
    const t = readTruth(join(path, ".."));
    expect(t.claims).toHaveLength(d.facts.length);
    for (const [i, c] of t.claims.entries()) {
      const f = d.facts[i];
      expect(c).toMatchObject({ kind: "fact", by: "you", versions: 0 });
      expect(c.since).toBe(f?.confirmed ? f.confirmed.on.slice(0, 10) : expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
    }
  });

  it.each(files)("%s: writing it back adds nothing (no since, by or kind written for old facts)", (path) => {
    const tmp = mkdtempSync(join(tmpdir(), "claims-rt-"));
    const out = join(tmp, "x.tract");
    const d = readDoc(path);
    writeDoc(out, d);
    const written = parse(readFileSync(out, "utf8")) as { facts?: Record<string, unknown>[]; dropped?: unknown };
    expect(readDoc(out).facts).toEqual(d.facts);
    for (const f of written.facts ?? []) expect(Object.keys(f).filter((k) => ["since", "by", "kind", "was"].includes(k))).toEqual([]);
    expect(written.dropped).toBeUndefined();
  });

  it("registering a file that needs nothing writes nothing", async () => {
    const before = readFileSync(file(), "utf8");
    const { mtimeMs } = statSync(file());
    await gtm.truth.register(dir);
    await gtm.truth.offer("alpha");
    // A write that changes nothing leaves the file alone.
    writeDoc(file(), readDoc(file()));
    expect(readFileSync(file(), "utf8")).toBe(before);
    expect(statSync(file()).mtimeMs).toBe(mtimeMs);
  });

  it("a fact with no confirmation is since the file's date", async () => {
    updateDoc(file(), (d) => {
      d.facts.push({ id: "new-one", says: "A fact nobody checked yet", proof: "NOPE.md#nothing" });
    });
    expect(readTruth(dir).claims.find((c) => c.id === "new-one")?.since).toBe(today);
  });
});

describe("supersede, never overwrite", () => {
  const id = () => readTruth(dir).claims[0]?.id ?? "";

  it("new words end the old version and keep it under the fact, with since, until and by", async () => {
    const c = id();
    const before = await claim(c);
    const p = await gtm.truth.propose("alpha", "claim", { claim: c, text: "Nothing ships without the owner saying yes" }, "Shorter.", "Claude Code");
    await gtm.truth.decide(p.id, "accepted");
    const f = readDoc(file()).facts.find((x) => x.id === c);
    expect(f).toMatchObject({ says: "Nothing ships without the owner saying yes", since: today, by: "Claude Code" });
    expect(f?.was).toEqual([{ says: before?.text, proof: before?.anchor?.raw, since: before?.since, until: today, by: "you" }]);
    expect(await claim(c)).toMatchObject({ since: today, by: "Claude Code", versions: 1 });
    // The event still fires, with the words copy may still be saying.
    expect((await gtm.events.recent("alpha")).find((e) => e.type === "ClaimRevised")).toMatchObject({ claimId: c, dropped: false, was: before?.text });
  });

  it("history lists every version oldest first, a drop included, and a claim made again after", async () => {
    const c = id();
    const first = (await claim(c))?.text;
    await gtm.truth.decide((await gtm.truth.propose("alpha", "claim", { claim: c, text: "Second wording of it" }, "x", "Codex")).id, "accepted");
    await gtm.dropClaim("alpha", c);
    updateDoc(file(), (d) => {
      d.facts.push({ id: c, says: "Back again", proof: "DECISIONS.md#Nothing goes live without it", since: today, by: "you" });
    });
    const h = await gtm.truth.claimHistory("alpha", c);
    expect(h.map((v) => [v.text, v.by, v.until, v.dropped ?? false])).toEqual([
      [first, "you", today, false],
      ["Second wording of it", "Codex", today, true],
      ["Back again", "you", null, false],
    ]);
  });

  // A fact the code proves, locked the first time Tract finds its proof.
  const codeFact = async (): Promise<string> => {
    writeFileSync(join(dir, "release.js"), "export const KEEP_RELEASES = 5;\n");
    updateDoc(file(), (d) => {
      d.facts.push({ id: "keeps-five", says: "Keeps your last 5 releases so you can roll back", proof: "release.js#KEEP_RELEASES = 5" });
    });
    expect((await claim("keeps-five"))?.status).toBe("verified");
    return "keeps-five";
  };

  it("new words on the old proof wait for a person, and stay waiting until one confirms them", async () => {
    const c = await codeFact();
    // Words the proof doesn't back: the proof line is unchanged, so finding it again says nothing about them.
    await gtm.truth.decide((await gtm.truth.propose("alpha", "claim", { claim: c, text: "Keeps your last 50 releases forever" }, "x", "Codex")).id, "accepted");
    expect(await claim(c)).toMatchObject({ status: "unverified", reworded: true });
    expect(readDoc(file()).facts.find((x) => x.id === c)).toMatchObject({ reworded: true });
    expect(readDoc(file()).facts.find((x) => x.id === c)?.confirmed).toBeUndefined();
    // Reading it again (as every read does) doesn't quietly lock it to the proof.
    await gtm.truth.register(dir);
    expect((await claim(c))?.status).toBe("unverified");
    // A person's yes covers the new words.
    await gtm.confirmClaim("alpha", c);
    expect(await claim(c)).toMatchObject({ status: "verified" });
    expect((await claim(c))?.reworded).toBeUndefined();
    expect(readDoc(file()).facts.find((x) => x.id === c)?.reworded).toBeUndefined();
  });

  it("new words with a new proof are checked like a new fact", async () => {
    const c = await codeFact();
    writeFileSync(join(dir, "release.js"), "export const KEEP_RELEASES = 5;\nexport const KEEP_FOREVER = true;\n");
    await gtm.truth.decide((await gtm.truth.propose("alpha", "claim", { claim: c, text: "Keeps your releases forever", proof: "release.js#KEEP_FOREVER = true" }, "x", "Codex")).id, "accepted");
    expect(await claim(c)).toMatchObject({ status: "verified" });
    expect((await claim(c))?.reworded).toBeUndefined();
  });

  it("the same words again change nothing", async () => {
    const c = id();
    const p = await gtm.truth.propose("alpha", "claim", { claim: c, text: (await claim(c))?.text ?? "" }, "Same.", "Codex");
    await gtm.truth.decide(p.id, "accepted");
    expect(readDoc(file()).facts.find((x) => x.id === c)?.was).toBeUndefined();
  });

  it("propose_fact_change still works and supersedes too", async () => {
    const c = id();
    const out = await tools(gtm).propose_fact_change?.handler({ product: "alpha", claim: c, text: "Owners say yes before anything goes live", rationale: "Plainer.", agent: "claude" });
    const p = (JSON.parse(out?.content[0]?.text ?? "{}") as { proposed: { id: number; kind: string } }).proposed;
    expect(p.kind).toBe("fact");
    await gtm.truth.decide(p.id, "accepted");
    expect(readDoc(file()).facts.find((x) => x.id === c)?.was).toHaveLength(1);
  });
});

describe("kinds of claim", () => {
  // What a buyer said is kept as evidence; a belief points at it.
  const evidenceId = async () => {
    const id = (await gtm.signal.addSignal({ product: "alpha", kind: "person", title: "Agency post", evidence: "We lose a day a week chasing client approvals.", sourceUrl: "https://e.example/1", entity: { name: "Dana", email: "dana@e.example" } })).signal.evidenceId;
    if (!id) throw new Error("no evidence kept");
    return id;
  };

  it("a belief needs evidence that exists; accepted, it's held by its maker, not a fact", async () => {
    await expect(gtm.truth.propose("alpha", "claim", { claim: "agencies-hate-approvals", kind: "belief", text: "Agencies lose time to approvals" }, "x", "Claude Code")).rejects.toThrow(/evidence ids/);
    await expect(gtm.truth.propose("alpha", "claim", { claim: "agencies-hate-approvals", kind: "belief", text: "Agencies lose time to approvals", evidence: [9999] }, "x", "Claude Code")).rejects.toThrow(/No evidence 9999/);
    const version = readTruth(dir).version;
    const p = await gtm.truth.propose("alpha", "claim", { claim: "agencies-hate-approvals", kind: "belief", text: "Agencies lose time to approvals", evidence: [await evidenceId()], confidence: "medium" }, "Three agencies said it.", "Claude Code");
    await gtm.truth.decide(p.id, "accepted");
    const o = await gtm.truth.offer("alpha");
    expect(o.claims.some((c) => c.id === "agencies-hate-approvals")).toBe(false);
    expect(o.held.find((c) => c.id === "agencies-hate-approvals")).toMatchObject({ kind: "belief", by: "Claude Code", since: today, confidence: "medium", status: "unverified" });
    // What's said to the market didn't change, so nothing open looks old.
    expect(readTruth(dir).version).toBe(version);
    await expect(gtm.confirmClaim("alpha", "agencies-hate-approvals")).rejects.toThrow(/only facts are confirmed and decisions locked/);
  });

  it("an assumption needs a number and its unit", async () => {
    await expect(gtm.truth.propose("alpha", "claim", { claim: "close-rate", kind: "assumption", text: "One in ten demos closes" }, "x", "Codex")).rejects.toThrow(/value and a unit/);
    await gtm.truth.decide((await gtm.truth.propose("alpha", "claim", { claim: "close-rate", kind: "assumption", text: "One in ten demos closes", value: 0.1, unit: "of demos" }, "x", "Codex")).id, "accepted");
    expect(await claim("close-rate")).toMatchObject({ kind: "assumption", value: 0.1, unit: "of demos" });
    await gtm.truth.decide((await gtm.truth.propose("alpha", "claim", { claim: "close-rate", value: 0.2 }, "Better month.", "Codex")).id, "accepted");
    expect((await gtm.truth.claimHistory("alpha", "close-rate")).map((v) => v.value)).toEqual([0.1, 0.2]);
  });

  it("a decision is locked by the person who accepts it, and goes stale if its words change by hand", async () => {
    await gtm.truth.decide((await gtm.truth.propose("alpha", "claim", { claim: "price-per-seat", kind: "decision", text: "We charge per seat, not per client" }, "x", "Claude Code")).id, "accepted");
    expect(await claim("price-per-seat")).toMatchObject({ kind: "decision", status: "verified" });
    updateDoc(file(), (d) => {
      const f = d.facts.find((x) => x.id === "price-per-seat");
      if (f) f.says = "We charge per client";
    });
    expect((await claim("price-per-seat"))?.status).toBe("stale");
    await gtm.confirmClaim("alpha", "price-per-seat");
    expect((await claim("price-per-seat"))?.status).toBe("verified");
  });

  it("refuses a kind that doesn't fit what's given, or changing a claim's kind", async () => {
    const fact = readTruth(dir).claims[0]?.id ?? "";
    await expect(gtm.truth.propose("alpha", "claim", { claim: fact, evidence: [await evidenceId()] }, "x", "Codex")).rejects.toThrow(/Only a belief/);
    await expect(gtm.truth.propose("alpha", "claim", { claim: fact, kind: "belief", text: "Something else entirely" }, "x", "Codex")).rejects.toThrow(/is a fact/);
    await expect(gtm.truth.propose("alpha", "claim", { claim: "new-fact", kind: "fact", text: "Brand new fact here" }, "x", "Codex")).rejects.toThrow(/needs its proof/);
  });

  it("the gate names a suggested new claim in plain words", async () => {
    await gtm.truth.propose("alpha", "claim", { claim: "close-rate", kind: "assumption", text: "One in ten demos closes", value: 0.1, unit: "of demos" }, "From last month.", "Codex");
    expect((await gtm.waiting("alpha")).find((i) => i.kind === "proposal")?.title).toBe("Claude suggests a new number to plan with: “One in ten demos closes”");
  });
});

describe("over MCP", () => {
  it("propose_claim_change proposes; nothing changes until a person accepts", async () => {
    const t = tools(gtm);
    const out = await t.propose_claim_change?.handler({ product: "alpha", claim: "close-rate", kind: "assumption", text: "One in ten demos closes", value: 0.1, unit: "of demos", rationale: "From last month.", agent: "claude" });
    const p = (JSON.parse(out?.content[0]?.text ?? "{}") as { proposed: { id: number; kind: string; status: string; proposedBy: string } }).proposed;
    expect(p).toMatchObject({ kind: "claim", status: "open", proposedBy: "Claude Code" });
    expect(await claim("close-rate")).toBeUndefined();
    await gtm.truth.decide(p.id, "accepted");
    expect(await claim("close-rate")).toMatchObject({ by: "Claude Code" });
  });

  it("says a new claim needs its kind, and that a claim still proposed waits on the person", async () => {
    const t = tools(gtm);
    await expect(t.propose_claim_change?.handler({ product: "alpha", claim: "no-kind", text: "A new claim", rationale: "x", agent: "claude" })).rejects.toThrow(/A new claim needs its kind/);
    const out = await t.propose_claim_change?.handler({ product: "alpha", claim: "close-rate", kind: "assumption", text: "One in ten demos closes", value: 0.1, unit: "of demos", rationale: "x", agent: "claude" });
    const id = (JSON.parse(out?.content[0]?.text ?? "{}") as { proposed: { id: number } }).proposed.id;
    await expect(t.propose_claim_change?.handler({ product: "alpha", claim: "close-rate", text: "One in eight", rationale: "x", agent: "claude" })).rejects.toThrow(new RegExp(`waiting on the person \\(proposal #${id}\\)`));
    await expect(t.propose_claim_change?.handler({ product: "alpha", claim: "close-rate-2", kind: "fact", text: "Closes fast", proof: "nope.ts#nothing", rationale: "x", agent: "claude" })).rejects.toThrow(/read from the code\.$/);
  });

  it("get_offer returns each claim's kind, since and by, matching its schema", async () => {
    const out = await tools(gtm).get_offer?.handler({ product: "alpha" });
    const o = OfferSchema.parse(out?.structuredContent);
    expect(o.claims.length).toBeGreaterThan(0);
    for (const c of o.claims) expect(c).toMatchObject({ kind: "fact", by: "you", since: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
  });

  it("write_brief still writes the brief, and keeps each read as a belief by the agent", async () => {
    const t = tools(gtm);
    const card = (await gtm.truth.architecture("alpha")).nodes[0]?.id ?? "";
    await t.write_brief?.handler({ product: "alpha", node_id: card, text: "Agencies are the buyer; owners only approve.", confidence: "high", agent: "claude" });
    await t.write_brief?.handler({ product: "alpha", node_id: card, text: "Owners pay when the agency asks them to.", agent: "claude" });
    // Only the next step changing keeps the read as it is.
    await t.write_brief?.handler({ product: "alpha", node_id: card, text: "", next: "Ask three owners who pays.", agent: "claude" });
    expect((await gtm.board.briefs("alpha"))[card]?.text).toBe("Owners pay when the agency asks them to.");
    expect(await claim(`brief.${card}`)).toMatchObject({ kind: "belief", by: "Claude Code", text: "Owners pay when the agency asks them to." });
    expect((await gtm.truth.claimHistory("alpha", `brief.${card}`)).map((v) => [v.text, v.confidence ?? null, v.until === null])).toEqual([
      ["Agencies are the buyer; owners only approve.", "high", false],
      ["Owners pay when the agency asks them to.", "high", true],
    ]);
  });
});

describe("in plain words", () => {
  const now = new Date("2026-12-06T12:00:00");
  it("says since when and by whom", async () => {
    expect(sinceLine({ since: "2026-12-06", by: "you" }, now)).toBe("since Dec 6, by you");
    expect(sinceLine({ since: "2025-03-01T10:00:00Z", by: "Claude Code" }, now)).toBe("since Mar 1, 2025, by Claude Code");
    expect(sinceLine({}, now)).toBe("");
    expect(shortDay("not a date", now)).toBe("not a date");
  });
});
