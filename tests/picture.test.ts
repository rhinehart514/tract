// The whole product as one picture (src/core/picture.ts), what's known about each piece of it
// (src/env/picture.ts), and coding agents shown as their own word. The product here is made up.

import type { Shape } from "../src/core/shape.ts";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { NO_WORDS, wordsOn } from "../src/core/pagewords.ts";
import { tablesAsked, tablesIn, type Piece } from "../src/core/picture.ts";
import { sentenceOf, stateOf, type Facts, type Whole } from "../src/core/picturefacts.ts";
import { createEnv, type Env } from "../src/env/index.ts";
import type { Speaker } from "../src/env/said.ts";
import { newId } from "../src/protocol/client.ts";
import type { Receipt, Thing } from "../src/protocol/types.ts";
import { memoryStore } from "../src/shared/store.ts";
import { claudeSessions, createSessions, merged, t3Threads, type Seen, type Session } from "../src/signal/sessions.ts";
import { createShipping, type Shipping } from "../src/truth/shipping.ts";
import { sessionFromEnv } from "../src/mcp/thread.ts";

const FIXTURE = fileURLToPath(new URL("fixtures/strelva", import.meta.url));
const claude: Speaker = { key: "mcp:Claude Code", who: { name: "Claude Code", is: "agent" }, publicKey: "", reads: null, speaks: null, people: null };
const me: Speaker = { key: "person:me", who: { name: "Me", is: "person" }, publicKey: "a key", reads: null, speaks: null, people: null };
const FILES: Record<string, string> = {
  "package.json": JSON.stringify({ name: "sample", dependencies: { next: "16", resend: "4", stripe: "18" } }),
  "next.config.ts": "export default {};",
  "tsconfig.json": JSON.stringify({ compilerOptions: { paths: { "@/*": ["./*"] } } }),
  "vercel.json": JSON.stringify({ crons: [{ path: "/api/cron/remind", schedule: "0 9 * * *" }] }),
  "prisma/schema.prisma": "model Order {\n id Int @id\n}\nmodel Report {\n id Int @id\n}\n",
  "app/layout.tsx": `import { Nav } from "@/components/nav";\nexport default function L({ children }) { return <body><Nav />{children}</body>; }`,
  "components/nav.tsx": `export const Nav = () => <nav><button>Menu</button></nav>;`,
  "app/page.tsx": `export default function Page() { return <main><h1>Requests handled the day they arrive</h1><p>Say what you need and it is done.</p><Button>Start a request</Button></main>; }`,
  "app/orders/page.tsx": `import { remind } from "@/lib/email";\nexport default function Page() { remind(); return <h1>Your orders</h1>; }`,
  "app/orders/[id]/page.tsx": `import { db } from "@/lib/db";\nexport default async function Page() { await db.order.findMany(); return <h1>One order</h1>; }`,
  "app/reports/page.tsx": `export default function Page() { return <h1>{title}</h1>; }`,
  "app/pricing/page.tsx": `import { remind } from "@/lib/email";\nexport default function Page() { remind(); return <><h1>One price</h1><b>$29/mo</b></>; }`,
  "app/api/cron/remind/route.ts": `import { remind } from "@/lib/email";\nexport const GET = () => remind();`,
  "lib/email.ts": `import { Resend } from "resend";\nexport const remind = () => new Resend("x");`,
  "lib/db.ts": "export const db = {};",
};

let root: string;
let dir: string;
let gtm: Gtm;
let env: Env;
let seen: Seen;
let shipping: Shipping;
const git = (...a: string[]) => execFileSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@example.com", ...a], { encoding: "utf8" }).trim();
const write = (f: string, text: string) => {
  mkdirSync(dirname(join(dir, f)), { recursive: true });
  writeFileSync(join(dir, f), text);
};
interface Shown { sort: string; note: string; pieces: Piece[]; facts: Record<string, Facts>; whole: Whole; shape: Shape }
const picture = async (): Promise<{ thing: Thing; data: Shown }> => {
  const thing = (await env.look({ at: "shop", kind: "picture" }, me)).groups[0]?.things[0];
  if (!thing) throw new Error("no picture");
  return { thing, data: thing.data as unknown as Shown };
};
// What changed is read behind what's shown, so a screen asks again; so does this.
const until = async <T>(read: () => Promise<T>, is: (v: T) => boolean): Promise<T> => {
  const end = Date.now() + 15_000;
  for (;;) {
    const v = await read();
    if (is(v)) return v;
    if (Date.now() > end) throw new Error(`never came: ${JSON.stringify(v).slice(0, 1500)}`);
    await new Promise((r) => setTimeout(r, 150));
  }
};
const say = async (from: Speaker, act: string, input: Record<string, unknown>): Promise<Receipt> => {
  const [r] = await env.say([{ id: newId(), space: "shop", is: "want", act, input }], from);
  if (!r) throw new Error("no receipt");
  return r;
};
const coders = async () => ((await env.look({ at: "shop", kind: "coder" }, me)).groups[0]?.things ?? []);
const session = (o: Partial<Session>): Session => ({ ids: ["claude:a"], agent: "Claude Code", app: "", title: "", doing: "running", dir, branch: "", since: "", open: "", ...o });

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), "tract-picture-"));
  dir = join(root, "shop");
  seen = { sessions: [], read: ["Claude Code"], silent: [] };
  shipping = { merges: [], checks: { is: "unknown" }, live: null, after: null, github: "no-remote" };
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([]), { sessions: () => Promise.resolve(seen), shipping: () => Promise.resolve(shipping) });
  cpSync(FIXTURE, dir, { recursive: true });
  writeFileSync(join(dir, "strelva.tract"), readFileSync(join(dir, "strelva.tract"), "utf8").replace("product: strelva", "product: shop"));
  for (const [f, text] of Object.entries(FILES)) write(f, text);
  git("init", "-q", "-b", "main");
  git("add", "-A");
  git("commit", "-qm", "first", "--no-verify");
  await gtm.truth.register(dir);
  env = createEnv(gtm);
});
afterEach(async () => {
  await gtm.close();
  rmSync(root, { recursive: true, force: true });
});

describe("what a product is made of", () => {
  it("is its pages, what makes them work, what it keeps and does alone, and its services", async () => {
    const { data } = await picture();
    const row = (...is: string[]) => data.pieces.filter((p) => is.includes(p.is)).map((p) => p.name);
    expect(data.sort).toBe("next");
    expect(row("page")).toEqual(["Home", "Orders", "Pricing", "Reports"]);
    expect(row("code")).toContain("Email");
    expect(row("data", "timer")).toEqual(expect.arrayContaining(["Order", "Report", "Remind"]));
    expect(row("service")).toContain("Resend");
    const of = (name: string) => data.pieces.find((p) => p.name === name);
    expect(of("Orders")?.on).toEqual(expect.arrayContaining(["code:email", "data:order"]));
    expect(of("Email")?.on).toEqual(["service:Resend"]);
    expect(of("Remind")).toMatchObject({ key: "job:/api/cron/remind", when: "0 9 * * *" });
    // The frame around every page ties none of them together, and a headline worked out as it runs isn't made up.
    expect(of("Reports")).toMatchObject({ on: [], page: { count: 1, words: { head: "", button: "" } } });
    expect(of("Home")?.page?.words).toMatchObject({ head: "Requests handled the day they arrive", button: "Start a request" });
  });
  it("keeps everything where it is when a page comes, and shows the page", async () => {
    const before = (await picture()).data.pieces.map((p) => p.key);
    write("app/saved-views/page.tsx", "export default function Page() { return <h1>Saved views</h1>; }");
    const after = await until(picture, (p) => p.data.pieces.some((x) => x.name === "Saved views"));
    expect(after.data.pieces.map((p) => p.key).filter((k) => before.includes(k))).toEqual(before);
  });
  it("shows the work its AI does and who checks it, and leads with it when that's most of it", async () => {
    expect((await picture()).data.shape).toMatchObject({ is: "pages", yours: false });
    write("lib/desk/sort.ts", 'import { generateText } from "ai";\nexport const sort = () => generateText({});');
    write("lib/desk/answer.ts", 'import { ToolLoopAgent } from "ai";\nexport const answer = new ToolLoopAgent({ tools: { findOrder }, toolApproval: { sendRefund: "user-approval" } });');
    write("inngest/intake.ts", 'import { Inngest } from "inngest";\nimport { sort } from "../lib/desk/sort";\nimport { answer } from "../lib/desk/answer";\nnew Inngest().createFunction({ id: "intake" }, {}, async ({ step }) => { await step.run("sort it", sort); await step.run("answer it", answer); });');
    write("inngest/sweep.ts", 'import { Inngest } from "inngest";\nnew Inngest().createFunction({ id: "sweep" }, {}, async () => 1);');
    const { data } = await until(picture, (p) => p.data.pieces.some((x) => x.name === "Intake"));
    const of = (name: string) => data.pieces.find((p) => p.name === name);
    expect(of("Intake")).toMatchObject({ is: "workflow", ai: { sure: true, steps: ["Sort it", "Answer it"] } });
    expect(of("Intake")?.on).toEqual(expect.arrayContaining([of("Sort")?.key, of("Answer")?.key]));
    expect(of("Answer")).toMatchObject({ is: "agent", ai: { uses: ["findOrder"] } });
    expect(of("Yes to send refund")).toMatchObject({ is: "review" });
    expect(of("Answer")?.on).toContain(of("Yes to send refund")?.key);
    // Work with no model in it isn't AI's.
    expect(of("Sweep")).toMatchObject({ is: "workflow" });
    expect(of("Sweep")?.ai).toBeUndefined();
    expect(data.shape).toMatchObject({ is: "both", why: "4 pages and 3 AI steps in the code" });
    // Nothing reports a job, so none are said to have been seen.
    expect(data.whole?.jobs).toEqual([]);
  });
  it("is drawn the way the person says, until they say otherwise, and no agent can say it", async () => {
    expect((await say(claude, "show-as", { as: "work" })).was).toBe("refused");
    expect((await say(me, "show-as", { as: "work" })).was).toBe("done");
    expect((await picture()).data.shape).toMatchObject({ is: "work", pick: "pages", yours: true });
    await say(me, "show-as", { as: "auto" });
    expect((await picture()).data.shape).toMatchObject({ is: "pages", yours: false });
  });
  it("says so when it can't read pages, and still shows the code", async () => {
    for (const f of Object.keys(FILES)) rmSync(join(dir, f), { force: true });
    write("billing/charge.py", "def charge(): pass\n");
    write("billing/refund.py", "def refund(): pass\n");
    git("add", "-A");
    git("commit", "-qm", "python", "--no-verify");
    const { data } = await until(picture, (p) => p.data.sort === "code");
    expect(data.note).toMatch(/can only read pages from Next\.js/);
    expect(data.pieces.map((p) => p.name)).toContain("Billing");
  });
  it("reads tables and words, and no half sentence", () => {
    expect(tablesIn("a.sql", 'create table if not exists public."orders" (id int);\ncreate table old (id int);\ndrop table old;')).toEqual(["orders"]);
    expect(tablesIn("s.ts", 'export const users = pgTable("users", {});')).toEqual(["users"]);
    expect(tablesAsked('db.order.findMany(); supabase.from("order_items").select()')).toEqual(["order_items", "order"]);
    expect(wordsOn("<h1>Hi {name}, welcome</h1><h2>What&rsquo;s new</h2>").head).toBe("What’s new");
    expect(wordsOn('<h1 className={cn("a", b > 2)}>Plans &amp; prices</h1><p>{plan.price}</p>$12/mo').head).toBe("Plans & prices");
  });
});

describe("what's known about each piece", () => {
  const state = (d: Shown, name: string) => stateOf(d.facts[d.pieces.find((p) => p.name === name)?.key ?? ""]);
  it("is unknown until something says", async () => {
    const { thing, data } = await picture();
    expect(new Set(data.pieces.map((p) => stateOf(data.facts[p.key])))).toEqual(new Set(["unknown"]));
    expect(thing.says).toMatch(/^Can’t tell if .+ is live\./);
    expect(data.whole).toMatchObject({ visits: false, errors: false, paid: null, checks: { is: "unknown" } });
  });
  it("shows a part's own files as changed, and shared code as nobody's", async () => {
    write("app/orders/page.tsx", `${FILES["app/orders/page.tsx"] ?? ""}\n// more`);
    const p = await until(picture, (x) => state(x.data, "Orders") === "changing");
    expect(state(p.data, "Home")).not.toBe("changing");
    expect(p.data.facts.order?.here).toMatchObject({ files: ["app/orders/page.tsx"], on: [{ main: true, files: 1 }] });
    write("lib/db.ts", "export const db = { a: 1 };");
    write("components/button.tsx", "export const Button = () => null;");
    const q = await until(picture, (x) => x.data.whole.shared.length > 0);
    expect(q.data.whole.shared).toContain("components/button.tsx");
  });
  it("calls a part live only when what was put live has its last merge", async () => {
    await picture();
    const sha = git("rev-parse", "HEAD");
    shipping = { merges: [{ sha: "new", at: "2026-12-30T10:00:00Z", says: "New orders page", files: ["app/orders/page.tsx"] }, { sha, at: "2026-12-29T10:00:00Z", says: "first", files: ["app/page.tsx"] }], checks: { is: "failed", failed: ["build"], url: "https://github.com/x", at: "" }, live: { sha, at: "2026-12-29T11:00:00Z", url: "" }, after: ["new"], github: "ok" };
    const { thing, data } = await picture();
    expect([state(data, "Orders"), state(data, "Home"), state(data, "Reports")]).toEqual(["out", "live", "live"]);
    expect(thing.says).toMatch(/is live\. Checks failed on the last merge\.$/);
  });
  it("counts visits and errors only from a source that filed them, with whose they are", async () => {
    await picture();
    const day = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    await env.say([{ id: newId(), space: "shop", is: "saw", from: "PostHog", numbers: [{ metric: "visits", about: "shop/page/%2Forders", day, value: 41 }, { metric: "visits", about: "shop/page/%2Forders%2F7", day, value: 9 }, { metric: "errors", about: "shop/page/%2Freports", day, value: 3 }] }], claude);
    const { data } = await picture();
    expect(data.facts.order?.visits).toMatchObject({ value: 50, what: "visits", from: "PostHog, filed by Claude Code" });
    expect(state(data, "Reports")).toBe("failing");
    expect(data.facts.home?.visits).toBeUndefined();
    expect(data.whole).toMatchObject({ visits: true, errors: true });
  });
  it("never says why, or that anything is stuck", () => {
    const whole: Whole = { checks: { is: "none", failed: [], url: "", at: "" }, live: null, github: "ok", shared: [], visits: false, errors: false, paid: null, jobs: [], reading: false };
    const p = (key: string): Piece => ({ key, name: key, is: "page", at: [], code: [], page: { count: 1, words: NO_WORDS }, on: [] });
    const all = ["a", "b", "c", "d"].map(p);
    expect(sentenceOf("Sample", all, { a: { live: true, errors: { value: 2, what: "errors", from: "x", through: "", days: 7 } } }, { ...whole, live: { at: "", url: "" } })).toBe("Sample is live. a has errors.");
    expect(sentenceOf("Sample", all, Object.fromEntries(all.map((x) => [x.key, { live: false }])), whole)).toBe("Can’t tell if Sample is live. a, b and 2 more are merged, not live yet.");
  });
});

describe("coding agents", () => {
  it("are shown where they say they are, running or not as their tool says", async () => {
    seen.sessions = [session({ title: "Fix the orders page" }), session({ ids: ["t3:b", "claude:c"], app: "T3 Code", doing: "waiting", title: "Tidy the reports" }), session({ ids: ["claude:z"], dir: "/somewhere/else" })];
    expect((await coders()).map((t) => [t.name, t.state?.id, t.says])).toEqual([
      ["Tidy the reports", "waiting", "Claude Code hasn’t said which part it’s on."],
      ["Fix the orders page", "running", "Claude Code hasn’t said which part it’s on."],
    ]);
    await say(claude, "on-part", { part: "order", session: "claude:a" });
    const it = (await coders()).find((t) => t.name === "Fix the orders page");
    expect(it?.says).toBe("Claude Code says it’s on Orders.");
    expect(it?.data).toMatchObject({ on: { key: "order", yours: false }, guesses: [{ key: "order" }] });
    // No other tool's agent can be stopped from here, so nothing offers to.
    expect(it?.can ?? []).toEqual([]);
  });
  it("can be put right by the person, and that holds until the agent says something new", async () => {
    seen.sessions = [session({})];
    const says = async () => (await coders())[0]?.says;
    await say(claude, "on-part", { part: "report", session: "claude:a" });
    expect(await say(me, "move-agent", { session: "claude:a", part: "order" })).toMatchObject({ was: "done" });
    expect(await says()).toBe("You said Claude Code is on Orders.");
    expect((await coders())[0]?.data).toMatchObject({ on: { key: "order", yours: true, said: "Reports" } });
    await say(claude, "on-part", { part: "report", session: "claude:a" });
    expect(await says()).toBe("You said Claude Code is on Orders.");
    await say(claude, "on-part", { part: "home", session: "claude:a" });
    expect(await says()).toBe("Claude Code says it’s on Home.");
  });
  it("can be put somewhere by the person before it has said anything, and on code no list has", async () => {
    seen.sessions = [session({})];
    await picture();
    await say(me, "move-agent", { session: "claude:a", part: "code:email" });
    expect((await coders())[0]?.says).toBe("You said Claude Code is on Email.");
  });
  it("is never moved by another agent, and never to something that isn't there", async () => {
    expect(await say(claude, "move-agent", { session: "claude:b", part: "order" })).toMatchObject({ was: "refused", code: "not_allowed" });
    expect((await say(me, "move-agent", { session: "claude:b", part: "nope" })).was).toBe("refused");
  });
  it("shows one that said so and isn't on any list, without saying it runs", async () => {
    await say({ ...claude, key: "mcp:Codex", who: { name: "Codex", is: "agent" } }, "on-part", { part: "order", session: "x1" });
    expect((await coders()).map((t) => [t.says, t.state?.id])).toEqual([["Codex says it’s on Orders.", "unseen"]]);
  });
  it("lets one go once its own tool was read and doesn't have it, and not before", async () => {
    await say(claude, "on-part", { part: "order", session: "claude:a" });
    seen.read = ["T3 Code"];
    expect((await coders()).map((t) => t.state?.id)).toEqual(["unseen"]);
    seen.read = ["Claude Code"];
    expect(await coders()).toEqual([]);
  });
  it("finds a part that's only on the picture by the name an agent gives it", async () => {
    seen.sessions = [session({})];
    await picture();
    await say(claude, "on-part", { part: "new", name: "Email", session: "claude:a" });
    expect((await coders())[0]?.data).toMatchObject({ on: { key: "code:email", isNew: false } });
  });
});

describe("reading the tools' own lists", () => {
  const now = Date.parse("2027-01-02T08:00:00Z");
  it("takes Claude Code's words for running, idle and waiting, and leaves out what's done", () => {
    const list = [["a", "busy"], ["b", "idle"], ["c", "waiting"]].map(([sessionId, status]) => ({ sessionId, status, cwd: "/p", kind: "interactive", startedAt: now }));
    expect(claudeSessions([...list, { sessionId: "d", cwd: "/p", kind: "background", state: "blocked" }, { sessionId: "e", cwd: "/p", state: "completed" }, { cwd: "/p" }]).map((s) => s.doing)).toEqual(["running", "idle", "waiting", "waiting"]);
  });
  it("takes T3 Code's, and a thread waiting for its own helper isn't waiting for the person", () => {
    const t = (o: object) => ({ threadId: "x", providerInstanceId: "claudeAgent", title: "T", status: "completed", waitingForInput: false, settled: false, updatedAt: "2027-01-02T07:00:00Z", ...o });
    expect(t3Threads([t({ status: "running" }), t({ status: "waiting" }), t({ waitingForInput: true }), t({}), t({ settled: true }), t({ updatedAt: "2026-12-30T07:00:00Z" })], now).map((s) => s.doing)).toEqual(["running", "running", "waiting", "idle"]);
    expect(t3Threads([t({ providerInstanceId: "codex_main" })], now)[0]?.agent).toBe("Codex");
  });
  it("counts one that's on both lists once, and two in one folder twice", () => {
    const [c, t] = [session({ ids: ["claude:a"], dir: "/w/1" }), session({ ids: ["t3:b"], app: "T3 Code", dir: "/w/1" })];
    expect(merged([c], [t]).map((s) => s.ids)).toEqual([["t3:b", "claude:a"]]);
    expect(merged([c, { ...c, ids: ["claude:z"] }], [t])).toHaveLength(3);
  });
  it("tells two in one folder apart by the thread's title, and keeps one doing something else on its own", () => {
    const at = (id: string, title: string, doing: "running" | "idle" = "running") => session({ ids: [id], dir: "/w/1", title, doing, app: id.startsWith("t3") ? "T3 Code" : "" });
    expect(merged([at("claude:own", "Mine"), at("claude:b", "Reminders")], [at("t3:b", "Reminders")]).map((s) => s.ids)).toEqual([["t3:b", "claude:b"], ["claude:own"]]);
    expect(merged([at("claude:b", "Before")], [at("t3:b", "Renamed")])).toHaveLength(1);
    expect(merged([at("claude:own", "Mine")], [at("t3:b", "Reminders", "idle")])).toHaveLength(2);
  });
  it("asks only to read, and a tool that won't answer hides nothing else", async () => {
    const asked: string[][] = [];
    const s = createSessions({ claude: "/bin/claude", t3: "/bin/t3", now: () => now, run: (_, args) => {
      asked.push(args);
      return Promise.resolve(args[0] === "agents" ? null : args[1] === "list" ? JSON.stringify([{ threadId: "x", providerInstanceId: "claudeAgent", status: "running", title: "T", updatedAt: "2027-01-02T07:00:00Z" }]) : JSON.stringify({ thread: { worktreePath: "/w/x", branch: "b" } }));
    } });
    expect(await s("/repo")).toMatchObject({ sessions: [{ dir: "/w/x", branch: "b", doing: "running" }], read: ["T3 Code"], silent: ["Claude Code"] });
    expect(asked.map((a) => a.slice(0, 2).join(" ")).sort()).toEqual(["agents --json", "thread list", "thread show"]);
    expect(await createSessions({ off: true, run: () => Promise.reject(new Error("asked")) })("/repo")).toEqual({ sessions: [], read: [], silent: [] });
  });
  it("knows a connection by every name its tool gave it", () => {
    expect(sessionFromEnv({ T3CODE_THREAD_ID: "b", CLAUDE_CODE_SESSION_ID: "a", TRACT_REQUEST: "4" })).toBe("t3:b claude:a work:4");
    expect(sessionFromEnv({})).toBe("");
  });
});

describe("what's been put live", () => {
  it("comes from GitHub's own word, by reading alone, and is unknown when it can't be asked", async () => {
    git("remote", "add", "origin", "https://github.com/made-up/shop.git");
    const sha = git("rev-parse", "HEAD");
    git("update-ref", "refs/remotes/origin/main", sha);
    const s = createShipping((_, path) => Promise.resolve(path.includes("check-runs") ? { check_runs: [{ name: "build", status: "completed", conclusion: "success" }] } : path.includes("statuses") ? [{ state: "success", created_at: "2026-12-30T00:00:00Z" }] : [{ id: 1, sha: "p", environment: "Preview" }, { id: 2, sha, environment: "Production" }]));
    expect((await s(dir)).github).toBe("asking");
    expect(await until(() => s(dir), (x) => x.github === "ok")).toMatchObject({ checks: { is: "passed" }, live: { sha }, after: [] });
    const none = createShipping(() => Promise.resolve(null));
    expect(await until(() => none(dir), (x) => x.github === "cant-ask")).toMatchObject({ checks: { is: "unknown" }, live: null, after: null });
  });
});
