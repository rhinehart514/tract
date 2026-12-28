# Evals

Explicit pass/fail criteria for product development. The executable suite in `evals/` implements them.

## Product evals

| Eval | Required behavior | Automatic failure |
|---|---|---|
| Agent equivalence | Every substantive human-facing capability is accessible to authorized agents. | UI-only functionality. |
| Interface independence | The same commercial workflow works through CLI, MCP, API and application. | Business logic duplicated across interfaces. |
| Capability extension | Add a new commercial capability without modifying existing consumers. | A new capability requires touching every interface. |
| Composability | Independently developed capabilities work together through shared contracts. | Every combination requires bespoke integration. |
| Portfolio scale | The same workflow operates across 100 businesses. | Manual setup or duplicate implementations per business. |
| Persistent execution | Another agent can resume interrupted work with its context, constraints and evidence intact. | Dependence on conversation history. |
| Commercial closure | Work progresses from discovery through execution to measured outcomes. | Reports and recommendations that never become actions. |
| Human leverage | Human involvement is limited to meaningful decisions, permissions and exceptions. | Repeated approval of routine, already-authorized work. |
| Experimentation | Competing strategies can execute independently and be compared. | Permanent commitment to the first proposed strategy. |
| Knowledge transfer | Proven capabilities and appropriate knowledge are reusable across businesses. | Every business starts from zero. |
| Evidence integrity | Claims and outcomes are independently verifiable. | Agents can manufacture successful outcomes. |
| Modularity | Capabilities can be replaced without rebuilding the system. | Hard dependencies on one model, vendor or agent. |
| Economic efficiency | Execution cost, time and value are measurable. | Unbounded execution without economic visibility. |
| Minimal primitives | New functionality reuses or extends existing concepts where appropriate. | New infrastructure for every feature. |
| Distribution | Agents can connect commercial work to real acquisition channels. | Generating marketing artifacts without a path to distribution. |

## Capability targets

| Target | What | How |
|---|---|---|
| 100 | Businesses | One shared environment |
| 100 | Concurrent experiments | Independent execution |
| 0 | Core changes | For ordinary capability extensions |
| 3+ | Agent runtimes | Independent interoperability |
| 100% | Resumability | Supported interrupted workflows |
| 100% | Outcome traceability | Evidence behind reported results |

## Changing this file

Agents may not weaken the evals to make their implementations pass. Changes to the product direction and
evaluation criteria are explicit, separately reviewed decisions.
