// Which counting tools a product's code already uses (a Stripe checkout, a PostHog snippet, Google
// Analytics, a Cal.com embed), read from its tracked code with one `git grep`. Tract uses it to
// propose where a bet's number comes from (src/core/binding.ts). Read-only, cached per repo, and
// never on the hot path: callers that can't wait take what's cached and the next read has it.

import { execFile } from "node:child_process";

// Each tool by the words its code uses. Docs aren't read: a README can name a tool nobody installed.
const TOOLS: [RegExp, string][] = [
  [/stripe/i, "Stripe"],
  [/lemonsqueezy|lemon-squeezy/i, "Lemon Squeezy"],
  [/paddle/i, "Paddle"],
  [/posthog/i, "PostHog"],
  [/gtag\(|googletagmanager|google-analytics|googleanalytics/i, "Google Analytics"],
  [/@vercel\/analytics/i, "Vercel"],
  [/plausible/i, "Plausible"],
  [/fathom/i, "Fathom"],
  [/umami/i, "Umami"],
  [/amplitude/i, "Amplitude"],
  [/mixpanel/i, "Mixpanel"],
  [/supabase/i, "Supabase"],
  [/@clerk/i, "Clerk"],
  [/firebase/i, "Firebase"],
  [/calendly/i, "Calendly"],
  [/cal\.com|@calcom/i, "Cal.com"],
  [/beehiiv/i, "Beehiiv"],
  [/convertkit/i, "Kit"],
  [/mailchimp/i, "Mailchimp"],
  [/buttondown/i, "Buttondown"],
  [/donorbox|givebutter/i, "Donorbox"],
];
const PATTERN = "stripe|lemonsqueezy|lemon-squeezy|paddle|posthog|gtag\\(|googletagmanager|google-analytics|googleanalytics|@vercel/analytics|plausible|fathom|umami|amplitude|mixpanel|supabase|@clerk|firebase|calendly|cal\\.com|@calcom|beehiiv|convertkit|mailchimp|buttondown|donorbox|givebutter";
const CODE = ["*.ts", "*.tsx", "*.js", "*.jsx", "*.mjs", "*.cjs", "*.html", "*.vue", "*.svelte", "*.astro", "*.py", "*.rb", "*.go", "*.php", "package.json", "*.toml", "*.env.example"];

const TTL = 10 * 60_000;
const cache = new Map<string, { at: number; tools: Promise<string[]>; done: string[] | null }>();

const read = (repo: string): Promise<string[]> =>
  new Promise((resolve) => {
    execFile("git", ["grep", "-I", "-i", "-o", "-h", "-E", PATTERN, "--", ...CODE], { cwd: repo, maxBuffer: 16 * 1024 * 1024, timeout: 8_000 }, (_err, out) => {
      // git grep exits 1 when nothing matches; any other failure reads as "no tools seen".
      const seen = new Set((out ?? "").split("\n").map((l) => l.trim()).filter(Boolean));
      resolve(TOOLS.filter(([re]) => [...seen].some((s) => re.test(s))).map(([, name]) => name));
    });
  });

const entry = (repo: string) => {
  const hit = cache.get(repo);
  if (hit && Date.now() - hit.at < TTL) return hit;
  const e = { at: Date.now(), tools: read(repo), done: null as string[] | null };
  e.tools.then(
    (t) => (e.done = t),
    () => (e.done = []),
  );
  cache.set(repo, e);
  return e;
};

// The tools the code uses, waiting for the read.
export const codeTools = (repo: string): Promise<string[]> => entry(repo).tools;

// What's already known without waiting: the last read, or null while the first is still running.
export const codeToolsNow = (repo: string): string[] | null => entry(repo).done;
