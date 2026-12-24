import { randomBytes } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";

// Browser tests run the built app (pnpm build first) against a throwaway fixture.
// Each checkout gets its own port, derived from its path, so worktrees running the gate at the
// same time don't collide. E2E_PORT still overrides it.
const portOf = (path: string): number => 4400 + ([...path].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 500);
export const PORT = Number(process.env.E2E_PORT ?? portOf(new URL(".", import.meta.url).pathname));
// The server's launch key (src/server/guard.ts), made here so the test server and the specs' own
// requests agree on it. Workers and the web server inherit it from this process.
export const KEY = (process.env.E2E_LAUNCH_KEY ??= randomBytes(24).toString("base64url"));
// `pnpm e2e` runs the spec files side by side, each as its own slot: its own server, store, repo copy
// and results folder, so no file sees another's changes (scripts/e2e.ts).
const SLOT = process.env.E2E_SLOT ? `${process.env.E2E_SLOT}/` : "";
export const RUN_DIR = new URL(`./e2e/.run/${SLOT}`, import.meta.url).pathname;

export default defineConfig({
  testDir: "./e2e",
  outputDir: `./test-results/${SLOT}`,
  workers: 1,
  snapshotPathTemplate: "{testDir}/__screenshots__/{testFilePath}/{arg}{ext}",
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: "disabled" } },
  // The fixture's board has no sections: mark it laid out already, so opening it doesn't tidy it under
  // every test. board.spec.ts clears this to check that a never-sorted board lays itself out once.
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    ...devices["Desktop Chrome"],
    viewport: { width: 1440, height: 900 },
    // The specs' own API calls carry the key; the app reads its own from the page.
    extraHTTPHeaders: { "x-tract-key": KEY },
    storageState: { cookies: [], origins: [{ origin: `http://127.0.0.1:${PORT}`, localStorage: [{ name: "tract:laid-out:strelva", value: "1" }, { name: "tract:layout", value: "map" }] }] },
  },
  webServer: { command: "node e2e/serve.ts", url: `http://127.0.0.1:${PORT}/`, reuseExistingServer: false, timeout: 30_000 },
});
