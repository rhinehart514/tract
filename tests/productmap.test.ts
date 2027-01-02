// The map of a product read from its code (src/core/productparts.ts, src/truth/productmap.ts), and where
// a change is put on it (src/core/placing.ts). Every project here is made up. How often it's right on real
// ones was measured apart from this, and isn't something a test can hold.

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { readCode } from "../src/core/codefile.ts";
import { appsIn, routesIn } from "../src/core/nextroutes.ts";
import { place } from "../src/core/placing.ts";
import { feels, type ProductMap } from "../src/core/productparts.ts";
import { commit, folder, openProduct, type Source } from "../src/truth/productmap.ts";

const held = (files: Record<string, string>): Source & { files: Record<string, string> } => ({
  files,
  list: () => Promise.resolve(Object.keys(files)),
  read: (paths) => Promise.resolve(new Map(paths.map((p) => [p, files[p] ?? null]))),
});
const mapOf = async (files: Record<string, string>): Promise<ProductMap> => (await openProduct(held(files))).map;
const addresses = (map: ProductMap, kind: "page" | "api") => map.routes.filter((r) => r.kind === kind).map((r) => r.address).sort();
const felt = (map: ProductMap, file: string) => feels(map, file).map((f) => f.key).sort();

const page = (...takes: string[]) => `${takes.join("\n")}\nexport default function Page() { return null; }\n`;

// One app, the newer way of laying it out.
const SAMPLE: Record<string, string> = {
  "package.json": JSON.stringify({ name: "sample", dependencies: { next: "16", stripe: "1", resend: "1" } }),
  "next.config.ts": "export default {};",
  "tsconfig.json": `{ // where "@/..." goes\n "compilerOptions": { "paths": { "@/*": ["./src/*"], }, } }`,
  "SECURITY.md": "# Security",
  "CONTRIBUTING.md": "# Contributing",
  "src/app/layout.tsx": `import { Shell } from "@/components/shell";\nexport default function Layout() { return null; }`,
  "src/app/page.tsx": page(),
  "src/app/(shop)/orders/page.tsx": page(`import { OrderTable } from "@/components";`),
  "src/app/(shop)/orders/[id]/page.tsx": page(`import { money } from "@/lib/money";`),
  "src/app/(shop)/reports/page.tsx": page(`import { ReportCard } from "@/components";`, `const load = () => fetch("/api/reports?all=1");`),
  "src/app/(shop)/reports/_parts/page.tsx": page(),
  "src/app/billing/page.tsx": page(`import { money } from "@/lib/money";`),
  "src/app/api/reports/route.ts": `import { listReports } from "@/lib/reports/store";\nexport async function GET() {}`,
  "src/app/api/orders/[id]/refund/route.ts": `import { refund } from "@/lib/orders/refund";\nexport async function POST() {}`,
  "src/app/api/webhooks/stripe/route.ts": `import Stripe from "stripe";\nexport async function POST() {}`,
  "src/components/index.ts": `export { OrderTable } from "./orders/order-table";\nexport * from "./reports/report-card";`,
  "src/components/shell.tsx": "export const Shell = () => null;",
  "src/components/orders/order-table.tsx": "export const OrderTable = () => null;",
  "src/components/reports/report-card.tsx": "export const ReportCard = () => null;",
  "src/lib/money.ts": "export const money = (n: number) => n;",
  "src/lib/orders/refund.ts": `import Stripe from "stripe";\nexport const refund = () => null;`,
  "src/lib/reports/store.ts": "export const listReports = () => [];",
};

// Several apps in one folder, one of them the older way, sharing packages and talking through a typed client.
const LIBRARY: Record<string, string> = {
  "package.json": JSON.stringify({ name: "library", workspaces: ["apps/*", "packages/*"] }),
  "apps/web/package.json": JSON.stringify({ name: "@library/web", dependencies: { next: "15", "@library/server": "*" } }),
  "apps/web/src/pages/_app.tsx": page(),
  "apps/web/src/pages/404.tsx": page(),
  "apps/web/src/pages/index.tsx": page(),
  "apps/web/src/pages/loans/index.tsx": page(`const q = trpc.loans.list.useQuery();`),
  "apps/web/src/pages/shelves/[shelfId].tsx": page(`const q = trpc.shelves.get.useQuery();`),
  "apps/web/src/pages/api/export/[format].ts": "export default function handler() {}",
  "apps/marketing/next.config.mjs": "export default {};",
  "apps/marketing/package.json": JSON.stringify({ name: "@library/marketing", dependencies: { next: "15" } }),
  "apps/marketing/app/pricing/page.tsx": page(),
  "apps/mobile/package.json": JSON.stringify({ name: "@library/mobile", dependencies: { expo: "1" } }),
  "apps/mobile/app/index.tsx": page(),
  "packages/server/package.json": JSON.stringify({ name: "@library/server", exports: { ".": { types: "./dist/index.d.ts", default: "./src/index.ts" } } }),
  "packages/server/src/index.ts": `import { loansRouter } from "./routers/loans";\nimport { shelvesRouter } from "./routers/shelves";\nexport const appRouter = router({\n  loans: loansRouter,\n  shelves: shelvesRouter,\n});`,
  "packages/server/src/routers/loans.ts": `import { due } from "../due";\nexport const loansRouter = router({});`,
  "packages/server/src/routers/shelves.ts": "export const shelvesRouter = router({});",
  "packages/server/src/due.ts": "export const due = () => 0;",
};

describe("the pages and routes of a Next.js project", () => {
  it("finds both in the newer layout, and takes no notes for pages", async () => {
    const map = await mapOf(SAMPLE);
    expect(addresses(map, "page")).toEqual(["/", "/billing", "/orders", "/orders/[id]", "/reports"]);
    expect(addresses(map, "api")).toEqual(["/api/orders/[id]/refund", "/api/reports", "/api/webhooks/stripe"]);
  });
  it("finds both in the older layout, in every app the folder holds", async () => {
    const map = await mapOf(LIBRARY);
    expect(map.apps).toEqual(["apps/marketing", "apps/web"]);
    expect(addresses(map, "page")).toEqual(["/", "/loans", "/pricing", "/shelves/[shelfId]"]);
    expect(addresses(map, "api")).toEqual(["/api/export/[format]"]);
    expect(map.routes.find((r) => r.address === "/pricing")?.app).toBe("apps/marketing");
  });
  it("finds none where there's no Next.js", () => {
    const files = ["package.json", "app/page.tsx", "pages/index.tsx"];
    expect(appsIn(files)).toEqual([]);
    expect(routesIn(files, [])).toEqual([]);
  });
});

describe("the parts of a product", () => {
  it("are what its pages, routes and code are called", async () => {
    const map = await mapOf(SAMPLE);
    const part = (key: string) => map.parts.find((p) => p.key === key);
    expect(part("order")).toMatchObject({ name: "Orders", sort: "pages" });
    expect(part("order")?.pages).toHaveLength(2);
    expect(part("order")?.routes.map((r) => r.address)).toEqual(["/api/orders/[id]/refund"]);
    expect(part("report")?.routes).toHaveLength(1);
    expect(map.parts.map((p) => p.key)).toEqual(expect.arrayContaining(["home", "billing"]));
  });
  it("keep an app that isn't Next.js as one of its own", async () => {
    expect((await mapOf(LIBRARY)).parts.find((p) => p.key === "app:apps/mobile")).toMatchObject({ sort: "app", dir: "apps/mobile" });
  });
  it("say which outside services the code takes, and where", async () => {
    const { services } = await mapOf(SAMPLE);
    expect(services.map((s) => s.name)).toEqual(["Stripe"]);
    expect(services[0]?.files.sort()).toEqual(["src/app/api/webhooks/stripe/route.ts", "src/lib/orders/refund.ts"]);
  });
});

describe("what leans on a file", () => {
  it("is found through a short name, and past a file that only passes others on", async () => {
    const map = await mapOf(SAMPLE);
    expect(felt(map, "src/components/orders/order-table.tsx")).toEqual(["order"]);
    expect(felt(map, "src/components/reports/report-card.tsx")).toEqual(["report"]);
    expect(felt(map, "src/lib/money.ts")).toEqual(["billing", "order"]);
  });
  it("is found through an address a page calls", async () => {
    expect(felt(await mapOf(SAMPLE), "src/lib/reports/store.ts")).toEqual(["report"]);
  });
  it("is every page a layout wraps", async () => {
    expect(felt(await mapOf(SAMPLE), "src/components/shell.tsx")).toEqual(["billing", "home", "order", "report"]);
    expect(felt(await mapOf(LIBRARY), "apps/web/src/pages/_app.tsx")).toEqual(["home", "loan", "shelf"].map((k) => (k === "shelf" ? expect.stringMatching(/^shel/) : k)));
  });
  it("is found through a typed call, without every part leaning on every router", async () => {
    expect(felt(await mapOf(LIBRARY), "packages/server/src/due.ts")).toEqual(["loan"]);
  });
  it("isn't moved by a type, or by a file halfway through being typed", () => {
    expect(readCode(`import type { A } from "./a";\nimport { type B } from "./b";`).takes).toEqual([]);
    expect(readCode(`import { a } from "./a";\nexport const x = {`).takes).toEqual([{ from: "./a", names: ["a"] }]);
  });
});

describe("where a change belongs", () => {
  it("names the part, apart from what may feel it", async () => {
    const map = await mapOf(SAMPLE);
    const p = place(map, [{ path: "src/app/(shop)/orders/page.tsx" }, { path: "src/components/orders/order-table.tsx" }, { path: "src/lib/money.ts" }]);
    expect(p.part).toBe("order");
    expect(p.affected.map((a) => a.key)).toContain("billing");
    expect(p.affected.map((a) => a.key)).not.toContain("order");
  });
  it("places code behind the scenes", async () => {
    expect(place(await mapOf(SAMPLE), [{ path: "src/app/api/orders/[id]/refund/route.ts" }, { path: "src/lib/orders/refund.ts" }]).part).toBe("order");
  });
  it("says it isn't sure, and still says what may feel it", async () => {
    const map = await mapOf(SAMPLE);
    const p = place(map, [{ path: "src/lib/money.ts" }]);
    expect(p.part).toBeNull();
    expect(p.affected.map((a) => a.key).sort()).toEqual(["billing", "order"]);
    for (const path of ["README.md", "pnpm-lock.yaml", ".github/workflows/ci.yml"]) expect(place(map, [{ path }]).part, path).toBeNull();
  });
  it("offers its best guesses, which never add up to more than one", async () => {
    const { likely } = place(await mapOf(SAMPLE), [{ path: "src/lib/orders/refund.ts" }, { path: "src/lib/reports/store.ts" }]);
    expect(likely.map((l) => l.key).sort()).toEqual(expect.arrayContaining(["order", "report"]));
    expect(likely.reduce((n, l) => n + l.share, 0)).toBeLessThanOrEqual(1);
  });
  it("says so when a file is everybody's, and lights only the nearest", async () => {
    const files = { ...SAMPLE };
    for (const k of ["teams", "plans", "drafts", "offices", "events", "notes"]) files[`src/app/${k}/page.tsx`] = page();
    const p = place(await mapOf(files), [{ path: "src/components/shell.tsx" }]);
    expect(p.everywhere).toEqual(["src/components/shell.tsx"]);
    expect(p.affected.length).toBeLessThanOrEqual(7);
  });
  it("places a file that's gone by where it was", async () => {
    const source = held({ ...SAMPLE });
    const open = await openProduct(source);
    const before = open.map;
    const gone = ["src/app/(shop)/reports/page.tsx", "src/app/api/reports/route.ts", "src/lib/reports/store.ts", "src/components/reports/report-card.tsx"];
    for (const f of gone) Reflect.deleteProperty(source.files, f);
    const after = await open.changed(gone);
    expect(after.parts.some((p) => p.key === "report")).toBe(false);
    expect(place(after, gone.map((path) => ({ path })), before).part).toBe("report");
  });
});

describe("reading it from a folder and from git", () => {
  const dir = mkdtempSync(join(tmpdir(), "tract-map-"));
  const git = (...args: string[]) => execFileSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { encoding: "utf8" });
  const write = (f: string, text: string) => {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    writeFileSync(join(dir, f), text);
  };
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("says the same either way, and reads again only what changed", async () => {
    for (const [f, text] of Object.entries(SAMPLE)) write(f, text);
    write(".gitignore", "node_modules\n");
    write("node_modules/thing/app/page.tsx", page());
    git("init", "-q");
    git("add", "-A");
    git("commit", "-qm", "first");
    const open = await openProduct(folder(dir));
    const was = await openProduct(commit(dir, "HEAD"));
    expect(open.map.routes.map((r) => r.file).sort()).toEqual(was.map.routes.map((r) => r.file).sort());
    expect(open.map.routes.some((r) => r.file.includes("node_modules"))).toBe(false);

    // A new page that isn't in git yet, leaning on code that was already there.
    write("src/app/offices/page.tsx", page(`import { money } from "@/lib/money";`));
    await open.changed(["src/app/offices/page.tsx"]);
    expect(addresses(open.map, "page")).toContain("/offices");
    expect(felt(open.map, "src/lib/money.ts")).toEqual(["billing", "office", "order"]);
    expect(addresses(was.map, "page")).not.toContain("/offices");
  });
});
