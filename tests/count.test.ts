// Can this product count? (docs/explorations/go-wide.md, 1; src/core/count.ts, src/canvas/count.ts.) The
// fixture is shaped like Strelva's site before and after its PR 680: a privacy filter that rebuilt every
// pageview from origin and path, and a waitlist that never said which link brought a sign-up.

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { countFileWanted, countVerdict, countWhere, readCountCode, TEST_REF, type CodeFile, type PageLoad } from "../src/core/count.ts";
import { startRepo } from "../src/truth/start.ts";
import { memoryStore } from "../src/shared/store.ts";

// ---- Strelva's site, before PR 680 ----
const PRIVACY_BEFORE = `import type { BeforeSendEvent } from "@vercel/analytics";

// Referrer is collected separately by Vercel and is not exposed to beforeSend.
export function hasSafeReferrer(referrer: string, origin: string, publicPaths: readonly string[]): boolean {
  if (!referrer) return true;
  try {
    const url = new URL(referrer);
    return /^https?:$/.test(url.protocol) && !url.search && !url.hash && (url.origin === origin ? publicPaths.includes(url.pathname) : url.pathname === "/");
  } catch { return false; }
}

export function publicPageview(event: BeforeSendEvent, origin: string, publicPaths: readonly string[]): BeforeSendEvent | null {
  if (event.type !== "pageview") return null;
  try {
    const url = new URL(event.url);
    if (url.origin !== origin || !publicPaths.includes(url.pathname)) return null;
    // Construct a fresh event: never forward event properties, query or hash.
    return { type: "pageview", url: \`\${url.origin}\${url.pathname}\` };
  } catch { return null; }
}
`;
const ANALYTICS = `"use client";
import { useEffect } from "react";
import { publicPageview } from "@/lib/analytics-privacy";
export function PublicAnalytics({ publicPaths }: { publicPaths: string[] }) {
  useEffect(() => {
    void import("@vercel/analytics").then(({ inject }) => {
      inject({ beforeSend: event => publicPageview(event, location.origin, publicPaths) });
    });
  }, [publicPaths]);
  return null;
}
`;
const ROUTE_BEFORE = `import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
const text = (max: number) => z.string().trim().max(max).default("");
const Waitlist = z.object({ email: z.string().email(), organization: text(200), via: text(80) });
export async function POST(req: NextRequest) {
  const entry = Waitlist.parse(await req.json());
  const lines = [entry.organization && \`Agency: \${entry.organization}\`, entry.via && \`Invited by: \${entry.via}\`].filter(Boolean);
  return NextResponse.json({ ok: true, lines });
}
`;
const FORM_BEFORE = `import { useRef } from "react";
export function JoinForm({ via }: { via?: string }) {
  const focusRef = useRef<HTMLInputElement>(null);
  const base = () => ({ role: "agency", via: via ?? "", trap: "" });
  const join = () => fetch("/api/waitlist", { method: "POST", body: JSON.stringify(base()) });
  return <input ref={focusRef} onBlur={join} />;
}
`;

// ---- after PR 680 ----
const LINK_REF = `const REF = /^[a-z0-9][a-z0-9-]{0,59}$/;
export function refOf(search: string): string | undefined {
  const ref = new URLSearchParams(search).get("ref")?.trim().toLowerCase();
  return ref && REF.test(ref) ? ref : undefined;
}
export const isRef = (value: string): boolean => REF.test(value);
export function keptRef(): string { try { return sessionStorage.getItem("site-ref") ?? ""; } catch { return ""; } }
`;
const PRIVACY_AFTER = PRIVACY_BEFORE.replace('import type { BeforeSendEvent } from "@vercel/analytics";', 'import type { BeforeSendEvent } from "@vercel/analytics";\nimport { refOf } from "./link-ref";').replace(
  "return { type: \"pageview\", url: `${url.origin}${url.pathname}` };",
  "const ref = refOf(url.search);\n    return { type: \"pageview\", url: `${url.origin}${url.pathname}${ref ? `?ref=${ref}` : \"\"}` };",
);
const ROUTE_AFTER = ROUTE_BEFORE.replace("via: text(80) });", "via: text(80), ref: text(60).transform(r => (isRef(r) ? r : \"\")) });").replace("entry.via && `Invited by: ${entry.via}`]", "entry.via && `Invited by: ${entry.via}`, entry.ref && `From link: ${entry.ref}`]");
const FORM_AFTER = FORM_BEFORE.replace('import { useRef } from "react";', 'import { useRef } from "react";\nimport { keptRef } from "@/lib/link-ref";').replace('via: via ?? "", trap: ""', 'via: via ?? "", ref: keptRef(), trap: ""');

const before: CodeFile[] = [
  { path: "apps/site/src/lib/analytics-privacy.ts", text: PRIVACY_BEFORE },
  { path: "apps/site/src/components/PublicAnalytics.tsx", text: ANALYTICS },
  { path: "apps/site/src/app/api/waitlist/route.ts", text: ROUTE_BEFORE },
  { path: "apps/site/src/components/launch/JoinForm.tsx", text: FORM_BEFORE },
];
const after: CodeFile[] = [
  { path: "apps/site/src/lib/analytics-privacy.ts", text: PRIVACY_AFTER },
  { path: "apps/site/src/lib/link-ref.ts", text: LINK_REF },
  { path: "apps/site/src/components/PublicAnalytics.tsx", text: ANALYTICS },
  { path: "apps/site/src/app/api/waitlist/route.ts", text: ROUTE_AFTER },
  { path: "apps/site/src/components/launch/JoinForm.tsx", text: FORM_AFTER },
];
const kept: PageLoad = { url: `https://strelva.com/?ref=${TEST_REF}`, status: 200, finalUrl: `https://strelva.com/?ref=${TEST_REF}` };

describe("reading the code", () => {
  it("fails Strelva before PR 680: the filter drops the ref and the waitlist never records it", () => {
    expect(PRIVACY_AFTER).not.toBe(PRIVACY_BEFORE);
    const c = readCountCode(before);
    expect(c.pageviews).toEqual({ state: "strips", where: "apps/site/src/lib/analytics-privacy.ts" });
    expect(c.signup).toEqual({ state: "misses", where: "apps/site/src/app/api/waitlist/route.ts" });
    const v = countVerdict(c, kept);
    expect(v.ok).toBe(false);
    expect(v.level).toBe("fail");
    expect(v.line).toBe("Can't count yet: the analytics drop ?ref= from pageviews, and sign-ups don't say which link brought them.");
    expect(countWhere(c)).toBe("apps/site/src/lib/analytics-privacy.ts drops the query; apps/site/src/app/api/waitlist/route.ts never records the ref");
    // The fix is the code change PR 680 made, in words a run can act on.
    expect(v.fix?.title).toBe("Keep the link's ref on pageviews and sign-ups");
    expect(v.fix?.change).toContain("apps/site/src/lib/analytics-privacy.ts");
    expect(v.fix?.change).toContain("From link: <ref>");
    expect((v.fix?.title.length ?? 99) <= 70).toBe(true);
  });

  it("passes Strelva after PR 680", () => {
    const c = readCountCode(after);
    expect(c.pageviews.state).toBe("keeps");
    expect(c.signup).toEqual({ state: "records", where: "apps/site/src/app/api/waitlist/route.ts" });
    const v = countVerdict(c, kept);
    expect(v).toMatchObject({ ok: true, level: "pass", fix: null });
    expect(v.line).toBe("Counts: a visit by a tagged link keeps its ref on strelva.com, and a sign-up says which link brought it.");
  });

  it("doesn't take React's ref={…} or a referrer for the link's ref", () => {
    expect(readCountCode([{ path: "src/components/SignupForm.tsx", text: FORM_BEFORE }]).signup.state).toBe("misses");
    expect(readCountCode([{ path: "src/lib/privacy.ts", text: "const referrer = document.referrer; export const clean = (u: URL) => `${u.origin}${u.pathname}`;" }]).pageviews.state).toBe("strips");
  });

  it("keeps the query when analytics run without a filter, and says when there's nothing to count with", () => {
    expect(readCountCode([{ path: "src/app/layout.tsx", text: 'import { Analytics } from "@vercel/analytics/react";' }]).pageviews).toEqual({ state: "keeps", where: "src/app/layout.tsx" });
    expect(readCountCode([{ path: "src/index.ts", text: "export const x = 1;" }])).toEqual({ pageviews: { state: "none", where: null }, signup: { state: "none", where: null } });
    expect(countVerdict(readCountCode([]), kept).level).toBe("warn");
  });

  it("skips tests, build output and anything that isn't code", () => {
    expect(countFileWanted("apps/site/src/lib/analytics-privacy.ts")).toBe(true);
    expect(countFileWanted("apps/site/tests/contracts/link-ref.test.mjs")).toBe(false);
    expect(countFileWanted("node_modules/@vercel/analytics/dist/index.js")).toBe(false);
    expect(countFileWanted(".next/static/chunks/app.js")).toBe(false);
    expect(countFileWanted("README.md")).toBe(false);
  });
});

describe("following the test link", () => {
  it("fails when a redirect drops the ref before the page, even with code that keeps it", () => {
    const v = countVerdict(readCountCode(after), { url: `https://strelva.com/?ref=${TEST_REF}`, status: 200, finalUrl: "https://www.strelva.com/" });
    expect(v.level).toBe("fail");
    expect(v.line).toBe("Can't count yet: the site's redirect drops ?ref=.");
    expect(v.fix?.change).toContain("keep the query on that redirect");
  });

  it("says so in one line when the site won't open, without a fix to offer", () => {
    const v = countVerdict(readCountCode(after), { url: "https://strelva.com/?ref=x", status: null, finalUrl: null, error: "getaddrinfo ENOTFOUND strelva.com" });
    expect(v).toMatchObject({ level: "warn", fix: null, line: "Couldn't open strelva.com with a test link: getaddrinfo ENOTFOUND strelva.com." });
    expect(countVerdict(readCountCode(after), null).level).toBe("warn");
  });
});

describe("the check on a product", () => {
  let gtm: Gtm;
  let dir: string;
  let loads: string[];
  const write = (files: CodeFile[]) => {
    for (const f of files) {
      mkdirSync(dirname(join(dir, f.path)), { recursive: true });
      writeFileSync(join(dir, f.path), f.text);
    }
    execFileSync("git", ["add", "-A"], { cwd: dir });
    execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "site", "--no-verify"], { cwd: dir });
  };
  beforeEach(async () => {
    loads = [];
    gtm = await createGtm(await memoryStore(), () => Promise.resolve([]), {
      loadPage: (url) => {
        loads.push(url);
        return Promise.resolve({ url, status: 200, finalUrl: url });
      },
    });
    dir = mkdtempSync(join(tmpdir(), "tract-count-"));
    execFileSync("git", ["init", "-q"], { cwd: dir });
    writeFileSync(join(dir, "README.md"), "# Agency Site\n\nEvery client change lands on the care report, live at https://agency.example.org today.\n");
    startRepo(dir);
    await gtm.truth.register(dir);
  });
  afterEach(async () => {
    await gtm.close();
  });

  it("opens the site once with a test ref, fails in get_checks, and offers the fix as one code change for the person to start", async () => {
    const prev = process.env.TRACT_COUNT_CHECK;
    process.env.TRACT_COUNT_CHECK = "on";
    try {
      write(before);
      const P = (await gtm.truth.list())[0]?.id ?? "";
      const c = await gtm.count.run(P);
      expect(loads).toEqual([`https://agency.example.org/?ref=${TEST_REF}`]);
      expect(c).toMatchObject({ level: "fail", site: "https://agency.example.org" });
      expect(c?.change).toBeTypeOf("number");
      const change = await gtm.changes.get(c?.change ?? 0);
      // Proposed, never started: only the person starts it, and their merge is the yes.
      expect(change).toMatchObject({ status: "proposed", proposedBy: "Tract", title: "Keep the link's ref on pageviews and sign-ups" });
      expect((await gtm.checks(P)).checks.find((x) => x.id === "count")).toMatchObject({ level: "fail", title: c?.line, detail: expect.stringContaining("apps/site/src/lib/analytics-privacy.ts drops the query") });
      expect((await gtm.workspace(P)).waiting.some((t) => t.id === `change-${change.id}` && t.title === "Change the product: Keep the link's ref on pageviews and sign-ups")).toBe(true);
      // Said once in Activity.
      expect((await gtm.activity.list(P)).filter((e) => e.said === c?.line)).toHaveLength(1);

      // Nothing moved: a due run keeps the last verdict and opens nothing.
      await gtm.count.run(P, { due: true });
      expect(loads).toHaveLength(1);
      // Asked again, it's the same change, not a second.
      expect((await gtm.count.run(P))?.change).toBe(change.id);
      expect((await gtm.changes.list(P)).length).toBe(1);

      // The fix lands (the code moves): it passes, and says so.
      write(after);
      const ok = await gtm.count.run(P, { due: true });
      expect(ok).toMatchObject({ level: "pass", change: null });
      expect((await gtm.checks(P)).checks.find((x) => x.id === "count")).toBeUndefined();
      expect((await gtm.checks(P)).passed).toContain("Counting");
    } finally {
      if (prev === undefined) delete process.env.TRACT_COUNT_CHECK;
      else process.env.TRACT_COUNT_CHECK = prev;
    }
  });
});
