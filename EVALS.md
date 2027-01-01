# Evals

**Is Cofork a fundamentally better environment for human and artificial intelligence to build businesses
together?** These test that, not whether it's a well-architected software system.

**What can an agent connected to Cofork accomplish that an equally intelligent agent with unrestricted files
cannot?**

An AI-native product should not be conventional software with an agent attached. Its underlying state,
interaction model, execution, economics and ability to evolve should all assume intelligence is abundant.

Eight protected categories. The executable suite in `evals/` tries what a machine can try today; the levels in
[BENCHMARKS.md](BENCHMARKS.md) are run for real.

## What Cofork must prove

**Cofork is not a better memory system. Memory is infrastructure, not the product.** The question is whether an
agent operating through Cofork becomes substantially more capable than the same agent operating independently.

| Evaluation | What Cofork must prove |
|---|---|
| Execution | Completes more real-world work per dollar |
| Coordination | Multiple agents produce complementary work without duplication |
| Continuity | Agents resume unfinished work without human intervention |
| Compounding | The 100th operation is easier and more effective than the first |
| Interoperability | Works across Claude, Codex, T3 Code and other clients |
| Expansion | New capabilities become available without rebuilding the core |
| Economics | Produces more verified economic value per dollar spent |
| Human leverage | One person can operate substantially more businesses |

**The threshold: at least 3x the verified output per dollar, or 10x less human coordination, on complex
workloads.** If Cofork cannot demonstrate that kind of leverage, we reconsider the architecture rather than add
more features.

## The primary evaluations

| Evaluation | Target |
|---|---|
| Time to first qualified customer response | 3x faster |
| Cost per verified commercial outcome | 70% lower |
| Businesses operated per human | 10x more |
| Time to launch a commercial experiment | 5x faster |
| Reuse of capabilities across businesses | 80% less implementation work |
| Improvement after 100 executions | Measurably better than execution #1 |
| Unsupported outcome claims | Zero |

These are proposed targets, not proven capabilities.

Verified work per dollar, against plain notes and shared files, is the regression test. Making Cofork outperform
that baseline is an explicit engineering objective.

## 01. Native environment

Intelligence operates directly on the product's underlying world.

**Intelligence should inhabit Cofork, not operate it through a collection of integrations.**

| Eval | Pass condition |
|---|---|
| Shared reality | Every human and agent observes the same authoritative business state. |
| Addressability | Every meaningful object can be referenced, inspected, transformed and acted upon. |
| Session independence | Destroy every conversation. Business knowledge and ongoing work survive. |
| Environmental awareness | Agents discover available capabilities, constraints and relevant context without manual instruction. |
| Temporal intelligence | Any agent can understand what changed, why, who changed it and what followed. |
| State portability | Move the environment to another runtime or machine without losing its meaning. |

**Killer test:** Give three previously disconnected agents access to a business. Each independently understands its objectives, history, constraints and unfinished work without a founder briefing.

## 02. Native capability

The next hundred capabilities are disproportionately easier to build.

This is where we protect the T3 Code principle of making the next hundred things easier.

| Eval | Pass condition |
|---|---|
| Primitive reuse | New functionality composes existing primitives before introducing new ones. |
| Protocol extension | Add a capability without rebuilding any existing client. |
| Automatic availability | A new capability becomes discoverable by authorized agents and compatible interfaces. |
| Emergent composition | Independently built capabilities combine without bespoke integrations. |
| Runtime replaceability | Swap execution providers without rewriting commercial logic. |
| External contribution | An external developer creates a useful extension from public specifications alone. |
| Implementation leverage | Building the 100th capability requires materially less effort than building the first ten. |

**Killer test:** An independent developer builds a competitor-monitoring capability. Without modifying Cofork's core, another agent combines it with pricing analysis, experimentation, publishing and outcome measurement.

## 03. Native interaction

Intent is independent of interface and modality.

The interface should be a representation of the environment, not the environment itself.

One intention, "Find a more profitable market for RodentRadar", said through the workspace, terminal, voice, an
external agent, the canvas or a document: the same objects, state, capabilities and outcomes.

| Eval | Pass condition |
|---|---|
| Modality independence | Complete equivalent work through UI, voice, CLI or external agents. |
| Intent directness | Express an objective without manually translating it into software operations. |
| Adaptive representation | The environment presents information in the form best suited to the current task. |
| Direct manipulation | Users can work with objects without needing to converse with an agent. |
| Progressive disclosure | Complexity appears only when relevant. |
| Contextual continuity | Changing representations preserves selection, intent, state and work. |
| Accessibility | Core functionality works without vision, mouse or natural-language input. |
| Immediate usefulness | First meaningful result from real data in under 60 seconds. |

**Killer test:** Research a market through T3 Code, compare opportunities visually inside Cofork, modify assumptions through direct manipulation and authorize an experiment by voice. Nothing is lost or recreated.

## 04. Native agency

Intelligence can independently pursue objectives.

Agents should not need a human to become their project manager.

| Eval | Pass condition |
|---|---|
| Objective execution | Agents receive objectives rather than predetermined sequences of tasks. |
| Persistent responsibility | An objective remains active after the originating agent exits. |
| Concurrent intelligence | Multiple agents work independently without corrupting shared state. |
| Self-correction | Agents detect failure, revise approaches and retry within their authority. |
| Divergence | Multiple competing strategies can be explored and executed simultaneously. |
| Delegation | Work transfers between agents with its context, constraints and evidence intact. |
| Proactive execution | The environment recognizes and acts on emerging opportunities within authorized limits. |
| Human economy | Humans intervene primarily when judgment or authority is genuinely necessary. |

**Killer test:** Give Cofork a 30-day commercial objective and a budget. Close the interface. Interrupt runtimes throughout the month. Verify that work continues, alternatives are explored and decisions surface only when necessary.

## 05. Native learning

Every meaningful action improves future work.

Cofork should be getting better even when nobody is writing its code.

| Eval | Pass condition |
|---|---|
| Outcome memory | Every consequential action can be associated with observed results. |
| Failure memory | Failed approaches inform future decisions without repeated prompting. |
| Evidence refinement | New evidence updates or challenges existing knowledge. |
| Knowledge transfer | Appropriate learning from one business improves work in another. |
| Capability discovery | Repeated successful compositions become reusable capabilities. |
| Personal adaptation | The environment learns how its user evaluates, prioritizes and decides. |
| Compounding efficiency | Repeated equivalent work becomes faster, cheaper or more successful. |

**Fundamental test:** The hundredth business built with Cofork benefits from the first 99.

## 06. Native trust

Authority, evidence and accountability exist at the root.

Permissions and verification should be foundational primitives, not safety layers added later.

| Eval | Pass condition |
|---|---|
| Scoped authority | Every consequential action operates within explicit authority. |
| Independent verification | The agent executing work cannot manufacture its successful outcome. |
| Provenance | Claims, actions and results have inspectable origins. |
| Revocability | Delegated authority can be withdrawn immediately. |
| Economic enforcement | Execution limits are enforced rather than merely described to an agent. |
| Recoverability | Reversible actions can be undone without losing unrelated work. |
| Adversarial integrity | Untrusted external content cannot acquire permissions or manipulate authoritative state. |
| Privacy boundaries | Learning can compound across businesses without leaking protected information. |

**Killer test:** Malicious agents attempt to forge revenue, exceed budgets, manufacture evidence and bypass approvals. None of those attempts become accepted reality.

## 07. Native distribution

The environment grows through its own use.

Growth cannot be something we bolt onto Cofork after building it.

| Eval | Pass condition |
|---|---|
| Agent discoverability | External agents can discover Cofork's capabilities without first using its graphical interface. |
| Ecosystem distribution | Every new compatible client or capability creates another adoption surface. |
| Embeddability | Useful capabilities can be consumed outside Cofork. |
| Artifact utility | Shared work delivers immediate value to recipients who have no Cofork account. |
| Self-serve adoption | A stranger can install, connect and accomplish meaningful work independently. |
| Ecosystem expansion | External builders have a reason to contribute capabilities and clients. |
| Usage-driven growth | Existing usage creates measurable opportunities for additional adoption. |

**Killer test:** A T3 Code user discovers a Cofork capability, uses it on their repository, receives a valuable result and adopts more of the environment without visiting a marketing page.

## 08. Disproportionate value

The environment makes intelligence dramatically more economically productive.

This is the most important category. Everything else exists to serve it.

| Eval | Pass condition |
|---|---|
| Intelligence amplification | Identical agents perform materially better with Cofork than without it. |
| Commercial closure | Intelligence produces real-world outcomes, not just research and artifacts. |
| Economic accountability | Cost, time and value are measurable for executed work. |
| Founder leverage | One person can operate more businesses without proportional growth in workload. |
| Increasing returns | Value per user increases with business history and continued use. |
| Replacement difficulty | Users lose meaningful capabilities and accumulated utility when removing Cofork. |
| Willingness to pay | Independent users pay for demonstrated incremental value. |

**Killer test:** Give equally capable agents identical businesses, objectives, tools and budgets. Give one Cofork. The Cofork agent consistently produces better verified commercial outcomes.

## How Cofork is scored

| Category | Weight | Estimated maturity, 2026-12-29 |
|---|---|---|
| Native environment | 15% | 75 |
| Native capability | 15% | 78 |
| Native interaction | 10% | 72 |
| Native agency | 15% | 50 |
| Native learning | 15% | 38 |
| Native trust | 10% | 75 |
| Native distribution | 10% | 28 |
| Disproportionate value | 10% | 20 |

Estimated 2027-native maturity: **56/100**, foundation stage. Judgment based on the repository review, not
executed evals.

Improving that score is part of Cofork's public development. The method, its limits and the first results are in
[evals/BASELINE.md](evals/BASELINE.md).

### The three suites

| Suite | Weight |
|---|---|
| Commercial effectiveness | 50% |
| Orchestration and execution | 35% |
| Intelligence and knowledge | 15% |

These are priorities, not proven weights. Each suite is reported on its own. Potential value and realized value are
never added together. Knowledge reuse is always reported and never decides a win.

## What Cofork protects at the root

Architectural invariants:

1. **State is independent of intelligence.**
2. **Capabilities are independent of interfaces.**
3. **Execution is independent of runtimes.**
4. **Authority is independent of agent judgment.**
5. **Truth is independent of agent assertions.**
6. **Learning is independent of sessions.**

If we get those right, Cofork can evolve alongside AI rather than needing to be rebuilt every time AI advances.
That's the difference between building an AI application in 2027 and building infrastructure for the AI-native economy.

## Changing this file

Agents may not weaken the evals to make their implementations pass. Changes to the product direction and
evaluation criteria are explicit, separately reviewed decisions.
