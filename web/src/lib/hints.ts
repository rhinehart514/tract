// Which canvas hints a person has outgrown. A hint shows until its action has been used three times,
// then never again. Kept in localStorage: it's about this person on this computer, not the product.

const KEY = "tract:hints";
const ENOUGH = 3;

const read = (): Record<string, number> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, number>;
  } catch {
    return {};
  }
};

export const hintUsed = (...ids: string[]) => {
  const m = read();
  for (const id of ids) m[id] = (m[id] ?? 0) + 1;
  localStorage.setItem(KEY, JSON.stringify(m));
};

export const hintLearned = (id: string): boolean => (read()[id] ?? 0) >= ENOUGH;
