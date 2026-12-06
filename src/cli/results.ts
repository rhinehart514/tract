// The CLI's results by ref: `tract outcomes` lists what came back and logs one by hand, `tract
// results pull` reads the tools you granted. And the page reader `tract check --web` uses.

import type { Gtm } from "../app.ts";
import { createAgentRunner } from "../canvas/runner.ts";
import { pullNow } from "../canvas/results.ts";
import { kindWords, moneyWords, OUTCOME_KINDS, totalsLine, type OutcomeKind, type Totals } from "../core/outcomes.ts";
import type { Offer } from "../core/types.ts";
import { defaultDbPath } from "../shared/db.ts";
import { pageExcerpt, readPageNow } from "../signal/previews.ts";
import type { WebProof, WebRead } from "../truth/anchors.ts";

interface Io {
  cmd: string;
  args: string[];
  out: (s: string) => void;
  fail: (s: string) => never;
}

const errorOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

// Every page the offer's facts rest on, read now, for a check that reads pages.
export const pageReader = async (o: Offer): Promise<WebProof> => {
  const urls = [...new Set(o.claims.flatMap((c) => (c.anchor?.kind === "url" ? [c.anchor.url] : [])))];
  const readOne = async (u: string): Promise<[string, WebRead]> => {
    try {
      const p = await readPageNow(u);
      return [u, { found: true, fingerprint: p.hash.slice(0, 16), excerpt: pageExcerpt(p.preview.title || p.preview.description, p.text, u) }];
    } catch (e) {
      return [u, { found: false, why: `couldn't check the page: ${errorOf(e)}` }];
    }
  };
  const read = new Map(await Promise.all(urls.map(readOne)));
  return (u) => read.get(u) ?? { found: false, why: "not read" };
};

const FLAGS = new Set(["--currency", "--on", "--source", "--source-ref", "--product"]);

// Log one result by hand.
const add = (g: Gtm, P: string, words: string[], io: Io & { flag: (name: string) => string | undefined }) => {
  const [ref, kind, value] = words;
  if (!ref || !kind) io.fail(`Say the copy's ref and what came back: tract outcomes add launch-post signup [count]. Kinds: ${OUTCOME_KINDS.join(", ")}.`);
  let r: ReturnType<Gtm["recordOutcome"]>;
  try {
    const at = io.flag("on") ?? new Date().toISOString().slice(0, 10);
    r = g.recordOutcome({ product: P, ref, kind: kind as OutcomeKind, value: value === undefined ? 1 : Number(value), currency: io.flag("currency") ?? null, observedAt: at, source: io.flag("source") ?? "you", sourceRef: io.flag("source-ref") ?? null, createdBy: "you" });
  } catch (e) {
    return io.fail(errorOf(e));
  }
  const o = r.outcome;
  const got = o.currency ? moneyWords(o.currency, o.value) : kindWords(o.kind, o.value);
  io.out(r.duplicate ? `Already recorded (${o.source} ${o.sourceRef ?? ""}).` : `Recorded ${got} for ${o.ref}${o.asset ? "" : ` (no copy is called "${o.ref}" yet)`}.`);
};

const pull = async (g: Gtm, P: string, io: Io) => {
  const runner = createAgentRunner(g.requests, g.connectors, defaultDbPath(), { bin: process.env.TRACT_CLAUDE ?? "claude", ...(process.env.TRACT_BUDGET ? { budgetUsd: Number(process.env.TRACT_BUDGET) } : {}) });
  io.out(`… Pulling results for ${P} by ref`);
  const r = await pullNow(g, runner, P);
  io.out(`${r.ok ? "✓" : "!"} ${r.note}`);
  for (const m of r.missing) io.out(`  ${m}`);
  io.out(`  ${r.recorded} new since ${r.since}${r.costUsd === null ? "" : ` · $${r.costUsd.toFixed(3)}`}`);
  if (!r.ok) process.exitCode = 1;
};

// Totals per piece of copy, results whose ref names no copy, and the bet's count from them.
const list = (g: Gtm, P: string, io: Io) => {
  const res = g.results(P);
  if (io.args.includes("--json")) {
    io.out(JSON.stringify(res, null, 2));
    return;
  }
  if (!res.outcomes.length) {
    io.out(`Nothing has come back for ${P} yet. Links in copy carry ?ref=<copy id>; tract results pull reads your tools, or tract outcomes add logs one by hand.`);
    return;
  }
  const copy = g.assets.list(P);
  const line = (id: string, t: Totals) => {
    const a = copy.find((x) => x.id === id);
    return `${(a?.title.trim() || id).slice(0, 40).padEnd(42)} ${totalsLine(t, a?.delivered?.on ?? a?.published?.on ?? null) ?? ""}`;
  };
  for (const [id, t] of Object.entries(res.byAsset)) io.out(line(id, t));
  const loose = res.outcomes.filter((o) => !o.asset);
  if (loose.length) io.out(`${"No copy by that ref".padEnd(42)} ${[...new Set(loose.map((o) => o.ref))].join(", ")}`);
  const bet = g.truth.offer(P).bet;
  if (res.bet && bet) io.out(`\nThe bet: ${bet.primary} ${res.bet.n}${bet.test?.pass ? ` (pass: ${bet.test.pass})` : ""}. ${res.bet.says}.`);
  const last = g.outcomes.lastPull(P);
  io.out(last ? `Last pulled ${last.at.slice(0, 16)}.` : "Never pulled: tract results pull.");
};

// `g` has this repo registered when it has a .tract file.
export const outcomes = async (g: Gtm, io: Io): Promise<void> => {
  const cwd = process.cwd();
  const { args } = io;
  const flag = (name: string): string | undefined => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const plain = args.filter((a, i) => !a.startsWith("--") && !FLAGS.has(args[i - 1] ?? ""));
  const sub = plain[0] === "add" || plain[0] === "pull" ? plain.shift() : undefined;
  if (io.cmd === "results" && sub !== "pull") io.fail("Try: tract results pull [product]");
  const P = (sub === "add" ? flag("product") : plain[0]) ?? g.truth.list().find((p) => p.dir === cwd)?.id;
  if (!P) return io.fail(`Run this in a product's repo, or name one: ${g.truth.list().map((p) => p.id).join(", ") || "none yet"}.`);
  try {
    g.truth.repoOf(P);
  } catch (e) {
    io.fail(errorOf(e));
  }
  if (sub === "add") add(g, P, plain, { ...io, flag });
  else if (sub === "pull") await pull(g, P, io);
  else list(g, P, io);
};
