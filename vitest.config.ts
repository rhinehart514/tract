import { defineConfig } from "vitest/config";
// The count check's page load (src/canvas/count.ts) stays off the network in tests; a test that wants
// one passes its own loader.
export default defineConfig({ test: { include: ["tests/**/*.test.ts"], environment: "node", env: { TRACT_COUNT_CHECK: "off" } } });
