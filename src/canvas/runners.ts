// The agents Tract can start on its own, by vendor. The person's choice is TRACT_AGENT; without one it's
// the first that's installed. A new vendor is a line here and a file that makes an AgentRunner.

import { GtmError } from "../shared/errors.ts";
import type { Budget } from "./budget.ts";
import { createCodexRunner } from "./codex.ts";
import type { AgentRequests } from "./requests.ts";
import { createAgentRunner, type AgentRunner } from "./runner.ts";
import type { Connectors } from "../signal/connectors.ts";

export interface RunnerPlace {
  requests: AgentRequests;
  connectors: Connectors;
  store: { dir: string; sqlite: string };
  budget?: Budget;
  budgetUsd?: number;
  env: Record<string, string | undefined>;
}
const caps = (p: RunnerPlace) => ({ ...(p.budget ? { budget: p.budget } : {}), ...(p.budgetUsd === undefined ? {} : { budgetUsd: p.budgetUsd }) });

export const RUNNERS: Record<string, (p: RunnerPlace) => AgentRunner | null> = {
  // TRACT_CLAUDE and TRACT_CODEX name the program (a path, or one that isn't there to leave it out).
  claude: (p) => createAgentRunner(p.requests, p.connectors, p.store, { bin: p.env.TRACT_CLAUDE ?? "claude", ...caps(p) }),
  codex: (p) => createCodexRunner(p.requests, p.store, { bin: p.env.TRACT_CODEX ?? "codex", model: p.env.TRACT_CODEX_MODEL, ...caps(p) }),
};

export const pickRunner = (p: RunnerPlace): AgentRunner | null => {
  const asked = p.env.TRACT_AGENT?.trim().toLowerCase();
  if (asked) {
    const make = Object.hasOwn(RUNNERS, asked) ? RUNNERS[asked] : undefined;
    if (!make) throw new GtmError(`TRACT_AGENT is "${asked}". It can be ${Object.keys(RUNNERS).join(" or ")}.`, 400, "invalid");
    return make(p);
  }
  // TRACT_CLAUDE set to something that isn't there has always meant no agent at all.
  if (p.env.TRACT_CLAUDE && !p.env.TRACT_CODEX) return RUNNERS.claude?.(p) ?? null;
  for (const make of Object.values(RUNNERS)) {
    const r = make(p);
    if (r) return r;
  }
  return null;
};
