// Subjects: the real things a go-to-market is about (a group of buyers, a rival, a partner, a
// channel, a market), each kept once with a stable id (docs/adr/0012). Cards, rule scopes, claims and
// copy reference them by id; none of them owns the thing. Pure, so the web app can use it too.

import { aSubjectKind, CHANNELS, type ArchNode, type ChannelId, type NodeKind, type Subject, type SubjectKind } from "./types.ts";

// The cards that show a subject, and the kind of subject each shows.
export const SUBJECT_OF_CARD: Partial<Record<NodeKind, SubjectKind>> = { audience: "audience", competitor: "rival", partner: "partner" };
export const showsSubject = (k: NodeKind): boolean => k in SUBJECT_OF_CARD;

// A site's domain without "www.", lowercase: the external id two records of one company share.
export const domainOf = (url: string | null | undefined): string | null => {
  if (!url?.trim()) return null;
  try {
    const host = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`).hostname.toLowerCase();
    return host.replace(/^www\./, "") || null;
  } catch {
    return null;
  }
};

export const slugOf = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "") || "subject";

const norm = (s: string): string => s.trim().toLowerCase().replace(/\s+/g, " ");

// A subject by its id, an id it was merged from, or its name (any case). Null when none is.
export const findSubject = (subjects: readonly Subject[], ref: string | null | undefined): Subject | null => {
  const r = ref?.trim();
  if (!r) return null;
  return subjects.find((s) => s.id === r) ?? subjects.find((s) => s.mergedFrom?.some((m) => m.id === r)) ?? subjects.find((s) => norm(s.name) === norm(r)) ?? null;
};

// An id no subject uses (as its own or one it was merged from).
export const freeSubjectId = (subjects: readonly Subject[], base: string): string => {
  const taken = new Set(subjects.flatMap((s) => [s.id, ...(s.mergedFrom ?? []).map((m) => m.id)]));
  const root = slugOf(base);
  if (!taken.has(root)) return root;
  for (let n = 2; ; n++) if (!taken.has(`${root}-${n}`)) return `${root}-${n}`;
};

export const isChannelId = (s: string | undefined): s is ChannelId => !!s && (CHANNELS as readonly string[]).includes(s);

// What a card shows of its subject: its name, line and address.
export const cardText = (s: Subject): Pick<ArchNode, "label" | "notes" | "url"> => ({ label: s.name, notes: s.about, url: s.url });

// The subject a card would make: its label, line and address, with the address's domain.
export const subjectFromCard = (n: Pick<ArchNode, "label" | "notes" | "url">, id: string, kind: SubjectKind): Subject => {
  const domain = domainOf(n.url);
  return { id, kind, name: n.label.trim() || id, ...(n.notes?.trim() ? { about: n.notes.trim() } : {}), ...(n.url ? { url: n.url } : {}), ...(domain ? { domain } : {}) };
};

// Everything that references subjects, in one shape so a merge moves every reference at once.
export interface SubjectRefs<N extends Pick<ArchNode, "subject" | "audience"> = ArchNode, R extends { scope: string } = { scope: string }, C extends { subject?: string } = { subject?: string }> {
  subjects: Subject[];
  boards: { nodes: N[] }[];
  rules: R[];
  claims: C[];
}

// Fold `from` into `into`: every card, audience link, rule scope and claim that pointed at `from`
// points at `into`; `into` keeps its own name and takes what it was missing (a line, an address);
// `from` goes, and its id (and any it had absorbed) stays in `into`'s history, so it still resolves.
// Only two subjects of the same kind are the same thing.
// Cards that pointed at `from` (as their subject or their audience) point at `into`.
export const moveSubject = <N extends Pick<ArchNode, "subject" | "audience">>(nodes: N[], from: string, into: string): N[] =>
  nodes.map((n) => (n.subject === from || n.audience === from ? { ...n, ...(n.subject === from ? { subject: into } : {}), ...(n.audience === from ? { audience: into } : {}) } : n));

export const mergeSubjects = <N extends Pick<ArchNode, "subject" | "audience">, R extends { scope: string }, C extends { subject?: string }>(w: SubjectRefs<N, R, C>, fromId: string, intoId: string, on: string): SubjectRefs<N, R, C> => {
  const from = w.subjects.find((s) => s.id === fromId);
  const into = w.subjects.find((s) => s.id === intoId);
  if (!from) throw new Error(`No subject "${fromId}".`);
  if (!into) throw new Error(`No subject "${intoId}".`);
  if (from.id === into.id) throw new Error("That's the same subject.");
  if (from.kind !== into.kind) throw new Error(`"${from.name}" is ${aSubjectKind(from.kind)} and "${into.name}" is ${aSubjectKind(into.kind)}: only two of the same kind can be one.`);
  const merged: Subject = {
    ...into,
    ...(!into.about && from.about ? { about: from.about } : {}),
    ...(!into.url && from.url ? { url: from.url } : {}),
    ...(!into.domain && from.domain ? { domain: from.domain } : {}),
    ...(!into.channel && from.channel ? { channel: from.channel } : {}),
    mergedFrom: [...(into.mergedFrom ?? []), ...(from.mergedFrom ?? []), { id: from.id, name: from.name, on }],
  };
  return {
    subjects: w.subjects.filter((s) => s.id !== from.id).map((s) => (s.id === into.id ? merged : s)),
    boards: w.boards.map((b) => ({ ...b, nodes: moveSubject(b.nodes, from.id, into.id) })),
    rules: w.rules.map((r) => (r.scope === `audience:${from.id}` ? { ...r, scope: `audience:${into.id}` } : r)),
    claims: w.claims.map((c) => (c.subject === from.id ? { ...c, subject: into.id } : c)),
  };
};

// Pairs that look like one thing written twice: the same kind with the same name, the same domain,
// or ids that differ only by a plural ("agency-owner", "agency-owners"). Agents propose merging
// them; a person decides.
export const likelySame = (subjects: readonly Subject[]): [string, string][] => {
  const stem = (id: string) => id.replace(/(es|s)$/, "");
  const out: [string, string][] = [];
  subjects.forEach((a, i) => {
    for (const b of subjects.slice(i + 1)) {
      if (a.kind !== b.kind) continue;
      if (norm(a.name) === norm(b.name) || (a.domain && a.domain === b.domain) || stem(a.id) === stem(b.id)) out.push([a.id, b.id]);
    }
  });
  return out;
};

// What's wrong with the cards' references, for a board an agent sends: a reference to no subject
// with no label to make one from, or to a subject of another kind.
export const subjectProblems = (nodes: readonly Pick<ArchNode, "id" | "kind" | "label" | "subject">[], subjects: readonly Subject[]): string[] =>
  nodes.flatMap((n) => {
    if (!n.subject) return [];
    const want = SUBJECT_OF_CARD[n.kind];
    if (!want) return [`Card "${n.id}" is a ${n.kind}: only audience, competitor and partner cards reference a subject.`];
    const s = findSubject(subjects, n.subject);
    if (!s) return n.label?.trim() ? [] : [`Card "${n.id}" references "${n.subject}", which isn't a subject. Subjects: ${subjects.map((x) => x.id).join(", ") || "none yet"}.`];
    return s.kind === want ? [] : [`Card "${n.id}" is a ${n.kind} card but "${s.id}" is ${aSubjectKind(s.kind)}.`];
  });
