import { defineConfig, devices } from "@playwright/test";

// Browser tests run the built app (pnpm build first) against a throwaway fixture.
// Each checkout gets its own port, derived from its path, so worktrees running the gate at the
// same time don't collide. E2E_PORT still overrides it.
const portOf = (path: string): number => 4400 + ([...path].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 500);
export const PORT = Number(process.env.E2E_PORT ?? portOf(new URL(".", import.meta.url).pathname));
export const RUN_DIR = new URL("./e2e/.run/", import.meta.url).pathname;
// No desktop notifications from agent tools the tests call.
process.env.TRACT_NOTIFY ??= "off";
// What the app's own page sends on every write (src/server/http.ts personOnly). Tests stand in for the person.
export const PERSON = { "sec-fetch-site": "same-origin" };

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  snapshotPathTemplate: "{testDir}/__screenshots__/{testFilePath}/{arg}{ext}",
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: "disabled" } },
  // The fixture's board has no sections: mark it laid out already, so opening it doesn't tidy it under
  // every test. board.spec.ts clears this to check that a never-sorted board lays itself out once.
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    ...devices["Desktop Chrome"],
    viewport: { width: 1440, height: 900 },
    storageState: { cookies: [], origins: [{ origin: `http://127.0.0.1:${PORT}`, localStorage: [{ name: "tract:laid-out:strelva", value: "1" }] }] },
  },
  webServer: { command: "node e2e/serve.ts", url: `http://127.0.0.1:${PORT}/api/state`, reuseExistingServer: false, timeout: 30_000 },
});
