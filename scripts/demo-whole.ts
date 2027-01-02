// The whole-product screen, full, on made-up products: Sample (a Next.js product with a change under way,
// two agents, visits, an error and somebody who wrote), one that isn't Next.js, and one with no pages.
//
//   pnpm build && pnpm build:node && node scripts/demo-whole.ts      a new temp folder, port 4456
//
// Same rules as demo.ts: only ever a new folder under the temp folder, through the protocol, no agent started.

import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { makeRelay, sampleNumbers, makeSample, THREAD } from "./demoproduct.ts";

const i = process.argv.indexOf("--port");
const port = Number(i < 0 ? 4456 : process.argv[i + 1]);
if (port === 4317) throw new Error("4317 is your own Tract. Pick another port.");
const root = realpathSync(mkdtempSync(join(tmpdir(), "tract-whole-")));
writeFileSync(join(root, "you.tract"), "");
const sample = makeSample(root);
const env = {
  TRACT_DB: join(root, "tract.db"), TRACT_STORE: join(root, "tract.pg"), TRACT_YOU: join(root, "you.tract"), TRACT_FOLDER: join(root, "businesses"), TRACT_STORE_IDLE_MS: "5000", TRACT_HOME: join(root, "home"),
  TRACT_CODEX: "tract-demo-no-agent", TRACT_PULLS: "off", TRACT_ROUNDS: "off", TRACT_LAUNCHCTL: "off", TRACT_PROVE: "off", ...sample.env,
};
mkdirSync(env.TRACT_HOME);
Object.assign(process.env, env);

const { createGtm } = await import("../src/app.ts");
const { flowsOnce } = await import("../src/env/engine.ts");
const { createEnv } = await import("../src/env/index.ts");
const { addDays, localDay } = await import("../src/core/dates.ts");
const { newId } = await import("../src/protocol/client.ts");
const { makeKey, signAnswer } = await import("../src/protocol/sign.ts");
const { connectStore, stopHost } = await import("../src/shared/storehost.ts");
type Speaker = import("../src/env/said.ts").Speaker;

const gtm = await createGtm(await connectStore(env.TRACT_STORE, { sqlite: env.TRACT_DB }), () => Promise.resolve([]));
const tract = createEnv(gtm);
const key = await makeKey();
const person = (await gtm.statements.speaker((await gtm.statements.addKey({ name: "You", is: "person", publicKey: key.public })).token)) as Speaker;
const claude: Speaker = { key: "mcp:Claude Code", who: { name: "Claude Code", is: "agent" }, publicKey: "", reads: null, speaks: null, people: null };
const say = async (from: Speaker, space: string, s: Record<string, unknown>) => {
  const [r] = await tract.say([{ id: newId(), space, ...s }], from);
  if (!r || r.was === "refused" || r.was === "stale") throw new Error(`${space}: ${JSON.stringify(s).slice(0, 200)} was ${JSON.stringify(r).slice(0, 300)}`);
  return r;
};
const want = (from: Speaker, space: string, act: string, input: Record<string, unknown> = {}, on?: string) => say(from, space, { is: "want", act, input, ...(on ? { on } : {}) });
const yes = async (space: string, at: string, digest: string) => {
  const a = { to: at, yes: true, digest };
  return say(person, space, { is: "answer", ...a, signed: await signAnswer(key.key.privateKey, a) });
};
const pass = async (now?: number) => {
  const failed = (await flowsOnce(gtm, tract, null, now)).find((t) => t.did === "failed");
  if (failed) throw new Error(failed.says);
};
const today = localDay();
const put = (dir: string, files: Record<string, string>) => {
  for (const [f, text] of Object.entries(files)) {
    mkdirSync(join(root, dir, f, ".."), { recursive: true });
    writeFileSync(join(root, dir, f), text);
  }
  return join(root, dir);
};
await gtm.truth.register(sample.dir);
await gtm.truth.register(makeRelay(root));
const git = (dir: string) => import("node:child_process").then(({ execFileSync }) => execFileSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "init.defaultBranch=main", "init", "-q"]) && execFileSync("git", ["-C", dir, "add", "-A"]) && execFileSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "The first one"]));
const plain = put("plain", { "plain.tract": "tract: 1\nproduct: plain\nname: Plain\npromise: The same, without Next.js\noffer: Access by the month\nprice: $9\naudiences:\n  - id: teams\n    who: Small teams\n", "package.json": JSON.stringify({ name: "plain", dependencies: { hono: "4", stripe: "20" } }), ...Object.fromEntries(["intake/read", "intake/sort", "requests/list", "requests/close", "reports/read", "reports/write", "billing/hooks", "billing/pay"].map((f) => [`src/${f}.ts`, "export const x = 1;\n"])) });
await git(plain);
await gtm.truth.register(plain);
await gtm.truth.register(put("nocode", { "nocode.tract": "tract: 1\nproduct: nocode\nname: No code\npromise: A service with no code to read\noffer: An hour a week\nprice: $12 a month\naudiences:\n  - id: teams\n    who: Small teams\n" }));

// ---- what's known of Sample

const days = Array.from({ length: 7 }, (_, n) => addDays(today, n - 7));
await say(claude, "sample", { is: "saw", from: "Vercel Analytics", numbers: sampleNumbers(days).filter((n) => n.metric === "visits") });
await say(claude, "sample", { is: "saw", from: "Sentry", numbers: sampleNumbers(days).filter((n) => n.metric === "errors") });
await want(claude, "sample", "on-part", { part: (await partKey("reminders")), session: `t3:${THREAD}` });
async function partKey(like: string): Promise<string> {
  const t = (await tract.look({ at: "sample", kind: "product-part", limit: 200 }, claude)).groups[0]?.things.find((x) => x.name.toLowerCase().includes(like));
  if (!t) throw new Error(`No part like ${like}.`);
  return t.at;
}
const text = ["flowchart LR", '  s(["signal: Asks about it / forum.example/asked"])', '  w[["agent: Claude Code / Answer them in two lines / as they come / asks first"]]', '  g["wait: Give them time, 3"]', '  r{"if: Did they pay?"}', '  o["goal: Teams started, 20"]', '  n["note: Leave them"]', "  s --> w", "  w --> g", "  g --> r", '  r -->|"paid"| o', '  r -->|"otherwise"| n'].join("\n");
await want(claude, "sample", "draw", { id: "asked", name: "People asking about it", text });
const on = await want(claude, "sample", "turn-on", { text, a_day: 50, spend: 20, until: addDays(today, 30) }, "sample/flow/asked");
if (on.was !== "waiting") throw new Error(`turn-on was ${on.was}`);
await yes("sample", on.at, on.digest);
const PEOPLE: [string, string, string][] = [
  ["person-one", "Can this take a request by email, and answer the same day?", "Yes. Forward it in, and it’s answered the day it arrives: https://sample.example/request"],
  ["person-two", "We have four people and too many requests. Does it work for a team that small?", "It does. Most teams on it are under ten people. Here’s how the work is shared out: https://sample.example/members"],
  ["person-three", "Does it tell you when something couldn’t be done?", "Yes. Anything it can’t finish goes to a person, with what it tried."],
  ["person-four", "What does this cost for a team?", "It’s free to try, then $29 a month for a team: https://sample.example/pricing"],
  ["person-five", "Is there a way to export what was asked each month?", "There is, from Reports: https://sample.example/reports"],
];
for (const [who, says] of PEOPLE) await say(claude, "sample", { is: "saw", from: "forum.example", event: { sort: "forum.example/asked", says: `${who} asked about it`, facts: { said: says }, who, url: `https://forum.example/asked/made${PEOPLE.findIndex((p) => p[0] === who)}/up`, key: newId() } });
await pass();
for (const w of await gtm.flows.wakes("sample", { state: ["open"] })) {
  const at = `sample/wake/${w.id}`;
  await want(claude, "sample", "take", {}, at);
  const item = (await gtm.flows.items("sample", { live: true })).find((x) => x.id === w.item);
  await want(claude, "sample", "hand-back", { says: "Wrote it.", words: PEOPLE.find((p) => item?.walker.facts.said === p[1])?.[2] ?? "We can help with that." }, at);
}
await pass();
const waiting = async () => (await tract.look({ at: "sample", kind: "waiting", limit: 50 }, person)).groups.find((g) => g.kind === "waiting")?.things.filter((t) => t.asks?.act === "go-on") ?? [];
// Three went out: one paid, two haven't answered. Two wait to be read.
for (const t of (await waiting()).slice(0, 3)) if (t.waits) await yes("sample", t.at, t.waits.digest);
await pass();
const posts = (await gtm.flows.items("sample", { live: true })).filter((x) => x.state === "post");
for (const p of posts) {
  const k = (await gtm.flows.wakes("sample", { items: [p.id] }))[0];
  await want(person, "sample", "posted", {}, `sample/wake/${k?.id}`);
}
await want(person, "sample", "heard", { what: "paid", amount: 85, on: addDays(today, -1) }, `sample/step/${posts[0]?.id}`);
await pass();
await gtm.close();
await stopHost(env.TRACT_STORE);

const server = spawn(process.execPath, [fileURLToPath(new URL("../bin/tract.mjs", import.meta.url)), "open", "--no-open"], { cwd: env.TRACT_HOME, stdio: "inherit", env: { ...process.env, TRACT_PORT: String(port) } });
for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, () => server.kill());
server.on("exit", (code) => process.exit(code ?? 0));
console.log(`Sample: http://127.0.0.1:${port}/#/in/sample (Ctrl-C to stop; the folder is ${root})`);
