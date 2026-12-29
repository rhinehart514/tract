// Page pictures: what a page looked like when Cofork took a snapshot of it, for looking at on the
// canvas. Proof never rests on a picture: it attaches to the page's text in its evidence snapshot.
// A picture is a small JPEG, keyed by its own hash and the snapshot it goes with, and only ever
// added. It's taken with Playwright's Chromium when that is on the machine; when it isn't, the page
// shows its link preview and says why.

import { createHash } from "node:crypto";
import { num, str, type Row, type Sql } from "../shared/sql.ts";

export interface ShotImage {
  data: Buffer;
  width: number;
  height: number;
}

// Takes a picture of a page's first screen. Throws when it can't (no browser, the page didn't load).
export type Shoot = (url: string) => Promise<ShotImage>;

export interface ShotInfo {
  id: number;
  url: string;
  evidenceId: number;
  width: number;
  height: number;
  takenAt: string;
}

export interface Shots {
  latest(url: string): Promise<ShotInfo | null>;
  forEvidence(evidenceId: number): Promise<ShotInfo | null>;
  image(id: number): Promise<{ mime: string; data: Buffer } | null>;
  // Take a picture for this snapshot unless it has one. Never throws: a failure is kept as the reason.
  take(url: string, evidenceId: number): Promise<ShotInfo | null>;
  // Why pictures can't be taken on this machine, or why the last try on this page failed.
  problem(url?: string): string | null;
}

// The most a picture may weigh; above it, it's taken again at a lower quality, then given up on.
export const SHOT_MAX_BYTES = 220_000;
const VIEW = { width: 1280, height: 800 };

const toInfo = (r: Row): ShotInfo => ({ id: num(r.id), url: str(r.url), evidenceId: num(r.evidence_id), width: num(r.width), height: num(r.height), takenAt: str(r.taken_at) });
const COLS = "id, url, evidence_id, width, height, taken_at";

export const NO_BROWSER = "Page pictures need Playwright's Chromium on this machine (pnpm exec playwright install chromium). Showing the link preview instead.";

// One Chromium for the whole process, opened on first use and closed after a quiet minute.
export const shootWithPlaywright = (): Shoot => {
  type Browser = { newContext(o: object): Promise<{ newPage(): Promise<Page>; close(): Promise<void> }>; close(): Promise<void> };
  type Page = { goto(url: string, o: object): Promise<unknown>; waitForTimeout(ms: number): Promise<void>; screenshot(o: object): Promise<Buffer> };
  let browser: Promise<Browser> | null = null;
  let idle: ReturnType<typeof setTimeout> | undefined;
  const open = (): Promise<Browser> => {
    browser ??= (async () => {
      // A dev dependency: an install without it falls back to link previews.
      const pw = (await import("@playwright/test").catch(() => null)) as { chromium: { launch(o: object): Promise<Browser> } } | null;
      if (!pw) throw new Error(NO_BROWSER);
      return pw.chromium.launch({ headless: true }).catch(() => {
        throw new Error(NO_BROWSER);
      });
    })();
    browser.catch(() => (browser = null));
    return browser;
  };
  return async (url) => {
    clearTimeout(idle);
    const b = await open();
    const ctx = await b.newContext({ viewport: VIEW, deviceScaleFactor: 1, userAgent: "Mozilla/5.0 tract-page-snapshot (+local)" });
    try {
      const page = await ctx.newPage();
      await page.goto(url, { waitUntil: "load", timeout: 20_000 });
      // Fonts and images that arrive just after load.
      await page.waitForTimeout(600);
      for (const quality of [70, 45]) {
        const data = await page.screenshot({ type: "jpeg", quality, clip: { x: 0, y: 0, ...VIEW } });
        if (data.byteLength <= SHOT_MAX_BYTES) return { data, ...VIEW };
      }
      throw new Error("The page's picture came out too large to keep.");
    } finally {
      await ctx.close().catch(() => undefined);
      idle = setTimeout(() => {
        const was = browser;
        browser = null;
        was?.then((x) => x.close()).catch(() => undefined);
      }, 60_000);
      idle.unref?.();
    }
  };
};

export const createShots = (db: Sql, shoot: Shoot | null): Shots => {
  const failed = new Map<string, string>();
  let unavailable: string | null = shoot ? null : NO_BROWSER;
  // One picture at a time: a browser per page at once would swamp a laptop.
  let queue: Promise<unknown> = Promise.resolve();
  const running = new Map<number, Promise<ShotInfo | null>>();

  const forEvidence = async (evidenceId: number) => {
    const r = await db.one(`select ${COLS} from page_shots where evidence_id = ? order by id desc limit 1`, evidenceId);
    return r ? toInfo(r) : null;
  };

  const take = (url: string, evidenceId: number): Promise<ShotInfo | null> => {
    if (!shoot || unavailable) return Promise.resolve(null);
    const already = running.get(evidenceId);
    if (already) return already;
    const p: Promise<ShotInfo | null> = queue.then(async () => {
      const had = await forEvidence(evidenceId);
      if (had) return had;
      try {
        const img = await shoot(url);
        const hash = createHash("sha256").update(img.data).digest("hex");
        await db.run(
          "insert into page_shots (url, evidence_id, hash, mime, width, height, data, taken_at) values (?, ?, ?, ?, ?, ?, ?, ?) on conflict (url, hash) do nothing",
          url,
          evidenceId,
          hash,
          "image/jpeg",
          img.width,
          img.height,
          img.data.toString("base64"),
          new Date().toISOString(),
        );
        failed.delete(url);
        // The same picture as an earlier snapshot's is kept once, under the earlier one.
        return (await forEvidence(evidenceId)) ?? toInfo((await db.one(`select ${COLS} from page_shots where url = ? and hash = ?`, url, hash)) ?? {});
      } catch (e) {
        const why = e instanceof Error ? e.message : String(e);
        if (why === NO_BROWSER) unavailable = why;
        else failed.set(url, `Couldn't take a picture of the page: ${why.split("\n")[0]?.slice(0, 160)}`);
        return null;
      }
    });
    queue = p;
    running.set(evidenceId, p);
    p.finally(() => running.delete(evidenceId)).catch(() => undefined);
    return p;
  };

  return {
    latest: async (url) => {
      const r = await db.one(`select ${COLS} from page_shots where url = ? order by id desc limit 1`, url);
      return r ? toInfo(r) : null;
    },
    forEvidence,
    image: async (id) => {
      const r = await db.one("select mime, data from page_shots where id = ?", id);
      return r ? { mime: str(r.mime), data: Buffer.from(str(r.data), "base64") } : null;
    },
    take,
    problem: (url) => unavailable ?? (url ? (failed.get(url) ?? null) : null),
  };
};
