// cofork look, say and answer (src/env/terminal.ts): what a person with a screen reader, a person at a
// prompt and a script each get from the same commands.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { addDays, localDay } from "../src/core/dates.ts";
import { changesBetween, terminal, type TerminalPorts } from "../src/env/terminal.ts";
import type { Receipt, Seen, Thing } from "../src/protocol/types.ts";
import { memoryStore } from "../src/shared/store.ts";
import { kitshop } from "./kitshop.ts";

type Verb = Parameters<typeof terminal>[1];
const TODAY = localDay();
const ESC = String.fromCharCode(27);
let gtm: Gtm;

// A person's own terminal in the product's repo, unless a test says otherwise.
const run = async (cmd: Verb, args: string[], o: Partial<TerminalPorts> = {}) => {
  const [out, err]: [string[], string[]] = [[], []];
  const code = await terminal(gtm, cmd, args, { out: (s) => out.push(s), err: (s) => err.push(s), stdin: () => Promise.resolve(""), harness: null, here: "kitshop", typing: true, color: false, ask: () => Promise.reject(new Error("asked")), ...o });
  return { code, out: out.join("\n"), err: err.join("\n") };
};
const wanted = async (ask: string): Promise<string> => {
  const [r] = JSON.parse((await run("say", ["want", "work", ask, "--json"])).out) as Receipt[];
  if (r?.was !== "waiting") throw new Error(JSON.stringify(r));
  return r.at;
};
const answers = (...typed: string[]) => {
  const asked: string[] = [];
  return { asked, ask: (q: string) => (asked.push(q), Promise.resolve(typed[asked.length - 1] ?? "")) };
};

beforeAll(async () => {
  const { dir } = kitshop();
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
  await gtm.truth.register(dir);
});
afterAll(() => gtm.close());

describe("cofork look", () => {
  it("prints plain lines, with no colour or cursor marks for a pipe", async () => {
    const r = await run("look", []);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/^Kitshop\./);
    expect(r.out).not.toContain(ESC);
    expect(r.err).toBe("");
  });
  it("only ever adds colour to words that are there without it", async () => {
    const [plain, colored] = [await run("look", []), await run("look", [], { color: true })];
    expect(colored.out).toContain(`${ESC}[`);
    expect(colored.out.replaceAll(new RegExp(`${ESC}\\[\\d+m`, "g"), "")).toBe(plain.out);
  });
  it("takes a page by its path, and says less when asked", async () => {
    const r = await run("look", ["/prices", "--brief"]);
    expect(r.out.split("\n")[0]).toMatch(/^\/prices, in Kitshop\./);
    expect(r.out).not.toContain("Can be asked for");
    expect((await run("look", ["/prices"], { here: null })).err).toContain("cofork look acme/page/%2Fprices");
  });
  it("narrows by state, and says which states there are when none match", async () => {
    const some = await run("look", ["--kind", "fact", "--where", "state=drafted", "--json"]);
    const states = new Set((JSON.parse((await run("look", ["--kind", "fact", "--json"])).out) as Seen).groups[0]?.things.map((t) => t.state?.id));
    const [real = ""] = states;
    expect((JSON.parse(some.out) as Seen).groups[0]?.total).toBe(0);
    expect((JSON.parse((await run("look", ["--kind=fact", `--where=state=${real}`, "--json"])).out) as Seen).groups[0]?.total).toBeGreaterThan(0);
    const none = await run("look", ["--kind", "fact", "--where", "state=nonsense"]);
    expect(none.out).toContain("Facts: nothing.");
    expect(none.out).toContain(`The ones there are: ${real} (`);
  });
  it("says what's wrong with a command, on stderr, with one that works", async () => {
    for (const [args, says] of [[["--knid", "x"], /has no --knid.*\nLike this: cofork look/], [["--limit", "lots"], /whole number/], [["--where", "worked"], /--where takes/], [["--kind"], /needs something after it/], [["a", "b"], /One place at a time/], [["nowhere"], /There's kitshop/]] as const) {
      const r = await run("look", [...args]);
      expect(r).toMatchObject({ code: 1, out: "", err: expect.stringMatching(says) as string });
    }
  });
  it("gives the address to answer, when something waits", async () => {
    const at = await wanted("Dust the shelves");
    const r = await run("look", ["--kind", "waiting"]);
    expect(r.out).toContain(`cofork answer ${at}`);
    // What was asked for is the list; the product is one line above it.
    expect(r.out.split("\n\n")[0]?.split("\n")).toHaveLength(1);
  });
});

describe("cofork look --watch", () => {
  const until = async (done: () => boolean) => {
    for (const end = Date.now() + 8000; !done(); ) {
      if (Date.now() > end) throw new Error("nothing came");
      await new Promise((r) => setTimeout(r, 20));
    }
  };
  it("prints only what changed, a line each, and ends when told to", async () => {
    const stop = new AbortController();
    const out: string[] = [];
    const watching = run("look", ["--watch"], { out: (s) => out.push(s), signal: stop.signal });
    await until(() => out.length === 1);
    expect(out[0]).toMatch(/^Kitshop\..*\nFollowing it\./);
    await run("say", ["think", "The shelves look better"]);
    await until(() => out.length > 1);
    stop.abort();
    expect((await watching).code).toBe(0);
    expect(out.slice(1)).toEqual([expect.stringMatching(/^\d+:\d\d [AP]M {2}New, What was said: The shelves look better\. Thought by You, /)]);
  });
  it("gives a script one answer a line", async () => {
    const stop = new AbortController();
    const out: string[] = [];
    const watching = run("look", ["--watch", "--json"], { out: (s) => out.push(s), signal: stop.signal });
    await until(() => out.length === 1);
    await run("say", ["think", "One more"]);
    await until(() => out.length > 1);
    stop.abort();
    await watching;
    for (const l of out) expect((JSON.parse(l) as Seen).protocol).toBe("tract/0");
  });
  it("tells new from changed from gone, and doesn't call a cut list's end gone", () => {
    const t = (id: string, says: string, version = says): Thing => ({ at: `acme/lamp/${id}`, kind: "lamp", name: `Lamp ${id}`, says, version });
    const s = (things: Thing[], more: string | null = null): Seen => ({ protocol: "tract/0", thing: { ...t("0", "Fine."), at: "acme", name: "Acme" }, path: [], version: "", groups: [{ kind: "lamp", label: "Lamps", total: things.length, things, more }] });
    expect(changesBetween(s([t("1", "Lit."), t("2", "Lit.")]), s([t("2", "Out."), t("3", "Lit.")]))).toEqual(["Changed: Lamp 2. Out.", "New, Lamps: Lamp 3. Lit.", "Gone from Lamps: Lamp 1"]);
    expect(changesBetween(s([t("1", "Lit.")]), s([t("3", "Lit.")], "next"))).toEqual(["New, Lamps: Lamp 3. Lit."]);
    expect(changesBetween(s([t("1", "Lit.", "a")]), s([{ ...t("1", "Lit.", "b"), values: [{ id: "oil", label: "Oil", value: 3 }] }]))).toEqual(["Changed, Lamp 1: Oil: 3"]);
  });
});

describe("cofork say", () => {
  it("keeps what was done, said the way a person would", async () => {
    const day = addDays(TODAY, -3);
    const r = await run("say", ["did", "Posted on the forum", "--day", day, "--about", "/prices"]);
    expect(r.out).toMatch(/^Kept: kitshop\/said\/\d+, done on /);
    const [k] = await gtm.statements.list("kitshop", { is: ["did"] });
    expect(k?.s).toMatchObject({ says: "Posted on the forum", day, about: ["kitshop/page/%2Fprices"] });
    expect((await run("say", ["did", "Changed the sign", "--day", "yesterday"])).code).toBe(0);
    expect((await gtm.statements.list("kitshop", { is: ["did"] }))[0]?.s).toMatchObject({ day: addDays(TODAY, -1) });
  });
  it("takes a view, somebody's words and a want", async () => {
    expect((await run("say", ["think", "The price is hard to find", "--about", "/prices"])).code).toBe(0);
    expect((await run("say", ["saw", "Too dear for a kit", "--url", "https://forum.example/t/12"])).code).toBe(0);
    expect((await gtm.statements.list("kitshop", { is: ["saw"] }))[0]?.s).toMatchObject({ from: "forum.example", words: { text: "Too dear for a kit" } });
    const r = await run("say", ["want", "work", "Find why search fell", "--why", "It fell by half"]);
    expect(r.out).toMatch(/^Waiting for a yes: kitshop\/said\/\d+\n\nFind why search fell\n\nWhy: It fell by half\n\nTo undo it: .*\n\nAnswer it with: cofork answer kitshop\/said\/\d+$/s);
  });
  it("takes one back", async () => {
    const [r] = JSON.parse((await run("say", ["think", "A wrong thought", "--json"])).out) as Receipt[];
    expect((await run("say", ["unsay", r?.was === "kept" ? r.at : ""])).code).toBe(0);
    expect((await run("look", ["--kind", "said", "--text", "A wrong thought"])).out).toContain("nothing.");
  });
  it("still takes JSON, here and on stdin", async () => {
    const s = JSON.stringify({ id: "raw-1", space: "kitshop", is: "think", says: "Raw", about: "kitshop" });
    expect((await run("say", [s])).out).toMatch(/^Kept/);
    expect((await run("say", ["-"], { stdin: () => Promise.resolve(`[${s}]`) })).out).toMatch(/^Already here/);
    expect((await run("say", [], { typing: false, stdin: () => Promise.resolve(s) })).out).toMatch(/^Already here/);
  });
  it("shows a right example for whatever was wrong, and keeps nothing", async () => {
    const had = (await gtm.statements.list("kitshop")).length;
    const wrong: [string[], RegExp][] = [
      [[], /cofork say did "Posted/],
      [["posted", "x"], /Nothing is said with "posted"/],
      [["did"], /in quotes\.\nLike this: cofork say did/],
      [["did", "x", "--day", "last week"], /--day is a day like/],
      [["saw", "Too dear"], /--url/],
      [["want"], /What can be asked for there:\n {2}work: /],
      [["want", "fly", "home"], /fly can't be asked for there/],
      [["want", "code", "Move it"], /title, change, why.*--input/s],
      [["answer", "x"], /its own command/],
      [["{nope"], /isn't valid JSON/],
      [["did", "x", "--dya", "today"], /has no --dya/],
    ];
    for (const [args, says] of wrong) expect(await run("say", args)).toMatchObject({ code: 1, out: "", err: expect.stringMatching(says) as string });
    expect((await run("say", ["think", "x"], { here: null })).err).toMatch(/--product/);
    expect((await run("say", ["did", "x", "--day", "2999-01-01"])).out).toMatch(/hasn't happened yet.*\nLike this: cofork say did/);
    expect((await gtm.statements.list("kitshop")).length).toBe(had);
  });
});

describe("cofork answer", () => {
  it("reads the whole plan, then takes a typed yes", async () => {
    const at = await wanted("Sweep the floor\n\nBehind the counter too");
    const { asked, ask } = answers("y", "yes");
    const r = await run("answer", [at], { ask });
    expect(r.code).toBe(0);
    expect(r.out).toContain("Behind the counter too");
    expect(r.out).toContain("To undo it: ");
    // "y" isn't a yes: it's asked for whole.
    expect(asked).toHaveLength(2);
    expect((await run("look", [at])).out).toContain("Done.");
    expect((await gtm.statements.keys()).filter((k) => !k.endedAt)).toEqual([]);
  });
  it("leaves it waiting on Enter, and on anything that's neither", async () => {
    const at = await wanted("Paint the door");
    for (const typed of [[""], ["yeah no", "sure", "ok"]]) expect(await run("answer", [at], answers(...typed))).toMatchObject({ code: 1, out: expect.stringContaining("still waiting") as string });
    expect((await run("look", [at])).out).toContain("Waiting for a yes.");
  });
  it("asks nobody when nobody is typing, and never answers for a person from inside a harness", async () => {
    const at = await wanted("Mend the step");
    expect(await run("answer", [at], { typing: false })).toMatchObject({ code: 1, err: expect.stringContaining(`cofork answer ${at} yes`) as string });
    for (const args of [[at], [at, "yes"]]) expect(await run("answer", args, { harness: "Codex", ask: () => Promise.resolve("yes") })).toMatchObject({ code: 1, err: expect.stringContaining("person's call") as string });
    expect((await run("look", [at])).out).toContain("Waiting for a yes.");
    expect((await run("answer", [at, "no"], { typing: false })).out).toContain("Nothing was done.");
    expect((await run("answer", [at, "yes"])).err).toMatch(/Nothing there is waiting.*Said no/);
  });
});
