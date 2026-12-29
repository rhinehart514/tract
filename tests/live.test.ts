// A page made in a workspace, put where anyone can open it, with a person's yes (src/env/live.ts), on a
// GitHub made of a few maps: every call the real program would get is answered here.

import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { carries, linksIn, needsTract, othersIn, readyPage } from "../src/core/live.ts";
import { createEnv, type Env } from "../src/env/index.ts";
import { liveNameOf, pageMark, watchLive } from "../src/env/live.ts";
import type { Speaker } from "../src/env/said.ts";
import { newId } from "../src/protocol/client.ts";
import { makeKey, signAnswer } from "../src/protocol/sign.ts";
import type { Receipt, Statement, Thing } from "../src/protocol/types.ts";
import { memoryStore } from "../src/shared/store.ts";
import type { Hosting } from "../src/signal/live.ts";

const html = '<!doctype html><html><head><title>Kits</title></head><body><h1>Find the hole</h1><a href="https://buy.stripe.com/abc?x=1&amp;y=2">Buy, $49</a><a href="https://example.com/help">Help</a></body></html>';

describe("the page as it goes out", () => {
  it("its links carry its name, a payment link the way Stripe hands it back", () => {
    const out = readyPage(html, { ref: "kit-page", mark: "m1", title: "Kits" });
    expect(linksIn(out)).toEqual(["https://buy.stripe.com/abc?x=1&y=2&ref=kit-page&client_reference_id=kit-page", "https://example.com/help?ref=kit-page"]);
    expect(carries(out, "m1")).toBe(true);
    expect(carries(out, "m2")).toBe(false);
    expect(out.startsWith("<!doctype html><html><head><meta")).toBe(true);
    expect(out.match(/<title/g)).toHaveLength(1);
  });
  it("a payment link copied from an older page counts here; somebody else's code is left alone and said", () => {
    const links = linksIn(readyPage('<a href="https://buy.stripe.com/a?ref=old&client_reference_id=old">Buy</a><a href="https://shop.example/?ref=ann20">Shop</a>', { ref: "new-page", mark: "m", title: "x" }));
    expect(links).toEqual(["https://buy.stripe.com/a?ref=new-page&client_reference_id=new-page", "https://shop.example/?ref=ann20"]);
    expect(othersIn(links, "new-page")).toEqual(["ann20"]);
  });
  it("a bare scrap of a page is made whole", () => expect(readyPage("<h1>Hi</h1>", { ref: "a-b", mark: "m", title: "A <b>" })).toBe('<!doctype html><meta charset="utf-8"><meta name="tract-page" content="m"><title>A &lt;b></title><meta name="viewport" content="width=device-width, initial-scale=1"><h1>Hi</h1>'));
  it("one that talks to Cofork can't leave", () => {
    expect(needsTract("<script>await tract.ready()</script>")).toBe(true);
    expect(needsTract("<p>We extract. Ready when you are.</p>")).toBe(false);
  });
});

describe("going live", () => {
  const root = mkdtempSync(join(tmpdir(), "tract-live-test-"));
  const repos = new Map<string, { id: number; file?: string; pages?: boolean }>([["mine-already", { id: 7, file: "precious" }]]);
  let ids = 100;
  let online = true;
  // Said yes to and taken, but what's shown stays as it was: a slow host.
  let stuck: string | null = null;
  const gone = new Set<string>();
  let late = false;
  const ran: string[] = [];
  const ok = (text: string) => Promise.resolve({ ok: true, text });
  const bad = (text: string) => Promise.resolve({ ok: false, text });
  const hosting: Hosting = {
    has: (p) => (p === "gh" ? "/bin/gh" : null),
    wait: () => Promise.resolve(),
    open(url) {
      if (!online) return Promise.reject(new Error("nothing answered"));
      if (gone.has(url.split("?")[0] ?? "")) return Promise.resolve({ status: 404, text: "" });
      const name = /^https:\/\/ann\.github\.io\/([^/]+)\//.exec(url)?.[1];
      if (name === undefined) return Promise.resolve({ status: 200, text: "a site" });
      const r = repos.get(name);
      return Promise.resolve(r?.pages && !late ? { status: 200, text: stuck ?? r.file ?? "" } : { status: 404, text: "" });
    },
    run({ args }) {
      ran.push(args.join(" "));
      const path = args.find((a) => /^(repos|user)/.test(a)) ?? "";
      const put = args.includes("PUT") || args.includes("POST");
      const body = args.includes("--input") ? (JSON.parse(readFileSync(args[args.indexOf("--input") + 1] ?? "", "utf8")) as { name?: string; content?: string; sha?: string }) : {};
      if (path === "user") return ok("ann\n");
      if (path === "user/repos") return repos.set(body.name ?? "", { id: ++ids }), ok(`${ids}\n`);
      const [, name = "", rest = ""] = /^repos\/ann\/([^/]+)\/?(.*)$/.exec(path) ?? [];
      const r = repos.get(name);
      if (!r) return bad("gh: Not Found (HTTP 404)");
      if (!rest) return ok(args.at(-1) === ".default_branch" ? "main\n" : `${r.id}\n`);
      if (rest === "contents/index.html") {
        if (!put) return r.file === undefined ? bad("HTTP 404") : ok("sha1\n");
        if (r.file !== undefined && body.sha !== "sha1") return bad("sha wasn't supplied");
        r.file = Buffer.from(body.content ?? "", "base64").toString();
        return ok("{}");
      }
      if (put) r.pages = true;
      return r.pages ? ok(`https://ann.github.io/${name}/\n`) : bad("HTTP 404");
    },
  };
  let gtm: Gtm;
  let env: Env;
  let person: Speaker;
  let key: CryptoKey;
  const agent: Speaker = { key: "1", who: { name: "Codex", is: "agent" }, publicKey: "", reads: null, speaks: null, people: null };
  const one = async (from: Speaker, s: Record<string, unknown>): Promise<Receipt> => (await env.say([{ id: newId(), space: "kit", ...s } as Statement], from))[0] as Receipt;
  const ask = (act: string, on: string, input: Record<string, unknown> = {}) => one(agent, { is: "want", act, on, input });
  const yes = async (r: Receipt): Promise<Receipt> => {
    if (r.was !== "waiting") throw new Error(`not waiting: ${JSON.stringify(r)}`);
    const a = { to: r.at, yes: true, digest: r.digest };
    return one(person, { is: "answer", ...a, signed: await signAnswer(key, a) });
  };
  const thing = async (at: string): Promise<Thing> => (await env.look({ at }, person)).thing as Thing;
  const put = (id: string, page: string, more: Record<string, unknown> = {}) => ask("arrange", "kit/workspace/main", { ops: [{ put: { id, shows: "preview", name: `Page ${id}`, html: page, ...more } }] });
  const surface = (id: string) => `kit/surface/main.${id}`;
  beforeAll(async () => {
    process.env.TRACT_FOLDER = join(root, "businesses");
    gtm = await createGtm(await memoryStore(), () => Promise.resolve([]), { hosting });
    env = createEnv(gtm);
    const k = await makeKey();
    key = k.key.privateKey;
    person = (await gtm.statements.speaker((await gtm.statements.addKey({ name: "Ann", is: "person", publicKey: k.public })).token)) as Speaker;
    const { startFolder } = await import("../src/truth/start.ts");
    await gtm.truth.register(startFolder("Kit", []));
    await put("offer", html);
  });
  afterAll(async () => {
    delete process.env.TRACT_FOLDER;
    await gtm.close();
    rmSync(root, { recursive: true, force: true });
  });

  it("is offered on the page itself, filled in: its version, a name and the hosts that are here", async () => {
    const c = (await thing(surface("offer"))).can?.find((x) => x.act === "go-live");
    const p = (c?.input as { properties: Record<string, { enum?: string[]; default?: string }> }).properties;
    expect([p.page?.default, p.name?.default, p.host?.enum]).toEqual([pageMark(html), "kit-page-offer", ["github"]]);
  });
  it("waits for a yes, and nothing runs before it", async () => {
    const r = await ask("go-live", surface("offer"), { name: "kit-offer", host: "github", page: pageMark(html) });
    expect(r.was).toBe("waiting");
    expect(ran).toEqual([]);
    if (r.was === "waiting") expect(r.plan.shows).toMatch(/anyone can open it.*GitHub[\s\S]*doesn't allow a shop[\s\S]*version [0-9a-f]{16}/);
    const done = await yes(r);
    expect(done).toMatchObject({ was: "done" });
    expect("says" in done && done.says).toMatch(/It's live at https:\/\/ann\.github\.io\/kit-offer\/\. It's the page you said yes to, and all 2 of its links open/);
    expect(await thing("kit/live/kit-offer")).toMatchObject({ state: { id: "up" }, open: { url: "https://ann.github.io/kit-offer/" } });
    expect((await thing("kit/workspace/main")).more?.some((l) => l.startsWith("Live: "))).toBe(true);
  });
  it("counts what comes back by its name", async () => {
    await gtm.recordOutcome({ product: "kit", ref: "kit-offer", kind: "payment", value: 49, currency: "USD", source: "Stripe", observedAt: "2026-12-29", createdBy: "you" });
    expect((await thing("kit/live/kit-offer")).says).toMatch(/\$49/);
  });
  it("a yes is over that version only", async () => {
    const r = await ask("go-live", surface("offer"), { name: "kit-offer", host: "github", page: pageMark(html) });
    await put("offer", html.replace("$49", "$4,900"));
    expect(JSON.stringify(await yes(r))).toMatch(/changed since/);
    expect(repos.get("kit-offer")?.file).toContain("Buy, $49<");
  });
  it("never writes over what somebody already had by that name", async () => {
    await put("other", html);
    const r = await yes(await ask("go-live", surface("other"), { name: "mine-already", host: "github", page: pageMark(html) }));
    expect(JSON.stringify(r)).toMatch(/already something called mine-already/);
    expect(repos.get("mine-already")?.file).toBe("precious");
    expect((await env.look({ at: "kit", kind: "live" }, person)).groups[0]?.total).toBe(1);
  });
  it("says it isn't showing yet, and notices when it is", async () => {
    late = true;
    await put("slow", html);
    expect(JSON.stringify(await yes(await ask("go-live", surface("slow"), { name: "kit-slow", host: "github", page: pageMark(html) })))).toMatch(/isn't showing yet/);
    expect((await thing("kit/live/kit-slow")).state?.id).toBe("going");
    late = false;
    expect(JSON.stringify(await ask("check-live", "kit/live/kit-slow"))).toMatch(/the page you said yes to/);
    expect((await thing("kit/live/kit-slow")).state?.id).toBe("up");
  });
  it("sees a dead link, and a page that stopped opening, without being asked", async () => {
    gone.add("https://example.com/help");
    expect(JSON.stringify(await ask("check-live", "kit/live/kit-slow"))).toMatch(/a link on it doesn't open: https:\/\/example\.com\/help/);
    gone.add("https://ann.github.io/kit-slow/");
    const l = await gtm.live.read("kit-slow");
    if (!l) throw new Error("not there");
    await gtm.live.found(l, "up", l.says, new Date(Date.now() - 7 * 3_600_000));
    const heard: string[] = [];
    const w = watchLive(gtm, (x) => heard.push(`${x.name} ${x.state}`));
    await w.pass();
    w.stop();
    expect(heard).toEqual(["kit-slow down"]);
  });
  it("a failure past the most a surface draws is still said, to a screen and to a glance", async () => {
    await ask("arrange", "kit/workspace/main", { ops: [{ put: { id: "one", shows: "list", name: "One", look: { kind: "live", limit: 1, order: { by: "name", up: true } } } }] });
    const seen = await env.look({ at: "kit/workspace/main" }, person);
    const g = seen.groups.find((x) => x.kind === "one");
    expect([g?.things.map((t) => t.name), g?.brief?.quiet]).toEqual([["Page offer"], false]);
    expect(g?.brief?.must).toEqual([expect.objectContaining({ why: "failed", at: "kit/live/kit-slow" })]);
    expect(seen.thing?.more?.find((l) => l.startsWith("One: "))).toMatch(/Page slow: doesn't open/);
  });
  it("comes down with a yes, and says so to whoever opens it", async () => {
    expect(JSON.stringify(await yes(await ask("take-down", "kit/live/kit-offer")))).toMatch(/It's down/);
    expect(repos.get("kit-offer")?.file).toContain("has been taken down");
    expect((await thing("kit/live/kit-offer")).state?.id).toBe("away");
  });
  const live = async (id: string): Promise<void> => {
    await put(id, html);
    expect(JSON.stringify(await yes(await ask("go-live", surface(id), { name: `kit-${id}`, host: "github", page: pageMark(html) })))).toMatch(/It's live/);
  };
  it("never says a page is down before that's been seen", async () => {
    await live("sticky");
    stuck = repos.get("kit-sticky")?.file ?? "";
    expect(JSON.stringify(await yes(await ask("take-down", "kit/live/kit-sticky")))).toMatch(/may still show/);
    const t = await thing("kit/live/kit-sticky");
    expect([t.state?.id, t.can?.some((c) => c.act === "take-down")]).toEqual(["coming", true]);
    expect((await gtm.live.due(Date.now() + 11 * 60_000)).some((l) => l.name === "kit-sticky")).toBe(true);
    stuck = null;
    await ask("check-live", "kit/live/kit-sticky");
    expect((await thing("kit/live/kit-sticky")).state?.id).toBe("away");
  });
  it("won't write over a place that isn't the one it made, though the name is the same", async () => {
    await live("swap");
    repos.set("kit-swap", { id: 9000, file: "my own site", pages: true });
    expect(JSON.stringify(await yes(await ask("take-down", "kit/live/kit-swap")))).toMatch(/Cofork didn't put it there/);
    expect(repos.get("kit-swap")?.file).toBe("my own site");
    expect((await thing("kit/live/kit-swap")).state?.id).not.toBe("away");
  });
  it("won't say it's down, or put up a second, when it's signed in to another account", async () => {
    await live("moved");
    const r = repos.get("kit-moved");
    stuck = r?.file ?? "";
    // This account has nothing by that name, while the page is still up on the other one.
    const run = hosting.run;
    hosting.run = (o) => (o.args.some((a) => a.startsWith("repos/ann/kit-moved")) ? bad("HTTP 404") : run(o));
    expect(JSON.stringify(await yes(await ask("take-down", "kit/live/kit-moved")))).toMatch(/not on the GitHub account/);
    hosting.run = run;
    stuck = null;
    expect((await thing("kit/live/kit-moved")).state?.id).toBe("up");
  });
  it("one at a time: a take-down can't cross a publish of the same name", async () => {
    await live("race");
    const l = await gtm.live.read("kit-race");
    if (!l) throw new Error("not there");
    const t = await gtm.live.turn(l);
    if (typeof t === "string") throw new Error(t);
    expect(await gtm.live.turn(l)).toBe("busy");
    expect(await gtm.live.turn({ ...l, space: "other" })).toBe("taken");
    expect(JSON.stringify(await yes(await ask("take-down", "kit/live/kit-race")))).toMatch(/just now/);
    expect(await gtm.live.found(l, "down", "no")).toBe(false);
    await t.end();
    // One whose turn is over can't write any more.
    await t.keep({ ...l, says: "late" });
    expect((await gtm.live.read("kit-race"))?.says).not.toBe("late");
  });
  it("one that stopped halfway is noticed, and a computer that's offline says nothing about the page", async () => {
    await live("half");
    const l = await gtm.live.read("kit-half");
    if (!l) throw new Error("not there");
    const t = await gtm.live.turn(l);
    if (typeof t === "string") throw new Error(t);
    await t.keep({ ...l, mark: "ab12", before: l.mark, state: "going", checked: "" });
    await t.end();
    await ask("check-live", "kit/live/kit-half");
    expect(await thing("kit/live/kit-half")).toMatchObject({ state: { id: "going" }, says: expect.stringMatching(/version before/) as string });
    online = false;
    expect(JSON.stringify(await ask("check-live", "kit/live/kit-race"))).toMatch(/isn't online/);
    online = true;
    expect((await thing("kit/live/kit-race")).state?.id).toBe("up");
  });
  it("says how many links it opened when it didn't open them all", async () => {
    const many = `<h1>Links</h1>${Array.from({ length: 50 }, (_, i) => `<a href="https://example.com/${i}">x</a>`).join("")}`;
    await put("links", many);
    expect(JSON.stringify(await yes(await ask("go-live", surface("links"), { name: "kit-links", host: "github", page: pageMark(many) })))).toMatch(/the first 40 of its 50 links open/);
  });
  it("won't take a page that asks Cofork for things, or a host that isn't here", async () => {
    await put("asks", "<script>tract.look({})</script>");
    expect((await thing(surface("asks"))).can?.some((c) => c.act === "go-live")).toBe(false);
    expect(JSON.stringify(await ask("go-live", surface("asks"), { name: "kit-asks", host: "github", page: "0".repeat(16) }))).toMatch(/nobody out there can answer/);
    expect(JSON.stringify(await ask("go-live", surface("other"), { name: "kit-other", host: "vercel", page: pageMark(html) }))).toMatch(/npm i -g vercel/);
  });
  it("makes a name out of whatever it's called", () => expect(liveNameOf("kit", "Crème brûlée: $9!")).toBe("kit-creme-brulee-9"));
});
