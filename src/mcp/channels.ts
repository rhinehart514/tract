// The distribution index over MCP, read-only (docs/adr/0016): agents resolve a channel and
// read how it works, the way coding agents use Context7. get_channels and get_channel answer
// with these typed shapes, so harnesses get structuredContent back.

import { z } from "zod";
import { CHANNELS } from "../core/types.ts";
import type { ChannelRecord } from "../core/distribution.ts";

const sourced = { source: z.url(), checkedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) };
const basis = z.enum(["platform", "convention"]);

export const ChannelRecordSchema = z.object({
  id: z.enum(CHANNELS),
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
      hint: z.string(),
      ...sourced,
    }),
  ),
  delivery: z.array(z.object({ label: z.string(), link: z.string().nullable(), fitsLimit: z.string().optional(), source: z.url().optional(), checkedAt: z.string().optional() })),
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
}) satisfies z.ZodType<ChannelRecord>;

export const ChannelsOut = z.object({ version: z.string(), channels: z.array(ChannelRecordSchema) });
export const ChannelOut = z.object({ version: z.string(), channel: ChannelRecordSchema });

