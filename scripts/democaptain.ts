// A made-up product that isn't Next.js, and a stand-in for Claude Code that answers as its captain would:
// it reads the product, picks a move, makes the change, checks it and brings it. Nothing reaches a model.
// The browser tests run on it (e2e/captain.spec.ts).
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const FILES: Record<string, string> = {
  "web/signup.html": "<h1>Know when a trap goes off</h1>\n<form action=\"/signup\"><input name=\"email\"></form>\n",
  "alerts/send.py": "def send(trap):\n    return 'mail ' + trap\n",
  "main.py": "from alerts import send\n",
  "trap.tract": "tract: 1\nproduct: trap\nname: Trap\npromise: Know when a trap goes off\noffer: Alerts by the month\nprice: $20 a month\naudiences:\n  - id: managers\n    who: Building managers\n",
};
const READ = {
  is: "Traps that tell you when they catch something.", who: "Building managers, going by the sign-up page.",
  parts: [
    { key: "signup", name: "Sign-up", is: "page", does: "Takes a new customer's details.", at: ["/signup"], files: ["web/signup.html"], on: ["alerts"] },
    { key: "alerts", name: "Alerts", is: "code", does: "Tells the owner when a trap goes off.", at: [], files: ["alerts/send.py"], on: [] },
  ],
  missing: [{ gap: "visits", says: "Nothing counts who opens the sign-up page.", files: ["web/signup.html"] }],
};
const TURN = { why: "Nobody can see who comes.", moves: [], checked: { holds: "", says: "", again: "", bring: "", asks: "" }, tell: { because: "", says: "" }, understanding: { says: "", from: [] }, direction: { today: "", becomes: "", learned: "" } };
const MOVE = { title: "Count who opens sign-up", says: "You’ll see how many people open sign-up and how many finish it.", why_now: "Nothing in the sign-up page counts anybody, so you can’t tell if it works.", gap: "visits", asks: "Put it in your copy?", sources: ["web/signup.html"], changed: "", work: { kind: "code", what: "Add a count to web/signup.html.", done: "The page calls count.", part: "signup" } };
const BACK = { holds: "yes", says: "web/signup.html calls count once.", again: "", bring: "Sign-up now counts everyone who opens it.", asks: "Put it in your copy?" };

const claude = (bin: string): string => `#!/usr/bin/env node
import { appendFileSync, existsSync, writeFileSync } from "node:fs"; import { createInterface } from "node:readline";
const a = process.argv.slice(2), at = (f) => a[a.indexOf(f) + 1] ?? "", out = (o) => process.stdout.write(JSON.stringify(o) + "\\n");
if (a[0] === "--version") { console.log("stand-in"); process.exit(0); }
if (a[0] === "agents") { console.log("[]"); process.exit(0); }
let schema = at("--json-schema"); const id = crypto.randomUUID();
const answer = () => {
  if (schema.includes('"parts"')) return ${JSON.stringify(READ)};
  if (schema.includes('"tested"')) { appendFileSync("web/signup.html", "<script>count('signup')</script>\\n"); return { title: "Count who opens sign-up", summary: "web/signup.html counts a visit", tested: "Nothing to run." }; }
  const done = ${JSON.stringify(join(bin, "picked"))};
  if (existsSync(done)) return { ...${JSON.stringify(TURN)}, checked: ${JSON.stringify(BACK)} };
  writeFileSync(done, "");
  return { ...${JSON.stringify(TURN)}, moves: [${JSON.stringify(MOVE)}] };
};
createInterface({ input: process.stdin }).on("line", (l) => {
  const m = JSON.parse(l);
  // What it has to answer with comes with the first thing it's told.
  if (m.type === "control_request" && m.request.jsonSchema) schema = JSON.stringify(m.request.jsonSchema);
  if (m.type === "control_request") return out({ type: "control_response", response: { subtype: "success", request_id: m.request_id, response: { commands: [], models: [], account: {} } } });
  if (m.type !== "user") return;
  out({ type: "system", subtype: "init", session_id: id, uuid: crypto.randomUUID(), tools: [], mcp_servers: [], model: "stand-in", cwd: process.cwd(), permissionMode: "default", slash_commands: [], apiKeySource: "none", output_style: "default" });
  // Long enough for somebody to see it working.
  setTimeout(() => { out({ type: "result", subtype: "success", is_error: false, duration_ms: 1500, duration_api_ms: 1500, num_turns: 1, result: "", structured_output: answer(), session_id: id, uuid: crypto.randomUUID(), total_cost_usd: 0.12, usage: { input_tokens: 10, output_tokens: 10 }, modelUsage: {}, permission_denials: [] }); process.exit(0); }, 1500);
});
`;

export const makeCaptain = (root: string): { dir: string; env: Record<string, string> } => {
  const dir = join(root, "trap");
  const bin = join(root, "standin");
  for (const [f, text] of Object.entries(FILES)) {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    writeFileSync(join(dir, f), text);
  }
  const git = (...a: string[]) => execFileSync("git", ["-C", dir, ...a], { stdio: "ignore" });
  git("init", "-q", "-b", "main");
  git("config", "user.name", "Sample");
  git("config", "user.email", "sample@example.com");
  git("add", "-A");
  git("commit", "-q", "--no-verify", "-m", "The first Trap");
  mkdirSync(bin);
  writeFileSync(join(bin, "claude.mjs"), claude(bin), { mode: 0o755 });
  // The reader's own file suffix would have the SDK run it with its own Node; a plain program runs as it is.
  writeFileSync(join(bin, "claude"), `#!/bin/sh\nexec node "${join(bin, "claude.mjs")}" "$@"\n`, { mode: 0o755 });
  return { dir, env: { TRACT_CLAUDE: join(bin, "claude"), TRACT_T3: "tract-test-no-t3" } };
};
