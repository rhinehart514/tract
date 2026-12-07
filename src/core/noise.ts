// Is a number's drop real, or the wobble any small count has? Pure: the web app uses it.
//
// Two counts over the same length of time (sign-ups this week, last week) are each roughly Poisson.
// If nothing changed, then given the total n = before + now, "now" is Binomial(n, 1/2). A drop is
// real when a count this low or lower would happen by chance less than 5% of the time. So 5 → 4 is
// noise (it happens half the time), 41 → 22 is not (under 1%).
// Numbers that aren't counts (money, rates) have no such model: for them a fall of a fifth is enough.

import type { Reading } from "./types.ts";

// The smallest fall worth showing at all.
export const DROP_SHARE = 0.2;
// How unlikely by chance a count's fall must be to call it real.
export const NOISE_P = 0.05;

const isCount = (x: number): boolean => Number.isInteger(x) && x >= 0;

// P(X <= k) for X ~ Binomial(n, 1/2), in log space so large n doesn't underflow.
export const halfBinomialCdf = (k: number, n: number): number => {
  if (k < 0) return 0;
  if (k >= n) return 1;
  // Past a few thousand, the normal curve (with continuity correction) is exact enough and quick.
  if (n > 5000) return normalCdf((k + 0.5 - n / 2) / Math.sqrt(n / 4));
  let log = n * Math.log(0.5);
  let sum = Math.exp(log);
  for (let i = 0; i < k; i++) {
    log += Math.log((n - i) / (i + 1));
    sum += Math.exp(log);
  }
  return Math.min(1, sum);
};

// Abramowitz and Stegun 7.1.26, good to about 1e-7.
const normalCdf = (z: number): number => {
  const t = 1 / (1 + (0.3275911 * Math.abs(z)) / Math.SQRT2);
  const erf = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return z >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
};

// How likely a count falling from `before` to `now` (or further) is by chance alone.
export const chanceOfDrop = (before: number, now: number): number => halfBinomialCdf(now, before + now);

// The drop in whole percent when it's real, else null: at least a fifth, and for counts, unlikely by chance.
export const realDrop = (before: number | null | undefined, now: number): number | null => {
  if (!before || before <= 0 || now >= before) return null;
  const share = (before - now) / before;
  if (share < DROP_SHARE) return null;
  if (isCount(before) && isCount(now) && chanceOfDrop(before, now) >= NOISE_P) return null;
  return Math.round(share * 100);
};

// The number a card leads with when it has several (one per label): one that dropped, else the one
// tracked longest, else the largest. Never simply the newest, or a side number recorded last
// ("30 sources failing") hides the main one ("3,659 open jobs").
export const leadOf = (readings: Reading[] | undefined): Reading | null => {
  if (!readings?.length) return null;
  const dropped = readings.find((r) => realDrop(r.before, r.value) !== null);
  if (dropped) return dropped;
  return readings.reduce((a, b) => (b.history.length > a.history.length || (b.history.length === a.history.length && Math.abs(b.value) > Math.abs(a.value)) ? b : a));
};
