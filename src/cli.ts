// gtm: one command, run from any product repo.
//   gtm init     add a gtm/ folder to this repo and register the product
//   gtm          open the app (same as gtm open)
//   gtm find     run every play's sources for this repo's product
//   gtm mcp      serve the MCP for agents over stdio
//   gtm doctor   check the setup

import { execFile } from "node:child_process";
import { cpSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defaultDbPath, openDb } from "./core/db.ts";
import { Gtm } from "./core/service.ts";
import { loadTruth } from "./core/truth.ts";
import { startMcp } from "./mcp/server.ts";
import { startServer } from "./server/http.ts";
import { runFind } from "./sources/find.ts";
import { sourceInfo } from "./sources/index.ts";

const TEMPLATES = fileURLToPath(new URL("../templates/gtm", import.meta.url));
const POINTER = "GTM plans, claims and voice live in `gtm/`. Read them only for GTM work, or through the gtm MCP.";

const [cmd = "open", ...args] = process.argv.slice(2);
const cwd = process.cwd();
const out = (s: string) => process.stdout.write(`${s}\n`);
const fail = (s: string): never => {
  process.stderr.write(`gtm: ${s}\n`);
  process.exit(1);
};

const gtm = () => new Gtm(openDb(), sourceInfo());

const registerHere = (g: Gtm) => {
  if (existsSync(join(cwd, "gtm", "gtm.md"))) g.register(cwd);
};

switch (cmd) {
  case "init": {
    const dir = join(cwd, "gtm");
    if (existsSync(join(dir, "gtm.md"))) fail("gtm/gtm.md already exists here.");
    cpSync(TEMPLATES, dir, { recursive: true });
    const slug = (args[0] ?? basename(cwd)).toLowerCase().replace(/[^a-z0-9-]+/g, "-");
    const gtmPath = join(dir, "gtm.md");
    writeFileSync(gtmPath, readFileSync(gtmPath, "utf8").replaceAll("PRODUCT_SLUG", slug).replaceAll("PRODUCT_NAME", args[1] ?? basename(cwd)));
    const agents = join(cwd, "AGENTS.md");
    if (existsSync(agents) && !readFileSync(agents, "utf8").includes("gtm/")) writeFileSync(agents, `${readFileSync(agents, "utf8").trimEnd()}\n\n${POINTER}\n`);
    try {
      gtm().register(cwd);
    } catch (e) {
      out(`Created gtm/. Fill in gtm/gtm.md, then run \`gtm\`. (${e instanceof Error ? e.message : e})`);
      break;
    }
    out(`Created gtm/ for "${slug}". Edit gtm/gtm.md, claims.md, voice.md and plays/, then run \`gtm\`.`);
    break;
  }
  case "open":
  case "app": {
    const g = gtm();
    registerHere(g);
    const port = Number(process.env.GTM_PORT ?? 4317);
    const url = await startServer(g, port);
    out(`gtm is running at ${url}  (data: ${defaultDbPath()})`);
    if (!args.includes("--no-open") && process.platform === "darwin") execFile("open", [url]);
    break;
  }
  case "find": {
    const g = gtm();
    registerHere(g);
    const product = args[0] ?? (existsSync(join(cwd, "gtm", "gtm.md")) ? loadTruth(cwd).product : fail("Run this in a repo with gtm/, or pass a product id."));
    const r = await runFind(g, product);
    out(`${r.added} new signals (${r.seen} seen).`);
    for (const e of r.errors) out(`  source failed: ${e}`);
    break;
  }
  case "mcp": {
    const g = gtm();
    registerHere(g);
    startMcp(g);
    break;
  }
  case "register": {
    const g = gtm();
    const t = g.register(resolve(args[0] ?? cwd));
    out(`Registered ${t.product} (truth ${t.version}).`);
    break;
  }
  case "doctor": {
    const g = gtm();
    out(`Data: ${defaultDbPath()}`);
    for (const p of g.products()) out(`  ${p.id}  truth ${p.truthVersion}  ${p.dir}`);
    out(existsSync(fileURLToPath(new URL("../dist/web/index.html", import.meta.url))) ? "App: built" : "App: not built (run pnpm build)");
    break;
  }
  default:
    fail(`Unknown command "${cmd}". Try: init, open, find, mcp, register, doctor.`);
}
