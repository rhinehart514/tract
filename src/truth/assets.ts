// Every word that goes out, kept in the .tract file: the hero, pricing, a page, the
// changelog (published into a repo file, so going live is a commit you can read) and
// posts and emails (delivered by the person: Cofork never sends). A person writes and
// edits it; an agent only ever leaves a suggestion beside it. Approving binds to the
// exact words and recipient. A fact the code doesn't back can never be approved past;
// a word or length limit can, with a reason.
//
// Words keep their named values as references ({price}, {fact-id}); they're filled in, from the
// offer of the GTM the copy is for, whenever the words are read, checked, published or sent. An
// approval keeps what each value said, so a change to one asks for a fresh look.
//
// The yes takes three forms (docs/adr/0010): per piece, a template approved once after its sample,
// or merging a pull request Cofork opened through the person's own gh.
//
// Who it goes to never goes in git (docs/adr/0002, 0011): an email's recipient and a template's items
// (their fill-ins, and each one's approval, hold and send) live in Postgres (./recipients.ts). The file
// keeps the words, the approval's hash (which still binds the recipient) and counts. A file from before
// has its people moved there, then taken out of it.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, normalize, relative, sep } from "node:path";
import { renderCitations } from "../core/claimtext.ts";
import { citedValues, namedValues, type NamedValue } from "../core/offers.ts";
import { tagLinks } from "../core/ref.ts";
import type { WorkspaceStore } from "../core/store.ts";
import { slugify } from "../core/text.ts";
import type { Asset, AssetItem, AssetKind } from "../core/types.ts";
import { GtmError } from "../shared/errors.ts";
import { boardsOf, offerParts, readDoc, updateDoc, type Cofork } from "./files.ts";
import { teammateName, teammateYes } from "./team.ts";
import { openPullRequest, type GhRun, type PullRequestLook } from "./pullrequest.ts";
import { NOBODY, peopleOf, setPeople, type Item, type People } from "./recipients.ts";
import { adoptYeses, copyYeses, recordYes, type Yes } from "./yeses.ts";

type Stored = Cofork["assets"][string];

// Where one product's copy lives: its .tract file and, for the people it goes to, the store.
export type CopyPlace = { db: WorkspaceStore; product: string; file: string };

// The recipient counts too: the same words to someone else need a new yes.
export const assetHash = (title: string, body: string, to?: string): string =>
  createHash("sha256")
    .update(`${title.trim()}\n${body.trim()}${to?.trim() ? `\n${to.trim().toLowerCase()}` : ""}`)
    .digest("hex")
    .slice(0, 16);

// Kinds a person delivers themselves; the rest publish into a repo file.
export const DELIVERED: ReadonlySet<AssetKind> = new Set(["post", "email"]);
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// The named values copy on each GTM can use, read from the file: the facts by id and the offer lines
// ({price}, {promise}, {offer}, and each GTM's as {price.<gtm>}).
export const valuesOf = (d: Cofork): ((gtm: string | null | undefined) => NamedValue[]) => {
  const { base, gtms } = offerParts(d);
  const src = { claims: d.facts.filter((f) => !f.kind || f.kind === "fact").map((f) => ({ id: f.id.toLowerCase(), text: f.says })), primaryPromise: base.promise, offer: base.offer, price: base.price, gtms };
  return (gtm) => namedValues(src, gtm);
};

// A template item's own values: {item.name} from what fills it in, {item.to} from its recipient.
export const itemValues = (i: { to?: string | null; with: Record<string, string> }): NamedValue[] => [...Object.entries(i.with).map(([k, v]) => ({ id: `item.${k.toLowerCase()}`, text: v })), ...(i.to ? [{ id: "item.to", text: i.to }] : [])];

// Items of a template that leave one of its {item.…} names empty, each with the names it leaves:
// those words would go out with braces in them for that one person.
export const itemsMissing = (text: string, items: { key: string; to?: string | null; with: Record<string, string> }[]): { key: string; to: string | null; missing: string[] }[] => {
  const named = [...new Set([...text.matchAll(/\{(item\.[a-z0-9_-]+)\}/gi)].map((m) => (m[1] ?? "").toLowerCase()))];
  if (!named.length) return [];
  return items.flatMap((i) => {
    const has = new Set(itemValues(i).filter((v) => v.text.trim()).map((v) => v.id));
    const missing = named.filter((n) => !has.has(n)).map((n) => `{${n}}`);
    return missing.length ? [{ key: i.key, to: i.to ?? null, missing }] : [];
  });
};

const fillIn = (text: string, values: NamedValue[]): string => (/\{[a-z0-9_.-]+\}/i.test(text) ? renderCitations(text, values) : text);
// A template item's words: its own fill-ins first, then every named value, so a fact or price named
// inside a fill-in ("… {agents-cant-send}") is filled in too instead of going out in braces.
export const fillItem = (text: string, item: { to?: string | null; with: Record<string, string> }, values: NamedValue[]): string => fillIn(fillIn(text, itemValues(item)), values);

// The items a person reads before approving a template: all of them up to three, else the first, the
// middle and the last, so the sample spans the list.
export const sampleOf = (keys: string[]): string[] => (keys.length <= 3 ? keys : [...new Set([keys[0], keys[Math.floor(keys.length / 2)], keys[keys.length - 1]])].filter((k): k is string => Boolean(k)));

// What approving a template touches, in one sentence, and that a send can't be taken back.
export const touchesOf = (kind: AssetKind, items: { to?: string | null }[]): string => {
  const n = items.length;
  const people = new Set(items.map((i) => i.to?.trim().toLowerCase()).filter(Boolean)).size;
  if (kind === "email") return `This approves ${n} email${n === 1 ? "" : "s"} to ${people} ${people === 1 ? "person" : "people"}, each sent from your own account. Sends can't be undone.`;
  return `This approves ${n} post${n === 1 ? "" : "s"} you put out yourself. Sends can't be undone.`;
};

// Recorded yeses by copy id, then by the words' hash (./yeses.ts).
type Yeses = Map<string, Map<string, Yes>>;

const toAsset = (id: string, a: Stored, values: NamedValue[], p: People = NOBODY, yeses: Yeses = new Map()): Asset => {
  const hash = assetHash(a.title, a.body, p.to);
  const shown = { title: fillIn(a.title, values), body: fillIn(a.body, values) };
  const used = citedValues(`${a.title}\n${a.body}`, values);
  const current = (vid: string) => values.find((v) => v.id === vid)?.text ?? "";
  // An approval only counts for the words it was given to, and for what each value they name said then,
  // and only when Cofork recorded the yes: the file's hash alone can be written by anyone.
  const written = a.approved && a.approved.hash === hash ? a.approved : null;
  const bound = written && yeses.get(id)?.has(written.hash) ? written : null;
  const outside = written && !bound ? { hash: written.hash, on: written.on } : null;
  const lapsed = Object.entries(bound?.values ?? {}).flatMap(([vid, was]) => (current(vid) === was ? [] : [{ id: vid, was, now: current(vid) }]));
  const approved = bound && !lapsed.length ? bound : null;
  const items = p.items.map((i): AssetItem => {
    const title = fillItem(a.title, i, values);
    const body = fillItem(a.body, i, values);
    const h = assetHash(title, body, i.to);
    // An item's own yes counts only while the template's does.
    const t = approved?.template;
    const state = i.delivered ? "sent" : t && i.approved === h ? "approved" : t && i.held.length ? "held" : "waiting";
    return { key: i.key, to: i.to ?? null, with: i.with, title, body, hash: h, state, why: state === "held" ? i.held : [], delivered: i.delivered ?? null };
  });
  return {
    id,
    kind: a.kind,
    card: a.card ?? null,
    title: a.title,
    body: a.body,
    file: a.file ?? null,
    approved: approved ? { hash: approved.hash, on: approved.on, ...(approved.override ? { override: approved.override } : {}), ...(approved.by ? { by: approved.by } : {}) } : null,
    ...(outside ? { outside } : {}),
    published: a.published ?? null,
    suggested: a.suggested ? { title: a.suggested.title, body: a.suggested.body, why: a.suggested.why, by: a.suggested.by, at: a.suggested.at, stale: a.suggested.base !== hash, shown: { title: fillIn(a.suggested.title, values), body: fillIn(a.suggested.body, values) } } : null,
    hash,
    to: p.to ?? null,
    replies: a.replies ?? [],
    delivered: a.delivered ?? null,
    gtm: a.gtm ?? null,
    shown,
    reads: assetHash(shown.title, shown.body, p.to),
    values: used.map((v) => ({ id: v.id, text: v.text })),
    lapsed,
    items,
    template: items.length ? { sample: sampleOf(items.map((i) => i.key)), touches: touchesOf(a.kind, p.items) } : null,
    pr: a.pr ?? null,
  };
};

const get = (d: Cofork, id: string): Stored => {
  const a = d.assets[id];
  if (!a) throw new GtmError(`No copy called "${id}".`, 404, "no_asset");
  return a;
};

// One piece of copy, filled in with the values of its own GTM.
const one = (d: Cofork, people: Map<string, People>, id: string, yeses: Yeses): Asset => toAsset(id, get(d, id), valuesOf(d)(get(d, id).gtm), people.get(id), yeses);

// ------------------------------------------------------------------ people out of the file

// How older files keyed an item: by its recipient, spelled out.
const oldKeyOf = (to: string): string => slugify(to);
// An item's key from its recipient: the same person keeps the same key, and the key doesn't say who.
const keyOf = (to: string): string => `to-${createHash("sha256").update(to.trim().toLowerCase()).digest("hex").slice(0, 10)}`;

// What an older file holds of a copy's people, or null when it holds none.
const heldIn = (a: Stored) => {
  const t = a.approved?.template;
  return a.to || a.items?.length || t?.items || t?.held ? JSON.stringify([a.to, a.items, t?.items, t?.held]) : null;
};

// Moves every recipient and item an older file holds into the store, then takes them out of the file.
// The file is only changed once the store has them, and only where it still says what was moved.
const adopt = async (c: CopyPlace): Promise<void> => {
  const d = readDoc(c.file);
  const moving = Object.entries(d.assets).filter(([, a]) => heldIn(a));
  if (!moving.length) return;
  const have = await peopleOf(c.db, c.product);
  const keys = new Map<string, Map<string, string>>();
  await c.db.tx(async () => {
    for (const [id, a] of moving) {
      const t = a.approved?.template;
      const was = have.get(id);
      const renamed = new Map<string, string>();
      const items = (a.items ?? []).map((i): Item => {
        const key = i.to && i.key === oldKeyOf(i.to) ? keyOf(i.to) : i.key;
        renamed.set(i.key, key);
        const kept = was?.items.find((w) => w.key === key);
        const approved = t?.items?.[i.key] ?? kept?.approved;
        const delivered = i.delivered ?? kept?.delivered;
        return { key, ...(i.to ? { to: i.to } : {}), with: i.with, ...(delivered ? { delivered } : {}), ...(approved ? { approved } : {}), held: t?.held?.[i.key] ?? kept?.held ?? [] };
      });
      // Items the store has that the file doesn't are kept.
      for (const w of was?.items ?? []) if (!items.some((i) => i.key === w.key)) items.push(w);
      keys.set(id, renamed);
      await setPeople(c.db, c.product, id, { ...((a.to ?? was?.to) ? { to: a.to ?? was?.to } : {}), items: a.items ? items : (was?.items ?? []) });
    }
  });
  updateDoc(c.file, (x) => {
    for (const [id, a] of moving) {
      const now = x.assets[id];
      if (!now || heldIn(now) !== heldIn(a)) continue;
      const renamed = keys.get(id) ?? new Map<string, string>();
      const t = now.approved?.template;
      x.assets[id] = {
        ...now,
        to: undefined,
        items: undefined,
        ...(now.approved && t
          ? { approved: { ...now.approved, template: { sample: t.sample.map((k) => renamed.get(k) ?? k), touches: t.touches, count: t.count ?? { approved: Object.keys(t.items ?? {}).length, held: Object.keys(t.held ?? {}).length } } } }
          : {}),
      };
    }
  });
};

// The file and the people, read together, older files brought forward first.
// The first read after recording began grandfathers the approvals the file already holds (./yeses.ts).
const state = async (c: CopyPlace): Promise<{ doc: Cofork; people: Map<string, People>; yeses: Yeses }> => {
  await adopt(c);
  const doc = readDoc(c.file);
  await adoptYeses(c.db, c.product, () => Object.entries(doc.assets).flatMap(([id, a]) => (a.approved ? [{ id, hash: a.approved.hash }] : [])));
  const yeses = await copyYeses(c.db, c.product);
  // A teammate's yes that came through git counts as theirs (./team.ts).
  const repo = dirname(c.file);
  for (const [id, a] of Object.entries(doc.assets)) {
    if (!a.approved || yeses.get(id)?.has(a.approved.hash) || !teammateYes(repo, c.file, id, a.approved.hash, a.approved.by)) continue;
    yeses.set(id, (yeses.get(id) ?? new Map<string, Yes>()).set(a.approved.hash, { via: "teammate", flagged: false, at: a.approved.on }));
  }
  return { doc, people: await peopleOf(c.db, c.product), yeses };
};

// Records the person's yes to these words, and counts it in `yeses` at once.
const said = async (c: CopyPlace, yeses: Yeses, id: string, hash: string): Promise<void> => {
  const y = await recordYes(c.db, c.product, "copy", id, hash);
  yeses.set(id, (yeses.get(id) ?? new Map<string, Yes>()).set(hash, y));
};

// Where publishing may write: a plain relative path inside the repo, never into .git or
// over the .tract file itself, and never out through a symlinked folder.
export const checkTarget = (repo: string, file: string): string => {
  const f = file.trim();
  if (!f) throw new GtmError("Give the file to write to, like content/hero.md.", 400, "no_file");
  if (isAbsolute(f) || f.includes("\0")) throw new GtmError("Use a path inside the repo, like content/hero.md, not a full path.", 400, "bad_file");
  const rel = normalize(f);
  if (rel.startsWith("..") || rel.split(sep).includes("..")) throw new GtmError("That path leaves the repo. Use one inside it.", 400, "bad_file");
  if (rel.split(sep)[0] === ".git" || rel.endsWith(".tract")) throw new GtmError("Cofork won't write there. Pick a content file.", 400, "bad_file");
  const target = join(repo, rel);
  // The deepest folder that already exists must still be inside the repo once links are followed.
  let probe = dirname(target);
  while (!existsSync(probe)) probe = dirname(probe);
  const real = relative(realpathSync(repo), realpathSync(probe));
  if (real.startsWith("..") || isAbsolute(real)) throw new GtmError("That folder points outside the repo.", 400, "bad_file");
  return rel;
};

export const listAssets = async (c: CopyPlace): Promise<Asset[]> => {
  const { doc, people, yeses } = await state(c);
  const values = valuesOf(doc);
  return Object.entries(doc.assets).map(([id, a]) => toAsset(id, a, values(a.gtm), people.get(id), yeses));
};

// A template's items as a person or agent gives them: keys unique, recipients real addresses for email.
// An item already sent stays exactly as it went. An item keyed by its recipient keeps its key.
export type ItemInput = { key?: string; to?: string | null; with?: Record<string, string> };
const toItems = (kind: AssetKind, given: ItemInput[], was: Item[] = []): Item[] => {
  if (!DELIVERED.has(kind)) throw new GtmError("Only a post or an email can be a template filled in for many.", 400, "not_template");
  const keys = new Set<string>();
  const items = given.map((g, n): Item => {
    const base = slugify(g.key ?? (g.to?.trim() ? keyOf(g.to) : `item-${n + 1}`)) || `item-${n + 1}`;
    let key = base;
    for (let i = 2; keys.has(key); i++) key = `${base}-${i}`;
    keys.add(key);
    const to = g.to?.trim() || undefined;
    if (kind === "email" && to && !EMAIL.test(to)) throw new GtmError(`“${to}” isn't an email address.`, 400, "bad_recipient");
    const sent = was.find((w) => w.key === key && w.delivered);
    // An item's yes stays with its key: it binds the item's filled-in words, so a change takes it back.
    const kept = was.find((w) => w.key === key);
    return sent ?? { key, ...(to ? { to } : {}), with: Object.fromEntries(Object.entries(g.with ?? {}).map(([k, v]) => [k.toLowerCase(), v.trim()])), ...(kept?.approved ? { approved: kept.approved } : {}), held: kept?.held ?? [] };
  });
  // Sent items are never dropped from the record.
  return [...items, ...was.filter((w) => w.delivered && !keys.has(w.key))];
};

// A person's edit (or a new piece of copy). Changing the words takes back the approval
// on its own (the hash no longer matches); a suggestion stays, now marked as stale.
export const saveAsset = async (c: CopyPlace, repo: string, id: string, patch: { kind?: AssetKind; card?: string | null; title?: string; body?: string; file?: string | null; to?: string | null; items?: ItemInput[] | null }): Promise<Asset> => {
  const { people, yeses } = await state(c);
  const had = people.get(id) ?? NOBODY;
  let next = had;
  const d = updateDoc(c.file, (doc) => {
    const was = doc.assets[id];
    if (!was && !patch.kind) throw new GtmError("Say what kind of copy this is.", 400, "no_kind");
    if (patch.card && !boardsOf(doc).some((b) => b.nodes.some((n) => n.id === patch.card))) throw new GtmError(`No card "${patch.card}" on the board.`, 400, "no_card");
    if (was?.delivered) throw new GtmError("This one is out. Start a new one.", 409, "delivered");
    const file = patch.file === undefined ? was?.file : patch.file ? checkTarget(repo, patch.file) : undefined;
    const kind = patch.kind ?? was?.kind ?? "page";
    // A new piece starts with nobody: rows left from copy deleted under the same id don't carry over.
    const before = was ? had : NOBODY;
    const items = patch.items === undefined ? before.items : patch.items?.length ? toItems(kind, patch.items, before.items) : before.items.filter((i) => i.delivered);
    const to = patch.to === undefined ? before.to : patch.to?.trim() || undefined;
    next = { ...(to ? { to } : {}), items };
    doc.assets[id] = {
      ...was,
      kind,
      title: patch.title ?? was?.title ?? "",
      body: patch.body ?? was?.body ?? "",
      ...(patch.card === undefined ? {} : { card: patch.card ?? undefined }),
      // New copy is for the GTM its card is on, else the open one: it's checked against that GTM's offer,
      // and what comes back by its ref counts there.
      ...(was ? {} : { gtm: gtmOf(doc, patch.card) }),
      file,
    };
  });
  if (JSON.stringify(next) !== JSON.stringify(had)) await setPeople(c.db, c.product, id, next);
  people.set(id, next);
  return one(d, people, id, yeses);
};

// The GTM a card is on. A branch starts as a copy of main's board, so a card on the open one is the open one's.
const gtmOf = (doc: Cofork, card: string | null | undefined): string => (card && !doc.board.nodes.some((n) => n.id === card) ? doc.pages.find((p) => p.board?.nodes.some((n) => n.id === card))?.id : undefined) ?? doc.page;

// Claude's version, beside yours. Creating new copy this way leaves it empty until you accept.
export const suggestAsset = async (c: CopyPlace, repo: string, id: string, s: { kind?: AssetKind; card?: string | null; gtm?: string; file?: string | null; to?: string | null; replies?: number[]; items?: ItemInput[]; title: string; body: string; why: string; by: string }): Promise<Asset> => {
  if (!s.body.trim()) throw new GtmError("A suggestion needs the words.", 400, "empty");
  // A headline repeated as the body's first line would print twice.
  const title = s.title.trim();
  const body = title && s.body.trim().toLowerCase().startsWith(title.toLowerCase()) ? s.body.trim().slice(title.length).trim() : s.body.trim();
  if (!body) throw new GtmError("A suggestion needs words beyond the headline.", 400, "empty");
  const { people, yeses } = await state(c);
  let fresh: People | null = null;
  const d = updateDoc(c.file, (doc) => {
    const was = doc.assets[id];
    if (!was && !s.kind) throw new GtmError(`No copy "${id}" yet: give its kind (hero, pricing, page, post, email, changelog) to start it.`, 400, "no_kind");
    if (s.card && !boardsOf(doc).some((b) => b.nodes.some((n) => n.id === s.card))) throw new GtmError(`No card "${s.card}" on the board.`, 400, "no_card");
    if (was?.delivered) throw new GtmError(`"${id}" is already out. Suggest a new one under a new id.`, 409, "delivered");
    // New copy may name where it publishes (CHANGELOG.md), who an email goes to, the finds it
    // answers, and the items a template is filled in for; the person still reads and approves first.
    if (!was) fresh = { ...(s.to?.trim() ? { to: s.to.trim() } : {}), items: s.items?.length ? toItems(s.kind ?? "page", s.items) : [] };
    const base = was ?? {
      kind: s.kind ?? "page",
      title: "",
      body: "",
      ...(s.card ? { card: s.card } : {}),
      ...(s.file ? { file: checkTarget(repo, s.file) } : s.kind === "changelog" ? { file: "CHANGELOG.md" } : {}),
      ...(s.replies?.length ? { replies: s.replies } : {}),
      gtm: s.gtm ?? gtmOf(doc, s.card),
    };
    doc.assets[id] = { ...base, suggested: { title, body, why: s.why.trim(), by: s.by, at: new Date().toISOString(), base: assetHash(base.title, base.body, (fresh ?? people.get(id))?.to) } };
  });
  if (fresh) {
    await setPeople(c.db, c.product, id, fresh);
    people.set(id, fresh);
  }
  return one(d, people, id, yeses);
};

// Cofork's own draft of new copy, words in place (not a suggestion): the "it shipped" replies drafted
// the moment a change merges (src/core/ship.ts). For a GTM page other than the open one, so what comes
// back by its ref counts on that branch. Never over copy that exists: a draft never replaces words.
export const draftAsset = async (c: CopyPlace, id: string, s: { kind: AssetKind; gtm: string; title: string; body: string; replies: number[]; items: ItemInput[] }): Promise<Asset> => {
  const { people, yeses } = await state(c);
  const fresh: People = { items: s.items.length ? toItems(s.kind, s.items) : [] };
  const d = updateDoc(c.file, (doc) => {
    if (doc.assets[id]) throw new GtmError(`"${id}" is already drafted.`, 409, "exists");
    doc.assets[id] = { kind: s.kind, title: s.title, body: s.body, ...(s.replies.length ? { replies: s.replies } : {}), gtm: s.gtm };
  });
  await setPeople(c.db, c.product, id, fresh);
  people.set(id, fresh);
  return one(d, people, id, yeses);
};

export const decideSuggestion = async (c: CopyPlace, id: string, accept: boolean): Promise<Asset> => {
  const { people, yeses } = await state(c);
  const d = updateDoc(c.file, (doc) => {
    const a = get(doc, id);
    if (!a.suggested) throw new GtmError("There's no suggestion on this copy any more.", 409, "no_suggestion");
    doc.assets[id] = accept ? { ...a, title: a.suggested.title || a.title, body: a.suggested.body, suggested: undefined } : { ...a, suggested: undefined };
  });
  return one(d, people, id, yeses);
};

const snapshot = (a: Asset) => (a.values.length ? { values: Object.fromEntries(a.values.map((v) => [v.id, v.text])) } : {});

// `expect` is the hash the person saw: approving words that changed under them is refused, and so is
// approving when a value they name ({price}) changed since they read them (`reads`, the words as shown).
// `facts`: checks a fact fails, which nothing overrides. `limits`: word and length limits, which a
// reason can override. The approval keeps what each value said, so a later change asks for a fresh look.
export const approveAsset = async (c: CopyPlace, id: string, expect: string, failing: { facts: string[]; limits: string[] }, override?: string, reads?: string): Promise<Asset> => {
  const { people, yeses } = await state(c);
  let hash = "";
  const d = updateDoc(c.file, (doc) => {
    const a = get(doc, id);
    const now = one(doc, people, id, yeses);
    if (now.hash !== expect || (reads && now.reads !== reads)) throw new GtmError("The words changed since you read them. Read them again, then approve.", 409, "changed");
    if (now.items.length) throw new GtmError("This is a template: read its sample, then approve the template.", 409, "template");
    if (!a.body.trim()) throw new GtmError("There's nothing to approve yet.", 400, "empty");
    if (a.kind === "email" && !EMAIL.test(now.to ?? "")) throw new GtmError("Add the recipient's email.", 422, "no_recipient");
    if (failing.facts.length) throw new GtmError(`Fix these first: ${failing.facts.join("; ")}.`, 422, "claims_blocked");
    const reason = override?.trim();
    if (failing.limits.length && !reason) throw new GtmError(`${failing.limits.join("; ")}. Fix it, or approve anyway with a reason.`, 422, "limits_blocked");
    doc.assets[id] = { ...a, approved: { hash: now.hash, on: new Date().toISOString(), by: teammateName(dirname(c.file)), ...(failing.limits.length && reason ? { override: reason } : {}), ...snapshot(now) } };
    hash = now.hash;
  });
  await said(c, yeses, id, hash);
  return one(d, people, id, yeses);
};

// A template approved once (docs/adr/0010), after the person read its sample and what the yes touches.
// Every item is still checked: `failing` holds each item's failing checks by key, and an item with any
// comes back on its own while the rest are approved. Nothing is approved past a check in bulk. The file
// keeps the yes and its counts; which items it covered, and which it held back, stay with the people.
export const approveTemplate = async (c: CopyPlace, id: string, seen: { hash: string; sample: string[]; touches: string }, failing: Record<string, string[]>): Promise<{ asset: Asset; approved: string[]; held: { key: string; why: string[] }[] }> => {
  const { people, yeses } = await state(c);
  let approved: string[] = [];
  let held: { key: string; why: string[] }[] = [];
  let hash = "";
  let next: People = people.get(id) ?? NOBODY;
  const d = updateDoc(c.file, (doc) => {
    const a = get(doc, id);
    const now = one(doc, people, id, yeses);
    if (now.hash !== seen.hash) throw new GtmError("The words changed since you read them. Read the sample again, then approve.", 409, "changed");
    if (!now.items.length || !now.template) throw new GtmError("This isn't a template: approve the words themselves.", 409, "not_template");
    if (JSON.stringify(seen.sample) !== JSON.stringify(now.template.sample)) throw new GtmError("Read the sample first: it's what you're approving the rest by.", 409, "sample_unread");
    if (seen.touches !== now.template.touches) throw new GtmError("What this approval touches changed since you read it. Read it again.", 409, "changed");
    if (!a.body.trim()) throw new GtmError("There's nothing to approve yet.", 400, "empty");
    const open = now.items.filter((i) => i.state !== "sent");
    held = open.flatMap((i) => {
      const why = [...(failing[i.key] ?? []), ...(a.kind === "email" && !EMAIL.test(i.to ?? "") ? ["Add the recipient's email"] : [])];
      return why.length ? [{ key: i.key, why }] : [];
    });
    approved = open.filter((i) => !held.some((h) => h.key === i.key)).map((i) => i.key);
    if (!approved.length) throw new GtmError(`Every item fails a check. ${held[0]?.key}: ${held[0]?.why.join("; ")}.`, 422, "all_held");
    next = {
      ...next,
      items: next.items.map((i) => {
        if (i.delivered) return i;
        const why = held.find((h) => h.key === i.key)?.why ?? [];
        const h = now.items.find((x) => x.key === i.key)?.hash;
        return { ...i, approved: approved.includes(i.key) ? h : undefined, held: why };
      }),
    };
    doc.assets[id] = {
      ...a,
      approved: { hash: now.hash, on: new Date().toISOString(), by: teammateName(dirname(c.file)), ...snapshot(now), template: { sample: now.template.sample, touches: now.template.touches, count: { approved: approved.length, held: held.length } } },
    };
    hash = now.hash;
  });
  await setPeople(c.db, c.product, id, next);
  await said(c, yeses, id, hash);
  people.set(id, next);
  return { asset: one(d, people, id, yeses), approved, held };
};

// One item of a template approved on its own: a first touch, which a template's yes leaves out
// (docs/done.md step 6). `expect` is the hash of the item's words as the person read them; `failing`
// its failing checks, which nothing approves past. With no template yes yet, this one is it, for this
// one item: the others still wait for the template's yes.
export const approveItem = async (c: CopyPlace, id: string, key: string, expect: string, failing: string[]): Promise<Asset> => {
  const { people, yeses } = await state(c);
  let hash = "";
  let next: People = people.get(id) ?? NOBODY;
  const d = updateDoc(c.file, (doc) => {
    const a = get(doc, id);
    const now = one(doc, people, id, yeses);
    const it = now.items.find((i) => i.key === key);
    if (!it) throw new GtmError(`No item "${key}" in this copy.`, 404, "no_item");
    if (it.delivered) throw new GtmError("Already sent.", 409, "delivered");
    if (it.hash !== expect) throw new GtmError("The words changed since you read them. Read them again, then approve.", 409, "changed");
    if (a.kind === "email" && !EMAIL.test(it.to ?? "")) throw new GtmError("Add the recipient's email.", 422, "no_recipient");
    if (failing.length) throw new GtmError(`Fix these first: ${failing.join("; ")}.`, 422, "claims_blocked");
    const was = next.items.find((i) => i.key === key);
    const t = now.approved ? a.approved?.template : undefined;
    // With no template yes that counts, this item's is the only one: no other item rides on it.
    next = { ...next, items: next.items.map((i) => (i.key === key ? { ...i, approved: it.hash, held: [] } : t || i.delivered ? i : { ...i, approved: undefined })) };
    const count = { approved: (t?.count?.approved ?? 0) + (it.state === "approved" ? 0 : 1), held: Math.max(0, (t?.count?.held ?? 0) - (was?.held.length ? 1 : 0)) };
    doc.assets[id] = {
      ...a,
      approved: t && a.approved ? { ...a.approved, template: { ...t, count } } : { hash: now.hash, on: new Date().toISOString(), by: teammateName(dirname(c.file)), ...snapshot(now), template: { sample: [key], touches: touchesOf(a.kind, [{ to: it.to }]), count: { approved: 1, held: 0 } } },
    };
    hash = now.hash;
  });
  await setPeople(c.db, c.product, id, next);
  await said(c, yeses, id, hash);
  people.set(id, next);
  return one(d, people, id, yeses);
};

// The person sent a post or email themselves. Only the approved words count as sent. With `item`, one
// item of a template, approved with it.
export const deliverAsset = async (c: CopyPlace, id: string, via: "gmail" | "copied" | "seen", item?: string): Promise<Asset> => {
  const { doc, people, yeses } = await state(c);
  const a = one(doc, people, id, yeses);
  if (!DELIVERED.has(a.kind)) throw new GtmError("Publish this one into the repo instead.", 409, "publishes");
  if (item !== undefined) {
    const it = a.items.find((i) => i.key === item);
    if (!it) throw new GtmError(`No item "${item}" in this template.`, 404, "no_item");
    if (it.delivered) throw new GtmError("Already sent.", 409, "delivered");
    if (it.state !== "approved") throw new GtmError(it.state === "held" ? `This one was held back: ${it.why.join("; ")}.` : "Approve the template first. A change takes the approval back.", 409, "not_approved");
    const had = people.get(id) ?? NOBODY;
    const next = { ...had, items: had.items.map((i) => (i.key === item ? { ...i, delivered: { via, on: new Date().toISOString(), hash: it.hash } } : i)) };
    await setPeople(c.db, c.product, id, next);
    people.set(id, next);
    return one(doc, people, id, yeses);
  }
  const d = updateDoc(c.file, (x) => {
    const now = one(x, people, id, yeses);
    if (now.items.length) throw new GtmError("This is a template: send each item on its own.", 409, "template");
    if (now.delivered) throw new GtmError("Already sent.", 409, "delivered");
    if (!now.approved) throw new GtmError("Approve it first. Editing takes the approval back.", 409, "not_approved");
    x.assets[id] = { ...get(x, id), delivered: { via, on: new Date().toISOString(), hash: now.hash } };
  });
  return one(d, people, id, yeses);
};

const print = (text: string): string => createHash("sha256").update(text).digest("hex").slice(0, 16);

// The file's words: the copy as it reads, every named value filled in. A body that already opens with
// its own heading keeps it; the title isn't added twice. Every link carries the copy's ref (a Stripe
// Payment Link its client_reference_id too), so what comes back lands on these words. Tagging is the
// same on every publish: already-tagged links stay as they are.
export const fileText = (a: Pick<Asset, "id" | "shown">): string => {
  const heads = /^#{1,6}\s/.test(a.shown.body.trim());
  return tagLinks(`${a.shown.title.trim() && !heads ? `# ${a.shown.title.trim()}\n\n` : ""}${a.shown.body.trim()}\n`, a.id);
};

// Writes the approved words to the asset's file in the repo. Only the approved text goes out.
// A file that holds words Cofork didn't write (your own CHANGELOG.md, or edits made there since)
// is never overwritten unless the person says to replace it.
export const publishAsset = async (c: CopyPlace, repo: string, id: string, replace = false): Promise<Asset> => {
  const { doc, people, yeses } = await state(c);
  const now = one(doc, people, id, yeses);
  if (DELIVERED.has(now.kind)) throw new GtmError("A post or email isn't published into the repo: copy it, or put it in Gmail drafts.", 409, "delivered_kind");
  if (!now.approved) throw new GtmError(now.lapsed.length ? "A value in it changed since you approved it. Read it again, then approve." : "Approve it first. It changed since, or was never approved.", 409, "not_approved");
  if (!now.file) throw new GtmError("Choose the file in the repo to write it to first.", 400, "no_file");
  const rel = checkTarget(repo, now.file);
  const target = join(repo, rel);
  if (existsSync(target) && !replace) {
    const ours = now.published && now.published.file === rel && now.published.print === print(readFileSync(target, "utf8"));
    if (!ours) throw new GtmError(`${rel} already has words Cofork didn't write. Replace it with this copy, or publish to another file.`, 409, "file_changed");
  }
  const text = fileText(now);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
  const d = updateDoc(c.file, (x) => {
    const a = get(x, id);
    x.assets[id] = { ...a, published: { hash: now.hash, reads: now.reads, on: new Date().toISOString(), file: rel, print: print(text) } };
  });
  return one(d, people, id, yeses);
};

// Publish as a pull request (docs/adr/0010): Cofork writes the file on a new branch and opens a pull
// request through the person's own gh. Merging it is their yes for that file, so it needs no approval
// here, but a fact the code doesn't back still stops it (`facts`). Cofork never pushes to the default
// branch and never merges. The pull request's link is kept on the copy.
export const publishAsPullRequest = async (c: CopyPlace, repo: string, id: string, facts: string[], run?: GhRun): Promise<Asset> => {
  const { doc, people, yeses } = await state(c);
  const now = one(doc, people, id, yeses);
  if (DELIVERED.has(now.kind)) throw new GtmError("A post or email isn't published into the repo: copy it, or put it in Gmail drafts.", 409, "delivered_kind");
  if (!now.body.trim()) throw new GtmError("There's nothing to publish yet.", 400, "empty");
  if (!now.file) throw new GtmError("Choose the file in the repo to write it to first.", 400, "no_file");
  if (facts.length) throw new GtmError(`Fix these first: ${facts.join("; ")}.`, 422, "claims_blocked");
  // A pull request closed without merging can be opened again; one open or merged for these words can't.
  if (now.pr && now.pr.hash === now.reads && now.pr.state !== "closed") throw new GtmError(now.pr.state === "merged" ? `These words are already merged: ${now.pr.url}` : `There's already a pull request for these words: ${now.pr.url}`, 409, "pr_open");
  const rel = checkTarget(repo, now.file);
  const name = now.shown.title.trim() ? `“${now.shown.title.trim()}”` : `the ${now.kind}`;
  const pr = openPullRequest(
    repo,
    {
      file: rel,
      text: fileText(now),
      // A reopen after a closed one gets its own branch: the closed one's branch may still be on origin.
      branch: `tract/${id}-${now.reads.slice(0, 7)}${now.pr?.state === "closed" ? `-${Date.now().toString(36)}` : ""}`,
      title: `Copy: ${now.shown.title.trim() || now.kind} (${rel})`,
      body: `Cofork wrote ${name} to \`${rel}\`, from the copy \`${id}\` in the .tract file.\n\nMerging this is your yes for these words. Cofork opened it through your own gh. It never merges and never pushes to the default branch.`,
    },
    run,
  );
  const d = updateDoc(c.file, (x) => {
    x.assets[id] = { ...get(x, id), pr: { ...pr, file: rel, hash: now.reads, on: new Date().toISOString() } };
  });
  return one(d, people, id, yeses);
};

// Learns how each open pull request ended, through `look` (the person's gh, cached: see
// watchPullRequests). Merged: the words it carried went out, so the copy is published, on the day it
// merged, to the file it wrote. Closed without merging: it says so, and a new one can be opened.
// Still open, or gh can't say: nothing changes. Returns whether anything did.
export const settlePullRequests = async (c: CopyPlace, repo: string, look: PullRequestLook): Promise<boolean> => {
  const { doc, people, yeses } = await state(c);
  const open = Object.keys(doc.assets).flatMap((id) => {
    const pr = doc.assets[id]?.pr;
    return pr && !pr.state ? [{ id, url: pr.url }] : [];
  });
  if (!open.length) return false;
  const ended = (await Promise.all(open.map(async (o) => ({ ...o, now: await look(o.url, repo) })))).filter((o) => o.now && o.now.state !== "open");
  if (!ended.length) return false;
  updateDoc(c.file, (x) => {
    for (const e of ended) {
      const a = x.assets[e.id];
      // Gone, or a newer pull request replaced it while gh was asked: leave it.
      if (!a?.pr || a.pr.url !== e.url || a.pr.state || !e.now) continue;
      const on = e.now.at ?? new Date().toISOString();
      const pr = { ...a.pr, state: e.now.state as "merged" | "closed", ended: on };
      if (e.now.state !== "merged") {
        x.assets[e.id] = { ...a, pr };
        continue;
      }
      // The words as they read now are the words it carried, unless they've changed since.
      // Published by hand since the pull request was opened: that's the later word.
      if (a.published && a.published.on > on) {
        x.assets[e.id] = { ...a, pr };
        continue;
      }
      const now = one(x, people, e.id, yeses);
      const same = now.reads === a.pr.hash;
      x.assets[e.id] = { ...a, pr, published: { hash: same ? now.hash : a.pr.hash, reads: a.pr.hash, on, file: a.pr.file, ...(same ? { print: print(fileText(now)) } : {}) } };
    }
  });
  return true;
};

export const deleteAsset = async (c: CopyPlace, id: string): Promise<void> => {
  await adopt(c);
  updateDoc(c.file, (doc) => {
    get(doc, id);
    doc.assets = Object.fromEntries(Object.entries(doc.assets).filter(([k]) => k !== id));
  });
  await setPeople(c.db, c.product, id, NOBODY);
};
