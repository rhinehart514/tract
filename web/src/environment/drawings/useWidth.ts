import { useCallback, useState } from "react";

// The room an element has, so a drawing can recompose itself instead of being squeezed.
export const useWidth = (): [(el: HTMLElement | null) => (() => void) | undefined, number] => {
  const [width, setWidth] = useState(0);
  const ref = useCallback((el: HTMLElement | null) => {
    if (!el) return undefined;
    const o = new ResizeObserver(() => setWidth(el.clientWidth));
    o.observe(el);
    setWidth(el.clientWidth);
    return () => o.disconnect();
  }, []);
  return [ref, width];
};
