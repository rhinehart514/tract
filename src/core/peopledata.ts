// People data that would go into git with the .tract file (adr 0011): an email address, a social
// handle or a profile link, or someone's words with their name on them. People live in the local store;
// the file holds the market. Allowed: the product's own addresses (a role like hello@ or support@, or
// its own domain), its own handle, teammates' names on a yes, and excerpts of the product's own code
// (proof, already in git). Pure: `cofork check` reads the file and asks this.

export interface PeopleFinding {
  // Where in the file, like "assets.reply-1.body".
  path: string;
  kind: "email" | "handle" | "quote";
  // What was found, as written.
  found: string;
}

// The product's own: its slug and name, and the domains its facts are proven on.
export interface OwnIdentity {
  names: string[];
  domains: string[];
}

// Fields that hold the product's own code or a fingerprint, never a person's words.
const SKIP = new Set(["excerpt", "print", "hash", "proof", "image", "file", "base", "branch", "id", "key", "subject", "on", "at", "since", "until"]);
// Addresses for a role, not a person.
const ROLES = /^(hello|hi|hey|support|help|contact|team|info|sales|press|media|founders?|admin|billing|security|privacy|legal|abuse|no-?reply|feedback|partners?|careers|jobs|hiring|ops|dev|developers?|community|marketing|office|enquiries|inquiries|mail|webmaster|postmaster|git)$/i;
// Words that start "X said" without naming a person.
const NOT_A_NAME = new Set(["they", "he", "she", "we", "i", "you", "it", "someone", "somebody", "people", "users", "user", "customers", "customer", "buyers", "buyer", "founders", "founder", "everyone", "nobody", "one", "many", "most", "some", "who", "the", "a", "an", "this", "that", "claude", "codex", "tract", "cofork", "agent", "agents", "owners", "agencies", "clients", "teams", "devs", "developers", "folks", "members", "readers", "parents", "landlords", "renters", "homeowners", "sellers", "makers", "creators", "engineers", "designers", "marketers", "admins", "managers", "operators", "students", "teachers", "hosts", "maintainers", "contributors", "commenters", "redditors", "posters", "others", "both", "all", "several", "few", "neighbors", "parents", "pros"]);

const EMAIL = /[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})/g;
// @handle, not inside an address, a path or a package scope (@types/node), and not a CSS or code at-rule.
const HANDLE = /(?<![\w.@/`])@([A-Za-z0-9_](?:[A-Za-z0-9_.-]{0,38}[A-Za-z0-9_])?)(?![\w/@-])/g;
const AT_RULES = new Set(["media", "import", "keyframes", "font-face", "supports", "layer", "container", "page", "tailwind", "apply", "param", "returns", "return", "example", "see", "deprecated", "todo", "ts-expect-error", "ts-ignore", "here", "mention", "everyone", "channel"]);
const PROFILE = /\b(?:https?:\/\/)?(?:www\.|mobile\.)?(?:(?:x|twitter)\.com\/(?!(?:i|intent|home|search|share|hashtag|explore|settings|compose)\b)([A-Za-z0-9_]{1,15})|bsky\.app\/profile\/([A-Za-z0-9.-]+)|linkedin\.com\/in\/([A-Za-z0-9_-]+)|(?:old\.)?reddit\.com\/(?:u|user)\/([A-Za-z0-9_-]+)|threads\.net\/@([A-Za-z0-9_.]+)|instagram\.com\/(?!(?:p|reel|explore)\b)([A-Za-z0-9_.]+))/gi;
const REDDIT_USER = /(?<![\w/])\/?u\/([A-Za-z0-9_-]{3,20})\b/g;
// "…" — Dee, “…” - @dee
const QUOTE_THEN_NAME = /[“"]([^”"\n]{12,})[”"]\s*(?:—|–|--|-)\s*(@?[A-Z][\w.'-]*(?:\s[A-Z][\w.'-]*)?)/g;
// Dee said “…”, Sam Lee wrote: "…"
const NAME_THEN_QUOTE = /\b([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)\s+(?:said|says|wrote|writes|told (?:us|me)|asked|posted|replied|commented|tweeted)\s*[:,]?\s*[“"][^”"\n]{12,}[”"]/g;

const compact = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export const peopleData = (doc: unknown, own: OwnIdentity): PeopleFinding[] => {
  const names = own.names.map(compact).filter((n) => n.length > 2);
  const domains = own.domains.map((d) => d.toLowerCase().replace(/^www\./, ""));
  const ownHandle = (h: string): boolean => names.some((n) => compact(h).includes(n));
  const ownDomain = (d: string): boolean => {
    const host = d.toLowerCase();
    return domains.some((x) => host === x || host.endsWith(`.${x}`)) || names.includes(compact(host.split(".").at(-2) ?? ""));
  };
  const found: PeopleFinding[] = [];
  const add = (path: string, kind: PeopleFinding["kind"], what: string) => {
    if (!found.some((f) => f.path === path && f.found === what)) found.push({ path, kind, found: what });
  };
  const scan = (s: string, path: string) => {
    for (const m of s.matchAll(EMAIL)) {
      const [address, domain = ""] = m;
      const local = address.split("@")[0] ?? "";
      if (!ROLES.test(local) && !ownDomain(domain)) add(path, "email", address);
    }
    const noEmails = s.replace(EMAIL, " ");
    for (const m of noEmails.matchAll(HANDLE)) {
      const h = m[1] ?? "";
      if (!AT_RULES.has(h.toLowerCase()) && !ownHandle(h)) add(path, "handle", `@${h}`);
    }
    for (const m of s.matchAll(PROFILE)) {
      const h = m.slice(1).find(Boolean) ?? "";
      if (!ownHandle(h)) add(path, "handle", m[0]);
    }
    for (const m of s.matchAll(REDDIT_USER)) if (!ownHandle(m[1] ?? "")) add(path, "handle", m[0].replace(/^\//, ""));
    for (const m of s.matchAll(QUOTE_THEN_NAME)) {
      const who = (m[2] ?? "").replace(/^@/, "");
      if (!NOT_A_NAME.has(who.split(/\s/)[0]?.toLowerCase() ?? "") && !ownHandle(who)) add(path, "quote", m[0]);
    }
    for (const m of s.matchAll(NAME_THEN_QUOTE)) {
      const who = m[1] ?? "";
      if (!NOT_A_NAME.has(who.split(/\s/)[0]?.toLowerCase() ?? "") && !ownHandle(who)) add(path, "quote", m[0]);
    }
  };
  const walk = (v: unknown, path: string) => {
    if (typeof v === "string") scan(v, path);
    else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`));
    else if (v && typeof v === "object")
      for (const [k, x] of Object.entries(v)) {
        if (SKIP.has(k)) continue;
        walk(x, path ? `${path}.${k}` : k);
      }
  };
  walk(doc, "");
  return found;
};

// One line per finding, for the commit hook.
export const peopleFindingLine = (f: PeopleFinding): string =>
  `${f.kind === "email" ? "An email address" : f.kind === "handle" ? "What may be a person's handle" : "What may be a quote with a person's name on it"} in the .tract file (${f.path}): ${f.found.length > 80 ? `${f.found.slice(0, 77)}…` : f.found}. People stay out of git: keep them in Cofork, and leave the file to the market.`;
