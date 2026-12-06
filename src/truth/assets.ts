// Every word that goes out, kept in the .tract file: the hero, pricing, a page, the
// changelog (published into a repo file, so going live is a commit you can read) and
// posts and emails (delivered by the person: Tract never sends). A person writes and
// edits it; an agent only ever leaves a suggestion beside it. Approving binds to the
// exact words and recipient. A fact the code doesn't back can never be approved past;
// a word or length limit can, with a reason.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, normalize, relative, sep } from "node:path";
import { tagLinks } from "../core/channels.ts";
import type { Asset, AssetKind } from "../core/types.ts";
import { GtmError } from "../shared/sql.ts";
import { readDoc, updateDoc, type Tract } from "./files.ts";

type Stored = Tract["assets"][string];

// The recipient counts too: the same words to someone else need a new yes.
export const assetHash = (title: string, body: string, to?: string): string =>
  createHash("sha256")
    .update(`${title.trim()}\n${body.trim()}${to?.trim() ? `\n${to.trim().toLowerCase()}` : ""}`)
    .digest("hex")
    .slice(0, 16);

// Kinds a person delivers themselves; the rest publish into a repo file.
export const DELIVERED: ReadonlySet<AssetKind> = new Set(["post", "email"]);
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

const toAsset = (id: string, a: Stored): Asset => {
  const hash = assetHash(a.title, a.body, a.to);
  return {
    id,
    kind: a.kind,
    card: a.card ?? null,
    title: a.title,
    body: a.body,
    file: a.file ?? null,
    // An approval only counts for the text it was given to.
    approved: a.approved && a.approved.hash === hash ? a.approved : null,
    published: a.published ?? null,
    suggested: a.suggested ? { title: a.suggested.title, body: a.suggested.body, why: a.suggested.why, by: a.suggested.by, at: a.suggested.at, stale: a.suggested.base !== hash } : null,
    hash,
    to: a.to ?? null,
    replies: a.replies ?? [],
    delivered: a.delivered ?? null,
  };
};

const get = (d: Tract, id: string): Stored => {
  const a = d.assets[id];
  if (!a) throw new GtmError(`No copy called "${id}".`, 404, "no_asset");
  return a;
};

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

export const listAssets = (tractFile: string): Asset[] => Object.entries(readDoc(tractFile).assets).map(([id, a]) => toAsset(id, a));

const target = (repo: string, file: string | null | undefined): string | undefined => (file ? checkTarget(repo, file) : undefined);

const cardOnBoard = (doc: Tract, card: string | null | undefined): void => {
  if (card && !doc.board.nodes.some((n) => n.id === card)) throw new GtmError(`No card "${card}" on the board.`, 400, "no_card");
};

export interface AssetPatch {
  kind?: AssetKind;
  card?: string | null;
  title?: string;
  body?: string;
  file?: string | null;
  to?: string | null;
}

// A person's edit (or a new piece of copy). Changing the words takes back the approval
// on its own (the hash no longer matches); a suggestion stays, now marked as stale.
const patched = (was: Stored | undefined, patch: AssetPatch, file: string | undefined): Stored => ({
  ...was,
  kind: patch.kind ?? was?.kind ?? "page",
  title: patch.title ?? was?.title ?? "",
  body: patch.body ?? was?.body ?? "",
  ...(patch.card === undefined ? {} : { card: patch.card ?? undefined }),
  ...(patch.to === undefined ? {} : { to: patch.to?.trim() || undefined }),
  file,
});

export const saveAsset = (tractFile: string, repo: string, id: string, patch: AssetPatch): Asset => {
  const d = updateDoc(tractFile, (doc) => {
    const was = doc.assets[id];
    if (!was && !patch.kind) throw new GtmError("Say what kind of copy this is.", 400, "no_kind");
    cardOnBoard(doc, patch.card);
    if (was?.delivered) throw new GtmError("This one is out. Start a new one.", 409, "delivered");
    doc.assets[id] = patched(was, patch, patch.file === undefined ? was?.file : target(repo, patch.file));
  });
  return toAsset(id, get(d, id));
};

export interface Suggestion extends Omit<AssetPatch, "title" | "body"> {
  replies?: number[];
  title: string;
  body: string;
  why: string;
  by: string;
}

// New copy may name where it publishes (CHANGELOG.md), who an email goes to, and the finds it
// answers; the person still reads and approves before anything happens.
const newAsset = (repo: string, s: Suggestion): Stored => {
  const file = target(repo, s.file) ?? (s.kind === "changelog" ? "CHANGELOG.md" : undefined);
  return { kind: s.kind ?? "page", title: "", body: "", ...(s.card ? { card: s.card } : {}), ...(file ? { file } : {}), ...(s.to?.trim() ? { to: s.to.trim() } : {}), ...(s.replies?.length ? { replies: s.replies } : {}) };
};

// Claude's version, beside yours. Creating new copy this way leaves it empty until you accept.
export const suggestAsset = (tractFile: string, repo: string, id: string, s: Suggestion): Asset => {
  // A headline repeated as the body's first line would print twice.
  const title = s.title.trim();
  const words = s.body.trim();
  const body = title && words.toLowerCase().startsWith(title.toLowerCase()) ? words.slice(title.length).trim() : words;
  if (!words) throw new GtmError("A suggestion needs the words.", 400, "empty");
  if (!body) throw new GtmError("A suggestion needs words beyond the headline.", 400, "empty");
  const d = updateDoc(tractFile, (doc) => {
    const was = doc.assets[id];
    if (!was && !s.kind) throw new GtmError(`No copy "${id}" yet: give its kind (hero, pricing, page, post, email, changelog) to start it.`, 400, "no_kind");
    cardOnBoard(doc, s.card);
    if (was?.delivered) throw new GtmError(`"${id}" is already out. Suggest a new one under a new id.`, 409, "delivered");
    const base = was ?? newAsset(repo, s);
    doc.assets[id] = { ...base, suggested: { title, body, why: s.why.trim(), by: s.by, at: new Date().toISOString(), base: assetHash(base.title, base.body, base.to) } };
  });
  return toAsset(id, get(d, id));
};

export const decideSuggestion = (tractFile: string, id: string, accept: boolean): Asset => {
  const d = updateDoc(tractFile, (doc) => {
    const a = get(doc, id);
    if (!a.suggested) throw new GtmError("There's no suggestion on this copy any more.", 409, "no_suggestion");
    doc.assets[id] = accept ? { ...a, title: a.suggested.title || a.title, body: a.suggested.body, suggested: undefined } : { ...a, suggested: undefined };
  });
  return toAsset(id, get(d, id));
};

// `expect` is the hash the person saw: approving words that changed under them is refused.
// `facts`: checks a fact fails, which nothing overrides. `limits`: word and length limits,
// which `override` (the person's reason) can.
export interface Approval {
  expect: string;
  facts: string[];
  limits: string[];
  override?: string;
}

export const approveAsset = (tractFile: string, id: string, ok: Approval): Asset => {
  const d = updateDoc(tractFile, (doc) => {
    const a = get(doc, id);
    const hash = assetHash(a.title, a.body, a.to);
    const reason = ok.override?.trim();
    if (hash !== ok.expect) throw new GtmError("The words changed since you read them. Read them again, then approve.", 409, "changed");
    if (!a.body.trim()) throw new GtmError("There's nothing to approve yet.", 400, "empty");
    if (a.kind === "email" && !EMAIL.test(a.to ?? "")) throw new GtmError("Add the recipient's email.", 422, "no_recipient");
    if (ok.facts.length) throw new GtmError(`Fix these first: ${ok.facts.join("; ")}.`, 422, "claims_blocked");
    if (ok.limits.length && !reason) throw new GtmError(`${ok.limits.join("; ")}. Fix it, or approve anyway with a reason.`, 422, "limits_blocked");
    doc.assets[id] = { ...a, approved: { hash, on: new Date().toISOString(), ...(ok.limits.length && reason ? { override: reason } : {}) } };
  });
  return toAsset(id, get(d, id));
};

// The person sent a post or email themselves. Only the approved words count as sent.
export const deliverAsset = (tractFile: string, id: string, via: "gmail" | "copied"): Asset => {
  const d = updateDoc(tractFile, (doc) => {
    const a = toAsset(id, get(doc, id));
    if (!DELIVERED.has(a.kind)) throw new GtmError("Publish this one into the repo instead.", 409, "publishes");
    if (a.delivered) throw new GtmError("Already sent.", 409, "delivered");
    if (!a.approved) throw new GtmError("Approve it first. Editing takes the approval back.", 409, "not_approved");
    doc.assets[id] = { ...get(doc, id), delivered: { via, on: new Date().toISOString(), hash: a.hash } };
  });
  return toAsset(id, get(d, id));
};

const print = (text: string): string => createHash("sha256").update(text).digest("hex").slice(0, 16);

// Writes the approved words to the asset's file in the repo. Only the approved text goes out.
// A file that holds words Tract didn't write (your own CHANGELOG.md, or edits made there since)
// is never overwritten unless the person says to replace it.
export const publishAsset = (tractFile: string, repo: string, id: string, replace = false): Asset => {
  const doc = readDoc(tractFile);
  const now = toAsset(id, get(doc, id));
  if (DELIVERED.has(now.kind)) throw new GtmError("A post or email isn't published into the repo: copy it, or put it in Gmail drafts.", 409, "delivered_kind");
  if (!now.approved) throw new GtmError("Approve it first. It changed since, or was never approved.", 409, "not_approved");
  if (!now.file) throw new GtmError("Choose the file in the repo to write it to first.", 400, "no_file");
  const rel = checkTarget(repo, now.file);
  const target = join(repo, rel);
  if (existsSync(target) && !replace) {
    const ours = now.published && now.published.file === rel && now.published.print === print(readFileSync(target, "utf8"));
    if (!ours) throw new GtmError(`${rel} already has words Tract didn't write. Replace it with this copy, or publish to another file.`, 409, "file_changed");
  }
  // A body that already opens with its own heading keeps it; the title isn't added twice.
  const heads = /^#{1,6}\s/.test(now.body.trim());
  // Every link carries the copy's ref (a Stripe Payment Link its client_reference_id too), so what
  // comes back lands on these words. Tagging is the same on every publish: already-tagged links stay as they are.
  const text = tagLinks(`${now.title.trim() && !heads ? `# ${now.title.trim()}\n\n` : ""}${now.body.trim()}\n`, id);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
  const d = updateDoc(tractFile, (x) => {
    const a = get(x, id);
    x.assets[id] = { ...a, published: { hash: now.hash, on: new Date().toISOString(), file: rel, print: print(text) } };
  });
  return toAsset(id, get(d, id));
};

export const deleteAsset = (tractFile: string, id: string): void =>
  void updateDoc(tractFile, (doc) => {
    get(doc, id);
    doc.assets = Object.fromEntries(Object.entries(doc.assets).filter(([k]) => k !== id));
  });
