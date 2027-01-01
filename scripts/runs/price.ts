// What Haiku 5.5 charges a token, in dollars, as the logs of 31 December 2026 show it: read fresh, kept for
// later, read again from what was kept, and written. Above LINE held at once, a turn costs STEEP times as
// much. Checked against what every log says it cost (scripts/three-profile.ts prints the worst miss).
export const PRICE = [0.1e-6, 0.2e-6, 0.01e-6, 0.5e-6] as const;
export const LINE = 100_000;
export const STEEP = 5;
