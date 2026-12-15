// Count it names a source only when it can really see the number (docs/evaluation/round-2.md): the
// tools a product's code uses, read from what the code does (a package, a script, an SDK call), never
// from a word ("implausible" isn't Plausible), and Vercel only for a site Vercel serves with Web Analytics.

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { proposeBinding } from "../src/core/binding.ts";
import { readCode } from "../src/truth/codetools.ts";

const made: string[] = [];
const repo = (files: Record<string, string>): string => {
  const dir = mkdtempSync(join(tmpdir(), "tract-codetools-"));
  made.push(dir);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  execFileSync("git", ["init", "-q"], { cwd: dir });
  execFileSync("git", ["add", "-A"], { cwd: dir });
  return dir;
};
afterAll(() => {
  for (const d of made) rmSync(d, { recursive: true, force: true });
});

const visits = { primary: "Weekly visitors", test: { by: "2027-01-31", pass: "100 weekly visitors" } };
const connected = ["Vercel", "claude.ai PostHog", "Gmail"];

describe("Which tools a product's code uses", () => {
  it("reads whole uses, not words inside other words or a provider's name", async () => {
    const dir = repo({
      "src/copy.ts": `export const line = "That claim is implausible"; // stripes on the wall\nconst provider = "stripe";\n`,
      "src/pay.ts": `import Stripe from "stripe";\nexport const s = new Stripe(key);\n`,
    });
    expect((await readCode(dir)).tools).toEqual(["Stripe"]);
  });

  it("finds a PHP checkout, a script tag and a dependency", async () => {
    const dir = repo({
      "checkout.php": `<?php $session = \\Stripe\\Checkout\\Session::create([]);`,
      "index.html": `<script defer data-domain="example.com" src="https://plausible.io/js/script.js"></script>`,
      "package.json": JSON.stringify({ dependencies: { "posthog-js": "^1.200.0" } }),
    });
    expect((await readCode(dir)).tools).toEqual(["Stripe", "PostHog", "Plausible"]);
  });

  it("skips tests, fixtures, integrations and a file that lists many tools", async () => {
    const dir = repo({
      "tests/pay.test.ts": `import Stripe from "stripe";`,
      "src/connections/stripe.ts": `fetch("https://api.stripe.com/v1/charges")`,
      "src/tools.ts": `const known = ["posthog-js", "@vercel/analytics", "plausible-tracker", "fathom-client", "mixpanel-browser"];`,
    });
    expect((await readCode(dir)).tools).toEqual([]);
  });

  it("Vercel Web Analytics counts only on a site Vercel serves", async () => {
    const onVercel = repo({ "package.json": JSON.stringify({ dependencies: { "@vercel/analytics": "^1.0.0" } }), "vercel.json": "{}" });
    expect(await readCode(onVercel)).toEqual({ tools: ["Vercel"], hosts: ["Vercel"] });
    const noConfig = repo({ "package.json": JSON.stringify({ dependencies: { "@vercel/analytics": "^1.0.0" } }) });
    expect((await readCode(noConfig)).tools).toEqual(["Vercel"]);
    const onFirebase = repo({ "package.json": JSON.stringify({ dependencies: { "@vercel/analytics": "^1.0.0", firebase: "^11.0.0" } }), "apphosting.yaml": "runConfig: {}\n" });
    expect(await readCode(onFirebase)).toEqual({ tools: ["Firebase"], hosts: ["Firebase App Hosting"] });
  });
});

describe("Count it on a site, from fixture repos", () => {
  const propose = async (dir: string, granted: string[] = []) => proposeBinding(visits, { name: "Buffalo Projects", granted, connected, code: { tools: (await readCode(dir)).tools, site: "buffaloprojects.com" } });

  it("a Firebase site with Google Analytics: never Vercel, even with Vercel connected; add PostHog", async () => {
    const dir = repo({
      "apphosting.yaml": "runConfig: {}\n",
      ".vercelignore": "*\n",
      "src/analytics.ts": "script.src = `https://www.googletagmanager.com/gtag/js?id=${id}`;\nwindow.gtag('config', id);\n",
    });
    expect(await propose(dir)).toMatchObject({ step: "Add PostHog to buffaloprojects.com", binding: { from: "PostHog" }, why: "Google Analytics is on buffaloprojects.com, but no tool here can read it." });
  });

  it("once the code loads posthog-js: PostHog, granted under its read policy", async () => {
    const dir = repo({ "apphosting.yaml": "runConfig: {}\n", "package.json": JSON.stringify({ dependencies: { "posthog-js": "^1.200.0" } }) });
    expect(await propose(dir)).toMatchObject({ step: "Let Claude read PostHog for Buffalo Projects", binding: { from: "PostHog" } });
    expect(await propose(dir, ["claude.ai PostHog"])).toMatchObject({ step: null, binding: { from: "PostHog" } });
  });

  it("a Vercel site with Web Analytics: Vercel", async () => {
    const dir = repo({ "vercel.json": "{}", "package.json": JSON.stringify({ dependencies: { "@vercel/analytics": "^1.0.0" } }) });
    expect(await propose(dir)).toMatchObject({ step: "Let Claude read Vercel for Buffalo Projects", binding: { from: "Vercel" } });
  });
});
