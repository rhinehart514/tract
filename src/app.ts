// Tract, put together: each product's truth (its .tract file), the signals and numbers around it,
// requests to agents, and the activity feed. Changes that reach across call each other directly:
// a fact whose proof moved raises an alert (truth/index.ts), a revised fact resolves it and flags
// copy already out, three dismissals for one reason propose a rule, and a reply sent answers the
// finds it was written for.

import type { DatabaseSync } from "node:sqlite";
import { basename } from "node:path";
import { primaryOf } from "./core/bet.ts";
import { channelInfo, outgoing } from "./core/channels.ts";
import { checkCopy, knownOf, type Verdict } from "./core/checks.ts";
import { ASSET_CHANNEL, type AgentRequest, type Architecture, type Asset, type CLAIM_STATUSES, type GtmChecks, type ProductSummary, type Quote, type State, type Workspace } from "./core/types.ts";
import { createActivity } from "./canvas/activity.ts";
import { alertRef, openAlerts } from "./canvas/alerts.ts";
import { createLinkCheck, runChecks } from "./canvas/gtmchecks.ts";
import { createAgentRequests } from "./canvas/requests.ts";
import { SAVED_IN_GMAIL } from "./canvas/runner.ts";
import { GtmError, json, num, sql, str } from "./shared/sql.ts";
import { createConnectors, discoverWithClaude, type Discover } from "./signal/connectors.ts";
import { createSignals, type SignalInput } from "./signal/index.ts";
import { createPreviews } from "./signal/previews.ts";
import { createReadings } from "./signal/readings.ts";
import { approveAsset, decideSuggestion, deleteAsset, deliverAsset, publishAsset, saveAsset, suggestAsset, type AssetPatch, type Suggestion } from "./truth/assets.ts";
import { findLost } from "./truth/git.ts";
import { createTruth } from "./truth/index.ts";
import { hookInstalled } from "./truth/start.ts";
import { portfolio, shippedSince, todayIso, waiting, type Reads } from "./waiting.ts";

// What the person sees on the request that puts an email in Gmail drafts.
export const GMAIL_ASKED = "Put it in Gmail drafts";

// What people said, word for word, by the card it's pinned to. Notes from tools (error logs,
// deploys) and Claude's own summaries are kept, but they aren't anyone's words.
const PEOPLE = new Set(["person", "inbound", "community", "search"]);
const saidOf = (r: Reads, product: string): Record<string, Quote[]> => {
  const found = new Map(r.signals.signals({ product }).map((s) => [s.id, s]));
  const quote = (id: number): Quote[] => {
    const s = found.get(id);
    return s && s.status !== "dismissed" && PEOPLE.has(s.kind) && s.evidence.trim() ? [{ id: s.id, quote: s.evidence, source: s.sourceName, url: s.sourceUrl }] : [];
  };
  return Object.fromEntries([...r.truth.evidence(product)].map(([node, ids]) => [node, ids.flatMap(quote)]));
};

type Draft = Pick<Asset, "kind" | "title" | "body"> & { to?: string | null; replies?: number[] };

// Every word that goes out, in the .tract file. Agents only suggest; a person approves, then
// publishes it into the repo or sends it themselves. Tract never sends.
const createAssets = (r: Reads) => {
  const { truth } = r;
  const one = (product: string, id: string): Asset => {
    const a = truth.assets(product).find((x) => x.id === id);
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
  const gmailRequests = (product: string, a: Asset): AgentRequest[] => r.requests.list(product).filter((q) => q.asked === GMAIL_ASKED && q.selection.includes(`asset:${a.id}`) && q.instruction === gmailInstruction(product, a));
  const confirmed = (q: AgentRequest) => q.status === "done" && q.steps.includes(SAVED_IN_GMAIL);
  const verdict = (product: string, a: Draft): Verdict => {
    const offer = truth.offer(product);
    // What people said, pinned to a card: what copy should sound like, and the only outside
    // backing a number gets. A reply may also lean on what the person it answers said.
    const buyerWords = Object.values(saidOf(r, product)).flatMap((qs) => qs.map((q) => q.quote));
    const answered = (a.replies ?? []).flatMap((id) => {
      const s = r.signals.signal(id);
      return [s.evidence, s.whyNow, s.title];
    });
    const email = a.kind === "email";
    const v = checkCopy({ to: a.to ?? "", subject: email ? a.title : "", title: email ? "" : a.title, body: a.body }, { channel: ASSET_CHANNEL[a.kind], audience: "default", claims: offer.claims, rules: offer.rules, evidence: [...buyerWords, ...answered], firstTouch: email, known: knownOf(offer), buyerWords });
    // A changelog or post may have no title, and a changelog isn't an article: its length and a
    // page title's length don't apply.
    const skip = [...(a.title.trim() || a.kind === "page" || a.kind === "hero" ? [] : ["title_len"]), ...(a.kind === "changelog" ? ["depth"] : [])];
    const checks = v.checks.filter((c) => !skip.includes(c.id));
    return { ...v, checks, blocking: checks.filter((c) => c.hard && !c.ok) };
  };
  return {
    list: truth.assets,
    verdict,
    save: (product: string, id: string, patch: AssetPatch) => saveAsset(truth.fileOf(product), truth.repoOf(product), id, patch),
    suggest: (product: string, id: string, s: Suggestion) => suggestAsset(truth.fileOf(product), truth.repoOf(product), id, s),
    decide: (product: string, id: string, accept: boolean) => decideSuggestion(truth.fileOf(product), id, accept),
    // `expect`: the hash of the words the person read. A fact the code doesn't back is never
    // approved past; a limit can be, with the person's reason.
    approve(product: string, id: string, expect: string, override?: string): Asset {
      const blocking = verdict(product, one(product, id)).blocking.map((c) => ({ fact: c.id.startsWith("claims_"), said: `${c.label} (${c.value})` }));
      return approveAsset(truth.fileOf(product), id, { expect, override, facts: blocking.filter((c) => c.fact).map((c) => c.said), limits: blocking.filter((c) => !c.fact).map((c) => c.said) });
    },
    // `replace`: the person said to overwrite a file holding words Tract didn't write.
    publish: (product: string, id: string, replace?: boolean) => publishAsset(truth.fileOf(product), truth.repoOf(product), id, replace),
    remove: (product: string, id: string) => deleteAsset(truth.fileOf(product), id),
    // Files the request that puts an approved email in Gmail drafts. A request for these exact
    // words on its way, or one Gmail confirmed, is never filed twice: one draft, not two.
    mail(product: string, id: string): AgentRequest {
      const a = sendable(product, id);
      if (a.kind !== "email") throw new GtmError("Only an email goes to Gmail drafts. Copy the text and post it yourself.", 409, "not_email");
      const same = gmailRequests(product, a).find((q) => q.status === "open" || q.status === "running" || confirmed(q));
      return same ?? r.requests.file(product, [`asset:${a.id}`], gmailInstruction(product, a), GMAIL_ASKED);
    },
    // The person sent it: Gmail confirmed the draft (Claude saying so isn't proof), or they copied it.
    // A reply sent answers the finds it was written for.
    deliver(product: string, id: string, via: "gmail" | "copied"): Asset {
      const a = sendable(product, id);
      if (via === "gmail" && !gmailRequests(product, a).some(confirmed)) throw new GtmError("Gmail hasn't confirmed the draft yet.", 409, "not_confirmed");
      const done = deliverAsset(truth.fileOf(product), id, via);
      r.signals.setStatus(done.replies, "answered");
      return done;
    },
  };
};

const runsLog = (r: Reads) =>
  r.db.all("select * from runs order by id desc limit 300").map((x) => ({ id: num(x.id), product: str(x.product), agent: str(x.agent), inputs: json<string[]>(x.inputs, []), outputs: json<string[]>(x.outputs, []), truthVersion: str(x.truth_version), createdAt: str(x.created_at) }));

// One product in the list. One whose file is gone or broken mustn't take every other down with
// it; a file that's gone may be one commit away, and git says which commit deleted it.
const summary = (r: Reads, p: { id: string; name: string; dir: string }): ProductSummary => {
  const claims: Record<(typeof CLAIM_STATUSES)[number], number> = { verified: 0, stale: 0, removed: 0, unverified: 0 };
  try {
    const offer = r.truth.offer(p.id);
    for (const c of offer.claims) claims[c.status] += 1;
    return { ...p, truthVersion: offer.version, open: r.signals.signals({ product: p.id, status: "open" }).length, claims, waiting: waiting(r, p.id).length };
  } catch (e) {
    const problem = e instanceof Error ? e.message : String(e);
    return { ...p, truthVersion: "", open: 0, claims, waiting: 0, problem, ...(problem.startsWith("No .tract file") ? { missing: true, lost: findLost(p.dir) } : {}) };
  }
};

export const createGtm = (raw: DatabaseSync, discover: Discover = discoverWithClaude()) => {
  const db = sql(raw);
  const truth = createTruth(db);
  const signals = createSignals(db);
  const reads: Reads = { db, truth, signals, requests: createAgentRequests(db), readings: createReadings(db) };
  const activity = createActivity(db);
  const assets = createAssets(reads);
  const links = createLinkCheck();
  const previews = createPreviews(db);
  const pageOf = (product: string): string => truth.pages(product).page;
  const checks = (product: string): GtmChecks => {
    const offer = truth.offer(product);
    const outdated = openAlerts(db, truth, product).filter((al) => al.kind === "promise_vs_product");
    const failing = (a: Asset) => assets.verdict(product, a).blocking.map((c) => `${c.label}: ${c.value}`);
    const readings = reads.readings.latest(product);
    return runChecks({ bet: offer.bet, board: truth.architecture(product), assets: truth.assets(product).map((a) => ({ ...a, failing: failing(a) })), outdated: outdated.map((al) => ({ message: al.message, asset: alertRef(al, "asset") ?? null })), claims: offer.claims, readings, links: (url) => links.get(url), today: todayIso() });
  };
  // The board as it is now, compared with the last one seen: what changed goes in the feed.
  const observe = (product: string, who: string, o: { run?: string | null; lead?: string } = {}) => activity.observe(product, { page: pageOf(product), who, board: truth.architecture(product), ...o });
  const runChanges = (product: string, run: string) => truth.history(product).filter((h) => h.run === run);
  return {
    ...reads,
    activity,
    assets,
    previews,
    connectors: createConnectors(db, discover),
    signal: {
      ...signals,
      addSignal: (input: SignalInput) => signals.add(input, truth.offer(input.product).version),
      // Three dismissals for the same reason propose a rule.
      dismiss(ids: number[], reason: string) {
        const { signals: out, times } = signals.dismiss(ids, reason);
        const product = out[0]?.product;
        if (product && times >= 3 && times - ids.length < 3) truth.propose(product, { kind: "rule", payload: { scope: "global", kind: "note", value: `Score down signals like these: "${reason}".` } }, `Dismissed ${times} times as "${reason}".`, "gtm");
        return out;
      },
    },
    alerts: (product?: string) => openAlerts(db, truth, product),
    // An agent's tool call over MCP: what it read and what it wrote.
    logRun: (product: string, agent: string, inputs: string[], outputs: string[]) => void db.run("insert into runs (product, agent, inputs, outputs, truth_version) values (?, ?, ?, ?, ?)", product, agent, JSON.stringify(inputs), JSON.stringify(outputs), truth.offer(product).version),
    observe,
    // Remember the board as it is before a write, the first time Tract sees this GTM.
    baseline: (product: string) => activity.baseline(product, pageOf(product), truth.architecture(product)),
    record: (product: string, line: Omit<Parameters<typeof activity.record>[1], "page">) => activity.record(product, { page: pageOf(product), ...line }),
    // The GTM's checks with what's known about links now; checksNow waits for the links first.
    checks,
    async checksNow(product: string): Promise<GtmChecks> {
      await links.settle(truth.architecture(product).nodes.flatMap((n) => (n.url ? [n.url] : [])));
      return checks(product);
    },
    // Keep or undo every change in one agent run.
    keepRun(product: string, run: string) {
      const mine = runChanges(product, run).filter((h) => !h.settled);
      if (!mine.length) throw new GtmError("Nothing in that run is waiting to be kept.", 404, "no_change");
      for (const h of mine) truth.keep(product, h.at);
      const agent = activity.runs(product, truth.history(product), 40).find((x) => x.id === run)?.agent ?? "an agent";
      activity.record(product, { page: pageOf(product), who: "you", kind: "keep", said: `Kept ${mine.length === 1 ? "a change" : `${mine.length} changes`} from ${agent}`, run });
    },
    // History is newest first: the run's oldest change is the last of its entries. Undoing it takes every later change with it.
    undoRun(product: string, run: string) {
      const oldest = runChanges(product, run).at(-1);
      if (!oldest) throw new GtmError("That run's changes can't be undone any more.", 404, "no_change");
      truth.undo(product, oldest.at);
      observe(product, "you", { lead: "Undid a run", run });
    },
    // The person's switch: agents' board changes are kept as they land. Off unless they turn it on.
    trusted: (product: string) => activity.setting(product, "trust") === "on",
    setTrusted(product: string, on: boolean) {
      activity.setSetting(product, "trust", on ? "on" : null);
      activity.record(product, { page: pageOf(product), who: "you", kind: "keep", said: on ? "Turned on: keep agents' board changes as they land" : "Turned off: agents' board changes wait for you again" });
    },
    // Put a checkpoint's board back. A person's restore takes the whole board back; an agent's
    // only takes back agents' cards, like any agent change.
    restoreCheckpoint(product: string, which: number | string, by: string, run: string | null = null): Architecture {
      const c = activity.checkpoint(product, which);
      if (c.page !== pageOf(product)) throw new GtmError(`“${c.name}” is a checkpoint of another GTM. Open that one first.`, 409, "other_page");
      if (by === "you") truth.saveProduction(product, c.board);
      else truth.applyByAgent(product, c.board, { by, why: `Went back to the checkpoint “${c.name}”`, run: run ?? undefined });
      activity.observe(product, { page: c.page, who: by, board: truth.architecture(product), lead: `Went back to “${c.name}”`, run });
      return truth.architecture(product);
    },
    confirmClaim: (product: string, claimId: string) => truth.confirmClaim(product, claimId),
    waiting: (product: string, today?: string) => waiting(reads, product, today),
    portfolio: (today?: string) => portfolio(reads, today),
    state: (): State => ({ products: truth.list().map((p) => summary(reads, p)), signals: signals.signals(), entities: signals.entities(), alerts: openAlerts(db, truth), proposals: truth.proposals().filter((p) => p.status === "open"), runs: runsLog(reads), channels: channelInfo() }),
    // Everything the app needs for one product.
    workspace(product: string): Workspace {
      const architecture = truth.architecture(product);
      const urls = new Set(architecture.nodes.flatMap((n) => (n.url ? [n.url] : [])));
      const { pages: listed, page } = truth.pages(product);
      const readings = reads.readings.latest(product);
      const bet = truth.offer(product).bet;
      const all = truth.assets(product);
      // The open GTM's bet counts itself when its primary number is a tool's reading.
      const counted = primaryOf(bet?.primary, Object.values(readings).flat());
      const pages = listed.map((p) => (p.id === page && p.bet && counted ? { ...p, bet: { ...p.bet, n: counted.value } } : p));
      const day = new Date(Date.now() - 24 * 3600_000).toISOString();
      const history = truth.history(product);
      return { product, pages, page, file: basename(truth.fileOf(product)), architecture, history, evidence: Object.fromEntries(truth.evidence(product)), previews: previews.all().filter((p) => urls.has(p.url)), requests: reads.requests.list(product), readings, runner: null, briefs: truth.briefs(product), assets: all, unshipped: shippedSince(reads, product, all), said: saidOf(reads, product), bet, commitCheck: hookInstalled(truth.repoOf(product)), waiting: waiting(reads, product), activity: activity.list(product, { limit: 80 }), runs: activity.runs(product, history), checks: checks(product), checkpoints: activity.checkpoints(product).filter((c) => c.page === page), trusted: activity.setting(product, "trust") === "on", heat: activity.heat(product, day) };
    },
  };
};

export type Gtm = ReturnType<typeof createGtm>;
