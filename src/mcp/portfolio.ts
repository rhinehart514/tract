// The portfolio over MCP, typed like the channel tools (src/mcp/channels.ts): every product as the
// weekly review sees it, and the ranked list of what waits on the person across all of them, the
// same list and order the app's home, its Inbox and `tract status` show. Read-only: an agent sees
// what to decide; only the person decides it, in the app (docs/adr/0001).

import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Gtm } from "../app.ts";
import { BATCH_ACTIONS, flatDecisions, type Decision } from "../core/decide.ts";
import { targetOf } from "../core/bet.ts";
import type { PeopleScope } from "./scope.ts";
import { GATE_KINDS, STAGES, type GateItem, type PortfolioRow, type You } from "../core/types.ts";
import { appUrl, boardLink } from "../server/launch.ts";
import { readYou } from "../truth/portfolio.ts";

const day = z.string();
const BetSchema = z.object({
  stage: z.enum(STAGES),
  says: z.string(),
  test: z.object({ by: z.string(), pass: z.string() }).nullable(),
  primary: z.string(),
  count: z.object({ n: z.number(), on: day }).nullable().optional(),
  tally: z.array(z.object({ on: day, n: z.number() })).optional(),
  log: z.array(z.object({ on: day, stage: z.enum(STAGES), why: z.string(), n: z.number().optional() })),
  checkpoints: z.array(z.object({ by: day, atLeast: z.number() })).optional(),
});

const RowSchema = z.object({
  product: z.string(),
  name: z.string(),
  bet: BetSchema.nullable(),
  daysLeft: z.number().nullable(),
  primary: z.object({ label: z.string(), value: z.number(), before: z.number().nullable(), period: z.string() }).nullable(),
  counted: z.object({ n: z.number(), says: z.string() }).nullable(),
  pace: z.object({ verdict: z.enum(["passed", "ahead", "on-pace", "behind", "early", "over", "unknown"]), says: z.string(), chance: z.number().nullable() }).nullable(),
  checkpoint: z.object({ by: day, atLeast: z.number(), n: z.number().nullable(), state: z.enum(["later", "missed"]), says: z.string() }).nullable(),
  factsToCheck: z.number(),
  due: z.string().nullable(),
  uncounted: z.boolean().describe("Nothing has ever counted the bet: no chance of passing can be shown yet."),
  results: z.string().nullable().describe("Everything that came back by ref, in a line; null when nothing has."),
  pulled: z.string().nullable().describe("When results were last pulled; null when never."),
  waiting: z.number().describe("How many decisions wait on the person for this product."),
  next: z.string().nullable().describe("The first of them."),
  people: z.string().nullable().describe("Where people stand with it, counts only: \"3 asked · 1 paid\". get_relationships has who."),
  measured: z.object({ n: z.number(), of: z.number() }).optional().describe("Steps on the board something measures, of all its steps."),
  promise: z.string().optional().describe("What it promises buyers."),
}) satisfies z.ZodType<PortfolioRow>;

const RefSchema = z
  .object({ asset: z.string().optional(), claim: z.string().optional(), signal: z.number().optional(), entity: z.number().optional(), signals: z.array(z.number()).optional(), theme: z.string().optional(), proposal: z.number().optional(), proposals: z.array(z.number()).optional(), card: z.string().optional(), change: z.number().optional(), url: z.string().optional() })
  .nullable() satisfies z.ZodType<GateItem["ref"]>;

// One decision inside a group: which product, and what.
const MemberSchema = z.object({ product: z.string(), id: z.string(), title: z.string() });

const DecisionSchema = z.object({
  rank: z.number().int().describe("1 is the first thing to decide."),
  product: z.string().describe("\"\" for a group of alike decisions across products."),
  name: z.string(),
  id: z.string(),
  kind: z.enum(GATE_KINDS),
  title: z.string(),
  sub: z.string(),
  ref: RefSchema,
  places: z.number().optional(),
  diff: z.array(z.object({ label: z.string(), was: z.string(), now: z.string() })).optional().describe("A proposal's: each line as it reads now and as it would read."),
  code: z.array(z.object({ path: z.string(), from: z.number(), lines: z.array(z.string()), at: z.array(z.number()) })).optional().describe("A proposal's: the code its proof points at."),
  score: z.number().optional().describe("What it unblocks plus how soon its bet ends; higher goes first. With detail: true."),
  link: z.string().describe("Where the person decides it: the product's board in the app, or the home for a group."),
  size: z.number().int().optional().describe("A group: how many decisions it holds."),
  members: z.array(MemberSchema).optional().describe("A group: its first few decisions (all of them with detail: true, or with product). Each is decided on its product's board."),
  batch: z.enum(BATCH_ACTIONS).optional().describe("A group the person can settle in one step for every product they choose, in the app."),
});

// One product in a line: enough to choose what to look at next. get_portfolio with product and
// detail: true gives the whole row.
const LineSchema = z.object({
  product: z.string(),
  stage: z.string().describe("testing, holding, scaling, killed, or none (no bet)."),
  count: z.string().optional().describe("Where the bet stands: \"12 of 50\"; left out when nothing counted it."),
  chance: z.number().optional().describe("Chance of passing by the date, 0 to 1; left out when it's too early to tell or nothing counted it."),
  waiting: z.number(),
  next: z.string().optional(),
});

const YouSchema = z.object({ name: z.string(), buyer: z.string(), channels: z.array(z.string()), communities: z.array(z.string()), voice: z.array(z.string()) }) satisfies z.ZodType<You>;

// The JSON Schema a client checks this against forbids keys it doesn't list, so a field added to a
// row or a decision but not here fails every get_portfolio call. These make it fail the typecheck instead.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const rowKeysMatch: Same<keyof PortfolioRow, keyof z.infer<typeof RowSchema>> = true;
const refKeysMatch: Same<keyof NonNullable<GateItem["ref"]>, keyof NonNullable<z.infer<typeof RefSchema>>> = true;
const decisionKeysMatch: Same<Exclude<keyof Decision, "group">, Exclude<keyof z.infer<typeof DecisionSchema>, "rank" | "link" | "size" | "members">> = true;
// Kept so the checks above count as used.
export const shapesMatch: readonly true[] = [rowKeysMatch, refKeysMatch, decisionKeysMatch];

export const PortfolioOut = z.object({
  you: YouSchema,
  decisions: z.array(DecisionSchema),
  products: z.array(z.union([RowSchema, LineSchema])),
  total: z.object({ decisions: z.number().int().describe("Every decision, groups opened."), shown: z.number().int(), products: z.number().int() }).optional(),
  more: z.string().optional().describe("How to read the next page, when there is one."),
});

const linkOf = (d: Decision): string => (d.product ? boardLink(d.product) : `${appUrl()}/#/`);
const MEMBERS = 3;

// A decision that names or quotes a person, with neither: for an agent that works on another product.
const unnamed = (d: Decision): Decision => (d.kind === "find" || d.kind === "asked" || d.kind === "person" ? { ...d, title: d.kind === "find" ? "Someone said something that waits for an answer" : d.kind === "person" ? "Someone is waiting on your answer" : "People asked for what shipped", sub: "" } : d);
// The portfolio with nobody's name or words from the products `hide` says; a row's next is its first decision's title.
export const withoutPeople = (home: { products: PortfolioRow[]; decisions: Decision[] }, hide: (product: string) => boolean): { products: PortfolioRow[]; decisions: Decision[] } => {
  const clean = (d: Decision): Decision => ({ ...(hide(d.product) ? unnamed(d) : d), ...(d.group ? { group: d.group.map(clean) } : {}) });
  const titles = new Map(flatDecisions(home.decisions).map((d) => [`${d.product}\n${d.title}`, clean(d).title]));
  return { decisions: home.decisions.map(clean), products: home.products.map((r) => (r.next && hide(r.product) ? { ...r, next: titles.get(`${r.product}\n${r.next}`) ?? r.next } : r)) };
};

export const decisionsOut = (decisions: Decision[], o: { detail?: boolean; offset?: number } = {}) =>
  decisions.map((d, i) => {
    const { group, score, ...one } = d;
    return {
      rank: (o.offset ?? 0) + i + 1,
      ...one,
      ...(o.detail ? { score } : {}),
      link: linkOf(d),
      ...(group ? { size: group.length, members: (o.detail ? group : group.slice(0, MEMBERS)).map((m) => ({ product: m.product, id: m.id, title: m.title })) } : {}),
    };
  });

const lineOf = (r: PortfolioRow) => {
  const of = targetOf(r.bet?.test?.pass);
  const n = r.uncounted ? null : (r.primary?.value ?? r.counted?.n ?? r.bet?.count?.n ?? null);
  const chance = r.uncounted ? null : (r.pace?.chance ?? null);
  // Left out when there's nothing to say, so a hundred lines stay short.
  return {
    product: r.product,
    stage: r.bet?.stage ?? "none",
    ...(n === null ? {} : { count: of ? `${n} of ${of}` : String(n) }),
    ...(chance === null ? {} : { chance: Math.round(chance * 100) / 100 }),
    waiting: r.waiting,
    ...(r.next ? { next: r.next.length > 60 ? `${r.next.slice(0, 59)}…` : r.next } : {}),
  };
};

const structured = <T extends object>(v: T) => ({ content: [{ type: "text" as const, text: JSON.stringify(v) }], structuredContent: v });

export const registerPortfolioTools = (server: McpServer, gtm: Gtm, scope?: PeopleScope): void => {
  server.registerTool(
    "get_portfolio",
    {
      title: "Get the portfolio",
      description:
        "You across every product: the one buyer they share, the channels and communities you post in, your voice. Then what waits on the person, ranked by what each unblocks and how soon its bet ends (the order of the app's home and `tract status`), alike decisions folded into one group (\"48 products: check facts on every commit\"), each with a link to where the person decides it. Then one line per product: its stage, its bet, its chance of passing, how many decisions wait and the next. Compact by default (top 25 decisions); page with offset and limit, narrow with product or kind, detail: true for whole rows and every group member. Tell the person which decision comes first.",
      inputSchema: z.object({
        limit: z.number().int().min(1).max(500).optional().describe("Decisions to return (default 25)."),
        offset: z.number().int().min(0).optional().describe("Skip this many decisions (for the next page)."),
        product: z.union([z.string(), z.array(z.string())]).optional().describe("Only these products: their decisions (groups opened) and rows."),
        kind: z.enum(GATE_KINDS).optional().describe("Only decisions of this kind."),
        detail: z.boolean().optional().describe("Whole rows and every group member, instead of one line per product."),
      }),
      outputSchema: PortfolioOut,
    },
    async ({ limit = 25, offset = 0, product, kind, detail = false }) => {
      const all = await gtm.home();
      // Words people said, in another business's decisions, stay out of this agent's reach (src/mcp/scope.ts).
      const outside = new Set<string>();
      for (const r of all.products) if (scope && !(await scope.allows(r.product))) outside.add(r.product);
      const { products, decisions } = withoutPeople(all, (p) => outside.has(p));
      const only = product === undefined ? null : new Set(Array.isArray(product) ? product : [product]);
      // Narrowed to products, groups open into their own decisions.
      let list = only ? flatDecisions(decisions).filter((d) => only.has(d.product)) : decisions;
      if (kind) list = list.filter((d) => d.kind === kind);
      const page = list.slice(offset, offset + limit);
      const rows = only ? products.filter((r) => only.has(r.product)) : products;
      const next = offset + page.length < list.length ? `${list.length - offset - page.length} more: call again with offset ${offset + page.length}.` : undefined;
      return structured({
        you: readYou(),
        decisions: decisionsOut(page, { detail, offset }),
        products: detail ? rows : rows.map(lineOf),
        total: { decisions: flatDecisions(decisions).length, shown: page.length, products: products.length },
        ...(next ? { more: next } : {}),
      });
    },
  );
};
