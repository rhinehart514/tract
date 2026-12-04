// Every component in every state, screenshotted at phone, laptop and wide. A visual change
// shows up as an image diff: update on purpose with `pnpm e2e --update-snapshots`.
import { expect, test } from "@playwright/test";

for (const [name, width, height] of [["phone", 390, 844], ["laptop", 1440, 900], ["wide", 2560, 1440]] as const) {
  test(`gallery at ${name}`, async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await page.setViewportSize({ width, height });
    await page.goto("/#/dev");
    await page.waitForLoadState("networkidle");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await expect(page).toHaveScreenshot(`gallery-${name}.png`, { fullPage: true });
    expect(errors).toEqual([]);
  });
}
