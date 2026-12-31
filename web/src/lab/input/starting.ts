// Whether what was typed starts a new business: its web address, the folder its code is in, or a
// sentence about it. Plain word matching, no model. Pure.

export type Begin =
  | { kind: "site"; url: string; name: string }
  | { kind: "folder"; dir: string; name: string }
  | { kind: "words"; words: string; name: string };

const ASKED = /^new business\s*:?\s*/i;
const SENTENCE = /^(please )?(start|launch) (a |an )?(new )?(business|company)\b[\s:,]*(that |for |which |to )?|^i('d| would)? (want|like) to (start|build|make|sell)\b|^(a|an) (business|company|app|service) (that|for|which)\b/i;
const SITE = /^(https?:\/\/)?(www\.)?([a-z0-9-]+\.)+(com|net|org|io|co|dev|app|ai|so|sh|me|us|uk|ca|de|info|biz|shop|store|xyz|tech|site|online)(\/\S*)?$/i;
const FILLER = new Set(["a", "an", "the", "that", "for", "to", "of", "i", "want", "start", "new", "business", "company", "like", "would", "d", "build", "make", "sell", "which", "and", "or", "please", "launch", "app", "service", "something"]);

const capital = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
export const nameFor = (words: string): string =>
  capital(
    words
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w && !FILLER.has(w))
      .slice(0, 3)
      .join(" "),
  ).slice(0, 60);

export const beginOf = (text: string): Begin | null => {
  const asked = ASKED.test(text.trim());
  const t = text.trim().replace(ASKED, "").trim();
  if (SITE.test(t)) {
    const url = /^https?:/i.test(t) ? t : `https://${t}`;
    const parts = url.replace(/^https?:\/\/(www\.)?/i, "").split("/")[0]?.split(".") ?? [];
    return { kind: "site", url, name: capital(parts.length > 1 ? (parts.at(-2) as string) : (parts[0] ?? "")) };
  }
  if (/^(~\/|\/)[^\n]+$/.test(t)) return { kind: "folder", dir: t, name: capital(t.replace(/\/+$/, "").split("/").at(-1) ?? "") };
  if (asked || SENTENCE.test(t)) return { kind: "words", words: t, name: nameFor(t) };
  return null;
};
