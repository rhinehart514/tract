// Every word that goes out, kept in the .tract file: the hero, pricing, a page, the
// changelog (published into a repo file, so going live is a commit you can read) and
// posts and emails (delivered by the person: Tract never sends). A person writes and
// edits it; an agent only ever leaves a suggestion beside it. Approving binds to the
// exact words and recipient. A fact the code doesn't back can never be approved past;
// a word or length limit can, with a reason.
//
// Words keep their named values as references ({price}, {fact-id}); they're filled in, from the
// offer of the GTM the copy is for, whenever the words are read, checked, published or sent. An
// approval keeps what each value said, so a change to one asks for a fresh look.
//
// The yes takes three forms (docs/adr/0010): per piece, a template approved once after its sample,
// or merging a pull request Tract opened through the person's own gh.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, normalize, relative, sep } from "node:path";
import { renderCitations } from "../core/claimtext.ts";
import { citedValues, namedValues, type NamedValue } from "../core/offers.ts";
import { tagLinks } from "../core/ref.ts";
import type { Asset, AssetItem, AssetKind } from "../core/types.ts";
import { GtmError } from "../shared/errors.ts";
import { offerParts, readDoc, updateDoc, type Tract } from "./files.ts";
import { openPullRequest, type GhRun } from "./pullrequest.ts";

type Stored = Tract["assets"][string];
type StoredItem = NonNullable<Stored["items"]>[number];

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
export const valuesOf = (d: Tract): ((gtm: string | null | undefined) => NamedValue[]) => {
  const { base, gtms } = offerParts(d);
  const src = { claims: d.facts.filter((f) => !f.kind || f.kind === "fact").map((f) => ({ id: f.id.toLowerCase(), text: f.says })), primaryPromise: base.promise, offer: base.offer, price: base.price, gtms };
  return (gtm) => namedValues(src, gtm);
};

// A template item's own values: {item.name} from what fills it in, {item.to} from its recipient.
export const itemValues = (i: { to?: string | null; with: Record<string, string> }): NamedValue[] => [...Object.entries(i.with).map(([k, v]) => ({ id: `item.${k.toLowerCase()}`, text: v })), ...(i.to ? [{ id: "item.to", text: i.to }] : [])];

const fillIn = (text: string, values: NamedValue[]): string => (/\{[a-z0-9_.-]+\}/i.test(text) ? renderCitations(text, values) : text);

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

const toAsset = (id: string, a: Stored, values: NamedValue[]): Asset => {
  const hash = assetHash(a.title, a.body, a.to);
  const shown = { title: fillIn(a.title, values), body: fillIn(a.body, values) };
  const used = citedValues(`${a.title}\n${a.body}`, values);
  const current = (vid: string) => values.find((v) => v.id === vid)?.text ?? "";
  // An approval only counts for the words it was given to, and for what each value they name said then.
  const bound = a.approved && a.approved.hash === hash ? a.approved : null;
  const lapsed = Object.entries(bound?.values ?? {}).flatMap(([vid, was]) => (current(vid) === was ? [] : [{ id: vid, was, now: current(vid) }]));
  const approved = bound && !lapsed.length ? bound : null;
  const items = (a.items ?? []).map((i): AssetItem => {
    const all = [...itemValues(i), ...values];
    const title = fillIn(a.title, all);
    const body = fillIn(a.body, all);
    const h = assetHash(title, body, i.to);
    const t = approved?.template;
    const why = t?.held[i.key] ?? [];
    const state = i.delivered ? "sent" : t?.items[i.key] === h ? "approved" : why.length ? "held" : "waiting";
    return { key: i.key, to: i.to ?? null, with: i.with, title, body, hash: h, state, why: state === "held" ? why : [], delivered: i.delivered ?? null };
  });
  return {
    id,
    kind: a.kind,
    card: a.card ?? null,
    title: a.title,
    body: a.body,
    file: a.file ?? null,
    approved: approved ? { hash: approved.hash, on: approved.on, ...(approved.override ? { override: approved.override } : {}) } : null,
    published: a.published ?? null,
    suggested: a.suggested ? { title: a.suggested.title, body: a.suggested.body, why: a.suggested.why, by: a.suggested.by, at: a.suggested.at, stale: a.suggested.base !== hash } : null,
    hash,
    to: a.to ?? null,
    replies: a.replies ?? [],
    delivered: a.delivered ?? null,
    gtm: a.gtm ?? null,
    shown,
    reads: assetHash(shown.title, shown.body, a.to),
    values: used.map((v) => ({ id: v.id, text: v.text })),
    lapsed,
    items,
    template: items.length ? { sample: sampleOf(items.map((i) => i.key)), touches: touchesOf(a.kind, a.items ?? []) } : null,
    pr: a.pr ?? null,
  };
};

const get = (d: Tract, id: string): Stored => {
  const a = d.assets[id];
  if (!a) throw new GtmError(`No copy called "${id}".`, 404, "no_asset");
  return a;
};

// One piece of copy, filled in with the values of its own GTM.
const one = (d: Tract, id: string): Asset => toAsset(id, get(d, id), valuesOf(d)(get(d, id).gtm));

// Where publishing may write: a plain relative path inside the repo, never into .git or
// over the .tract file itself, and never out through a symlinked folder.
export const checkTarget = (repo: string, file: string): string => {
  const f = file.trim();
  if (!f) throw new GtmError("Give the file to write to, like content/hero.md.", 400, "no_file");
  if (isAbsolute(f) || f.includes("\0")) throw new GtmError("Use a path inside the repo, like content/hero.md, not a full path.", 400, "bad_file");
  const rel = normalize(f);
  if (rel.startsWith("..") || rel.split(sep).includes("..")) throw new GtmError("That path leaves the repo. Use one inside it.", 400, "bad_file");
  if (rel.split(sep)[0] === ".git" || rel.endsWith(".tract")) throw new GtmError("Tract won't write there. Pick a content file.", 400, "bad_file");
  const target = join(repo, rel);
  // The deepest folder that already exists must still be inside the repo once links are followed.
  let probe = dirname(target);
  while (!existsSync(probe)) probe = dirname(probe);
  const real = relative(realpathSync(repo), realpathSync(probe));
  if (real.startsWith("..") || isAbsolute(real)) throw new GtmError("That folder points outside the repo.", 400, "bad_file");
  return rel;
};

export const listAssets = (tractFile: string): Asset[] => {
  const d = readDoc(tractFile);
  const values = valuesOf(d);
  return Object.entries(d.assets).map(([id, a]) => toAsset(id, a, values(a.gtm)));
};

// A template's items as a person or agent gives them: keys unique, recipients real addresses for email.
// An item already sent stays exactly as it went.
export type ItemInput = { key?: string; to?: string | null; with?: Record<string, string> };
const toItems = (kind: AssetKind, given: ItemInput[], was: StoredItem[] = []): StoredItem[] => {
  if (!DELIVERED.has(kind)) throw new GtmError("Only a post or an email can be a template filled in for many.", 400, "not_template");
  const keys = new Set<string>();
  const items = given.map((g, n): StoredItem => {
    const base =
      (g.key ?? g.to ?? `item-${n + 1}`)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 40) || `item-${n + 1}`;
    let key = base;
    for (let i = 2; keys.has(key); i++) key = `${base}-${i}`;
    keys.add(key);
    const to = g.to?.trim() || undefined;
    if (kind === "email" && to && !EMAIL.test(to)) throw new GtmError(`“${to}” isn't an email address.`, 400, "bad_recipient");
    const sent = was.find((w) => w.key === key && w.delivered);
    return sent ?? { key, ...(to ? { to } : {}), with: Object.fromEntries(Object.entries(g.with ?? {}).map(([k, v]) => [k.toLowerCase(), v.trim()])) };
  });
  // Sent items are never dropped from the record.
  return [...items, ...was.filter((w) => w.delivered && !keys.has(w.key))];
};

// A person's edit (or a new piece of copy). Changing the words takes back the approval
// on its own (the hash no longer matches); a suggestion stays, now marked as stale.
export const saveAsset = (tractFile: string, repo: string, id: string, patch: { kind?: AssetKind; card?: string | null; title?: string; body?: string; file?: string | null; to?: string | null; items?: ItemInput[] | null }): Asset => {
  const d = updateDoc(tractFile, (doc) => {
    const was = doc.assets[id];
    if (!was && !patch.kind) throw new GtmError("Say what kind of copy this is.", 400, "no_kind");
    if (patch.card && !doc.board.nodes.some((n) => n.id === patch.card)) throw new GtmError(`No card "${patch.card}" on the board.`, 400, "no_card");
    if (was?.delivered) throw new GtmError("This one is out. Start a new one.", 409, "delivered");
    const file = patch.file === undefined ? was?.file : patch.file ? checkTarget(repo, patch.file) : undefined;
    const kind = patch.kind ?? was?.kind ?? "page";
    const items = patch.items === undefined ? was?.items : patch.items?.length ? toItems(kind, patch.items, was?.items) : was?.items?.filter((i) => i.delivered);
    doc.assets[id] = {
      ...was,
      kind,
      title: patch.title ?? was?.title ?? "",
      body: patch.body ?? was?.body ?? "",
      ...(patch.card === undefined ? {} : { card: patch.card ?? undefined }),
      ...(patch.to === undefined ? {} : { to: patch.to?.trim() || undefined }),
      items: items?.length ? items : undefined,
      // New copy is for the GTM that's open: it's checked against that GTM's offer.
      ...(was ? {} : { gtm: doc.page }),
      file,
    };
  });
  return one(d, id);
};

// Claude's version, beside yours. Creating new copy this way leaves it empty until you accept.
export const suggestAsset = (tractFile: string, repo: string, id: string, s: { kind?: AssetKind; card?: string | null; file?: string | null; to?: string | null; replies?: number[]; items?: ItemInput[]; title: string; body: string; why: string; by: string }): Asset => {
  if (!s.body.trim()) throw new GtmError("A suggestion needs the words.", 400, "empty");
  // A headline repeated as the body's first line would print twice.
  const title = s.title.trim();
  const body = title && s.body.trim().toLowerCase().startsWith(title.toLowerCase()) ? s.body.trim().slice(title.length).trim() : s.body.trim();
  if (!body) throw new GtmError("A suggestion needs words beyond the headline.", 400, "empty");
  const d = updateDoc(tractFile, (doc) => {
    const was = doc.assets[id];
    if (!was && !s.kind) throw new GtmError(`No copy "${id}" yet: give its kind (hero, pricing, page, post, email, changelog) to start it.`, 400, "no_kind");
    if (s.card && !doc.board.nodes.some((n) => n.id === s.card)) throw new GtmError(`No card "${s.card}" on the board.`, 400, "no_card");
    if (was?.delivered) throw new GtmError(`"${id}" is already out. Suggest a new one under a new id.`, 409, "delivered");
    // New copy may name where it publishes (CHANGELOG.md), who an email goes to, the finds it
    // answers, and the items a template is filled in for; the person still reads and approves first.
    const base = was ?? {
      kind: s.kind ?? "page",
      title: "",
      body: "",
      ...(s.card ? { card: s.card } : {}),
      ...(s.file ? { file: checkTarget(repo, s.file) } : s.kind === "changelog" ? { file: "CHANGELOG.md" } : {}),
      ...(s.to?.trim() ? { to: s.to.trim() } : {}),
      ...(s.replies?.length ? { replies: s.replies } : {}),
      ...(s.items?.length ? { items: toItems(s.kind ?? "page", s.items) } : {}),
      gtm: doc.page,
    };
    doc.assets[id] = { ...base, suggested: { title, body, why: s.why.trim(), by: s.by, at: new Date().toISOString(), base: assetHash(base.title, base.body, base.to) } };
  });
  return one(d, id);
};

export const decideSuggestion = (tractFile: string, id: string, accept: boolean): Asset => {
  const d = updateDoc(tractFile, (doc) => {
    const a = get(doc, id);
    if (!a.suggested) throw new GtmError("There's no suggestion on this copy any more.", 409, "no_suggestion");
    doc.assets[id] = accept ? { ...a, title: a.suggested.title || a.title, body: a.suggested.body, suggested: undefined } : { ...a, suggested: undefined };
  });
  return one(d, id);
};

const snapshot = (a: Asset) => (a.values.length ? { values: Object.fromEntries(a.values.map((v) => [v.id, v.text])) } : {});

// `expect` is the hash the person saw: approving words that changed under them is refused, and so is
// approving when a value they name ({price}) changed since they read them (`reads`, the words as shown).
// `facts`: checks a fact fails, which nothing overrides. `limits`: word and length limits, which a
// reason can override. The approval keeps what each value said, so a later change asks for a fresh look.
export const approveAsset = (tractFile: string, id: string, expect: string, failing: { facts: string[]; limits: string[] }, override?: string, reads?: string): Asset => {
  const d = updateDoc(tractFile, (doc) => {
    const a = get(doc, id);
    const now = one(doc, id);
    if (now.hash !== expect || (reads && now.reads !== reads)) throw new GtmError("The words changed since you read them. Read them again, then approve.", 409, "changed");
    if (now.items.length) throw new GtmError("This is a template: read its sample, then approve the template.", 409, "template");
    if (!a.body.trim()) throw new GtmError("There's nothing to approve yet.", 400, "empty");
    if (a.kind === "email" && !EMAIL.test(a.to ?? "")) throw new GtmError("Add the recipient's email.", 422, "no_recipient");
    if (failing.facts.length) throw new GtmError(`Fix these first: ${failing.facts.join("; ")}.`, 422, "claims_blocked");
    const reason = override?.trim();
    if (failing.limits.length && !reason) throw new GtmError(`${failing.limits.join("; ")}. Fix it, or approve anyway with a reason.`, 422, "limits_blocked");
    doc.assets[id] = { ...a, approved: { hash: now.hash, on: new Date().toISOString(), ...(failing.limits.length && reason ? { override: reason } : {}), ...snapshot(now) } };
  });
  return one(d, id);
};

// A template approved once (docs/adr/0010), after the person read its sample and what the yes touches.
// Every item is still checked: `failing` holds each item's failing checks by key, and an item with any
// comes back on its own while the rest are approved. Nothing is approved past a check in bulk.
export const approveTemplate = (tractFile: string, id: string, seen: { hash: string; sample: string[]; touches: string }, failing: Record<string, string[]>): { asset: Asset; approved: string[]; held: { key: string; why: string[] }[] } => {
  let approved: string[] = [];
  let held: { key: string; why: string[] }[] = [];
  const d = updateDoc(tractFile, (doc) => {
    const a = get(doc, id);
    const now = one(doc, id);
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
    doc.assets[id] = {
      ...a,
      approved: {
        hash: now.hash,
        on: new Date().toISOString(),
        ...snapshot(now),
        template: { sample: now.template.sample, touches: now.template.touches, items: Object.fromEntries(now.items.filter((i) => approved.includes(i.key)).map((i) => [i.key, i.hash])), held: Object.fromEntries(held.map((h) => [h.key, h.why])) },
      },
    };
  });
  return { asset: one(d, id), approved, held };
};

// The person sent a post or email themselves. Only the approved words count as sent. With `item`, one
// item of a template, approved with it.
export const deliverAsset = (tractFile: string, id: string, via: "gmail" | "copied", item?: string): Asset => {
  const d = updateDoc(tractFile, (doc) => {
    const a = one(doc, id);
    if (!DELIVERED.has(a.kind)) throw new GtmError("Publish this one into the repo instead.", 409, "publishes");
    if (item !== undefined) {
      const it = a.items.find((i) => i.key === item);
      if (!it) throw new GtmError(`No item "${item}" in this template.`, 404, "no_item");
      if (it.delivered) throw new GtmError("Already sent.", 409, "delivered");
      if (it.state !== "approved") throw new GtmError(it.state === "held" ? `This one was held back: ${it.why.join("; ")}.` : "Approve the template first. A change takes the approval back.", 409, "not_approved");
      const stored = get(doc, id);
      doc.assets[id] = { ...stored, items: (stored.items ?? []).map((i) => (i.key === item ? { ...i, delivered: { via, on: new Date().toISOString(), hash: it.hash } } : i)) };
      return;
    }
    if (a.items.length) throw new GtmError("This is a template: send each item on its own.", 409, "template");
    if (a.delivered) throw new GtmError("Already sent.", 409, "delivered");
    if (!a.approved) throw new GtmError("Approve it first. Editing takes the approval back.", 409, "not_approved");
    doc.assets[id] = { ...get(doc, id), delivered: { via, on: new Date().toISOString(), hash: a.hash } };
  });
  return one(d, id);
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
// A file that holds words Tract didn't write (your own CHANGELOG.md, or edits made there since)
// is never overwritten unless the person says to replace it.
export const publishAsset = (tractFile: string, repo: string, id: string, replace = false): Asset => {
  const doc = readDoc(tractFile);
  const now = one(doc, id);
  if (DELIVERED.has(now.kind)) throw new GtmError("A post or email isn't published into the repo: copy it, or put it in Gmail drafts.", 409, "delivered_kind");
  if (!now.approved) throw new GtmError(now.lapsed.length ? "A value in it changed since you approved it. Read it again, then approve." : "Approve it first. It changed since, or was never approved.", 409, "not_approved");
  if (!now.file) throw new GtmError("Choose the file in the repo to write it to first.", 400, "no_file");
  const rel = checkTarget(repo, now.file);
  const target = join(repo, rel);
  if (existsSync(target) && !replace) {
    const ours = now.published && now.published.file === rel && now.published.print === print(readFileSync(target, "utf8"));
    if (!ours) throw new GtmError(`${rel} already has words Tract didn't write. Replace it with this copy, or publish to another file.`, 409, "file_changed");
  }
  const text = fileText(now);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
  const d = updateDoc(tractFile, (x) => {
    const a = get(x, id);
    x.assets[id] = { ...a, published: { hash: now.hash, reads: now.reads, on: new Date().toISOString(), file: rel, print: print(text) } };
  });
  return one(d, id);
};

// Publish as a pull request (docs/adr/0010): Tract writes the file on a new branch and opens a pull
// request through the person's own gh. Merging it is their yes for that file, so it needs no approval
// here, but a fact the code doesn't back still stops it (`facts`). Tract never pushes to the default
// branch and never merges. The pull request's link is kept on the copy.
export const publishAsPullRequest = (tractFile: string, repo: string, id: string, facts: string[], run?: GhRun): Asset => {
  const now = one(readDoc(tractFile), id);
  if (DELIVERED.has(now.kind)) throw new GtmError("A post or email isn't published into the repo: copy it, or put it in Gmail drafts.", 409, "delivered_kind");
  if (!now.body.trim()) throw new GtmError("There's nothing to publish yet.", 400, "empty");
  if (!now.file) throw new GtmError("Choose the file in the repo to write it to first.", 400, "no_file");
  if (facts.length) throw new GtmError(`Fix these first: ${facts.join("; ")}.`, 422, "claims_blocked");
  if (now.pr && now.pr.hash === now.reads) throw new GtmError(`There's already a pull request for these words: ${now.pr.url}`, 409, "pr_open");
  const rel = checkTarget(repo, now.file);
  const name = now.shown.title.trim() ? `“${now.shown.title.trim()}”` : `the ${now.kind}`;
  const pr = openPullRequest(
    repo,
    {
      file: rel,
      text: fileText(now),
      branch: `tract/${id}-${now.reads.slice(0, 7)}`,
      title: `Copy: ${now.shown.title.trim() || now.kind} (${rel})`,
      body: `Tract wrote ${name} to \`${rel}\`, from the copy \`${id}\` in the .tract file.\n\nMerging this is your yes for these words. Tract opened it through your own gh. It never merges and never pushes to the default branch.`,
    },
    run,
  );
  const d = updateDoc(tractFile, (x) => {
    x.assets[id] = { ...get(x, id), pr: { ...pr, file: rel, hash: now.reads, on: new Date().toISOString() } };
  });
  return one(d, id);
};

export const deleteAsset = (tractFile: string, id: string): void =>
  void updateDoc(tractFile, (doc) => {
    get(doc, id);
    doc.assets = Object.fromEntries(Object.entries(doc.assets).filter(([k]) => k !== id));
  });
