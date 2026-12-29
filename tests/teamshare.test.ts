// A product shared through its repo (adr 0027 point 5): the MCP in .mcp.json, the merge rule for the
// .tract file, who said yes by name, the first-touch cap over the team's log, and people kept out of git.

import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { teamTouches } from "../src/core/firsttouch.ts";
import { merge3, type MergeConflict } from "../src/core/merge3.ts";
import { peopleData } from "../src/core/peopledata.ts";
import { memoryStore } from "../src/shared/store.ts";
import { logTouch, mergeTractTexts, peopleInFile, readDoc, touchesOn, updateDoc } from "../src/truth/files.ts";
import { configureDriver, driverMissing, PROJECT_MCP, teammateName, writeAttributes, writeProjectMcp } from "../src/truth/team.ts";

const EXAMPLE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
const CLI = fileURLToPath(new URL("../src/cli.ts", import.meta.url));

let dir: string;
const file = () => join(dir, "strelva.tract");
const git = (...a: string[]) => execFileSync("git", ["-C", dir, "-c", "commit.gpgsign=false", ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const card = (id: string, label: string) => ({ id, kind: "note" as const, label, status: "idea" as const });

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "tract-team-"));
  cpSync(EXAMPLE, dir, { recursive: true });
  git("init", "-q", "-b", "main");
  git("config", "user.name", "Dee Teammate");
  git("config", "user.email", "dee@example.com");
});

describe("the merge rule for the .tract file", () => {
  const commitAll = (msg: string) => {
    git("add", "-A");
    git("commit", "-q", "-m", msg);
  };
  const setUp = () => {
    expect(writeAttributes(dir)).toBe("added");
    expect(writeAttributes(dir)).toBe("already");
    expect(driverMissing(dir)).toBe(true);
    expect(configureDriver(dir, process.execPath, CLI)).toBe("added");
    expect(driverMissing(dir)).toBe(false);
    // Written once, the file is in the shape every write leaves it in.
    updateDoc(file(), () => undefined);
    commitAll("base");
  };

  it("merges two branches that each edited the file, field by field, through git", () => {
    setUp();
    git("checkout", "-q", "-b", "ana");
    updateDoc(file(), (d) => {
      d.board.nodes.push(card("ana-card", "Ana's channel"));
      d.promise = "Sell what your agent builds to the next fifty clients, safely.";
      d.touches.push({ on: "2026-12-16", community: "reddit.com/r/selfhosted", by: "Ana", id: "a1" });
    });
    commitAll("ana's edits");
    git("checkout", "-q", "main");
    git("checkout", "-q", "-b", "ben");
    updateDoc(file(), (d) => {
      d.board.nodes.push(card("ben-card", "Ben's channel"));
      d.facts.push({ id: "ben-fact", says: "Every change has an undo." });
      d.touches.push({ on: "2026-12-16", community: "reddit.com/r/selfhosted", by: "Ana", id: "b1" });
    });
    commitAll("ben's edits");
    // Plain git can't: both appended to the same places in one file.
    const base = git("show", "main:strelva.tract");
    const ours = git("show", "ben:strelva.tract");
    const theirs = git("show", "ana:strelva.tract");
    for (const [n, t] of [["o", base], ["a", ours], ["b", theirs]] as const) writeFileSync(join(dir, `.${n}`), t);
    expect(spawnSync("git", ["merge-file", "-p", join(dir, ".a"), join(dir, ".o"), join(dir, ".b")], { encoding: "utf8" }).status).toBeGreaterThan(0);

    git("merge", "-q", "--no-edit", "ana");
    const d = readDoc(file());
    expect(d.board.nodes.map((n) => n.id)).toEqual(expect.arrayContaining(["ana-card", "ben-card"]));
    expect(d.facts.some((f) => f.id === "ben-fact")).toBe(true);
    expect(d.promise).toBe("Sell what your agent builds to the next fifty clients, safely.");
    // Two touches logged on two branches stay two: each line has its own id.
    expect(d.touches).toHaveLength(2);
    expect(readFileSync(file(), "utf8")).not.toMatch(/^<<<<<<<|^>>>>>>>/m);
  });

  it("leaves a field both branches changed differently to the person: conflict markers, and the merge stops", () => {
    setUp();
    git("checkout", "-q", "-b", "ana");
    updateDoc(file(), (d) => void (d.promise = "Ana's promise."));
    commitAll("ana");
    git("checkout", "-q", "main");
    updateDoc(file(), (d) => void (d.promise = "Ben's promise."));
    commitAll("ben");
    const r = spawnSync("git", ["-C", dir, "-c", "commit.gpgsign=false", "merge", "--no-edit", "ana"], { encoding: "utf8" });
    expect(r.status).not.toBe(0);
    expect(`${r.stdout}${r.stderr}`).toMatch(/Both branches changed promise/);
    const text = readFileSync(file(), "utf8");
    expect(text).toMatch(/^<<<<<<< ours$/m);
    expect(text).toContain("Ana's promise.");
    expect(text).toContain("Ben's promise.");
  });

  it("merges each GTM's cards with that GTM's, whichever GTM each branch had open", () => {
    updateDoc(file(), (d) => void (d.pages = [{ id: "main", name: "Main" }, { id: "landlords", name: "Landlords", board: { nodes: [card("l1", "A landlord forum")], edges: [] } }]));
    const base = readFileSync(file(), "utf8");
    // Ours opened Landlords and added a card there; theirs stayed on main and added one to main.
    updateDoc(file(), (d) => {
      const main = d.board;
      const l = d.pages.find((p) => p.id === "landlords");
      d.board = { ...(l?.board ?? { nodes: [], edges: [] }), nodes: [...(l?.board?.nodes ?? []), card("l2", "Another forum")] };
      d.pages = d.pages.map((p) => (p.id === "main" ? { ...p, board: main } : { id: p.id, name: p.name }));
      d.page = "landlords";
    });
    const ours = readFileSync(file(), "utf8");
    writeFileSync(file(), base);
    updateDoc(file(), (d) => d.board.nodes.push(card("m1", "Main's new card")));
    const theirs = readFileSync(file(), "utf8");
    const r = mergeTractTexts(base, ours, theirs);
    if (!r.ok) throw new Error(r.why);
    writeFileSync(file(), r.text);
    const d = readDoc(file());
    expect(d.page).toBe("landlords");
    expect(d.board.nodes.map((n) => n.id)).toEqual(["l1", "l2"]);
    expect(d.pages.find((p) => p.id === "main")?.board?.nodes.map((n) => n.id)).toContain("m1");
  });

  it("merges plain data: keyed lists by id, logs as multisets, a pair of numbers as one value", () => {
    const c: MergeConflict[] = [];
    expect(merge3({ l: [{ id: "a", x: 1 }] }, { l: [{ id: "a", x: 2 }, { id: "b" }] }, { l: [{ id: "c" }, { id: "a", x: 1 }] }, "", c)).toEqual({ l: [{ id: "c" }, { id: "a", x: 2 }, { id: "b" }] });
    expect(merge3({ log: [{ on: 1 }] }, { log: [{ on: 1 }, { on: 2 }] }, { log: [{ on: 1 }, { on: 3 }] }, "", c)).toEqual({ log: [{ on: 1 }, { on: 2 }, { on: 3 }] });
    // A card one side removed and the other changed is a conflict, not a silent loss.
    merge3({ l: [{ id: "a", x: 1 }] }, { l: [] }, { l: [{ id: "a", x: 2 }] }, "", c);
    merge3({ at: [0, 0] }, { at: [1, 0] }, { at: [0, 1] }, "", c);
    expect(c.map((x) => x.path)).toEqual(["l[a]", "at"]);
  });
});

describe("the MCP for every clone", () => {
  it("adds cofork to .mcp.json beside the servers already there, and never overwrites one", () => {
    writeFileSync(join(dir, ".mcp.json"), JSON.stringify({ mcpServers: { other: { command: "x" } }, note: "kept" }));
    expect(writeProjectMcp(dir)).toBe("added");
    const j = JSON.parse(readFileSync(join(dir, ".mcp.json"), "utf8")) as { mcpServers: Record<string, unknown>; note: string };
    expect(j).toMatchObject({ note: "kept", mcpServers: { other: { command: "x" }, cofork: PROJECT_MCP } });
    expect(writeProjectMcp(dir)).toBe("already");
    writeFileSync(join(dir, ".mcp.json"), JSON.stringify({ mcpServers: { tract: { command: "mine" } } }));
    expect(writeProjectMcp(dir)).toBe("kept");
    writeFileSync(join(dir, ".mcp.json"), "{ not json");
    expect(writeProjectMcp(dir)).toBe("unreadable");
    expect(readFileSync(join(dir, ".mcp.json"), "utf8")).toBe("{ not json");
  });

  it("replaces the entry written before the rename, and leaves one the person wrote", () => {
    const before = { type: "stdio", command: "sh", args: ["-c", "command -v tract >/dev/null 2>&1 && exec tract mcp || exec npx -y tract-gtm mcp"] };
    writeFileSync(join(dir, ".mcp.json"), JSON.stringify({ mcpServers: { other: { command: "x" }, tract: before } }));
    expect(writeProjectMcp(dir)).toBe("added");
    expect(JSON.parse(readFileSync(join(dir, ".mcp.json"), "utf8"))).toEqual({ mcpServers: { other: { command: "x" }, cofork: PROJECT_MCP } });
    const mine = JSON.stringify({ mcpServers: { cofork: { command: "mine" } } });
    writeFileSync(join(dir, ".mcp.json"), mine);
    expect(writeProjectMcp(dir)).toBe("kept");
    expect(readFileSync(join(dir, ".mcp.json"), "utf8")).toBe(mine);
  });

  it("runs this computer's cofork when it has one, else the published package", () => {
    expect(PROJECT_MCP.args.join(" ")).toMatch(/command -v cofork .* exec cofork mcp \|\| exec npx -y cofork mcp/);
  });
});

describe("who said yes", () => {
  let gtm: Gtm;
  beforeEach(async () => {
    gtm = await createGtm(await memoryStore());
    await gtm.truth.register(dir);
  });
  afterEach(async () => {
    await gtm.close();
  });

  it("is the teammate's git name, on an approval, a kill and a merge", async () => {
    expect(teammateName(dir)).toBe("Dee Teammate");
    await gtm.assets.save("strelva", "launch", { kind: "post", title: "Launch", body: "Strelva puts the owner's yes on every change your agent makes for a client." });
    const a = (await gtm.assets.list("strelva")).find((x) => x.id === "launch");
    const yes = await gtm.assets.approve("strelva", "launch", a?.hash ?? "", "short on purpose", a?.reads);
    expect(yes.approved?.by).toBe("Dee Teammate");
    expect(readDoc(file()).assets.launch?.approved?.by).toBe("Dee Teammate");

    const offer = await gtm.truth.offer("strelva");
    await gtm.truth.setBet("strelva", { stage: "killed", says: "Agencies pay", primary: "", test: null, count: null, log: [...(offer.bet?.log ?? []), { on: "2026-12-16", stage: "killed", why: "nobody paid" }] });
    expect(readDoc(file()).bet?.log.at(-1)).toMatchObject({ stage: "killed", by: "Dee Teammate" });
    expect((await gtm.truth.pages("strelva")).pages[0]?.bet?.killedBy).toBe("Dee Teammate");

    updateDoc(file(), (d) => void (d.pages = [{ id: "main", name: "Main" }, { id: "landlords", name: "Landlords" }]));
    await gtm.truth.mergePage("strelva", "landlords", "2026-12-16", "Ana paid");
    expect(readDoc(file()).pages.find((p) => p.id === "landlords")?.merged).toEqual({ on: "2026-12-16", why: "Ana paid", by: "Dee Teammate" });
    expect((await gtm.branches("strelva")).find((b) => b.id === "landlords")?.verdict.says).toBe("Merged into main 2026-12-16 by Dee Teammate");
  });
});

describe("the first-touch cap across the team", () => {
  it("counts teammates' logged touches and this computer's deliveries, never one touch twice", () => {
    const lines = [
      { community: "r/a", by: "Dee" },
      { community: "r/a", by: "Dee" },
      { community: "r/a", by: "Ana" },
      { community: "r/b", by: "Ana" },
    ];
    // Dee's two lines are the two deliveries on this computer.
    expect(teamTouches({ "r/a": 2 }, lines, "Dee")).toEqual({ "r/a": 3, "r/b": 1 });
    // Sent from Dee's other computer: the lines count, though this one has none.
    expect(teamTouches({}, lines, "Dee")).toEqual({ "r/a": 3, "r/b": 1 });
    expect(teamTouches({ "r/c": 4 }, [], "Dee")).toEqual({ "r/c": 4 });
  });

  it("logs a touch as a day, a community and a teammate, and drops lines older than a month", () => {
    logTouch(file(), { on: "2026-10-01", community: "reddit.com/r/old", by: "Dee" });
    logTouch(file(), { on: "2026-12-16", community: "reddit.com/r/selfhosted", by: "Dee" });
    expect(readDoc(file()).touches).toEqual([{ on: "2026-12-16", community: "reddit.com/r/selfhosted", by: "Dee", id: expect.stringMatching(/^[a-f0-9]{10}$/) }]);
    expect(touchesOn(file(), "2026-12-16")).toHaveLength(1);
    expect(readFileSync(file(), "utf8")).toMatch(/touches:\n {2}- on: "?2026-12-16"?\n {4}community: reddit.com\/r\/selfhosted\n {4}by: Dee\n {4}id: "?[a-f0-9]{10}"?\n$/);
  });
});

describe("people stay out of git", () => {
  const own = { names: ["strelva", "Strelva"], domains: ["strelva.dev"] };
  const kinds = (doc: unknown) => peopleData(doc, own).map((f) => `${f.kind}:${f.found}`);

  it("finds an address, a handle, a profile link and a quote with a name on it", () => {
    expect(kinds({ assets: { a: { body: "Dee wrote: “I lose a day every time a client asks for a change”" } } })).toEqual(["quote:Dee wrote: “I lose a day every time a client asks for a change”"]);
    expect(kinds({ x: "“We pay for this yesterday if it works” — Sam Lee" })).toEqual(["quote:“We pay for this yesterday if it works” — Sam Lee"]);
    expect(kinds({ x: "Write to dee.k@gmail.com" })).toEqual(["email:dee.k@gmail.com"]);
    expect(kinds({ x: "thanks @deekay for the idea" })).toEqual(["handle:@deekay"]);
    expect(kinds({ url: "https://x.com/deekay/status/123" })).toEqual(["handle:https://x.com/deekay"]);
    expect(kinds({ x: "see u/throwaway_42 on reddit" })).toEqual(["handle:u/throwaway_42"]);
    expect(kinds({ url: "https://www.linkedin.com/in/dee-kay" })).toEqual(["handle:https://www.linkedin.com/in/dee-kay"]);
  });

  it("allows the product's own contact address and handle, teammates' names, code, and unnamed words", () => {
    expect(kinds({ body: "Questions? hello@anywhere.io or dee@strelva.dev. Follow @strelva_dev." })).toEqual([]);
    expect(kinds({ approved: { by: "Dee Teammate" }, merged: { by: "Ana" } })).toEqual([]);
    expect(kinds({ confirmed: { excerpt: "@media (min-width: 40rem) { … } contact: ops-lead@client.com" }, proof: "src/x.ts#@decorator" })).toEqual([]);
    expect(kinds({ body: "You said you “tried sealing the area where we thought”. Did that help?", deps: "@types/node and @scope/pkg" })).toEqual([]);
    expect(kinds({ body: "Owners said “we can't hand our clients an agent” in every call." })).toEqual([]);
    expect(kinds({ x: "A post on https://reddit.com/r/selfhosted/comments/abc/title" })).toEqual([]);
  });

  it("reads the real file: the fixture holds none, and a buyer's address in copy is found", () => {
    expect(peopleInFile(file())).toEqual([]);
    updateDoc(file(), (d) => void (d.assets.ask = { kind: "post", title: "", body: "Hi dana.r@agencyco.com, would an owner's yes help?" }));
    expect(peopleInFile(file()).map((f) => [f.kind, f.path])).toEqual([["email", "assets.ask.body"]]);
  });
});
