// An agent can write down a person who isn't there. Nobody counts as somebody who asked until the page they
// were quoted from shows the words and the name, however they were kept.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { rmSync } from "node:fs";
import { createGtm, type Gtm } from "../src/app.ts";
import { checkEvidence } from "../src/env/ideas.ts";
import { createEnv, type Env } from "../src/env/index.ts";
import type { Speaker } from "../src/env/said.ts";
import { newId } from "../src/protocol/client.ts";
import { memoryStore } from "../src/shared/store.ts";
import { githubWhole } from "../src/signal/sources.ts";
import { lookFor, type Pages } from "../src/signal/quotes.ts";
import { kitshop } from "./kitshop.ts";

const P = "kitshop";
const agent: Speaker = { key: "1", who: { name: "Codex", is: "agent" }, publicKey: "", reads: null, speaks: null, people: null };
const HN = "https://news.ycombinator.com/item?id=77";
const BLOG = "https://blog.example/backups";
const web: Pages = {
  page: async (url) => {
    if (url.startsWith(BLOG)) return `<html><body><p>By Mara Quill of Quill Hosting</p><p>${"We moved servers twice. ".repeat(12)}Restores failed and nobody told us.</p></body></html>`;
    if (url.includes("shut")) throw new Error("the site doesn't let Tract read it");
    throw new Error("the page isn't there");
  },
  post: async () => "“Backups” by real_ana · My cron died and nobody knew for a week",
};

describe("somebody is only somebody once a page shows it", () => {
  let gtm: Gtm;
  let env: Env;
  let dir: string;
  beforeAll(async () => {
    ({ dir } = kitshop());
    gtm = await createGtm(await memoryStore(), () => Promise.resolve([]), { quotes: web });
    await gtm.truth.register(dir);
    env = createEnv(gtm);
  });
  afterAll(async () => {
    await gtm.store.close?.();
    rmSync(dir, { recursive: true, force: true });
  });
  const keep = async (who: string, text: string, url?: string) => (await env.say([{ id: newId(), space: P, is: "saw", from: "web", words: { who, text, ...(url ? { url } : {}) } }], agent))[0];
  const people = async () => new Map(((await env.look({ at: P, kind: "person" }, agent)).groups[0]?.things ?? []).map((t) => [t.name, t] as const));

  it("tells real from made up, five ways each", async () => {
    // Really there: exact, other marks and case, cut short, on a plain page, and through the older tool.
    await keep("real_ana", "My cron died and nobody knew for a week", HN);
    await keep("Mara Quill", "restores FAILED, and nobody told us", BLOG);
    // Made up: the words, the name, the page, no page at all, and through the older tool.
    await keep("fake_words", "I would pay $500 for this tomorrow", HN);
    await keep("fake_name", "My cron died and nobody knew for a week", HN);
    await keep("fake_page", "Take my money", "https://nowhere.example/post");
    await env.say([{ id: newId(), space: P, is: "saw", from: "web", event: { sort: "asked", says: "Take my money", who: "no_link" } }], agent);
    await keep("shut_out", "Take my money", "https://shut.example/post");
    await gtm.signal.addSignal({ product: P, kind: "person", title: "wants it", evidence: "Take my money, please", sourceUrl: BLOG, sourceName: "agent", entity: { name: "fake_tool" } });

    // A business from a list is described, not quoted.
    await gtm.signal.addSignal({ product: P, kind: "person", title: "Quill Backups", evidence: "Does backups for small shops", sourceUrl: `${BLOG}?a`, sourceName: "Company directory", entity: { name: "Quill Hosting", kind: "company" } });
    await gtm.signal.addSignal({ product: P, kind: "person", title: "Ghost Co", evidence: "Does backups for small shops", sourceUrl: `${BLOG}?b`, sourceName: "Company directory", entity: { name: "Ghost Co", kind: "company" } });

    expect([...(await people()).values()].filter((t) => t.state?.id === "asked")).toEqual([]);
    expect((await people()).get("real_ana")?.state?.label).toBe("Not checked yet");
    await checkEvidence(gtm);

    const by = await people();
    const label = (n: string) => by.get(n)?.state?.label;
    expect(["real_ana", "Mara Quill"].map(label)).toEqual(["Asked", "Asked"]);
    expect(["fake_words", "fake_name", "fake_tool"].map(label)).toEqual(Array(3).fill("Not on the page"));
    expect(["fake_page", "shut_out"].map(label)).toEqual(Array(2).fill("Couldn't check"));
    expect(label("Quill Hosting")).toBe("On file");
    expect(by.get("Quill Hosting")?.says).toMatch(/^Found [^“]*$/);
    expect(label("Ghost Co")).toBe("On file, not confirmed");
    expect(label("no_link")).toBe("No link");
    expect(by.get("fake_name")?.more?.join(" ")).toContain("their name isn't");
    const found = (await env.look({ at: P, kind: "person", where: [{ field: "found", is: "yes" }] }, agent)).groups[0]?.things ?? [];
    expect(found.map((t) => t.name).sort()).toEqual(["Mara Quill", "Quill Hosting", "real_ana"]);
    // Looked at once: nothing is opened again until a day later.
    expect(await checkEvidence(gtm)).toBe(0);
  });

  it("says which words aren't theirs when somebody real is given made-up ones", async () => {
    await keep("real_ana", "I would pay $900 a month", HN);
    await checkEvidence(gtm);
    const ana = (await people()).get("real_ana");
    expect(ana?.state?.label).toBe("Asked");
    expect(ana?.more?.find((m) => m.includes("$900"))).toContain("Not proven: those words aren't on that page");
    expect(ana?.more?.find((m) => m.includes("cron died"))).not.toContain("Not proven");
  });
});

describe("a GitHub issue", () => {
  const long = `${"Steps to reproduce. ".repeat(200)}We'd pay to never see this again.`;
  const answers: Record<string, unknown> = {
    "https://api.github.com/repos/o/r/issues/5": { title: "Backups vanish", user: { login: "dev-kim" }, body: long, comments: 3 },
    "https://api.github.com/repos/o/r/issues/5/comments?per_page=100": [{ user: { login: "lee" }, body: "Same here" }],
    "https://api.github.com/repos/o/r/issues/6": { title: "Big one", user: { login: "x" }, body: "a", comments: 400 },
    "https://api.github.com/repos/o/r/issues/6/comments?per_page=100": Array.from({ length: 100 }, () => ({ user: { login: "lee" }, body: "Same here" })),
  };
  const fetch = (async (u: string) => (answers[u] ? Response.json(answers[u]) : new Response("", { status: 404 }))) as unknown as typeof globalThis.fetch;
  const github: Pages = { page: async () => "", post: async (u) => (await githubWhole(u, { fetch, gh: null })) ?? "couldn't be read" };
  it("is read whole, with no account", async () => {
    const at = "https://github.com/o/r/issues/5";
    for (const w of ["never see this again", "dev-kim", "same here", "lee"]) expect((await lookFor(github, at, w)).state).toBe("found");
    expect((await lookFor(github, at, "I would pay $500")).state).toBe("missing");
    // Not all of it came back, so it can't be said the words aren't there.
    expect((await lookFor(github, "https://github.com/o/r/issues/6", "I would pay $500")).state).toBe("unread");
  });
  it("and a short plain file is all there is of it", async () => {
    const raw: Pages = { page: async () => "# Kit\nPlain words", post: async () => "" };
    expect((await lookFor(raw, "https://raw.example/README.md", "plain words")).state).toBe("found");
    expect((await lookFor(raw, "https://raw.example/README.md", "something else")).state).toBe("missing");
  });
});
