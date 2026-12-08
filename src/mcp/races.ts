// Racing angles on one board (docs/explorations/visual-canvas.md, Fork and race): fork_cards copies a
// card or a group into arms beside it, each arm's copy its own piece of copy with its own ?ref=. It's
// one agent change in the run, kept or undone with it. Picking the arm to keep is the person's, in the
// app; no tool here keeps, drops or approves anything (docs/adr/0001).

import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Gtm } from "../app.ts";
import { MAX_FORK } from "../core/race.ts";

const text = (v: unknown) => ({ content: [{ type: "text" as const, text: typeof v === "string" ? v : JSON.stringify(v, null, 2) }] });

export interface RaceDeps {
  who: (agent: string) => string;
  runOf: (product: string, agent: string, request?: number) => Promise<string>;
  logRun: (product: string, agent: string, inputs: string[], outputs: string[]) => Promise<void>;
}

export const registerRaceTools = (server: McpServer, gtm: Gtm, d: RaceDeps): void => {
  server.registerTool(
    "fork_cards",
    {
      title: "Fork cards into a race",
      description:
        "Race different angles side by side on one board. Give the cards to fork (their ids from get_architecture), or { frame } to fork every card in a frame. Tract wraps the originals in a race frame named \"<name>: A / B\" and places a copy of the group just right of them for each new arm (arms: 1 to 3; a race holds four at most), clear of every other card. Forking cards that already sit in a race adds arms to that race. Every copy card in a new arm points at a new piece of copy with its own id, so its links carry their own ?ref= and results come back to each arm separately; it starts as a suggestion with the original's words. Then rewrite each new arm with suggest_asset on the copy ids this returns, one angle per arm. Links inside the group are copied within each arm, and a number card reading the original's results reads its arm's copy. It lands as your change in the run: the person keeps or undoes it. Only the person picks which arm to keep, in the app, once one leads.",
      inputSchema: z.object({
        product: z.string(),
        cards: z.union([z.array(z.string().max(80)).min(1).max(MAX_FORK), z.object({ frame: z.string().max(80) })]),
        arms: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(1),
        name: z.string().min(1).max(60).describe("What the race is about, in a word or two (\"Hero\"): the frame reads \"Hero: A / B\"."),
        why: z.string().max(600).describe("What the arms will try, and what it's grounded in."),
        agent: z.string().default("agent"),
        request_id: z.number().int().optional(),
      }),
    },
    async ({ product, cards, arms, name, why, agent: named, request_id }) => {
      const agent = d.who(named);
      const run = await d.runOf(product, agent, request_id);
      await gtm.baseline(product);
      const r = await gtm.races.fork(product, { what: Array.isArray(cards) ? { cards } : cards, arms: arms ?? 1, name, by: named, why, run, settled: await gtm.trusted(product) });
      await gtm.observe(product, agent, { run });
      if (request_id) await gtm.requests.attach(request_id, why || `Raced ${r.name}`, named);
      await d.logRun(product, named, [], [`race:${r.race}`, ...r.arms.flatMap((a) => Object.values(a.copy).map((c) => `asset:${c}`))]);
      return text({
        race: r.race,
        arms: r.arms.map((a) => ({ arm: a.arm, cards: a.cards, copy: a.copy })),
        next: Object.keys(r.arms[0]?.copy ?? {}).length ? "Rewrite each new arm's copy with suggest_asset (asset_id: the new copy id), one angle per arm." : "No copy in this group: the arms are copies of the cards. Add copy cards to race words.",
      });
    },
  );
};
