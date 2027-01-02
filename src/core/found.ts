// A project found on the person's computer, read as the business it could be (docs/adr/0062): what it is,
// what's already there between a stranger and money, and the one thing that isn't. Everything here is read
// from files somebody named in ../truth/found.ts, and each thing says which file it came from. A file can
// show that something is set up; it can't show that anybody came or paid, so nothing here says so. Pure.

import { uses, type Uses } from "./brands.ts";
import { daysFrom, fullDay } from "./dates.ts";
import { modelOf, type BusinessFacts, type Model } from "./operating.ts";

// What it takes to sell it, in the order a buyer meets it, and what else is worth knowing.
export const ROAD = ["live", "price", "pays", "counted"] as const;
export type Stop = (typeof ROAD)[number];
export type SignIs = Stop | "accounts" | "email";
export interface Sign {
  is: SignIs;
  // "pantry.app", "$9/month", "Stripe".
  what: string;
  // The file that says so.
  from: string;
  // Only set up, as far as a file can say: it's on a host, and where isn't written.
  setUp?: boolean;
  // What it's hosted on, when its address is known too.
  on?: string;
}
export const STOP_WORD: Record<Stop, string> = { live: "Online", price: "Has a price", pays: "Takes payment", counted: "Counts visits" };
export const SIGN_WORD: Record<SignIs, string> = { ...STOP_WORD, accounts: "Keeps people", email: "Sends email" };

export const SORTS = ["web", "phone", "extension", "tool", "code", "files"] as const;
export type Sort = (typeof SORTS)[number];
export const SORT_WORD: Record<Sort, string> = { web: "Website", phone: "Phone app", extension: "Browser extension", tool: "Command-line tool", code: "Code", files: "Files" };

export interface History {
  first: string;
  last: string;
  // Days it was worked on, and changes made.
  days: number;
  changes: number;
  // Changes in each of the last twelve weeks, the oldest first.
  weeks: number[];
  // Everyone in it is somebody else: a copy of another person's project.
  theirs: boolean;
}
// What was read from one folder, before anything is made of it.
export interface Folder {
  dir: string;
  name: string;
  // The day a file in it last moved. Looking at it moves some, so what was kept in git is believed first.
  day: string;
  tract: boolean;
  // Every file that was there and read, by its path from the folder.
  files: Record<string, string>;
  // What's at the top of the folder, by name.
  top: string[];
  says: { name: string | null; promise: string | null; price?: string; offer?: string; from: { name: string | null; promise: string | null; offer?: string } };
  remote: string | null;
  history: Omit<History, "theirs"> | null;
  // Everyone who changed it, by address and by name, and which of those are this computer's own.
  people: string[];
  mine: string[];
}
export interface Found {
  id: string;
  dir: string;
  // Other folders that are the same business.
  also: string[];
  name: string;
  sort: Sort;
  promise: string;
  promiseFrom: string;
  who: string;
  offer: string;
  day: string;
  tract: boolean;
  signs: Sign[];
  history: History | null;
  missing: Missing;
}
export interface Missing {
  is: Stop | "none";
  // What's between it and money, in a line.
  says: string;
  // What would move it on.
  next: string;
  part: "offer" | "price" | "money";
}

// ---- reading the files

type Named = [string, RegExp];
// By the name of the package that does it, whatever language it's in.
const PAYS: Named[] = [["Stripe", /(^|[/@_-])stripe([/@_-]|$)/], ["Lemon Squeezy", /lemon-?_?squeezy/], ["Paddle", /(^|@)paddle([/_-]|$)/], ["Polar", /(^|@)polar([-_]sh|[-_]sdk)/], ["PayPal", /paypal/], ["RevenueCat", /revenuecat|react-native-purchases|purchases[-_](capacitor|flutter|ios|hybrid)/], ["Square", /^square(up)?$|^react-square/], ["Shopify", /@?shopify/], ["Dodo Payments", /dodo-?payments/], ["Creem", /^creem/], ["Razorpay", /razorpay/], ["Mollie", /mollie/], ["Braintree", /braintree/], ["in-app purchases", /^(expo-in-app-purchases|expo-iap|react-native-iap|in_app_purchase)$/]];
const ACCOUNTS: Named[] = [["Clerk", /@?clerk([/_-]|$)/], ["Supabase", /supabase/], ["Firebase", /firebase/], ["Better Auth", /^better-auth$/], ["Auth.js", /^(next-auth|@auth\/.*)$/], ["Auth0", /auth0/], ["WorkOS", /workos/], ["Convex", /^convex$/], ["Lucia", /^lucia$/], ["Devise", /^devise$/], ["a database", /^(@prisma\/client|prisma|drizzle-orm|mongoose|mongodb|pg|postgres|mysql2|better-sqlite3|@libsql\/client|@neondatabase\/serverless|@planetscale\/database|sqlalchemy|sqlmodel|psycopg2?(-binary)?|django|typeorm|sequelize|sqlx|diesel|activerecord)$/]];
const COUNTS: Named[] = [["PostHog", /posthog/], ["Vercel Analytics", /^@vercel\/analytics$/], ["Plausible", /plausible/], ["Mixpanel", /mixpanel/], ["Amplitude", /amplitude/], ["Umami", /umami/], ["Google Analytics", /^(react-ga4?|@next\/third-parties|firebase-analytics|ga-4-react)$/], ["Segment", /^@segment\//], ["Fathom", /^fathom-client$/]];
const EMAILS: Named[] = [["Resend", /^resend$/], ["Postmark", /postmark/], ["SendGrid", /sendgrid/], ["Loops", /^loops$/], ["Mailgun", /mailgun/], ["Nodemailer", /^nodemailer$/], ["Brevo", /brevo/]];
// The same things, where a page uses one without a package.
const PAYS_ON: Named[] = [["Stripe", /\b(buy|checkout|js)\.stripe\.com/], ["Gumroad", /\bgumroad\.com\/(l\/|js|\w)/], ["Lemon Squeezy", /\blemonsqueezy\.com\/(buy|checkout|js)/], ["Paddle", /\bcdn\.paddle\.com/], ["PayPal", /\bpaypal\.(com|me)\//], ["Ko-fi", /\bko-fi\.com\//], ["Buy Me a Coffee", /\bbuymeacoffee\.com\//], ["Polar", /\b(buy\.)?polar\.sh\//], ["Whop", /\bwhop\.com\/(checkout|\w)/]];
const COUNTS_ON: Named[] = [["Google Analytics", /googletagmanager\.com|google-analytics\.com|\bgtag\(/], ["Plausible", /plausible\.io\/js/], ["PostHog", /posthog\.(com|init)/], ["Umami", /umami\.(is|js)|data-website-id/], ["Fathom", /usefathom\.com/], ["Cloudflare", /static\.cloudflareinsights\.com/], ["Clicky", /static\.getclicky\.com/], ["GoatCounter", /goatcounter/], ["Simple Analytics", /simpleanalyticscdn/]];
const HOSTS: [string, RegExp][] = [["Vercel", /(^|\/)(\.vercel\/project\.json|vercel\.json)$/], ["Netlify", /(^|\/)(netlify\.toml|\.netlify\/state\.json)$/], ["Cloudflare", /(^|\/)wrangler\.(toml|jsonc?)$/], ["Fly", /(^|\/)fly\.toml$/], ["Render", /(^|\/)render\.ya?ml$/], ["Railway", /(^|\/)railway\.(json|toml)$/], ["Firebase", /(^|\/)firebase\.json$/], ["Google App Engine", /(^|\/)app\.ya?ml$/], ["Heroku", /(^|\/)Procfile$/]];
const WEB = /^(next|vite|react|react-dom|vue|nuxt|svelte|@sveltejs\/kit|astro|@remix-run\/.*|react-router|gatsby|@angular\/core|solid-js|@tanstack\/(react-)?start|express|hono|fastify|flask|django|fastapi|streamlit|gradio|rails|sinatra|laravel\/framework|gin-gonic\/gin|@11ty\/eleventy)$/;
const PHONE = /^(expo|react-native|@capacitor\/core|flutter)$/;

const fileOf = (path: string) => path.split("/").at(-1) ?? path;
const parsed = (text: string): Record<string, unknown> => {
  try {
    const v: unknown = JSON.parse(text);
    return typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};
  } catch {
    return {}; // not finished, or not JSON: nothing to read from it
  }
};
const keysOf = (v: unknown): string[] => (typeof v === "object" && v !== null ? Object.keys(v) : []);
// The names of what it's built with, from whichever file its language keeps them in.
export const packagesIn = (path: string, text: string): string[] => {
  const f = fileOf(path);
  if (f === "package.json" || f === "composer.json") {
    const p = parsed(text);
    return ["dependencies", "devDependencies", "peerDependencies", "require"].flatMap((k) => keysOf(p[k])).map((s) => s.toLowerCase());
  }
  if (f === "requirements.txt") return text.split("\n").flatMap((l) => /^\s*([A-Za-z0-9][\w.-]*)/.exec(l)?.[1]?.toLowerCase() ?? []);
  if (f === "pyproject.toml") return [...text.matchAll(/^\s*"([A-Za-z0-9][\w.-]*)[^"]*",?\s*$|^([A-Za-z0-9][\w.-]*)\s*=\s*["{]|[[,]\s*"([A-Za-z0-9][\w.-]*)/gm)].flatMap((m) => (m[1] ?? m[2] ?? m[3] ?? "").toLowerCase() || []);
  if (f === "Gemfile") return [...text.matchAll(/^\s*gem\s+["']([^"']+)/gm)].map((m) => (m[1] ?? "").toLowerCase());
  if (f === "go.mod") return [...text.matchAll(/^\s*(?:require\s+)?github\.com\/(\S+)/gm)].map((m) => (m[1] ?? "").toLowerCase());
  if (f === "Cargo.toml" || f === "pubspec.yaml") return [...text.matchAll(/^\s*([a-z][\w-]*)\s*[:=]/gim)].map((m) => (m[1] ?? "").toLowerCase());
  return [];
};
const isPage = (path: string) => /\.(html?|tsx|jsx|vue|svelte|astro|js|ts|mdx?)$/i.test(path) && !/(^|\/)(package\.json|.*\.config\.\w+)$/.test(path);

// The words on a page, without what makes it one.
const wordsOn = (text: string): string => text.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/\{["'`]\s*["'`]\}/g, " ").replace(/<\/?[a-zA-Z][^<>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
const PER = String.raw`(?:\/|per|a|an|every)\s*(month|mo|year|yr|week|seat|user)\b`;
const PRICED = new RegExp(String.raw`([$€£])\s?(\d[\d,]*(?:\.\d{1,2})?)\s*${PER}`, "i");
// "$19" alone is a price only on a page that's about prices: anywhere else it could be anything.
const ALONE = /([$€£])\s?([1-9]\d{0,4}(?:\.\d{2})?)(?![\d{}]|\s*(?:off|back|k\b|m\b|million|billion))/i;
const UNIT: Record<string, string> = { mo: "month", yr: "year" };
export const priceOn = (path: string, text: string): string | null => {
  const words = wordsOn(text);
  // Of several, the least: what somebody could start for. A big one is an example, or what someone earns.
  const m = [...words.matchAll(new RegExp(PRICED.source, "gi"))].map((x) => ({ x, n: Number((x[2] ?? "").replace(/,/g, "")) })).filter(({ x, n }) => n > 0 && n <= 1500 && !/\b(average|typical\w*|instead of|sav(e|es|ing|ings)|worth|earn\w*|revenue|up to|cost of)\b[^.]{0,30}$/i.test(words.slice(Math.max(0, x.index - 50), x.index))).sort((a, b) => a.n - b.n)[0]?.x;
  if (m) return `${m[1] ?? "$"}${m[2] ?? ""}/${((u) => UNIT[u] ?? u)((m[3] ?? "").toLowerCase())}`;
  if (!/pric(e|ing)|plans?\b|checkout/i.test(fileOf(path)) && !/\/pricing\//i.test(path)) return null;
  const one = ALONE.exec(words);
  return one ? `${one[1] ?? "$"}${one[2] ?? ""}` : null;
};

const NOT_ITS_OWN = /(^|\.)(localhost|huggingface\.co|youtube\.com|youtu\.be|discord\.(gg|com)|twitter\.com|x\.com|linkedin\.com|notion\.(so|site)|google\.com|apple\.com|opensource\.org|readthedocs\.io|pypi\.org|docker\.com|anthropic\.com|openai\.com|supabase\.(com|co)|example\.(com|org)|github\.com|githubusercontent\.com|gitlab\.com|npmjs\.com|w3\.org|schema\.org|schemastore\.org|vercel\.com|netlify\.com|nextjs\.org|vite(js)?\.dev|react\.dev|lovable\.dev|v0\.(dev|app)|bolt\.new|replit\.com|googleapis\.com|gstatic\.com|astro\.build|tailwindcss\.com|sitemaps\.org|yoursite\.com|your-?domain\.com|yourdomain\.\w+|mysite\.com|domain\.com|acme\.com|shields\.io|cloudflare\.com)$|^(\d+\.){3}\d+$|^your|\.local$|\$|\{/i;
const hostOf = (url: string): string | null => {
  const h = /^https?:\/\/([^/"'\s`<>)]+)/i.exec(url)?.[1]?.replace(/:\d+$/, "").replace(/^www\./i, "").toLowerCase();
  return h && h.includes(".") && !NOT_ITS_OWN.test(h) ? h : null;
};
// Where each kind of file says its own address. A link to somebody else's site is never taken for it.
const addressIn = (path: string, text: string): string | null => {
  const f = fileOf(path);
  const first = (...rs: RegExp[]): string | null => {
    for (const r of rs) for (const m of text.matchAll(new RegExp(r.source, r.flags.includes("g") ? r.flags : `${r.flags}g`))) { const h = hostOf(/^https?:/i.test(m[1] ?? "") ? (m[1] ?? "") : `https://${m[1] ?? ""}`); if (h) return h; }
    return null;
  };
  if (f === "CNAME") return first(/^\s*([\w.-]+\.\w+)\s*$/m);
  if (f === "package.json") return ((h) => (typeof h === "string" ? hostOf(h) : null))(parsed(text).homepage);
  if (/^wrangler\./.test(f)) return first(/pattern"?\s*[=:]\s*"([\w.-]+\.\w+)/, /route"?\s*[=:]\s*"(?:https?:\/\/)?([\w.-]+\.\w+)/, /routes"?\s*[=:]\s*\[\s*"([\w.-]+\.\w+)/);
  if (f === "robots.txt") return first(/^\s*sitemap:\s*(https?:\S+)/im);
  if (f === "sitemap.xml") return first(/<loc>\s*(https?:[^<\s]+)/i);
  if (/^README/i.test(f)) return first(/\b(?:live|website|production|deployed|hosted)\b[^\n]{0,24}?(https?:\/\/[^\s)>\]"']+)/i, /\b(?:live|website|production|deployed|hosted|source)\b[^\n]{0,24}?\b(www\.[\w-]+(?:\.[\w-]+)+)/i);
  return first(/<link[^>]+rel=["']canonical["'][^>]+href=["'](https?:[^"']+)/i, /<meta[^>]+property=["']og:url["'][^>]+content=["'](https?:[^"']+)/i, /metadataBase\s*:\s*new URL\(\s*["'`](https?:[^"'`]+)/, /\b(?:siteUrl|SITE_URL|baseUrl|BASE_URL|APP_URL|canonical|site)\b["']?\s*[:=]\s*(?:process\.env\.\w+\s*(?:\?\?|\|\|)\s*)?["'`](https?:[^"'`]+)/, /(?:\?\?|\|\|)\s*["'`](https?:[^"'`]+)/);
};

const letters = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, "");
// What a page says it's called and what it says it does, where a person wrote them.
const plain = (s: string): string => s.replace(/&amp;/g, "&").replace(/&#0?39;|&rsquo;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&mdash;/g, "—").replace(/\s+/g, " ").trim();
const headOf = (files: Record<string, string>, res: RegExp[]): { text: string; from: string }[] =>
  Object.entries(files).filter(([p]) => /(^|\/)(index\.html|layout\.\w+|_app\.\w+|_document\.\w+|site\.\w+|config\.\w+|Layout\.\w+|__root\.\w+|index\.astro|page\.\w+)$/.test(p) && !/pricing/i.test(p)).flatMap(([from, text]) => res.filter((r) => r.source.startsWith("<") || /metadata|siteConfig|site_?config|\bhead\s*[:(]|\bseo\b/i.test(text)).flatMap((r) => ((m) => (m ? [{ text: plain(m), from }] : []))(r.exec(text)?.[1])));
const TITLES = [/<title>([^<{]{2,160})<\/title>/i, /\bsiteName\s*:\s*["'`]([^"'`$]{2,80})["'`]/, /\bapplicationName\s*:\s*["'`]([^"'`$]{2,80})["'`]/, /\btitle\s*:\s*["'`]([^"'`$]{2,160})["'`]/, /\bdefault\s*:\s*["'`]([^"'`$]{2,160})["'`]/];
const PITCH = [/<meta[^>]+name=["']description["'][^>]+content="([^"]{20,300})"/i, /<meta[^>]+name=["']description["'][^>]+content='([^']{20,300})'/i, /<meta[^>]+content="([^"]{20,300})"[^>]+name=["']description["']/i, ...[`"([^"$]{20,300})"`, `'([^'$]{20,300})'`, "`([^`$]{20,300})`"].map((q) => new RegExp(String.raw`(?:metadata|siteConfig|site)\b[^;]{0,600}?\bdescription\s*:\s*${q}`, "i"))];
const MADE_UP = /generated by|create next app|lovable|vite \+|web site created using|v0 app|bolt\.new|starter|boilerplate/i;
// "Pantry is a list that…", "Pantry helps you…".
const CALLED = /^((?!(?:This|It|The|A|An|Our|We|Here|There|What|That)\b)[A-Z][\w.'-]*(?: [A-Z][\w'-]*){0,2}) (?:is|are|helps?|lets?|turns?|makes?|gives?|keeps?|finds?|tells?|shows?)\b/;
const shortName = (s: string): string => (s.split(/\s+[|—–·•-]\s+|:\s+/)[0] ?? s).replace(/^[^\p{L}\p{N}]+/u, "").trim();

// A folder that holds several businesses' sites says nothing about itself by any one of them: only what's
// at its top, and in a folder named for it, is its own.
const itsOwn = (f: Folder): Record<string, string> => {
  const by = new Map<string, Set<string>>();
  for (const [p, text] of Object.entries(f.files)) {
    const host = p.includes("/") && !/^README/i.test(fileOf(p)) ? addressIn(p, text) : null;
    const top = p.split("/")[0] ?? "";
    if (host && top !== "src" && top !== "app" && top !== "public") by.set(host.split(".").slice(-2).join("."), (by.get(host.split(".").slice(-2).join(".")) ?? new Set<string>()).add(top));
  }
  const tops = new Set([...by.values()].flatMap((s) => [...s]));
  if (by.size < 2 || tops.size < 2) return f.files;
  const mine = letters(f.name);
  return Object.fromEntries(Object.entries(f.files).filter(([p]) => ((top) => !p.includes("/") || /^(src|app|public|web|site|website|apps|packages|\.vercel)$/.test(top) || letters(top).includes(mine) || mine.includes(letters(top)))(p.split("/")[0] ?? "")));
};

// Pages before settings, settings before the README: nearest what a visitor sees wins.
const signsIn = (files: Record<string, string>): Sign[] => {
  const out: Sign[] = [];
  const add = (s: Sign): void => {
    if (!out.some((x) => x.is === s.is)) out.push(s);
  };
  const all = Object.entries(files);
  const packages = all.flatMap(([from, text]) => packagesIn(from, text).map((p) => ({ from, p })));
  const pages = all.filter(([f]) => isPage(f) && !/^README/i.test(fileOf(f)));
  const by = (is: SignIs, named: Named[], on: Named[] = []) => {
    for (const [what, re] of named) { const hit = packages.find((x) => re.test(x.p)); if (hit) return add({ is, what, from: hit.from }); }
    for (const [what, re] of on) { const hit = pages.find(([, text]) => re.test(text)); if (hit) return add({ is, what, from: hit[0] }); }
  };
  for (const [from, text] of [...all.filter(([f]) => !/^README/i.test(fileOf(f))), ...all.filter(([f]) => /^README/i.test(fileOf(f)))]) {
    const host = addressIn(from, text);
    if (host) { add({ is: "live", what: host, from }); break; }
  }
  for (const [what, re] of HOSTS) { const hit = all.find(([f]) => re.test(f)); if (!hit) continue;
    const at = sign(out, "live");
    if (at && !at.setUp) at.on ??= what;
    else add({ is: "live", what, from: hit[0], setUp: true });
  }
  const tool = all.find(([f, text]) => fileOf(f) === "package.json" && ((p) => p.bin !== undefined && p.private !== true && typeof p.name === "string")(parsed(text)));
  if (tool) add({ is: "live", what: "npm", from: tool[0], setUp: true });
  for (const [from, text] of [...pages.filter(([f]) => /pric(e|ing)|plans?\b/i.test(f)), ...pages]) { const price = priceOn(from, text); if (price) { add({ is: "price", what: price, from }); break; } }
  by("pays", PAYS, PAYS_ON);
  by("counted", COUNTS, COUNTS_ON);
  by("accounts", ACCOUNTS);
  by("email", EMAILS);
  return out;
};

const sortOf = (f: Folder): Sort => {
  const all = Object.entries(f.files);
  const packages = new Set(all.flatMap(([p, t]) => packagesIn(p, t)));
  const has = (re: RegExp) => [...packages].some((p) => re.test(p));
  if (all.some(([p, t]) => fileOf(p) === "manifest.json" && "manifest_version" in parsed(t))) return "extension";
  if (has(PHONE) || f.top.some((n) => /\.(xcodeproj|xcworkspace)$/.test(n)) || "pubspec.yaml" in f.files) return "phone";
  const bin = all.some(([p, t]) => p === "package.json" && parsed(t).bin !== undefined);
  if (bin) return "tool";
  if (has(WEB) || all.some(([p]) => /(^|\/)index\.html$/.test(p))) return "web";
  return packages.size || all.some(([p]) => /(package\.json|pyproject\.toml|requirements\.txt|Gemfile|go\.mod|Cargo\.toml|composer\.json)$/.test(p)) || f.top.some((n) => /\.(py|rb|go|rs|swift|c|cpp|ino|js|ts)$/.test(n)) ? "code" : "files";
};

// Who it says it's for: "for small bakeries", "helps landlords collect rent".
const PEOPLE = String.raw`(?:teams?|people|owners?|founders?|developers?|engineers?|designers?|freelancers?|agencies|creators?|writers?|teachers?|students?|parents?|famil(?:y|ies)|landlords?|tenants?|shops?|stores?|restaurants?|cafes?|bakeries|bakers?|gyms?|coaches|trainers?|runners?|cyclists?|nurses?|doctors?|clinics?|therapists?|lawyers?|accountants?|contractors?|plumbers?|electricians?|builders?|farmers?|gardeners?|musicians?|artists?|photographers?|gamers?|players?|churches|nonprofits?|schools?|sellers?|marketers?|recruiters?|managers?|companies|businesses|startups?|homeowners?|drivers?|travell?ers?|cooks?|researchers?|podcasters?|streamers?|makers?|hosts?|clubs?|households?|beginners|kids|renters?|vets?|dentists?|salons?|barbers?|consultants?|analysts?|operators?|organi[sz]ers?)`;
// Said the other way round: "labels home bakers can print", "a rota that small cafes fill in".
const DOES = String.raw`(?:can|could|use|uses|need|needs|want|love|trust|rely|fill|open|print|send|run|keep|share|book|pay|plan|track|write|make|read|check)`;
const LOOSE = /^(?:(?:every|each|any|other|many|most|these|those|some|more|all|own|two|our|other) |\w+ing )/i;
const WHO = [new RegExp(String.raw`\bfor ((?:(?!the\b|a\b|an\b|your\b|when\b|all\b)[\w'-]+,? ){0,3}?${PEOPLE}\b(?: who [^.,;]{3,40})?)`, "i"), new RegExp(String.raw`\b(?:helps?|lets?|gives?) ((?:(?!the\b|a\b|an\b|your\b|all\b)[\w'-]+ ){0,2}?${PEOPLE}\b)`, "i"), new RegExp(String.raw`\b(?:that|which|where) ((?!the\b|a\b|an\b|your\b|all\b)(?:[\w'-]+ ){0,2}?${PEOPLE}) ${DOES}\b`, "i"), new RegExp(String.raw`\b((?:(?:home|small|new|busy|local|independent|solo|indie|young|first-time|remote|freelance|hobby|amateur|professional) )?${PEOPLE}) ${DOES}\b`, "i")];
export const whoIn = (text: string): string => {
  for (const re of WHO) { const w = re.exec(text)?.[1]?.trim(); if (w && !LOOSE.test(w) && !/^(people|companies|businesses|players|builders|teams)$/i.test(w)) return w.charAt(0).toUpperCase() + w.slice(1); }
  return "";
};

// ---- what's missing

const sign = (signs: Sign[], is: SignIs) => signs.find((s) => s.is === is);
// How many of the stops on the way to money are there.
export const roadOf = (signs: Sign[]): number => ROAD.filter((r) => sign(signs, r)).length;
export const missingFrom = (signs: Sign[], sort: Sort): Missing => {
  if (sort === "files" && !signs.length) return { is: "live", says: "Files, with no app or site found in them.", next: "Make the part somebody would use", part: "offer" };
  const [live, price, pays, counted] = ROAD.map((r) => sign(signs, r));
  const has = pays ? `${pays.what === "in-app purchases" ? "In-app purchases are" : `${pays.what} is`} in it` : price ? `It says ${price.what}` : "";
  if (!live) return { is: "live", says: sort === "phone" ? (has ? `${has}, and nothing shows it's in a store yet.` : "Nothing shows it's in a store yet.") : has ? `${has}, and nothing shows it's online yet.` : "Nothing shows it's online yet.", next: sort === "tool" ? "Publish it where people can install it" : "Put it where people can open it", part: "offer" };
  const where = live.what === "npm" ? "It's set up to be installed" : live.setUp ? `It's set up on ${live.what}` : `It's at ${live.what}`;
  if (!price && !pays) return { is: "price", says: `${where}, with nothing to buy.`, next: "Decide what someone would pay for", part: "price" };
  if (!pays) return { is: "pays", says: `It says ${price?.what ?? "a price"}, with no way to pay it.`, next: "Add a way to pay", part: "money" };
  if (!price) return { is: "price", says: `${has}, and no price could be found.`, next: "Write the price where buyers see it", part: "price" };
  if (!counted) return { is: "counted", says: "People could pay, and nothing counts who comes.", next: "Count who comes", part: "offer" };
  return { is: "none", says: "Everything to sell it is there. Who has come and paid isn't known here yet.", next: "Find the first people to show it to", part: "offer" };
};

// ---- from folders to businesses

// Folders made for one thing are named for it: pantry-web and pantry-api.
const SIDE = /[-_. ](web|website|site|app|api|server|backend|back-end|frontend|front-end|landing|landing-page|www|mobile|ios|android|client|marketing|cli|extension|worker|functions)$/i;
const TOO_PLAIN = /^(my|the|new|test|demo|next|react|main|first|hello|todo|sample|example|starter|web|site|app|old|cool|simple|basic|final|project)$/i;
export const stemOf = (name: string): string | null => {
  const s = name.replace(SIDE, "").toLowerCase();
  return s.length >= 3 && !TOO_PLAIN.test(s) ? s : null;
};
const idOf = (dir: string, name: string): string => `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "project"}-${[...dir].reduce((h, c) => (h * 33 + c.charCodeAt(0)) >>> 0, 5381).toString(36)}`;
const PLAIN_NAME = (dirName: string): string => ((w) => w.charAt(0).toUpperCase() + w.slice(1))(dirName.replace(/[-_]+/g, " ").trim());

// Reading the words of fifty projects takes a second or more, and every screen asks. A folder that hasn't
// moved is the same object (../truth/found.ts), so what it shows is worked out once.
const judged = new WeakMap<Folder, { me: string; found: Found }>();
const foundIn = (all: Folder, me: Set<string>): Found => {
  const who = [...me].sort().join();
  const had = judged.get(all);
  // Nobody changes one in place: joining two makes a third.
  if (had?.me === who) return had.found;
  const found = judge(all, me);
  judged.set(all, { me: who, found });
  return found;
};
const judge = (all: Folder, me: Set<string>): Found => {
  const f = { ...all, files: itsOwn(all) };
  const signs = signsIn(f.files);
  if (f.says.price && !sign(signs, "price")) signs.push({ is: "price", what: f.says.price.replace(/\s*(?:\/\s*|\s(?:a|an|per)\s+)/i, "/"), from: f.says.from.offer ?? "README" });
  const sort = sortOf(f);
  const readme = Object.entries(f.files).find(([p]) => /^README/i.test(p))?.[1] ?? "";
  // What its own page tells a visitor is nearer a promise than what its README tells a developer.
  const pitch = headOf(f.files, PITCH).find((x) => !MADE_UP.test(x.text));
  const promise = pitch?.text ?? f.says.promise ?? "";
  const host = sign(signs, "live");
  const stem = host && !host.setUp ? letters(host.what.split(".").slice(-2)[0] ?? "") : "";
  const titles = headOf(f.files, TITLES).map((x) => shortName(x.text)).filter((t) => t.length <= 40 && !MADE_UP.test(t));
  // The name on its own site, when the site's address says the same.
  const onSite = stem ? titles.find((t) => letters(t) === stem) : undefined;
  const first = shortName(plain(f.says.name ?? ""));
  // A whole headline isn't a name: what the promise calls it is, or the folder.
  const own = first.split(" ").length > 4 ? (CALLED.exec(promise)?.[1] ?? "") : first;
  const theirs = f.people.length >= 3 && me.size > 0 && !f.people.some((p) => me.has(p));
  const history = f.history && { ...f.history, theirs };
  // A name its package was given in small letters is the folder's: "pantry-web" is written Pantry web.
  const name = onSite ?? (own && !/^[a-z0-9]+([-_][a-z0-9]+)*$/.test(own) ? own.slice(0, 60) : PLAIN_NAME(own || f.name));
  return { id: idOf(f.dir, f.name), dir: f.dir, also: [], name, sort, promise, promiseFrom: pitch?.from ?? f.says.from.promise ?? "", who: whoIn(promise) || (promise ? whoIn(readme.slice(0, 1500)) : ""), offer: f.says.offer ?? "", day: f.history?.last ?? f.day, tract: f.tract, signs, history, missing: missingFrom(signs, sort) };
};

// How likely it is to be a business, from what's there and how lately anybody cared. Never shown as a
// number: it only says which to open first.
export const worthOf = (f: Found, today: string): number => {
  const idle = daysFrom(f.day, today);
  const sell: Record<SignIs, number> = { live: 22, price: 18, pays: 26, counted: 6, accounts: 10, email: 4 };
  const signs = f.signs.reduce((n, s) => n + sell[s.is] * (s.setUp ? 0.7 : 1), 0);
  const recent = idle <= 7 ? 24 : idle <= 30 ? 16 : idle <= 90 ? 6 : idle <= 365 ? 0 : -12;
  return signs + recent + (f.promise ? 10 : 0) + (f.who ? 4 : 0) + Math.min(14, f.history?.days ?? 0) + { web: 6, phone: 6, extension: 6, tool: 2, code: -8, files: -40 }[f.sort] - (f.history?.theirs ? 120 : 0);
};
// Worth opening without being asked to: enough is there to draw, and it's theirs.
export const LIKELY = 24;
export const isLikely = (f: Found, today: string): boolean => worthOf(f, today) >= LIKELY;

const joined = (fs: Found[], folders: Map<string, Folder>, today: string): Found => {
  const [main, ...rest] = [...fs].sort((a, b) => worthOf(b, today) - worthOf(a, today)) as [Found, ...Found[]];
  if (!rest.length) return main;
  const signs = [...main.signs];
  for (const r of rest) for (const s of r.signs) {
    const had = signs.findIndex((x) => x.is === s.is);
    const from = `${folders.get(r.dir)?.name ?? r.name}/${s.from}`;
    if (had < 0) signs.push({ ...s, from });
    else if (signs[had]?.setUp && !s.setUp) signs[had] = { ...s, from, ...(s.on ? {} : { on: signs[had].what }) };
  }
  const day = fs.map((f) => f.day).sort().at(-1) ?? main.day;
  const stem = stemOf(folders.get(main.dir)?.name ?? "");
  const said = fs.find((f) => f.promise);
  return { ...main, also: rest.flatMap((r) => [r.dir, ...r.also]), name: stem && SIDE.test(main.name) ? PLAIN_NAME(stem) : main.name, promise: main.promise || said?.promise || "", promiseFrom: main.promiseFrom || (said ? `${folders.get(said.dir)?.name ?? said.name}/${said.promiseFrom}` : ""), who: main.who || fs.find((f) => f.who)?.who || "", day, signs, missing: missingFrom(signs, main.sort) };
};
// `taken`: folders that are a business here already. What's beside one of those is part of it.
export const businessesIn = (all: Folder[], taken: string[], today: string): Found[] => {
  const folders = new Map(all.map((f) => [f.dir, f]));
  const up = (dir: string) => dir.slice(0, dir.lastIndexOf("/"));
  const nameAt = (dir: string) => dir.slice(dir.lastIndexOf("/") + 1);
  const low = new Set(taken.map((t) => t.toLowerCase()));
  const keyOf = (f: { dir: string; name: string; remote: string | null }): string => f.remote ?? ((s) => (s ? `${up(f.dir)}/${s}` : f.dir))(SIDE.test(f.name) || all.some((o) => o !== f && up(o.dir) === up(f.dir) && SIDE.test(o.name) && stemOf(o.name) === f.name.toLowerCase()) ? stemOf(f.name) : null);
  const own = new Set(all.filter((f) => low.has(f.dir.toLowerCase())).map(keyOf).concat(taken.flatMap((t) => ((s) => (s ? [`${up(t)}/${s}`] : []))(SIDE.test(nameAt(t)) ? stemOf(nameAt(t)) : null))));
  const groups = Map.groupBy(all.filter((f) => !low.has(f.dir.toLowerCase()) && !own.has(keyOf(f))), keyOf);
  // Whoever turns up in several of these folders is the person here, whatever address they were using.
  const seen = new Map<string, number>();
  for (const f of all) for (const p of f.people) seen.set(p, (seen.get(p) ?? 0) + 1);
  const me = new Set([...all.flatMap((f) => f.mine), ...[...seen].filter(([p, n]) => n >= 3 && !/bot\b|noreply@(github|anthropic)|dependabot|actions@|^(claude|cursor|copilot|codex|devin|replit|lovable|github|root|user)\b|@(cursor|replit|lovable|devin|openai|anthropic)/.test(p)).map(([p]) => p)]);
  const once = [...groups.values()].map((g) => joined(g.map((f) => foundIn(f, me)), folders, today));
  // Two folders at one address are two goes at one business: the one worked on last stands for it.
  const at = Map.groupBy(once, (f) => ((l) => (l && !l.setUp ? l.what : f.id))(sign(f.signs, "live")));
  return [...at.values()].map((g) => joined(g, folders, today)).sort((a, b) => worthOf(b, today) - worthOf(a, today) || (a.day < b.day ? 1 : -1) || a.name.localeCompare(b.name));
};
// One begun lately that nobody has been asked about yet.
const NEW_FOR = 30;
export const isNew = (f: Found, today: string): boolean => f.history !== null && !f.history.theirs && f.sort !== "files" && daysFrom(f.history.first, today) <= NEW_FOR;

// ---- drawn as what it would be here

// What a folder shows about a business, for the model of one that has nothing drawn or counted yet.
export interface Built {
  is: Missing["is"];
  says: string;
  next: string;
  part: Missing["part"];
  pays: string | null;
  // Every tool its files name, and what each does there.
  has: (Uses & { is: SignIs })[];
}
// A price isn't a tool, and neither is an address: where it's hosted is.
export const toolsOf = (signs: Sign[]): (Uses & { is: SignIs })[] =>
  signs.flatMap((s) => {
    const name = s.is === "live" ? (s.setUp ? s.what : (s.on ?? "")) : s.is === "price" ? "" : s.what;
    return name ? [{ is: s.is, ...uses(name.charAt(0).toUpperCase() === name.charAt(0) || name === "npm" ? name : name.replace(/^a /, "").replace(/^./, (c) => c.toUpperCase()), s.is === "live" ? "Hosts it" : SIGN_WORD[s.is], s.from) }] : [];
  });
export const builtFrom = (f: Pick<Found, "signs" | "missing">): Built => ({ is: f.missing.is, says: f.missing.says, next: f.missing.next, part: f.missing.part, pays: sign(f.signs, "pays")?.what ?? null, has: toolsOf(f.signs) });
export const builtOf = (f: Folder): Built | null => (["files", "code"].includes(sortOf(f)) ? null : builtFrom(foundIn(f, new Set())));

export const factsOf = (f: Found, today: string): BusinessFacts => {
  const live = sign(f.signs, "live");
  const price = sign(f.signs, "price")?.what ?? "";
  const who = f.who ? [{ id: "who", who: f.who }] : [];
  return {
    space: f.id, name: f.name, today, unit: "$",
    sells: { promise: f.promise || f.name, offer: f.offer, price, who },
    ways: live ? [{ id: "site", at: null, name: live.setUp ? `Through ${live.what}` : live.what, days: [], from: "" }] : [],
    loops: [], took: [], said: [], tries: [], rules: [], agents: 0, aDay: 0, changes: [],
    built: builtFrom(f),
    path: { today, words: { offer: f.offer, price, promise: f.promise, audiences: who.map((w) => w.who), claims: [] }, cards: [], series: [], results: [], reach: null, fell: [], acting: {}, sets: [], aims: [], assumptions: [], tests: [], sites: live ? 1 : 0 },
  };
};
export const drawnAs = (f: Found, today: string): Model => modelOf(factsOf(f, today));

// What an agent is asked to do about it. It's done on a branch or as a draft: what goes online, costs
// money or reaches anybody stays the person's.
const ASKS: Record<Built["is"], string> = {
  live: "Get it ready for people to open: say what's missing, and set up what a host or a store needs, on a branch. Don't publish it or make an account. Say what's left for me to do.",
  price: "Work out what somebody would pay for. Look at what it does and what the nearest things to it charge, and suggest one price with the reasons. Draft the words and the page for it on a branch. Don't change what people see.",
  pays: "Add a way to pay, in test mode, on a branch. Use what it's built with already. Don't make an account or take real money. Say what's left for me to do.",
  counted: "Count who comes, in a way that needs no cookie banner, on a branch. Say which account it needs, and don't make one.",
  none: "Find the first ten people worth showing it to: who they are, where they already talk about this, and a short draft to each. Don't send or post anything.",
};
const DOES_WHAT: Record<Built["is"], string> = {
  live: "An agent sets up what a host needs, on a branch. Putting it online stays yours.",
  price: "An agent looks at what the nearest things charge and suggests one, with the reasons.",
  pays: "An agent adds it in test mode, on a branch. Nothing takes real money until you say so.",
  counted: "An agent adds it on a branch, and says which account it needs.",
  none: "An agent finds ten and drafts a note to each. You send them.",
};
export const askFor = (b: Pick<Built, "is" | "next">): { ask: string; does: string } => ({ ask: `${b.next}. ${ASKS[b.is]}`, does: DOES_WHAT[b.is] });

// ---- in words

export const agoWords = (day: string, today: string): string => ((n) => (n <= 0 ? "today" : n === 1 ? "yesterday" : n < 14 ? `${n} days ago` : n < 60 ? `${Math.round(n / 7)} weeks ago` : n < 365 ? `${Math.round(n / 30)} months ago` : "over a year ago"))(daysFrom(day, today));
export const historyWords = (h: History | null): string => (h ? `${h.changes.toLocaleString("en-US")} ${h.changes === 1 ? "change" : "changes"} on ${h.days} ${h.days === 1 ? "day" : "days"} since ${fullDay(h.first)}` : "");
export const signWords = (s: Sign): string => (s.is === "live" ? (s.what === "npm" ? "Set up for npm" : s.setUp ? `Set up on ${s.what}` : s.on ? `${s.what}, on ${s.on}` : s.what) : s.what === "a database" ? "A database" : s.what === "in-app purchases" ? "In-app purchases" : s.what);
