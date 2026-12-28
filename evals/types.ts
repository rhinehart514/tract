export interface Probe {
  // What was tried, so a person can tell what an "ok" means.
  tried: string;
  ok: boolean;
  saw: string;
}
export interface Found {
  probes: Probe[];
  // Parts of the criterion nothing here tries. While there are any, the eval can't pass.
  untested: string[];
}
export type Check = () => Promise<Found>;
export type Verdict = "pass" | "fail" | "unproven";

// One thing that broke fails it. Only trying all of it, and all of it holding, passes it.
export const verdictOf = (f: Found): Verdict => (f.probes.some((p) => !p.ok) ? "fail" : f.untested.length || !f.probes.length ? "unproven" : "pass");
