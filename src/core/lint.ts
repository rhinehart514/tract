// Craft checks for a one-to-one email: soft advice from public reply-rate data
// (Gong, Instantly 2026). They never block; hard limits live in channels.ts.

import type { Check } from "./types.ts";

const BUZZ = /\b(free|guarantee|quick|synergy|revolutionary|game.?changer|unlock|leverage|boost)\b|!/i;
const count = (s: string, re: RegExp): number => (s.match(re) ?? []).length;

export const emailCraft = (subject: string, body: string, firstTouch: boolean): Check[] => {
  const words = count(body, /\S+/g);
  const sentences = count(body, /[.!?](\s|$)/g);
  const asks = count(body, /\?/g);
  const links = count(body, /https?:\/\/|www\./g);
  const me = count(body, /\b(I|we|our|my|us)\b/gi);
  const you = count(body, /\b(you|your)\b/gi);
  const sw = count(subject, /\S+/g);
  return [
    { id: "words", label: "Words", value: String(words), ok: words > 0 && words <= 100, hint: "Replies peak under 100 words.", hard: false },
    { id: "sentences", label: "Sentences", value: String(sentences), ok: sentences <= 5, hint: "Three or four read best on a phone.", hard: false },
    { id: "asks", label: "One ask", value: String(asks), ok: asks === 1, hint: "End on one easy question.", hard: false },
    { id: "links", label: "Links", value: String(links), ok: !firstTouch || links === 0, hint: "No links in a first email.", hard: false },
    { id: "you", label: "You vs I", value: `${you}:${me}`, ok: you >= me, hint: "About them more than you.", hard: false },
    { id: "subject_words", label: "Subject", value: `${sw} words`, ok: sw > 0 && sw <= 5 && !/\d/.test(subject) && !BUZZ.test(subject), hint: "Short and plain.", hard: false },
  ];
};
