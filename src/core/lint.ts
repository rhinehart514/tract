// Deterministic checks on a message you wrote. No model involved.
// Thresholds follow public reply-rate data (Gong, Instantly 2026 benchmark):
// short, one ask, no links on a first touch, about them more than you.

export interface Check {
  id: string;
  label: string;
  value: string;
  ok: boolean;
  hint: string;
}

const BUZZ = /\b(free|guarantee|quick|synergy|revolutionary|game.?changer|unlock|leverage|boost)\b|!/i;

const countMatches = (s: string, re: RegExp): number => (s.match(re) ?? []).length;

// Numbers, prices and percentages in a message must be backed by claims.md.
const FIGURE = /\$?\d[\d,]*(?:\.\d+)?%?(?:\/\w+)?/g;

export const unbackedFigures = (body: string, claimTexts: string[]): string[] => {
  const backed = claimTexts.join(" ");
  const figures = body.match(FIGURE) ?? [];
  return [...new Set(figures)].filter((f) => !backed.includes(f.replace(/[,]/g, "")) && !backed.includes(f));
};

export const lintMessage = (
  subject: string,
  body: string,
  opts: { claimTexts: string[]; avoid: string[]; firstTouch: boolean },
): Check[] => {
  const words = countMatches(body, /\S+/g);
  const sentences = countMatches(body, /[.!?](\s|$)/g);
  const asks = countMatches(body, /\?/g);
  const links = countMatches(body, /https?:\/\/|www\./g);
  const me = countMatches(body, /\b(I|we|our|my|us)\b/gi);
  const you = countMatches(body, /\b(you|your)\b/gi);
  const subjectWords = countMatches(subject, /\S+/g);
  const unbacked = unbackedFigures(body, opts.claimTexts);
  const avoided = opts.avoid.filter((a) => a && body.toLowerCase().includes(a.toLowerCase()));

  return [
    { id: "words", label: "Words", value: String(words), ok: words > 0 && words <= 100, hint: "Replies peak under 100 words." },
    { id: "sentences", label: "Sentences", value: String(sentences), ok: sentences <= 5, hint: "Three or four sentences reads best on a phone." },
    { id: "asks", label: "One ask", value: String(asks), ok: asks === 1, hint: "End on one question that is easy to say yes or no to." },
    {
      id: "links",
      label: "Links",
      value: String(links),
      ok: !opts.firstTouch || links === 0,
      hint: "Links in a first email hurt delivery and look like a pitch.",
    },
    { id: "you", label: "You vs I/we", value: `${you}:${me}`, ok: you >= me, hint: "Write about them more than about you." },
    {
      id: "subject",
      label: "Subject",
      value: `${subjectWords} words`,
      ok: subjectWords > 0 && subjectWords <= 5 && !/\d/.test(subject) && !BUZZ.test(subject),
      hint: "Short, plain, no numbers or sales words.",
    },
    {
      id: "claims",
      label: "Claims backed",
      value: unbacked.length ? unbacked.join(", ") : "all",
      ok: unbacked.length === 0,
      hint: "Every number or price must be in claims.md.",
    },
    {
      id: "voice",
      label: "Voice",
      value: avoided.length ? avoided.join(", ") : "clean",
      ok: avoided.length === 0,
      hint: "Phrases listed under Avoid in voice.md.",
    },
  ];
};
