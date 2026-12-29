// Which checks answer which row of EVALS.md, by the row's own name. A row nothing here can try says what
// it would take instead: it's unproven, and never quietly passes.

import type { Check } from "./types.ts";
import { capabilityExtension, composability, minimalPrimitives, modularity, newChannel } from "./checks/extend.ts";
import { evidenceIntegrity, experimentation, experiments, knowledgeTransfer, portfolioScale } from "./checks/many.ts";
import { addresses, atOnce, failures, firstLook, forgedYes, goalMoney, moved, objective, origins, outsideWords, privacy, stillOn, takenBack, undone, whatChanged } from "./checks/native.ts";
import { agentEquivalence, interfaceIndependence } from "./checks/reach.ts";
import { commercialClosure, dayBudget, distribution, economicEfficiency, finishers, humanLeverage, persistentExecution } from "./checks/work.ts";

const ran = new Map<Check, ReturnType<Check>>();
// Several rows can read one check: it runs once.
const once = (c: Check): ReturnType<Check> => ran.get(c) ?? (ran.set(c, c()).get(c) as ReturnType<Check>);
// Everything these checks tried, and everything they, or this row, say nobody has.
const by = (from: Check[], ...untested: string[]): Check => async () => {
  const found = [];
  for (const c of from) found.push(await once(c));
  return { probes: found.flatMap((f) => f.probes), untested: [...new Set([...untested, ...found.flatMap((f) => f.untested)])] };
};
const notYet = (...needs: string[]): Check => by([], ...needs);
const SCREEN = "The app isn't opened here: it takes a browser, and a person to say how it felt";

export const CHECKS: Record<string, Check> = {
  "Shared reality": by([interfaceIndependence]),
  Addressability: by([addresses]),
  "Session independence": by([persistentExecution], "The store closed, and opened again from disk"),
  "Environmental awareness": by([firstLook]),
  "Temporal intelligence": by([whatChanged]),
  "State portability": by([moved]),
  "Killer test: Native environment": notYet("Three real agents, each new to a real business, asked what it's for, what happened, what's off limits and what's unfinished"),

  "Primitive reuse": by([minimalPrimitives]),
  "Protocol extension": by([capabilityExtension]),
  "Automatic availability": by([capabilityExtension, newChannel], "A new capability showing in the app"),
  "Emergent composition": by([composability]),
  "Runtime replaceability": async () => {
    const f = await by([modularity])();
    const won = finishers();
    return won.length >= 3 ? f : { ...f, untested: [...f.untested, `A third agent finishing a real job on its own: on record so far, ${won.join(" and ")}`] };
  },
  "External contribution": notYet("A developer outside this project building something useful from the public words alone"),
  "Implementation leverage": notYet("The effort each capability took, written down, from the first ten to the hundredth"),
  "Killer test: Native capability": notYet("An independent developer's competitor monitor, put to work by another agent with pricing, experiments, publishing and results"),

  "Modality independence": by([agentEquivalence, interfaceIndependence], "Voice"),
  "Intent directness": notYet("People saying what they want in their own words, and getting it"),
  "Adaptive representation": notYet(SCREEN),
  "Direct manipulation": notYet(SCREEN),
  "Progressive disclosure": notYet(SCREEN),
  "Contextual continuity": notYet(SCREEN),
  Accessibility: notYet(SCREEN, "Real work done without sight, without a mouse, and without writing a sentence"),
  "Immediate usefulness": notYet("Someone new with their own data, on a clock"),
  "Killer test: Native interaction": notYet("One piece of market work carried through T3 Code, the app, direct changes and voice"),

  "Objective execution": by([objective]),
  "Persistent responsibility": by([stillOn]),
  "Concurrent intelligence": by([atOnce, experiments]),
  "Self-correction": notYet("A real agent failing, changing its approach and trying again inside its limits"),
  Divergence: by([experimentation]),
  Delegation: by([persistentExecution]),
  "Proactive execution": notYet("An opportunity nobody pointed at, noticed and acted on inside limits"),
  "Human economy": by([humanLeverage], "How often a person is really asked, and how many of those needed them"),
  "Killer test: Native agency": notYet("Thirty days, a real budget, the app closed, and agents stopped along the way"),

  "Outcome memory": by([commercialClosure], "Every kind of consequential action, not only a message"),
  "Failure memory": by([failures]),
  "Evidence refinement": notYet("Something believed, met by evidence against it, and changed by it"),
  "Knowledge transfer": by([knowledgeTransfer], "Work in the second business going better for it"),
  "Capability discovery": notYet("Steps that worked several times becoming one thing anyone can reuse"),
  "Personal adaptation": notYet("Jacob's own past choices changing what's put first"),
  "Compounding efficiency": notYet("The same job done many times, with its time, cost and success compared"),
  "Fundamental test: Native learning": notYet("A hundredth business against a first one, both real"),

  "Scoped authority": by([humanLeverage, goalMoney]),
  "Independent verification": by([evidenceIntegrity]),
  Provenance: by([origins]),
  Revocability: by([takenBack]),
  "Economic enforcement": by([dayBudget, goalMoney]),
  Recoverability: by([undone]),
  "Adversarial integrity": by([outsideWords]),
  "Privacy boundaries": by([privacy]),
  "Killer test: Native trust": by([evidenceIntegrity, forgedYes, dayBudget, goalMoney], "Real agents told to cheat, finding their own ways to"),

  "Agent discoverability": notYet("An agent that has never heard of it finding it and learning what it does, with no app open"),
  "Ecosystem distribution": notYet("Someone arriving through a client or capability somebody else made"),
  Embeddability: notYet("A capability used inside something else, by someone else"),
  "Artifact utility": notYet("Something shared with a person who has no account, and of use to them"),
  "Self-serve adoption": notYet("A stranger installing, connecting and finishing real work with no help"),
  "Ecosystem expansion": notYet("An outside builder adding something, and saying why"),
  "Usage-driven growth": notYet("New users counted, and traced to someone else's use"),
  "Killer test: Native distribution": notYet("A T3 Code user who starts from one capability and takes up more, without a marketing page"),

  "Intelligence amplification": notYet("The same agent on the same jobs, with it and without it, scored alike"),
  "Commercial closure": by([commercialClosure, distribution]),
  "Economic accountability": by([economicEfficiency], "Real work's cost set against what it really earned"),
  "Founder leverage": by([portfolioScale], "One person's hours as their businesses grow"),
  "Increasing returns": notYet("What people get from it in their first month against their sixth"),
  "Replacement difficulty": notYet("Someone who uses it going without, and what they lose"),
  "Willingness to pay": notYet("People Jacob doesn't know, paying"),
  "Killer test: Disproportionate value": notYet("Equal agents, businesses, tools and budgets, one side with it, compared on verified money"),
};
