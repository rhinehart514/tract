// Whose words these are: one person, however many ways and times what they said was kept. Pure.
// Two names are one person only when that's sure: the same handle on the same site, or the same name
// from the same place when there's no page. A name with a space in it is a display name, which two
// people can share, so on the web it takes the same page. Unsure stays two.

export interface Saying {
  // The address of what was kept: the proof, never copied or changed here.
  at: string;
  who: string;
  url: string | null;
  // Where it was read, as whoever kept it put it.
  from: string;
  words: string;
  note: string;
  day: string;
  // The person it's already tied to in the store, when it is.
  entity: number | null;
  // A person wrote it down themselves, so it needs no page to stand on.
  vouched?: boolean;
  // Whether a page has these words and this name on it. Null until somebody has looked.
  check?: Held | null;
}
// "missing": the page is there and the words or the name aren't. "unread": it didn't open. "nowhere": no page was given.
export interface Held {
  state: "found" | "missing" | "unread" | "nowhere";
  why: string;
  // The page has their name, whatever else is or isn't on it: enough for a business found in a list, which said nothing.
  named?: boolean;
}
export interface Someone {
  entity: number | null;
  name: string;
  // Oldest first, the same words on the same page once.
  sayings: Saying[];
  // Everything kept about them, repeats too: any of these addresses finds them.
  all: Saying[];
  // Looked at and not one that counts, by whom and why. Kept, so nobody finds them again as new.
  out?: { why: string; by: string; day: string };
}

const SAME_SITE: Record<string, string> = { "twitter.com": "x.com" };
export const siteOf = (url: string | null): string => {
  if (!url || !URL.canParse(url)) return "";
  const host = new URL(url).hostname.toLowerCase().replace(/^(?:www|old|new|m|mobile)\./, "");
  return SAME_SITE[host] ?? host;
};
// "@dana", "u/dana" and "dana (HN, 2026-02-24)" are dana.
export const nameOf = (who: string): string => {
  const s = who.replace(/\s+/g, " ").trim();
  return s.replace(/\s*\([^()]*\)$/, "").replace(/^(?:\/?u\/|@)(?=\S)/i, "").trim() || s;
};
const pageOf = (url: string): string => {
  const u = new URL(url);
  return `${siteOf(url)}${u.port ? `:${u.port}` : ""}${u.pathname.replace(/\/$/, "")}${u.search}${u.hash}`;
};
// A handle is one person's on its site.
export const isHandle = (name: string): boolean => name !== "" && !/\s/.test(name);
export const markOf = (s: Pick<Saying, "who" | "url" | "from">): string => {
  const name = nameOf(s.who).toLowerCase();
  const site = siteOf(s.url);
  if (!site || !s.url) return JSON.stringify(["from", s.from.trim().toLowerCase(), name]);
  return JSON.stringify(isHandle(name) ? ["site", site, name] : ["page", pageOf(s.url), name]);
};
const plain = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
// The same page, and one's words inside the other's: kept twice.
export const sameSaying = (a: Pick<Saying, "url" | "words">, b: Pick<Saying, "url" | "words">): boolean => {
  if ((a.url && URL.canParse(a.url) ? pageOf(a.url) : a.url) !== (b.url && URL.canParse(b.url) ? pageOf(b.url) : b.url)) return false;
  const [x, y] = [plain(a.words), plain(b.words)];
  return x.includes(y) || y.includes(x);
};

// What the best thing kept about somebody stands on: one that holds is enough. Null when nobody has looked yet.
export const heldOf = (p: Pick<Someone, "all">): Held | null => {
  const checks = p.all.map((s): Held | null => (s.vouched ? { state: "found", why: "" } : (s.check ?? null)));
  const is = (state: Held["state"]) => checks.find((c) => c?.state === state);
  return is("found") ?? (checks.includes(null) ? null : (is("unread") ?? is("nowhere") ?? is("missing") ?? null));
};

// In the order they were first kept.
export const someonesOf = (sayings: Saying[]): Someone[] => {
  const out: Someone[] = [];
  const byMark = new Map<string, Someone>();
  const byEntity = new Map<number, Someone>();
  // Those the store already ties to a person first, so what was only said joins them.
  for (const s of [...sayings.filter((x) => x.entity !== null), ...sayings.filter((x) => x.entity === null)]) {
    const mark = markOf(s);
    let p = s.entity === null ? byMark.get(mark) : byEntity.get(s.entity);
    if (!p) out.push((p = { entity: s.entity, name: nameOf(s.who), sayings: [], all: [] }));
    if (s.entity !== null) byEntity.set(s.entity, p);
    if (!byMark.has(mark)) byMark.set(mark, p);
    p.all.push(s);
  }
  for (const p of out)
    for (const s of [...p.all].sort((a, b) => a.day.localeCompare(b.day))) {
      const i = p.sayings.findIndex((x) => sameSaying(x, s));
      const had = p.sayings[i];
      if (!had) p.sayings.push(s);
      // The fuller of the two is the one shown.
      else if (s.words.length > had.words.length) p.sayings[i] = { ...s, note: s.note || had.note };
      else if (!had.note && s.note) p.sayings[i] = { ...had, note: s.note };
    }
  return out;
};
