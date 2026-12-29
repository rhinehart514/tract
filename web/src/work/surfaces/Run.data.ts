// What a piece of work says about itself (src/env/workkind.ts), read without trusting that any of it is
// there: a list carries only how each stands, the open one everything that happened in it.

import type { Address, Can, Thing } from "../../../../src/protocol/types.ts";

export interface RunStep {
  n: number;
  at: string;
  says: string;
  kind: string;
  tool: string;
  input: string;
  output: string;
  ms: number | null;
  outside: boolean;
}
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter(isRecord) : []);

export const stepsOf = (t: Thing | null | undefined): RunStep[] =>
  list(t?.data?.steps).map((s, i) => ({ n: num(s.n) ?? i + 1, at: str(s.at), says: str(s.says), kind: str(s.kind), tool: str(s.tool), input: str(s.input), output: str(s.output), ms: num(s.ms), outside: s.outside === true }));
export const linesOf = (t: Thing | null | undefined, k: "made" | "waits"): { at: Address; says: string }[] => list(t?.data?.[k]).flatMap((x) => (str(x.at) ? [{ at: str(x.at), says: str(x.says) || str(x.at) }] : []));
export const textIn = (t: Thing | null | undefined, k: string): string => str(t?.data?.[k]);
export const agentOf = (t: Thing): string => t.by?.name ?? str(t.data?.agent);
export const costOf = (t: Thing): number | null => num(t.data?.cost) ?? num(t.values?.find((v) => v.id === "cost")?.value);
export const going = (t: Thing): boolean => t.state?.id === "running";

// How long: what it was measured at once it's over, else from when it started to now.
export const tookOf = (t: Thing, now: number): number | null => {
  const ms = num(t.data?.ms);
  if (ms !== null && !going(t)) return ms;
  const steps = stepsOf(t);
  const from = Date.parse(str(t.data?.started) || (steps[0]?.at ?? ""));
  if (!Number.isFinite(from)) return ms;
  const to = going(t) ? now : Date.parse(steps.at(-1)?.at ?? "");
  return Number.isFinite(to) ? Math.max(0, to - from) : ms;
};
export const took = (ms: number): string => {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${String(s % 60).padStart(2, "0")}s`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
};
export const offer = (t: Thing | null | undefined, act: string): Can | undefined => t?.can?.find((c) => c.act === act);
// Who it can be handed to, as the act itself lists them.
export const handsOf = (c: Can): string[] => {
  const props = c.input && isRecord(c.input.properties) ? c.input.properties : {};
  const to = isRecord(props.to) && Array.isArray(props.to.enum) ? props.to.enum : [];
  return to.filter((x): x is string => typeof x === "string");
};
