import type { CSSProperties } from "react";

// A business's own colour, from its name, the same everywhere it's shown.
const INKS = 6;
export const inkOf = (space: string): string => `var(--ink-${([...space].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7) % INKS) + 1})`;
// The same, for everything under one element to draw with.
export const inked = (space: string): CSSProperties => {
  const style: CSSProperties & { "--ink": string } = { "--ink": inkOf(space) };
  return style;
};
