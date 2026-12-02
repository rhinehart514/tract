// gtm: one command, run from any product repo.
//   gtm init [slug] [Name]      add gtm/ to this repo and register the product
//   gtm                         open the canvas
//   gtm find                    run every play's sources
//   gtm claims                  show each claim and whether its code still backs it
//   gtm claims confirm <id|--all>   confirm claims whose anchors you checked
//   gtm market                  snapshot every competitor URL in gtm.md
//   gtm results import <csv>    ref,kind,value,at rows from PostHog, Stripe or anywhere
//   gtm mcp                     serve the agent interface over stdio
//   gtm doctor                  check the setup

import { execFile } from "node:child_process";
import { cpSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createGtm, type Gtm } from "./app.ts";
import { RESULT_KINDS, type ResultKind } from "./core/types.ts";
import { startMcp } from "./mcp/server.ts";
import { startServer } from "./server/http.ts";
import { createAgentRunner } from "./canvas/runner.ts";
import { defaultDbPath, openDb } from "./shared/db.ts";
import { sourceInfo } from "./signal/sources/index.ts";

const TEMPLATES = fileURLToPath(new URL("../templates/gtm", import.meta.url));
const POINTER = "GTM truth (offer, claims, rules) lives in `gtm/`. Read it only for GTM work, or through the gtm MCP.";

const [cmd = "open", ...args] = process.argv.slice(2);
const cwd = process.cwd();
const out = (s: string) => process.stdout.write(`${s}\n`);
const fail = (s: string): never => {
  process.stderr.write(`gtm: ${s}\n`);
  process.exit(1);
};

const gtm = (): Gtm => createGtm(openDb(), sourceInfo());
const here = (g: Gtm): string => {
  if (!existsSync(join(cwd, "gtm", "gtm.md"))) return args[0] ?? fail("Run this in a repo with gtm/, or pass a product id.");
  return g.truth.register(cwd).product;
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
    gtm().truth.register(cwd);
    out(`Created gtm/ for "${slug}". Write the promise in gtm/gtm.md and anchor claims in gtm/claims.md, then run \`gtm claims\`.`);
    break;
  }
  case "open":
  case "app": {
    const g = gtm();
    if (existsSync(join(cwd, "gtm", "gtm.md"))) g.truth.register(cwd);
    const runner = createAgentRunner(g.requests, g.connectors, defaultDbPath());
    const url = await startServer(g, Number(process.env.GTM_PORT ?? 4317), runner);
    out(`gtm is running at ${url}  (data: ${defaultDbPath()})`);
    out(runner ? "Agent bar requests run with Claude Code." : "Claude Code not found: agent bar requests wait for an agent connected with `gtm mcp`.");
    if (!args.includes("--no-open") && process.platform === "darwin") execFile("open", [url]);
    break;
  }
  case "find": {
    const g = gtm();
    const r = await g.signal.find(here(g));
    out(`${r.added} new signals (${r.seen} seen).`);
    for (const e of r.errors) out(`  source failed: ${e}`);
    break;
  }
  case "claims": {
    const g = gtm();
    const product = existsSync(join(cwd, "gtm", "gtm.md")) ? g.truth.register(cwd).product : fail("Run this in a repo with gtm/.");
    if (args[0] === "confirm") {
      const offer = g.truth.offer(product);
      const ids = args[1] === "--all" ? offer.claims.filter((c) => c.status !== "verified" && c.anchor).map((c) => c.id) : args.slice(1);
      if (!ids.length) fail("Name a claim id, or --all.");
      for (const id of ids) {
        try {
          g.confirmClaim(product, id);
          out(`confirmed ${id}`);
        } catch (e) {
          out(`  ${id}: ${e instanceof Error ? e.message : e}`);
        }
      }
      break;
    }
    for (const c of g.truth.offer(product).claims) {
      out(`${c.status.padEnd(10)} ${c.id.padEnd(24)} ${c.anchor?.raw ?? "(no source)"}`);
      if (c.status === "stale") out(`${"".padEnd(11)}was: ${c.confirmedExcerpt}\n${"".padEnd(11)}now: ${c.currentExcerpt}`);
    }
    break;
  }
  case "market": {
    const g = gtm();
    const product = here(g);
    const urls = g.truth.offer(product).market;
    if (!urls.length) fail("Add competitor URLs under market: in gtm/gtm.md.");
    for (const u of urls) {
      try {
        const s = await g.signal.captureMarket(product, u);
        out(`${new URL(u).host}: ${s.diff.length ? `${s.diff.length} changes` : "captured"}`);
      } catch (e) {
        out(`  ${u}: ${e instanceof Error ? e.message : e}`);
      }
    }
    break;
  }
  case "results": {
    if (args[0] !== "import" || !args[1]) fail("Usage: gtm results import <file.csv>  (columns: ref,kind,value,at)");
    const g = gtm();
    const rows = readFileSync(resolve(args[1] ?? ""), "utf8").trim().split("\n");
    const header = (rows.shift() ?? "").split(",").map((h) => h.trim().toLowerCase());
    let ok = 0;
    for (const line of rows) {
      const cells = Object.fromEntries(line.split(",").map((v, i) => [header[i] ?? `c${i}`, v.trim()]));
      const kind = cells.kind as ResultKind;
      if (!cells.ref || !RESULT_KINDS.includes(kind)) {
        out(`  skipped: ${line}`);
        continue;
      }
      try {
        g.signal.recordResult({ ref: cells.ref, kind, value: Number(cells.value ?? 0) || 0, at: cells.at || undefined, source: "import" });
        ok += 1;
      } catch (e) {
        out(`  ${cells.ref}: ${e instanceof Error ? e.message : e}`);
      }
    }
    out(`${ok} results recorded.`);
    break;
  }
  case "mcp": {
    const g = gtm();
    if (existsSync(join(cwd, "gtm", "gtm.md"))) g.truth.register(cwd);
    startMcp(g);
    break;
  }
  case "register": {
    const o = gtm().truth.register(resolve(args[0] ?? cwd));
    out(`Registered ${o.product} (truth ${o.version}).`);
    break;
  }
  case "doctor": {
    const g = gtm();
    out(`Data: ${defaultDbPath()}`);
    for (const p of g.truth.list()) {
      const o = g.truth.offer(p.id);
      const bad = o.claims.filter((c) => c.status !== "verified").length;
      out(`  ${p.id}  truth ${o.version}  ${bad ? `${bad} claims need a look` : "claims ok"}  ${p.dir}`);
    }
    out(existsSync(fileURLToPath(new URL("../dist/web/index.html", import.meta.url))) ? "App: built" : "App: not built (run pnpm build)");
    break;
  }
  default:
    fail(`Unknown command "${cmd}". Try: init, open, find, claims, market, results, mcp, register, doctor.`);
}
