// Reaching what was connected: servers, APIs, programs, skills, sites, and where to find more. Also the
// two things kept about them: each use, and the secrets a person typed, which live in a file only they
// can read and never in the store (docs/adr/0043).
//
// Addresses come from agents. This computer and the network it's on are reached only when the address a
// person agreed to named that very host, however a name resolves and wherever a server points next.

import { execFile, spawn } from "node:child_process";
import { lookup as resolveName } from "node:dns";
import { accessSync, chmodSync, constants, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from "node:fs";
import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP, type LookupFunction } from "node:net";
import { homedir } from "node:os";
import { delimiter, dirname, extname, isAbsolute, join, relative, sep } from "node:path";
import { Readable } from "node:stream";
import { promisify } from "node:util";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { getDefaultEnvironment, StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { clipped, scrub } from "../core/capabilities.ts";
import { stateDir } from "../server/launch.ts";
import { GtmError } from "../shared/errors.ts";
import { json, num, str, type Sql } from "../shared/sql.ts";
import { TAG, without } from "./previews.ts";
import { isPublic } from "./quotes.ts";

export const TIME = 30_000;
const MOST = 4_000_000;
export const MOST_ANSWER = 20_000;
const no = (why: string): GtmError => new GtmError(why, 422, "not_allowed");

// ---- the network

const hostOf = (u: URL): string => u.hostname.replace(/^\[|\]$/g, "").toLowerCase();
// Cofork's own doors. Its page carries the key that can say yes, so no capability ever reads it.
const ownPorts = (): Set<string> => new Set([process.env.TRACT_PORT, process.env.GTM_PORT, process.env.TRACT_WEB_PORT, "4317", "4327", "5173"].flatMap((p) => (p ? [p] : [])));
const literalPrivate = (u: URL): boolean => ((h) => h === "localhost" || (isIP(h) !== 0 && !isPublic(h)))(hostOf(u));

export const isPrivateAddress = literalPrivate;
// Why an address can't be used. `named`: the host:port the person's yes spelled out.
export const addressRefusal = (u: URL, named: string | null): string | null => {
  if (u.protocol !== "https:" && u.protocol !== "http:") return "Only http and https addresses.";
  if (u.username || u.password) return "Leave the name and password out of the address: give the secret a name instead.";
  const h = hostOf(u);
  const local = h === "localhost" || h.endsWith(".localhost") || h === "0.0.0.0" || h === "::" || (isIP(h) !== 0 && !isPublic(h));
  if (!local) return null;
  if (ownPorts().has(u.port || (u.protocol === "https:" ? "443" : "80"))) return "That's Cofork itself, which nothing connected may reach.";
  return u.host === named ? null : `${u.host} is on this computer or its network, and no yes named it.`;
};

// The address that was checked is the one connected to: the name isn't looked up a second time.
const checkedLookup =
  (privateOk: boolean): LookupFunction =>
  (host, o, done) =>
    resolveName(host, { ...o, all: true }, (e, found) => {
      if (e) return done(e, "", 0);
      const first = found[0];
      if (!first || (!privateOk && found.some((a) => !isPublic(a.address)))) return done(Object.assign(new Error(`${host} points at this computer or its network.`), { code: "EPRIVATE" }), "", 0);
      if (o.all) return done(null, found);
      done(null, first.address, first.family);
    });

// Whether a name leads only where it may, asked when it's connected. It's checked again at each call.
export const resolvable = async (u: URL, named: string | null): Promise<void> => {
  const why = addressRefusal(u, named);
  if (why) throw no(why);
  if (isIP(hostOf(u)) || u.host === named) return;
  await new Promise<void>((ok, fail) => checkedLookup(false)(hostOf(u), { all: true }, (e) => (e ? fail(no(e.message.includes("points at") ? e.message : `There's no address for ${hostOf(u)}.`)) : ok())));
};

export interface Sent {
  method?: string | undefined;
  headers?: Record<string, string> | undefined;
  body?: string | undefined;
  signal?: AbortSignal | null | undefined;
}
// One request, to one checked address. A redirect is handed back, never followed.
const ask = async (u: URL, o: Sent, named: string | null): Promise<IncomingMessage> => {
  const why = addressRefusal(u, named);
  if (why) throw no(why);
  return new Promise((ok, fail) => {
    const r = (u.protocol === "https:" ? httpsRequest : httpRequest)(u, { method: o.method ?? "GET", headers: o.headers ?? {}, lookup: checkedLookup(u.host === named), agent: false, ...(o.signal ? { signal: o.signal } : {}) }, ok);
    r.once("error", fail);
    r.end(o.body);
  });
};
const capped = async function* (res: IncomingMessage): AsyncGenerator<Buffer> {
  let size = 0;
  for await (const part of res) {
    size += (part as Buffer).length;
    if (size > MOST) {
      res.destroy();
      throw no("The answer is too big.");
    }
    yield part as Buffer;
  }
};
const REDIRECT = new Set([301, 302, 303, 307, 308]);
const NOTHING = new Set([101, 204, 205, 304]);
export const guardedFetch =
  (named: string | null, origin: string) =>
  async (input: string | URL, init: RequestInit = {}): Promise<Response> => {
    const u = new URL(input);
    // A server can't point the rest of a conversation somewhere else.
    if (u.origin !== origin) throw no(`It tried to send Cofork to ${u.origin}.`);
    const res = await ask(u, { method: init.method, headers: { ...Object.fromEntries(new Headers(init.headers)), "accept-encoding": "identity" }, body: typeof init.body === "string" ? init.body : undefined, signal: init.signal }, named);
    const status = res.statusCode ?? 502;
    if (REDIRECT.has(status)) {
      res.destroy();
      throw no("It tried to send Cofork somewhere else, and Cofork doesn't follow that.");
    }
    const headers = new Headers(Object.entries(res.headers).flatMap(([k, v]): [string, string][] => (v === undefined ? [] : (Array.isArray(v) ? v : [v]).map((x) => [k, x]))));
    const empty = NOTHING.has(status) || init.method === "HEAD";
    if (empty) res.resume();
    return new Response(empty ? null : (Readable.toWeb(Readable.from(capped(res))) as ReadableStream<Uint8Array>), { status, headers });
  };

const textOf = async (res: IncomingMessage): Promise<string> => {
  const parts: Buffer[] = [];
  for await (const p of capped(res)) parts.push(p);
  return Buffer.concat(parts).toString("utf8");
};
const plain = (html: string): string => without(html, ["script", "style", "svg"]).replace(TAG, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();

export const callApi = async (o: { url: URL; named: string | null; method: string; headers: Record<string, string>; body?: string | undefined }): Promise<{ status: number; text: string }> => {
  const res = await ask(o.url, { method: o.method, headers: { "user-agent": "cofork (+local)", "accept-encoding": "identity", ...o.headers, ...(o.body === undefined ? {} : { "content-type": "application/json", "content-length": String(Buffer.byteLength(o.body)) }) }, body: o.body, signal: AbortSignal.timeout(TIME) }, o.named);
  const status = res.statusCode ?? 502;
  if (REDIRECT.has(status)) {
    res.destroy();
    throw no(`It answered ${status}, sending Cofork somewhere else, and Cofork doesn't follow that.`);
  }
  return { status, text: await textOf(res) };
};

// Any public page, as it is: what it answered and its own code. Each stop is checked like the first.
export const visit = async (start: URL): Promise<{ status: number; text: string }> => {
  let at = start;
  const signal = AbortSignal.timeout(TIME);
  for (let hop = 0; hop < 6; hop++) {
    const res = await ask(at, { headers: { "user-agent": "Mozilla/5.0 (compatible; cofork)", accept: "text/html,*/*;q=0.8", "accept-encoding": "identity" }, signal }, null);
    const status = res.statusCode ?? 502;
    if (REDIRECT.has(status) && res.headers.location) {
      res.destroy();
      at = new URL(res.headers.location, at);
      continue;
    }
    if (!/^text\//i.test(res.headers["content-type"] ?? "text/html")) {
      res.destroy();
      return { status, text: "" };
    }
    return { status, text: await textOf(res) };
  }
  throw no("It keeps sending visitors somewhere else.");
};

// A page of a connected site. Redirects are followed only after each stop is checked like the first.
export const readSite = async (start: URL, named: string | null, headers: Record<string, string> = {}): Promise<string> => {
  let at = start;
  const signal = AbortSignal.timeout(TIME);
  for (let hop = 0; hop < 5; hop++) {
    const res = await ask(at, { headers: { "user-agent": "cofork (+local)", accept: "text/html,text/plain,application/json,text/csv;q=0.8", "accept-encoding": "identity", ...(at.origin === start.origin ? headers : {}) }, signal }, named);
    const status = res.statusCode ?? 502;
    if (REDIRECT.has(status) && res.headers.location) {
      res.destroy();
      at = new URL(res.headers.location, at);
      continue;
    }
    if (status !== 200) {
      res.destroy();
      throw no(`The site answered ${status}.`);
    }
    if (!/^(text\/|application\/(json|ld\+json|xml|xhtml|csv))/i.test(res.headers["content-type"] ?? "text/html")) {
      res.destroy();
      throw no("That's a file, not something to read.");
    }
    const body = await textOf(res);
    if (/<meta name=["']tract-key["']/i.test(body)) throw no("That's Cofork itself, which nothing connected may reach.");
    return /html/i.test(res.headers["content-type"] ?? "text/html") ? plain(body) : body;
  }
  throw no("The page keeps sending Cofork on.");
};

// ---- MCP servers

export interface Tool {
  name: string;
  says: string;
  input: Record<string, unknown>;
  hints: { readOnlyHint?: boolean; destructiveHint?: boolean };
}
export type McpAt = { url: string; named: string | null; headers: Record<string, string> } | { program: string; args: string[]; env: Record<string, string>; cwd: string };

const withServer = async <T>(at: McpAt, run: (c: Client) => Promise<T>): Promise<T> => {
  const client = new Client({ name: "cofork", version: "1.0.0" });
  const transport =
    "url" in at
      ? new StreamableHTTPClientTransport(new URL(at.url), { fetch: guardedFetch(at.named, new URL(at.url).origin), requestInit: { headers: at.headers }, reconnectionOptions: { maxRetries: 0, initialReconnectionDelay: 1000, maxReconnectionDelay: 1000, reconnectionDelayGrowFactor: 1 } })
      : new StdioClientTransport({ command: at.program, args: at.args, env: { ...getDefaultEnvironment(), ...at.env }, cwd: at.cwd, stderr: "ignore" });
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      client.connect(transport).then(() => run(client)),
      new Promise<never>((_, fail) => (timer = setTimeout(() => fail(no("It didn't answer in time.")), TIME))),
    ]);
  } finally {
    clearTimeout(timer);
    await client.close().catch(() => undefined);
  }
};
const toolsOf = async (c: Client): Promise<Tool[]> =>
  (await c.listTools()).tools.slice(0, 200).map((t) => ({
    name: t.name,
    says: clipped(t.description ?? "", 600),
    input: JSON.stringify(t.inputSchema).length > 6000 ? { type: "object" } : (t.inputSchema as Record<string, unknown>),
    hints: { ...(t.annotations?.readOnlyHint === undefined ? {} : { readOnlyHint: t.annotations.readOnlyHint }), ...(t.annotations?.destructiveHint === undefined ? {} : { destructiveHint: t.annotations.destructiveHint }) },
  }));
export const mcpTools = (at: McpAt): Promise<Tool[]> => withServer(at, toolsOf);
// `may` judges the tool as the server describes it now, just before it's called.
export const mcpCall = (at: McpAt, name: string, input: Record<string, unknown>, may: (t: Tool) => boolean): Promise<{ ok: boolean; text: string }> =>
  withServer(at, async (c) => {
    const tool = (await toolsOf(c)).find((t) => t.name === name);
    if (!tool) throw no(`It has no tool called ${name} any more.`);
    if (!may(tool)) throw no(`${name} now says it changes things, so it isn't read without asking.`);
    const r = await c.callTool({ name, arguments: input });
    const blocks = (r.content ?? []) as { type: string; text?: string }[];
    const text = blocks.map((b) => (b.type === "text" ? (b.text ?? "") : `[${b.type}]`)).join("\n");
    return { ok: r.isError !== true, text: text || (r.structuredContent ? JSON.stringify(r.structuredContent) : "") };
  });

// ---- programs

export const onPath = (program: string): string | null => {
  const tries = isAbsolute(program) ? [program] : program.includes(sep) ? [] : (process.env.PATH ?? "").split(delimiter).filter(isAbsolute).map((d) => join(d, program));
  for (const p of tries) {
    try {
      accessSync(p, constants.X_OK);
      if (statSync(p).isFile()) return p;
    } catch {
      // Not here.
    }
  }
  return null;
};
// Without a shell, so a word is only ever a word, and with none of what Cofork itself was started with.
export const runProgram = (o: { program: string; args: string[]; cwd: string; env: Record<string, string>; ms?: number }): Promise<{ ok: boolean; text: string }> =>
  new Promise((done, fail) => {
    const child = spawn(o.program, o.args, { cwd: o.cwd, shell: false, detached: true, stdio: ["ignore", "pipe", "pipe"], env: { ...getDefaultEnvironment(), ...o.env } });
    const parts: Buffer[] = [];
    let size = 0;
    let why = "";
    const stop = (because: string) => {
      why ||= because;
      try {
        // The whole group, so nothing it started outlives it.
        if (child.pid) process.kill(-child.pid, "SIGKILL");
      } catch {
        child.kill("SIGKILL");
      }
    };
    const timer = setTimeout(() => stop(`It ran longer than ${(o.ms ?? TIME) / 1000} seconds, so it was stopped.`), o.ms ?? TIME);
    for (const stream of [child.stdout, child.stderr])
      stream.on("data", (d: Buffer) => {
        if (size < 1_000_000) parts.push(d.subarray(0, 1_000_000 - size));
        size += d.length;
        if (size > 1_000_000) stop("It said more than Cofork keeps, so it was stopped.");
      });
    child.once("error", (e) => {
      clearTimeout(timer);
      fail(no(`It couldn't be run: ${e.message}`));
    });
    child.once("close", (code) => {
      clearTimeout(timer);
      done({ ok: code === 0 && !why, text: [Buffer.concat(parts).toString("utf8"), why, code && !why ? `It ended with ${code}.` : ""].filter(Boolean).join("\n") });
    });
  });

// ---- skills

const WORDS_FILE = new Set([".md", ".markdown", ".txt"]);
// Only words, and only inside the folder that was agreed to, wherever a link in it points.
export const readSkill = (at: string, file?: string): string => {
  let root: string;
  try {
    root = realpathSync(at);
  } catch {
    throw no(`There's nothing at ${at}.`);
  }
  const folder = statSync(root).isDirectory();
  if (!folder && file) throw no("This skill is one file.");
  let target: string;
  try {
    target = folder ? realpathSync(join(root, file ?? "SKILL.md")) : root;
  } catch {
    throw no(`There's no ${file ?? "SKILL.md"} in it.`);
  }
  if (folder && (relative(root, target).startsWith("..") || isAbsolute(relative(root, target)))) throw no("That's outside the skill's folder.");
  if (!WORDS_FILE.has(extname(target).toLowerCase())) throw no("Only its words are read (.md or .txt).");
  if (statSync(target).size > 200_000) throw no("That file is too big.");
  const more = folder && !file ? readdirSync(root).filter((f) => f !== "SKILL.md").slice(0, 40) : [];
  return `${readFileSync(target, "utf8")}${more.length ? `\n\nAlso in its folder: ${more.join(", ")}` : ""}`;
};

// ---- finding more

export interface Found {
  type: "mcp" | "skill" | "cli";
  name: string;
  says: string;
  // What `connect` would take.
  connect: Record<string, unknown>;
}
const oneLine = (s: unknown, n = 200): string => (typeof s === "string" ? s.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim().slice(0, n) : "");
export const searchRegistry = async (base: string, words: string): Promise<Found[]> => {
  const r = await fetch(`${base}/v0.1/servers?search=${encodeURIComponent(words)}&limit=8&version=latest`, { signal: AbortSignal.timeout(8000), redirect: "error" });
  if (!r.ok) throw no(`The MCP registry answered ${r.status}.`);
  const body = (await r.json()) as { servers?: unknown[] };
  return (body.servers ?? []).slice(0, 8).flatMap((raw): Found[] => {
    const x = raw as Record<string, unknown>;
    const s = (x.server ?? x) as { name?: unknown; title?: unknown; description?: unknown; remotes?: { type?: unknown; url?: unknown }[]; packages?: { registryType?: unknown; identifier?: unknown }[] };
    const name = oneLine(s.name, 120);
    if (!name) return [];
    const url = oneLine(s.remotes?.find((m) => m.type === "streamable-http")?.url, 400);
    const pkg = s.packages?.find((p) => ["npm", "pypi"].includes(String(p.registryType)));
    const id = oneLine(pkg?.identifier, 200);
    const command = id && !id.startsWith("-") ? (pkg?.registryType === "npm" ? ["npx", "-y", id] : ["uvx", id]) : null;
    if (!url && !command) return [];
    return [{ type: "mcp", name, says: oneLine(s.description) || oneLine(s.title), connect: { kind: "mcp", ...(url ? { url } : { command }) } }];
  });
};
const matching = (words: string[], text: string): boolean => words.some((w) => text.toLowerCase().includes(w));
export const findSkills = (dirs: string[], words: string[]): Found[] => {
  const seen = new Map<string, Found>();
  for (const dir of dirs) {
    let names: string[];
    try {
      names = readdirSync(dir).slice(0, 500);
    } catch {
      continue;
    }
    for (const n of names) {
      let head: string;
      try {
        head = readFileSync(join(dir, n, "SKILL.md"), "utf8").slice(0, 2000);
      } catch {
        continue;
      }
      const says = oneLine(/^description:\s*(.+)$/m.exec(head)?.[1]?.replace(/^["']|["']$/g, "") ?? "");
      if (!seen.has(n) && matching(words, `${n} ${says}`)) seen.set(n, { type: "skill", name: n, says, connect: { kind: "skill", path: join(dir, n) } });
    }
  }
  return [...seen.values()].slice(0, 6);
};
export const findPrograms = (words: string[]): Found[] => {
  const out = new Map<string, Found>();
  for (const d of (process.env.PATH ?? "").split(delimiter).filter(isAbsolute)) {
    let names: string[];
    try {
      names = readdirSync(d);
    } catch {
      continue;
    }
    for (const n of names) if (!out.has(n) && words.some((w) => w.length > 1 && (n === w || (w.length > 3 && n.startsWith(w))))) out.set(n, { type: "cli", name: n, says: `A program on this computer, at ${join(d, n)}.`, connect: { kind: "cli", program: n } });
    if (out.size >= 6) break;
  }
  return [...out.values()].slice(0, 6);
};

// ---- bringing a business in

export const gitClone = async (url: string, dir: string): Promise<void> => {
  try {
    // A repo's own hooks don't run on clone, and git is told not to ask anything or follow a local path.
    await promisify(execFile)("git", ["-c", "protocol.file.allow=never", "clone", "--quiet", "--", url, dir], { timeout: 300_000, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } });
  } catch (e) {
    throw no(`It couldn't be copied: ${clipped(((e as { stderr?: string }).stderr ?? (e as Error).message).trim().split("\n").at(-1) ?? "git said nothing", 200)}`);
  }
};

// ---- what's kept

export interface Use {
  n: number;
  capability: string;
  space: string;
  tool: string;
  by: string;
  ms: number;
  ok: boolean;
  input: string;
  answer: string;
  at: string;
}
export interface Checked {
  tools: Tool[];
  // Where the program was found when it was connected, so a different one on the path isn't run in its place.
  program: string;
  why: string;
  at: string;
}
export interface ReachOptions {
  registry?: string;
  skillDirs?: string[];
  clone?: (url: string, dir: string) => Promise<void>;
  // Where the secrets file and the programs' own folder are.
  home?: string;
}
export const createReach = (db: Sql, o: ReachOptions = {}) => {
  const home = () => o.home ?? stateDir();
  const file = () => join(home(), "secrets.json");
  const all = (): Record<string, string> => {
    try {
      return json<Record<string, string>>(readFileSync(file(), "utf8"), {});
    } catch {
      return {};
    }
  };
  const write = (kept: Record<string, string>): void => {
    mkdirSync(dirname(file()), { recursive: true, mode: 0o700 });
    const next = `${file()}.${process.pid}`;
    writeFileSync(next, JSON.stringify(kept), { mode: 0o600 });
    chmodSync(next, 0o600);
    renameSync(next, file());
  };
  // Changes what screens show about a capability, so they look again.
  const touch = (capability: string) => db.run("insert into env_capabilities (capability, checked_at) values (?, ?) on conflict (capability) do update set checked_at = excluded.checked_at", capability, new Date().toISOString());
  return {
    registry: o.registry ?? "https://registry.modelcontextprotocol.io",
    skillDirs: o.skillDirs ?? [join(homedir(), ".agents", "skills"), join(homedir(), ".claude", "skills")],
    clone: o.clone ?? gitClone,
    // An empty folder for programs that weren't given one of their own.
    workDir(): string {
      const d = join(home(), "work");
      mkdirSync(d, { recursive: true });
      return d;
    },
    // A secret is kept for one capability and one destination: connected again to somewhere else, it isn't sent there.
    secrets: {
      get: (capability: string, name: string, to: string): string => all()[JSON.stringify([capability, name, to])] ?? "",
      async set(capability: string, name: string, to: string, value: string): Promise<void> {
        write({ ...all(), [JSON.stringify([capability, name, to])]: value });
        await touch(capability);
      },
      async forget(capability: string): Promise<void> {
        const kept = all();
        const left = Object.fromEntries(Object.entries(kept).filter(([k]) => json<string[]>(k, [])[0] !== capability));
        if (Object.keys(left).length === Object.keys(kept).length) return;
        write(left);
        await touch(capability);
      },
      // Everything kept, to take out of anything on its way back to an agent.
      scrub: (text: string): string => scrub(text, Object.values(all())),
    },
    async checked(): Promise<Map<string, Checked>> {
      return new Map((await db.all("select * from env_capabilities")).map((r) => [str(r.capability), { tools: json<Tool[]>(r.tools, []), program: str(r.program), why: str(r.why), at: str(r.checked_at) }]));
    },
    async keep(capability: string, c: { tools: Tool[]; program: string; why: string }): Promise<void> {
      await db.run(
        "insert into env_capabilities (capability, tools, program, why, checked_at) values (?, ?, ?, ?, ?) on conflict (capability) do update set tools = excluded.tools, program = excluded.program, why = excluded.why, checked_at = excluded.checked_at",
        capability, JSON.stringify(c.tools), c.program, c.why, new Date().toISOString(),
      );
    },
    async used(u: Omit<Use, "n" | "at">): Promise<number> {
      const r = await db.one("insert into env_capability_uses (capability, space, tool, by_name, ms, ok, input, answer) values (?, ?, ?, ?, ?, ?, ?, ?) returning id", u.capability, u.space, u.tool, u.by, u.ms, u.ok ? 1 : 0, u.input, u.answer);
      return num(r?.id);
    },
    async uses(capability: string, spaces: string[] | null, limit = 10): Promise<Use[]> {
      return (await db.all("select * from env_capability_uses where capability = ? and (?::text is null or space in (select json_array_elements_text(?::json))) order by id desc limit ?", capability, spaces ? "y" : null, JSON.stringify(spaces ?? []), limit)).map((r) => ({ n: num(r.id), capability, space: str(r.space), tool: str(r.tool), by: str(r.by_name), ms: num(r.ms), ok: num(r.ok) === 1, input: str(r.input), answer: str(r.answer), at: str(r.at) }));
    },
  };
};
export type Reach = ReturnType<typeof createReach>;
