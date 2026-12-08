// The opt-in reality check, for agents (docs/explorations/visual-canvas.md, section 4): run the
// deterministic checks over part of the board and pin what fails; file a judgment the checks can't make,
// citing what it rests on; clear a flag of your own. Flags are findings, not decisions: nothing here
// approves, confirms, commits or sends (docs/adr/0001). The person dismisses any flag in the app.

import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Gtm } from "../app.ts";
import { FLAG_CHECKS, type Flag } from "../core/cards.ts";
import type { FlagScope } from "../core/flagchecks.ts";
import { MAX_FILED } from "../canvas/flags.ts";

export interface FlagDeps {
  who: (agent: string) => string;
  runOf: (product: string, agent: string, request?: number) => Promise<string>;
}

const FlagOut = z.object({
  id: z.number(),
  card: z.string(),
  level: z.enum(["fail", "warn", "info"]),
  check: z.enum(FLAG_CHECKS),
  says: z.string(),
  cites: z.array(z.string()),
  by: z.string(),
  run: z.string().nullable(),
  at: z.string(),
  clearedAt: z.string().nullable(),
});
const CheckOut = z.object({ flags: z.array(FlagOut), passed: z.array(z.enum(FLAG_CHECKS)), cleared: z.number(), note: z.string().optional() });
const FiledOut = z.object({ flags: z.array(FlagOut) });
const ClearedOut = z.object({ flag: FlagOut });

const structured = <T extends object>(v: T) => ({ content: [{ type: "text" as const, text: JSON.stringify(v, null, 2) }], structuredContent: v });
const Scope = z.union([
  z.object({ cards: z.array(z.string().max(80)).min(1).max(200) }).strict(),
  z.object({ frame: z.string().min(1).max(120) }).strict(),
  z.object({ view: z.literal(true) }).strict(),
  z.object({ board: z.literal(true) }).strict(),
]);

export const registerFlagTools = (server: McpServer, gtm: Gtm, d: FlagDeps): void => {
  server.registerTool(
    "check_board",
    {
      title: "Check the board",
      description:
        "Run Tract's deterministic checks over part of the board and pin what fails to the card it's on, as flags the person sees: proof (a fact or {fact} value nobody confirmed, or whose proof moved in the code), drift (copy using a fact the code no longer backs), limit (copy cut by its frame), coherence (two frames reading one value differently, copy that may contradict a fact, copy naming another GTM's value, an approval a value change took back), hygiene (craft advice, the product's rules, a value typed where {price} or {promise} would keep it in step), trail (a number nothing backs). scope: { cards: [...] }, { frame: id or name }, { view: true } (the person's view, else the board) or { board: true } (the default). Flags from an earlier check that no longer fire clear themselves; checking the same cards again in a new run also clears your own earlier flag_cards judgments there, so file again what still holds. Returns what's open in scope, the checks that passed and how many cleared.",
      inputSchema: z.object({
        product: z.string(),
        scope: Scope.optional(),
        checks: z.array(z.enum(FLAG_CHECKS)).min(1).max(FLAG_CHECKS.length).optional().describe("Only these checks; all by default."),
        agent: z.string().default("agent"),
        request_id: z.number().int().optional(),
      }),
      outputSchema: CheckOut,
    },
    async ({ product, scope, checks, agent, request_id }) => {
      const by = d.who(agent);
      const run = await d.runOf(product, by, request_id);
      const s: FlagScope = scope ?? { board: true };
      const r = await gtm.flags.checkBoard(product, s, { by, run, ...(checks ? { checks } : {}) });
      return structured({ flags: r.flags, passed: r.passed, cleared: r.cleared, ...("view" in s ? { note: "Tract doesn't know the person's view yet, so this checked the whole board." } : {}) });
    },
  );

  server.registerTool(
    "flag_cards",
    {
      title: "Flag cards",
      description: `Pin your judgment to the cards it's about, when the checks can't make the call: two pieces of copy that promise different things in different words, a fact that reads wrong for what the code does. Each flag is on one card, says one short plain sentence, and cites the card, fact, copy or evidence ids it rests on (never none; every id must exist). At most ${MAX_FILED} a call: a wall of badges is noise. For a disagreement between exactly two cards, draw_line with kind conflicts is the better tool. Filing a flag you already filed returns it. The person dismisses any flag; you can clear only your own (clear_flag).`,
      inputSchema: z.object({
        product: z.string(),
        flags: z
          .array(
            z.object({
              card: z.string().max(80),
              level: z.enum(["fail", "warn", "info"]),
              check: z.enum(["coherence", "hygiene", "proof"]),
              says: z.string().min(1).max(200),
              cites: z.array(z.string().max(120)).max(12),
            }),
          )
          .min(1),
        agent: z.string().default("agent"),
        request_id: z.number().int().optional(),
      }),
      outputSchema: FiledOut,
    },
    async ({ product, flags, agent, request_id }) => {
      const by = d.who(agent);
      const run = await d.runOf(product, by, request_id);
      const filed: Flag[] = await gtm.flags.file(product, flags, { by, run });
      return structured({ flags: filed });
    },
  );

  server.registerTool(
    "clear_flag",
    {
      title: "Clear one of your flags",
      description: "Take back a flag you filed with flag_cards, when you see it was wrong or it's been dealt with. Only your own: a check's flags clear themselves when the check passes, and another agent's are theirs or the person's to clear.",
      inputSchema: z.object({ product: z.string(), flag_id: z.number().int().positive(), agent: z.string().default("agent") }),
      outputSchema: ClearedOut,
    },
    async ({ product, flag_id, agent }) => structured({ flag: await gtm.flags.clear(product, flag_id, d.who(agent)) }),
  );
};
