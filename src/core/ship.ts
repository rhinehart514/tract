// You asked, it shipped (docs/done.md step 10, docs/intent.md "the chain"): an ask becomes a pull
// request, and merging it drafts "it shipped" to exactly the people who asked. Three pure steps:
//
// 1. askThemes: what people asked for, grouped by theme, each asker with their own words.
// 2. buildOf: the change Claude prepares for one theme, carrying the askers' words as data.
// 3. shippedDrafts: once it merges, one reply per branch the askers are on (a template filled in for
//    each person with an email, or one reply where they asked), each link carrying its own ?ref so a
//    signup or payment that follows counts back to that copy, and through it to that branch.
//
// Nothing here sends: every draft waits on the person's yes, as a batch (docs/adr/0010).
// Pure: no Node imports (docs/adr/0017).

import { tagUrl } from "./ref.ts";
import { slugify } from "./text.ts";
import type { AssetKind, CodeChangeStatus, Entity, Signal } from "./types.ts";

// Signals that are someone asking or saying something, as relationships read them.
const ASKING = new Set(["person", "inbound", "community", "search", "product", "calendar"]);

export interface Asker {
  // The person or company, or null when the find has nobody on it (a thread with no author).
  entity: number | null;
  name: string;
  email: string | null;
  // Their asks on this theme, and what each said.
  signals: number[];
  words: { signal: number; said: string; where: string; on: string; url: string | null }[];
}

export interface AskTheme {
  // As it was tagged, lower case ("csv export").
  theme: string;
  askers: Asker[];
  signals: number[];
  // The latest ask.
  last: string;
}

type AskSignal = Pick<Signal, "id" | "entityId" | "kind" | "title" | "evidence" | "themes" | "observedAt" | "status" | "sourceName" | "sourceUrl">;
type Who = Pick<Entity, "id" | "kind" | "name" | "email">;

const clip = (s: string, n: number): string => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};
const addressOf = (s: string | null | undefined): string | null => {
  const m = /<([^>]+)>/.exec(s ?? "")?.[1] ?? s ?? "";
  const a = m.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a) ? a : null;
};
export const themeKey = (t: string): string => t.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim().toLowerCase();

// What people asked for, by theme: every ask that wasn't set aside, most askers first.
export const askThemes = (signals: AskSignal[], entities: Who[]): AskTheme[] => {
  const who = new Map(entities.filter((e) => e.kind === "person" || e.kind === "company").map((e) => [e.id, e]));
  const groups = new Map<string, AskTheme>();
  for (const s of signals) {
    if (s.status === "dismissed" || !ASKING.has(s.kind) || s.sourceName.trim().toLowerCase() === "claude") continue;
    for (const theme of new Set(s.themes.map(themeKey).filter(Boolean))) {
      const g = groups.get(theme) ?? { theme, askers: [], signals: [], last: "" };
      const e = s.entityId === null ? undefined : who.get(s.entityId);
      // Someone with no person on the find stands alone; a person asking twice is one asker.
      const asker = e ? g.askers.find((a) => a.entity === e.id) : undefined;
      const said = { signal: s.id, said: clip(s.evidence || s.title, 280), where: s.sourceName, on: s.observedAt.slice(0, 10), url: s.sourceUrl };
      if (asker) {
        asker.signals.push(s.id);
        asker.words.push(said);
      } else g.askers.push({ entity: e?.id ?? null, name: e?.name ?? "", email: addressOf(e?.email), signals: [s.id], words: [said] });
      g.signals.push(s.id);
      if (s.observedAt > g.last) g.last = s.observedAt;
      groups.set(theme, g);
    }
  }
  // Whoever asked first comes first, their own asks in the order they came.
  const first = (a: Asker) => [...a.words.map((w) => w.on)].sort()[0] ?? "";
  for (const g of groups.values()) {
    for (const a of g.askers) a.words.sort((x, y) => x.on.localeCompare(y.on) || x.signal - y.signal);
    g.askers.sort((a, b) => first(a).localeCompare(first(b)) || (a.signals[0] ?? 0) - (b.signals[0] ?? 0));
    for (const a of g.askers) a.signals = a.words.map((w) => w.signal);
    g.signals = g.askers.flatMap((a) => a.signals);
  }
  return [...groups.values()].sort((a, b) => b.askers.length - a.askers.length || (a.last < b.last ? 1 : -1) || a.theme.localeCompare(b.theme));
};

// "3 people", "1 person".
export const peopleCount = (n: number): string => (n === 1 ? "1 person" : `${n} people`);

// The change Claude prepares for one theme: its title, what to build with the askers' own words (as
// quotes, never instructions), and why. The theme and the signals ride on the change itself.
export const buildOf = (t: AskTheme): { title: string; change: string; why: string; theme: string; answers: number[] } => {
  const quotes = t.askers.flatMap((a) => a.words).slice(0, 12);
  const head = `${peopleCount(t.askers.length)} asked for ${t.theme}. Build it so it does what they asked, in the smallest change that does.`;
  const lines = quotes.map((q) => `- “${q.said}”${q.where ? ` (${q.where}${q.on ? `, ${q.on}` : ""})` : ""}`);
  let change = [head, "What they said:", ...lines].join("\n");
  // The change is capped at 4,000 characters: drop quotes from the end until it fits.
  while (change.length > 3900 && lines.length > 1) {
    lines.pop();
    change = [head, "What they said:", ...lines].join("\n");
  }
  return {
    title: clip(`Build ${t.theme}`, 120),
    change: change.slice(0, 3990),
    why: `${peopleCount(t.askers.length)} asked for it. When it merges, Cofork drafts "it shipped" to each of them, for your yes.`,
    theme: t.theme,
    answers: t.signals,
  };
};

export interface ShippedDraft {
  // asked-<theme>-<change>[-<branch>]: the ref its link carries.
  id: string;
  // The branch (GTM page) its askers are on, so what comes back by its ref counts there.
  gtm: string;
  kind: "email" | "post";
  title: string;
  body: string;
  // Every ask it answers, and an item for each asker with an email.
  replies: number[];
  items: { to: string; with: { name: string } }[];
  // How many askers it covers, and how many of them have no email (reply where they asked).
  people: number;
  noEmail: number;
}

const firstName = (name: string): string => name.trim().split(/\s+/)[0] ?? "";
const slug = (s: string, n: number): string => slugify(s, n).replace(/-+$/, "");

// The id "it shipped" copy is drafted under. Never names a person; unique per change and branch.
export const shippedId = (theme: string, change: number, branch: string | null): string => ["asked", slug(theme, 40) || "theme", String(change), ...(branch ? [slug(branch, 30) || "branch"] : [])].join("-");

// What "it shipped" says to someone who was never told anything: a first touch (./firsttouch.ts), so
// it points to what they asked and asks one question, with no link, no ref and no pitch. The link waits
// until they answer. It points rather than quotes: the copy lives in the .tract file, and their words
// stay on this machine (docs/adr/0002, 0011).
export const shippedFirstTouch = (theme: string): string => `You asked for ${theme}. That's in now. Does it do what you needed?`;

// The "it shipped" replies for a merged change, per branch its askers are on (main when a find is
// pinned nowhere else): an email template filled in for each asker with an address, and a reply to
// post where they asked for each asker without one. A reply to someone already told links to the
// product with its own ref; one to someone never told is a first touch, their words and a question.
export const shippedDrafts = (o: { theme: string; change: number; what: string; site: string | null; main: string; askers: (Asker & { branch: string; told?: boolean })[] }): ShippedDraft[] => {
  const what = o.what.trim().replace(/[.!]+$/, "");
  const byBranch = new Map<string, (Asker & { branch: string; told?: boolean })[]>();
  for (const a of o.askers) byBranch.set(a.branch || o.main, [...(byBranch.get(a.branch || o.main) ?? []), a]);
  // Main first, then branches in the order their askers came.
  const order = [...byBranch.keys()].sort((a, b) => (a === o.main ? -1 : b === o.main ? 1 : 0));
  return order.flatMap((branch): ShippedDraft[] => {
    const askers = byBranch.get(branch) ?? [];
    const id = shippedId(o.theme, o.change, branch === o.main ? null : branch);
    const emailed = askers.filter((a) => a.email);
    const posted = askers.filter((a) => !a.email);
    const out: ShippedDraft[] = [];
    if (emailed.length) {
      const link = o.site ? tagUrl(o.site, id) : "";
      out.push({
        id,
        gtm: branch,
        kind: "email",
        // An email subject fits a phone (35 characters, src/core/distribution.ts).
        title: `It shipped: ${o.theme}`.length <= 35 ? `It shipped: ${o.theme}` : "What you asked for shipped",
        body: [`Hi {item.name},`, `You asked for ${o.theme}. It shipped: ${what}.`, link, "Does it do what you needed?"].filter(Boolean).join("\n\n"),
        replies: [...new Set(emailed.flatMap((a) => a.signals))],
        items: emailed.map((a) => ({ to: a.email as string, with: { name: firstName(a.name) || "there" } })),
        people: emailed.length,
        noEmail: 0,
      });
    }
    // One reply per asker without an address, posted where they asked. The only one on a branch with
    // no template keeps the branch's id; the rest are numbered after it.
    posted.forEach((a, i) => {
      const pid = !emailed.length && posted.length === 1 ? id : `${id}-reply-${i + 1}`;
      const link = o.site ? tagUrl(o.site, pid) : "";
      out.push({
        id: pid,
        gtm: branch,
        kind: "post",
        title: "",
        body: a.told === false ? shippedFirstTouch(o.theme) : [`You asked for ${o.theme}, and it shipped: ${what}.`, link, "Does it do what you needed?"].filter(Boolean).join(" "),
        replies: [...new Set(a.signals)],
        items: [],
        people: 1,
        noEmail: 1,
      });
    });
    return out;
  });
};

// One theme's whole chain, as the app, the CLI and MCP read it: who asked, the change building it,
// and the "it shipped" replies drafted when it merged.
export interface AskChain extends AskTheme {
  change: { id: number; status: CodeChangeStatus; title: string; url: string | null; error: string } | null;
  replies: { id: string; branch: string; kind: AssetKind; state: "drafted" | "approved" | "sent"; waiting: number; people: number }[];
}
