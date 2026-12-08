import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
// Many tests start a PGlite store or run git; on a busy machine one can take well over the 5s
// default without anything being wrong. A real hang still fails, after 30s.
// "@core" as the web app spells it, so a test can import the app's pure helpers (board/lanes.ts).
export default defineConfig({
  resolve: { alias: { "@core": fileURLToPath(new URL("./src/core", import.meta.url)) } },
  test: { include: ["tests/**/*.test.ts"], environment: "node", testTimeout: 30_000, hookTimeout: 30_000 },
});
