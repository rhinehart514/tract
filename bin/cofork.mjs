#!/usr/bin/env node
// Plain JavaScript that any Node parses, so an old Node gets one clear line instead of a stack trace.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const NEED = [24, 15];
const [major, minor] = process.versions.node.split(".").map(Number);
if (major < NEED[0] || (major === NEED[0] && minor < NEED[1])) {
  process.stderr.write(`Cofork needs Node ${NEED.join(".")} or newer; you have ${process.versions.node}. Install it from https://nodejs.org\n`);
  process.exit(1);
}

// In the repo Node runs the TypeScript sources directly (type stripping). The npm package ships
// no sources, only dist/ (scripts/build-node.ts), because Node won't strip types under node_modules.
const source = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const entry = existsSync(source) ? source : fileURLToPath(new URL("../dist/cli.js", import.meta.url));

await import(entry);
