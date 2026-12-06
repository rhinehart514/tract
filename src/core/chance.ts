// A bet's chance of passing by its date, from what it has counted so far. Pure: the app, the
// server, the CLI and MCP all read the same number through this, so they never disagree.
//
// The model, and why it's honest at small counts:
// - Things a bet counts (sign-ups, payments, replies) arrive one at a time at some unknown daily
//   rate. Counts like that are Poisson: in t days at rate λ you expect λt, give or take √(λt).
// - We don't know λ. After n counted in t days, what we know about it is a Gamma(n + ½, t)
//   distribution: the Jeffreys prior Gamma(½, 0) updated by the counts. The ½ is the least a prior
//   can say; it keeps "0 so far" from meaning "the rate is exactly 0".
// - Mixing Poisson counts over that uncertain rate gives what the days left will bring: a negative
//   binomial with r = n + ½ and p = t / (t + T), T being the days left. Its spread is wider than a
//   plain Poisson's because it carries both kinds of doubt: the luck of the next few weeks, and
//   not knowing the rate from a handful of counts.
// - The chance of passing is P(the days left bring at least what's still needed).
//
// Worked example (docs/explorations/experiments-and-performance.md): 3 counted in 14 days, 7 more
// needed in the next 14. A straight line says "on pace for 6". This says about 13%: about 1 in 8.
//
// Counts are whole things. Money isn't: one payment can be $9 or $900, so a dollar total has no
// Poisson model and gets no odds here (see bet.ts).

// The least it takes before a chance means anything: under this, the prior speaks louder than
// the counts. Three days in, and either a week or three counted.
export const MIN_DAYS = 3;
export const MIN_WEEK = 7;
export const MIN_COUNT = 3;

export const tooEarly = (n: number, daysIn: number): boolean => daysIn < MIN_DAYS || (n < MIN_COUNT && daysIn < MIN_WEEK);

// The predictive distribution of what the days left bring: P(X = k) for k = 0, 1, 2, … as a
// generator, computed in log space so long tests and big counts don't underflow.
function* predictive(n: number, daysIn: number, daysLeft: number): Generator<number> {
  const r = n + 0.5;
  const t = Math.max(daysIn, 1);
  const p = t / (t + daysLeft);
  // log P(X = 0) = r·log p; each next term multiplies by (k + r)/(k + 1)·(1 − p).
  let log = r * Math.log(p);
  const step = Math.log1p(-p);
  for (let k = 0; ; k++) {
    yield Math.exp(log);
    log += Math.log((k + r) / (k + 1)) + step;
  }
}

// Far past any test a person runs; it only stops a runaway loop.
const CAP = 2_000_000;

// P(the days left bring at least `more`), after n counted in daysIn days.
export const chanceToGet = (n: number, daysIn: number, daysLeft: number, more: number): number => {
  if (more <= 0) return 1;
  if (daysLeft <= 0) return 0;
  let below = 0;
  let k = 0;
  for (const pk of predictive(n, daysIn, daysLeft)) {
    if (k >= more || k >= CAP) break;
    below += pk;
    k++;
  }
  return Math.min(1, Math.max(0, 1 - below));
};

// Where the count likely ends by the date: the middle 80% (10th to 90th percentile) of the total.
export const likelyRange = (n: number, daysIn: number, daysLeft: number): [number, number] => {
  if (daysLeft <= 0) return [n, n];
  let cdf = 0;
  let k = 0;
  let low: number | null = null;
  for (const pk of predictive(n, daysIn, daysLeft)) {
    cdf += pk;
    if (low === null && cdf >= 0.1) low = k;
    if (cdf >= 0.9 || k >= CAP) return [n + (low ?? k), n + k];
    k++;
  }
  return [n, n];
};

// A chance as a person says it: "about 1 in 8", "about 7 in 10", "less than 1 in 50".
// Rough on purpose: two significant figures would claim a precision a handful of counts can't give.
export const oddsWords = (p: number): string => {
  if (p < 0.02) return "less than 1 in 50";
  if (p > 0.98) return "better than 49 in 50";
  if (p >= 0.95) return "about 19 in 20";
  if (p >= 0.9) return "about 9 in 10";
  // Past 1 in 10, to the nearest 5: "1 in 21" would claim more than a handful of counts knows.
  if (p < 0.25) {
    const odds = Math.round(1 / p);
    return `about 1 in ${odds > 10 ? Math.round(odds / 5) * 5 : odds}`;
  }
  const tenths = Math.round(p * 10);
  return tenths === 5 ? "about 1 in 2" : `about ${tenths} in 10`;
};

// Did these tests run over the same dates? Each pair must share at least 80% of the longer one's
// days. Results from different weeks see different buyers, news and seasons, so comparing their
// chances says more about the calendar than about the GTM.
export const sameDates = (tests: { start: string | null; by: string }[]): boolean => {
  const span = (t: { start: string | null; by: string }): [number, number] | null => (t.start && t.by ? [Date.parse(t.start.slice(0, 10)), Date.parse(t.by.slice(0, 10))] : null);
  const spans = tests.map(span);
  if (spans.some((s) => !s || Number.isNaN(s[0]) || Number.isNaN(s[1]) || s[1] <= s[0])) return false;
  const ok = spans.filter((s): s is [number, number] => s !== null);
  return ok.every((a, i) => ok.slice(i + 1).every((b) => (Math.min(a[1], b[1]) - Math.max(a[0], b[0])) / Math.max(a[1] - a[0], b[1] - b[0]) >= 0.8));
};
