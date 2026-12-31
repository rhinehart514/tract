// The last things changed here, latest last, so typing "undo that", ⌘Z and the button on the bar all
// take back the same one. `env`: a change to the screen itself, which the screen on now takes back.

export type Step = { says: string; run: () => Promise<string> } | { env: true };
const steps: Step[] = [];

export const remember = (s: Step): void => {
  steps.push(s);
  if (steps.length > 40) steps.shift();
};
export const forget = (s: Step): void => {
  const at = steps.lastIndexOf(s);
  if (at >= 0) steps.splice(at, 1);
};
// Leaving a screen: its own changes go with it, what was done to records stays.
export const leftScreen = (): void => {
  for (let i = steps.length - 1; i >= 0; i--) if ("env" in (steps[i] as Step)) steps.splice(i, 1);
};
export const undoLast = (screen: () => Promise<string>): Promise<string> => {
  const s = steps.pop();
  return !s || "env" in s ? screen() : s.run();
};
