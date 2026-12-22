// Step 1 of the v1 test (docs/done.md), the part e2e/stranger.spec.ts can't run in its browser pass:
// a stranger installs the packed npm tarball, runs `tract start` in a fresh repo, and reaches main and
// a first branch in under 2 minutes. Then steps 13 to 15 again, against the installed copy: what the
// start said about the digest, that every link it printed answers, and that an agent's first reads
// over `tract mcp` return with one broken product in the portfolio.
//
// Everything lives in a temp folder: its own npm prefix, HOME, XDG folders, store, port and repo. No
// agent (TRACT_CLAUDE names nothing, so start takes its own path without Claude), and the first branch
// comes from an agent's call over the installed `tract mcp`, as a stranger's Claude Code would make it.
// Run it with `pnpm test:stranger-install`.
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const LIMIT_MS = 120_000;
const work = mkdtempSync(join(tmpdir(), "tract-stranger-install-"));
const failures: string[] = [];
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failures.push(what);
};

// A free port that isn't 4791 (other sessions' boards use it).
const freePort = (): Promise<number> =>
  new Promise((done, fail) => {
    const s = createServer();
    s.once("error", fail);
    s.listen(0, "127.0.0.1", () => {
      const a = s.address();
      const port = typeof a === "object" && a ? a.port : 0;
      s.close(() => (port === 4791 ? freePort().then(done, fail) : done(port)));
    });
  });

// Bytes under a folder (what an install costs on disk).
const sizeOf = (path: string): number => (statSync(path).isDirectory() ? readdirSync(path).reduce((n, f) => n + sizeOf(join(path, f)), 0) : statSync(path).size);
const mb = (bytes: number): string => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

const run = (cmd: string, args: string[], o: { cwd?: string; env?: NodeJS.ProcessEnv } = {}) => {
  const r = spawnSync(cmd, args, { cwd: o.cwd ?? ROOT, env: o.env ?? process.env, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} failed (${r.status}):\n${r.stdout}\n${r.stderr}`);
  return `${r.stdout}${r.stderr}`;
};

// An agent's calls over the installed `tract mcp`: newline-delimited JSON-RPC on stdio.
const mcp = (bin: string, cwd: string, env: NodeJS.ProcessEnv) => {
  const child = spawn(bin, ["mcp"], { cwd, env, stdio: ["pipe", "pipe", "inherit"] });
  const waiting = new Map<number, (m: { result?: { content?: { text: string }[]; isError?: boolean }; error?: { message: string } }) => void>();
  let buf = "";
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (d: string) => {
    buf += d;
    for (let i = buf.indexOf("\n"); i >= 0; i = buf.indexOf("\n")) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      const m = JSON.parse(line) as { id?: number };
      if (typeof m.id === "number") waiting.get(m.id)?.(m as never);
    }
  });
  let n = 0;
  const send = (m: object) => child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...m })}\n`);
  const request = (method: string, params: object = {}) =>
    new Promise<{ result?: { content?: { text: string }[]; isError?: boolean }; error?: { message: string } }>((done, fail) => {
      const id = ++n;
      const t = setTimeout(() => fail(new Error(`${method} took over 30s`)), 30_000);
      waiting.set(id, (m) => {
        clearTimeout(t);
        done(m);
      });
      send({ id, method, params });
    });
  return {
    async start() {
      await request("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "stranger", version: "0" } });
      send({ method: "notifications/initialized" });
    },
    async tool(name: string, args: object) {
      const r = await request("tools/call", { name, arguments: args });
      if (r.error) throw new Error(`${name}: ${r.error.message}`);
      return { error: Boolean(r.result?.isError), text: r.result?.content?.[0]?.text ?? "" };
    },
    stop: () => child.kill(),
  };
};

let prefix = "";
try {
  // The tarball, as npm publishes it (prepack builds the app and the JavaScript), installed globally
  // into a prefix of its own.
  const packs = join(work, "pack");
  mkdirSync(packs);
  console.log("… Packing tract-gtm");
  run("pnpm", ["pack", "--pack-destination", packs]);
  const tarball = join(packs, readdirSync(packs).find((f) => f.endsWith(".tgz")) ?? "");
  prefix = join(work, "prefix");
  console.log("… Installing it with npm i -g");
  const t0 = Date.now();
  run("npm", ["install", "-g", "--prefix", prefix, "--no-audit", "--no-fund", tarball], { cwd: work });
  console.log(`  installed in ${((Date.now() - t0) / 1000).toFixed(1)}s: tarball ${mb(statSync(tarball).size)}, on disk ${mb(sizeOf(join(prefix, "lib", "node_modules", "tract-gtm")))}`);
  const tract = join(prefix, "bin", "tract");

  // The stranger's machine: nothing of the real one.
  const home = join(work, "home");
  mkdirSync(home);
  const port = await freePort();
  const env: NodeJS.ProcessEnv = {
    PATH: `${join(prefix, "bin")}:${dirname(process.execPath)}:/usr/bin:/bin`,
    HOME: home,
    XDG_STATE_HOME: join(home, "state"),
    XDG_CONFIG_HOME: join(home, "config"),
    XDG_DATA_HOME: join(home, "data"),
    XDG_CACHE_HOME: join(home, "cache"),
    TRACT_STORE: join(work, "tract.pg"),
    TRACT_DB: join(work, "tract.db"),
    TRACT_YOU: join(work, "you.tract"),
    TRACT_PORT: String(port),
    TRACT_LAUNCHCTL: "off",
    TRACT_PULLS: "off",
    TRACT_PROVE: "off",
    TRACT_CLAUDE: "tract-test-no-agent",
    GIT_AUTHOR_NAME: "Stranger",
    GIT_AUTHOR_EMAIL: "stranger@example.test",
    GIT_COMMITTER_NAME: "Stranger",
    GIT_COMMITTER_EMAIL: "stranger@example.test",
  };
  writeFileSync(env.TRACT_YOU as string, "");

  // Their own repo: a README and a price, nothing Tract wrote.
  const repo = join(work, "pagewatch");
  mkdirSync(repo);
  writeFileSync(join(repo, "README.md"), "# Pagewatch\n\nPagewatch checks every client page each night and emails you what broke, with the fix.\n\nPro is $29 a month per agency.\n");
  writeFileSync(join(repo, "package.json"), `${JSON.stringify({ name: "pagewatch", version: "1.0.0", description: "Nightly checks for every client page" }, null, 2)}\n`);
  run("git", ["init", "-q"], { cwd: repo, env });

  // Step 1: tract start, then the first branch, in under 2 minutes.
  const started = Date.now();
  console.log(`… tract start in ${repo}`);
  const said = run(tract, ["start", "--no-open"], { cwd: repo, env });
  console.log(said.replace(/^/gm, "  | "));
  const slug = (/\/#\/p\/([^/\s]+)/.exec(said)?.[1] ?? "").trim();
  check(Boolean(slug), "tract start names the product in its board link");
  // The result is short and ends in one step; the rules it wrote are in the file, not on the screen.
  const lines = said.split("\n").filter((l) => l.trim()).length;
  check(lines <= 16, `tract start prints ${lines} lines, 16 at most`);
  check(/Changed in this repo: .*pagewatch\.tract/.test(said), "tract start says which files it wrote in the repo");
  check(!/deny Bash/.test(said), "tract start leaves each deny rule for --verbose");
  check(/^Next: /m.test(said) && said.includes("/mcp__tract__start"), "tract start ends with one next step and the words to paste");

  const agent = mcp(tract, repo, env);
  await agent.start();
  const branched = await agent.tool("branch_from_main", { product: slug, name: "Freelancers", buyer: "Freelance web developers with a few client sites", find: "freelancers asking how to know when a client site breaks", agent: "Claude" });
  check(!branched.error, `an agent branches from main over tract mcp${branched.error ? `: ${branched.text}` : ""}`);
  const branches = run(tract, ["branches", slug], { cwd: repo, env });
  const secs = (Date.now() - started) / 1000;
  console.log(branches.replace(/^/gm, "  | "));
  check(/\(main\)/.test(branches), "tract branches shows main");
  check(branches.includes("Freelancers"), "tract branches shows the first branch");
  check(secs * 1000 < LIMIT_MS, `main and a first branch in ${secs.toFixed(1)}s, under ${LIMIT_MS / 1000}s`);

  // Step 13: the digest is turned on, or the start says it was left off and how to turn it on.
  if (process.platform === "darwin") check(said.includes("Morning digest: left off (TRACT_LAUNCHCTL=off). tract digest --on turns it on."), "tract start says the morning digest was left off, and how to turn it on");
  else check(!/morning digest/i.test(said), "no digest line where there's no launchd");

  // Step 14: every link it printed answers, the board's first.
  const links = said.match(/https?:\/\/[^\s)]+/g) ?? [];
  check(links.some((l) => l.includes(`127.0.0.1:${port}/#/p/`)), "the board link is printed");
  for (const link of links) check(await fetch(link).then((r) => r.ok, () => false), `${link} answers`);

  // Step 15: a second product whose file went missing; the agent's first reads still return.
  const broken = join(work, "broken");
  mkdirSync(broken);
  writeFileSync(join(broken, "README.md"), "# Brokenthing\n\nA product whose file went missing.\n");
  run("git", ["init", "-q"], { cwd: broken, env });
  run(tract, ["init"], { cwd: broken, env });
  for (const f of readdirSync(broken).filter((x) => x.endsWith(".tract"))) rmSync(join(broken, f));
  const list = await agent.tool("list_products", {});
  check(!list.error && list.text.includes(slug), "list_products returns with one broken product");
  check(/problem/.test(list.text), "list_products says which product is broken");
  const portfolio = await agent.tool("get_portfolio", {});
  check(!portfolio.error && portfolio.text.includes(slug), "get_portfolio returns with one broken product");
  agent.stop();
} catch (e) {
  failures.push(e instanceof Error ? e.message : String(e));
  console.error(e);
} finally {
  // The board and the store host it started run detached from the installed copy: stop them by its path.
  if (prefix) spawnSync("pkill", ["-f", prefix]);
  rmSync(work, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`\n${failures.length} failed:\n${failures.map((f) => `  ${f}`).join("\n")}`);
  process.exit(1);
}
console.log("\nThe stranger's install reaches main and a branch.");
