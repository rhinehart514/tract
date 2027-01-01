import { defineConfig } from "vitest/config";
// Many tests start a PGlite store or run git; on a busy machine one can take well over the 5s
// default without anything being wrong. A real hang still fails, after 30s.
export default defineConfig({ test: { include: ["tests/**/*.test.ts"], environment: "node", globalSetup: ["scripts/runtemp.ts"], env: { TRACT_HOME: "off" }, testTimeout: 30_000, hookTimeout: 30_000 } });
