#!/usr/bin/env node
// Plain JavaScript that any Node parses, so an old Node gets one clear line instead of a stack trace.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const NEED = [24, 15];
const [major, minor] = process.versions.node.split(".").map(Number);
if (major < NEED[0] || (major === NEED[0] && minor < NEED[1])) {
  process.stderr.write(`Tract needs Node ${NEED.join(".")} or newer; you have ${process.versions.node}. Install it from https://nodejs.org\n`);
  process.exit(1);
}

// In the repo Node runs the TypeScript sources directly (type stripping). The npm package ships
// no sources, only dist/ (scripts/build-node.ts), because Node won't strip types under node_modules.
const source = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const entry = existsSync(source) ? source : fileURLToPath(new URL("../dist/cli.js", import.meta.url));

// Help is the comment at the top of the CLI, the one list of commands there is.
if (["--help", "-h", "help"].includes(process.argv[2] ?? "")) {
  const lines = readFileSync(entry, "utf8").split("\n");
  const end = lines.findIndex((l) => !l.startsWith("//"));
  process.stdout.write(`Tract: your go-to-market in a file in your repo, checked against your code.\n\n${lines.slice(1, end).map((l) => l.replace(/^\/\/ ?/, "")).join("\n")}\n`);
  process.exit(0);
}

await import(entry);
