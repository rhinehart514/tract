import { defineConfig, devices } from "@playwright/test";

// Browser tests run the built app (pnpm build first) against a throwaway fixture.
// E2E_PORT lets two checkouts run the gate at once.
export const PORT = Number(process.env.E2E_PORT ?? 4357);
export const RUN_DIR = new URL("./e2e/.run/", import.meta.url).pathname;

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  snapshotPathTemplate: "{testDir}/__screenshots__/{testFilePath}/{arg}{ext}",
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: "disabled" } },
  use: { baseURL: `http://127.0.0.1:${PORT}`, ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
  webServer: { command: "node e2e/serve.ts", url: `http://127.0.0.1:${PORT}/api/state`, reuseExistingServer: false, timeout: 30_000 },
});
