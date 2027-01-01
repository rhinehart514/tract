// How a number is said, the same everywhere one is. Pure.

// A share of one, as people say it: 12 in 100, 1 in 400.
export const percent = (r: number): string => (r >= 0.1 ? `${Math.round(r * 100)} in 100` : r >= 0.01 ? `${Math.round(r * 1000) / 10} in 100` : r > 0 ? `1 in ${Math.round(1 / r).toLocaleString("en-US")}` : "none");
export const count = (n: number): string => (Math.abs(n) >= 10 ? Math.round(n).toLocaleString("en-US") : String(Math.round(n * 10) / 10));
