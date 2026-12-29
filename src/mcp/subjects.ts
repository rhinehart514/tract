// Subjects over MCP (docs/adr/0012): the real things a product's GTM is about, each kept once with a
// stable id, read with a typed outputSchema. Agents can say two are the same thing; only a person
// folds them into one (docs/adr/0001), in the app or with `cofork subjects merge`.

import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Gtm } from "../app.ts";
import { likelySame } from "../core/subjects.ts";
import { FIELDS, HOW, PAGES, PART_WORD, PARTS, type WorkRead } from "../core/work.ts";
import { CHANNELS, SUBJECT_KINDS, type SubjectView } from "../core/types.ts";

export const SubjectSchema = z.object({
  id: z.string().describe("Stable id. Cards reference it as subject, surfaces as audience, rules as audience:<id>, claims as subject."),
  kind: z.enum(SUBJECT_KINDS),
  name: z.string(),
  about: z.string().optional(),
  url: z.string().optional(),
  domain: z.string().optional().describe("A rival's or partner's domain: its id outside Cofork."),
  channel: z.enum(CHANNELS).optional().describe("A channel subject's id in the distribution index (get_channels)."),
  mergedFrom: z.array(z.object({ id: z.string(), name: z.string(), on: z.string() })).optional().describe("Subjects folded into this one; their ids still resolve to it."),
  cards: z.array(z.string()).describe("Card ids on the open GTM that show it."),
  rules: z.array(z.string()).describe("Rule ids scoped to it."),
  claims: z.array(z.string()).describe("Claim ids about it."),
  entity: z.number().int().nullable().describe("The company record (get_signals entities) with the same domain, by id."),
}) satisfies z.ZodType<SubjectView>;

const FromOut = z.array(z.object({ how: z.enum(HOW), by: z.enum(PAGES).optional(), ev: z.string().optional(), url: z.string().optional(), on: z.string(), agent: z.string() }));
const DetailOut = z.object({ says: z.string(), from: FromOut, also: z.array(z.object({ says: z.string(), from: FromOut })).optional().describe("Other versions heard. They may both be true of different buyers.") }).optional();
const ViewOut = z.object({ enter: z.string(), says: z.string(), why: z.string(), unless: z.string(), on: z.string(), by: z.string(), heard: z.number() });
const WorkOut = z.object({
  id: z.string(),
  buyers: z.string().describe("The group of buyers whose job it is, by subject id."),
  job: z.string(),
  steps: z.array(z.object({ id: z.string(), does: DetailOut, who: DetailOut, with: DetailOut, wrong: DetailOut, often: DetailOut, known: z.record(z.string(), z.string()).describe("How well each detail is known.") })),
  roles: z.array(z.object({ id: z.string(), name: z.string(), subject: z.string().optional(), parts: z.record(z.string(), z.object({ from: FromOut }).optional()).describe(`What they do here: ${Object.keys(PART_WORD).join(", ")}.`) })),
  firstHand: z.number(),
  details: z.number(),
  view: ViewOut.extend({ restsOn: z.array(z.string()), since: z.number().describe("Things heard since it was written. Over zero: revise it, or say it holds."), before: z.array(ViewOut.extend({ learned: z.string() })) }).nullable().describe("An agent's opinion of where to enter, and the ones it replaced."),
  tries: z.array(z.object({ id: z.string(), step: z.string(), branch: z.string().optional(), status: z.string().optional() })).describe("Branches that enter at a step, and how each is going."),
  gaps: z.array(z.object({ about: z.string(), field: z.enum([...FIELDS, ...PARTS]), says: z.string(), why: z.string() })).describe("What to find out next, most useful first."),
}) satisfies z.ZodType<WorkRead>;

const SubjectsOut = z.object({
  product: z.string(),
  subjects: z.array(SubjectSchema),
  work: z.array(WorkOut).describe("How these buyers work: each job step by step, who matters in it, where to enter, and what to find out next. Not facts: copy can't state them."),
  maybeSame: z.array(z.object({ a: z.string(), b: z.string() })).describe("Pairs that look like one thing written twice. If they are, propose_same_subject."),
});

const structured = (v: object) => ({ content: [{ type: "text" as const, text: JSON.stringify(v, null, 2) }], structuredContent: v as unknown as Record<string, unknown> });

export const registerSubjectTools = (server: McpServer, gtm: Gtm, o: { who: (agent: string) => string; logRun: (product: string, agent: string, inputs: string[], outputs: string[]) => Promise<void> }): void => {
  server.registerTool(
    "get_subjects",
    {
      title: "Get subjects",
      description:
        "The real things a product's go-to-market is about, each kept once with a stable id: audiences (groups of buyers; the offer's audiences), rivals, partners, channels and markets. Cards on the board reference a subject by id (subject), and its name is their label: renaming the subject renames every card. Surfaces name their audience by subject id, rules are scoped audience:<id>, claims can be about a subject. Each comes with the cards that show it, the rules and claims on it, and the company record with its domain, if one is known. Pass kind to list one kind. work is how the buyers do each job, as agents have learned it: read it before choosing who to go after, what to offer or what to ask someone. maybeSame lists pairs that look like one thing written twice.",
      inputSchema: z.object({ product: z.string(), kind: z.enum(SUBJECT_KINDS).optional() }),
      outputSchema: SubjectsOut,
    },
    async ({ product, kind }) => {
      const all = await gtm.subjects(product);
      const subjects = kind ? all.filter((s) => s.kind === kind) : all;
      const jobs = (await gtm.work.read(product)).filter((w) => subjects.some((s) => s.id === w.buyers));
      const bs = jobs.some((w) => w.tries.length) ? await gtm.branches(product) : [];
      const work = jobs.map((w) => ({
        ...w,
        tries: w.tries.map((t) => {
          const b = bs.find((x) => x.id === t.id);
          return { ...t, ...(b ? { branch: b.name, status: b.status } : {}) };
        }),
      }));
      return structured({ product, subjects, work, maybeSame: likelySame(subjects).map(([a, b]) => ({ a, b })) });
    },
  );

  server.registerTool(
    "propose_same_subject",
    {
      title: "Propose that two subjects are one",
      description:
        "Say two subjects are the same real thing (from get_subjects: the same group of buyers written twice, one rival under two names). A person decides; if they agree, `from` is folded into `into`: every card, audience link, rule scope and claim that pointed at `from` points at `into`, `into` keeps its name, and `from`'s id stays in its history so it still resolves. Only two of the same kind. Say in rationale, in one plain sentence, why they're the same.",
      inputSchema: z.object({
        product: z.string(),
        from: z.string().describe("The subject that goes."),
        into: z.string().describe("The subject that stays."),
        rationale: z.string().min(1).max(1000),
        agent: z.string().default("agent"),
        request_id: z.number().int().optional(),
      }),
    },
    async ({ product, from, into, rationale, agent, request_id }) => {
      const p = await gtm.truth.propose(product, "subject", { from, into }, rationale, o.who(agent));
      if (request_id) await gtm.requests.attach(request_id, `Suggested “${from}” and “${into}” are the same: ${rationale}`, agent);
      await o.logRun(product, agent, [`subject:${from}`, `subject:${into}`], [`proposal:${p.id}`]);
      return { content: [{ type: "text" as const, text: JSON.stringify({ proposed: p, next: "A person accepts or rejects it in the app, or runs cofork subjects merge." }, null, 2) }] };
    },
  );
};
