// A copy's ref (its id) rides along in its links (?ref=launch-post) so a visit can be
// traced back to the words that caused it in your own analytics.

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
