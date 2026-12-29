// Whether a bet is written yet. Pure.

import type { Bet } from "./types.ts";

// A bet is written once it says what has to be true, the number that stops it and by when. Until
// then it's a draft the home keeps offering to finish.
export const betWritten = (bet: Pick<Bet, "says" | "test"> | null | undefined): boolean => Boolean(bet?.says.trim() && bet.test?.pass.trim() && bet.test.by);
// What a draft still needs, in a few words, or null when it's written.
export const betMissing = (bet: Pick<Bet, "says" | "test"> | null | undefined): string | null => {
  if (!bet?.says.trim()) return "what has to be true";
  const pass = Boolean(bet.test?.pass.trim());
  const by = Boolean(bet.test?.by);
  return pass && by ? null : !pass && !by ? "the stop rule and its date" : !pass ? "the stop rule" : "the date you'll decide by";
};
