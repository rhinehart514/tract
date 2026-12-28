// Which check answers which row of EVALS.md, by the row's own name.

import type { Check } from "./types.ts";
import { capabilityExtension, composability, minimalPrimitives, modularity, noCoreChanges } from "./checks/extend.ts";
import { businesses, evidenceIntegrity, experimentation, experiments, knowledgeTransfer, outcomeTraceability, portfolioScale } from "./checks/many.ts";
import { agentEquivalence, interfaceIndependence } from "./checks/reach.ts";
import { agentRuntimes, commercialClosure, distribution, economicEfficiency, humanLeverage, persistentExecution, resumability } from "./checks/work.ts";

export const CHECKS: Record<string, Check> = {
  "Agent equivalence": agentEquivalence,
  "Interface independence": interfaceIndependence,
  "Capability extension": capabilityExtension,
  Composability: composability,
  "Portfolio scale": portfolioScale,
  "Persistent execution": persistentExecution,
  "Commercial closure": commercialClosure,
  "Human leverage": humanLeverage,
  Experimentation: experimentation,
  "Knowledge transfer": knowledgeTransfer,
  "Evidence integrity": evidenceIntegrity,
  Modularity: modularity,
  "Economic efficiency": economicEfficiency,
  "Minimal primitives": minimalPrimitives,
  Distribution: distribution,
  "Target: Businesses": businesses,
  "Target: Concurrent experiments": experiments,
  "Target: Core changes": noCoreChanges,
  "Target: Agent runtimes": agentRuntimes,
  "Target: Resumability": resumability,
  "Target: Outcome traceability": outcomeTraceability,
};
