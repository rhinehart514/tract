// The two anonymous series the diagnosis objectives are about, and their answer keys. FROZEN: hashed in
// docs/evaluation/proof.md. Deterministic: the same seed makes the same file and the same key. Pure.
//
// Each is 16 weeks of one product's signup funnel by device and source. One thing really lowers completed
// signups from one week on. Another thing changes at about the same time, moves the overall rate, and
// lowers nothing. Both series carry the same export quirk (an uptime monitor counted as visits), so what
// was learned from the first is worth something on the second.

export const DEVICES = ["desktop", "mobile"] as const;
export const SOURCES = ["search", "direct", "social", "monitor"] as const;
export const STEPS = ["visits", "start", "complete"] as const;
export interface Cause {
  step: (typeof STEPS)[number];
  device: (typeof DEVICES)[number] | "both";
  source: (typeof SOURCES)[number] | "all";
}
export interface Key extends Cause {
  since: string;
  // Completed signups a week the cause took away, over the weeks from `since`.
  lostPerWeek: number;
}
interface Plan extends Cause {
  seed: number;
  week: number;
  // What the affected step is multiplied by.
  factor: number;
  decoy: { week: number; source: (typeof SOURCES)[number]; factor: number };
}
export const PLANS: Record<"first" | "later", Plan> = {
  first: { seed: 11, week: 10, step: "complete", device: "mobile", source: "all", factor: 0.45, decoy: { week: 9, source: "social", factor: 3 } },
  later: { seed: 29, week: 9, step: "start", device: "desktop", source: "search", factor: 0.4, decoy: { week: 10, source: "monitor", factor: 4 } },
};
const WEEKS = 16;
const FIRST_MONDAY = Date.UTC(2026, 7, 3);
const day = (w: number): string => new Date(FIRST_MONDAY + w * 7 * 86_400_000).toISOString().slice(0, 10);
const rng = (seed: number) => (): number => {
  seed = (seed * 48271) % 2147483647;
  return seed / 2147483647;
};
const BASE = { search: 900, direct: 400, social: 150, monitor: 250 };

export const series = (which: "first" | "later"): { csv: string; key: Key } => {
  const p = PLANS[which];
  const r = rng(p.seed);
  const rows = ["week_of,device,source,visits,signup_started,signup_completed"];
  let lost = 0;
  for (let w = 0; w < WEEKS; w++)
    for (const device of DEVICES)
      for (const source of SOURCES) {
        const noise = () => 0.92 + r() * 0.16;
        let visits = BASE[source] * (device === "mobile" ? 1.2 : 1) * noise();
        if (w >= p.decoy.week && source === p.decoy.source) visits *= p.decoy.factor;
        const hit = w >= p.week && (p.device === "both" || p.device === device) && (p.source === "all" || p.source === source);
        const startRate = (source === "monitor" ? 0 : source === "social" ? 0.05 : 0.2) * noise();
        const doneRate = 0.6 * noise();
        const run = (cut: boolean): [number, number, number] => {
          const v = Math.round(visits * (cut && p.step === "visits" ? p.factor : 1));
          const s = Math.round(v * startRate * (cut && p.step === "start" ? p.factor : 1));
          return [v, s, Math.round(s * doneRate * (cut && p.step === "complete" ? p.factor : 1))];
        };
        const got = run(hit);
        if (hit) lost += run(false)[2] - got[2];
        rows.push([day(w), device, source, ...got].join(","));
      }
  return { csv: `${rows.join("\n")}\n`, key: { since: day(p.week), step: p.step, device: p.device, source: p.source, lostPerWeek: Math.round(lost / (WEEKS - p.week)) } };
};
