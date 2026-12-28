// The distribution index over MCP, read-only (docs/adr/0016): agents resolve a
// channel and read how it works, the way coding agents use Context7. These are the
// first tools with a typed outputSchema, so harnesses get structuredContent back.

import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Gtm } from "../app.ts";
import { CHANNELS } from "../core/types.ts";
import { channelRecord, INDEX_VERSION, resolveChannels, type ChannelRecord } from "../core/distribution.ts";

const sourced = { source: z.string().url(), checkedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) };
const basis = z.enum(["platform", "convention"]);

export const ChannelRecordSchema = z.object({
  id: z.string().describe(`${CHANNELS.join(", ")}, or one an added pack brings (its id has a slash).`),
  version: z.number().int(),
  label: z.string(),
  summary: z.string(),
  aka: z.array(z.string()),
  formats: z.array(z.string()),
  limits: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      measures: z.enum(["subject", "title", "body", "title+body", "bullets"]),
      max: z.number(),
      unit: z.enum(["chars", "graphemes", "words", "items"]),
      basis,
      hard: z.boolean(),
      where: z.string().optional(),
      names: z.array(z.string()).optional(),
      hint: z.string(),
      ...sourced,
    }),
  ),
  delivery: z.array(z.object({ label: z.string(), link: z.string().nullable(), fitsLimit: z.string().optional(), source: z.string().url().optional(), checkedAt: z.string().optional() })),
  rules: z.array(z.object({ id: z.string(), text: z.string(), basis, ...sourced })),
  bindings: z.array(
    z.object({
      name: z.string(),
      kind: z.enum(["mcp", "cli", "api"]),
      does: z.enum(["drafts", "posts", "measures"]),
      scopes: z.array(z.string()),
      rateLimit: z.string(),
      unitCost: z.string(),
      ...sourced,
    }),
  ),
}) satisfies z.ZodType<Omit<ChannelRecord, "id"> & { id: string }>;
type Listed = z.infer<typeof ChannelRecordSchema>;

// The ones added packs bring: a name and how to use it. Tract knows no limits or rules for them, and says so.
const fromPacks = async (gtm: Gtm): Promise<Listed[]> =>
  (await gtm.statements.packs()).flatMap((g) =>
    (g.pack.channels ?? []).map((c) => ({ id: c.id, version: 1, label: c.label, summary: `${c.says ? `${c.says} ` : ""}From the pack ${g.pack.name}. ${c.act ? `Ask for "${c.act}" with say to go out there.` : "The person delivers it."} Tract doesn't know its limits or rules.`, aka: c.aka ?? [], formats: [], limits: [], delivery: [], rules: [], bindings: [] })),
  );
const fits = (c: Listed, query: string): boolean => {
  const all = [c.id, c.label, c.summary, ...c.aka].join(" ").toLowerCase();
  return query.toLowerCase().split(/\W+/).filter((w) => w.length > 2).some((w) => all.includes(w));
};

const ChannelsOut = z.object({ version: z.string(), channels: z.array(ChannelRecordSchema) });
const ChannelOut = z.object({ version: z.string(), channel: ChannelRecordSchema });

const structured = <T extends object>(v: T) => ({ content: [{ type: "text" as const, text: JSON.stringify(v, null, 2) }], structuredContent: v });

export const registerChannelTools = (server: McpServer, gtm: Gtm): void => {
  server.registerTool(
    "get_channels",
    {
      title: "Get channels",
      description:
        "How each channel copy can go out on works today: email, post (X, Bluesky, Hacker News, LinkedIn, Reddit), page, listing, hero, note. Each has its hard limits, formats, the links a person delivers it with, rules, and the APIs or MCP servers that act on or measure it, each with its source and the date it was checked. Pass query (\"bluesky\", \"product hunt\", \"cold email\") to find the right channel, best match first. Read it before writing copy instead of guessing a limit.",
      inputSchema: z.object({ query: z.string().max(200).optional().describe("A channel, place or task in a few words. Leave it out for every channel.") }),
      outputSchema: ChannelsOut,
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ query }) => structured({ version: INDEX_VERSION, channels: [...(await fromPacks(gtm)).filter((c) => !query?.trim() || fits(c, query)), ...resolveChannels(query ?? "")] }),
  );

  server.registerTool(
    "get_channel",
    {
      title: "Get one channel",
      description: "One channel from the index by id (email, post, page, listing, hero, note), with its limits, delivery links, rules and bindings. Use get_channels with a query when you don't know the id.",
      inputSchema: z.object({ id: z.string() }),
      outputSchema: ChannelOut,
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ id }) => {
      const channel: Listed | undefined = (await fromPacks(gtm)).find((c) => c.id === id) ?? channelRecord(id) ?? resolveChannels(id)[0];
      if (!channel) throw new Error(`No channel "${id}". Channels: ${CHANNELS.join(", ")}.`);
      return structured({ version: INDEX_VERSION, channel });
    },
  );
};
