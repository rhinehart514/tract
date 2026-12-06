// The composition root. It builds the three contexts, gives each only the ports
// it needs, wires domain events between them, and exposes the use cases that
// span contexts plus the read models the app and agents look at.
//
//   Product Truth ──CodeClaimChanged──────────▶ Strategy Canvas (alert; copy using it blocked)
//   Product Truth ──ClaimRevised──────────────▶ Strategy Canvas (that fact's alert resolved)
//   Live Signal ───SignalsDismissed───────────▶ Product Truth (rule proposal)
//   Copy delivered (a reply sent) ─────────────▶ Live Signal (the finds it answers, answered)

import type { DatabaseSync } from "node:sqlite";
import { basename } from "node:path";
import { checkpointsOf, checkpointWords, chanceShort, isAmount, nextCheckpoint, paceOf, paceWords, perWeek, primaryOf, startOf, targetOf } from "./core/bet.ts";
import { createCanvas, type StrategyCanvas } from "./canvas/index.ts";
import { createAgentRequests, type AgentRequests } from "./canvas/requests.ts";
import { createBoard, type Board } from "./canvas/board.ts";
import { channelInfo, outgoing } from "./core/channels.ts";
import { checkCopy, knownOf, type Verdict } from "./core/checks.ts";
import { audienceOf } from "./core/rulecheck.ts";
import { ASSET_CHANNEL, ASSET_KIND_LABEL, CLAIM_KIND_WORD, isDraftNote, type AgentRequest, type Asset, type AssetKind, type Claim, type GateItem, type Quote, type CLAIM_STATUSES, type PortfolioRow, type Workspace, type ProductSummary, type Proposal, type Run, type State, type SubjectView } from "./core/types.ts";
import { domainOf } from "./core/subjects.ts";
import { GtmError } from "./shared/errors.ts";
import { eventBus, type EventBus } from "./shared/events.ts";
import { json, num, sql, str } from "./shared/sql.ts";
import { createLiveSignal, type LiveSignal } from "./signal/index.ts";
import { createConnectors, discoverWithClaude, type Connectors, type Discover } from "./signal/connectors.ts";
import { createEvidence } from "./signal/evidence.ts";
import { createPreviews, pageExcerpt, type FetchHtml, type Previews } from "./signal/previews.ts";
import { createReadings, type Readings } from "./signal/readings.ts";
import { createOutcomes, type OutcomeInput, type Outcomes } from "./signal/outcomes.ts";
import { atMs, betCountOf, countWords, PULL_CEILING_USD, spentInDay, totalsByAsset, totalsLine, totalsOf, type BetCount, type Outcome, type Totals } from "./core/outcomes.ts";
import { SAVED_IN_GMAIL } from "./canvas/runner.ts";
import { approveAsset, decideSuggestion, deleteAsset, DELIVERED, deliverAsset, listAssets, publishAsset, saveAsset, suggestAsset } from "./truth/assets.ts";
import { createProductTruth, type ProductTruth } from "./truth/index.ts";
import { unannounced } from "./truth/shipped.ts";
import { findLost } from "./truth/lost.ts";
import { hookInstalled } from "./truth/start.ts";
import { claimsUsed, quoted, writtenOnly } from "./core/claimtext.ts";
import { ClaimChange } from "./truth/index.ts";
import { createActivity, type Activity } from "./canvas/activity.ts";
import { createLinkCheck, runChecks } from "./canvas/gtmchecks.ts";
import type { Architecture, GtmChecks, Offer } from "./core/types.ts";

export interface Gtm {
  truth: ProductTruth;
  signal: LiveSignal;
  canvas: StrategyCanvas;
  events: EventBus;
  previews: Previews;
  requests: AgentRequests;
  readings: Readings;
  outcomes: Outcomes;
  connectors: Connectors;
  board: Board;
  assets: Assets;

  // A result that came back by ref: tied to the copy the ref names, kept once per tool and its id.
  recordOutcome(o: Omit<OutcomeInput, "asset">): { outcome: Outcome; duplicate: boolean };
  // What came back for a product: every outcome, totals per copy, and the bet's count from them.
  results(product: string, o?: { ref?: string }): { outcomes: Outcome[]; byAsset: Record<string, Totals>; bet: (BetCount & { says: string }) | null };

  activity: Activity;

  logRun(product: string, agent: string, inputs: string[], outputs: string[]): void;
  // The board as it is now, compared with the last one seen: what changed goes in the feed.
  observe(product: string, who: string, o?: { run?: string | null; lead?: string }): void;
  // Remember the board as it is before a write, the first time Tract sees this GTM.
  baseline(product: string): void;
  // The GTM's checks with what's known about links now; checksNow waits for the links first.
  checks(product: string): GtmChecks;
  checksNow(product: string): Promise<GtmChecks>;
  // Read the pages the product's facts rest on (each at most once per cache window), then the offer.
  offerNow(product: string): Promise<Offer>;
  // Keep or undo every change in one agent run.
  keepRun(product: string, run: string): void;
  undoRun(product: string, run: string): void;
  // The person's switch: Claude's board changes are kept as they land. Off unless they turn it on.
  trusted(product: string): boolean;
  setTrusted(product: string, on: boolean): void;
  // Put a checkpoint's board back. A person's restore takes the whole board back; an agent's
  // only takes back agents' cards, like any agent change.
  restoreCheckpoint(product: string, checkpoint: number | string, by: string, o?: { run?: string | null }): Architecture;
  runs(): Run[];

  // Human use cases that cross contexts.
  confirmClaim(product: string, claimId: string): void;
  // Take a fact out of the .tract file, and any alert about it with it.
  dropClaim(product: string, claimId: string): void;

  state(): State;
  // What waits on the person for one product, most pressing first. Nothing else asks for a click.
  waiting(product: string, today?: string): GateItem[];
  // Everything the app needs for one product.
  workspace(product: string): Workspace;
  // The product's subjects, each with what references it and the company record it matches by domain.
  subjects(product: string): SubjectView[];
  // Every product as the weekly review sees it: its bet, its test, its number, what's due.
  portfolio(today?: string): PortfolioRow[];
}

// Every word that goes out, in the .tract file. Agents only suggest; a person approves,
// then publishes it into the repo or sends it themselves.
export interface Assets {
  list(product: string): Asset[];
  verdict(product: string, a: Pick<Asset, "kind" | "title" | "body"> & { to?: string | null; replies?: number[]; card?: string | null }): Verdict;
  save(product: string, id: string, patch: { kind?: AssetKind; card?: string | null; title?: string; body?: string; file?: string | null; to?: string | null }): Asset;
  suggest(product: string, id: string, s: { kind?: AssetKind; card?: string | null; file?: string | null; to?: string | null; replies?: number[]; title: string; body: string; why: string; by: string }): Asset;
  decide(product: string, id: string, accept: boolean): Asset;
  // `expect`: the hash of the words the person read. `override`: their reason to approve past a limit.
  approve(product: string, id: string, expect: string, override?: string): Asset;
  // Files the request that puts an approved email in Gmail drafts. Tract never sends.
  mail(product: string, id: string): AgentRequest;
  // The person sent an approved post or email: Gmail confirmed the draft, or they copied it.
  deliver(product: string, id: string, via: "gmail" | "copied"): Asset;
  // `replace`: the person said to overwrite a file holding words Tract didn't write.
  publish(product: string, id: string, replace?: boolean): Asset;
  remove(product: string, id: string): void;
}

// What the person sees on the request that puts an email in Gmail drafts.
export const GMAIL_ASKED = "Put it in Gmail drafts";

// `pages`: how pages are fetched and how long a reading counts (tests use a local server).
export const createGtm = (raw: DatabaseSync, discover: Discover = discoverWithClaude(), pages: { fetchHtml?: FetchHtml; freshMs?: number; timeoutMs?: number } = {}): Gtm => {
  const db = sql(raw);
  const events = eventBus(db);
  const evidence = createEvidence(db);
  const previews = createPreviews(db, evidence, pages.fetchHtml, pages);
  // Proof on a page is checked against its latest snapshot. Reading a fact asks for a fresh one in
  // the background; a page that didn't answer keeps its last snapshot and says so.
  const truth = createProductTruth(db, events, {
    evidence: (id) => evidence.find(id) !== null,
    web: (url) => {
      previews.watch(url);
      const s = previews.state(url);
      const failed = s.error ? `couldn't check the page${s.checkedAt ? ` on ${s.checkedAt.slice(0, 16).replace("T", " ")}` : ""}: ${s.error}` : undefined;
      if (!s.latest) return { found: false, why: failed ?? "the page hasn't been read yet" };
      const e = s.latest.evidence;
      return { found: true, fingerprint: e.hash.slice(0, 16), excerpt: pageExcerpt(e.summary, e.content, url), ...(failed ? { note: failed } : {}) };
    },
  });
  const requests = createAgentRequests(db);
  const readings = createReadings(db);
  const outcomes = createOutcomes(db);
  const connectors = createConnectors(db, discover);
  const board = createBoard((p) => truth.fileOf(p));
  const activity = createActivity(db);
  const links = createLinkCheck();

  const logRun: Gtm["logRun"] = (product, agent, inputs, outputs) =>
    void db.run("insert into runs (product, agent, inputs, outputs, truth_version) values (?, ?, ?, ?, ?)", product, agent, JSON.stringify(inputs), JSON.stringify(outputs), truth.offer(product).version);

  const signal = createLiveSignal(db, events, { offer: (p) => truth.offer(p) }, evidence);

  const canvas = createCanvas(db, {
    offer: (p) => truth.offer(p),
    assets: (p) => listAssets(truth.fileOf(p)),
    products: () => truth.list().map((p) => p.id),
  });

  // ------------------------------------------------------------- event wiring

  events.on("CodeClaimChanged", (e) => {
    const fact = e.text ? quoted(e.text) : "A fact";
    canvas.raise(e.product, "claim_changed", `claim:${e.product}:${e.claimId}`, "block", `${fact}: ${e.status === "removed" ? "its proof is gone from the code" : "its proof changed in the code"}. Check it still holds and confirm it, or fix its proof.`, [
      `claim:${e.claimId}`,
    ]);
  });

  events.on("ClaimRevised", (e) => {
    canvas.resolve(`claim:${e.product}:${e.claimId}`);
    // Copy already out that still says the old words now says something the product doesn't
    // back. It stays flagged until that copy goes out again (its published or sent words change).
    const now = truth.offer(e.product).claims.find((c) => c.id === e.claimId);
    if (now && now.text === e.was && !e.dropped) return;
    const old: Claim = { id: e.claimId, text: e.was, anchor: null, status: "removed", confirmedExcerpt: null, currentExcerpt: null };
    for (const a of listAssets(truth.fileOf(e.product))) {
      const out = a.published?.hash ?? a.delivered?.hash;
      if (!out || claimsUsed(`${a.title}\n${a.body}`, [old]).length === 0) continue;
      const name = a.title.trim() ? `“${a.title.trim()}”` : `The ${ASSET_KIND_LABEL[a.kind].toLowerCase()}`;
      canvas.raise(e.product, "promise_vs_product", `outdated:${e.product}:${a.id}:${e.claimId}:${out}`, "block", `${name} is out and still says ${quoted(e.was)}, which is no longer true. Update it and put it out again.`, [`asset:${a.id}`, `claim:${e.claimId}`, `out:${out}`]);
    }
  });

  events.on("SignalsDismissed", (e) => {
    truth.propose(e.product, "rule", { scope: "global", kind: "note", value: `Score down signals like these: "${e.reason}".` }, `Dismissed ${e.count} times as "${e.reason}".`, "gtm");
  });

  // ------------------------------------------------------------- read models

  // What people said, word for word, by the card it's pinned to. Notes from tools (error logs,
  // deploys) and Claude's own summaries are kept, but they aren't anyone's words.
  const PEOPLE = new Set(["person", "inbound", "community", "search"]);
  const saidOf = (product: string): Record<string, Quote[]> => {
    const found = new Map(signal.signals({ product }).map((s) => [s.id, s]));
    return Object.fromEntries(
      [...truth.evidence(product)].map(([node, ids]) => [
        node,
        ids.flatMap((id) => {
          const s = found.get(id);
          return s && s.status !== "dismissed" && PEOPLE.has(s.kind) && s.evidence.trim() ? [{ id: s.id, quote: s.evidence, source: s.sourceName, url: s.sourceUrl }] : [];
        }),
      ]),
    );
  };
  const quotesOf = (product: string): Quote[] => Object.values(saidOf(product)).flat();

  const assets: Assets = {
    list: (product) => listAssets(truth.fileOf(product)),
    verdict(product, a) {
      const offer = truth.offer(product);
      // What people said, pinned to a card: what copy should sound like, and the only outside
      // backing a number gets. A quote taken off its card stops counting.
      const buyerWords = quotesOf(product).map((q) => q.quote);
      // A reply may also lean on what the person it answers said.
      const answered = (a.replies ?? []).flatMap((id) => {
        const sig = signal.signal(id);
        return [sig.evidence, sig.whyNow, sig.title];
      });
      const v = checkCopy(
        { to: a.to ?? "", subject: a.kind === "email" ? a.title : "", title: a.kind === "email" ? "" : a.title, body: a.body },
        { channel: ASSET_CHANNEL[a.kind], audience: audienceOf(truth.architecture(product), a.card), claims: offer.claims, rules: offer.rules, evidence: [...buyerWords, ...answered], firstTouch: a.kind === "email", known: knownOf(offer), buyerWords },
      );
      // A changelog or post may have no title, and a changelog isn't an article: its length and
      // a page title's length don't apply.
      const skip = new Set([...(a.title.trim() || a.kind === "page" || a.kind === "hero" ? [] : ["title_len"]), ...(a.kind === "changelog" ? ["depth"] : [])]);
      if (!skip.size) return v;
      const checks = v.checks.filter((c) => !skip.has(c.id));
      return { ...v, checks, blocking: checks.filter((c) => c.hard && !c.ok) };
    },
    save: (product, id, patch) => saveAsset(truth.fileOf(product), truth.repoOf(product), id, patch),
    suggest: (product, id, s) => suggestAsset(truth.fileOf(product), truth.repoOf(product), id, s),
    decide: (product, id, accept) => decideSuggestion(truth.fileOf(product), id, accept),
    approve(product, id, expect, override) {
      const a = one(product, id);
      const blocking = assets.verdict(product, a).blocking;
      const said = (c: { label: string; value: string }) => `${c.label} (${c.value})`;
      // A fact the code doesn't back is never approved past; a limit can be, with a reason.
      return approveAsset(truth.fileOf(product), id, expect, { facts: blocking.filter((c) => c.id.startsWith("claims_")).map(said), limits: blocking.filter((c) => !c.id.startsWith("claims_")).map(said) }, override);
    },
    publish: (product, id, replace) => publishAsset(truth.fileOf(product), truth.repoOf(product), id, replace),
    remove: (product, id) => deleteAsset(truth.fileOf(product), id),
    mail(product, id) {
      const a = sendable(product, id);
      if (a.kind !== "email") throw new GtmError("Only an email goes to Gmail drafts. Copy the text and post it yourself.", 409, "not_email");
      // A request for these exact words that is on its way, or that Gmail confirmed, is never filed
      // twice: one draft, not two. One that failed or ended without Gmail's word can be tried again.
      const same = gmailRequests(product, a).find((r) => r.status === "open" || r.status === "running" || (r.status === "done" && r.steps.includes(SAVED_IN_GMAIL)));
      return same ?? requests.file(product, [`asset:${a.id}`], gmailInstruction(product, a), GMAIL_ASKED);
    },
    deliver(product, id, via) {
      const a = sendable(product, id);
      // Only Gmail's own answer counts: Claude saying it's done isn't proof the draft exists.
      if (via === "gmail" && !gmailRequests(product, a).some((r) => r.status === "done" && r.steps.includes(SAVED_IN_GMAIL))) throw new GtmError("Gmail hasn't confirmed the draft yet.", 409, "not_confirmed");
      const done = deliverAsset(truth.fileOf(product), id, via);
      // A reply sent answers the finds it was written for.
      if (done.replies.length) signal.setStatus(done.replies, "answered");
      return done;
    },
  };

  const one = (product: string, id: string): Asset => {
    const a = listAssets(truth.fileOf(product)).find((x) => x.id === id);
    if (!a) throw new GtmError(`No copy called "${id}".`, 404, "no_asset");
    return a;
  };
  // Approved, still exactly the words approved, and not sent yet.
  const sendable = (product: string, id: string): Asset => {
    const a = one(product, id);
    if (a.delivered) throw new GtmError("Already sent.", 409, "delivered");
    if (!a.approved) throw new GtmError("Approve it first. Editing takes the approval back.", 409, "not_approved");
    return a;
  };
  // The one thing the Gmail run is told: make this single draft, never send.
  const gmailInstruction = (product: string, a: Asset): string => {
    const t = outgoing({ to: a.to ?? "", subject: a.title, title: "", body: a.body }, a.id, truth.offer(product).claims);
    return ["Create exactly ONE Gmail draft with the values below. Never send it, and never create a second draft.", `To: ${t.to}`, `Subject: ${t.subject}`, "Body (use it exactly as written):", t.body].join("\n").trim();
  };
  const gmailRequests = (product: string, a: Asset): AgentRequest[] => requests.list(product).filter((r) => r.asked === GMAIL_ASKED && r.selection.includes(`asset:${a.id}`) && r.instruction === gmailInstruction(product, a));

  // Asking Claude to announce what shipped, or a changelog it already wrote, settles the ask.
  const announcing = (product: string, assets: Asset[]): boolean =>
    requests.list(product).some((r) => (r.status === "running" || r.status === "open") && r.instruction.startsWith("Announce what I shipped")) || assets.some((a) => a.kind === "changelog" && a.suggested !== null);
  const day = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const PEOPLE_KINDS = new Set(["person", "inbound", "community", "search", "product"]);
  const firstSentence = (s: string): string => {
    const t = s.replace(/\s+/g, " ").trim();
    const end = /[.!?](\s|$)/.exec(t);
    return end ? t.slice(0, end.index + 1) : t;
  };

  const waiting = (product: string, today = new Date().toISOString().slice(0, 10)): GateItem[] => {
    const offer = truth.offer(product);
    const bet = offer.bet;
    const items: GateItem[] = [];
    // A call: the test's date has passed, or it's been killed.
    if (bet?.stage === "killed") return [{ id: "call", kind: "call", title: "You killed this", sub: [...bet.log].reverse().find((e) => e.stage === "killed")?.why ?? "", ref: null }];
    if (bet?.stage === "testing" && bet.test?.by && bet.test.by < today)
      items.push({ id: "call", kind: "call", title: `The test ended ${day(bet.test.by)}. Keep it or kill it?`, sub: bet.count || betCount(product, bet) ? `${countNow(product, bet)} so far${bet.test.pass ? `, against ${bet.test.pass}` : ""}.` : `Nothing counted${bet.test.pass ? ` against ${bet.test.pass}` : ""}.`, ref: null });
    if (!bet?.says) items.push({ id: "bet", kind: "bet", title: "Write the bet", sub: "", ref: null });
    // Words ready to go out, then words Claude wrote for you to read.
    const assets = listAssets(truth.fileOf(product));
    for (const a of assets) {
      // Its title, else what kind it is: "Send the post". Never its id.
      const name = a.title.trim() ? quoted(a.title) : `the ${ASSET_KIND_LABEL[a.kind].toLowerCase()}`;
      if (a.approved && !a.delivered && !(a.published && a.published.hash === a.hash))
        items.push({ id: `copy-${a.id}`, kind: "copy", title: DELIVERED.has(a.kind) ? `Send ${name}` : `Publish ${name}`, sub: DELIVERED.has(a.kind) ? "Approved" : `Approved · ${a.file ?? "no file chosen"}`, ref: { asset: a.id } });
      else if (a.suggested && !a.suggested.stale) items.push({ id: `copy-${a.id}`, kind: "copy", title: `Read Claude's words for ${name}`, sub: a.suggested.why, ref: { asset: a.id } });
    }
    // Claude's suggested fixes to facts sit right under the fact they fix.
    const open = truth.proposals(product).filter((x) => x.status === "open");
    const factFixes = new Map<string, GateItem[]>();
    for (const pr of open.filter((x) => x.kind === "fact" || x.kind === "claim").sort((a, b) => a.id - b.id)) {
      const parsed = ClaimChange.safeParse(pr.payload);
      if (!parsed.success) continue;
      const fix = parsed.data;
      const current = [...offer.claims, ...offer.held].find((c) => c.id === fix.claim);
      const words = quoted(fix.text ?? current?.text ?? "a fact that's no longer in the file");
      const path = fix.proof ? fix.proof.slice(0, fix.proof.indexOf("#")).trim() : "";
      const kind = fix.kind ?? current?.kind ?? "fact";
      const title = fix.drop
        ? `Claude suggests dropping ${words}`
        : !current && kind !== "fact"
          ? `Claude suggests a new ${CLAIM_KIND_WORD[kind]}: ${words}`
          : path
            ? `Claude suggests: ${words} now proven by ${path}`
            : fix.text
              ? `Claude suggests new words: ${words}`
              : `Claude suggests an update to ${words}`;
      factFixes.set(fix.claim, [...(factFixes.get(fix.claim) ?? []), { id: `proposal-${pr.id}`, kind: "proposal", title, sub: firstSentence(pr.rationale), ref: { proposal: pr.id, claim: fix.claim } }]);
    }
    // Facts nothing proves right now.
    for (const c of offer.claims) {
      // While Claude's fix for a fact waits for you, the fix stands in for the fact: one thing to decide, not a second run.
      if (c.status !== "verified" && !factFixes.has(c.id)) {
        const sub = c.status === "removed" ? "Its proof is gone from the code." : c.status === "stale" ? "Its proof changed in the code." : !c.anchor ? "Nothing in the code proves it." : writtenOnly(c) ? "Only your docs say it." : "Tract couldn't check its proof.";
        // A fact with nothing left to point at can't be vouched for: it needs new proof, or to go.
        const lost = c.status === "removed" || !c.anchor;
        items.push({ id: `${lost ? "fact-lost" : "fact"}-${c.id}`, kind: "fact", title: lost ? `${quoted(c.text)} has no proof` : `Is this true? ${quoted(c.text)}`, sub, ref: { claim: c.id } });
      }
      items.push(...(factFixes.get(c.id) ?? []));
      factFixes.delete(c.id);
    }
    // Fixes to a fact that's already gone from the file: still yours to accept or reject.
    for (const left of factFixes.values()) items.push(...left);
    // An "out and outdated" flag ends once that copy has gone out again with new words.
    const outNow = new Map(assets.map((a) => [a.id, a.published?.hash ?? a.delivered?.hash ?? ""]));
    const current = (al: { refs: string[] }) => {
      const out = al.refs.find((r) => r.startsWith("out:"))?.slice(4);
      const asset = al.refs.find((r) => r.startsWith("asset:"))?.slice(6) ?? "";
      return out === undefined || outNow.get(asset) === out;
    };
    for (const al of canvas.alerts(product).filter((x) => x.kind === "promise_vs_product" && current(x))) items.push({ id: `alert-${al.id}`, kind: "alert", title: al.message, sub: "", ref: { asset: al.refs.find((r) => r.startsWith("asset:"))?.slice(6) } });
    const shipped = unannounced(truth.repoOf(product), assets.find((a) => a.kind === "changelog" && a.published)?.published?.on ?? null);
    if (shipped.commits.length && !announcing(product, assets))
      items.push({ id: "ship", kind: "ship", title: `Tell people what you shipped: ${shipped.commits.length >= 50 ? "50+" : shipped.commits.length} ${shipped.commits.length === 1 ? "change" : "changes"}`, sub: `Latest: “${shipped.commits[0]?.subject ?? ""}”.`, ref: null });
    // What someone said that isn't pinned to a card or answered yet.
    const pinned = new Set([...truth.evidence(product).values()].flat());
    for (const sig of signal.signals({ product, status: "open" }).filter((x) => PEOPLE_KINDS.has(x.kind) && !isDraftNote(x) && !pinned.has(x.id)).slice(0, 8))
      items.push({ id: `find-${sig.id}`, kind: "find", title: sig.kind === "product" ? sig.title : `“${(sig.evidence || sig.title).slice(0, 160)}”`, sub: sig.sourceName, ref: { signal: sig.id } });
    const named = new Map(truth.subjects(product).map((x) => [x.id, x.name]));
    const title = (pr: Proposal): string => {
      if (pr.kind === "rule") return `New rule: ${String((pr.payload as { value?: string }).value ?? "")}`;
      if (pr.kind === "subject") {
        const { from = "", into = "" } = pr.payload as { from?: string; into?: string };
        return `“${named.get(from) ?? from}” and “${named.get(into) ?? into}” are the same: keep “${named.get(into) ?? into}”`;
      }
      return "A new promise or offer line";
    };
    for (const pr of open.filter((x) => x.kind !== "fact" && x.kind !== "claim")) items.push({ id: `proposal-${pr.id}`, kind: "proposal", title: title(pr), sub: pr.rationale, ref: { proposal: pr.id } });
    // Setup is a to-do like any other, not a status light: once it's done it's gone.
    if (!hookInstalled(truth.repoOf(product))) items.push({ id: "setup-commit-check", kind: "setup", title: "Check facts on every commit", sub: "A commit that makes a fact untrue will stop.", ref: null });
    const brief = board.briefs(product)[""];
    if (brief?.next) items.push({ id: brief.adopted ? "advice-taken" : "advice", kind: "advice", title: brief.next, sub: brief.adopted ? "You took this advice" : "Claude's advice", ref: null });
    return items;
  };

  const pageOf = (product: string): string => truth.pages(product).page;

  // Each subject with the cards that show it on the open GTM, the rules scoped to it, the claims about
  // it, and the company record (Live Signal) with its domain. The join is by domain, read each time,
  // so nothing about a company is copied into the file.
  const subjects = (product: string, board: Architecture = truth.architecture(product)): SubjectView[] => {
    const offer = truth.offer(product);
    const companies = new Map(signal.entities().flatMap((e) => (e.kind === "company" && domainOf(e.url) ? [[domainOf(e.url) as string, e.id] as const] : [])));
    return truth.subjects(product).map((x) => ({
      ...x,
      cards: board.nodes.filter((n) => n.subject === x.id).map((n) => n.id),
      rules: offer.rules.filter((r) => r.scope === `audience:${x.id}`).map((r) => r.id),
      claims: [...offer.claims, ...offer.held].filter((c) => c.subject === x.id).map((c) => c.id),
      entity: x.domain ? (companies.get(x.domain) ?? null) : null,
    }));
  };
  const checksInput = (product: string) => {
    const offer = truth.offer(product);
    const all = listAssets(truth.fileOf(product));
    return {
      bet: offer.bet,
      board: truth.architecture(product),
      assets: all.map((a) => ({ ...a, failing: assets.verdict(product, a).blocking.map((c) => `${c.label}: ${c.value}`) })),
      outdated: canvas.alerts(product).filter((al) => al.kind === "promise_vs_product").map((al) => ({ message: al.message, asset: al.refs.find((r) => r.startsWith("asset:"))?.slice(6) ?? null })),
      claims: offer.claims,
      readings: readings.latest(product),
      links: (url: string) => links.get(url),
      today: new Date().toISOString().slice(0, 10),
      count: countNow(product, offer.bet),
      tally: betCount(product, offer.bet)?.tally ?? offer.bet?.tally ?? [],
      trail: trailOf(product),
    };
  };
  // What gives a number a trail besides facts and readings: the offer and bet, what buyers said,
  // and every total of what came back by ref (all of it, and per piece of copy).
  const trailOf = (product: string): string[] => {
    const all = outcomes.list(product);
    const totals = [totalsOf(all), ...Object.values(totalsByAsset(all))];
    return [...knownOf(truth.offer(product)), ...quotesOf(product).map((q) => q.quote), ...totals.flatMap((t) => [...Object.values(t.n), ...Object.values(t.money)].filter((v) => v > 0).map(String))];
  };
  const checks = (product: string): GtmChecks => runChecks(checksInput(product));
  const pageProofs = (product: string): string[] => truth.offer(product).claims.flatMap((c) => (c.anchor?.kind === "url" ? [c.anchor.url] : []));

  // The bet's count from what came back by ref, with where it came from in words.
  const betCount = (product: string, bet = truth.offer(product).bet): (BetCount & { says: string }) | null => {
    const c = betCountOf(bet, outcomes.list(product));
    return c ? { ...c, says: countWords(c) } : null;
  };
  // The count the bet stands at: a tool's reading its number names, else results by ref, else the person's count.
  const countNow = (product: string, bet = truth.offer(product).bet): number => {
    const hit = primaryOf(bet?.primary, Object.values(readings.latest(product)).flat());
    return hit?.value ?? betCount(product, bet)?.n ?? bet?.count?.n ?? 0;
  };
  const runChanges = (product: string, run: string) => truth.history(product).filter((h) => h.run === run);

  return {
    activity,
    observe(product, who, o = {}) {
      activity.observe(product, pageOf(product), who, truth.architecture(product), o);
    },
    baseline(product) {
      activity.baseline(product, pageOf(product), truth.architecture(product));
    },
    checks,
    async checksNow(product) {
      await Promise.all([links.settle(truth.architecture(product).nodes.flatMap((n) => (n.url ? [n.url] : []))), previews.settle(pageProofs(product))]);
      return checks(product);
    },
    async offerNow(product) {
      await previews.settle(pageProofs(product));
      return truth.offer(product);
    },
    keepRun(product, run) {
      const mine = runChanges(product, run).filter((h) => !h.settled);
      if (!mine.length) throw new GtmError("Nothing in that run is waiting to be kept.", 404, "no_change");
      for (const h of mine) truth.keep(product, h.at);
      activity.record(product, { page: pageOf(product), who: "you", kind: "keep", said: `Kept ${mine.length === 1 ? "a change" : `${mine.length} changes`} from ${activity.runs(product, truth.history(product), 40).find((r) => r.id === run)?.agent ?? "an agent"}`, run });
    },
    undoRun(product, run) {
      // History is newest first: the run's oldest change is the last of its entries. Undoing it takes every later change with it.
      const oldest = runChanges(product, run).at(-1);
      if (!oldest) throw new GtmError("That run's changes can't be undone any more.", 404, "no_change");
      truth.undo(product, oldest.at);
      activity.observe(product, pageOf(product), "you", truth.architecture(product), { lead: "Undid a run", run });
    },
    trusted: (product) => activity.setting(product, "trust") === "on",
    setTrusted(product, on) {
      activity.setSetting(product, "trust", on ? "on" : null);
      activity.record(product, { page: pageOf(product), who: "you", kind: "keep", said: on ? "Turned on: keep agents' board changes as they land" : "Turned off: agents' board changes wait for you again" });
    },
    restoreCheckpoint(product, which, by, o = {}) {
      const c = activity.checkpoint(product, which);
      if (c.page !== pageOf(product)) throw new GtmError(`“${c.name}” is a checkpoint of another GTM. Open that one first.`, 409, "other_page");
      if (by === "you") truth.saveProduction(product, c.board);
      else truth.applyByAgent(product, c.board, by, `Went back to the checkpoint “${c.name}”`, { run: o.run ?? undefined });
      activity.observe(product, c.page, by, truth.architecture(product), { lead: `Went back to “${c.name}”`, run: o.run ?? null });
      return truth.architecture(product);
    },
    truth,
    previews,
    requests,
    readings,
    outcomes,
    connectors,
    recordOutcome(o) {
      truth.repoOf(o.product);
      // The ref is the copy's id: the result lands on that copy when there is one.
      const asset = listAssets(truth.fileOf(o.product)).some((a) => a.id === o.ref.trim()) ? o.ref.trim() : null;
      return outcomes.record({ ...o, asset });
    },
    results(product, o = {}) {
      const all = outcomes.list(product, o);
      return { outcomes: all, byAsset: totalsByAsset(all), bet: o.ref ? null : betCount(product) };
    },
    board,
    assets,
    signal,
    canvas,
    events,
    logRun,
    runs: () =>
      db.all("select * from runs order by id desc limit 300").map((r) => ({
        id: num(r.id),
        product: str(r.product),
        agent: str(r.agent),
        inputs: json<string[]>(r.inputs, []),
        outputs: json<string[]>(r.outputs, []),
        truthVersion: str(r.truth_version),
        createdAt: str(r.created_at),
      })),

    waiting,

    confirmClaim(product, claimId) {
      truth.confirmClaim(product, claimId);
      canvas.resolve(`claim:${product}:${claimId}`);
    },

    dropClaim: (product, claimId) => truth.dropClaim(product, claimId),

    subjects,

    workspace(product) {
      const architecture = truth.architecture(product);
      const urls = new Set(architecture.nodes.flatMap((n) => (n.url ? [n.url] : [])));
      const { pages: listed, page } = truth.pages(product);
      const latest = readings.latest(product);
      // The open GTM's bet counts itself when its primary number is a tool's reading, or results by ref.
      const counted = primaryOf(truth.offer(product).bet?.primary, Object.values(latest).flat());
      const byRef = betCount(product);
      const pages = listed.map((p) => (p.id === page && p.bet && (counted || byRef) ? { ...p, bet: { ...p.bet, n: counted?.value ?? byRef?.n ?? p.bet.n, tally: counted ? p.bet.tally : (byRef?.tally.map(({ on, n }) => ({ on, n })) ?? p.bet.tally) } } : p));
      const copy = listAssets(truth.fileOf(product));
      const totals = totalsByAsset(outcomes.list(product));
      return {
        product,
        pages,
        page,
        file: basename(truth.fileOf(product)),
        architecture,
        subjects: subjects(product, architecture),
        history: truth.history(product),
        evidence: Object.fromEntries(truth.evidence(product)),
        previews: [...urls].flatMap((u) => previews.get(u) ?? []),
        requests: requests.list(product),
        readings: latest,
        runner: null,
        briefs: board.briefs(product),
        assets: copy,
        results: Object.fromEntries(
          Object.entries(totals).map(([id, t]) => {
            const a = copy.find((x) => x.id === id);
            return [id, { totals: t, line: totalsLine(t, a?.delivered?.on ?? a?.published?.on ?? null) }];
          }),
        ),
        betCount: byRef,
        recentResults: outcomes.list(product).filter((o) => Date.now() - atMs(o.createdAt) < 30 * 86_400_000).slice(-500),
        pulls: (() => {
          const recent = outcomes.pulls(product);
          const last = recent[0];
          return { last: last ? { at: last.at, ok: last.ok, recorded: last.recorded, note: last.note, missing: last.missing, costUsd: last.costUsd } : null, spent: spentInDay(recent, Date.now()), ceiling: PULL_CEILING_USD };
        })(),
        // Commits since the changelog was last published: what you shipped that nobody's heard about.
        unshipped: unannounced(truth.repoOf(product), listAssets(truth.fileOf(product)).find((a) => a.kind === "changelog" && a.published)?.published?.on ?? null),
        said: saidOf(product),
        bet: truth.offer(product).bet,
        commitCheck: hookInstalled(truth.repoOf(product)),
        waiting: waiting(product),
        activity: activity.list(product, { limit: 80 }),
        runs: activity.runs(product, truth.history(product)),
        checks: checks(product),
        checkpoints: activity.checkpoints(product).filter((c) => c.page === page),
        trusted: activity.setting(product, "trust") === "on",
        // How often each card changed today (since local midnight; Tract runs on the person's machine):
        // the cards that keep changing are the ones under-specified.
        heat: activity.heat(product, new Date(new Date().setHours(0, 0, 0, 0)).toISOString()),
      };
    },

    portfolio(today = new Date().toISOString().slice(0, 10)) {
      return truth.list().map((p): PortfolioRow => {
        const o = truth.offer(p.id);
        const b = o.bet;
        const daysLeft = b?.test?.by ? Math.round((Date.parse(b.test.by) - Date.parse(today)) / 86_400_000) : null;
        // The primary number is the reading whose label the bet names, if a tool measured it.
        const hit = primaryOf(b?.primary, Object.values(readings.latest(p.id)).flat());
        const byRef = hit ? null : betCount(p.id, b);
        const n = hit?.value ?? byRef?.n ?? b?.count?.n ?? 0;
        // A tool's reading has no day-by-day history here: today's count stands in for a checkpoint's day.
        const tally = hit ? [] : (byRef?.tally ?? b?.tally ?? []);
        const pace = b && b.stage === "testing" ? paceOf({ n, of: targetOf(b.test?.pass), start: startOf(b), by: b.test?.by ?? "", amount: isAmount({ pass: b.test?.pass, primary: b.primary }) }, today) : null;
        const cp = b?.stage === "testing" ? nextCheckpoint(checkpointsOf(b, n, today, tally)) : null;
        const factsToCheck = o.claims.filter((c) => c.status !== "verified").length;
        const due =
          b?.stage === "killed"
            ? null
            : b?.stage === "testing" && daysLeft !== null && daysLeft < 0
            ? `The test ended ${-daysLeft}d ago. Keep, kill or scale?`
            : pace?.verdict === "passed"
            ? "It passed. Keep and scale?"
            : cp?.state === "missed"
            ? `${checkpointWords(cp)} Kill it, or say why it goes on?`
            : pace?.verdict === "behind"
            ? `${chanceShort(pace) ? `Only ${chanceShort(pace)} to pass` : "Behind"}: needs ${perWeek(pace.need ?? 0)} a week, getting ${perWeek(pace.rate ?? 0)}. Change the plan or the bet?`
            : factsToCheck
                ? `Check ${factsToCheck} fact${factsToCheck === 1 ? "" : "s"}`
                : !b?.says
                  ? "Write the bet"
                  : null;
        return { product: p.id, name: p.name, bet: b, daysLeft, primary: hit ? { label: hit.label, value: hit.value, before: hit.before, period: hit.period } : null, counted: byRef ? { n: byRef.n, says: byRef.says } : null, pace: pace ? { verdict: pace.verdict, says: paceWords(pace), chance: pace.chance } : null, checkpoint: cp && (cp.state === "later" || cp.state === "missed") ? { by: cp.by, atLeast: cp.atLeast, n: cp.n, state: cp.state, says: checkpointWords(cp) } : null, factsToCheck, due };
      });
    },

    state() {
      const products: ProductSummary[] = truth.list().map((p) => {
        const claims = { verified: 0, stale: 0, removed: 0, unverified: 0 } as Record<(typeof CLAIM_STATUSES)[number], number>;
        // One product whose file is gone or broken mustn't take every other product down with it.
        try {
          const offer = truth.offer(p.id);
          for (const c of offer.claims) claims[c.status] += 1;
          return { id: p.id, name: p.name, dir: p.dir, truthVersion: offer.version, open: signal.signals({ product: p.id, status: "open" }).length, claims, waiting: waiting(p.id).length };
        } catch (e) {
          // A file that's gone may be one commit away: git says which commit deleted it.
          return { id: p.id, name: p.name, dir: p.dir, truthVersion: "", open: 0, claims, waiting: 0, problem: e instanceof Error ? e.message : String(e), ...(e instanceof Error && /^No \.tract file/.test(e.message) ? { missing: true, lost: findLost(p.dir) } : {}) };
        }
      });
      return {
        products,
        signals: signal.signals(),
        entities: signal.entities(),
        alerts: canvas.alerts(),
        proposals: truth.proposals().filter((p) => p.status === "open"),
        runs: db
          .all("select * from runs order by id desc limit 300")
          .map((r) => ({
            id: num(r.id),
            product: str(r.product),
            agent: str(r.agent),
            inputs: json<string[]>(r.inputs, []),
            outputs: json<string[]>(r.outputs, []),
            truthVersion: str(r.truth_version),
            createdAt: str(r.created_at),
          })),
        channels: channelInfo(),
      };
    },
  };
};
