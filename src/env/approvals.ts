// What a person could only finish on the old board, answered where it waits: a template, one item of
// it, a batch of replies, and every other item that had no yes of its own. Each approval goes through
// the same Gtm call the app used, so every check that held it back there holds it back here.

import { shipAsk } from "../core/asks.ts";
import type { Asset, GateItem } from "../core/types.ts";
import { branchOf } from "../core/decide.ts";
import { installHook } from "../truth/start.ts";
import { prefill } from "./coveracts.ts";
import { canDo } from "./acts.ts";
import type { Can } from "../protocol/types.ts";
import type { Ctx, RunPort, Settle } from "./kinds.ts";

export interface Approval {
  id: string;
  // The copy it approves, so an item that already points at one of these answers with this.
  covers: string[];
  item: GateItem;
  settle: Settle;
}

const quote = (s: string) => `“${s}”`;
const whys = (b: { label: string; value: string }[]) => b.map((c) => `${c.label} (${c.value})`);
const nameOfCopy = (a: Asset) => (a.shown.title.trim() ? quote(a.shown.title.trim()) : a.id);

// Who a reply goes to: the address on it, else the people it answers and where they said it.
export const whoFor = async (c: Ctx, a: Asset): Promise<string> => {
  if (a.to) return a.to;
  const said = await Promise.all(
    a.replies.map(async (id) => {
      const s = await c.gtm.signal.signal(id).catch(() => null);
      if (!s) return "";
      const who = s.entityId ? (await c.gtm.signal.entity(s.entityId))?.name : "";
      return [who || "someone", s.sourceUrl ? `at ${s.sourceUrl}` : s.sourceName ? `on ${s.sourceName}` : ""].filter(Boolean).join(" ");
    }),
  );
  return said.filter(Boolean).join("; ") || "wherever you post it";
};
const block = (to: string, title: string, body: string, subject: boolean) => [`To: ${to}`, ...(subject && title.trim() ? [title.trim()] : []), body].join("\n");
const item = (id: string, kind: GateItem["kind"], title: string, sub: string, ref: GateItem["ref"]): GateItem => ({ id, kind, title, sub, ref });
const approve = (shows: string, yes: () => Promise<string>): Settle => ({ act: "approve", undo: "Change the words: that takes the yes back.", shows, yes, no: null });

export const approvalsFor = async (c: Ctx): Promise<Approval[]> => {
  const { gtm, product: P } = c;
  const [assets, batch] = await Promise.all([gtm.assets.list(P), gtm.assets.replies(P)]);
  const out: Approval[] = [];
  const failing = async (a: Asset, key?: string) => whys((await gtm.assets.verdict(P, a, key)).blocking);
  for (const a of assets) {
    // An agent's words waiting to be taken are read first; approving comes after.
    if (a.delivered || (a.suggested && !a.suggested.stale)) continue;
    if (a.items.length) {
      const open = a.items.filter((i) => i.state !== "sent" && i.state !== "approved");
      if (!open.length) continue;
      const first = new Set(batch.items[a.id] ?? []);
      const mail = a.kind === "email";
      const why = new Map<string, string[]>();
      for (const i of open) why.set(i.key, [...(await failing(a, i.key)), ...(mail && !i.to ? ["Add the recipient's email"] : [])]);
      const words = (i: Asset["items"][number]) => block(i.to ?? i.with.name ?? i.key, i.title, i.body, mail);
      const together = open.filter((i) => !first.has(i.key) && !why.get(i.key)?.length);
      const template = a.template;
      if (together.length && template) {
        const left = open.filter((i) => !together.includes(i));
        const shows = [
          `One yes for ${together.length === 1 ? "this one" : `these ${together.length}`}, word for word. ${template.touches}`,
          ...together.map(words),
          ...left.map((i) => `Left out, ${first.has(i.key) ? "a first message that gets its own yes" : (why.get(i.key) ?? []).join("; ")}:\n${words(i)}`),
        ].join("\n\n");
        out.push({
          id: `approve-${a.id}`,
          covers: [a.id],
          item: item(`approve-${a.id}`, "copy", `Approve ${nameOfCopy(a)} for ${together.length === 1 ? "1 person" : `${together.length} people`}`, "", { asset: a.id }),
          settle: approve(shows, async () => {
            const r = await gtm.assets.approveTemplate(P, a.id, { hash: a.hash, sample: template.sample, touches: template.touches });
            return `Approved ${r.approved.length}. ${r.held.length ? `${r.held.length} held back: ${r.held.map((h) => `${h.key} (${h.why.join("; ")})`).join(", ")}. ` : ""}Sending them is still yours.`;
          }),
        });
      }
      for (const i of open.filter((x) => first.has(x.key) && !why.get(x.key)?.length)) {
        const id = `item-${a.id}~${i.key}`;
        out.push({
          id,
          covers: [a.id],
          item: item(id, "copy", `Approve the first message to ${i.to ?? i.with.name ?? i.key}`, "A first message gets its own yes.", { asset: a.id }),
          settle: approve(words(i), async () => (await gtm.assets.approveItem(P, a.id, i.key, i.hash), "Approved. Sending it is still yours.")),
        });
      }
      continue;
    }
    if (a.approved || !a.shown.body.trim() || a.published?.hash === a.hash || batch.ids.includes(a.id)) continue;
    if ((await failing(a)).length) continue;
    out.push({
      id: `approve-${a.id}`,
      covers: [a.id],
      item: item(`approve-${a.id}`, "copy", `Approve ${nameOfCopy(a)}`, batch.own.includes(a.id) ? "A first message gets its own yes." : "", { asset: a.id }),
      settle: approve(a.replies.length || a.to ? block(await whoFor(c, a), a.shown.title, a.shown.body, true) : [a.shown.title, a.shown.body].filter((x) => x.trim()).join("\n\n"), async () => {
        await gtm.assets.approve(P, a.id, a.hash, undefined, a.reads);
        return "Approved. Sending it is still yours.";
      }),
    });
  }
  const replies = batch.ids.flatMap((id) => assets.filter((a) => a.id === id && !(a.suggested && !a.suggested.stale)));
  const held = new Map<string, string[]>();
  for (const a of replies) held.set(a.id, await failing(a));
  const good = replies.filter((a) => !held.get(a.id)?.length);
  if (good.length) {
    const each = await Promise.all(replies.map(async (a) => ((w) => (held.get(a.id)?.length ? `Held back, ${held.get(a.id)?.join("; ")}:\n${w}` : w))(block(await whoFor(c, a), a.shown.title, a.shown.body, a.kind === "email"))));
    const seen = { ids: batch.ids, sample: batch.sample, touches: batch.touches, hashes: Object.fromEntries(replies.map((a) => [a.id, a.hash])), reads: Object.fromEntries(replies.map((a) => [a.id, a.reads])) };
    out.push({
      id: "replies",
      covers: replies.map((a) => a.id),
      item: item("replies", "copy", `Approve ${good.length === 1 ? "1 reply" : `${good.length} replies`} to people already talking with you`, "", { asset: good[0]?.id ?? "" }),
      settle: approve([`One yes for these, word for word. ${batch.touches}`, ...each].join("\n\n"), async () => {
        const r = await gtm.assets.approveReplies(P, seen);
        return `Approved ${r.approved.length}. ${r.held.length ? `${r.held.length} came back: ${r.held.map((h) => `${h.id} (${h.why.join("; ")})`).join(", ")}. ` : ""}Sending them is still yours.`;
      }),
    });
  }
  return out;
};

// ---- everything else that had no yes of its own

// What an agent is asked for when a person says yes to having it written.
const WRITE = "Don't send or post anything.";
const replyAsk = (signals: number[], theme: string) =>
  `${signals.length === 1 ? `Write a reply to what someone said (signal ${signals[0]}).` : `${signals.length} people ${theme ? `asked about "${theme}"` : "said something worth answering"} (signals ${signals.join(", ")}). Write a reply to each.`} Read what was said with get_signals and the facts with get_offer. Then suggest_asset with a new asset_id "reply-<signal id>", kind post (or email, with their address as to, if they gave one), and replies [that signal id]. Plain and short, in their words where they fit, facts as worded, one ask. ${WRITE}`;
const personAsk = (entity: number) =>
  `Someone is waiting on your answer (entity ${entity}). Read their thread with look (kind "person") and the facts with get_offer. Then suggest_asset with a new asset_id "reply-person-${entity}", kind email with their address as to if they have one (else kind post). Plain and short, answer what came back last, facts as worded, one ask. Keep any promise you make dated. ${WRITE}`;
const shippedAsk = (theme: string, signals: number[], asset: string) =>
  `People asked for "${theme}" (signals ${signals.join(", ")}) and it just shipped. Read what each said with get_signals, and who they are with look (kind "person"). Then suggest_asset once with asset_id "${asset}", kind email, replies [${signals.join(", ")}], and items: one per person with an email address (to: their address, with: { name: their first name }). One short email saying it shipped, with {item.name} where the name goes. Never put a name or an address in the title or body. ${WRITE}`;
const proofAsk = (claim: string) =>
  `The fact "${claim}" (get_offer) has no proof in the code any more. Find where the code does this now, then call propose_fact_change with a new proof (path#phrase), new words, or drop: true. Don't change anything else.`;
const fixAsk = (problem: string, asset: string) => `The copy "${asset}" says something that's no longer true: ${problem} Read it with look (kind "copy") and the facts with get_offer, then suggest_asset again under the same asset_id with words that are true now. ${WRITE}`;

export interface Finished {
  settle: Settle | null;
  can: Can[];
}
type Base = (t: GateItem) => Promise<Settle | null>;

// Whether an item is where its copy gets approved: one that says it's approved is waiting to be sent.
export const answersCopy = (t: GateItem): boolean => Boolean(t.ref?.asset) && (t.kind === "copy" || t.kind === "asked" || t.kind === "find") && !t.sub.startsWith("Approved");

export const finish = async (c: Ctx, t: GateItem, run: RunPort, base: Settle | null, approvals: Approval[], settleOf: Base): Promise<Finished> => {
  const { gtm, product: P } = c;
  const asset = t.ref?.asset;
  // The yes files the request, then starts an agent on it when one can start here.
  const write = (shows: string, instruction: string, asked: string, no: Settle["no"] = null): Settle => ({
    act: "work",
    undo: "Stop it any time.",
    shows,
    no,
    yes: async () => {
      const r = await gtm.requests.file(P, [], instruction.slice(0, 2000), asked.slice(0, 300));
      const runner = run.runner();
      if (!runner) return "Saved. The next agent that connects picks it up.";
      await runner.run(r, await gtm.truth.repoOf(P));
      return `${runner.name} started on it.`;
    },
  });
  const drafting = (what: string) => `Yes starts an agent that drafts ${what}. The words wait for your yes, and nothing is sent.`;
  let settle = base;
  const can: Can[] = [];
  if (asset && answersCopy(t) && settle?.act !== "use") {
    const ap = approvals.find((a) => a.covers.includes(asset));
    if (ap) settle = ap.settle;
    else if (!settle && t.kind !== "copy") settle = await settleOf({ ...t, kind: "copy" });
  }
  switch (t.kind) {
    case "call":
      if (t.id.startsWith("merge-")) {
        const page = branchOf(t) ?? "";
        const b = (await gtm.branches(P)).find((x) => x.id === page);
        if (b?.mergeable) settle = { act: "take-in", undo: "The product file's git history has it as it was.", shows: `Merge “${b.name}” into main: its promise, price, offer line and first group of buyers become the product's.`, yes: async () => (await gtm.mergeBranch(P, page, t.sub.slice(0, 300)), `“${b.name}” is part of main now.`), no: null };
        can.push(canDo("drop-version"));
      } else can.push(canDo("call"), canDo("predict"));
      break;
    case "bet":
      can.push(canDo("predict"));
      break;
    case "count":
      if (t.ref?.change === undefined) can.push(canDo("count"));
      break;
    case "fact": {
      const id = t.ref?.claim ?? "";
      const f = (await gtm.truth.offer(P)).claims.find((x) => x.id === id);
      if (f) can.push(prefill("drop-fact", { says: f.text }));
      if (t.id.startsWith("fact-lost-")) settle = write("Nothing proves this any more. Yes starts an agent that looks for where the code does it now and suggests the fix.", proofAsk(id), "Fix this fact");
      break;
    }
    case "find": {
      const { signal, signals, theme = "" } = t.ref ?? {};
      const ids = signals ?? (signal === undefined ? [] : [signal]);
      if (!asset && ids.length) settle = write(drafting(ids.length === 1 ? "a reply" : "a reply to each"), replyAsk(ids, theme), ids.length === 1 ? "Write a reply" : "Draft the replies", t.id === "finds-to-answer" ? null : async () => (await gtm.signal.dismiss(ids, "Not for us"), "Set aside."));
      if (theme && t.ref?.change === undefined) can.push(prefill("build-ask", { theme }));
      break;
    }
    case "person": {
      const { signal, entity } = t.ref ?? {};
      if (signal !== undefined) settle = write(drafting("a reply"), replyAsk([signal], ""), "Write a reply");
      else if (entity !== undefined) settle = write(drafting("a reply"), personAsk(entity), "Write a reply");
      can.push(canDo("result"));
      break;
    }
    case "asked": {
      const { theme = "", signals = [] } = t.ref ?? {};
      if (t.id.startsWith("maybe-shipped-"))
        settle = { act: "shipped", undo: null, shows: "Yes says it shipped, and drafts “it shipped” to the people who asked. No sets this suggestion aside.", yes: async () => (await gtm.settleShipped(P, theme, true), "Recorded as shipped."), no: async () => (await gtm.settleShipped(P, theme, false), "Set aside.") };
      else if (!asset) settle = write(drafting("one email filled in for each of them"), shippedAsk(theme, signals, t.id), "Draft the replies");
      break;
    }
    case "ship": {
      const { commits } = await gtm.shipped(P);
      settle = write(drafting("a changelog entry, and a post if one change is worth it"), shipAsk(commits), "Write up what I shipped");
      break;
    }
    case "alert":
      if (asset) settle = write(drafting("words that are true now"), fixAsk(t.title, asset), "Fix the words");
      break;
    case "setup":
      settle = { act: "check-commits", undo: "Delete Tract's pre-commit hook in the repo.", shows: "Each commit in this product's repo is checked first, and one that breaks a fact is stopped.", yes: async () => (installHook(await gtm.truth.repoOf(P)) === "no-git" ? "This folder isn't a git repo, so there's no commit to check." : "Commits are checked now."), no: null };
      break;
    case "advice": {
      const clear = async () => (await gtm.board.brief(P, "", "", "you", ""), "Cleared.");
      settle = t.id === "advice-taken" ? { act: "advice", undo: null, shows: "Yes says you've done it.", yes: clear, no: null } : { act: "advice", undo: null, shows: "Yes takes this advice. No sets it aside.", yes: async () => (await gtm.board.adopt(P, ""), "Taken."), no: clear };
      break;
    }
    case "change": {
      const id = t.ref?.change;
      if (id !== undefined && !settle) can.push(prefill("drop-change", { change: id }));
      break;
    }
    case "copy":
    case "proposal":
      break;
  }
  if ((t.kind === "change" || t.kind === "count") && t.ref?.change !== undefined && !settle) {
    const id = t.ref.change;
    const ch = await gtm.changes.get(id);
    // Closed without merging: it can be tried again, the way a failed one can.
    if (ch.status === "proposed" || ch.status === "failed" || ch.status === "closed") settle = { act: "code", undo: "Nothing is merged: close the pull request.", shows: `${ch.title}\n\n${ch.change}\n\nWhy: ${ch.why}`, yes: async () => (await gtm.changes.start(id, run.runner()), "Started. It ends in a pull request, and merging that is yours."), no: async () => (await gtm.changes.dismiss(id), "Set aside.") };
  }
  if (!settle && asset) {
    const a = (await gtm.assets.list(P)).find((x) => x.id === asset);
    if (a?.items.some((i) => i.state === "approved")) can.push(prefill("mark-sent", {}, {}, { item: a.items.filter((i) => i.state === "approved").map((i) => i.key) }));
    if (a?.approved && !a.items.length) can.push(canDo("publish"));
    if (a) can.push(prefill("draft", { id: a.id, kind: a.kind }, { title: a.shown.title, body: a.body }), canDo("drop-copy"));
  }
  if (!settle && !can.length && !t.ref?.url) can.push(canDo("work"));
  return { settle, can };
};
