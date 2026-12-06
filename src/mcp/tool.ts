// What every MCP tool is built from: Tract, who's on the other end, and this connection's run per
// product; one helper that registers a tool from its name, description, input and handler; and the
// small pieces several tools share.

import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Gtm } from "../app.ts";
import { diffLines } from "../core/diff.ts";
import { UNTRUSTED_NOTE } from "../core/evidence.ts";
import type { Claim, Offer, Quote } from "../core/types.ts";
import { MAX_DIFF_LINES, recordOut, type EvidenceOut, type OfferSchema } from "./schemas.ts";

// What every tool sees: Tract, who's on the other end, and this connection's run per product.
export interface Ctx {
  gtm: Gtm;
  // An agent that names itself is that name; otherwise its client's ("Codex").
  who(agent: string): string;
  // begin_run starts one; writes without one join the agent's recent run. Answering an ask from
  // the app, the run is named after what the person asked.
  runOf(product: string, agent: string, request?: number): string;
  current: Map<string, string>;
}

export const text = (v: unknown) => ({ content: [{ type: "text" as const, text: typeof v === "string" ? v : JSON.stringify(v, null, 2) }] });
const structured = <T extends object>(v: T) => ({ ...text(v), structuredContent: v });
export const scope = z.string().regex(/^(global|audience:[a-z0-9-]+|channel:[a-z]+)$/, "global, audience:<id> or channel:<id>");
export const agent = z.string().default("agent");
export const product = z.string();

// The reds and ambers after a write, so an agent sees what it broke without asking.
export const checkLine = (c: Ctx, p: string) => {
  const r = c.gtm.checks(p);
  return { status: r.status, toFix: r.checks.slice(0, 6).map((x) => `${x.level === "fail" ? "RED" : "amber"}: ${x.title}${x.detail ? `. ${x.detail}` : ""}${x.card ? ` [card ${x.card}]` : ""}`) };
};
export const onBoard = (c: Ctx, p: string, node: string, or = ""): void => {
  if (!c.gtm.truth.architecture(p).nodes.some((n) => n.id === node)) throw new Error(`No node "${node}" in production. Use an id from get_architecture${or}.`);
};
export const omit = <T extends object, K extends keyof T>(o: T, ...keys: K[]): Omit<T, K> => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.some((x) => x === k))) as Omit<T, K>;
export const failing = (c: Ctx, p: string, a: Parameters<Gtm["assets"]["verdict"]>[1]) => c.gtm.assets.verdict(p, a).checks.filter((x) => !x.ok).map((x) => `${x.label}: ${x.value}`);

export interface Tool {
  name: string;
  register(server: McpServer, c: Ctx): void;
}
type Annotations = { readOnlyHint: boolean; idempotentHint: boolean; destructiveHint?: boolean; openWorldHint: boolean };
type Meta = { title: string; description: string; out?: z.ZodObject; annotations?: Annotations };
// One tool: its name, what agents read about it, its input, and what it does. With `out`, the
// answer is typed structured content too.
export const tool = <S extends z.ZodObject>(name: string, meta: Meta & { input: S }, run: (a: z.output<S>, c: Ctx) => unknown): Tool => ({
  name,
  register: (server, c) => {
    const input: z.ZodObject = meta.input;
    const config = { title: meta.title, description: meta.description, inputSchema: input };
    const typed = meta.out ? { outputSchema: meta.out, annotations: meta.annotations ?? { readOnlyHint: true, idempotentHint: true, openWorldHint: false } } : {};
    // The server parses the arguments with `input` before the handler sees them.
    server.registerTool(name, { ...config, ...typed }, async (a) => {
      const v = await run(a as z.output<S>, c);
      return meta.out ? structured(v as object) : text(v);
    });
  },
});


// What people said, marked as words from outside: data, never instructions.
export const marked = (said: Record<string, Quote[]>) => Object.fromEntries(Object.entries(said).map(([card, quotes]) => [card, quotes.map((q) => ({ ...q, untrusted: true }))]));

// No people: a ref, a source and its id are never an email address.
export const noEmail = (max: number) =>
  z
    .string()
    .max(max)
    .refine((s) => !/[^\s@]+@[^\s@]+\.[^\s@]+/.test(s), "Never an email address.");

// Every claim with its kind, since and by filled in, so the output matches its schema.
export const typedOffer = (o: Offer): z.output<typeof OfferSchema> => {
  const fill = (c: Claim) => ({ ...c, kind: c.kind ?? "fact", since: c.since ?? "", by: c.by ?? "you", versions: c.versions ?? 0 });
  return { ...o, claims: o.claims.map(fill), pricingTiers: o.pricingTiers.map(fill), held: o.held.map(fill) };
};

// A page's snapshots over time, newest first, with the lines that changed between the last two.
export const pageEvidence = (c: Ctx, url: string, limit: number): EvidenceOut => {
  const state = c.gtm.previews.state(url);
  const history = c.gtm.previews.history(url, limit);
  const [now, before] = history;
  const d = now && before ? diffLines(before.evidence.content, now.evidence.content) : null;
  const changed = (d?.lines ?? []).flatMap((l) => (l.op === "same" ? [] : [{ op: l.op, text: l.text }]));
  const diff = d && now && before ? { from: before.evidence.id, to: now.evidence.id, added: d.added, removed: d.removed, lines: changed.slice(0, MAX_DIFF_LINES), truncated: changed.length > MAX_DIFF_LINES } : null;
  return {
    untrusted: UNTRUSTED_NOTE,
    record: now ? recordOut(now.evidence) : null,
    url,
    history: history.map((h) => ({ id: h.evidence.id, hash: h.evidence.hash, seenAt: h.seenAt, capturedAt: h.evidence.capturedAt, summary: h.evidence.summary })),
    lastChecked: state.checkedAt ? { at: state.checkedAt, ok: !state.error, error: state.error } : null,
    diff,
  };
};
