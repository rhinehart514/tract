// Connectors: the tools a person has already connected to Claude Code (Vercel,
// Gmail, Stripe, HubSpot…). gtm builds no integrations of its own. It asks
// Claude Code, through the Agent SDK, which connectors exist, and the person picks which ones agents
// may read for a product. Agents only ever get a connector's read-only tools, by
// exact name; a tool whose name could change anything is never handed over. The one exception is
// a catch-all tool with a read policy (src/core/readpolicy.ts, docs/adr/0018): PostHog's `exec` is
// handed over, and the runner checks every command it's given against that policy.

import { query as sdkQuery } from "@anthropic-ai/claude-agent-sdk";
import { policedTools, policyFor } from "../core/readpolicy.ts";
import { CONNECTOR_STATUSES, type Connector } from "../core/types.ts";
import { GtmError } from "../shared/errors.ts";
import { str, type Sql } from "../shared/sql.ts";

export interface Discovered {
  name: string;
  label: string;
  status: Connector["status"];
  // Full tool names (mcp__server__tool) that only read, or that a read policy holds to reading.
  reads: string[];
  // What it can read, in plain words, when a read policy limits it; null for tools named for what they do.
  says?: string;
  tools: number;
  // Gmail's "create a draft" tool, by exact name: the one write Tract ever asks for. A
  // draft sits in your Drafts folder; nothing is sent.
  mailDraft: string | null;
}

export type Discover = (cwd: string) => Promise<Discovered[]>;

const READ_VERBS = new Set(["get", "list", "search", "read", "query", "count", "aggregate", "fetch", "find", "describe", "retrieve", "lookup", "view", "inspect"]);
// Any of these words in a name and the tool may change, send, spend or expose secrets.
const UNSAFE = new Set(
  (
    "create update delete deletion remove send add set edit write upload publish approve cancel trash move share request buy transfer run exec execute " +
    "invite assign accept reply forward label mark kill stop start pause unpause revoke purchase apply restore patch put invalidate test generate import " +
    "export copy merge resize comment react respond save connect ingest remember submit retry rerequest promote rollback verify activate authorize issue " +
    "stage replace close open extend fork record upsert download web link disconnection env secret token key credential password access kms cert bypass sdk cookie"
  ).split(" "),
);

export const isReadOnly = (tool: string): boolean => {
  const words = tool.split("__").slice(2).join("_").toLowerCase().split(/[_-]+/);
  return words.some((w) => READ_VERBS.has(w)) && !words.some((w) => UNSAFE.has(w) || UNSAFE.has(w.replace(/s$/, "")));
};

// What a person calls a server: "claude.ai Vercel" is Vercel.
const labelOf = (server: string): string => server.replace(/^claude\.ai /, "");

// The prefix Claude Code gives a server's tools: "claude.ai Vercel" → "claude_ai_Vercel".
export const prefixOf = (server: string): string => `mcp__${server.replace(/[^a-zA-Z0-9_-]/g, "_")}__`;

export const fromInit = (servers: { name: string; status: string }[], tools: string[]): Discovered[] =>
  servers
    .filter((s) => s.name !== "tract" && s.name !== "gtm")
    .map((s) => {
      const mine = tools.filter((t) => t.startsWith(prefixOf(s.name)));
      const policed = policedTools(s.name, mine);
      return {
        name: s.name,
        label: labelOf(s.name),
        status: (CONNECTOR_STATUSES as readonly string[]).includes(s.status) ? (s.status as Connector["status"]) : "failed",
        reads: [...mine.filter(isReadOnly), ...policed.filter((t) => !isReadOnly(t))],
        ...(policed[0] ? { says: policyFor(s.name, policed[0].slice(prefixOf(s.name).length))?.says ?? "" } : {}),
        tools: mine.length,
        mailDraft: /gmail/i.test(s.name) ? (mine.find((t) => /__create_draft$/.test(t)) ?? null) : null,
      };
    })
    .sort((a, b) => Number(b.status === "connected") - Number(a.status === "connected") || a.label.localeCompare(b.label));

// A server as the Agent SDK reports it: its name, how it's connected, and (when connected) its
// tools by their short names.
export interface ServerStatus {
  name: string;
  status: string;
  tools?: { name: string }[];
}

// The SDK's statuses, read as a list of connectors: full tool names, then the same read-only filter.
export const fromStatus = (servers: ServerStatus[]): Discovered[] =>
  fromInit(
    servers.map((s) => ({ name: s.name, status: s.status })),
    servers.flatMap((s) => (s.tools ?? []).map((t) => `${prefixOf(s.name)}${t.name}`)),
  );

// What discovery needs from the SDK's query(): start it, ask for the servers, and stop it.
export interface StatusQuery {
  mcpServerStatus(): Promise<ServerStatus[]>;
  initializationResult(): Promise<unknown>;
  [Symbol.asyncIterator](): AsyncIterator<{ type: string; subtype?: string }>;
}
export type StatusQueryFn = (args: { prompt: AsyncIterable<never>; options: Record<string, unknown> }) => StatusQuery;

// Asks Claude Code which connectors exist the way the runner starts it (src/canvas/runner.ts): through
// the Agent SDK, with none of the person's settings files, so what it lists is what a run can be
// granted. The prompt never sends a message, so no model is called and nothing is spent: the SDK
// starts, its servers connect, their statuses and tools are read, and it's stopped. A server still
// connecting is waited on for up to `waitMs`.
export const discoverWithSdk =
  (query: StatusQueryFn, o: { waitMs?: number; pollMs?: number } = {}): Discover =>
  async (cwd) => {
    const abort = new AbortController();
    const stopped = new Promise<void>((resolve) => abort.signal.addEventListener("abort", () => resolve()));
    // A prompt that never says anything: the session stays open with no turn taken, and ends when stopped.
    const silent: AsyncIterable<never> = { [Symbol.asyncIterator]: () => ({ next: () => stopped.then(() => ({ done: true as const, value: undefined })) }) };
    let q: StatusQuery;
    try {
      q = query({
        prompt: silent,
        options: { abortController: abort, cwd, settingSources: [], tools: [], persistSession: false, permissionMode: "default", canUseTool: () => Promise.resolve({ behavior: "deny", message: "Tract only lists connectors." }) },
      });
    } catch {
      throw new GtmError("Claude Code isn't installed, so Tract can't see your connectors.", 409, "no_claude");
    }
    // Drain the stream so the SDK isn't held up; a model's answer here would be a bug, so it's counted.
    let spoke = 0;
    const drained = (async () => {
      try {
        for await (const m of q) if (m.type === "assistant" || m.type === "result") spoke += 1;
      } catch {
        // Stopped on purpose.
      }
    })();
    const waitMs = o.waitMs ?? 15_000;
    const pollMs = o.pollMs ?? 500;
    try {
      await q.initializationResult();
      const began = Date.now();
      let servers = await q.mcpServerStatus();
      // Connectors from claude.ai arrive a moment after start, and each one connects on its own.
      // With none listed yet, a few seconds is enough to tell "nothing connected" from "not there yet".
      const waiting = () => (servers.length ? servers.some((s) => s.status === "pending") && Date.now() - began < waitMs : Date.now() - began < Math.min(waitMs, 5_000));
      while (waiting()) {
        await new Promise((r) => setTimeout(r, pollMs));
        servers = await q.mcpServerStatus();
      }
      if (spoke) throw new GtmError("Claude answered while Tract was only listing connectors.", 502, "no_connectors");
      return fromStatus(servers);
    } catch (e) {
      if (e instanceof GtmError) throw e;
      const said = e instanceof Error ? e.message : String(e);
      if (/ENOENT|not found|spawn/i.test(said)) throw new GtmError("Claude Code isn't installed, so Tract can't see your connectors.", 409, "no_claude");
      throw new GtmError(said.split("\n").pop() || "Claude Code didn't list its connectors.", 502, "no_connectors");
    } finally {
      abort.abort();
      await drained;
    }
  };

// The default: the Agent SDK's own query().
export const discoverWithClaude = (): Discover => discoverWithSdk(sdkQuery as unknown as StatusQueryFn);

export interface Connectors {
  list(product: string, repo: string, refresh?: boolean): Promise<Connector[]>;
  grant(product: string, repo: string, name: string, on: boolean): Promise<Connector[]>;
  // What agents may read for this product right now. Empty when nothing is on.
  granted(product: string, repo: string): Promise<Discovered[]>;
  // One grant for many products at once (the person chose which): Claude Code is asked once, in
  // the first product's repo. Returns how many products changed.
  grantMany(products: { id: string; repo: string }[], name: string, on: boolean): Promise<number>;
  // The connected Gmail's draft tool, if there is one.
  mailDraft(repo: string): Promise<string | null>;
  // Every connector Claude Code lists for this repo, by name, granted or not: a run denies the ones
  // it wasn't given, so their tools never load (src/canvas/runner.ts).
  servers(repo: string): Promise<string[]>;
  // Without waiting on discovery: the tools granted for this product (by name, from the database),
  // and the ones discovery already found connected for this repo (null until it has run once).
  peek(product: string, repo: string): Promise<{ granted: string[]; connected: string[] | null }>;
  // Links of the finds already saved for this product, dropped ones too: a search for people
  // leaves them out, so a run only reads what's new.
  seenLinks(product: string): Promise<string[]>;
}

export const createConnectors = (db: Sql, discover: Discover): Connectors => {
  const cache = new Map<string, Promise<Discovered[]>>();
  const settled = new Map<string, Discovered[]>();
  const found = (repo: string, refresh = false): Promise<Discovered[]> => {
    const hit = cache.get(repo);
    if (hit && !refresh) return hit;
    const p = discover(repo);
    cache.set(repo, p);
    p.then(
      (d) => settled.set(repo, d),
      () => cache.delete(repo),
    );
    return p;
  };
  const grants = async (product: string): Promise<Set<string>> => new Set((await db.all("select name from connector_grants where product = ?", product)).map((r) => str(r.name)));
  const list = async (product: string, repo: string, refresh = false): Promise<Connector[]> => {
    const on = await grants(product);
    return (await found(repo, refresh)).map((d) => ({ name: d.name, label: d.label, status: d.status, reads: d.reads.length, tools: d.tools, on: on.has(d.name), ...(d.says ? { says: d.says } : {}) }));
  };

  return {
    list,
    async grant(product, repo, name, on) {
      const d = (await found(repo)).find((x) => x.name === name);
      if (!d) throw new GtmError(`No connector "${name}" in Claude Code.`, 404, "unknown_connector");
      if (on && d.reads.length === 0) throw new GtmError(`${d.label} can't be limited to reading, so agents can't use it.`, 409, "not_read_only");
      if (on) await db.run("insert into connector_grants (product, name) values (?, ?) on conflict do nothing", product, name);
      else await db.run("delete from connector_grants where product = ? and name = ?", product, name);
      return list(product, repo);
    },
    async granted(product, repo) {
      const on = await grants(product);
      if (on.size === 0) return [];
      return (await found(repo)).filter((d) => on.has(d.name) && d.status === "connected" && d.reads.length > 0);
    },
    async grantMany(products, name, on) {
      const first = products[0];
      if (!first) return 0;
      const d = (await found(first.repo)).find((x) => x.name === name);
      if (!d) throw new GtmError(`No connector "${name}" in Claude Code.`, 404, "unknown_connector");
      if (on && d.reads.length === 0) throw new GtmError(`${d.label} can't be limited to reading, so agents can't use it.`, 409, "not_read_only");
      let n = 0;
      for (const p of products) n += (on ? await db.run("insert into connector_grants (product, name) values (?, ?) on conflict do nothing", p.id, name) : await db.run("delete from connector_grants where product = ? and name = ?", p.id, name)).changes;
      return n;
    },
    servers: async (repo) => (await found(repo)).map((d) => d.name),
    mailDraft: async (repo) => (await found(repo)).find((d) => d.status === "connected" && d.mailDraft)?.mailDraft ?? null,
    seenLinks: async (product) => (await db.all("select source_url from signals where product = ? and source_url is not null", product)).map((r) => str(r.source_url)),
    async peek(product, repo) {
      const on = await grants(product);
      const known = settled.get(repo);
      return { granted: [...on].map(labelOf), connected: known ? known.filter((d) => d.status === "connected" && d.reads.length > 0).map((d) => d.label) : null };
    },
  };
};
