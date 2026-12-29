// Small string helpers the server, the CLI and the web app share. Pure: no Node.

// Who did something, as a person reads it: the agent's own name ("Codex"), Claude for Claude Code or
// an agent that never named itself, Cofork for Cofork's own work, and You for the person.
export const agentWord = (by: string | null | undefined): string => {
  const b = (by ?? "").trim();
  const k = b.toLowerCase();
  if (!k || k === "agent" || k === "claude" || k === "claude code") return "Claude";
  if (k === "gtm" || k === "tract" || k === "cofork") return "Cofork";
  if (k === "you" || k === "human") return "You";
  return b;
};

// One line of text: no line breaks, runs of space as one, trimmed.
export const oneLine = (s: string): string => s.replace(/\s+/g, " ").trim();

// One line cut to at most `n` characters at a word, with "…" when it was cut.
export const clip = (s: string, n: number): string => {
  const t = oneLine(s);
  return t.length <= n ? t : `${t.slice(0, n - 1).replace(/\s+\S*$/, "")}…`;
};

// Words as lowercase-with-dashes, no dash at either end, cut to `max` characters. A cut can leave
// a dash at the end; callers that mind strip it. "" when nothing is left: callers pick a fallback.
// Accents folded to plain letters (Cafés → Cafes), for an id made once and stored: a new branch's.
// Not inside slugify, whose ids for themes and subjects are worked out again on every read.
export const foldAccents = (s: string): string => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");

export const slugify = (s: string, max = 40): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, max);
