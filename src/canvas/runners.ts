// The agents Tract can start on its own, by vendor. The person's choice is TRACT_AGENT; without one it's
// the first that's installed. A new vendor is a line here and a file that makes an AgentRunner.

import { GtmError } from "../shared/errors.ts";
import type { Budget } from "./budget.ts";
import { createCodexRunner } from "./codex.ts";
import type { AgentRequests } from "./requests.ts";
import { createAgentRunner, type AgentRunner, type Land } from "./runner.ts";
import { drawOf } from "../core/drawask.ts";
import type { AgentRequest } from "../core/types.ts";
import type { Grant } from "./budget.ts";
import type { Connectors } from "../signal/connectors.ts";

// How many of Tract's own runs go at once. The rest wait their turn, first asked first; each still takes
// its cap from the day's budget when it starts.
export const MOST_AT_ONCE = 3;
// A drawing is seconds of writing with nothing else to do, and a person is watching the empty canvas: it
// never waits behind work that takes minutes, only behind other drawings.
const laneOf = (r: AgentRequest): "draw" | "work" => (drawOf(r.instruction) ? "draw" : "work");
const EVERY_MS = 2000;

// The installed agents as one: a run goes to whoever it was given to, no more than a few at once. In the
// process that serves the app, it also notices what was paused, redirected or queued from somewhere else
// (an agent's own MCP, the terminal) and stops or starts it here.
export const createFleet = (agents: AgentRunner[], requests: AgentRequests, o: { most?: number; everyMs?: number } = {}): AgentRunner => {
  const [first] = agents;
  if (!first) throw new GtmError("No agent here.", 409, "no_runner");
  const most = o.most ?? MOST_AT_ONCE;
  // Each one that's going, and whether its agent has taken it yet: before that it still reads as open.
  const going = new Map<number, { taken: boolean; lane: "draw" | "work" }>();
  const full = (r: AgentRequest) => [...going.values()].filter((g) => g.lane === laneOf(r)).length >= most;
  const by = (name: string | undefined) => agents.find((a) => a.name === name);
  // One thing at a time, so two asking at once can't both take the last slot.
  let line: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const t = line.then(work);
    line = t.catch(() => undefined);
    return t;
  };
  const start = async (a: AgentRunner, r: AgentRequest, repo: string, grant?: Grant): Promise<void> => {
    const mine = { taken: false, lane: laneOf(r) };
    going.set(r.id, mine);
    const gone = () => {
      if (going.get(r.id) === mine) going.delete(r.id);
    };
    try {
      await a.run(r, repo, grant);
    } catch (e) {
      gone();
      throw e;
    }
    mine.taken = true;
    if (!a.halted) return gone();
    void a.halted(r.id).then(() => {
      gone();
      return pump();
    }).catch(() => undefined);
  };
  const pump = (): Promise<void> =>
    inTurn(async () => {
      for (const r of await requests.queued()) {
        if (full(r)) continue;
        await requests.unqueue(r.id);
        const a = r.assignee ? by(r.assignee) : first;
        if (a) await start(a, r, r.queued ?? "").catch((e: unknown) => requests.fail(r.id, e instanceof Error ? e.message : String(e)));
      }
    });
  const stop = (id: number) => {
    for (const a of agents) a.stop(id);
  };
  const look = async () => {
    for (const [id, run] of going) {
      if (!run.taken) continue;
      const r = await requests.get(id).catch(() => null);
      if (!r || r.status === "paused" || r.status === "open" || (r.status === "running" && r.holder)) stop(id);
    }
    await pump();
  };
  if (requests.serving()) setInterval(() => void look().catch(() => undefined), o.everyMs ?? EVERY_MS).unref();
  return {
    ...first,
    agents: agents.map((a) => a.name),
    async run(request, repo, grant) {
      const a = request.assignee ? by(request.assignee) : first;
      // Given to whoever connects, or to an agent that isn't on this computer: it waits to be taken.
      if (!a) {
        await grant?.done(null);
        return;
      }
      // One with its money already set aside is counted by whoever set it aside, and doesn't queue.
      await inTurn(async () => {
        if (!grant && full(request) && !going.has(request.id)) await requests.queue(request.id, repo);
        else await start(a, request, repo, grant);
      });
    },
    stop(id) {
      void requests.unqueue(id).catch(() => undefined);
      stop(id);
    },
    async halted(id) {
      await Promise.all(agents.map((a) => a.halted?.(id) ?? Promise.resolve()));
    },
  };
};

export interface RunnerPlace {
  requests: AgentRequests;
  connectors: Connectors;
  store: { dir: string; sqlite: string };
  budget?: Budget;
  budgetUsd?: number;
  env: Record<string, string | undefined>;
  // Keeps a drawing a run wrote out, so it can be watched as it's written (src/env/land.ts).
  land?: Land;
}
const caps = (p: RunnerPlace) => ({ ...(p.budget ? { budget: p.budget } : {}), ...(p.budgetUsd === undefined ? {} : { budgetUsd: p.budgetUsd }) });

export const RUNNERS: Record<string, (p: RunnerPlace) => AgentRunner | null> = {
  // TRACT_CLAUDE and TRACT_CODEX name the program (a path, or one that isn't there to leave it out).
  claude: (p) => createAgentRunner(p.requests, p.connectors, p.store, { bin: p.env.TRACT_CLAUDE ?? "claude", ...(p.land ? { land: p.land } : {}), ...caps(p) }),
  codex: (p) => createCodexRunner(p.requests, p.store, { bin: p.env.TRACT_CODEX ?? "codex", model: p.env.TRACT_CODEX_MODEL, ...caps(p) }),
};

// Every agent that's installed, the chosen one first, so a run can be handed to another.
export const pickRunner = (p: RunnerPlace): AgentRunner | null => {
  const asked = p.env.TRACT_AGENT?.trim().toLowerCase();
  if (asked && !Object.hasOwn(RUNNERS, asked)) throw new GtmError(`TRACT_AGENT is "${asked}". It can be ${Object.keys(RUNNERS).join(" or ")}.`, 400, "invalid");
  // TRACT_CLAUDE set to something that isn't there has always meant no agent at all.
  const only = !asked && p.env.TRACT_CLAUDE && !p.env.TRACT_CODEX ? ["claude"] : null;
  const names = Object.keys(RUNNERS).sort((a, b) => Number(b === asked) - Number(a === asked));
  const made = names.filter((n) => !only || only.includes(n)).flatMap((n) => RUNNERS[n]?.(p) ?? []);
  // The one asked for isn't installed: no agent, rather than another one in its place.
  if (!made.length || (asked && made[0]?.name !== asked)) return null;
  return createFleet(made, p.requests);
};
