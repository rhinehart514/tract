// Can this product count? (docs/explorations/go-wide.md, 1). Before anything goes out, two things decide
// whether a post's link can ever be traced to a sign-up: the page's analytics keep the ?ref= a tagged link
// carries, and the sign-up records which link brought it. Pure: this reads the product's own code as text
// (src/canvas/count.ts finds the files and opens the live page with a test ref) and says, in one plain line,
// whether it counts, and when it doesn't, the smallest code change that fixes it. Strelva needed exactly
// this (its PR 680): a privacy filter rebuilt every pageview from origin and path, dropping the query.

export interface CodeFile {
  path: string;
  text: string;
}

export type PageviewState = "keeps" | "strips" | "none";
export type SignupState = "records" | "misses" | "none";

export interface CountCode {
  // keeps: the analytics see the ref (no filter, or a filter that keeps it); strips: a filter drops the
  // query; none: no analytics in the code.
  pageviews: { state: PageviewState; where: string | null };
  // records: the sign-up sends or saves the ref; misses: a sign-up exists and never mentions it; none: no
  // sign-up found in the code.
  signup: { state: SignupState; where: string | null };
}

// What the live page answered to a normal load with a test ref.
export interface PageLoad {
  url: string;
  status: number | null;
  // Where it ended up after redirects.
  finalUrl: string | null;
  error?: string;
}

export interface CountFix {
  title: string;
  change: string;
  why: string;
}

export interface CountVerdict {
  ok: boolean;
  level: "pass" | "warn" | "fail";
  // One plain line, for the board and get_checks.
  line: string;
  code: CountCode;
  page: PageLoad | null;
  fix: CountFix | null;
}

// A verdict as kept and shown: when it ran, on which commit, the site it opened, and the code change
// proposed to fix it while that waits on the person.
export interface CountCheck extends CountVerdict {
  at: string;
  head: string | null;
  site: string | null;
  change: number | null;
}

// The ref a test load carries: a normal ref, never one any real copy uses.
export const TEST_REF = "tract-count-check";

const CODE = /\.(m?[jt]sx?|cjs|vue|svelte|astro|php|py|rb|go|html)$/i;
const SKIP = /(^|\/)(node_modules|dist|build|\.next|out|coverage|vendor|\.git)\/|(^|\/)(tests?|__tests__|e2e|fixtures?|spec)\/|\.(test|spec)\.[a-z]+$|\.d\.ts$|\.min\.js$/i;
// A file worth reading for the check: code, not tests or build output.
export const countFileWanted = (path: string): boolean => CODE.test(path) && !SKIP.test(path);

// Analytics in the code, and the hooks that filter what they send.
const ANALYTICS = /@vercel\/analytics|posthog|plausible|googletagmanager|gtag\(|umami|usefathom|fathom-client|mixpanel|amplitude|@segment\/|analytics\.page\(/i;
const FILTER = /\bbeforeSend\b|\bbefore_send\b|\bsanitize_properties\b|\btransformRequest\b|\bproperty_denylist\b|\bmask_all_text\b/;
// A filter that rebuilds the URL without its query, or empties it.
const STRIPS = [
  /\$\{\s*[\w.]+\.origin\s*\}\s*\$\{\s*[\w.]+\.pathname\s*\}(?!\s*\$\{)/,
  /[\w.]+\.origin\s*\+\s*[\w.]+\.pathname(?!\s*\+)/,
  /\.search\s*=\s*(["'`])\1/,
  /\.split\(\s*(["'`])\?\1\s*\)\s*\[\s*0\s*\]/,
  /\burl\s*:\s*[\w.]+\.pathname\s*[,}]/,
];
// The ref named as data: a field, a query key, a helper. Not React's ref={...}, not "referrer".
const REF_FIELD = /(?<![\w$])ref\??\s*:(?!:)|["'`]ref["'`]|\.ref\b(?!\s*=[^=])|[?&]ref=|\bclient_reference_id\b|\b(?:keptRef|keepRef|refOf|linkRef|getRef)\b/;
// Where people sign up: a route or form by its name, or code that posts to one.
const SIGNUP_PATH = /(^|[/._-])(sign-?up|signups?|register|waitlist|join(form)?|subscribe|leads?|onboard(ing)?|get-?started|early-?access)([/._-]|\.|$)/i;
const SIGNUP_POST = /fetch\(\s*["'`][^"'`]*\/(sign-?up|register|waitlist|join|subscribe|leads?)\b|action=\{?\s*["'`][^"'`]*\/(sign-?up|register|waitlist|join|subscribe)\b/i;

export const readCountCode = (files: CodeFile[]): CountCode => {
  const code = files.filter((f) => countFileWanted(f.path));
  // Pageviews: a filter on what analytics send decides; without one, the analytics see the full URL.
  const filters = code.filter((f) => FILTER.test(f.text) || (/analytics|privacy|tracking/i.test(f.path) && STRIPS.some((r) => r.test(f.text))));
  const stripping = filters.find((f) => STRIPS.some((r) => r.test(f.text)) && !REF_FIELD.test(f.text));
  const anyAnalytics = code.find((f) => ANALYTICS.test(f.text));
  const pageviews: CountCode["pageviews"] = stripping
    ? { state: "strips", where: stripping.path }
    : filters[0] || anyAnalytics
      ? { state: "keeps", where: (filters[0] ?? anyAnalytics)?.path ?? null }
      : { state: "none", where: null };
  // Sign-ups: any sign-up file that carries the ref counts; else the first one found misses it.
  const signups = code.filter((f) => SIGNUP_PATH.test(f.path) || SIGNUP_POST.test(f.text));
  const recording = signups.find((f) => REF_FIELD.test(f.text));
  const signup: CountCode["signup"] = recording ? { state: "records", where: recording.path } : signups.length ? { state: "misses", where: signups.sort((a, b) => routeFirst(a.path) - routeFirst(b.path))[0]?.path ?? null } : { state: "none", where: null };
  return { pageviews, signup };
};
// The sign-up itself before a lead or a newsletter, and a server route (where the record is made) before
// the form that posts to it.
const routeFirst = (p: string): number => (/sign-?up|register|waitlist|join/i.test(p) ? 0 : 2) + (/(^|\/)(api|routes?|server|actions?)\//i.test(p) ? 0 : 1);

// Did a load with ?ref= keep it to the page it ended on? A redirect that drops the query loses every ref.
export const pageKeepsRef = (p: PageLoad): boolean => {
  if (!p.finalUrl) return false;
  try {
    return new URL(p.finalUrl).searchParams.get("ref") === TEST_REF;
  } catch {
    return false;
  }
};

const host = (u: string): string => {
  try {
    return new URL(u).host;
  } catch {
    return u;
  }
};

// The pull request that fixes it, in the words the code-change run is given (src/canvas/changes.ts).
// Shaped on Strelva's PR 680: keep one short id, nothing else of the query, nothing about the person.
export const countFix = (c: CountCode, redirectDrops: boolean): CountFix => {
  const steps = [
    redirectDrops ? "The site's redirect drops the query string, so ?ref= never reaches the page: keep the query on that redirect." : "",
    c.pageviews.state === "strips"
      ? `The analytics filter in ${c.pageviews.where} rebuilds each pageview without its query. Keep one thing from the query: a short ref (?ref=, lowercase letters, digits and dashes, at most 60 characters), and still drop everything else.`
      : "",
    c.signup.state !== "records"
      ? `Remember the first valid ref a visit arrives with (sessionStorage, for the tab), send it with the sign-up${c.signup.where ? ` (${c.signup.where})` : ""}, validate it the same way on the server, and add it to the sign-up record as "From link: <ref>".`
      : "",
    "Put the ref rule in one small helper with a test. Never keep anything about the person: the ref names the link, not who clicked it.",
  ].filter(Boolean);
  return {
    title: "Keep the link's ref on pageviews and sign-ups",
    change: steps.join(" "),
    why: "Every link Tract hands out carries ?ref=<copy id>. Without this, no visit or sign-up can be traced to the post that brought it, so no channel can be counted.",
  };
};

// The check, from the code and the page load (null when there's no site to open yet).
// Where in the code each problem is, for the check's detail: "src/lib/analytics-privacy.ts drops the
// query; src/app/api/waitlist/route.ts never records the ref."
export const countWhere = (c: CountCode): string =>
  [c.pageviews.state === "strips" ? `${c.pageviews.where} drops the query` : "", c.signup.state === "misses" ? `${c.signup.where} never records the ref` : ""].filter(Boolean).join("; ");

export const countVerdict = (c: CountCode, page: PageLoad | null): CountVerdict => {
  const out = (level: CountVerdict["level"], line: string, fix: CountFix | null): CountVerdict => ({ ok: level === "pass", level, line, code: c, page, fix });
  const loaded = page !== null && !page.error && page.status !== null && page.status < 400;
  const redirectDrops = loaded && page !== null && !pageKeepsRef(page);
  const problems = [redirectDrops ? "the site's redirect drops ?ref=" : "", c.pageviews.state === "strips" ? "the analytics drop ?ref= from pageviews" : "", c.signup.state === "misses" ? "sign-ups don't say which link brought them" : ""].filter(Boolean);
  if (problems.length) return out("fail", `Can't count yet: ${problems.join(", and ")}.`, countFix(c, redirectDrops));
  if (page === null) return out("warn", "No site to open yet: give the product its address (a fact proved by its URL) so Tract can follow a test link.", null);
  if (!loaded) return out("warn", `Couldn't open ${host(page.url)} with a test link${page?.error ? `: ${page.error}` : page?.status ? ` (it answered ${page.status})` : ""}.`, null);
  if (c.pageviews.state === "none" && c.signup.state === "none") return out("warn", `${host(page.url)} keeps ?ref=, but Tract found no analytics or sign-up in the code to count it.`, null);
  if (c.pageviews.state === "none") return out("warn", `${host(page.url)} keeps ?ref=, but no analytics in the code count the visits.`, null);
  if (c.signup.state === "none") return out("pass", `Counts visits by link: ${host(page.url)} keeps ?ref= on pageviews. No sign-up in the code to tag.`, null);
  return out("pass", `Counts: a visit by a tagged link keeps its ref on ${host(page.url)}, and a sign-up says which link brought it.`, null);
};
