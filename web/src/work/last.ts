// Which workspace of a business was open last, in this browser.

const key = (space: string) => `tract:ws:${space}`;
export const lastWorkspace = (space: string): string => {
  try {
    return localStorage.getItem(key(space)) ?? "main";
  } catch {
    return "main";
  }
};
export const keepWorkspace = (space: string, id: string): void => {
  try {
    localStorage.setItem(key(space), id);
  } catch {
    // A private window keeps nothing: it opens on main.
  }
};
