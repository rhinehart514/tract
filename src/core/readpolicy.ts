// Per-server read policies (docs/adr/0018): the first entries of a per-server trust policy. Most
// connectors name each tool for what it does, and src/signal/connectors.ts hands agents only the
// ones whose names only read. A few connectors put everything behind one catch-all tool (PostHog's
// `exec` takes a CLI-style command that can read a chart or delete a dashboard), so a name says
// nothing. For those, the policy here reads the tool's input and allows only commands that read.
//
// Data in one place: a new catch-all connector gets an entry in READ_POLICIES, nothing else. The
// runner checks every call against it twice, in its PreToolUse hook and in canUseTool
// (src/canvas/runner.ts), so a refused command never reaches the connector. Pure: no Node imports.

export interface ReadPolicy {
  // The connector, by the name Claude Code gives it ("claude.ai PostHog", or a local "posthog").
  server: RegExp;
  // The catch-all tool, by its short name, and the input field that holds its command.
  tool: string;
  field: string;
  // Commands that only show the connector's own help, tool list, schemas and guides.
  verbs: string[];
  // `call <tool> {json}`: the tools that only read. A tool not listed here is refused.
  calls: string[];
  // Calls whose input carries SQL, by tool and JSON field: one SELECT (or WITH) statement only.
  sql: Record<string, string>;
  // What a person reads before granting it, in plain words.
  says: string;
}

export const READ_POLICIES: ReadPolicy[] = [
  {
    server: /^(claude\.ai )?posthog$/i,
    tool: "exec",
    field: "command",
    verbs: ["help", "tools", "search", "info", "schema", "learn"],
    calls: [
      "query-trends",
      "query-funnel",
      "query-retention",
      "query-stickiness",
      "query-lifecycle",
      "query-paths",
      "query-web-overview",
      "query-web-stats",
      "read-data-schema",
      "execute-sql",
      "projects-get",
      "project-get",
      "insights-list",
      "insight-get",
      "insight-query",
      "dashboards-get-all",
      "dashboard-get",
      "actions-get-all",
      "event-definition-get",
    ],
    sql: { "execute-sql": "query" },
    says: "Reads trends, funnels, retention, paths, web stats, the list of events, saved insights and dashboards, and read-only SQL. Can't create, change, switch or delete anything, and never reads people's emails.",
  },
];

// The tool name Claude Code gives a server's tool: "claude.ai PostHog" + "exec" → mcp__claude_ai_PostHog__exec.
const prefixOf = (server: string): string => `mcp__${server.replace(/[^a-zA-Z0-9_-]/g, "_")}__`;

// The policy for a connector's tool, by server name and short tool name.
export const policyFor = (server: string, tool: string): ReadPolicy | null => READ_POLICIES.find((p) => p.server.test(server) && p.tool === tool) ?? null;

// The policy for a full tool name (mcp__claude_ai_PostHog__exec).
export const policyOfTool = (full: string): ReadPolicy | null => {
  const m = /^mcp__(.+)__([^_].*)$/.exec(full);
  if (!m) return null;
  const [, server = "", tool = ""] = m;
  // The prefix turned "claude.ai " into claude_ai_: match against both spellings.
  return READ_POLICIES.find((p) => p.tool === tool && (p.server.test(server) || p.server.test(server.replace(/^claude_ai_/, "claude.ai ")))) ?? null;
};

// Every full tool name a policy covers among a server's tools.
export const policedTools = (server: string, tools: string[]): string[] => tools.filter((t) => t.startsWith(prefixOf(server)) && policyFor(server, t.slice(prefixOf(server).length)) !== null);

// Words SQL that reads never needs: anything that writes, changes the schema, or reaches outside.
const SQL_WRITES = /\b(insert|update|delete|drop|alter|create|truncate|rename|attach|detach|grant|revoke|optimize|kill|system|set|use|into|outfile|url|file|remote|s3|mysql|postgresql)\b/i;
// People's emails and person properties stay out of a pull (an anonymous distinct id is fine).
const SQL_PEOPLE = /email|person\.properties|persons?\s*\.\s*properties|\bpersons\b|\$set\b/i;

// SQL with its strings and comments blanked, so a word inside a literal isn't read as a keyword.
const bareSql = (sql: string): string =>
  sql
    .replace(/--[^\n]*/g, " ")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/'(?:[^'\\]|\\.)*'/g, "''")
    .replace(/"(?:[^"\\]|\\.)*"/g, '""')
    .replace(/`(?:[^`\\]|\\.)*`/g, "``");

// Why a SQL query is refused, or null: one SELECT or WITH statement, nothing that writes.
export const sqlRefusal = (sql: string): string | null => {
  const bare = bareSql(sql).trim().replace(/;\s*$/, "");
  if (!bare) return "Write the SQL.";
  if (bare.includes(";")) return "One SQL statement at a time.";
  if (!/^\(?\s*(select|with)\b/i.test(bare)) return "Only a SELECT (or WITH … SELECT) can run.";
  const w = SQL_WRITES.exec(bare);
  if (w) return `SQL that reads can't use ${w[1]?.toUpperCase()}.`;
  // Read on the raw text: a property named in a string ('email') counts too.
  if (SQL_PEOPLE.test(sql)) return "People's emails and person properties stay out of it: count by the anonymous distinct_id.";
  return null;
};

// Why a command is refused under a policy, or null when it only reads.
export const commandRefusal = (p: ReadPolicy, command: string): string | null => {
  const c = command.trim();
  if (!c) return "Name a command.";
  const verb = c.split(/\s+/)[0]?.toLowerCase() ?? "";
  if (verb !== "call") {
    if (/[\r\n]/.test(c)) return "One command at a time.";
    return p.verbs.includes(verb) ? null : `Only ${[...p.verbs, "call"].join(", ")} can run here, and call only for tools that read.`;
  }
  const m = /^call((?:\s+--[a-z-]+)*)\s+([A-Za-z0-9_-]+)(?:\s+([\s\S]*))?$/.exec(c);
  if (!m) return "Write it as: call <tool> {json}.";
  const [, flags = "", tool = "", rest = ""] = m;
  const bad = flags.trim().split(/\s+/).filter((f) => f && f !== "--json");
  if (bad.length) return `${bad.join(" ")} isn't allowed: nothing here is confirmed or changed.`;
  if (!p.calls.includes(tool)) return `${tool} isn't a read Cofork allows. Only: ${p.calls.join(", ")}.`;
  let input: unknown = {};
  if (rest.trim()) {
    try {
      input = JSON.parse(rest);
    } catch {
      return "The input must be one JSON object, and only one command.";
    }
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) return "The input must be one JSON object.";
  const field = p.sql[tool];
  if (field) {
    const sql = (input as Record<string, unknown>)[field];
    if (typeof sql !== "string") return `Pass the SQL as "${field}".`;
    return sqlRefusal(sql);
  }
  return null;
};

// The runner's check on one call: why it's refused, or null. Tools with no policy pass through
// (their names were already judged read-only when they were granted).
export const readRefusal = (tool: string, input: Record<string, unknown>): string | null => {
  const p = policyOfTool(tool);
  if (!p) return null;
  const command = input[p.field];
  if (typeof command !== "string") return `Pass the command as "${p.field}".`;
  const why = commandRefusal(p, command);
  return why ? `Cofork only reads here. ${why}` : null;
};
