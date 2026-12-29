// Screenshots of the portfolio at 100 products, and what one file change costs an open home.
// Start Cofork on the store `scripts/hundred.ts generate 100` made, on a spare port:
//   TRACT_STORE=$HUNDRED_ROOT/store-100/tract.pg TRACT_DB=$HUNDRED_ROOT/store-100/tract.db \
//   TRACT_YOU=$HUNDRED_ROOT/store-100/you.tract TRACT_PORT=4540 TRACT_PULLS=off \
//   TRACT_CLAUDE=no-agent TRACT_PAGE_PICTURES=off node bin/cofork.mjs open --no-open
// then: HUNDRED_ROOT=... node scripts/hundred-shots.ts [http://127.0.0.1:4540]
import { appendFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium, type Page } from "@playwright/test";

const BASE = process.argv[2] ?? "http://127.0.0.1:4540";
// HUNDRED_SHOTS: a subfolder of shots/hundred (e.g. "after"), so earlier shots stay as they were.
const OUT = fileURLToPath(new URL(`../docs/evaluation/shots/hundred/${process.env.HUNDRED_SHOTS ? `${process.env.HUNDRED_SHOTS}/` : ""}`, import.meta.url));
const TOUCH = `${process.env.HUNDRED_ROOT}/repos/soy-candles/soy-candles.tract`;
mkdirSync(OUT, { recursive: true });
const ready = (p: Page) => p.waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, { timeout: 60000 });
const tallest = (p: Page) => p.evaluate(() => Math.max(...[...document.querySelectorAll("*")].map((e) => e.scrollHeight)));

const b = await chromium.launch();
const out: Record<string, unknown> = {};
const page = await b.newPage({ viewport: { width: 1440, height: 900 } });
let t = Date.now();
await page.goto(`${BASE}/#/`);
await ready(page);
out.homeVisibleMs = Date.now() - t;
await page.waitForTimeout(800);
await page.screenshot({ path: `${OUT}home-top.png` });
out.homeHeight = await tallest(page);
const tall = await b.newPage({ viewport: { width: 1440, height: Math.min(Number(out.homeHeight) + 100, 30000) } });
await tall.goto(`${BASE}/#/`);
await ready(tall);
await tall.waitForTimeout(1000);
await tall.screenshot({ path: `${OUT}home-full.png` });
await tall.screenshot({ path: `${OUT}table-middle.png`, clip: { x: 0, y: Math.round(Number(out.homeHeight) / 2), width: 1440, height: 900 } });
const show = page.getByRole("button", { name: /^show$/i }).first();
if (await show.count()) {
  await show.click();
  await page.waitForTimeout(800);
  out.allDecisionsHeight = await tallest(page);
  await page.screenshot({ path: `${OUT}decisions-all-top.png` });
}
const phone = await b.newPage({ viewport: { width: 390, height: 844 } });
await phone.goto(`${BASE}/#/`);
await ready(phone);
await phone.waitForTimeout(800);
await phone.screenshot({ path: `${OUT}home-phone.png` });
t = Date.now();
await page.goto(`${BASE}/#/p/api-mocking`);
await page.waitForTimeout(500);
await ready(page);
out.productVisibleMs = Date.now() - t;
await page.waitForTimeout(1500);
await page.screenshot({ path: `${OUT}product-api-mocking.png` });

// One edit to one product's file while the home is open: what gets fetched again.
const live = await b.newPage({ viewport: { width: 1440, height: 900 } });
const hits: [string, number, number][] = [];
live.on("requestfinished", (r) => {
  const u = new URL(r.url());
  if (!u.pathname.startsWith("/api/") || u.pathname === "/api/events") return;
  void r
    .response()
    .then((res) => res?.body())
    .then((b) => hits.push([u.pathname, Math.round(r.timing().responseEnd), b?.length ?? 0]))
    .catch(() => hits.push([u.pathname, Math.round(r.timing().responseEnd), -1]));
});
await live.goto(`${BASE}/#/`);
await ready(live);
await live.waitForTimeout(2000);
const before = hits.length;
if (process.env.HUNDRED_ROOT) {
  appendFileSync(TOUCH, "\n# touched by scripts/hundred-shots.ts\n");
  await live.waitForTimeout(20000);
  out.afterOneChange = hits.slice(before);
  out.afterOneChangeBytes = hits.slice(before).reduce((n, h) => n + Math.max(0, h[2]), 0);
}
console.log(JSON.stringify(out, null, 2));
await b.close();
