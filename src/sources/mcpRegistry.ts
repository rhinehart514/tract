// The official MCP Registry. Agent builders search here first and other directories copy it.

import { z } from "zod";
import { getJson, type Source } from "./types.ts";

const Response = z.object({
  servers: z.array(z.object({ server: z.object({ name: z.string(), description: z.string().optional() }) })).default([]),
});

export const mcpRegistry: Source = {
  type: "mcp_registry",
  label: "MCP Registry",
  produces: "surface",
  fetch: async (query, ctx) => {
    const url = `https://registry.modelcontextprotocol.io/v0/servers?search=${encodeURIComponent(query)}&limit=50`;
    const names = Response.parse(await getJson(url)).servers.map((x) => x.server.name);
    const slug = ctx.productName.toLowerCase().replace(/\s+/g, "");
    const listed = names.some((n) => n.toLowerCase().includes(slug));
    return [
      {
        product: ctx.product,
        kind: "surface" as const,
        title: listed ? `Listed in the MCP Registry for "${query}"` : `Not listed in the MCP Registry for "${query}"`,
        evidence: `${names.length} servers match "${query}": ${names.slice(0, 8).join(", ")}${names.length > 8 ? "…" : ""}`,
        whyNow: listed ? "Check the listing still matches gtm.md." : "Agent builders search here first, and other directories copy it.",
        sourceName: "MCP Registry",
        sourceUrl: url,
        play: ctx.play,
        strength: listed ? 25 : 80,
        themes: ["directories"],
        entity: { kind: "surface" as const, name: `MCP Registry: ${query}`, url },
      },
    ];
  },
};
