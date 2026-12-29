// Which counting tools a product's code really uses (a Stripe checkout, a PostHog snippet, Google
// Analytics, a Cal.com embed), and where its site is hosted. Cofork uses it to propose where a bet's
// number comes from (src/core/binding.ts). Read-only, cached per repo, and never on the hot path:
// callers that can't wait take what's cached and the next read has it.
//
// A tool counts only when the code uses it: a package it depends on, a script it loads, an SDK it
// calls. A word isn't enough ("implausible" isn't Plausible, a "stripe" provider name isn't a
// checkout), and a file that names many tools is a list of them, not a use of any.

import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

interface Tool {
  name: string;
  // Packages that mean the code uses it, by exact name or scope ("@stripe/").
  deps: string[];
  // What using it looks like in code, as an extended regex read case-insensitively: a script's
  // address, an import, an SDK call. Never the bare name.
  uses: string;
}

const TOOLS: Tool[] = [
  { name: "Stripe", deps: ["stripe", "@stripe/"], uses: "js\\.stripe\\.com|api\\.stripe\\.com|checkout\\.stripe\\.com|buy\\.stripe\\.com|\\\\stripe\\\\[a-z]+|(from|require\\() *['\"]stripe['\"]|stripe\\.api_key|stripe-go" },
  { name: "Lemon Squeezy", deps: ["@lemonsqueezy/"], uses: "[a-z0-9-]+\\.lemonsqueezy\\.com|lemonsqueezy\\.com/(js|checkout|buy)" },
  { name: "Paddle", deps: ["@paddle/"], uses: "cdn\\.paddle\\.com|api\\.paddle\\.com" },
  { name: "PostHog", deps: ["posthog-js", "posthog-node", "posthog-react-native"], uses: "posthog-js|posthog-node|posthog\\.init\\(|[a-z]+\\.i\\.posthog\\.com|app\\.posthog\\.com|from posthog import|import posthog" },
  { name: "Google Analytics", deps: ["react-ga4", "@next/third-parties"], uses: "googletagmanager\\.com|google-analytics\\.com|gtag\\(" },
  // Vercel Web Analytics: only counts on a site Vercel serves (see `read`).
  { name: "Vercel", deps: ["@vercel/analytics"], uses: "@vercel/analytics|/_vercel/insights" },
  { name: "Plausible", deps: ["plausible-tracker", "next-plausible", "@plausible-analytics/"], uses: "plausible\\.io/js|plausible-tracker|next-plausible" },
  { name: "Fathom", deps: ["fathom-client"], uses: "cdn\\.usefathom\\.com|fathom-client" },
  { name: "Umami", deps: ["@umami/"], uses: "cloud\\.umami\\.is|umami\\.track\\(" },
  { name: "Amplitude", deps: ["@amplitude/", "amplitude-js"], uses: "cdn\\.amplitude\\.com|@amplitude/|amplitude-js" },
  { name: "Mixpanel", deps: ["mixpanel", "mixpanel-browser"], uses: "cdn\\.mxpnl\\.com|mixpanel-browser|mixpanel\\.init\\(" },
  { name: "Supabase", deps: ["@supabase/"], uses: "@supabase/|[a-z0-9]+\\.supabase\\.co([^a-z]|$)|from supabase import" },
  { name: "Clerk", deps: ["@clerk/"], uses: "@clerk/" },
  { name: "Firebase", deps: ["firebase", "firebase-admin", "@firebase/"], uses: "['\"]firebase(/[a-z-]+)?['\"]|firebase-admin|firebaseapp\\.com" },
  { name: "Calendly", deps: ["react-calendly"], uses: "assets\\.calendly\\.com|calendly\\.com/[a-z0-9_-]+|react-calendly" },
  { name: "Cal.com", deps: ["@calcom/"], uses: "app\\.cal\\.com|cal\\.com/embed|@calcom/" },
  { name: "Beehiiv", deps: [], uses: "embeds\\.beehiiv\\.com|api\\.beehiiv\\.com|[a-z0-9-]+\\.beehiiv\\.com" },
  { name: "Kit", deps: ["@convertkit/"], uses: "api\\.convertkit\\.com|app\\.convertkit\\.com|[a-z0-9-]+\\.kit\\.com/[a-z0-9]+|api\\.kit\\.com" },
  { name: "Mailchimp", deps: ["@mailchimp/"], uses: "[a-z0-9-]+\\.list-manage\\.com/subscribe|api\\.mailchimp\\.com|chimpstatic\\.com" },
  { name: "Buttondown", deps: [], uses: "buttondown\\.(email|com)/(api|[a-z0-9_-]+)" },
  { name: "Donorbox", deps: [], uses: "donorbox\\.org/[a-z0-9-]+|givebutter\\.com/[a-z0-9-]+" },
];

// Code files only: docs can name a tool nobody installed. Tests and fixtures stand in for tools, and
// integrations reach other people's accounts (a builder's own Stripe), so they're skipped too.
const CODE = ["*.ts", "*.tsx", "*.js", "*.jsx", "*.mjs", "*.cjs", "*.html", "*.vue", "*.svelte", "*.astro", "*.py", "*.rb", "*.go", "*.php", "*.env.example"];
const SKIP = ["**/node_modules/**", "**/test/**", "**/tests/**", "**/__tests__/**", "**/fixtures/**", "**/__fixtures__/**", "**/integrations/**", "**/connections/**", "**/connectors/**", "**/*.test.*", "**/*.spec.*", "**/docs/**", "**/*.min.js"].map((g) => `:(exclude,glob)${g}`);
// A tool's use, standing on its own: not the end of a longer word.
const PATTERN = `(^|[^a-z0-9_])(${TOOLS.map((t) => t.uses).join("|")})`;
// A file that uses this many different tools is a list of tools (a pattern table, a pricing comparison).
const LIST = 4;

// Where the site is served from, by its deploy config. Vercel needs no file, so "unknown" may still be Vercel.
const HOSTS: [RegExp, string][] = [
  [/(^|\/)vercel\.json$|(^|\/)\.vercel\/project\.json$/, "Vercel"],
  [/(^|\/)apphosting(\.[a-z]+)?\.yaml$/, "Firebase App Hosting"],
  [/(^|\/)netlify\.toml$/, "Netlify"],
  [/(^|\/)wrangler\.(toml|json|jsonc)$/, "Cloudflare"],
  [/(^|\/)fly\.toml$/, "Fly"],
  [/(^|\/)render\.yaml$/, "Render"],
];

const git = (repo: string, args: string[]): Promise<string> =>
  new Promise((resolve) => {
    // git grep exits 1 when nothing matches; any failure reads as "nothing seen".
    execFile("git", args, { cwd: repo, maxBuffer: 16 * 1024 * 1024, timeout: 8_000 }, (_err, out) => resolve(out ?? ""));
  });

const depMatches = (dep: string, want: string) => (want.endsWith("/") ? dep.startsWith(want) : dep === want);

// The tools a repo's code uses and where its site is hosted. Exported for tests.
export const readCode = async (repo: string): Promise<{ tools: string[]; hosts: string[] }> => {
  const files = (await git(repo, ["ls-files"])).split("\n").filter(Boolean);
  const used = new Set<string>();
  // Packages the code depends on.
  for (const f of files.filter((x) => /(^|\/)package\.json$/.test(x) && !/node_modules|fixtures|(^|\/)tests?\//.test(x))) {
    try {
      const pkg = JSON.parse(await readFile(join(repo, f), "utf8")) as Record<string, Record<string, string> | undefined>;
      const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies, ...pkg.optionalDependencies });
      for (const t of TOOLS) if (deps.some((d) => t.deps.some((w) => depMatches(d, w)))) used.add(t.name);
    } catch {
      // A package.json that doesn't parse says nothing.
    }
  }
  // Scripts, imports and SDK calls, per file; a file naming many tools is a list and doesn't count.
  const out = await git(repo, ["grep", "-I", "-i", "-o", "-z", "-E", PATTERN, "--", ...CODE, ...SKIP]);
  const byFile = new Map<string, Set<string>>();
  for (const line of out.split("\n")) {
    const at = line.indexOf("\0");
    if (at < 0) continue;
    const file = line.slice(0, at);
    const hit = line.slice(at + 1);
    const tool = TOOLS.find((t) => new RegExp(`(^|[^a-z0-9_])(${t.uses})`, "i").test(hit));
    if (tool) byFile.set(file, (byFile.get(file) ?? new Set()).add(tool.name));
  }
  for (const names of byFile.values()) if (names.size < LIST) for (const n of names) used.add(n);
  const hosts = [...new Set(files.flatMap((f) => HOSTS.filter(([re]) => re.test(f)).map(([, h]) => h)))];
  // firebase.json serves a site only when it has a hosting section.
  if (files.includes("firebase.json") && !hosts.includes("Firebase App Hosting")) {
    try {
      if (/"(app)?hosting"\s*:/.test(await readFile(join(repo, "firebase.json"), "utf8"))) hosts.push("Firebase Hosting");
    } catch {
      // Unreadable: no host from it.
    }
  }
  // Vercel Web Analytics sees only a site Vercel serves: not one another host's config deploys.
  if (used.has("Vercel") && hosts.length > 0 && !hosts.includes("Vercel")) used.delete("Vercel");
  return { tools: TOOLS.map((t) => t.name).filter((n) => used.has(n)), hosts };
};

const TTL = 10 * 60_000;
const cache = new Map<string, { at: number; tools: Promise<string[]>; done: string[] | null }>();

const entry = (repo: string) => {
  const hit = cache.get(repo);
  if (hit && Date.now() - hit.at < TTL) return hit;
  const e = { at: Date.now(), tools: readCode(repo).then((r) => r.tools), done: null as string[] | null };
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
