// How a board is looked at: the same cards on the canvas or as a list, and two modes. Only the view
// changes; the board in the .tract file stays as you placed it (docs/intent.md).

export const BOARD_LAYOUTS = ["map", "list"] as const;
export type BoardLayout = (typeof BOARD_LAYOUTS)[number];
export const LAYOUT_LABEL: Record<BoardLayout, string> = { map: "Map", list: "List" };
// Think quiets numbers and brings notes, ideas and Claude's comments forward; Run is the board at work.
export const BOARD_MODES = ["think", "run"] as const;
export type BoardMode = (typeof BOARD_MODES)[number];

export const readPref = <T extends string>(key: string, allowed: readonly T[], fallback: T): T => {
  try {
    const v = localStorage.getItem(key);
    return v && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
  } catch {
    return fallback;
  }
};
export const writePref = (key: string, v: string): void => {
  try {
    localStorage.setItem(key, v);
  } catch {
    // Private windows: the choice just isn't remembered.
  }
};
