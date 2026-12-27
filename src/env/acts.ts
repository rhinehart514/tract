// What can be asked for without a pack. Each waits for a person's yes, whoever asks; the app's own
// Send is the asking and the yes in one gesture, by the person whose key signs it.

import { z } from "zod";
import type { Gtm } from "../app.ts";
import type { AgentRunner } from "../canvas/runner.ts";
import { partsOfAddress } from "../protocol/client.ts";
import type { Address, Can, Pack, Who } from "../protocol/types.ts";
import { GtmError } from "../shared/errors.ts";
import { addressOf } from "../protocol/client.ts";

const PackId = z.string().max(100).regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/, "A pack's id is a domain its maker holds: citewatch.example");
const Id = z.string().max(160).regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+\/[a-z0-9-]+$/, "Start it with the pack's id and a slash: citewatch.example/citations");
const Few = z.string().trim().min(1).max(60);
const Sentence = z.string().trim().min(1).max(300);
export const PackIn = z
  .strictObject({
    id: PackId,
    version: z.string().min(1).max(30),
    name: Few,
    says: Sentence,
    metrics: z.array(z.strictObject({ id: Id, one: Few, many: Few, good: z.enum(["up", "down", "neither"]), adds: z.enum(["sum", "latest"]) })).max(20).optional(),
    acts: z.array(z.strictObject({ id: Id, label: Few, input: z.record(z.string(), z.unknown()).optional(), then: Sentence, undo: Sentence.nullable() })).max(20).optional(),
  })
  .superRefine((p, c) => {
    for (const x of [...(p.metrics ?? []), ...(p.acts ?? [])]) if (!x.id.startsWith(`${p.id}/`)) c.addIssue({ code: "custom", message: `${x.id} has to start with ${p.id}/` });
  }) satisfies z.ZodType<Pack>;

export interface Doing {
  gtm: Gtm;
  runner: AgentRunner | null;
  space: string;
  on: Address | null;
  by: Who;
  why: string;
}
interface Act {
  label: string;
  input: z.ZodType<Record<string, unknown>>;
  // A sentence for the person: what a yes starts.
  then: string;
  undo: string | null;
  shows(input: Record<string, unknown>): string;
  // What a yes does, and the line it leaves.
  run(input: Record<string, unknown>, d: Doing): Promise<string>;
}

const Ask = z.strictObject({ ask: z.string().trim().min(1).max(1800).describe("What you want done, in your own words") });
const Code = z.strictObject({ title: z.string().trim().min(1).max(120), change: z.string().trim().min(1).max(4000).describe("What to change, and where"), why: z.string().trim().max(1000).default("") });
const AddPack = z.strictObject({ pack: PackIn, judge: z.boolean().default(false).describe("Whether its numbers may say if a change worked") });
const DropPack = z.strictObject({ id: PackId });

export const ACTS: Record<string, Act> = {
  work: {
    label: "Ask an agent",
    input: Ask,
    then: "An agent on your machine starts on it, within the day's budget, or the next one that connects does. What it wants to change comes back to you.",
    undo: "Stop it any time.",
    shows: (i) => Ask.parse(i).ask,
    async run(i, d) {
      const { ask } = Ask.parse(i);
      const told = [ask, ...(d.on && d.on !== d.space ? [`This is about ${d.on}: look there first.`] : []), "The tract tool `look` has what Tract knows."].join("\n\n");
      const r = await d.gtm.requests.file(d.space, [], told.slice(0, 2000), ask.slice(0, 300));
      if (!d.runner) return `Saved as ${addressOf(d.space, "work", String(r.id))}. No agent can start from here, so the next one that connects picks it up.`;
      await d.runner.run(r, await d.gtm.truth.repoOf(d.space));
      return `${d.runner.name} started: ${addressOf(d.space, "work", String(r.id))}.`;
    },
  },
  stop: {
    label: "Stop it",
    input: z.strictObject({}),
    then: "The agent on this stops where it is.",
    undo: "Ask again.",
    shows: () => "The agent on this stops where it is.",
    async run(_, d) {
      const id = Number(partsOfAddress(d.on ?? "").id);
      const r = Number.isInteger(id) && id > 0 ? await d.gtm.requests.get(id) : null;
      if (!r || r.product !== d.space) throw new GtmError("Say which piece of work, in `on`.", 404, "not_found");
      d.runner?.stop(id);
      await d.gtm.requests.cancel(id);
      return "Stopped.";
    },
  },
  code: {
    label: "Change the product's code",
    input: Code,
    then: "An agent makes the change in a copy of the repo and opens a pull request. Merging it is yours.",
    undo: "Close the pull request.",
    shows: (i) => ((c) => [c.title, c.change, ...(c.why ? [`Why: ${c.why}`] : [])].join("\n\n"))(Code.parse(i)),
    async run(i, d) {
      const c = Code.parse(i);
      const made = await d.gtm.changes.propose(d.space, { ...c, why: c.why || d.why, by: d.by.name });
      if (!d.runner) return "Kept with the changes to start. No agent can start from here.";
      await d.gtm.changes.start(made.id, d.runner);
      return "Started. It ends in a pull request, and merging that is yours.";
    },
  },
  pack: {
    label: "Add a pack",
    input: AddPack,
    then: "Its numbers and actions show everywhere Tract is used.",
    undo: "Drop the pack: its numbers stop counting at once.",
    shows(i) {
      const { pack: p, judge } = AddPack.parse(i);
      const counts = (p.metrics ?? []).filter((m) => m.adds === "sum" && m.good === "up");
      return [
        `Add ${p.name} (${p.id}, ${p.version}). ${p.says}`,
        p.metrics?.length ? `It counts ${p.metrics.map((m) => m.many).join(", ")}.` : "",
        judge && counts.length ? `Its ${counts.map((m) => m.many).join(" and ")} will be used to say whether a change worked, so say yes only if you trust whoever files them.` : "Its numbers are shown, and never used to say whether a change worked.",
        ...(p.acts ?? []).map((a) => `It can be asked to: ${a.label}. ${a.then}`),
        "None of its code runs inside Tract.",
      ].filter(Boolean).join("\n\n");
    },
    run: async (i) => `${AddPack.parse(i).pack.name} is in.`,
  },
  "drop-pack": { label: "Drop a pack", input: DropPack, then: "Its numbers stop counting and its actions go. What was said stays on record.", undo: "Add it again.", shows: (i) => `Drop ${DropPack.parse(i).id}.`, run: async (i) => `${DropPack.parse(i).id} is out.` },
};

// By its own name only: "constructor" is on every object and does nothing here.
export const actOf = (id: string): Act | undefined => (Object.hasOwn(ACTS, id) ? ACTS[id] : undefined);

const schemas = new Map<string, Record<string, unknown>>();
const schemaOf = (id: string): Record<string, unknown> | undefined => {
  const a = ACTS[id];
  if (!a) return undefined;
  let s = schemas.get(id);
  if (!s) schemas.set(id, (s = z.toJSONSchema(a.input, { io: "input" }) as Record<string, unknown>));
  return s;
};
export const canDo = (id: "work" | "code" | "stop" | "pack" | "drop-pack"): Can => {
  const a = ACTS[id];
  const input = schemaOf(id);
  return { act: id, label: a?.label ?? id, ...(input ? { input } : {}), needs: "yes", then: a?.then ?? "", undo: a?.undo ?? null };
};

// What an input has to be, for an act of Tract's or a pack's: the input as it'll be used, or why not.
export const checkInput = (act: string, pack: Record<string, unknown> | undefined, input: unknown): { ok: Record<string, unknown> } | { why: string } => {
  const own = actOf(act)?.input;
  try {
    const schema = own ?? (pack ? z.fromJSONSchema(pack) : z.strictObject({}));
    const r = schema.safeParse(input ?? {});
    return r.success ? { ok: r.data as Record<string, unknown> } : { why: r.error.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ") };
  } catch (e) {
    return { why: `This act's input can't be checked: ${(e as Error).message}` };
  }
};
