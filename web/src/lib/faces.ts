// What a card looks like at a glance: the logo of a channel or tool it names, and the colour of
// whichever agent touched it. Pictures of pages and sites come from Tract's own snapshots and
// link previews; logos are bundled here, never fetched from a third party.
import github from "@/assets/logos/github.svg";
import gmail from "@/assets/logos/gmail.svg";
import searchConsole from "@/assets/logos/googlesearchconsole.svg";
import posthog from "@/assets/logos/posthog.svg";
import reddit from "@/assets/logos/reddit.svg";
import stripe from "@/assets/logos/stripe.svg";
import x from "@/assets/logos/x.svg";
import ycombinator from "@/assets/logos/ycombinator.svg";

const LOGOS: [RegExp, string][] = [
  [/\breddit\b|\br\/\w+/i, reddit],
  [/\bgmail\b|\bemail\b|\bnewsletter\b/i, gmail],
  [/\bstripe\b|\bcheckout\b/i, stripe],
  [/\bposthog\b/i, posthog],
  [/\bgithub\b/i, github],
  [/\bx\.com\b|\btwitter\b|^x$|\bon x\b/i, x],
  [/\bhacker news\b|\bhn\b|\by ?combinator\b|\blaunch hn\b|\bshow hn\b/i, ycombinator],
  [/\bsearch console\b|\bgoogle search\b|\bseo\b/i, searchConsole],
];

// The logo a card's name or link points at, if it names a channel or tool Tract knows.
export const logoFor = (label: string, url?: string | null): string | null => {
  const text = `${label} ${url ?? ""}`;
  return LOGOS.find(([re]) => re.test(text))?.[1] ?? null;
};

// One colour per hand on the board: you are ink, Claude its own orange, every other agent a
// steady colour of its own (the same agent always gets the same one).
const OTHERS = ["var(--agent-1)", "var(--agent-2)", "var(--agent-3)", "var(--agent-4)"];
export const agentColor = (who: string): string => {
  if (who === "you") return "var(--foreground)";
  if (/^claude/i.test(who)) return "var(--claude)";
  if (/^codex/i.test(who)) return OTHERS[0] ?? "var(--claude)";
  let h = 7;
  for (const c of who) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return OTHERS[1 + (h % (OTHERS.length - 1))] ?? "var(--claude)";
};
