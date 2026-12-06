// One person, a hundred businesses: generates heterogeneous synthetic products (each a small git
// repo with a .tract file) and registers them in an isolated Tract, with people data seeded through
// the same calls the app and agents use (record_outcome, signals, requests, pulls, grants).
// Measurement only: it changes no product code. See docs/evaluation/hundred.md.
//
//   HUNDRED_ROOT=/tmp/x node scripts/hundred.ts generate 100   # repos + a store with 100 registered
//   HUNDRED_ROOT=/tmp/x node scripts/hundred.ts seed 10        # a second store with the first 10
//
// Everything lives under HUNDRED_ROOT: repos/, store-<n>/ (tract.pg, tract.db, you.tract). It never
// reads ~/.local/share/tract or port 4317. Set the env before importing Tract: the store path is
// read from it.

import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(process.env.HUNDRED_ROOT ?? "");
if (!process.env.HUNDRED_ROOT) throw new Error("Set HUNDRED_ROOT to a scratch folder.");
const [cmd = "generate", nArg = "100"] = process.argv.slice(2);
const N = Number(nArg);
const STORE = join(ROOT, `store-${N}`);
mkdirSync(STORE, { recursive: true });
process.env.TRACT_STORE = join(STORE, "tract.pg");
process.env.TRACT_DB = join(STORE, "tract.db");
process.env.TRACT_YOU = join(STORE, "you.tract");
process.env.TRACT_STORE_IDLE_MS = "20000";
if (/\.local\/share\/tract/.test(process.env.TRACT_STORE)) throw new Error("Refusing to touch the real store.");

const { connectStore } = await import("../src/shared/storehost.ts");
const { createGtm } = await import("../src/app.ts");
type Discovered = import("../src/signal/connectors.ts").Discovered;

// ------------------------------------------------------------------ deterministic randomness
let seed = 20261206;
const rnd = (): number => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const int = (a: number, b: number): number => a + Math.floor(rnd() * (b - a + 1));
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)] as T;
const some = <T>(xs: readonly T[], n: number): T[] => [...xs].sort(() => rnd() - 0.5).slice(0, n);
const chance = (p: number): boolean => rnd() < p;
const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
const TODAY = new Date().toISOString().slice(0, 10);
const dayOffset = (d: number): string => new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10);

// ------------------------------------------------------------------ the catalog
type Cat = "devtool" | "saas" | "local" | "physical" | "media" | "marketplace" | "nonprofit" | "app";
interface Kind {
  cat: Cat;
  niches: string[];
  buyer: (n: string) => string;
  promise: (n: string) => string;
  price: () => string;
  primary: string[];
  target: [number, number];
  rivals: string[];
  channels: string[];
  audiences: string[];
  code: boolean;
  free?: boolean;
}
const TOWNS = ["Austin", "Leeds", "Dayton", "Tacoma", "Asheville", "Boise", "Hamilton", "Fresno", "Lyon", "Cork", "Tulsa", "Halifax", "Madison", "Reno", "Galway", "Bend"];
const KINDS: Kind[] = [
  {
    cat: "devtool",
    niches: ["log search CLI", "feature flags", "Postgres backups", "API mocking", "CI cache", "schema diff", "Rust error tracking", "LLM eval harness", "secrets scanner", "load testing", "docs linter", "SQL formatter", "edge cache purge", "cron monitor", "webhook replay", "typed env config", "git hooks manager", "release notes bot"],
    buyer: (n) => `Backend engineer at a 5-50 person startup who needs ${n} without a platform team`,
    promise: (n) => `${n[0]?.toUpperCase()}${n.slice(1)} that sets up in one command and never pages you at 3am.`,
    price: () => pick(["Free for one project, $19/mo per team", "$9/mo solo, $49/mo team", "Open source; hosted $29/mo"]),
    primary: ["Installs", "Signups", "Paying teams", "MRR"],
    target: [20, 300],
    rivals: ["Datadog", "Sentry", "GitHub Actions", "LaunchDarkly", "Postman", "a bash script"],
    channels: ["Hacker News", "Reddit r/programming", "Dev.to", "GitHub README", "X"],
    audiences: ["Backend engineers", "Solo founders who code", "Platform teams"],
    code: true,
  },
  {
    cat: "saas",
    niches: ["invoicing for freelancers", "dental scheduling", "HR onboarding", "restaurant inventory", "legal intake", "fleet maintenance", "church giving", "school newsletters", "property maintenance requests", "gym membership", "salon booking", "construction punch lists", "real estate CRM", "podcast analytics", "event ticketing", "grant tracking", "clinic intake forms", "shift scheduling"],
    buyer: (n) => `Owner or office manager at a small business who handles ${n} in spreadsheets today`,
    promise: (n) => `${n[0]?.toUpperCase()}${n.slice(1)} without the spreadsheet: set up in an afternoon, done in minutes a week.`,
    price: () => pick(["$29/mo", "$49/mo per location", "$99/mo, 14-day trial", "$15/user/mo"]),
    primary: ["Trials", "Paying customers", "MRR", "Demo replies"],
    target: [5, 60],
    rivals: ["Spreadsheets", "HubSpot", "Jobber", "QuickBooks", "Google Forms", "a part-time admin"],
    channels: ["LinkedIn", "Google Ads", "Capterra", "Cold email", "Facebook Groups"],
    audiences: ["Small business owners", "Office managers", "Operations leads"],
    code: true,
  },
  {
    cat: "local",
    niches: ["plumber", "bakery", "dog groomer", "landscaper", "electrician", "hair salon", "dentist", "yoga studio", "bike repair", "tutoring", "house cleaning", "food truck", "tattoo studio", "physio clinic", "florist", "locksmith"],
    buyer: (n) => `People within 15 minutes who need a ${n} they can trust this week`,
    promise: (n) => `The ${n} your neighbours recommend: on time, fairly priced, and easy to book.`,
    price: () => pick(["From $85 a visit", "Quotes free, most jobs $150-400", "$45 per session", "Cakes from $38"]),
    primary: ["Bookings", "Orders", "Calls", "Customers"],
    target: [10, 80],
    rivals: ["Thumbtack", "Yelp", "Angi", "the chain down the road", "Google Maps listings"],
    channels: ["Google Business Profile", "Nextdoor", "Instagram", "Flyers", "Facebook Groups"],
    audiences: ["Homeowners nearby", "Regulars", "New movers"],
    code: false,
  },
  {
    cat: "physical",
    niches: ["soy candles", "coffee roaster", "bike lights", "ceramic mugs", "hot sauce", "standing desk mats", "kids' puzzles", "leather wallets", "dog treats", "houseplants", "knitting kits", "mechanical keyboards", "skincare balm", "camping stoves"],
    buyer: (n) => `Gift buyers and hobbyists who want ${n} made by a person, not a factory`,
    promise: (n) => `Small-batch ${n}, made by hand and shipped in two days.`,
    price: () => pick(["$24-$68", "$32 per bag, subscription $28", "$120", "$18, three for $45"]),
    primary: ["Orders", "Revenue", "Subscribers", "Repeat orders"],
    target: [30, 400],
    rivals: ["Amazon", "Etsy", "Target", "Shopify stores", "farmers markets"],
    channels: ["Instagram", "Etsy", "TikTok", "Pinterest", "Craft fairs"],
    audiences: ["Gift buyers", "Hobbyists", "Repeat customers"],
    code: false,
  },
  {
    cat: "media",
    niches: ["AI for lawyers newsletter", "indie hacker weekly", "Ohio local news", "climate tech digest", "woodworking channel", "personal finance podcast", "sci-fi serial", "design jobs board"],
    buyer: (n) => `Readers who want the ${n} in five minutes a week`,
    promise: (n) => `The ${n}: what changed this week and what to do about it, in five minutes.`,
    price: () => pick(["Free; $8/mo for the archive", "Free", "$5/mo", "Sponsors $400/issue"]),
    primary: ["Subscribers", "Paid subscribers", "Sponsor replies", "Visits"],
    target: [200, 3000],
    rivals: ["Substack", "Morning Brew", "Twitter threads", "YouTube", "Google News"],
    channels: ["X", "LinkedIn", "Reddit", "Substack recommendations", "Podcast guesting"],
    audiences: ["Readers", "Sponsors", "Lapsed readers"],
    code: false,
  },
  {
    cat: "marketplace",
    niches: ["tutors marketplace", "used climbing gear", "home chefs", "freelance translators", "vintage furniture", "dog sitters", "studio rentals", "farm boxes", "guitar teachers", "van rentals"],
    buyer: (n) => `Both sides: people who want ${n} nearby and the people who offer it`,
    promise: (n) => `Find ${n} you can trust, book in two taps, pay safely.`,
    price: () => pick(["10% fee on bookings", "Free to list, 8% on sales", "$12/mo for sellers"]),
    primary: ["Bookings", "Listings", "GMV", "Signups"],
    target: [40, 600],
    rivals: ["Craigslist", "Facebook Marketplace", "Upwork", "Airbnb", "word of mouth"],
    channels: ["Facebook Groups", "Reddit", "Google Ads", "Instagram", "Nextdoor"],
    audiences: ["Buyers", "Sellers", "Repeat bookers"],
    code: true,
  },
  {
    cat: "nonprofit",
    niches: ["food bank volunteers", "open-source charting library", "community garden", "free tax help", "animal shelter adoption", "literacy tutoring", "mutual aid fund", "open data portal", "youth soccer league", "library makerspace"],
    buyer: (n) => `Neighbours and volunteers who want to help with the ${n}`,
    promise: (n) => `The ${n}: free, run by neighbours, and easy to join this weekend.`,
    price: () => "Free",
    primary: ["Volunteers signed up", "Visits", "Donations", "Downloads"],
    target: [20, 400],
    rivals: ["GoFundMe", "Facebook Groups", "the city program", "doing nothing"],
    channels: ["Nextdoor", "Facebook Groups", "Local radio", "Flyers", "GitHub README"],
    audiences: ["Volunteers", "Donors", "People it helps"],
    code: false,
    free: true,
  },
  {
    cat: "app",
    niches: ["habit tracker", "meal planner", "language flashcards", "budget app", "sleep sounds", "plant watering reminders"],
    buyer: (n) => `People who tried three ${n}s and quit each after a week`,
    promise: (n) => `The ${n} you'll still open in a month: two taps a day, no streak guilt.`,
    price: () => pick(["Free; $4.99/mo pro", "$29/yr", "Free"]),
    primary: ["Installs", "Signups", "Paying users", "Revenue"],
    target: [100, 2000],
    rivals: ["Notion", "Apple Reminders", "Duolingo", "Mint", "a paper notebook"],
    channels: ["TikTok", "App Store search", "Reddit", "Product Hunt", "Instagram"],
    audiences: ["New users", "Lapsed users", "Power users"],
    code: true,
  },
];
const PLAN: [Cat, number][] = [["devtool", 18], ["saas", 18], ["local", 16], ["physical", 14], ["media", 8], ["marketplace", 10], ["nonprofit", 10], ["app", 6]];

// The order products are generated in interleaves the kinds, so the first 10 are already mixed.
const specs = (): { kind: Kind; niche: string; name: string; id: string }[] => {
  const queues = PLAN.map(([cat, n]) => {
    const k = KINDS.find((x) => x.cat === cat) as Kind;
    return k.niches.slice(0, n).map((niche) => ({ kind: k, niche }));
  });
  const out: { kind: Kind; niche: string; name: string; id: string }[] = [];
  const used = new Set<string>();
  while (queues.some((q) => q.length))
    for (const q of queues) {
      const x = q.shift();
      if (!x) continue;
      const town = x.kind.cat === "local" ? ` ${pick(TOWNS)}` : "";
      const base = x.kind.cat === "local" ? `${x.niche[0]?.toUpperCase()}${x.niche.slice(1)}${town}` : x.niche.replace(/\b\w/g, (c) => c.toUpperCase());
      let id = slug(base);
      while (used.has(id)) id = `${id}-2`;
      used.add(id);
      out.push({ ...x, name: base, id });
    }
  return out;
};

// ------------------------------------------------------------------ a repo per product
const git = (cwd: string, args: string[], env: Record<string, string> = {}): string =>
  execFileSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, GIT_AUTHOR_NAME: "Eval", GIT_AUTHOR_EMAIL: "eval@example.invalid", GIT_COMMITTER_NAME: "Eval", GIT_COMMITTER_EMAIL: "eval@example.invalid", ...env }, stdio: ["ignore", "pipe", "pipe"] });

interface Made {
  id: string;
  dir: string;
  kind: Kind;
  niche: string;
  facts: { id: string; says: string; proof?: string; kind?: string; how: "code" | "docs" | "web" | "none" }[];
  rivals: string[];
  channels: string[];
}

const makeRepo = (s: { kind: Kind; niche: string; name: string; id: string }, i: number): Made => {
  const dir = join(ROOT, "repos", s.id);
  const k = s.kind;
  const domain = `${s.id}.example`;
  const facts: Made["facts"] = [];
  const files: Record<string, string> = {};
  const readme: string[] = [`# ${s.name}`, "", k.promise(s.niche), ""];
  // Facts: what the product says about itself, each proven a different way.
  const nFacts = int(3, 8);
  const pool = [
    { id: "setup", says: k.code ? "Sets up in one command" : "Book online in under a minute", code: "export const SETUP_ONE_COMMAND = true;", docs: "Setup takes one command." },
    { id: "price", says: `Costs ${k.price()}`, code: "export const PRICE_MONTHLY = 29;", docs: "Pricing is listed on the site." },
    { id: "data", says: k.code ? "Your data never leaves your account" : "Licensed and insured", code: "export const DATA_STAYS_IN_ACCOUNT = true;", docs: "Licensed and insured since 2019." },
    { id: "support", says: "A person answers within one business day", code: "", docs: "A person answers within one business day." },
    { id: "cancel", says: "Cancel any time, no call needed", code: "export function cancelSubscription() {}", docs: "Cancel any time from your account page." },
    { id: "speed", says: k.code ? "Results in under 2 seconds" : "Same-day service before noon", code: "export const P95_MS = 1800;", docs: "Same-day service if you book before noon." },
    { id: "local", says: k.cat === "local" ? `Family-owned in ${s.name.split(" ").pop()}` : "Built by a team of three", code: "", docs: "Family-owned and run by a small team." },
    { id: "refund", says: "Full refund within 30 days", code: "export const REFUND_DAYS = 30;", docs: "Full refund within 30 days, no questions." },
    { id: "eco", says: "Ships plastic-free", code: "", docs: "Every order ships plastic-free." },
    { id: "users", says: `Used by ${int(40, 4000)} ${k.cat === "local" ? "families" : "teams"}`, code: "", docs: "" },
  ];
  for (const f of some(pool, nFacts)) {
    const how: Made["facts"][number]["how"] = k.code && f.code && chance(0.6) ? "code" : f.docs && chance(0.6) ? "docs" : chance(0.35) ? "web" : "none";
    if (how === "code") {
      const file = `src/${f.id}.ts`;
      files[file] = `${f.code}\n`;
      facts.push({ id: f.id, says: f.says, proof: `${file}#${f.code.slice(0, 40)}`, how });
    } else if (how === "docs") {
      readme.push(`- ${f.docs}`);
      facts.push({ id: f.id, says: f.says, proof: `README.md#${f.docs.slice(0, 30)}`, how });
    } else if (how === "web") facts.push({ id: f.id, says: f.says, proof: `https://${domain}/${f.id}`, how });
    else facts.push({ id: f.id, says: f.says, how });
  }
  // A belief and a decision on some: the other kinds of claim.
  if (chance(0.4)) facts.push({ id: "belief-word", says: `${pick(k.audiences)} find us by word of mouth first`, kind: "belief", how: "none" });
  if (chance(0.3)) facts.push({ id: "decision-noads", says: "No paid ads until 20 paying customers", kind: "decision", how: "none" });
  if (k.code) files["src/index.ts"] = `// ${s.name}\nexport const name = ${JSON.stringify(s.name)};\n`;
  else files["site/index.html"] = `<h1>${s.name}</h1>\n<p>${k.promise(s.niche)}</p>\n`;
  files["README.md"] = `${readme.join("\n")}\n`;

  const rivals = some(k.rivals, int(1, 3));
  const channels = some(k.channels, int(1, 3));
  const audiences = some(k.audiences, int(1, 2));
  const primary = pick(k.primary);
  const target = int(k.target[0], k.target[1]);
  const stage = pick(["testing", "testing", "testing", "testing", "holding", "scaling", "killed"]);
  const ended = chance(0.2);
  const bet =
    chance(0.08)
      ? undefined
      : {
          stage,
          says: `${pick(channels)} brings ${pick(audiences).toLowerCase()} who ${k.free ? "join" : "pay"}`,
          test: { by: ended ? dayOffset(-int(1, 20)) : dayOffset(int(5, 75)), pass: `${target} ${primary.toLowerCase()}` },
          primary,
          ...(chance(0.25) ? { count: { n: int(0, target), on: dayOffset(-int(1, 10)) } } : {}),
          ...(chance(0.3) ? { checkpoints: [{ by: dayOffset(-int(1, 5)), atLeast: Math.ceil(target / 4) }] } : {}),
          log: [{ on: dayOffset(-int(20, 60)), stage: "testing", why: "Started" }],
        };
  const subjects = [
    ...audiences.map((a) => ({ id: slug(a), kind: "audience", name: a })),
    ...rivals.map((r) => ({ id: `rival-${slug(r)}`, kind: "rival", name: r, ...(r.includes(" ") ? {} : { url: `https://${slug(r)}.com`, domain: `${slug(r)}.com` }) })),
    ...channels.map((c) => ({ id: `ch-${slug(c)}`, kind: "channel", name: c })),
  ];
  // A near-duplicate subject on some boards: what the subject dedupe is for.
  if (chance(0.15)) subjects.push({ id: `${slug(audiences[0] ?? "x")}-2`, kind: "audience", name: `${audiences[0] ?? "x"}s` });
  const nodes = [
    ...subjects.map((x) => ({ id: x.id, kind: x.kind === "rival" ? "competitor" : x.kind === "channel" ? "surface" : "audience", subject: x.kind === "channel" ? undefined : x.id, label: x.kind === "channel" ? x.name : "", status: "live", ...(x.kind === "channel" ? { surface: "external" } : {}) })),
    { id: "home", kind: "surface", label: domain, status: "live", surface: "owned", url: `https://${domain}` },
    { id: "intent", kind: "intent", label: `Need ${s.niche}`, status: "live" },
    { id: "value", kind: "value", label: k.promise(s.niche).split(":")[0]?.slice(0, 60) ?? "Value", status: "live" },
    { id: "convert", kind: "conversion", label: k.free ? "Sign up" : "Buy", status: "live" },
  ];
  const edges = [
    ...audiences.map((a) => ({ from: slug(a), to: "intent" })),
    { from: "intent", to: "home" },
    ...channels.map((c) => ({ from: `ch-${slug(c)}`, to: "home" })),
    { from: "home", to: "value" },
    { from: "value", to: "convert" },
  ];
  const doc = {
    tract: 1,
    product: s.id,
    name: s.name,
    promise: k.promise(s.niche),
    buyer: k.buyer(s.niche),
    offer: `${k.promise(s.niche)} ${k.price()}.`,
    price: k.price(),
    subjects,
    pillars: some(["Fast", "Fair price", "A person answers", "Made by hand", "Private by default", "Local"], 3),
    disqualifiers: [pick(["Enterprises with procurement", "People who want it free forever", "Bargain hunters"])],
    ...(bet ? { bet } : {}),
    facts: facts.map((f) => ({ id: f.id, says: f.says, ...(f.kind ? { kind: f.kind } : {}), ...(f.proof ? { proof: f.proof } : {}) })),
    rules: [{ id: "r1", scope: "global", kind: "note", value: "Write like a person, not a company." }],
    board: { nodes: nodes.map((n) => Object.fromEntries(Object.entries(n).filter(([, v]) => v !== undefined))), edges },
  };
  const { stringify } = YAML;
  if (!existsSync(join(dir, ".git"))) {
    mkdirSync(dir, { recursive: true });
    for (const [f, text] of Object.entries(files)) {
      mkdirSync(join(dir, f, ".."), { recursive: true });
      writeFileSync(join(dir, f), text);
    }
    writeFileSync(join(dir, `${s.id}.tract`), `# Go-to-market, synthetic (scripts/hundred.ts)\n${stringify(doc, { lineWidth: 0 })}`);
    git(dir, ["init", "-q", "-b", "main"]);
    git(dir, ["add", "."]);
    git(dir, ["commit", "-qm", "Initial commit"], { GIT_COMMITTER_DATE: `${dayOffset(-40)}T10:00:00Z`, GIT_AUTHOR_DATE: `${dayOffset(-40)}T10:00:00Z` });
    // Recent work for most code products: what "tell people what you shipped" reads.
    const recent = k.code ? int(0, 9) : chance(0.3) ? int(1, 3) : 0;
    for (let c = 0; c < recent; c++) {
      const when = `${dayOffset(-int(0, 13))}T${String(int(8, 20)).padStart(2, "0")}:00:00Z`;
      writeFileSync(join(dir, "CHANGES.md"), `change ${c}\n`, { flag: "a" });
      git(dir, ["add", "."]);
      git(dir, ["commit", "-qm", pick(["Add CSV export", "Faster search", "Fix login on Safari", "New pricing page", "Dark mode", "Weekend hours", "Gift cards", "Bulk edit", "Slack alerts", "Spanish translation"])], { GIT_COMMITTER_DATE: when, GIT_AUTHOR_DATE: when });
    }
    // The commit check on about a third of repos: the rest show "Check facts on every commit".
    if (chance(0.35)) {
      const hook = join(dir, ".git", "hooks", "pre-commit");
      writeFileSync(hook, "#!/bin/sh\n# synthetic: never run\n# tract check --staged\nexit 0\n");
      chmodSync(hook, 0o755);
    }
  }
  void i;
  return { id: s.id, dir, kind: k, niche: s.niche, facts, rivals, channels };
};

const YAML = await import("yaml");

// ------------------------------------------------------------------ people data, through Tract's calls
const CONNECTORS: Discovered[] = ["Stripe", "Vercel", "PostHog", "Gmail"].map((l) => ({ name: `claude.ai ${l}`, label: l, status: "connected", reads: [`mcp__claude_ai_${l}__list_things`], tools: 12, mailDraft: l === "Gmail" ? "mcp__claude_ai_Gmail__create_draft" : null }));
const FIRST = ["ana", "ben", "chen", "dev", "eli", "fay", "gus", "hana", "ivan", "jo", "kai", "lea", "mo", "nia", "omar", "pia", "raj", "sam", "tess", "uma"];
const THEMES = ["csv export", "dark mode", "weekend hours", "gift cards", "spanish", "bulk edit", "slack alerts", "faster search"];

const seedProduct = async (g: Awaited<ReturnType<typeof createGtm>>, m: Made): Promise<{ outcomes: number; signals: number }> => {
  await g.truth.register(m.dir);
  const k = m.kind;
  // The person confirmed most facts with proof; some docs-only ones long ago (due again).
  const offer = await g.truth.offer(m.id);
  for (const c of offer.claims) if (c.anchor && chance(0.65)) await g.confirmClaim(m.id, c.id).catch(() => undefined);
  // Copy: a hero published into the repo, a post and an email that went out, and Claude's draft waiting.
  const ref = (id: string) => `https://${m.id}.example/?ref=${id}`;
  const copy: { id: string; kind: "hero" | "post" | "email" | "page"; title: string; body: string; file?: string }[] = [
    { id: "hero", kind: "hero", title: "Homepage hero", body: `${k.promise(m.niche)}\n${ref("hero")}`, file: "site/hero.md" },
    { id: `launch-${slug(pick(m.channels))}`, kind: "post", title: `Launch post`, body: `We made ${m.niche} simpler. ${ref("launch")}` },
    { id: "outreach-1", kind: "email", title: "First outreach", body: `Hi, saw you're dealing with ${m.niche}. Worth a look? ${ref("outreach-1")}` },
  ];
  const out: string[] = [];
  for (const c of copy.slice(0, int(1, 3))) {
    try {
      const a = await g.assets.save(m.id, c.id, { kind: c.kind, title: c.title, body: c.body, ...(c.file ? { file: c.file } : {}) });
      if (chance(0.85)) {
        await g.assets.approve(m.id, c.id, a.hash, "synthetic eval seed").catch(async () => g.assets.approve(m.id, c.id, a.hash));
        if (c.kind === "post" || c.kind === "email") await g.assets.deliver(m.id, c.id, "copied");
        else if (chance(0.8)) await g.assets.publish(m.id, c.id, true);
        out.push(c.id);
      }
    } catch {
      // a seed that fails a check stays a draft, as it would for a person
    }
  }
  if (chance(0.45)) await g.assets.suggest(m.id, "pricing", { kind: "pricing", title: "Pricing", body: `${k.price()}. ${ref("pricing")}`, why: "Your pricing isn't on the site yet.", by: "claude" }).catch(() => undefined);
  if (chance(0.25)) await g.assets.suggest(m.id, "changelog", { kind: "changelog", title: "What's new", body: "CSV export, faster search.", why: "Three changes nobody heard about.", by: "claude" }).catch(() => undefined);

  // Grants: most code products grant analytics or Stripe; fewer local ones.
  const grants = k.code ? some(["claude.ai Stripe", "claude.ai Vercel", "claude.ai PostHog", "claude.ai Gmail"], int(0, 3)) : chance(0.5) ? some(["claude.ai Stripe", "claude.ai Gmail"], int(1, 2)) : [];
  for (const name of grants) await g.connectors.grant(m.id, m.dir, name, true);

  // Results by ref: daily visit counts per ref, sign-ups and payments one by one, 45 days back.
  let outcomes = 0;
  const scale = k.cat === "media" || k.cat === "app" ? 6 : k.cat === "local" ? 0.5 : 2;
  for (const id of out) {
    for (let d = 45; d >= 1; d--) {
      const day = dayOffset(-d);
      const visits = Math.round(int(5, 60) * scale);
      await g.recordOutcome({ product: m.id, ref: id, kind: "visit", value: visits, observedAt: day, source: "Vercel", sourceRef: `vercel:visit:${id}:${day}`, createdBy: "claude" });
      outcomes++;
      for (let s = 0; s < int(0, Math.ceil(2 * scale)); s++) {
        const paid = !k.free && chance(0.35);
        const email = `${pick(FIRST)}${int(1, 400)}@example.invalid`;
        await g.recordOutcome({ product: m.id, ref: id, kind: paid ? "payment" : "signup", value: paid ? int(9, 120) : 1, currency: paid ? "USD" : null, observedAt: day, source: paid ? "Stripe" : "PostHog", sourceRef: `${paid ? "cs" : "ph"}_${m.id}_${id}_${day}_${s}`, createdBy: "claude" }, chance(0.6) ? { email, name: email.split("@")[0] ?? "" } : undefined);
        outcomes++;
      }
    }
  }
  // Pulls: the daily schedule's record, with what each cost.
  if (grants.length) for (let d = 30; d >= 1; d--) await g.store.run("insert into signal_pulls (product, at, recorded, note, missing, cost_usd, ok) values (?, ?, ?, ?, ?, ?, ?)", m.id, new Date(Date.now() - d * 86_400_000).toISOString(), int(0, 12), "Synthetic pull", "[]", Math.round((0.015 + rnd() * 0.06) * 10000) / 10000, 1);

  // What people said: finds, some asking for what since shipped, some from people other products know.
  let signals = 0;
  for (let s = 0; s < int(2, 24); s++) {
    const theme = chance(0.3) ? pick(THEMES) : null;
    const email = chance(0.1) ? `shared${int(1, 30)}@example.invalid` : `${pick(FIRST)}.${m.id.slice(0, 6)}${s}@example.invalid`;
    await g.signal.addSignal({ product: m.id, kind: pick(["person", "inbound", "community", "search"]), title: theme ? `Asked for ${theme}` : pick(["Asked about price", "Compared us to " + pick(m.rivals), "Loved the service", "Couldn't find the booking page", "Wants a discount", "Asked if it works on mobile"]), evidence: theme ? `Any chance you'll add ${theme}?` : "", sourceName: pick(["Email", "Reddit", "Google review", "Instagram DM", "Nextdoor", "HN"]), observedAt: dayOffset(-int(0, 30)), ...(theme ? { themes: [theme] } : {}), ...(chance(0.6) ? { entity: { email, name: email.split("@")[0] ?? "" } } : {}) });
    signals++;
  }
  // Claude's suggested fixes and a subject merge on some.
  const f = offer.claims.find((c) => c.anchor);
  if (f && chance(0.25)) await g.truth.propose(m.id, "fact", { claim: f.id, text: `${f.text} (updated)` }, "The code says it differently now.", "claude").catch(() => undefined);
  // Requests: board work Claude did for this product, with what each run cost.
  for (let r = 0; r < int(0, 5); r++) {
    const q = await g.requests.file(m.id, [], pick(["What should I do next?", "Draft a launch post", "Why are signups flat?", "Find people asking for this on Reddit", "Rewrite the hero"]));
    await g.requests.start(q.id, "claude");
    await g.requests.spent(q.id, { costUsd: Math.round((0.12 + rnd() * 0.5) * 100) / 100, durationMs: int(40, 240) * 1000, model: "claude-sonnet-5-5" });
    await g.requests.resolve(q.id, "Done.");
  }
  if (chance(0.3)) await g.requests.file(m.id, [], "What should I post this week?");
  // Claude's advice on the whole product.
  if (chance(0.5)) await g.board.brief(m.id, "", "The bet rests on one channel.", "claude", `Post in ${pick(m.channels)} this week`).catch(() => undefined);
  return { outcomes, signals };
};

// ------------------------------------------------------------------ main
const all = specs();
if (cmd === "generate" || cmd === "seed") {
  const made = all.slice(0, N).map(makeRepo);
  const store = await connectStore();
  const g = await createGtm(store, async () => CONNECTORS, { fetchHtml: async () => { throw new Error("offline eval"); }, shoot: null });
  writeFileSync(process.env.TRACT_YOU, "tract: 1\nname: Eval founder\nbuyer: Small business owners\nchannels: [X, LinkedIn]\n");
  const t0 = Date.now();
  let outcomes = 0;
  let signals = 0;
  for (const m of made) {
    const r = await seedProduct(g, m);
    outcomes += r.outcomes;
    signals += r.signals;
    process.stdout.write(`${m.id} `);
  }
  // Some docs-only yeses given long ago: Tract asks for them again after 90 days.
  for (const m of made.filter(() => chance(0.3))) {
    const file = join(m.dir, `${m.id}.tract`);
    const text = readFileSync(file, "utf8").replace(/on: (\d{4}-\d{2}-\d{2})T/g, (all, d: string) => (chance(0.5) ? `on: ${dayOffset(-int(95, 200))}T` : `on: ${d}T`));
    writeFileSync(file, text);
  }
  process.stdout.write(`\nseeded ${made.length} products, ${outcomes} outcomes, ${signals} signals in ${((Date.now() - t0) / 1000).toFixed(1)}s\n`);
  await g.close();
  process.exit(0);
}

// ------------------------------------------------------------------ measure
// Times every read the home, a product, `tract status` and an agent make, at this store's size.
// Writes store-<n>/measure.json.
if (cmd === "measure") {
  const { spawn } = await import("node:child_process");
  const { tickOnce } = await import("../src/canvas/schedule.ts");
  const { promptFor } = await import("../src/canvas/runner.ts");
  const { resultsPrompt } = await import("../src/canvas/results.ts");
  const bytes = (v: unknown) => Buffer.byteLength(typeof v === "string" ? v : JSON.stringify(v));
  const timed = async <T>(f: () => Promise<T>): Promise<[T, number]> => {
    const t = performance.now();
    const v = await f();
    return [v, Math.round(performance.now() - t)];
  };
  const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
  const res: Record<string, unknown> = { n: N };
  const tImport = performance.now();
  const store = await connectStore();
  const g = await createGtm(store, async () => CONNECTORS, { fetchHtml: async () => { throw new Error("offline eval"); }, shoot: null });
  res.connectMs = Math.round(performance.now() - tImport);
  const products = await g.truth.list();
  res.products = products.length;
  // Cold once (nothing kept yet, src/home.ts), then three of each.
  const [, coldMs] = await timed(() => g.home());
  res.homeColdMs = coldMs;
  const homeRuns: number[] = [];
  const stateRuns: number[] = [];
  let home: Awaited<ReturnType<typeof g.home>> | null = null;
  let state: unknown = null;
  for (let r = 0; r < 3; r++) {
    const [h, th] = await timed(() => g.home());
    home = h;
    homeRuns.push(th);
    const [s, ts] = await timed(() => g.state());
    state = s;
    stateRuns.push(ts);
  }
  res.homeMs = median(homeRuns);
  res.stateMs = median(stateRuns);
  res.homeBytes = bytes(home);
  res.stateBytes = bytes(state);
  // What the app reads now: the menu only, and after a change, one product's row.
  const [lean, leanMs] = await timed(() => g.state({ lean: true }));
  res.stateLean = { ms: leanMs, bytes: bytes(lean) };
  const touched = products[Math.floor(products.length / 2)];
  if (touched && "portfolioRow" in g) {
    const tf = join(touched.dir, readdirSync(touched.dir).find((f) => f.endsWith(".tract")) ?? "");
    const was = readFileSync(tf, "utf8");
    writeFileSync(tf, `${was}\n# touched by measure\n`);
    const [row, rowMs] = await timed(() => g.portfolioRow(touched.id));
    const [, homeAfterMs] = await timed(() => g.home());
    writeFileSync(tf, was);
    res.oneChange = { product: touched.id, rowMs, rowBytes: bytes(row), homeAfterMs };
  }
  // A product's workspace, every product once.
  const ws: number[] = [];
  const wsBytes: number[] = [];
  const waitMs: number[] = [];
  for (const p of products) {
    const [w, t] = await timed(() => g.workspace(p.id));
    ws.push(t);
    wsBytes.push(bytes(w));
    const [, tw] = await timed(() => g.waiting(p.id));
    waitMs.push(tw);
  }
  res.workspaceMs = { median: median(ws), max: Math.max(...ws) };
  res.workspaceBytes = { median: median(wsBytes), max: Math.max(...wsBytes) };
  res.waitingMs = { median: median(waitMs), sum: waitMs.reduce((a, b) => a + b, 0) };
  // Decisions: how many, of which kinds, how many say the same thing, how many only a person can settle.
  const ds = home?.decisions ?? [];
  const kinds: Record<string, number> = {};
  for (const d of ds.flatMap((x) => (x as { group?: typeof ds }).group ?? [x])) kinds[d.kind] = (kinds[d.kind] ?? 0) + 1;
  const shape = (t: string) => t.replace(/“[^”]*”|"[^"]*"/g, "“…”").replace(/\d+/g, "#").replace(/(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) #/g, "<day>");
  const shapes: Record<string, number> = {};
  for (const d of ds) shapes[`${d.kind}: ${shape(d.title)}`] = (shapes[`${d.kind}: ${shape(d.title)}`] ?? 0) + 1;
  const perProduct = (home?.products ?? []).map((r) => r.waiting);
  // Groups opened: every decision, whatever the home folds together.
  const flat = ds.flatMap((d) => (d as { group?: typeof ds }).group ?? [d]);
  // Clicks to clear, estimated: one for what's done in place (vouch, accept, switch on, take advice),
  // about four for what opens the product (copy, ship, asked, bet, keep or kill, a find's reply);
  // a group done in one step is one click (plus one to choose), any other group one more to open.
  const inPlace = (d: { kind: string; id: string }) => (d.kind === "fact" && !d.id.startsWith("fact-lost-")) || d.kind === "proposal" || d.kind === "setup" || d.kind === "advice";
  const clicksOf = (d: { kind: string; id: string }) => (inPlace(d) ? 1 : 4);
  const clicks = ds.reduce((n, d) => {
    const g2 = (d as { group?: typeof ds; batch?: string }).group;
    if (!g2) return n + clicksOf(d);
    if ((d as { batch?: string }).batch) return n + 2;
    return n + 1 + g2.reduce((m, x) => m + clicksOf(x), 0);
  }, 0);
  res.rows = ds.length;
  res.clicksToClear = clicks;
  void flat;
  res.decisions = { total: flat.length, rows: ds.length, kinds, perProduct: { median: median(perProduct), max: Math.max(0, ...perProduct) }, shapes: Object.entries(shapes).sort((a, b) => b[1] - a[1]).slice(0, 25), distinctShapes: Object.keys(shapes).length, top5: ds.slice(0, 5).map((d) => `${d.name}: ${d.title}`) };
  // Same fact text across products: one yes could settle many.
  const factTexts: Record<string, number> = {};
  for (const d of ds.filter((x) => x.kind === "fact")) {
    const t = shape(d.title.replace(/^.*?“/, "“"));
    factTexts[t] = (factTexts[t] ?? 0) + 1;
  }
  void factTexts;
  // `tract status` and the MCP portfolio, as separate processes, from a folder with no .tract file.
  const env = { ...process.env };
  const runCli = (args: string[]) =>
    new Promise<{ ms: number; out: string }>((done) => {
      const t = performance.now();
      const c = spawn(process.execPath, [join(import.meta.dirname, "..", "bin", "tract.mjs"), ...args], { cwd: ROOT, env });
      let out = "";
      c.stdout.on("data", (b: Buffer) => (out += b.toString()));
      c.on("close", () => done({ ms: Math.round(performance.now() - t), out }));
    });
  const st = await runCli(["status"]);
  res.statusMs = st.ms;
  res.statusLines = st.out.split("\n").length;
  res.statusBytes = bytes(st.out);
  writeFileSync(join(STORE, "status.txt"), st.out);
  const mcp = await new Promise<Record<string, unknown>>((done) => {
    const t0 = performance.now();
    const c = spawn(process.execPath, [join(import.meta.dirname, "..", "bin", "tract.mjs"), "mcp"], { cwd: ROOT, env });
    let buf = "";
    const got: Record<number, { at: number; size: number; body: string }> = {};
    const sent: Record<number, number> = {};
    const send = (id: number, method: string, params: unknown) => {
      sent[id] = performance.now();
      c.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    };
    const p0 = products[0]?.id ?? "";
    const calls: [number, string, Record<string, unknown>][] = [
      [3, "get_portfolio", {}],
      [4, "get_architecture", { product: p0 }],
      [5, "get_offer", { product: p0 }],
      [6, "get_signals", { product: p0 }],
      [7, "get_assets", { product: p0 }],
      [8, "list_products", {}],
      [9, "get_outcomes", { product: p0 }],
    ];
    c.stdout.on("data", (b: Buffer) => {
      buf += b.toString();
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        let m: { id?: number };
        try {
          m = JSON.parse(line) as { id?: number };
        } catch {
          continue;
        }
        if (typeof m.id !== "number") continue;
        got[m.id] = { at: performance.now(), size: Buffer.byteLength(line), body: line };
        if (m.id === 1) {
          c.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
          send(2, "tools/list", {});
        } else if (m.id === 2) {
          const call = calls.shift();
          if (call) send(call[0], "tools/call", { name: call[1], arguments: call[2] });
        } else {
          const call = calls.shift();
          if (call) send(call[0], "tools/call", { name: call[1], arguments: call[2] });
          else {
            c.kill();
            const out: Record<string, unknown> = { startMs: Math.round((got[1]?.at ?? 0) - t0), toolsListBytes: got[2]?.size };
            for (const [id, name] of [[3, "get_portfolio"], [4, "get_architecture"], [5, "get_offer"], [6, "get_signals"], [7, "get_assets"], [8, "list_products"], [9, "get_outcomes"]] as const) {
              // What the agent reads: the text block (the response also repeats it as structured content).
              let textBytes: number;
              try {
                textBytes = Buffer.byteLength((JSON.parse(got[id]?.body ?? "{}") as { result?: { content?: { text?: string }[] } }).result?.content?.[0]?.text ?? "");
              } catch {
                textBytes = 0;
              }
              out[name] = { ms: Math.round((got[id]?.at ?? 0) - (sent[id] ?? 0)), bytes: got[id]?.size ?? 0, textBytes, error: /"isError":true/.test(got[id]?.body ?? "") };
            }
            done(out);
          }
        }
      }
    });
    send(1, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "eval", version: "0" } });
  });
  res.mcp = mcp;
  // What one board run and one results pull start with, before reading anything.
  const p0 = products[0]?.id ?? "";
  const req = (await g.requests.list(p0))[0];
  if (req) res.boardPromptBytes = bytes(promptFor(req, (await g.requests.list(p0)).slice(1, 7), CONNECTORS));
  res.resultsPromptBytes = bytes(await resultsPrompt(g, p0, TODAY, CONNECTORS, TODAY));
  // The daily pull schedule with a stub agent: what Tract itself spends per pass, and how it's ordered.
  let order: string[] = [];
  let concurrent = 0;
  let maxConcurrent = 0;
  const stub = {
    name: "stub",
    run: async () => undefined,
    mail: async () => undefined,
    stop: () => undefined,
    start: () => ({ dir: "", status: "done" as const, step: "", error: "" }),
    starting: () => null,
    async collect(_prompt: string, repo: string) {
      concurrent++;
      maxConcurrent = Math.max(maxConcurrent, concurrent);
      order.push(repo);
      await new Promise((r) => setTimeout(r, 20));
      concurrent--;
      return { output: { recorded: 0, note: "stub", missing: [] }, error: "", costUsd: 0.03, model: "stub", calls: [] };
    },
  };
  // Every product due: pretend the last pull was two days ago.
  const later = Date.now() + 2 * 86_400_000;
  const [ticks, tickMs] = await timed(() => tickOnce(g, stub as never, later));
  res.schedule = { passMs: tickMs, pulled: ticks.filter((t) => t.did === "pulled").length, nothingGranted: ticks.filter((t) => t.did === "nothing_granted").length, maxConcurrent, stubRunMs: 20 };
  order = [];
  // Store size, outcomes and the rest.
  const count = async (t: string) => Number((await store.one(`select count(*) n from ${t}`))?.n ?? 0);
  res.rows = { outcomes: await count("signal_outcomes"), signals: await count("signals"), entities: await count("entities"), requests: await count("agent_requests"), pulls: await count("signal_pulls"), activity: await count("activity"), evidence: await count("evidence") };
  const spent = await store.one("select coalesce(sum(cost_usd), 0) s from signal_pulls where at > ?", new Date(Date.now() - 86_400_000 * 1.5).toISOString());
  res.pullSpendLastDay = Number(spent?.s ?? 0);
  // Entities seen by more than one product: people shared across unrelated businesses.
  const shared = await store.all("select e.id, count(distinct s.product) n from entities e join signals s on s.entity_id = e.id group by e.id having count(distinct s.product) > 1").catch(() => []);
  res.entitiesSharedAcrossProducts = shared.length;
  // Subjects with the same name in many products: what one product learned another could use.
  const names: Record<string, Set<string>> = {};
  for (const p of products) for (const sub of await g.truth.subjects(p.id)) (names[`${sub.kind}:${sub.name.toLowerCase()}`] ??= new Set()).add(p.id);
  res.subjectsShared = Object.entries(names).filter(([, s]) => s.size > 1).map(([k, s]) => [k, s.size]).sort((a, b) => (b[1] as number) - (a[1] as number)).slice(0, 15);
  res.subjectsTotal = Object.values(names).reduce((a, s) => a + s.size, 0);
  writeFileSync(join(STORE, "measure.json"), JSON.stringify(res, null, 2));
  process.stdout.write(`${JSON.stringify(res, null, 2)}\n`);
  await g.close();
  process.exit(0);
}

// ------------------------------------------------------------------ real, capped agent runs
// One results pull (Haiku, $0.10 cap) and one board request (Sonnet, $0.40 cap) on a product with
// no granted tool, so the agent gets only Tract's MCP on this isolated store. Writes real.json.
if (cmd === "real") {
  const { createAgentRunner } = await import("../src/canvas/runner.ts");
  const { resultsPrompt } = await import("../src/canvas/results.ts");
  const { discoverWithClaude } = await import("../src/signal/connectors.ts");
  const store = await connectStore();
  const g = await createGtm(store, async () => [], { fetchHtml: async () => { throw new Error("offline eval"); }, shoot: null });
  const granted = new Set((await store.all("select distinct product from connector_grants")).map((r) => String(r.product)));
  const p = (await g.truth.list()).find((x) => !granted.has(x.id) && /devtool|log|flag|backup/.test(x.id)) ?? (await g.truth.list()).find((x) => !granted.has(x.id));
  if (!p) throw new Error("no product without grants");
  const out: Record<string, unknown> = { product: p.id };
  // Discovering connectors starts Claude Code and stops it before any model call: no spend.
  const t0 = performance.now();
  await discoverWithClaude()(p.dir).then((d) => (out.discover = { ms: Math.round(performance.now() - t0), servers: d.length }), (e: unknown) => (out.discover = { ms: Math.round(performance.now() - t0), error: String(e) }));
  const runner = createAgentRunner(g.requests, g.connectors, { dir: process.env.TRACT_STORE ?? "", sqlite: process.env.TRACT_DB ?? "" }, { budgetUsd: 0.4 });
  if (!runner) throw new Error("no claude");
  const t1 = performance.now();
  const r = await runner.collect(await resultsPrompt(g, p.id, dayOffset(-1), [], TODAY), p.dir, [], 0.1);
  out.results = { ms: Math.round(performance.now() - t1), costUsd: r.costUsd, error: r.error, calls: r.calls, note: r.output?.note };
  const q = await g.requests.file(p.id, [], "What should I do next to get this bet counted?");
  const t2 = performance.now();
  await runner.run(q, p.dir);
  for (;;) {
    await new Promise((res) => setTimeout(res, 3000));
    const now = await g.requests.get(q.id);
    if (now.status !== "running" && now.status !== "open") {
      out.board = { ms: Math.round(performance.now() - t2), status: now.status, costUsd: now.costUsd ?? null, steps: now.steps.length, response: now.response.slice(0, 300) };
      break;
    }
    if (performance.now() - t2 > 7 * 60_000) break;
  }
  writeFileSync(join(STORE, "real.json"), JSON.stringify(out, null, 2));
  process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
  await g.close();
  process.exit(0);
}
throw new Error(`Unknown command ${cmd}`);
