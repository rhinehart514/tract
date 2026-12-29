// MCP Events (the ext-events beta) for two events: wake.ready, a flow has work that any agent can take
// (docs/adr/0042), and work.ready, something a person asked for has no agent on it (0043). Each is only a
// nudge. The store is the truth, so an agent that wasn't listening, or whose client doesn't know events,
// finds them with `look`, and an event carries nothing anyone else wrote.
//
// Poll and stream only, no webhook. A webhook needs a subscriber the server has signed in, and stdio has
// none; it would also have this computer posting to whatever URL it was handed, and Cofork sends nothing.

import { ProtocolError, type McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Gtm } from "../app.ts";
import { addressOf } from "../protocol/client.ts";
import { allows, type Speaker } from "../env/said.ts";
import type { Wake } from "../env/flowstore.ts";
import { quiet } from "../canvas/requests.ts";
import { fixed, sameAgent } from "../env/runs.ts";

export const EVENTS_EXTENSION = "io.modelcontextprotocol/events";
export const WAKE_READY = "wake.ready";
export const WORK_READY = "work.ready";
const SUBSCRIPTION = "io.modelcontextprotocol/subscriptionId";
const NOT_FOUND = -32023;
const POLL_MS = 5000;
const HEARTBEAT_MS = 30_000;
const MOST = 100;

const Asked = z.looseObject({
  name: z.string(),
  arguments: z.strictObject({ product: z.string().optional() }).optional(),
  // The last wake heard of. Left out or null: from now on.
  cursor: z.string().regex(/^\d{1,15}$/, "not a cursor from here").nullable().optional(),
  maxAgeMs: z.number().min(0).optional(),
});
const PollIn = Asked.extend({ maxEvents: z.number().int().min(1).optional() });
const StreamIn = Asked.extend({ heartbeatMs: z.number().optional() });

interface Occurrence {
  eventId: string;
  name: string;
  timestamp: string;
  data: { at: string; product: string };
  cursor: string;
}
interface Heard {
  events: Occurrence[];
  cursor: string;
  // Some were passed over for being too old.
  truncated: boolean;
  hasMore: boolean;
}

const free = (w: Wake): boolean => w.state === "open" || (w.state === "taken" && Date.parse(w.until ?? "") < Date.now());

export const registerEvents = (server: McpServer, gtm: Gtm, from: () => Promise<Speaker>): void => {
  // The products this agent speaks in and may see people of: a wake is about somebody. One that isn't
  // bound to a product sees nobody's people, so it hears nothing.
  const spaces = async (only: string | undefined): Promise<string[]> => {
    const who = await from();
    const mine = (await gtm.truth.list()).map((p) => p.id).filter((p) => allows(who.reads, p) && allows(who.speaks, p) && allows(who.people, p));
    // Not there and not theirs are the same answer.
    if (only !== undefined && !mine.includes(only)) throw new ProtocolError(NOT_FOUND, `There's no ${only} here.`, { kind: "product" });
    return only === undefined ? mine : [only];
  };
  const known = (name: string) => {
    if (name !== WAKE_READY && name !== WORK_READY) throw new ProtocolError(NOT_FOUND, `There's no event called ${name}. There's ${WAKE_READY} and ${WORK_READY}.`, { kind: "event" });
  };
  // Everything of one kind in these spaces, in the order it came, and whether it's free to take.
  const offers = async (name: string, ss: string[]): Promise<{ id: number; space: string; at: string; made: string; free: boolean }[]> => {
    if (name === WAKE_READY) return (await Promise.all(ss.map((s) => gtm.flows.wakes(s)))).flat().map((w) => ({ id: w.id, space: w.space, at: addressOf(w.space, "wake", String(w.id)), made: w.madeAt, free: free(w) }));
    const me = (await from()).who.name;
    // Not what waits its turn here, what was given to someone else, or what only Cofork can do.
    return (await Promise.all(ss.map((s) => gtm.requests.offered(s)))).flat().map((r) => ({ id: r.offer, space: r.product, at: addressOf(r.product, "work", String(r.id)), made: r.createdAt, free: !fixed(r) && (quiet(r) || (r.status === "open" && !r.queued && (!r.assignee || r.assignee === "anyone" || sameAgent(r.assignee, me)))) }));
  };
  // What's waiting to be taken that came after `cursor`, oldest first.
  const heard = async (q: z.infer<typeof PollIn>): Promise<Heard> => {
    known(q.name);
    const all = (await offers(q.name, await spaces(q.arguments?.product))).sort((a, b) => a.id - b.id);
    const latest = all.at(-1)?.id ?? 0;
    if (q.cursor === undefined || q.cursor === null) return { events: [], cursor: String(latest), truncated: false, hasMore: false };
    const after = Number(q.cursor);
    const since = q.maxAgeMs === undefined ? 0 : Date.now() - q.maxAgeMs;
    const waiting = all.filter((w) => w.id > after && w.free).map((w) => ({ w, at: `${w.made.replace(" ", "T")}Z` }));
    const fresh = waiting.filter((x) => Date.parse(x.at) >= since);
    const some = fresh.slice(0, Math.min(q.maxEvents ?? MOST, MOST));
    const hasMore = some.length < fresh.length;
    return {
      events: some.map(({ w, at }): Occurrence => ({ eventId: `${q.name.split(".")[0]}-${w.id}`, name: q.name, timestamp: at, data: { at: w.at, product: w.space }, cursor: String(w.id) })),
      cursor: String(hasMore ? some.at(-1)?.w.id : Math.max(latest, after)),
      truncated: fresh.length < waiting.length,
      hasMore,
    };
  };

  const s = server.server;
  // `events` is the key ChatGPT reads; the SDK's types don't name it.
  const capabilities: Parameters<typeof s.registerCapabilities>[0] & { events: object } = { events: {}, extensions: { [EVENTS_EXTENSION]: {} } };
  s.registerCapabilities(capabilities);
  const shape = {
    delivery: ["poll", "push"],
    inputSchema: { type: "object", properties: { product: { type: "string", description: "Only this product's" } }, additionalProperties: false },
    payloadSchema: { type: "object", properties: { at: { type: "string" }, product: { type: "string" } }, required: ["at", "product"], additionalProperties: false },
  };
  s.setRequestHandler("events/list", { params: z.looseObject({ cursor: z.string().optional() }) }, () => ({
    events: [
      { name: WAKE_READY, title: "Work is waiting", description: "A flow has a piece of work any agent can take. Look at `at` to read it, then take it. Ones that were already waiting aren't sent: look for kind \"wake\".", ...shape },
      { name: WORK_READY, title: "Someone asked for something", description: "Something a person asked for has no agent on it. Look at `at`, then ask for take-work on it. Ones that were already waiting aren't sent: look for kind \"work\".", ...shape },
    ],
  }));
  s.setRequestHandler("events/poll", { params: PollIn }, async (q) => ({ ...(await heard(q)), nextPollMs: POLL_MS }));
  // Stays open until the client cancels it, saying what's new as the store changes.
  s.setRequestHandler("events/stream", { params: StreamIn }, async (q, ctx) => {
    const _meta = { [SUBSCRIPTION]: ctx.mcpReq.id };
    const tell = (what: string, params: object) => ctx.mcpReq.notify({ method: `notifications/events/${what}`, params: { ...params, _meta } });
    const every = Math.min(60_000, Math.max(1000, q.heartbeatMs ?? HEARTBEAT_MS));
    let wake: () => void = () => undefined;
    let changed = false;
    const signal = ctx.mcpReq.signal;
    signal.addEventListener("abort", () => wake(), { once: true });
    // Listening starts before the first read, so work made in between isn't missed.
    const stop = await gtm.store.changes((table) => {
      if (table !== (q.name === WORK_READY ? "agent_requests" : "flow_wakes")) return;
      changed = true;
      wake();
    });
    try {
      let now = await heard(q);
      await tell("active", { cursor: q.cursor ?? now.cursor, truncated: now.truncated, heartbeatMs: every });
      let beat = Date.now() + every;
      while (!signal.aborted) {
        for (const e of now.events) await tell("event", e);
        const cursor = now.cursor;
        if (!now.hasMore && !changed) await new Promise<void>((done) => {
          const t = setTimeout(done, Math.max(0, beat - Date.now()));
          wake = () => (clearTimeout(t), done());
          if (signal.aborted) wake();
        });
        if (signal.aborted) break;
        if (Date.now() >= beat) {
          await tell("heartbeat", { cursor });
          beat = Date.now() + every;
        }
        changed = false;
        now = await heard({ ...q, cursor });
      }
    } finally {
      await stop();
    }
    return { _meta };
  });
};
