// Whose people an agent may read. An agent working on one business never reads another business's
// people: who said what (finds), where each person stands (relationships), who copy goes to
// (recipients) and who a result was. Each MCP connection is bound to one product:
//   - the product an agent run was started for (the runner sets TRACT_PRODUCT);
//   - else the registered product whose repo the harness runs in (its working directory);
//   - else the first product whose people it reads.
// People of any other product are refused, unless the person put both products in one group that
// shares people (`tract share`), like three shops run as one business. Everything that isn't
// people (boards, facts, copy's words, results by ref, the portfolio's counts) stays readable.

import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import type { Gtm } from "../app.ts";
import { GtmError } from "../shared/errors.ts";

const KEY = "people-groups";

// The main checkout of the git worktree `dir` is in, read from its `.git` file
// ("gitdir: <main>/.git/worktrees/<name>"); null when `dir` isn't in a linked worktree.
export const mainCheckout = (dir: string): string | null => {
  for (let d = dir; ; d = dirname(d)) {
    const git = join(d, ".git");
    if (existsSync(git)) {
      if (statSync(git).isDirectory()) return null;
      const m = /^gitdir:\s*(.+?)[\\/]\.git[\\/]worktrees[\\/]/m.exec(readFileSync(git, "utf8"));
      return m?.[1] ? resolve(d, m[1]) : null;
    }
    if (dirname(d) === d) return null;
  }
};

// The person's groups of products that share people, from the portfolio settings.
export const peopleGroups = async (gtm: Gtm): Promise<string[][]> => {
  try {
    const raw = JSON.parse((await gtm.activity.setting("", KEY)) ?? "[]") as unknown;
    return Array.isArray(raw) ? raw.filter(Array.isArray).map((g) => g.filter((x): x is string => typeof x === "string")).filter((g) => g.length > 1) : [];
  } catch {
    return [];
  }
};

// Only the person sets these (the CLI): a product can be in one group at a time.
export const setPeopleGroup = async (gtm: Gtm, products: string[]): Promise<string[][]> => {
  const ids = [...new Set(products)];
  const kept = (await peopleGroups(gtm)).map((g) => g.filter((p) => !ids.includes(p))).filter((g) => g.length > 1);
  const next = ids.length > 1 ? [...kept, ids] : kept;
  await gtm.activity.setSetting("", KEY, next.length ? JSON.stringify(next) : null);
  return next;
};

export interface PeopleScope {
  // The product this connection works on, once known.
  bound(): Promise<string | null>;
  // Whether it may read `product`'s people (binding the connection on its first people read).
  allows(product: string, bind?: boolean): Promise<boolean>;
  // Throws a refusal the agent can read when it may not.
  check(product: string): Promise<void>;
}

export const peopleScope = (gtm: Gtm, o: { product?: string; cwd?: string } = {}): PeopleScope => {
  let bound: string | null = o.product?.trim() || null;
  let looked = Boolean(bound);
  const fromCwd = async (): Promise<string | null> => {
    if (!o.cwd) return null;
    const list = await gtm.truth.list();
    // A git worktree or a clone of the repo counts too: harnesses (T3 Code, Codex) run agents in one.
    for (const here of [resolve(o.cwd), mainCheckout(resolve(o.cwd))]) {
      if (!here) continue;
      const hit = list.filter((p) => here === p.dir || here.startsWith(p.dir.endsWith(sep) ? p.dir : p.dir + sep)).sort((a, b) => b.dir.length - a.dir.length)[0];
      if (hit) return hit.id;
    }
    return null;
  };
  const known = async (): Promise<string | null> => {
    if (!looked) {
      looked = true;
      bound = await fromCwd();
    }
    return bound;
  };
  const allows = async (product: string, bind = false): Promise<boolean> => {
    const b = await known();
    if (!b) {
      if (!bind) return false;
      bound = product;
      return true;
    }
    if (b === product) return true;
    return (await peopleGroups(gtm)).some((g) => g.includes(b) && g.includes(product));
  };
  return {
    bound: known,
    allows,
    async check(product) {
      if (await allows(product, true)) return;
      throw new GtmError(`This agent works on "${bound}", so it can't read the people of "${product}": who said what, where each person stands and who copy goes to stay with their own business. Work on "${product}" from its own run or repo. If the two are one business, the person can let them share people: tract share ${bound} ${product}.`, 403, "other_product");
    },
  };
};
