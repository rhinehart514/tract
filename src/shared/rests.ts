// When the files something was read from last changed, as they are in a folder right now. Read, never
// kept: an answer about the code is only as good as the code it was read from.

import { statSync } from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";

// Null for a path that leaves the folder, or isn't there.
const inside = (root: string, path: string): string | null => {
  const full = resolve(root, path);
  const r = relative(root, full);
  return r && !r.startsWith("..") && !isAbsolute(r) ? full : null;
};
export const isThere = (root: string, path: string): boolean => lastChanged(root, path) !== null;
export const lastChanged = (root: string, path: string): number | null => {
  const full = inside(root, path);
  return full === null ? null : (statSync(full, { throwIfNoEntry: false })?.mtimeMs ?? null);
};
