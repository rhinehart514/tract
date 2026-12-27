// Tells someone who can't see the screen what just happened on it. A live region is only heard when
// its words change after it's there, so it starts empty and fills a moment later. One per message
// kind; say nothing with "".

import { useEffect, useState } from "react";

export function Say({ children, wait = 120 }: { children: string; wait?: number }) {
  const [said, setSaid] = useState("");
  useEffect(() => {
    const t = window.setTimeout(() => setSaid(children), wait);
    return () => window.clearTimeout(t);
  }, [children, wait]);
  return (
    <p role="status" className="sr-only">
      {said}
    </p>
  );
}
