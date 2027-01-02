// Going from the whole to one part and back. The part grows out of its own tile and shrinks back into it,
// so it's never in doubt where it is. Where a browser can't, or motion is off, it's only a change of address.

const NAME = "wp-part";
const until = async (is: () => boolean): Promise<void> => {
  // Nothing is drawn while a transition is being set up, so this waits on time, and not for long.
  for (let i = 0; i < 20 && !is(); i++) await new Promise((r) => setTimeout(r, 8));
};
const tile = (key: string) => document.querySelector<HTMLElement>(`[data-piece="${CSS.escape(key)}"]`);

export const zoom = (hash: string, key: string, way: "in" | "out"): void => {
  const go = () => void (window.location.hash = hash);
  if (!("startViewTransition" in document) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return go();
  const from = way === "in" ? tile(key) : null;
  if (from) from.style.viewTransitionName = NAME;
  let to: HTMLElement | null = null;
  const t = document.startViewTransition(async () => {
    if (from) from.style.viewTransitionName = "";
    go();
    await until(() => Boolean(document.querySelector(".wp-hero")) === (way === "in"));
    if (way === "out") {
      to = tile(key);
      if (to) to.style.viewTransitionName = NAME;
    }
  });
  void t.finished.finally(() => {
    if (to) to.style.viewTransitionName = "";
  }).catch(() => undefined);
};
