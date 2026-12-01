// A frame's ref: a short code that rides along in links (?ref=g1z) so results
// can find their way back to the frame that caused them.

export const refOf = (frameId: number): string => `g${frameId.toString(36)}`;

export const frameIdOf = (ref: string): number | null => {
  const m = /^g([0-9a-z]+)$/i.exec(ref.trim());
  if (!m) return null;
  const n = Number.parseInt(m[1] ?? "", 36);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};

// Add ?ref= to every link in a text, keeping any query string it already has.
export const tagLinks = (text: string, ref: string): string =>
  text.replace(/https?:\/\/[^\s)>\]]+/g, (url) => {
    try {
      const u = new URL(url);
      if (!u.searchParams.has("ref")) u.searchParams.set("ref", ref);
      return u.toString();
    } catch {
      return url;
    }
  });
