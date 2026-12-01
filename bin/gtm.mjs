#!/usr/bin/env node
// Node runs the TypeScript sources directly (type stripping), so there is no build step for the CLI.
import { fileURLToPath } from "node:url";
await import(fileURLToPath(new URL("../src/cli.ts", import.meta.url)));
