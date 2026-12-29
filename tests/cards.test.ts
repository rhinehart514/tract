// The board is gone from the app. What a person wrote on it and on its notes page stays readable.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { createEnv } from "../src/env/index.ts";
import type { Speaker } from "../src/env/said.ts";
import { memoryStore } from "../src/shared/store.ts";
import { writeScratch } from "../src/truth/scratch.ts";
import { kitshop } from "./kitshop.ts";

const reader: Speaker = { key: "1", who: { name: "Codex", is: "agent" }, publicKey: "", reads: null, speaks: null, people: [] };
let gtm: Gtm;

beforeAll(async () => {
  const { dir } = kitshop();
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
  await gtm.truth.register(dir);
  const a = await gtm.truth.architecture("kitshop");
  await gtm.truth.saveProduction("kitshop", {
    nodes: [...a.nodes, { id: "home", kind: "surface", surface: "owned", label: "Home page", status: "live", url: "https://kits.example", notes: "The front door" }, { id: "roofers", kind: "note", label: "Call the roofers", status: "idea" }],
    edges: [...a.edges, { from: "home", to: "roofers", says: "they see the attic first" }],
  });
  writeScratch(await gtm.truth.fileOf("kitshop"), { nodes: [{ id: "a1", type: "text", x: 0, y: 0, width: 200, height: 80, text: "Sell to schools?" }], edges: [] }, "");
});
afterAll(() => gtm.close());

describe("cards and the notes page", () => {
  it("say every word, in plain words and without where things sat", async () => {
    const seen = await createEnv(gtm, { runner: () => null }).look({ at: "kitshop", kind: "card", limit: 50 }, reader);
    const cards = seen.groups.find((g) => g.kind === "card")?.things ?? [];
    const named = (name: string) => cards.find((c) => c.name === name);
    expect(named("Home page")).toMatchObject({ says: "Somewhere they meet it.", state: { label: "Live" }, more: ["The front door", "Leads to: Call the roofers. they see the attic first"], open: { url: "https://kits.example" } });
    expect(named("Call the roofers")?.says).toBe("Note.");
    expect(named("Your notes page")?.more).toEqual(["Sell to schools?"]);
    expect(cards.flatMap((c) => c.can ?? [])).toEqual([]);
  });
});
