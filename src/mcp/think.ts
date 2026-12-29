// Arranging the board for a person who asks. It is an agent change like propose_architecture's: grouped
// in the run and undoable. Kept only because the evals name it (docs/adr/0042).

import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Gtm } from "../app.ts";
import { besideCard, intoFrame, newSectionFrame, sectionOfFrame, SECTIONS } from "../core/think.ts";
import { AREAS, type ArchNode, type BoardFrame } from "../core/types.ts";
import { GtmError } from "../shared/errors.ts";
import { point } from "../truth/files.ts";

const text = (v: unknown) => ({ content: [{ type: "text" as const, text: typeof v === "string" ? v : JSON.stringify(v, null, 2) }] });
export interface ThinkDeps {
  who: (agent: string) => string;
  runOf: (product: string, agent: string, request?: number) => Promise<string>;
  logRun: (product: string, agent: string, inputs: string[], outputs: string[]) => Promise<void>;
}

export const registerThinkTools = (server: McpServer, gtm: Gtm, d: ThinkDeps): void => {
  const noCard = (id: string) => new GtmError(`No card "${id}" on the board. look with kind "card" lists the cards.`, 400, "no_card");

  server.registerTool(
    "arrange_board",
    {
      title: "Arrange the board",
      description:
        "Move cards and sections when the person asks you to change the layout (\"put rivals next to Market\", \"make a section for partners\", \"pull the notes together\"). Words never change, so you can move any card, the person's too. moves: each card (its id from look with kind \"card\") goes to a point (at: [x, y], board units; a card is 260 wide and about 120 tall), beside another card (to its right, lower down when taken), or into a frame (its id or label, or a section name such as Market): the first clear spot inside it. frames: frames to add, move, resize, rename or remove (remove: true); one you leave out stays as it is. A frame's area makes it a section's region. Say in why what you arranged. Only arrange when asked; to change what a card says, use propose_architecture.",
      inputSchema: z.object({
        product: z.string(),
        moves: z
          .array(
            z.object({
              card: z.string().max(80),
              at: point().optional(),
              beside: z.string().max(80).optional().describe("A card id: placed just right of it."),
              into: z.string().max(80).optional().describe("A frame's id or label, or a section's name."),
            }),
          )
          .max(80)
          .default([]),
        frames: z
          .array(
            z.object({
              id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "use lowercase-with-dashes").max(60),
              label: z.string().min(1).max(60).optional(),
              at: point().optional(),
              size: point("[width, height] in board units, as two numbers: at least [200, 160]")
                .refine(([w, h]) => w >= 200 && h >= 160, "a frame is at least [200, 160]")
                .optional(),
              area: z.enum(AREAS).optional(),
              remove: z.boolean().optional(),
            }),
          )
          .max(20)
          .optional(),
        why: z.string().min(1).max(200),
        agent: z.string().default("agent"),
        request_id: z.number().int().optional(),
      }),
    },
    async ({ product, moves, frames: frameOps, why, agent: named, request_id }) => {
      const board = structuredClone(await gtm.truth.architecture(product));
      // Frames first, so a card can move into a frame made in the same call.
      let frames = board.frames ?? [];
      for (const f of frameOps ?? []) {
        const was = frames.find((x) => x.id === f.id);
        if (f.remove) {
          if (!was) throw new GtmError(`No frame "${f.id}" to remove.`, 400, "no_frame");
          frames = frames.filter((x) => x.id !== f.id);
          continue;
        }
        if (!was && (!f.label || !f.at || !f.size)) throw new GtmError(`A new frame ("${f.id}") needs a label, at and size.`, 400, "frame_incomplete");
        const next: BoardFrame = { id: f.id, label: f.label ?? was?.label ?? f.id, at: f.at ?? was?.at ?? [0, 0], size: f.size ?? was?.size ?? [600, 400], ...((f.area ?? was?.area) ? { area: f.area ?? was?.area } : {}) };
        frames = was ? frames.map((x) => (x.id === f.id ? next : x)) : [...frames, next];
      }
      // A section is found the way the app finds it (Tidy's frame, its colour, its name). A section with
      // no frame yet gets one now, so moving into Market works before the app has ever tidied the board.
      let madeFrames = false;
      const frameOf = (name: string) => {
        const t = name.trim().toLowerCase();
        const named = frames.find((f) => f.id === t || f.label.toLowerCase() === t);
        if (named) return named;
        const col = SECTIONS.findIndex((s) => s.title.toLowerCase() === t);
        if (col >= 0) {
          const held = frames.find((f) => sectionOfFrame(f) === col);
          if (held) return held;
          const made = newSectionFrame({ ...board, frames }, col);
          frames = [...frames, made];
          madeFrames = true;
          return made;
        }
        return frames.find((f) => f.label.toLowerCase().startsWith(t));
      };
      const moving = new Set(moves.map((m) => m.card));
      // Placed one by one, each clear of the cards staying put and the ones already placed.
      const placed: ArchNode[] = board.nodes.filter((n) => !moving.has(n.id));
      const out: { card: string; at: [number, number] }[] = [];
      for (const m of moves) {
        const card = board.nodes.find((n) => n.id === m.card);
        if (!card) throw noCard(m.card);
        let at: [number, number];
        if (m.at) at = m.at;
        else if (m.beside) {
          if (!board.nodes.some((n) => n.id === m.beside)) throw noCard(m.beside);
          at = besideCard({ ...board, nodes: placed }, m.beside);
        } else if (m.into) {
          const f = frameOf(m.into);
          if (!f) throw new GtmError(`No frame or section "${m.into}". Frames: ${frames.map((x) => x.label).join(", ") || "none yet"}. Sections: ${SECTIONS.map((x) => x.title).join(", ")}.`, 400, "no_frame");
          at = intoFrame(f, placed);
        } else throw new GtmError(`Say where "${m.card}" goes: at, beside or into.`, 400, "no_place");
        placed.push({ ...card, at });
        out.push({ card: m.card, at });
      }
      const agent = d.who(named);
      const runId = await d.runOf(product, agent, request_id);
      await gtm.baseline(product);
      const change = await gtm.truth.arrangeByAgent(product, { moves: out, ...(frameOps?.length || madeFrames ? { frames } : {}) }, named, why.trim(), { run: runId });
      await gtm.observe(product, agent, { run: runId });
      if (request_id) await gtm.requests.attach(request_id, why.trim(), named);
      await d.logRun(product, named, [], [`board:${change.at || "unchanged"}`]);
      return text({ moved: change.moved ?? [], frames: frames.map((f) => ({ id: f.id, label: f.label, at: f.at, size: f.size })), changed: Boolean(change.at) });
    },
  );
};
