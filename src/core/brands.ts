// The outside tools and places a business leans on, known by any way they're written: "Stripe",
// "buy.stripe.com/abc", "r/webdev", "Show HN", "claude-code". One that isn't here isn't guessed at: it
// keeps its name and gets no logo, and so does one whose only logo is its name written out, which nobody can read this small.
// The logos are web/src/logos, one file to an id, kept in the app so
// showing one tells nobody outside what somebody uses. Pure.

interface Brand {
  name: string;
  // Other names for it, in small letters.
  also?: string[];
  hosts?: string[];
  // Its name is an everyday word, so in a sentence it takes more than the word: "paid through Square".
  word?: true;
}
const BRANDS = {
  stripe: { name: "Stripe", hosts: ["stripe.com"] },
  "lemon-squeezy": { name: "Lemon Squeezy", hosts: ["lemonsqueezy.com"] },
  polar: { name: "Polar", hosts: ["polar.sh"], word: true },
  paypal: { name: "PayPal", hosts: ["paypal.com", "paypal.me"] },
  paddle: { name: "Paddle", hosts: ["paddle.com"], word: true },
  revenuecat: { name: "RevenueCat", hosts: ["revenuecat.com"] },
  square: { name: "Square", hosts: ["squareup.com", "square.site"], word: true },
  shopify: { name: "Shopify", hosts: ["shopify.com", "myshopify.com"] },
  "dodo-payments": { name: "Dodo Payments", hosts: ["dodopayments.com"] },
  razorpay: { name: "Razorpay", hosts: ["razorpay.com"] },
  braintree: { name: "Braintree", hosts: ["braintreepayments.com"] },
  gumroad: { name: "Gumroad", hosts: ["gumroad.com"] },
  "ko-fi": { name: "Ko-fi", hosts: ["ko-fi.com"] },
  "buy-me-a-coffee": { name: "Buy Me a Coffee", hosts: ["buymeacoffee.com"] },
  whop: { name: "Whop", hosts: ["whop.com"] },
  patreon: { name: "Patreon", hosts: ["patreon.com"] },
  quickbooks: { name: "QuickBooks", hosts: ["quickbooks.intuit.com"] },
  xero: { name: "Xero", hosts: ["xero.com"] },

  clerk: { name: "Clerk", hosts: ["clerk.com"], word: true },
  supabase: { name: "Supabase", hosts: ["supabase.com", "supabase.co"] },
  firebase: { name: "Firebase", hosts: ["firebase.google.com", "web.app", "firebaseapp.com"] },
  "better-auth": { name: "Better Auth", hosts: ["better-auth.com"] },
  "auth-js": { name: "Auth.js", also: ["nextauth", "next-auth"], hosts: ["authjs.dev"] },
  auth0: { name: "Auth0", hosts: ["auth0.com"] },
  workos: { name: "WorkOS", hosts: ["workos.com"] },
  convex: { name: "Convex", hosts: ["convex.dev"], word: true },
  neon: { name: "Neon", hosts: ["neon.tech", "neon.com"], word: true },
  planetscale: { name: "PlanetScale", hosts: ["planetscale.com"] },
  turso: { name: "Turso", hosts: ["turso.tech"] },

  posthog: { name: "PostHog", hosts: ["posthog.com"] },
  plausible: { name: "Plausible", also: ["plausible analytics"], hosts: ["plausible.io"], word: true },
  mixpanel: { name: "Mixpanel", hosts: ["mixpanel.com"] },
  umami: { name: "Umami", hosts: ["umami.is"], word: true },
  fathom: { name: "Fathom", hosts: ["usefathom.com"], word: true },
  "simple-analytics": { name: "Simple Analytics", hosts: ["simpleanalytics.com", "simpleanalyticscdn.com"] },
  "google-analytics": { name: "Google Analytics", also: ["ga4"], hosts: ["analytics.google.com", "google-analytics.com"] },
  sentry: { name: "Sentry", hosts: ["sentry.io"], word: true },

  resend: { name: "Resend", hosts: ["resend.com"], word: true },
  mailgun: { name: "Mailgun", hosts: ["mailgun.com"] },
  brevo: { name: "Brevo", hosts: ["brevo.com"] },
  mailchimp: { name: "Mailchimp", hosts: ["mailchimp.com"] },
  substack: { name: "Substack", hosts: ["substack.com"] },
  gmail: { name: "Gmail", hosts: ["mail.google.com", "gmail.com"] },
  twilio: { name: "Twilio", hosts: ["twilio.com"] },

  vercel: { name: "Vercel", also: ["vercel analytics"], hosts: ["vercel.com", "vercel.app"] },
  netlify: { name: "Netlify", hosts: ["netlify.com", "netlify.app"] },
  cloudflare: { name: "Cloudflare", also: ["cloudflare workers", "cloudflare pages"], hosts: ["cloudflare.com", "workers.dev", "pages.dev"] },
  fly: { name: "Fly", also: ["fly.io"], hosts: ["fly.io", "fly.dev"], word: true },
  render: { name: "Render", hosts: ["render.com", "onrender.com"], word: true },
  railway: { name: "Railway", hosts: ["railway.app", "railway.com"], word: true },
  "google-cloud": { name: "Google Cloud", also: ["google app engine", "gcp"], hosts: ["cloud.google.com", "appspot.com"] },
  heroku: { name: "Heroku", hosts: ["heroku.com", "herokuapp.com"] },
  npm: { name: "npm", hosts: ["npmjs.com"] },
  docker: { name: "Docker", hosts: ["docker.com"] },
  expo: { name: "Expo", hosts: ["expo.dev"], word: true },
  "app-store": { name: "App Store", also: ["apple app store"], hosts: ["apps.apple.com"] },
  "google-play": { name: "Google Play", also: ["play store"], hosts: ["play.google.com"] },
  chrome: { name: "Chrome", also: ["chrome web store"], hosts: ["chromewebstore.google.com"] },
  wordpress: { name: "WordPress", hosts: ["wordpress.com", "wordpress.org"] },
  webflow: { name: "Webflow", hosts: ["webflow.com", "webflow.io"] },

  google: { name: "Google", also: ["google search"], hosts: ["google.com"] },
  "search-console": { name: "Google Search Console", also: ["search console", "gsc"], hosts: ["search.google.com"] },
  "google-ads": { name: "Google Ads", also: ["adwords"], hosts: ["ads.google.com"] },
  "google-maps": { name: "Google Maps", also: ["google business profile"], hosts: ["maps.google.com"] },
  bing: { name: "Bing", hosts: ["bing.com"] },
  reddit: { name: "Reddit", also: ["subreddit"], hosts: ["reddit.com", "redd.it"] },
  "hacker-news": { name: "Hacker News", also: ["show hn", "ask hn", "hn"], hosts: ["news.ycombinator.com"] },
  "product-hunt": { name: "Product Hunt", hosts: ["producthunt.com"] },
  "indie-hackers": { name: "Indie Hackers", hosts: ["indiehackers.com"] },
  x: { name: "X", also: ["twitter", "x.com", "x (formerly twitter)"], hosts: ["x.com", "twitter.com", "t.co"], word: true },
  linkedin: { name: "LinkedIn", hosts: ["linkedin.com", "lnkd.in"] },
  bluesky: { name: "Bluesky", hosts: ["bsky.app"] },
  mastodon: { name: "Mastodon", hosts: ["mastodon.social"] },
  threads: { name: "Threads", hosts: ["threads.net", "threads.com"], word: true },
  instagram: { name: "Instagram", hosts: ["instagram.com"] },
  facebook: { name: "Facebook", also: ["facebook group", "facebook groups"], hosts: ["facebook.com", "fb.com"] },
  tiktok: { name: "TikTok", hosts: ["tiktok.com"] },
  youtube: { name: "YouTube", hosts: ["youtube.com", "youtu.be"] },
  pinterest: { name: "Pinterest", hosts: ["pinterest.com"] },
  quora: { name: "Quora", hosts: ["quora.com"] },
  "stack-overflow": { name: "Stack Overflow", hosts: ["stackoverflow.com"] },
  devto: { name: "DEV", also: ["dev.to"], hosts: ["dev.to"], word: true },
  medium: { name: "Medium", hosts: ["medium.com"], word: true },
  discord: { name: "Discord", hosts: ["discord.com", "discord.gg"], word: true },
  slack: { name: "Slack", hosts: ["slack.com"], word: true },
  telegram: { name: "Telegram", hosts: ["telegram.org", "t.me"] },
  whatsapp: { name: "WhatsApp", hosts: ["whatsapp.com", "wa.me"] },
  etsy: { name: "Etsy", hosts: ["etsy.com"] },
  ebay: { name: "eBay", hosts: ["ebay.com"] },
  kickstarter: { name: "Kickstarter", hosts: ["kickstarter.com"] },
  trustpilot: { name: "Trustpilot", hosts: ["trustpilot.com"] },
  g2: { name: "G2", hosts: ["g2.com"] },
  yelp: { name: "Yelp", hosts: ["yelp.com"] },
  meetup: { name: "Meetup", hosts: ["meetup.com"], word: true },

  github: { name: "GitHub", also: ["github issues"], hosts: ["github.com", "github.io", "githubusercontent.com"] },
  gitlab: { name: "GitLab", hosts: ["gitlab.com"] },
  "google-calendar": { name: "Google Calendar", hosts: ["calendar.google.com"] },
  "google-drive": { name: "Google Drive", hosts: ["drive.google.com"] },
  "google-sheets": { name: "Google Sheets", hosts: ["sheets.google.com"] },
  notion: { name: "Notion", hosts: ["notion.so", "notion.com", "notion.site"], word: true },
  linear: { name: "Linear", hosts: ["linear.app"], word: true },
  trello: { name: "Trello", hosts: ["trello.com"] },
  airtable: { name: "Airtable", hosts: ["airtable.com"] },
  hubspot: { name: "HubSpot", hosts: ["hubspot.com"] },
  attio: { name: "Attio", hosts: ["attio.com"] },
  intercom: { name: "Intercom", hosts: ["intercom.com"], word: true },
  calendly: { name: "Calendly", hosts: ["calendly.com"] },
  zapier: { name: "Zapier", hosts: ["zapier.com"] },
  n8n: { name: "n8n", hosts: ["n8n.io"] },
  zoom: { name: "Zoom", hosts: ["zoom.us"], word: true },
  figma: { name: "Figma", hosts: ["figma.com"] },
  ahrefs: { name: "Ahrefs", hosts: ["ahrefs.com"] },

  claude: { name: "Claude", also: ["claude ai"], hosts: ["claude.ai"] },
  "claude-code": { name: "Claude Code", also: ["claude-code"], hosts: ["claude.com"] },
  openai: { name: "OpenAI", also: ["chatgpt"], hosts: ["openai.com", "chatgpt.com"] },
  codex: { name: "Codex", also: ["codex cli", "openai codex"], word: true },
  cursor: { name: "Cursor", hosts: ["cursor.com"], word: true },
  gemini: { name: "Gemini", also: ["gemini cli"], hosts: ["gemini.google.com"], word: true },
  lovable: { name: "Lovable", hosts: ["lovable.dev", "lovable.app"], word: true },
  replit: { name: "Replit", hosts: ["replit.com", "replit.app"] },
  devin: { name: "Devin", hosts: ["devin.ai"], word: true },
  mcp: { name: "Model Context Protocol", hosts: ["modelcontextprotocol.io"] },
} satisfies Record<string, Brand>;

export type BrandId = keyof typeof BRANDS;
const ALL = Object.entries(BRANDS) as [BrandId, Brand][];
export const BRAND_IDS = ALL.map(([id]) => id);
export const brandName = (id: BrandId): string => BRANDS[id].name;

const key = (s: string): string => s.toLowerCase().replace(/[\s_-]+/g, " ").trim();
const NAMES = new Map(ALL.flatMap(([id, b]) => [b.name, id, ...(b.also ?? [])].map((n): [string, BrandId] => [key(n), id])));
const HOSTS = new Map(ALL.flatMap(([id, b]) => (b.hosts ?? []).map((h): [string, BrandId] => [h, id])));

// Whose address it is, whatever is in front of it: "old.reddit.com/r/webdev", "https://buy.stripe.com/x".
// A page on its own address at a host is still that page's: pantry.vercel.app says where it lives.
export const brandAt = (address: string): BrandId | null => {
  const host = /^(?:[a-z][a-z0-9+.-]*:\/\/)?(?:[^/\s@]*@)?([a-z0-9-]+(?:\.[a-z0-9-]+)+)(?=[:/?#]|$)/i.exec(address.trim())?.[1]?.toLowerCase();
  if (!host) return null;
  const bits = host.split(".");
  for (let i = 0; i < bits.length - 1; i++) {
    const id = HOSTS.get(bits.slice(i).join("."));
    if (id) return id;
  }
  return null;
};
// A name given on its own, as a tool, a connection or an agent is: "Stripe", "stripe-mcp", "claude.ai Gmail".
const DRESS = /^(?:the|my|our|claude ai|mcp|through|plugin) | (?:mcp|mcp server|server|api|cli|connector|integration|app|account)$/;
export const brandOf = (name: string): BrandId | null => {
  const at = brandAt(name);
  if (at) return at;
  let k = key(name.replace(/^claude\.ai\s+/i, ""));
  for (let i = 0; i < 4; i++) {
    const id = NAMES.get(k);
    if (id) return id;
    const less = k.replace(DRESS, "");
    if (less === k) return null;
    k = less;
  }
  return null;
};

const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "[\\s-]+");
const said = [...NAMES].filter(([, id]) => !(BRANDS[id] as Brand).word).map(([n]) => n).sort((a, b) => b.length - a.length);
const words = ALL.filter(([, b]) => b.word).map(([, b]) => b.name).sort((a, b) => b.length - a.length);
const TEXT = new RegExp(
  [
    String.raw`(?<address>(?:https?:\/\/)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/[^\s,)"']*)?)`,
    String.raw`(?<sub>(?<![\w/])r\/[A-Za-z0-9_]{2,})`,
    `(?<name>(?<![\\w/.-])(?:${said.map(esc).join("|")})(?![\\w]))`,
  ].join("|"),
  "gi",
);
// An everyday word counts as a name after one of these, and only with its capital: "post it on Threads".
const AFTER = new RegExp(`(?<=\\b(?:[Oo]n|[Ii]n|[Vv]ia|[Ff]rom|[Tt]hrough|[Ww]ith|[Uu]sing|[Bb]y|[Tt]o) )(?:${words.map(esc).join("|")})(?![\\w'’])(?! [A-Z])`, "g");
// Every one a sentence names, in the order it names them, once each.
export const brandsIn = (text: string): BrandId[] => {
  const hits: [number, BrandId][] = [];
  for (const m of text.matchAll(TEXT)) {
    const g = m.groups ?? {};
    const id = g.sub ? "reddit" : g.address ? brandAt(g.address) ?? NAMES.get(key(g.address)) : NAMES.get(key(g.name ?? ""));
    if (id) hits.push([m.index, id]);
  }
  for (const m of text.matchAll(AFTER)) hits.push([m.index, NAMES.get(key(m[0])) as BrandId]);
  return [...new Set(hits.sort((a, b) => a[0] - b[0]).map(([, id]) => id))];
};

// ---- what a part of a business leans on

export interface Uses {
  name: string;
  brand: BrandId | null;
  // What it does here, in two or three words: "Takes payment".
  does: string;
  // What says so: a file, a drawing, or who counted it.
  from: string;
  // Something was read from it, rather than it only being set up or named.
  read: boolean;
}
export const uses = (name: string, does: string, from: string, read = false): Uses => ({ name, brand: brandOf(name), does, from, read });
// The same tool twice is one: the one something was read from stands for both.
export const onceEach = (all: Uses[]): Uses[] => [...Map.groupBy(all, (u) => u.brand ?? key(u.name)).values()].flatMap((g) => g.find((u) => u.read) ?? g[0] ?? []);
// A box of a drawing, by where what starts it comes from, then by the words on it.
export const brandsOn = (b: { title: string; sort?: string; job?: string }): BrandId[] => {
  const at = b.sort?.includes("/") ? brandAt(b.sort) : null;
  return [...new Set([...(at ? [at] : []), ...brandsIn(`${b.title}. ${b.job ?? ""}`)])];
};
