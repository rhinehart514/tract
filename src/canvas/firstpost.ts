// First run is a first post (docs/explorations/go-wide.md, 2 and 7; the words are src/core/firstpost.ts).
// The first time a new board opens (no copy, no bet), Tract drafts five posts for the channel the product
// most likely gets its first visit from, from what its README and promise already say, and lays them out
// in one frame. They're drafts: nothing is approved and nothing goes out; the person posts one themselves
// and presses It's live. Only for a product Tract just started (marked due at the start), seeded once (product_settings
// "first-run"), so a person who deletes them doesn't get them back. Claude, when it's there, can rewrite them as suggestions; the templates are
// the floor.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sizeOf } from "../core/cards.ts";
import { FIRST_FRAME, FIRST_IDS, firstChannel, firstDrafts, type FirstChannel } from "../core/firstpost.ts";
import type { BoardOp, OpBatch, OpResult, Rev } from "../core/boardops.ts";
import type { Architecture, Asset, AssetKind, Bet } from "../core/types.ts";
import { str, type Sql } from "../shared/sql.ts";

export interface FirstRunPorts {
  repoOf(product: string): Promise<string>;
  offer(product: string): Promise<{ name: string; promise: string; bet: Bet | null }>;
  siteOf(product: string): Promise<string | null>;
  assets(product: string): Promise<Pick<Asset, "id">[]>;
  save(product: string, id: string, patch: { kind: AssetKind; title: string; body: string }): Promise<unknown>;
  architecture(product: string): Promise<Architecture>;
  rev(product: string): Promise<Rev>;
  applyOps(product: string, batch: OpBatch): Promise<OpResult>;
}

export interface FirstRunSeed {
  at: string;
  channel: FirstChannel;
  site: string | null;
}

export interface FirstRuns {
  // What was seeded, or null when this product never had a first run.
  get(product: string): Promise<FirstRunSeed | null>;
  // A product Tract just started (a blank start, tract start, start_product): its first open gets a first run.
  // Older boards, and repos that join with a .tract file already, never do.
  due(product: string): Promise<void>;
  // Seeds the five drafts when the board is new (no copy, no bet) and they never were. True when it did.
  // Asked on every open: after the first, it's one read.
  ensure(product: string): Promise<boolean>;
}

const KEY = "first-run";

const readme = (dir: string): string => {
  for (const f of ["README.md", "readme.md", "Readme.md", "README"]) {
    try {
      return readFileSync(join(dir, f), "utf8").slice(0, 20_000);
    } catch {
      // not by that name
    }
  }
  return "";
};

export const createFirstRuns = (db: Sql, ports: FirstRunPorts): FirstRuns => {
  const get = async (product: string): Promise<FirstRunSeed | null> => {
    const r = await db.one("select value from product_settings where product = ? and key = ?", product, KEY);
    if (!r) return null;
    try {
      const v = JSON.parse(str(r.value)) as FirstRunSeed;
      return v.channel ? v : null;
    } catch {
      return null;
    }
  };
  const inFlight = new Map<string, Promise<boolean>>();
  const DUE = JSON.stringify({ due: true });
  // Only a product Tract just started is due a first run; one claim turns "due" into what was seeded (or a
  // skip), so two first opens at once seed once.
  const claim = (product: string, value: string) => db.one("update product_settings set value = ? where product = ? and key = ? and value = ? returning value", value, product, KEY, DUE);
  const seed = async (product: string): Promise<boolean> => {
    const row = await db.one("select value from product_settings where product = ? and key = ?", product, KEY);
    if (!row || str(row.value) !== DUE) return false;
    const o = await ports.offer(product);
    if (o.bet?.says || (await ports.assets(product)).length) {
      await claim(product, JSON.stringify({ skip: true }));
      return false;
    }
    const dir = await ports.repoOf(product);
    const channel = firstChannel(`${o.name}\n${o.promise}\n${readme(dir)}`);
    const site = await ports.siteOf(product).catch(() => null);
    const value: FirstRunSeed = { at: new Date().toISOString(), channel, site };
    // One statement claims it, so two first opens at once seed once.
    const claimed = await claim(product, JSON.stringify(value));
    if (!claimed) return false;
    const kind: AssetKind = channel.frame === "listing" ? "page" : "post";
    for (const d of firstDrafts({ name: o.name, promise: o.promise, site })) await ports.save(product, d.id, { kind, title: d.title, body: d.body });
    // One frame right of whatever the board already holds, the five drafts drawn in the channel's own frame.
    const board = await ports.architecture(product);
    const [w, h] = sizeOf({ kind: "copy", frame: channel.frame });
    const gap = 40;
    const cols = 3;
    const right = Math.max(0, ...board.nodes.map((n) => (n.at?.[0] ?? 0) + sizeOf(n)[0]), ...(board.frames ?? []).map((f) => f.at[0] + f.size[0]));
    const x0 = board.nodes.length || board.frames?.length ? right + 120 : 0;
    const y0 = Math.min(0, ...board.nodes.map((n) => n.at?.[1] ?? 0), ...(board.frames ?? []).map((f) => f.at[1]));
    const size: [number, number] = [cols * w + (cols + 1) * gap, 2 * h + 3 * gap + 24];
    const ops: BoardOp[] = [
      { op: "frame", frame: { id: FIRST_FRAME, label: `First posts · ${channel.label}`, at: [x0, y0], size } },
      ...FIRST_IDS.map((id, i): BoardOp => ({ op: "add", card: { id: `${id}-card`, kind: "copy", label: "", copy: id, frame: channel.frame }, place: { at: [x0 + gap + (i % cols) * (w + gap), y0 + gap + 24 + Math.floor(i / cols) * (h + gap)] } })),
    ];
    const r = await ports.applyOps(product, { base: await ports.rev(product), by: "Tract", why: `Drafted five first posts for ${channel.label}` , ops });
    return r.ok;
  };
  return {
    get,
    async due(product) {
      await db.run("insert into product_settings (product, key, value) values (?, ?, ?) on conflict (product, key) do nothing", product, KEY, DUE);
    },
    ensure(product) {
      const running = inFlight.get(product);
      if (running) return running;
      const p = seed(product).finally(() => inFlight.delete(product));
      inFlight.set(product, p);
      return p;
    },
  };
};
