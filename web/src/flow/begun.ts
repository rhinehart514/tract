// What a business was started with, said once: it's drawn as soon as the business opens, so nobody is
// asked what it sells right after saying so.
const begun = new Map<string, string>();
export const beginWith = (space: string, words: string): void => {
  if (words.trim()) begun.set(space, words.trim());
};
export const hasBegun = (space: string): boolean => begun.has(space);
export const takeBegun = (space: string): string => {
  const words = begun.get(space) ?? "";
  begun.delete(space);
  return words;
};
