// Connectors: the tools a person has already connected to Claude Code (Vercel,
// Gmail, Stripe, HubSpot…). gtm builds no integrations of its own. It asks the
// Claude Code CLI which connectors exist, and the person picks which ones agents
// may read for a product. Agents only ever get a connector's read-only tools, by
// exact name; a tool whose name could change anything is never handed over.

import { spawn } from "node:child_process";
import { CONNECTOR_STATUSES, type Connector } from "../core/types.ts";
import { GtmError } from "../shared/errors.ts";
import { str, type Sql } from "../shared/sql.ts";

export interface Discovered {
  name: string;
  label: string;
  status: Connector["status"];
  // Full tool names (mcp__server__tool) that only read.
  reads: string[];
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
const prefixOf = (server: string): string => `mcp__${server.replace(/[^a-zA-Z0-9_-]/g, "_")}__`;

export const fromInit = (servers: { name: string; status: string }[], tools: string[]): Discovered[] =>
  servers
    .filter((s) => s.name !== "tract" && s.name !== "gtm")
    .map((s) => {
      const mine = tools.filter((t) => t.startsWith(prefixOf(s.name)));
      return {
        name: s.name,
        label: labelOf(s.name),
        status: (CONNECTOR_STATUSES as readonly string[]).includes(s.status) ? (s.status as Connector["status"]) : "failed",
        reads: mine.filter(isReadOnly),
        tools: mine.length,
        mailDraft: /gmail/i.test(s.name) ? (mine.find((t) => /__create_draft$/.test(t)) ?? null) : null,
      };
    })
    .sort((a, b) => Number(b.status === "connected") - Number(a.status === "connected") || a.label.localeCompare(b.label));

// Starts the CLI exactly as the runner does and stops it as soon as it reports
// its servers and tools, before any model call.
export const discoverWithClaude =
  (bin = "claude"): Discover =>
  (cwd) =>
    new Promise((resolve, reject) => {
      const child = spawn(bin, ["-p", "List nothing.", "--output-format", "stream-json", "--verbose", "--no-session-persistence", "--restricted", "--tools", ""], { cwd, stdio: ["ignore", "pipe", "pipe"] });
      const timer = setTimeout(() => child.kill("SIGTERM"), 30_000);
      let buffer = "";
      let errors = "";
      let done = false;
      child.stdout.on("data", (chunk: Buffer) => {
        buffer += chunk.toString();
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          let ev: { subtype?: string; mcp_servers?: { name: string; status: string }[]; tools?: string[] };
          try {
            ev = JSON.parse(line) as typeof ev;
          } catch {
            continue; // not a JSON event line
          }
          if (ev.subtype !== "init" || done) continue;
          done = true;
          clearTimeout(timer);
          child.kill("SIGTERM");
          resolve(fromInit(ev.mcp_servers ?? [], ev.tools ?? []));
        }
      });
      child.stderr.on("data", (chunk: Buffer) => {
        errors = (errors + chunk.toString()).slice(-1000);
      });
      child.on("error", () => {
        clearTimeout(timer);
        reject(new GtmError("Claude Code isn't installed, so gtm can't see your connectors.", 409, "no_claude"));
      });
      child.on("close", () => {
        clearTimeout(timer);
        if (!done) reject(new GtmError(errors.trim().split("\n").pop() || "Claude Code didn't list its connectors.", 502, "no_connectors"));
      });
    });

export interface Connectors {
  list(product: string, repo: string, refresh?: boolean): Promise<Connector[]>;
  grant(product: string, repo: string, name: string, on: boolean): Promise<Connector[]>;
  // What agents may read for this product right now. Empty when nothing is on.
  granted(product: string, repo: string): Promise<Discovered[]>;
  // The connected Gmail's draft tool, if there is one.
  mailDraft(repo: string): Promise<string | null>;
}

export const createConnectors = (db: Sql, discover: Discover): Connectors => {
  const cache = new Map<string, Promise<Discovered[]>>();
  const found = (repo: string, refresh = false): Promise<Discovered[]> => {
    const hit = cache.get(repo);
    if (hit && !refresh) return hit;
    const p = discover(repo);
    cache.set(repo, p);
    p.catch(() => cache.delete(repo));
    return p;
  };
  const grants = async (product: string): Promise<Set<string>> => new Set((await db.all("select name from connector_grants where product = ?", product)).map((r) => str(r.name)));
  const list = async (product: string, repo: string, refresh = false): Promise<Connector[]> => {
    const on = await grants(product);
    return (await found(repo, refresh)).map((d) => ({ name: d.name, label: d.label, status: d.status, reads: d.reads.length, tools: d.tools, on: on.has(d.name) }));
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
    mailDraft: async (repo) => (await found(repo)).find((d) => d.status === "connected" && d.mailDraft)?.mailDraft ?? null,
  };
};
