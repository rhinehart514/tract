// Compiles src/ into dist/ for the npm package. Node won't strip types from .ts files under
// node_modules, so an installed Tract runs this JavaScript; the repo keeps running the sources.
// dist/cli.js sits one folder under the root, like src/cli.ts, so every `new URL("../…", import.meta.url)`
// still lands on the same file (bin/, dist/web/). The app itself is built by `pnpm build` into dist/web.
import { spawnSync } from "node:child_process";
import { copyFileSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const dist = join(root, "dist");

// Everything tsc wrote last time goes; the built app stays.
for (const e of readdirSync(dist, { withFileTypes: true }).filter((e) => e.name !== "web")) rmSync(join(dist, e.name), { recursive: true, force: true });

// By path: `.bin/tsc` is TypeScript 7, which only typechecks here.
const tsc = spawnSync(process.execPath, [join(root, "node_modules", "typescript", "bin", "tsc"), "-p", join(root, "tsconfig.build.json"), "--removeComments"], { stdio: "inherit" });
if (tsc.status !== 0) process.exit(tsc.status ?? 1);

// tsc rewrites import specifiers but not file URLs: point the few that name a .ts file at its .js.
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === "web" && dir === dist ? [] : files(join(dir, e.name))) : e.name.endsWith(".js") ? [join(dir, e.name)] : []));
const url = /new URL\("([^"]+)\.ts", import\.meta\.url\)/g;
let rewritten = 0;
for (const f of files(dist)) {
  const text = readFileSync(f, "utf8");
  const next = text.replace(url, (_, p: string) => {
    rewritten++;
    return `new URL("${p}.js", import.meta.url)`;
  });
  if (next !== text) writeFileSync(f, next);
}
// tsc copies only code: the pages the MCP server serves (MCP Apps views) go beside their module.
const src = join(root, "src");
const pages = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? pages(join(dir, e.name)) : e.name.endsWith(".html") ? [join(dir, e.name)] : []));
for (const f of pages(src)) copyFileSync(f, join(dist, f.slice(src.length + 1)));

process.stdout.write(`dist/: compiled, ${rewritten} file URL${rewritten === 1 ? "" : "s"} pointed at .js\n`);
