// The composition root. It builds the three contexts, gives each only the ports
// it needs, wires domain events between them, and exposes the use cases that
// span contexts plus the read models the app and agents look at.
//
//   Product Truth ──CodeClaimChanged──────────▶ Strategy Canvas (alert; copy using it blocked)
//   Product Truth ──ClaimRevised──────────────▶ Strategy Canvas (that fact's alert resolved)
//   Live Signal ───SignalsDismissed───────────▶ Product Truth (rule proposal)
//   Copy delivered (a reply sent) ─────────────▶ Live Signal (the finds it answers, answered)

import { basename } from "node:path";
import { checkpointsOf, checkpointWords, chanceShort, nextCheckpoint, paceInput, paceOf, paceWords, perWeek, primaryOf } from "./core/bet.ts";
import { betMissing, betWritten } from "./core/betsentence.ts";
import { bindingOf, boundWords, countBet, countsItself, countsProducts, proposeBinding, type BoundCount, type CountProposal } from "./core/binding.ts";
import { codeTools, codeToolsNow } from "./truth/codetools.ts";
import { createCanvas, type StrategyCanvas } from "./canvas/index.ts";
import { localDay } from "./core/dates.ts";
import { communityOfCopy, firstTouchChecks, GUARDRAILS, firstTouchesOn, isFirstTouch, isPauseKind, pausesInForce, remoteCommunity, teamTouches, type Pause } from "./core/firsttouch.ts";
import { createCommunities, type Communities } from "./signal/communities.ts";
import { agentItems, branchItems, daysLeftOf, findDecisions, groupDecisions, isDecision, rankDecisions, rankItems, reconfirmDue, reconfirmItem, type Decision, type DecisionSource } from "./core/decide.ts";
import { createAgentRequests, GMAIL_ASKED, type AgentRequests } from "./canvas/requests.ts";
import { createBoard, type Board } from "./canvas/board.ts";
import { channelInfo, outgoing, TOO_LONG_FOR } from "./core/channels.ts";
import { checkCopy, fixFirst, knownOf, onlyUnconfirmed, type Verdict } from "./core/checks.ts";
import { firstTouchItems, OWN_YES, replyBatch, type ReplyBatch } from "./core/replies.ts";
import type { CommunityRule } from "./core/distribution.ts";
import { audienceOf } from "./core/rulecheck.ts";
import { ASSET_CHANNEL, ASSET_KIND_LABEL, CLAIM_KIND_WORD, isDraftNote, type AgentRequest, type Asset, type CodeChange, type AssetItem, type AssetKind, type Claim, type GateItem, type Quote, type CLAIM_STATUSES, type PortfolioRow, type Workspace, type ProductSummary, type Proposal, type Run, type State, type SubjectView, type SurfacePreview } from "./core/types.ts";
import { domainOf } from "./core/subjects.ts";
import { GtmError } from "./shared/errors.ts";
import { eventBus, type EventBus } from "./shared/events.ts";
import { json, num, str } from "./shared/sql.ts";
import type { WorkspaceStore } from "./core/store.ts";
import { createRows, type RowEntry } from "./home.ts";
import { backfillSignalEvidence, createLiveSignal, type LiveSignal } from "./signal/index.ts";
import { createConnectors, discoverWithClaude, type Connectors, type Discover } from "./signal/connectors.ts";
import { createEvidence } from "./signal/evidence.ts";
import { createPreviews, pageExcerpt, type FetchHtml, type Previews } from "./signal/previews.ts";
import { createShots, type Shoot, type Shots } from "./signal/shots.ts";
import { claimSentences, pageChanges, type ThingRival, type Things, type ThingShot } from "./core/things.ts";
import { createReach, visit, type Reach, type ReachOptions } from "./signal/capabilities.ts";
import { createQuotes, type Pages, type Quotes } from "./signal/quotes.ts";
import { createReadings, type Readings } from "./signal/readings.ts";
import { createOutcomes, type OutcomeInput, type Outcomes } from "./signal/outcomes.ts";
import type { EntityInput } from "./signal/entities.ts";
import { readSaid, type SaidAsk, type SaidChoice, type SaidKind } from "./core/said.ts";
import { answeredAsks, askedAssetId, countsOf, maybeShippedId, maybeShippedTitle, peopleLine, relationshipsOf, type Relationship, type Shipped } from "./core/relationships.ts";
import { atMs, countWords, currencyOf, MONEY_KINDS, nearRef, PULL_CEILING_USD, shortLine, spentInDay, totalsByAsset, totalsLine, totalsOf, type BetCount, type Outcome, type Totals } from "./core/outcomes.ts";
import { SAVED_IN_GMAIL, type AgentRunner } from "./canvas/runner.ts";
import { runTests } from "./canvas/testrun.ts";
import { createCodeChanges, type CodeChanges } from "./canvas/changes.ts";
import { proveFacts, type ProveResult } from "./canvas/proving.ts";
import { checkOffer } from "./truth/check.ts";
import { createCopies, foldersOf, type Copies } from "./truth/copies.ts";
import { createPictures, type Pictures } from "./truth/picture.ts";
import { createShipping, type ShippingOf } from "./truth/shipping.ts";
import { createSessions, type Sessions } from "./signal/sessions.ts";
import { parseAnchor, proofLines, readAnchor } from "./truth/anchors.ts";
import { agentWord } from "./core/text.ts";
import { approveAsset, approveItem, approveTemplate, decideSuggestion, deleteAsset, DELIVERED, deliverAsset, draftAsset, itemsMissing, itemValues, listAssets, publishAsPullRequest, publishAsset, saveAsset, settlePullRequests, suggestAsset, type ItemInput } from "./truth/assets.ts";
import { branchState, freshWorktree, keepBranch, localWorktree, lookWithGh, originOf, pullRequestReady, pushAndOpen, runCommand, takeBranch, watchPullRequests, type GhRun, type PullRequestLook } from "./truth/pullrequest.ts";
import { namedValues, offerLines, offerOn, offerTitle, ownAudiences } from "./core/offers.ts";
import { createProductTruth, type ProductTruth } from "./truth/index.ts";
import { recentWork, unannounced, unannouncedDetail, type ShippedDetail } from "./truth/shipped.ts";
import { FROM_PEOPLE, looseNotes, unsaidFacts, type Openings } from "./core/think.ts";
import { findLost } from "./truth/lost.ts";
import { hookInstalled, online } from "./truth/start.ts";
import { createProjects, type Projects } from "./truth/found.ts";
import { startFiles } from "./truth/landing.ts";
import { judgeStart, startInputOf, type StartVerdict } from "./core/started.ts";
import { claimsUsed, quoted, renderCitations, writtenOnly } from "./core/claimtext.ts";
import { INDEX, placesNamed } from "./core/distribution.ts";
import { fillInstruction, fillPrefix, jobKey, listCounts, parseJob, type Job, type JobRun, type ListInfo, type ListRow } from "./core/lists.ts";
import { isWebUrl } from "./core/ref.ts";
import { createWork, type WorkBook } from "./truth/work.ts";
import { becomingIn, changeProduct, checkLine, checkMission, checkVersion, LineIn, MissionIn, setVersion, type ProductChange } from "./truth/becoming.ts";
import { lineChanges, readBecoming, type Becoming, type BecomingRead, type LineChange, type MissionChange } from "./core/becoming.ts";
import { branchesOf, mainOf, signalPages, type Branch } from "./core/branches.ts";
import type { Part } from "./core/forks.ts";
import { askThemes, buildOf, peopleCount, shippedDrafts, themeKey, type AskChain } from "./core/ship.ts";
// Every channel's length and count limits, by check id.
const LIMIT_IDS = new Set(Object.values(INDEX).flatMap((r) => r.limits.map((l) => l.id)));
import { ClaimChange } from "./truth/index.ts";
import { createActivity, type Activity } from "./canvas/activity.ts";
import { createTraces, type Traces } from "./canvas/traces.ts";
import { ownHostOf } from "./core/hosts.ts";
import { createRecord, type RecordStore } from "./record/index.ts";
import { readingOf } from "./env/captainread.ts";
import { createFlowStore, type FlowStore } from "./env/flowstore.ts";
import { createSaid, type Said } from "./env/said.ts";
import { createWorkStore, type WorkStore } from "./env/workstore.ts";
import { createBroughtStore, type BroughtStore } from "./env/broughtstore.ts";
import { createLiveStore, type LiveStore } from "./env/livestore.ts";
import type { Hosting } from "./signal/live.ts";
import type { Readers } from "./signal/bring.ts";
import { vouch } from "./env/receipts.ts";
import { createBudget, type Budget } from "./canvas/budget.ts";
import { createLinkCheck, runChecks } from "./canvas/gtmchecks.ts";
import type { ArchNode, Architecture, Check, GtmChecks, Offer, Signal } from "./core/types.ts";

export interface Gtm {
  truth: ProductTruth;
  signal: LiveSignal;
  canvas: StrategyCanvas;
  events: EventBus;
  previews: Previews;
  // Pictures of pages, taken when a snapshot is (when this machine has a browser for it).
  shots: Shots;
  requests: AgentRequests;
  readings: Readings;
  outcomes: Outcomes;
  // Communities a first touch goes into: their rules as read, and resuming one a person paused.
  communities: Communities;
  // Communities paused for this product's first touches, with what paused each.
  pausedCommunities(product: string): Promise<(Pause & { label: string })[]>;
  // A person's action only (the app and the CLI, never MCP): first touches may go there again.
  resumeCommunity(product: string, community: string): Promise<void>;
  connectors: Connectors;
  // One daily budget for agent work across every product (src/canvas/budget.ts).
  budget: Budget;
  board: Board;
  assets: Assets;
  // Changes to the product's own code, prepared as pull requests (src/canvas/changes.ts).
  changes: CodeChanges;
  // Re-proves facts only docs back against the code (src/canvas/proving.ts).
  proveFacts(product: string, runner: AgentRunner | null, o?: { force?: boolean; now?: number }): Promise<ProveResult>;

  // Where people data lives (Postgres): the app's live feed listens to it.
  store: WorkspaceStore;

  // A result that came back by ref: tied to the copy the ref names, kept once per tool and its id.
  // `who`: the person or company a tool said it was (a Stripe customer's email), matched to an entity
  // here and tied to the result in Postgres; the result itself never carries it.
  // Everything recordOutcome would refuse it for, without keeping it: what's asked for is right before a person reads it.
  checkOutcome(o: Omit<OutcomeInput, "asset">): Promise<{ currency: string | null; asset: string | null }>;
  // Counts the payments agents told of that these answers, straight from Stripe, show. The rest wait for a person.
  vouch(product: string, answers: string[]): Promise<{ counted: number; waiting: number }>;
  recordOutcome(o: Omit<OutcomeInput, "asset">, who?: EntityInput): Promise<{ outcome: Outcome; duplicate: boolean; entity: number | null }>;
  // Where each person or company stands with a product, derived from signals, copy that went to them
  // and results tied to them (core/relationships.ts). People data: for this machine only.
  relationships(product: string, today?: string): Promise<Relationship[]>;
  // Main and its branches (every GTM page), each with its people, its prediction against what came
  // back, and what Tract would do: keep, kill or merge (core/branches.ts, adr 0023).
  branches(product: string, today?: string): Promise<Branch[]>;
  // What people asked for, by theme, each with the change building it and the "it shipped" replies
  // drafted when it merged (core/ship.ts, docs/done.md step 10). People data: for this machine only.
  asks(product: string): Promise<AskChain[]>;
  // A person's yes to build what people asked for: a change whose instruction carries the theme and the
  // askers' words, started at once. Agents ask (build-ask with a theme); they never start.
  buildAsk(product: string, theme: string, runner: AgentRunner | null): Promise<CodeChange>;
  // The "it shipped" replies for a merged change that built an ask, drafted once, for exactly its askers.
  draftShipped(product: string, change: number): Promise<string[]>;
  // A person's word on "Looks like X may have shipped: say so?": yes records a merged change for X that
  // answers exactly those asks and drafts "it shipped" to them; no sets the suggestion aside. Never over MCP.
  settleShipped(product: string, theme: string, yes: boolean): Promise<CodeChange | null>;
  // A person's call: fold a branch into main, whole or by parts. No payment is asked for (docs/adr/0053).
  mergeBranch(product: string, id: string, why: string, parts?: Part[]): Promise<Branch[]>;
  // A result in one plain sentence ("Dee replied", "Sam paid $49"): read in core/said.ts, recorded by
  // hand and tied to the person. A question with its choices when any part is unclear; never a guess.
  said(product: string, sentence: string, choice?: SaidChoice): Promise<{ ask: SaidAsk } | { recorded: { outcome: Outcome; kind: SaidKind; who: { id: number; name: string } } }>;
  // What came back for a product: every outcome, totals per copy, and the bet's count from them.
  results(product: string, o?: { ref?: string }): Promise<{ outcomes: Outcome[]; byAsset: Record<string, Totals>; bet: (BetCount & { says: string }) | null }>;

  activity: Activity;
  // Each tool call an agent made over tract mcp, read back as the path each run walked (src/canvas/traces.ts).
  traces: Traces;
  // What changed, what was read about it, and what one did to the other (src/record).
  record: RecordStore;
  // What was said through the protocol, and the keys it was said with (src/env).
  statements: Said;
  // Where each signal is in a flow, and whose turn it is (src/env/flowstore.ts).
  flows: FlowStore;
  workspaces: WorkStore;
  // What was brought in from outside, taken apart into items.
  brought: BroughtStore;
  // The pages put live, and whether they still open.
  live: LiveStore;
  // Whether words quoted as evidence are on the page they were quoted from (src/signal/quotes.ts).
  quotes: Quotes;
  // What agents connected, and the calls Tract makes with it (src/signal/capabilities.ts).
  reach: Reach;
  // Projects on this computer, whether or not they're a business here (src/truth/found.ts).
  projects: Projects;
  // What a product is made of, read from its code and kept up to date with it (docs/adr/0066, 0067).
  pictures: Pictures;
  // Which of these addresses the product's own site says aren't there. Empty when it can't be asked.
  missing(product: string, paths: readonly string[]): Promise<string[]>;
  // What's changed on each working copy and not merged yet, every folder those are in, what's been merged
  // and put live, and the coding agents seen on this computer. All only read.
  copies: Copies;
  folders(repo: string): Promise<string[]>;
  shipping: ShippingOf;
  sessions: Sessions;

  logRun(product: string, agent: string, inputs: string[], outputs: string[]): Promise<void>;
  // The board as it is now, compared with the last one seen: what changed goes in the feed.
  observe(product: string, who: string, o?: { run?: string | null; lead?: string }): Promise<void>;
  // Remember the board as it is before a write, the first time Tract sees this GTM.
  baseline(product: string): Promise<void>;
  // The GTM's checks with what's known about links now; checksNow waits for the links first.
  checks(product: string): Promise<GtmChecks>;
  // What shipped since the changelog last went out, each commit with a short body and the files it touched.
  shipped(product: string): Promise<{ commits: ShippedDetail[]; problem: string | null }>;
  checksNow(product: string): Promise<GtmChecks>;
  // Whether the product is started (src/core/started.ts): main drafted from the code, the template
  // README and the landing page's unbacked claims not taken as the product, a branch, no red an agent
  // can fix. What's missing comes back in plain lines.
  started(product: string): Promise<StartVerdict>;
  // What Claude judges openings, conflicts and drift from (tract context): facts nothing
  // public says yet, what people asked in the last 30 days, the person's notes nothing has answered,
  // and the last 14 days of commits. `problem`: git couldn't be read.
  openings(product: string): Promise<Openings & { problem: string | null }>;
  // Read the pages the product's facts rest on (each at most once per cache window), then the offer.
  offerNow(product: string): Promise<Offer>;
  // Keep or undo every change in one agent run.
  keepRun(product: string, run: string): Promise<void>;
  undoRun(product: string, run: string): Promise<void>;
  // The person's switch: Claude's board changes are kept as they land. Off unless they turn it on.
  trusted(product: string): Promise<boolean>;
  setTrusted(product: string, on: boolean): Promise<void>;
  // Put a checkpoint's board back. A person's restore takes the whole board back; an agent's
  // only takes back agents' cards, like any agent change.
  restoreCheckpoint(product: string, checkpoint: number | string, by: string, o?: { run?: string | null }): Promise<Architecture>;
  runs(): Promise<Run[]>;

  // Human use cases that cross contexts.
  confirmClaim(product: string, claimId: string): Promise<void>;
  // Take a fact out of the .tract file, and any alert about it with it.
  dropClaim(product: string, claimId: string): Promise<void>;
  // Point a fact at where it's true now (a renamed file, moved code), and settle any alert about it.
  moveProof(product: string, claimId: string, to: string): Promise<Claim>;

  // `lean`: the menu only, with no finds or people (what the app reads).
  state(o?: { lean?: boolean }): Promise<State>;
  // One product's row, its decisions and its menu line: what the app reads again when only that
  // product changed.
  portfolioRow(product: string, today?: string): Promise<{ row: PortfolioRow | null; source: DecisionSource | null; summary: ProductSummary }>;
  // What waits on the person for one product, most pressing first. Nothing else asks for a click.
  waiting(product: string, today?: string): Promise<GateItem[]>;
  // Everything the app needs for one product.
  workspace(product: string): Promise<Workspace>;
  // Cards' lists (core/lists.ts): every card's count and job; one card's rows for its table; the
  // person's switch for its job; and the request that fills it (the caller starts the runner).
  lists(product: string, now?: number): Promise<Record<string, ListInfo>>;
  listRows(product: string, card: string): Promise<ListRow[]>;
  setJob(product: string, card: string, job: Job | null): Promise<void>;
  fillRequest(product: string, card: string): Promise<AgentRequest>;
  // The product's real things: its pages with proof under each sentence that states a fact, its
  // rivals' pages and what changed on them, and where you put each on the canvas.
  things(product: string): Promise<Things>;
  setThingsLayout(product: string, moves: Record<string, [number, number]>): Promise<Things["layout"]>;
  // How each group of buyers works, as agents have learned it (docs/adr/0031).
  work: WorkBook;
  // What the product is and could become (docs/adr/0032). A mission or line given to `change` waits for the person's yes.
  becoming: {
    raw(product: string): Promise<Becoming>;
    read(product: string): Promise<BecomingRead>;
    change(product: string, c: ProductChange & { line?: LineChange; mission?: MissionChange }, why: string, by: string): Promise<{ proposals: number[]; now: BecomingRead }>;
    // A branch is this version of the product. `checkVersion` refuses one before its branch is made.
    checkVersion(product: string, is: string): Promise<void>;
    setVersion(product: string, branch: string, is: string, by: string): Promise<void>;
  };
  // The product's subjects, each with what references it and the company record it matches by domain.
  subjects(product: string): Promise<SubjectView[]>;
  // Every product as the weekly review sees it: its bet, its test, its number, what's due.
  portfolio(today?: string): Promise<PortfolioRow[]>;
  // What to decide first across every product, ranked (core/decide.ts): each product's waiting
  // items in one list, with the portfolio rows, read once.
  home(today?: string): Promise<{ products: PortfolioRow[]; decisions: Decision[] }>;
  close(): Promise<void>;
}

// Every word that goes out, in the .tract file. Agents only suggest; a person approves,
// then publishes it into the repo or sends it themselves.
export interface Assets {
  list(product: string): Promise<Asset[]>;
  // Checked against the offer of the GTM it's for (`gtm`), with its named values filled in. A template
  // is checked as its first item reads; `item` checks one item.
  verdict(product: string, a: Pick<Asset, "kind" | "title" | "body"> & { id?: string; to?: string | null; replies?: number[]; card?: string | null; gtm?: string | null; items?: Pick<AssetItem, "key" | "to" | "with">[] }, item?: string): Promise<Verdict>;
  save(product: string, id: string, patch: { kind?: AssetKind; card?: string | null; title?: string; body?: string; file?: string | null; to?: string | null; items?: ItemInput[] | null }): Promise<Asset>;
  suggest(product: string, id: string, s: { kind?: AssetKind; card?: string | null; gtm?: string; file?: string | null; to?: string | null; replies?: number[]; items?: ItemInput[]; title: string; body: string; why: string; by: string }): Promise<Asset>;
  decide(product: string, id: string, accept: boolean): Promise<Asset>;
  // `expect`: the hash of the words the person read; `reads`: of the words as they read, values filled
  // in. `override`: their reason to approve past a limit.
  approve(product: string, id: string, expect: string, override?: string, reads?: string): Promise<Asset>;
  // Human-only: a template approved once, after its sample and what it touches were shown. Every item
  // is checked; any that fails comes back on its own.
  approveTemplate(product: string, id: string, seen: { hash: string; sample: string[]; touches: string }): Promise<{ asset: Asset; approved: string[]; held: { key: string; why: string[] }[] }>;
  // Human-only: one item of a template, approved on its own (a first touch, which a template's yes leaves out).
  approveItem(product: string, id: string, key: string, hash: string): Promise<Asset>;
  // The replies waiting for a yes: the batch (people already in a conversation), its sample and what the
  // yes touches, and the first touches that each wait for their own yes. With each template's items
  // that are first touches.
  replies(product: string): Promise<ReplyBatch & { items: Record<string, string[]> }>;
  // Human-only: the batch approved once, after its sample and what it touches were shown (docs/adr/0010).
  // Every reply is still checked; any that fails, or turned into a first touch, comes back on its own.
  approveReplies(product: string, seen: { ids: string[]; sample: string[]; touches: string; hashes: Record<string, string>; reads: Record<string, string> }): Promise<{ approved: string[]; held: { id: string; why: string[] }[] }>;
  // Files the request that puts an approved email in Gmail drafts. Tract never sends.
  mail(product: string, id: string): Promise<AgentRequest>;
  // The person sent an approved post or email (or one item of a template): Gmail confirmed the draft, or they copied it.
  deliver(product: string, id: string, via: "gmail" | "copied", item?: string): Promise<Asset>;
  // `replace`: the person said to overwrite a file holding words Tract didn't write.
  publish(product: string, id: string, replace?: boolean): Promise<Asset>;
  // Human-only: write the file on a new branch and open a pull request through the person's own gh.
  // Merging it is their yes. `run`: how git and gh run (tests pass a fake gh).
  publishPullRequest(product: string, id: string, run?: GhRun): Promise<Asset>;
  remove(product: string, id: string): Promise<void>;
}

// What the person sees on the request that puts an email in Gmail drafts.
export { GMAIL_ASKED };


// `pages`: how pages are fetched and how long a reading counts (tests use a local server).
// `pages.shoot`: how a page's picture is taken (the app passes Playwright's; without it, pages show
// their link preview).
// `gh`: how git and gh run for pull requests (tests pass one that records what it was asked).
// `pullRequests`: how a pull request's state is read (gh pr view).
export const createGtm = async (db: WorkspaceStore, discover: Discover = discoverWithClaude(), pages: { fetchHtml?: FetchHtml; freshMs?: number; timeoutMs?: number; shoot?: Shoot | null; pullRequests?: PullRequestLook; gh?: GhRun; shipping?: ShippingOf; sessions?: Sessions; quotes?: Pages; brought?: Readers; hosting?: Hosting; reach?: ReachOptions; tests?: typeof runTests } = {}): Promise<Gtm> => {
  const events = eventBus(db);
  const evidence = createEvidence(db);
  const shots = createShots(db, pages.shoot ?? null);
  const previews = createPreviews(db, evidence, pages.fetchHtml, { ...pages, shots });
  // Proof on a page is checked against its latest snapshot. Reading a fact asks for a fresh one in
  // the background; a page that didn't answer keeps its last snapshot and says so.
  const truth = createProductTruth(db, events, {
    evidence: async (id) => (await evidence.find(id)) !== null,
    web: async (url) => {
      await previews.watch(url);
      const s = await previews.state(url);
      const failed = s.error ? `couldn't check the page${s.checkedAt ? ` on ${s.checkedAt.slice(0, 16).replace("T", " ")}` : ""}: ${s.error}` : undefined;
      if (!s.latest) return { found: false, why: failed ?? "the page hasn't been read yet" };
      const e = s.latest.evidence;
      return { found: true, fingerprint: e.hash.slice(0, 16), excerpt: pageExcerpt(e.summary, e.content, url), ...(failed ? { note: failed } : {}) };
    },
  });
  const requests = createAgentRequests(db);
  const readings = createReadings(db);
  const outcomes = createOutcomes(db);
  const communities = createCommunities(db);
  const connectors = createConnectors(db, discover);
  const board = createBoard((p) => truth.fileOf(p));
  const activity = createActivity(db);
  const traces = createTraces(db);
  const said = createSaid(db);
  const record = createRecord(db, {
    repoOf: (p) => truth.repoOf(p),
    sitesOf: async (p) => {
      const own = ownHostOf((await truth.architecture(p)).nodes);
      return own ? [own] : [];
    },
    said: async (p) => said.forRecord(p, ownHostOf((await truth.architecture(p)).nodes) ?? null),
  });
  const links = createLinkCheck();
  const gh = pages.gh ?? runCommand;
  const changes = createCodeChanges(db, requests, {
    repoOf: (p) => truth.repoOf(p),
    async context(product, card) {
      const bet = (await truth.offer(product)).bet;
      const label = card ? ((await truth.architecture(product)).nodes.find((n) => n.id === card)?.label ?? null) : null;
      return { bet: bet?.says ? `${bet.says}${bet.test?.pass ? `, passing at ${bet.test.pass}` : ""}${bet.test?.by ? ` by ${bet.test.by}` : ""}.` : "", card: label };
    },
    ready: (repo) => pullRequestReady(repo, gh),
    worktree: (repo) => freshWorktree(repo, gh),
    open: (repo, wt, pr) => pushAndOpen(repo, wt, pr, gh),
    // The same gh pr view the copy's pull requests are read with, uncached: the schedule paces it.
    state: async (repo, url) => (await (pages.pullRequests ?? lookWithGh)(url, repo))?.state ?? null,
    git: (args, cwd) => gh("git", args, cwd),
    copy: (repo, from) => localWorktree(repo, from, gh),
    keep: (repo, wt, c) => keepBranch(repo, wt, c, gh),
    stands: (repo, branch, base) => branchState(repo, branch, base, gh),
    take: (repo, branch, base, dry) => takeBranch(repo, branch, base, dry, gh),
    tests: pages.tests ?? runTests,
    factProblems: async (dir) => checkOffer(await truth.inspect(dir)).flatMap((f) => (f.level === "fail" ? [f.what] : [])),
    // A merge seen by the watch is a domain event: "it shipped" is drafted from Product Truth's side.
    merged: (c) => events.emit({ type: "ChangeMerged", product: c.product, change: c.id }),
  });
  // Where a product's copy lives: its words in the .tract file, who it goes to in the store.
  const copyOf = async (product: string) => ({ db, product, file: await truth.fileOf(product) });
  // A pull request Tract opened is checked through the person's gh (cached) whenever copy is read,
  // so a merge publishes the copy and a close says so, without anyone coming back to tell Tract.
  // (A test passes its own look, asked every time.)
  const prLook = pages.pullRequests ?? watchPullRequests(lookWithGh);
  const assetsOf = async (product: string): Promise<Asset[]> => {
    const copy = await copyOf(product);
    await settlePullRequests(copy, await truth.repoOf(product), prLook).catch(() => false);
    return listAssets(copy);
  };

  const logRun: Gtm["logRun"] = async (product, agent, inputs, outputs) => {
    const version = (await truth.offer(product)).version;
    await db.run("insert into runs (product, agent, inputs, outputs, truth_version) values (?, ?, ?, ?, ?)", product, agent, JSON.stringify(inputs), JSON.stringify(outputs), version);
  };

  await backfillSignalEvidence(db, evidence);
  const signal = createLiveSignal(db, events, { offer: (p) => truth.offer(p) }, evidence);

  const canvas = createCanvas(db, {
    offer: (p) => truth.offer(p),
    assets: assetsOf,
    products: async () => (await truth.list()).map((p) => p.id),
  });

  // ------------------------------------------------------------- event wiring

  // The truth loop in Activity: what was proposed and by whom, what you accepted or rejected, what
  // you confirmed or dropped, and when the code moved under a fact.
  // `was`: what the fact said before (once accepted, the file already says the new words).
  const proposalWords = async (p: Proposal, before?: string): Promise<string> => {
    if (p.kind === "rule") return `a rule: ${(p.payload as { value?: string }).value ?? ""}`;
    if (p.kind === "subject") {
      const named = new Map((await truth.subjects(p.product)).map((x) => [x.id, x.name]));
      const { from = "", into = "" } = p.payload as { from?: string; into?: string };
      return `“${named.get(from) ?? from}” and “${named.get(into) ?? into}” are the same`;
    }
    if (p.kind === "mission") return `the mission: ${(p.payload as { says?: string }).says ?? ""}`;
    if (p.kind === "line") return `what the product is becoming: ${(p.payload as { becomes?: string }).becomes ?? ""}`;
    const offer = await truth.offer(p.product);
    if (p.kind === "offer") {
      const named = new Map((await truth.subjects(p.product)).map((x) => [x.id, x.name]));
      const g = (p.payload as { gtm?: string }).gtm;
      const t = offerTitle(offerLines(p.payload, offer, named), g ? (offer.gtms.find((x) => x.id === g)?.name ?? g) : null);
      return t.startsWith("On “") ? t : t.charAt(0).toLowerCase() + t.slice(1);
    }
    const fix = ClaimChange.safeParse(p.payload);
    if (!fix.success) return "a change to a fact";
    const c = fix.data;
    const was = before ?? [...offer.claims, ...offer.held].find((x) => x.id === c.claim)?.text;
    if (c.drop) return `dropping ${quoted(was ?? c.claim)}`;
    if (!was) return `a new ${CLAIM_KIND_WORD[c.kind ?? "fact"]}: ${quoted(c.text ?? c.claim)}`;
    if (c.text && c.text !== was) return `new words for ${quoted(was)}: ${quoted(c.text)}`;
    if (c.proof) return `proof for ${quoted(was)} in ${c.proof}`;
    return `an update to ${quoted(was)}`;
  };
  const proposalOf = async (product: string, id: number): Promise<Proposal | null> => (await truth.proposals(product)).find((x) => x.id === id) ?? null;
  events.on("ProposalMade", async (e) => {
    const p = await proposalOf(e.product, e.proposal);
    if (!p) return;
    const by = agentWord(p.proposedBy);
    // An agent's proposal joins its run, so a run that only proposes still shows in the thread.
    const run = by === "Tract" ? null : await activity.run(e.product, p.proposedBy, null);
    await activity.record(e.product, { page: await pageOf(e.product), who: by === "Tract" ? "Tract" : p.proposedBy, kind: "proposal", said: `Suggested ${await proposalWords(p)}`, run });
  });
  events.on("ProposalDecided", async (e) => {
    const p = await proposalOf(e.product, e.proposal);
    if (!p) return;
    const words = await proposalWords(p, e.was);
    await activity.record(e.product, { page: await pageOf(e.product), who: "you", kind: "proposal", said: `${e.decision === "accepted" ? "Accepted" : "Rejected"} from ${agentWord(p.proposedBy)}: ${words}` });
  });

  events.on("CodeClaimChanged", async (e) => {
    const fact = e.text ? quoted(e.text) : "A fact";
    await activity.record(e.product, { page: await pageOf(e.product), who: "Tract", kind: "fact", said: `${e.status === "removed" ? "Proof gone from" : "Proof changed in"} the code: ${e.text ? quoted(e.text) : e.claimId}` });
    await canvas.raise(e.product, "claim_changed", `claim:${e.product}:${e.claimId}`, "block", `${fact}: ${e.status === "removed" ? "its proof is gone from the code" : "its proof changed in the code"}. Check it still holds and confirm it, or fix its proof.`, [
      `claim:${e.claimId}`,
    ]);
  });

  events.on("ClaimRevised", async (e) => {
    await canvas.resolve(`claim:${e.product}:${e.claimId}`);
    // Copy already out that still says the old words now says something the product doesn't
    // back. It stays flagged until that copy goes out again (its published or sent words change).
    const now = (await truth.offer(e.product)).claims.find((c) => c.id === e.claimId);
    if (now && now.text === e.was && !e.dropped) return;
    const old: Claim = { id: e.claimId, text: e.was, anchor: null, status: "removed", confirmedExcerpt: null, currentExcerpt: null };
    for (const a of await assetsOf(e.product)) {
      const out = a.published?.hash ?? a.delivered?.hash;
      if (!out || claimsUsed(`${a.title}\n${a.body}`, [old]).length === 0) continue;
      const name = a.title.trim() ? `“${a.title.trim()}”` : `The ${ASSET_KIND_LABEL[a.kind].toLowerCase()}`;
      await canvas.raise(e.product, "promise_vs_product", `outdated:${e.product}:${a.id}:${e.claimId}:${out}`, "block", `${name} is out and still says ${quoted(e.was)}, which is no longer true. Update it and put it out again.`, [`asset:${a.id}`, `claim:${e.claimId}`, `out:${out}`]);
    }
  });

  events.on("SignalsDismissed", async (e) => {
    await truth.propose(e.product, "rule", { scope: "global", kind: "note", value: `Score down signals like these: "${e.reason}".` }, `Dismissed ${e.count} times as "${e.reason}".`, "gtm");
  });

  // ------------------------------------------------------------- read models

  // What people said, word for word, by the card it's pinned to. Notes from tools (error logs,
  // deploys) and Claude's own summaries are kept, but they aren't anyone's words.
  const PEOPLE = new Set(["person", "inbound", "community", "search"]);
  const saidOf = async (product: string): Promise<Record<string, Quote[]>> => {
    const found = new Map((await signal.signals({ product })).map((s) => [s.id, s]));
    return Object.fromEntries(
      [...(await truth.evidence(product))].map(([node, ids]) => [
        node,
        ids.flatMap((id) => {
          const s = found.get(id);
          return s && s.status !== "dismissed" && PEOPLE.has(s.kind) && s.evidence.trim() ? [{ id: s.id, quote: s.evidence, source: s.sourceName, url: s.sourceUrl }] : [];
        }),
      ]),
    );
  };
  const threadsOf = async (product: string, copy: Asset[]): Promise<Record<string, string>> => {
    const replying = copy.filter((a) => a.replies.length);
    if (!replying.length) return {};
    const url = new Map((await signal.signals({ product })).flatMap((s) => (s.sourceUrl && isWebUrl(s.sourceUrl) ? [[s.id, s.sourceUrl] as const] : [])));
    return Object.fromEntries(replying.flatMap((a) => {
      const u = a.replies.map((id) => url.get(id)).find(Boolean);
      return u ? [[a.id, u]] : [];
    }));
  };
  const quotesOf = async (product: string): Promise<Quote[]> => Object.values(await saidOf(product)).flat();

  // Communities paused for a product: each removal, flag or "is this a bot?" on a reply, at the community
  // that reply went into, until the person resumed it.
  const pausesOf = async (product: string, copy: Asset[], sigs: Signal[]): Promise<Map<string, Pause>> => {
    const hit = (await outcomes.list(product)).filter((o) => isPauseKind(o.kind));
    if (!hit.length) return new Map();
    const pauses = hit.flatMap((o): Pause[] => {
      const a = copy.find((x) => x.id === o.asset);
      const c = a ? communityOfCopy(a, sigs) : null;
      return c && isPauseKind(o.kind) ? [{ community: c.id, kind: o.kind, on: o.observedAt.slice(0, 10), at: o.createdAt }] : [];
    });
    return pausesInForce(pauses, await communities.resumes(product));
  };
  // What a first touch is checked against: who was told what, the communities' rules and pauses, and
  // the product's own repo. Read once when many pieces are checked.
  // `unpredicted`: branches (every GTM but main) with no prediction yet, by id, with their names.
  // `team`: today's first touches teammates logged in the file, and who "me" is on this computer.
  type TouchInput = { copy: Asset[]; signals: Signal[]; people: { id: number; email: string | null }[]; rules: CommunityRule[]; pauses: Map<string, Pause>; own: string | null; today: string; unpredicted: Map<string, string>; team: { lines: { community: string; by: string }[]; me: string } };
  const unpredictedOf = async (product: string): Promise<Map<string, string>> => {
    const { pages } = await truth.pages(product);
    const main = mainOf(pages);
    return new Map(pages.filter((p) => p.id !== main && !p.bet).map((p) => [p.id, p.name]));
  };
  const touchInput = async (product: string): Promise<TouchInput> => {
    const copy = await assetsOf(product);
    const sigs = await signal.signals({ product });
    return {
      copy,
      signals: sigs,
      people: (await signal.entities()).map((e) => ({ id: e.id, email: e.email })),
      rules: await communities.rules(),
      pauses: await pausesOf(product, copy, sigs),
      own: remoteCommunity(originOf(await truth.repoOf(product))),
      today: localDay(),
      unpredicted: await unpredictedOf(product),
      team: await truth.touches(product, localDay()),
    };
  };
  // A delivery's time as a local day, like relationships read it.
  const localOf = (iso: string) => {
    const t = iso.length > 10 ? Date.parse(iso) : Number.NaN;
    return Number.isNaN(t) ? iso.slice(0, 10) : localDay(t);
  };
  // The first-touch checks for a reply nobody it answers has been told anything yet; none for other copy.
  const touchChecks = (t: TouchInput, a: Parameters<Assets["verdict"]>[1], body: string, productNames: string[]): Check[] => {
    // Copy filled in for many is approved as a batch: a first touch among its items has its own yes.
    // An "it shipped" reply posted where someone asked is a first touch when nothing reached them yet.
    if (a.items?.length) return [];
    const me = { id: a.id ?? "", to: a.to ?? null, replies: a.replies ?? [], delivered: t.copy.find((x) => x.id === a.id)?.delivered ?? null, items: [] };
    if (!me.replies.length) return [];
    if (!isFirstTouch(me, [...t.copy.filter((x) => x.id !== me.id), me], t.signals, t.people)) return [];
    const community = communityOfCopy(me, t.signals);
    // Copy already out isn't held to today's count: it went.
    const today = me.delivered ? {} : teamTouches(firstTouchesOn(t.today, localOf, t.copy, t.signals, t.people, me.id), t.team.lines, t.team.me);
    const theirWords = me.replies.flatMap((id) => t.signals.find((s) => s.id === id)?.evidence ?? []);
    return firstTouchChecks({ body, theirWords, productNames, community, rules: t.rules, today, own: t.own, pauses: t.pauses, unpredicted: a.gtm ? (t.unpredicted.get(a.gtm) ?? null) : null });
  };

  // A first touch that went out goes in the file's log (the day, the community, who sent it; never
  // whom), so teammates' caps count it once their clones have the commit.
  const logFirstTouch = async (product: string, a: Asset): Promise<void> => {
    if (!a.delivered || !a.replies.length || a.items.length) return;
    const copy = await assetsOf(product);
    const sigs = await signal.signals({ product });
    const people = (await signal.entities()).map((e) => ({ id: e.id, email: e.email }));
    if (!isFirstTouch(a, copy, sigs, people)) return;
    const at = communityOfCopy(a, sigs);
    if (at) await truth.logTouch(product, localOf(a.delivered.on), at.id);
  };

  const pausedCommunities: Gtm["pausedCommunities"] = async (product) => {
    const copy = await assetsOf(product);
    const sigs = await signal.signals({ product });
    const labels = new Map(copy.flatMap((a) => {
      const c = communityOfCopy(a, sigs);
      return c ? [[c.id, c.label] as const] : [];
    }));
    return [...(await pausesOf(product, copy, sigs)).values()].map((p) => ({ ...p, label: labels.get(p.community) ?? p.community }));
  };

  // A verdict on copy, given what it's checked against (read once when many pieces are checked).
  type VerdictInput = { offer: Offer; buyerWords: string[]; board: Architecture; boards: Record<string, Pick<Architecture, "nodes" | "edges">>; touch: TouchInput };
  const verdictWith = async (i: VerdictInput, a: Parameters<Assets["verdict"]>[1], item?: string): Promise<Verdict> => {
    // Copy is checked against the offer of the GTM it's for, and finds its card on that GTM's board.
    // With no group of its own, it's for the groups that GTM chose, so their rules apply only there.
    const offer = offerOn(i.offer, a.gtm);
    const board = (a.gtm && i.boards[a.gtm]) || i.board;
    const card = audienceOf(board, a.card);
    const groups = ownAudiences(i.offer, a.gtm);
    const audience = card === "default" && groups.length ? groups : card;
    // A template reads as one item: the one asked for, else the first.
    const it = a.items?.find((x) => x.key === item) ?? a.items?.[0];
    // An item's own words go in first, so a value named inside them is checked like one in the body.
    const values = namedValues(offer, a.gtm);
    const own = (s: string) => (it ? renderCitations(s, itemValues({ to: it.to, with: it.with })) : s);
    const to = it ? (it.to ?? "") : (a.to ?? "");
    // An item's own words name people and companies, so those names are known; its numbers still need a trail.
    // A reply may also lean on what the person it answers said.
    const answered: string[] = [];
    for (const id of a.replies ?? []) {
      const sig = await signal.signal(id);
      answered.push(sig.evidence, sig.whyNow, sig.title);
    }
    const v = checkCopy(
      { to, subject: a.kind === "email" ? own(a.title) : "", title: a.kind === "email" ? "" : own(a.title), body: own(a.body) },
      { channel: ASSET_CHANNEL[a.kind], meant: placesNamed(ASSET_CHANNEL[a.kind], [a.id ?? "", a.title, board.nodes.find((n) => n.id === a.card)?.label ?? ""]), audience, claims: offer.claims, values, rules: offer.rules, evidence: [...i.buyerWords, ...answered], firstTouch: a.kind === "email", known: [...knownOf(offer), ...(it ? Object.values(it.with).map((v) => v.replace(/\d/g, " ")) : [])], buyerWords: i.buyerWords },
    );
    // A changelog or post may have no title, and a changelog isn't an article: its length and
    // a page title's length don't apply.
    const skip = new Set([...(a.title.trim() || a.kind === "page" || a.kind === "hero" ? [] : ["title_len"]), ...(a.kind === "changelog" ? ["depth"] : [])]);
    // Checked as it will read: named values ({offer}, {price}) and facts filled in, so a link or a pitch
    // inside one can't slip past.
    const touch = touchChecks(i.touch, a, renderCitations(own(a.body), [...values, ...offer.claims.map((c) => ({ id: c.id, text: c.text }))]), [offer.name]);
    if (!skip.size && !touch.length) return v;
    const checks = [...v.checks.filter((c) => !skip.has(c.id)), ...touch];
    return { ...v, checks, blocking: checks.filter((c) => c.hard && !c.ok) };
  };
  // What people said, pinned to a card: what copy should sound like, and the only outside
  // backing a number gets. A quote taken off its card stops counting.
  const verdictInput = async (product: string): Promise<VerdictInput> => ({ offer: await truth.offer(product), buyerWords: (await quotesOf(product)).map((q) => q.quote), board: await truth.architecture(product), boards: await truth.boards(product), touch: await touchInput(product) });
  // What no reason gets past: a fact the code doesn't back, and a first touch's guardrails.
  const factsOf = (blocking: Verdict["blocking"]) => blocking.filter((c) => fixFirst(c.id)).map((c) => `${c.label} (${c.value})`);

  // Why each name copy left in braces isn't filled, so an agent knows whether to rename it, wait
  // for the person, or write the words out. `value` is the check's list: "{fast-texts}, {price}".
  const OFFER_FIELD: Record<string, "price" | "message" | "offer"> = { price: "price", promise: "message", offer: "offer" };
  const unfilledWhy = async (product: string, value: string): Promise<string[]> => {
    const offer = await truth.offer(product);
    const open = (await truth.proposals(product)).filter((p) => p.status === "open");
    return [...value.matchAll(/\{([^}]+)\}/g)].map((m) => {
      const name = m[1] ?? "";
      const id = name.toLowerCase();
      if (id.startsWith("item.")) return `{${name}} no item fills in`;
      const [line = "", gtm] = id.split(".");
      const field = OFFER_FIELD[line];
      if (field) {
        if (gtm && !offer.gtms.some((g) => g.id === gtm)) return `{${name}} names no GTM there is`;
        const waiting = open.find((p) => p.kind === "offer" && p.payload[field] !== undefined && (p.payload.gtm ?? null) === (gtm ?? null));
        if (waiting) return `{${name}} is empty until the person accepts the offer change waiting on them (#${waiting.id})`;
        return `{${name}} is empty: the offer has no ${line} yet (propose one with propose_offer_change)`;
      }
      const held = offer.held.find((c) => c.id === id);
      if (held) return `{${name}} is a ${held.kind ?? "belief"}, not a fact, and copy names facts only`;
      const proposed = open.find((p) => (p.kind === "fact" || p.kind === "claim") && (typeof p.payload.claim === "string" ? p.payload.claim : "").toLowerCase() === id);
      if (proposed) return `{${name}} is a fact waiting on the person (#${proposed.id}): name it once they accept it, or write the words out`;
      return `{${name}} isn't a fact id (get_offer lists them)`;
    });
  };

  // Who has been told what, for first touches: every piece of copy, the finds it answers and the people.
  const touchesIn = async (product: string, copy?: Asset[]) => ({
    copy: copy ?? (await assetsOf(product)),
    signals: (await signal.signals({ product })).map((x) => ({ id: x.id, entityId: x.entityId, kind: x.kind })),
    people: (await signal.entities()).map((e) => ({ id: e.id, email: e.email })),
  });
  const batchOf = async (product: string, copy?: Asset[]) => {
    const t = await touchesIn(product, copy);
    const b = replyBatch(t.copy.map((a) => ({ ...a, approved: Boolean(a.approved) })), t.signals, t.people);
    const items = Object.fromEntries(t.copy.flatMap((a) => (a.items.length && !a.delivered ? [[a.id, firstTouchItems(a, t.copy, t.signals, t.people)] as const] : [])).filter(([, keys]) => keys.length));
    return { ...b, items };
  };

  const assets: Assets = {
    list: assetsOf,
    verdict: async (product, a, item) => verdictWith(await verdictInput(product), a, item),
    save: async (product, id, patch) => saveAsset(await copyOf(product), await truth.repoOf(product), id, patch),
    async suggest(product, id, s) {
      // Re-checked before anyone sees it: words over a hard limit (too long for X, a subject past its
      // budget) or with a name left in braces go back to the agent to fix in the same run, never to the person.
      const was = (await assetsOf(product)).find((a) => a.id === id);
      const kind = s.kind ?? was?.kind;
      if (kind) {
        const items = s.items?.length ? s.items.map((i, n) => ({ key: i.key ?? String(n), to: i.to ?? null, with: i.with ?? {} })) : (was?.items ?? []);
        // Every item, not just the first: one person's words with braces in them never go out.
        const empty = itemsMissing(`${s.title}\n${s.body}`, items);
        if (empty.length)
          throw new GtmError(
            `Not offered yet: ${empty
              .slice(0, 5)
              .map((m) => `item ${m.key} has nothing for ${m.missing.join(", ")}`)
              .join("; ")}${empty.length > 5 ? `; and ${empty.length - 5} more items` : ""}. Give each item those words in with, or take the name out, and call suggest_asset again.`,
            422,
            "fix_first",
          );
        const v = await assets.verdict(product, { id, kind, card: s.card ?? was?.card ?? null, gtm: was ? was.gtm : await pageOf(product), items, to: s.to ?? was?.to ?? null, replies: s.replies ?? was?.replies ?? [], title: s.title, body: s.body });
        // A first touch that isn't one yet, or into a community whose rules nobody read, is the agent's to fix too.
        const fix = v.blocking.filter((c) => c.id === "claims_filled" || c.id === "first_touch" || c.id === "community_rules" || (LIMIT_IDS.has(c.id) && c.value.includes(TOO_LONG_FOR)));
        // No rewording gets an agent's words into a community that bans them: the person writes that one.
        const ban = v.blocking.find((c) => c.id === "community_no_ai");
        if (ban) throw new GtmError(`Not offered: ${ban.label} (${ban.value}). Don't draft it or reword it. Give the person the link and two or three talking points, and they write it themselves.`, 422, "no_ai_here");
        const said: string[] = [];
        for (const c of fix)
          said.push(
            c.id === "claims_filled"
              ? `${c.label}: ${(await unfilledWhy(product, c.value)).join("; ")}`
              : c.id === "community_rules"
                ? `${c.value}: read its rule on self-promotion and call record_community_rule with community ${c.community ?? ""}`
                : `${c.label} (${c.value})`,
          );
        if (fix.length) throw new GtmError(`Not offered yet: ${said.join("; ")}. Fix it and call suggest_asset again; the person only sees words that pass.`, 422, "fix_first");
      }
      return suggestAsset(await copyOf(product), await truth.repoOf(product), id, s);
    },
    decide: async (product, id, accept) => decideSuggestion(await copyOf(product), id, accept),
    async approve(product, id, expect, override, reads) {
      const a = await one(product, id);
      const blocking = (await assets.verdict(product, a)).blocking;
      const said = (c: { label: string; value: string }) => `${c.label} (${c.value})`;
      // A fact the code doesn't back is never approved past; a limit can be, with a reason.
      return approveAsset(await copyOf(product), id, expect, { facts: factsOf(blocking), limits: blocking.filter((c) => !fixFirst(c.id)).map(said) }, override, reads);
    },
    async approveTemplate(product, id, seen) {
      const a = await one(product, id);
      // Every item is checked on its own, as it reads; any hard check it fails holds it back.
      const input = await verdictInput(product);
      const failing: Record<string, string[]> = {};
      for (const it of a.items.filter((x) => x.state !== "sent")) {
        const blocking = (await verdictWith(input, a, it.key)).blocking;
        if (blocking.length) failing[it.key] = blocking.map((c) => `${c.label} (${c.value})`);
      }
      // Each first touch keeps its own yes (docs/done.md step 6): the template's yes leaves it out.
      for (const key of (await batchOf(product)).items[id] ?? []) if (a.items.find((i) => i.key === key)?.state !== "approved") failing[key] = [...(failing[key] ?? []), OWN_YES];
      return approveTemplate(await copyOf(product), id, seen, failing);
    },
    async approveItem(product, id, key, hash) {
      const a = await one(product, id);
      const it = a.items.find((i) => i.key === key);
      if (!it) throw new GtmError(`No item "${key}" in this copy.`, 404, "no_item");
      const blocking = (await verdictWith(await verdictInput(product), a, key)).blocking;
      return approveItem(await copyOf(product), id, key, hash, blocking.map((c) => `${c.label} (${c.value})`));
    },
    replies: (product) => batchOf(product),
    async approveReplies(product, seen) {
      const now = await batchOf(product);
      if (JSON.stringify(seen.sample) !== JSON.stringify(now.sample)) throw new GtmError("Read the sample first: it's what you're approving the rest by.", 409, "sample_unread");
      if (seen.touches !== now.touches || JSON.stringify([...seen.ids].sort()) !== JSON.stringify([...now.ids].sort())) throw new GtmError("The replies waiting changed since you read them. Read them again.", 409, "changed");
      const copy = await assetsOf(product);
      const input = await verdictInput(product);
      const approved: string[] = [];
      const held: { id: string; why: string[] }[] = [];
      for (const rid of now.ids) {
        const a = copy.find((x) => x.id === rid);
        if (!a) continue;
        // Bound to the words as they read when the person looked: a named value that changed since
        // ({promise}, {price}) changes what they'd approve, even with the source words the same.
        if (seen.hashes[rid] !== a.hash || seen.reads[rid] !== a.reads) {
          held.push({ id: rid, why: ["The words changed since you read them"] });
          continue;
        }
        // Each one checked as it reads: a failing check, even one a reason could get past alone, holds it back.
        const blocking = (await verdictWith(input, a)).blocking;
        if (blocking.length) {
          held.push({ id: rid, why: blocking.map((c) => `${c.label} (${c.value})`) });
          continue;
        }
        try {
          await approveAsset(await copyOf(product), rid, a.hash, { facts: [], limits: [] }, undefined, seen.reads[rid]);
          approved.push(rid);
        } catch (e) {
          held.push({ id: rid, why: [e instanceof Error ? e.message : String(e)] });
        }
      }
      if (approved.length) await activity.record(product, { page: await pageOf(product), who: "you", kind: "copy", said: `Approved ${approved.length === 1 ? "1 reply" : `${approved.length} replies`} together${held.length ? `; ${held.length} came back on ${held.length === 1 ? "its" : "their"} own` : ""}` });
      return { approved, held };
    },
    publish: async (product, id, replace) => publishAsset(await copyOf(product), await truth.repoOf(product), id, replace),
    async publishPullRequest(product, id, run) {
      const a = await one(product, id);
      return publishAsPullRequest(await copyOf(product), await truth.repoOf(product), id, factsOf((await assets.verdict(product, a)).blocking), run);
    },
    remove: async (product, id) => deleteAsset(await copyOf(product), id),
    async mail(product, id) {
      const a = await sendable(product, id);
      if (a.kind !== "email") throw new GtmError("Only an email goes to Gmail drafts. Copy the text and post it yourself.", 409, "not_email");
      // A request for these exact words that is on its way, or that Gmail confirmed, is never filed
      // twice: one draft, not two. One that failed or ended without Gmail's word can be tried again.
      const instruction = await gmailInstruction(product, a);
      const same = (await gmailRequests(product, a, instruction)).find((r) => r.status === "open" || r.status === "running" || (r.status === "done" && r.steps.includes(SAVED_IN_GMAIL)));
      return same ?? requests.file(product, [`asset:${a.id}`], instruction, GMAIL_ASKED);
    },
    async deliver(product, id, via, item) {
      // One item of a template: approved with it, sent on its own.
      if (item !== undefined) {
        const done = await deliverAsset(await copyOf(product), id, via, item);
        // The last item out answers the finds the template was written for.
        if (done.replies.length && done.items.every((i) => i.delivered)) await signal.setStatus(done.replies, "answered");
        return done;
      }
      const a = await sendable(product, id);
      // Only Gmail's own answer counts: Claude saying it's done isn't proof the draft exists.
      if (via === "gmail" && !(await gmailRequests(product, a, await gmailInstruction(product, a))).some((r) => r.status === "done" && r.steps.includes(SAVED_IN_GMAIL))) throw new GtmError("Gmail hasn't confirmed the draft yet.", 409, "not_confirmed");
      const done = await deliverAsset(await copyOf(product), id, via);
      // A reply sent answers the finds it was written for.
      if (done.replies.length) await signal.setStatus(done.replies, "answered");
      await logFirstTouch(product, done);
      return done;
    },
  };

  const one = async (product: string, id: string): Promise<Asset> => {
    const a = (await assetsOf(product)).find((x) => x.id === id);
    if (!a) throw new GtmError(`No copy called "${id}".`, 404, "no_asset");
    return a;
  };
  // Approved, still exactly the words approved, and not sent yet.
  const sendable = async (product: string, id: string): Promise<Asset> => {
    const a = await one(product, id);
    if (a.delivered) throw new GtmError("Already sent.", 409, "delivered");
    if (!a.approved) throw new GtmError("Approve it first. Editing takes the approval back.", 409, "not_approved");
    // An approval doesn't outlast the guardrails: today's cap, a pause recorded since, the community's
    // rules. They're read again at the moment it goes.
    const guard = (await verdictWith(await verdictInput(product), a)).checks.filter((c) => GUARDRAILS.has(c.id) && !c.ok);
    if (guard.length) throw new GtmError(guard.map((c) => c.value).join("; "), 409, "guardrail");
    return a;
  };
  // The one thing the Gmail run is told: make this single draft, never send.
  const gmailInstruction = async (product: string, a: Asset): Promise<string> => {
    // The words as they read, every named value filled in from the copy's own GTM.
    const t = outgoing({ to: a.to ?? "", subject: a.shown.title, title: "", body: a.shown.body }, a.id, []);
    return ["Create exactly ONE Gmail draft with the values below. Never send it, and never create a second draft.", `To: ${t.to}`, `Subject: ${t.subject}`, "Body (use it exactly as written):", t.body].join("\n").trim();
  };
  const gmailRequests = async (product: string, a: Asset, instruction: string): Promise<AgentRequest[]> => (await requests.list(product)).filter((r) => r.asked === GMAIL_ASKED && r.selection.includes(`asset:${a.id}`) && r.instruction === instruction);

  // Asking Claude to announce what shipped, or a changelog it already wrote, settles the ask.
  const announcing = async (product: string, assets: Asset[]): Promise<boolean> =>
    (await requests.list(product)).some((r) => (r.status === "running" || r.status === "open") && r.instruction.startsWith("Announce what I shipped")) || assets.some((a) => a.kind === "changelog" && a.suggested !== null);
  const day = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const PEOPLE_KINDS = new Set(["person", "inbound", "community", "search", "product"]);
  const firstSentence = (s: string): string => {
    const t = s.replace(/\s+/g, " ").trim();
    const end = /[.!?](\s|$)/.exec(t);
    return end ? t.slice(0, end.index + 1) : t;
  };

  // The open board's cards, then any other GTM's not already there, once each by id.
  const allCards = (open: ArchNode[], boards: Record<string, Pick<Architecture, "nodes">>): ArchNode[] => {
    const seen = new Set(open.map((n) => n.id));
    return [...open, ...Object.values(boards).flatMap((b) => b.nodes.filter((n) => !seen.has(n.id) && (seen.add(n.id), true)))];
  };
  // Each card's list: the finds pinned to it, its job's switch, and the last run its job filed.
  const listsOf = async (product: string, now = Date.now()): Promise<Record<string, ListInfo>> => {
    // Every GTM's cards, the open one's first: a branch's own card keeps its list while main is open.
    const arch = { nodes: allCards((await truth.architecture(product)).nodes, await truth.boards(product)) };
    const pinned = new Map(await truth.evidence(product));
    const jobs = await activity.settings(product, jobKey(""));
    // Most boards have no lists yet: nothing more to read.
    if (!pinned.size && !jobs.size && !arch.nodes.some((n) => n.find)) return {};
    const byId = new Map((await signal.signals({ product })).map((s) => [s.id, s]));
    const asked = await requests.list(product);
    const out: Record<string, ListInfo> = {};
    for (const n of arch.nodes) {
      const ids = pinned.get(n.id) ?? [];
      const job = parseJob(jobs.get(jobKey(n.id)) ?? null);
      if (!ids.length && !n.find && !job) continue;
      const rows = ids.flatMap((id) => byId.get(id) ?? []);
      const run = asked.filter((r) => r.instruction.startsWith(fillPrefix(n.id))).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      const last: JobRun | null = run ? { at: run.createdAt, status: run.status, said: run.response.slice(0, 200) } : null;
      out[n.id] = { ...listCounts(rows, now), job, last };
    }
    return out;
  };

  // Where each person or company stands with the product, read fresh each time from what happened.
  const relationshipsFor = async (product: string, today = localDay(), given?: Asset[]): Promise<Relationship[]> => {
    const whose = await outcomes.whose(product);
    return relationshipsOf({
      product,
      today,
      entities: await signal.entities(),
      signals: await signal.signals({ product }),
      ...(today === localDay() ? { now: Date.now() } : {}),
      copy: (given ?? (await assetsOf(product))).map((a) => ({ id: a.id, title: a.title, body: a.body, to: a.to, replies: a.replies, delivered: a.delivered, items: a.items.map((i) => ({ key: i.key, to: i.to, delivered: i.delivered })) })),
      outcomes: (await outcomes.list(product)).flatMap((o) => (whose.has(o.id) ? [{ ...o, entityId: whose.get(o.id) ?? null }] : [])),
    });
  };
  // Main and its branches, read fresh: pages, the finds pinned to each page's cards, copy per page, and
  // what came back by ref.
  const branchesFor = async (product: string, today = localDay()): Promise<Branch[]> => {
    const assets = await assetsOf(product);
    const [{ pages, page }, boards, evidence, merged, results, rels, found, asked] = await Promise.all([truth.pages(product), truth.boards(product), truth.evidence(product), truth.merged(product), outcomes.list(product), relationshipsFor(product, today, assets), signal.signals({ product }), requests.list(product)]);
    // The last run that filled each card with a rule, newest first in the list.
    const fills: Record<string, JobRun> = {};
    for (const b of Object.values(boards))
      for (const n of b.nodes) {
        if (!n.find || fills[n.id]) continue;
        const run = asked.filter((r) => r.instruction.startsWith(fillPrefix(n.id))).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
        if (run) fills[n.id] = { at: run.createdAt, status: run.status, said: run.response.slice(0, 200) };
      }
    return branchesOf({
      pages,
      open: page,
      boards,
      evidence,
      finds: new Map(found.map((x) => [x.id, { title: x.title, quote: x.evidence, url: x.sourceUrl, source: x.sourceName, at: x.createdAt, dropped: x.status === "dismissed" }])),
      fills,
      merged,
      relationships: rels,
      copy: assets.map((a) => ({ id: a.id, gtm: a.gtm, delivered: a.delivered, items: a.items.map((i) => ({ delivered: i.delivered })) })),
      outcomes: results.map((o) => ({ id: o.id, kind: o.kind, asset: o.asset, observedAt: o.observedAt, value: o.value, currency: o.currency })),
      today,
    });
  };
  // You asked, we shipped: people still at "asked" whose ask something that shipped answers. Shipped
  // means linked: a merged change built for the theme, or copy that went out answering those asks.
  // One decision per theme; once Claude drafts the replies (one email filled in for each), the
  // decision opens them, and the person still says yes. A commit or copy whose words only name the
  // theme is a suggestion ("Looks like X may have shipped: say so?") the person confirms or sets aside.
  const NOT_SHIPPED = "asks-not-shipped";
  const notShipped = async (product: string): Promise<Record<string, string>> => {
    try {
      const raw = JSON.parse((await activity.setting(product, NOT_SHIPPED)) ?? "{}") as unknown;
      return raw && typeof raw === "object" ? Object.fromEntries(Object.entries(raw).filter((e): e is [string, string] => typeof e[1] === "string")) : {};
    } catch {
      return {};
    }
  };
  const shippedKey = (s: Shipped) => `${s.kind}:${s.id}`;
  const answeredOf = async (product: string, assets: Asset[], repo: string, today: string) => {
    const all = await changes.list(product);
    // Built from the ask: a merged change's own replies, for exactly the people it answered.
    const covered = new Set<number>();
    for (const c of all.filter((x) => x.status === "merged" && x.replies.length)) for (const s of c.answers) covered.add(s);
    const rels = (await relationshipsFor(product, today, assets)).map((r) => ({ ...r, asks: r.asks.filter((a) => !covered.has(a.signal)) })).filter((r) => r.stage === "asked" && r.asks.some((a) => a.themes.length));
    if (!rels.length) return [];
    const oldest = rels.flatMap((r) => r.asks.map((a) => a.on)).sort()[0] ?? null;
    const shipped: Shipped[] = [
      // A merged change built for a theme, its replies not drafted (merged before it knew its askers).
      ...all.filter((c) => c.status === "merged" && c.theme && !c.replies.length).map((c): Shipped => ({ kind: "change", id: String(c.id), text: c.pr?.title ?? c.title, on: c.doneAt ?? c.createdAt, theme: c.theme, answers: c.answers })),
      ...(await unannounced(repo, oldest)).commits.map((c): Shipped => ({ kind: "commit", id: c.sha, text: c.subject, on: c.at })),
      ...assets.flatMap((a): Shipped[] => {
        const on = a.published?.on ?? (a.kind !== "email" ? a.delivered?.on : undefined);
        return on && !a.id.startsWith("asked-") ? [{ kind: "copy", id: a.id, text: `${a.title}\n${a.body}`, on, ...(a.replies.length ? { answers: a.replies } : {}) }] : [];
      }),
    ];
    const set = await notShipped(product);
    return answeredAsks(rels, shipped).filter((g) => g.sure || set[g.theme] !== shippedKey(g.shipped));
  };
  const askedOf = async (product: string, assets: Asset[], repo: string, today: string): Promise<GateItem[]> => {
    const built = await builtOf(product, assets);
    const covered = new Set(built.flatMap((t) => t.ref?.signals ?? []));
    const groups = (await answeredOf(product, assets, repo, today)).map((g) => ({ ...g, people: g.people.map((p) => ({ ...p, signals: p.signals.filter((x) => !covered.has(x)) })).filter((p) => p.signals.length) })).filter((g) => g.people.length);
    return [...built, ...groups.map((g): GateItem => {
      const n = g.people.length;
      const who = n === 1 ? "1 person" : `${n} people`;
      const what = g.shipped.kind === "copy" ? quoted(assets.find((a) => a.id === g.shipped.id)?.title.trim() || g.shipped.id) : quoted(g.shipped.text);
      const signals = g.people.flatMap((p) => p.signals);
      if (!g.sure)
        return { id: maybeShippedId(g.theme), kind: "asked", title: maybeShippedTitle(g.theme), sub: `${what} went out ${day(g.shipped.on)} and names it; ${who} asked for it. Say so and Tract drafts "it shipped" to ${n === 1 ? "them" : "each of them"}.`, ref: { signals, theme: g.theme } };
      const id = askedAssetId(g.theme);
      const draft = assets.find((a) => a.id === id && !a.delivered && (a.suggested || a.body.trim()));
      const noEmail = g.people.filter((p) => !p.email).length;
      const lead = !draft ? `${what} went out ${day(g.shipped.on)}.` : draft.approved ? "Approved. Send each from your own account." : `Read one, then say yes to ${n === 1 ? "it" : "all of them"}.`;
      const sub = [lead, noEmail ? `${noEmail === 1 ? "1 has" : `${noEmail} have`} no email: reply where they asked.` : ""].filter(Boolean).join(" ");
      const state = !draft ? "" : draft.approved ? "; the replies are approved" : "; the replies are drafted";
      return { id, kind: "asked", title: `${who} asked for ${g.theme}. It shipped${state}`, sub, ref: { ...(draft ? { asset: id } : {}), signals, theme: g.theme } };
    })];
  };
  // The person's word on a suggestion: it shipped (a merged change for the theme, answering exactly
  // those asks, and "it shipped" drafted to them), or not this (the suggestion goes until something
  // newer names the theme). Only a person says so: the app and the CLI, never an agent.
  const settleShipped = async (product: string, theme: string, yes: boolean): Promise<CodeChange | null> => {
    const t = themeKey(theme);
    const assets = await assetsOf(product);
    const g = (await answeredOf(product, assets, await truth.repoOf(product), localDay())).find((x) => !x.sure && x.theme === t);
    if (!g) throw new GtmError(`Nothing suggests ${theme} shipped.`, 404, "no_suggestion");
    if (!yes) {
      await activity.setSetting(product, NOT_SHIPPED, JSON.stringify({ ...(await notShipped(product)), [t]: shippedKey(g.shipped) }));
      return null;
    }
    const c = await changes.shipped(product, { title: g.shipped.text.split("\n")[0] ?? t, theme: t, answers: g.people.flatMap((p) => p.signals), by: "you" });
    await draftShipped(product, c.id);
    return changes.get(c.id);
  };

  // ---- You asked, it shipped (core/ship.ts, docs/done.md step 10) ----

  // The product's own address, for the link an "it shipped" reply carries: a page card's, else any
  // card's, on the open GTM first, then main and the rest.
  const siteOf = async (product: string): Promise<string | null> => {
    const [open, boards, { pages }] = await Promise.all([truth.architecture(product), truth.boards(product), truth.pages(product)]);
    const main = mainOf(pages);
    const nodes = [...open.nodes, ...(boards[main]?.nodes ?? []), ...Object.values(boards).flatMap((b) => b.nodes)];
    const ok = (u: string | undefined): u is string => !!u && isWebUrl(u) && !/localhost|127\.0\.0\.1|github\.com|stripe\.com/i.test(u);
    return nodes.find((n) => n.kind === "surface" && ok(n.url))?.url ?? nodes.find((n) => ok(n.url))?.url ?? null;
  };
  // Where each "it shipped" reply stands: drafted, approved, or every item sent.
  const replyState = (a: Asset): "drafted" | "approved" | "sent" => {
    const sent = a.items.length ? a.items.every((i) => i.delivered) : !!a.delivered;
    return sent ? "sent" : a.approved ? "approved" : "drafted";
  };
  // People a reply covers: the distinct askers behind the asks it answers.
  const peopleIn = (signals: number[], sigs: Map<number, Signal>): number => new Set(signals.map((id) => sigs.get(id)?.entityId ?? `s${id}`)).size;

  // One decision per "it shipped" reply still waiting to go: read one, say yes to all, send each.
  const builtOf = async (product: string, assets: Asset[]): Promise<GateItem[]> => {
    const merged = (await changes.list(product)).filter((c) => c.status === "merged" && c.theme && c.replies.length);
    if (!merged.length) return [];
    const sigs = new Map((await signal.signals({ product })).map((x) => [x.id, x]));
    const { pages } = await truth.pages(product);
    const main = mainOf(pages);
    return merged.flatMap((c): GateItem[] => {
      const mine = c.replies.flatMap((id) => assets.filter((x) => x.id === id && replyState(x) !== "sent"));
      const on = (gtm: string | null) => (gtm && gtm !== main ? ` (${pages.find((p) => p.id === gtm)?.name ?? gtm})` : "");
      const ref = (a: Asset, signals: number[]) => ({ asset: a.id, signals, theme: c.theme, change: c.id, ...(c.pr ? { url: c.pr.url } : {}) });
      const what = quoted(c.pr?.title ?? c.title);
      // An email filled in for each asker with an address: read one, say yes to all, send each.
      const templates = mine.filter((a) => a.items.length || a.kind === "email").map((a): GateItem => {
        const people = peopleIn(a.replies, sigs);
        const waiting = a.items.length ? a.items.filter((i) => !i.delivered).length : people;
        const noEmail = a.kind === "email" ? Math.max(0, people - a.items.length) : 0;
        const approved = !!a.approved;
        const lead = approved ? (a.items.length ? "Approved. Send each from your own account." : "Approved. Send it where they asked.") : `${what} merged. Read ${a.items.length > 1 ? "one, then say yes to all of them" : "it, then say yes"}.`;
        const sub = [lead, noEmail ? `${noEmail === 1 ? "1 has" : `${noEmail} have`} no email: reply where they asked.` : ""].filter(Boolean).join(" ");
        return { id: a.id, kind: "asked", title: `${peopleCount(waiting)} asked for ${c.theme}${on(a.gtm)}. It shipped; the replies are ${approved ? "approved" : "drafted"}`, sub, ref: ref(a, a.replies) };
      });
      // Replies to post where they asked, for askers with no address: one decision per branch, opening
      // the first still waiting. Someone never told gets their own yes there (src/core/replies.ts).
      const posts = new Map<string, Asset[]>();
      for (const a of mine.filter((x) => !x.items.length && x.kind !== "email")) posts.set(a.gtm ?? main, [...(posts.get(a.gtm ?? main) ?? []), a]);
      const replies = [...posts].flatMap(([gtm, ps]): GateItem[] => {
        const first = ps.find((a) => !a.approved) ?? ps[0];
        if (!first) return [];
        const approved = ps.every((a) => a.approved);
        const people = new Set(ps.flatMap((a) => a.replies.map((id) => sigs.get(id)?.entityId ?? `s${id}`))).size;
        const sub = approved ? `Approved. Post ${ps.length === 1 ? "it" : "each"} where they asked.` : `${what} merged. ${ps.length === 1 ? "Read it, say yes, and post it where they asked." : "Read each and say yes; anyone never told gets their own yes. Post each where they asked."}`;
        return [{ id: ps.length === 1 ? first.id : `${c.id}-${gtm}-replies`, kind: "asked", title: `${peopleCount(people)} asked for ${c.theme}${on(gtm)}. It shipped; the replies are ${approved ? "approved" : "drafted"}`, sub, ref: ref(first, ps.flatMap((a) => a.replies)) }];
      });
      return [...templates, ...replies];
    });
  };

  const draftShipped = async (product: string, id: number): Promise<string[]> => {
    const c = await changes.get(id);
    if (c.product !== product || c.status !== "merged" || !c.theme || !c.answers.length || c.replies.length) return c.replies;
    const answers = new Set(c.answers);
    // Exactly the asks the change answers, whatever else they were tagged: one theme, the change's own.
    const asked = (await signal.signals({ product })).filter((x) => answers.has(x.id)).map((x) => ({ ...x, themes: [c.theme] }));
    const theme = askThemes(asked, await signal.entities())[0];
    if (!theme) return [];
    const [{ pages }, boards, evidence, site] = await Promise.all([truth.pages(product), truth.boards(product), truth.evidence(product), siteOf(product)]);
    const main = mainOf(pages);
    const where = signalPages({ pages, boards, evidence });
    // An asker on a branch hears it from that branch: what follows by its ref counts there.
    // Whether anything reached them before: someone never told gets a first touch, not a link.
    const t = await touchInput(product);
    const told = (signals: number[]) => !isFirstTouch({ id: "", to: null, replies: signals, delivered: null, items: [] }, t.copy, t.signals, t.people);
    const askers = theme.askers.map((a) => ({ ...a, told: told(a.signals), branch: a.signals.map((s) => where.get(s)).find((p) => p && p !== main) ?? main }));
    const drafts = shippedDrafts({ theme: c.theme, change: c.id, what: c.pr?.title ?? c.title, site, main, askers });
    const copy = await copyOf(product);
    const have = new Set((await listAssets(copy)).map((a) => a.id));
    for (const d of drafts) if (!have.has(d.id)) await draftAsset(copy, d.id, { kind: d.kind, gtm: d.gtm, title: d.title, body: d.body, replies: d.replies, items: d.items });
    const ids = drafts.map((d) => d.id);
    await changes.drafted(c.id, ids);
    const n = drafts.reduce((t, d) => t + d.people, 0);
    await activity.record(product, { page: await pageOf(product), who: "Tract", kind: "copy", said: `${quoted(c.pr?.title ?? c.title)} merged: drafted "it shipped" for ${peopleCount(n)} who asked for ${c.theme}. Nothing goes out without your yes.` });
    return ids;
  };
  events.on("ChangeMerged", async (e) => {
    await draftShipped(e.product, e.change);
  });

  const asksOf = async (product: string): Promise<AskChain[]> => {
    const sigs = await signal.signals({ product });
    const themes = askThemes(sigs, await signal.entities());
    const all = (await changes.list(product)).filter((c) => c.theme && c.status !== "dismissed");
    const assets = all.some((c) => c.replies.length) ? await assetsOf(product) : [];
    const bySig = new Map(sigs.map((x) => [x.id, x]));
    return themes.map((t): AskChain => {
      // The latest change for the theme; a newer one replaces an older that closed.
      const c = all.find((x) => x.theme === t.theme) ?? null;
      const replies = (c?.replies ?? []).flatMap((id) => {
        const a = assets.find((x) => x.id === id);
        if (!a) return [];
        const people = peopleIn(a.replies, bySig);
        return [{ id, branch: a.gtm ?? "", kind: a.kind, state: replyState(a), waiting: a.items.length ? a.items.filter((i) => !i.delivered).length : a.delivered ? 0 : people, people }];
      });
      return { ...t, change: c ? { id: c.id, status: c.status, title: c.pr?.title ?? c.title, url: c.pr?.url ?? null, error: c.error } : null, replies };
    });
  };

  const waiting = async (product: string, today = localDay()): Promise<GateItem[]> => {
    const offer = await truth.offer(product);
    const bet = offer.bet;
    const items: GateItem[] = [];
    // Main and the branches still running: a merged or killed one is settled, so nothing about it waits
    // on you, and nothing here brings it back (the bet card does, on purpose).
    const [{ pages, page: onPage }, merged] = await Promise.all([truth.pages(product), truth.merged(product)]);
    const running = pages.filter((p) => !merged[p.id] && p.bet?.stage !== "killed");
    if (!running.length) return [];
    const branches = pages.length > 1 ? await branchesFor(product, today) : [];
    // A business that's still working out what to be has nothing to predict on main: no promise, no buyer, no fact.
    const unsaid = !bet?.says && !offer.primaryPromise && !offer.offer && !offer.claims.length && !offer.audiences.some((a) => a.who);
    if (branches.length) items.push(...branchItems(running.filter((p) => !(unsaid && branches.find((b) => b.id === p.id)?.main)), onPage, branches, today));
    else {
      // A call is a test whose date has passed.
      if (bet?.stage === "testing" && bet.test?.by && bet.test.by < today)
        items.push({ id: "call", kind: "call", title: `The test ended ${day(bet.test.by)}. Keep it or kill it?`, sub: bet.count || (await betCount(product, bet)) ? `${await countNow(product, bet)} so far${bet.test.pass ? `, against ${bet.test.pass}` : ""}.` : `Nothing counted${bet.test.pass ? ` against ${bet.test.pass}` : ""}.`, ref: null });
      if (!bet?.says) items.push(...(unsaid ? [] : [{ id: "bet", kind: "bet", title: "Write the prediction", sub: "", ref: null } as const]));
      // Words with no stop rule or no date are a draft: the test that decides it isn't set yet.
      else if (!betWritten(bet)) items.push({ id: "bet", kind: "bet", title: "Finish the prediction", sub: `Add ${betMissing(bet) ?? "the stop rule"}.`, ref: null });
    }
    // A bet under test that nothing has ever counted shows no line and no chance: count it once. Main
    // and each branch ask for their own, whichever is open.
    const bets = { ...(branches.length ? await board.bets(product) : {}), ...(bet ? { [onPage]: bet } : {}) };
    // What each count item counts: a change to the product that would count it takes its place.
    const counting: { item: GateItem; primary: string; by: string }[] = [];
    // One connection to make is one item, however many branches it would count.
    const steps = new Map<string, { item: GateItem; on: string[] }>();
    for (const p of running) {
      const b = bets[p.id];
      const branch = branches.find((x) => x.id === p.id);
      // One thing at a time: a branch someone paid on asks to be merged. One nothing has gone out on has nothing to count.
      if (!b || branch?.recommend?.act === "merge" || (branch && !branch.main && !branch.since)) continue;
      if (!betWritten(b) || b.stage !== "testing" || !b.test?.by || b.test.by < today || (await everCounted(product, b, p.id))) continue;
      // Never a silent "not measured": the one smallest step that makes it countable, when there is one.
      const proposed = b.binding?.from === "you" ? null : await proposalFor(product, b);
      // Counting itself already (Tract's own results, a granted tool): nothing to ask.
      if (countsItself(proposed, b.binding)) continue;
      const step = proposed?.step ?? null;
      const what = b.primary ? b.primary.toLowerCase() : "it";
      const same = step ? steps.get(step) : undefined;
      if (same) {
        same.on.push(p.name);
        same.item.title = `${step} to count ${same.on.join(" and ")}`;
        if (p.id === onPage) same.item.id = "count";
        continue;
      }
      const id = p.id === onPage ? "count" : `count-${p.id}`;
      const title = step ? `${step} to count ${what}${branch ? ` on ${p.name}` : ""}` : `Nothing has counted the prediction${branch ? ` for ${p.name}` : ""} yet`;
      const item: GateItem = { id, kind: "count", title, sub: step ? `${proposed?.why ?? ""} Or count it by hand on the bet. Ends ${day(b.test.by)}.`.trim() : `Ends ${day(b.test.by)}. Nothing counts ${what} yet, so there's no chance to show.`, ref: null };
      items.push(item);
      if (step) steps.set(step, { item, on: [p.name] });
      counting.push({ item, primary: b.primary.trim().toLowerCase(), by: b.test.by });
    }
    // Words ready to go out, then words Claude wrote for you to read.
    const assets = await assetsOf(product);
    for (const a of assets) {
      // Its title, else what kind it is: "Send the post". Never its id.
      const name = a.title.trim() ? quoted(a.title) : `the ${ASSET_KIND_LABEL[a.kind].toLowerCase()}`;
      // An approval in the file that Tract never recorded (a hand edit, an agent, another machine).
      if (a.outside && !a.delivered) items.push({ id: `copy-${a.id}`, kind: "copy", title: `${name} was approved outside Tract`, sub: "Needs your look: nothing goes out until you approve it here.", ref: { asset: a.id } });
      else if (a.approved && !a.delivered && !(a.published && a.published.hash === a.hash))
        items.push({ id: `copy-${a.id}`, kind: "copy", title: DELIVERED.has(a.kind) ? `Send ${name}` : `Publish ${name}`, sub: DELIVERED.has(a.kind) ? "Approved" : `Approved · ${a.file ?? "no file chosen"}`, ref: { asset: a.id } });
      else if (a.suggested && !a.suggested.stale) items.push({ id: `copy-${a.id}`, kind: "copy", title: `Read ${agentWord(a.suggested.by)}'s words for ${name}`, sub: a.suggested.why, ref: { asset: a.id } });
    }
    // Claude's suggested fixes to facts sit right under the fact they fix.
    const open = (await truth.proposals(product)).filter((x) => x.status === "open");
    const factFixes = new Map<string, GateItem[]>();
    const repoDir = await truth.repoOf(product);
    // Code proof for facts only your docs backed, the words unchanged: one yes covers them all.
    const proofs: { id: number; claim: string; text: string; path: string; proof: string }[] = [];
    // The lines a proposed proof points at, so the code is read before it's vouched for.
    const codeOf = (proof: string | undefined): NonNullable<GateItem["code"]> => {
      const a = proof ? parseAnchor(proof) : null;
      const seen = a ? proofLines(repoDir, a) : null;
      return seen ? [seen] : [];
    };
    for (const pr of open.filter((x) => x.kind === "fact" || x.kind === "claim")) {
      const parsed = ClaimChange.safeParse(pr.payload);
      const fix = parsed.success ? parsed.data : null;
      const current = fix && offer.claims.find((c) => c.id === fix.claim);
      const keys = fix ? Object.keys(fix).filter((k) => fix[k as keyof typeof fix] !== undefined) : [];
      if (!fix?.proof || !current || keys.some((k) => k !== "claim" && k !== "proof")) continue;
      const path = fix.proof.slice(0, fix.proof.indexOf("#")).trim();
      if (writtenOnly({ anchor: { kind: "file", raw: path, path } }) || !(writtenOnly(current) || !current.anchor)) continue;
      proofs.push({ id: pr.id, claim: current.id, text: current.text, path, proof: fix.proof });
    }
    const proofGroup = new Set(proofs.length > 1 ? proofs.map((x) => x.id) : []);
    const provenByCode = new Set(proofs.length > 1 ? proofs.map((x) => x.claim) : []);
    if (proofGroup.size)
      items.push({
        id: `proofs-${proofs.map((x) => x.id).join("-")}`,
        kind: "proposal",
        title: `The code proves ${proofs.length} facts only your docs backed`,
        sub: `${proofs.map((x) => `${quoted(x.text)} in ${x.path}`).join("; ")}. Accept them all as proof.`,
        ref: { proposals: proofs.map((x) => x.id) },
        tidy: true,
        code: proofs.flatMap((x) => codeOf(x.proof)),
      });
    for (const pr of open.filter((x) => (x.kind === "fact" || x.kind === "claim") && !proofGroup.has(x.id)).sort((a, b) => a.id - b.id)) {
      const parsed = ClaimChange.safeParse(pr.payload);
      if (!parsed.success) continue;
      const fix = parsed.data;
      const current = [...offer.claims, ...offer.held].find((c) => c.id === fix.claim);
      const words = quoted(fix.text ?? current?.text ?? "a fact that's no longer in the file");
      const path = fix.proof ? fix.proof.slice(0, fix.proof.indexOf("#")).trim() : "";
      // The code says something narrower than the fact: a real call, with both passages shown.
      // (Only for a fact your docs alone backed: a fact whose code proof moved is a fix, not a call.)
      const anchor = fix.proof && fix.text && current && fix.text !== current.text && (!current.anchor || writtenOnly(current)) ? parseAnchor(fix.proof) : null;
      const said = anchor ? readAnchor(repoDir, anchor) : null;
      if (current && said?.found && !writtenOnly({ anchor: { kind: "file", raw: path, path } })) {
        factFixes.set(fix.claim, [
          ...(factFixes.get(fix.claim) ?? []),
          { id: `contradiction-${pr.id}`, kind: "proposal", title: `Your fact says ${quoted(current.text)}. The code says ${quoted(said.excerpt)}`, sub: `${path}. Use the code's words (${words}), or keep yours and change the code.`, ref: { proposal: pr.id, claim: fix.claim } },
        ]);
        continue;
      }
      const kind = fix.kind ?? current?.kind ?? "fact";
      const by = agentWord(pr.proposedBy);
      const title = fix.drop
        ? `${by} suggests dropping ${words}`
        : !current && kind !== "fact"
          ? `${by} suggests a new ${CLAIM_KIND_WORD[kind]}: ${words}`
          : path
            ? `${by} suggests: ${words} now proven by ${path}`
            : fix.text
              ? `${by} suggests new words: ${words}`
              : `${by} suggests an update to ${words}`;
      // What accepting changes, before and after: new words next to the old, and the code a new proof points at.
      const diff = !fix.drop && current && fix.text && fix.text !== current.text ? [{ label: "Words", was: current.text, now: fix.text }] : [];
      const code = fix.drop ? [] : codeOf(fix.proof);
      // Only where it's proven changes, not what it says, and code proof isn't swapped for a document.
      const tidy = Boolean(fix.proof && !fix.drop && !diff.length && !fix.kind && current && (!writtenOnly({ anchor: { kind: "file", raw: path, path } }) || writtenOnly(current) || !current.anchor));
      factFixes.set(fix.claim, [...(factFixes.get(fix.claim) ?? []), { id: `proposal-${pr.id}`, kind: "proposal", title, sub: firstSentence(pr.rationale), ref: { proposal: pr.id, claim: fix.claim }, ...(diff.length ? { diff } : {}), ...(code.length ? { code } : {}), ...(tidy ? { tidy } : {}) }]);
    }
    // Facts nothing proves right now.
    for (const c of offer.claims) {
      // While Claude's fix for a fact waits for you, the fix stands in for the fact: one thing to decide, not a second run.
      if (c.status !== "verified" && !factFixes.has(c.id) && !provenByCode.has(c.id)) {
        const sub = c.status === "removed" ? "Its proof is gone from the code." : c.status === "stale" ? "Its proof changed in the code." : !c.anchor ? "Nothing in the code proves it." : writtenOnly(c) ? "Only your docs say it." : "Tract couldn't check its proof.";
        // A fact with nothing left to point at can't be vouched for: it needs new proof, or to go.
        const lost = c.status === "removed" || !c.anchor;
        const places = assets.filter((a) => claimsUsed(`${a.title}\n${a.body}`, offer.claims).some((u) => u.claimId === c.id)).length;
        items.push({ id: `${lost ? "fact-lost" : "fact"}-${c.id}`, kind: "fact", title: lost ? `${quoted(c.text)} has no proof` : `Is this true? ${quoted(c.text)}`, sub: places > 1 ? `${sub} Your copy says it in ${places} places.` : sub, ref: { claim: c.id }, places });
      }
      // A yes only you could give, gone old: asked again (core/decide.ts).
      const again = factFixes.has(c.id) || provenByCode.has(c.id) ? null : reconfirmDue(c, today);
      if (again !== null) items.push(reconfirmItem(c, again, assets.filter((a) => claimsUsed(`${a.title}\n${a.body}`, offer.claims).some((u) => u.claimId === c.id)).length));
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
    for (const al of (await canvas.alerts(product)).filter((x) => x.kind === "promise_vs_product" && current(x))) items.push({ id: `alert-${al.id}`, kind: "alert", title: al.message, sub: "", ref: { asset: al.refs.find((r) => r.startsWith("asset:"))?.slice(6) } });
    // Changes to the product's code: one to start, a pull request to merge, a run that failed.
    // A proposed change that names what the bet counts ("Count weekly visitors without cookies") is
    // the step that makes the bet countable: one decision, in the count's place, never two.
    const changeItems = await changes.items(product);
    for (const c of counting) {
      const at = c.primary ? changeItems.findIndex((t) => t.title.startsWith("Change the product") && `${t.title} ${t.sub}`.toLowerCase().includes(c.primary)) : -1;
      const lever = changeItems[at];
      if (!lever) continue;
      changeItems.splice(at, 1);
      // The item itself, not its id: opening a branch that shares the step renames it.
      items[items.indexOf(c.item)] = { ...lever, id: c.item.id, kind: "count", sub: `${lever.sub} Or count it by hand on the bet. Ends ${day(c.by)}.` };
    }
    items.push(...changeItems);
    const repo = repoDir;
    const shipped = await unannounced(repo, assets.find((a) => a.kind === "changelog" && a.published)?.published?.on ?? null);
    if (shipped.commits.length && !(await announcing(product, assets)))
      items.push({ id: "ship", kind: "ship", title: `Tell people what you shipped: ${shipped.commits.length >= 50 ? "50+" : shipped.commits.length} ${shipped.commits.length === 1 ? "change" : "changes"}`, sub: `Latest: “${shipped.commits[0]?.subject ?? ""}”.`, ref: null });
    // People who asked for what shipped: one decision per theme, and their drafted replies inside it.
    const asked = await askedOf(product, assets, repo, today);
    const answering = new Set(asked.flatMap((t) => t.ref?.signals ?? []));
    // Every reply a merged change drafted sits inside its decision, not beside it as copy of its own.
    const inAsked = new Set([...asked.flatMap((t) => (t.ref?.asset ? [t.ref.asset] : [])), ...(await changes.list(product)).flatMap((c) => (c.status === "merged" ? c.replies : []))]);
    for (let i = items.length - 1; i >= 0; i -= 1) if (items[i]?.kind === "copy" && inAsked.has(items[i]?.ref?.asset ?? "")) items.splice(i, 1);
    items.push(...asked);
    // What someone said that isn't pinned to a card or answered yet.
    const pinned = new Set([...(await truth.evidence(product)).values()].flat());
    // People asking about the same thing are one decision, with the replies drafted for them inside it.
    // An ask (a find with a theme) counts wherever it's pinned, on main's cards or a branch's, as People counts it.
    const asks = (x: Signal) => x.themes.some((t) => t.trim());
    const finds = (await signal.signals({ product, status: "open" })).filter((x) => PEOPLE_KINDS.has(x.kind) && !isDraftNote(x) && (!pinned.has(x.id) || asks(x)) && !answering.has(x.id));
    const replies = assets.filter((a) => a.replies.length && !a.delivered && (a.suggested || a.body.trim())).map((a) => ({ asset: a.id, replies: a.replies, approved: Boolean(a.approved) }));
    const grouped = findDecisions(finds, replies);
    // An ask being built says so, and carries its change: one build per theme, never a second.
    const building = new Map((await changes.list(product)).filter((c) => c.theme && (c.status === "running" || c.status === "waiting")).map((c) => [c.theme, c] as const));
    for (const t of grouped.items) {
      const c = building.get(themeKey(t.ref?.theme ?? ""));
      if (!c || !t.ref) continue;
      t.ref.change = c.id;
      t.title += c.status === "waiting" ? ". Built: the pull request waits on your merge" : ". Claude is building it";
    }
    for (let i = items.length - 1; i >= 0; i -= 1) if (items[i]?.kind === "copy" && grouped.inside.has(items[i]?.ref?.asset ?? "") && !items[i]?.sub.startsWith("Approved")) items.splice(i, 1);
    items.push(...grouped.items);
    // People whose thread waits on you: they replied, or said something, after your last word to them.
    // A find already listed above stands for itself.
    const listed = new Set(items.flatMap((t) => [...(t.ref?.signal !== undefined ? [t.ref.signal] : []), ...(t.ref?.signals ?? [])]));
    for (const r of await relationshipsFor(product, today, assets)) {
      const last = r.thread.filter((t) => t.side !== "sent").at(-1);
      if (r.waiting?.on !== "you" || !last || (last.ref.signal !== undefined && listed.has(last.ref.signal))) continue;
      items.push({ id: `person-${r.entity.id}`, kind: "person", title: `${r.entity.name} is waiting on you`, sub: `${last.what} · ${day(last.on)}`, ref: { entity: r.entity.id, ...(last.ref.signal !== undefined ? { signal: last.ref.signal } : {}) } });
    }
    const named = new Map((await truth.subjects(product)).map((x) => [x.id, x.name]));
    const title = (pr: Proposal): string => {
      if (pr.kind === "rule") return `New rule: ${(pr.payload as { value?: string }).value ?? ""}`;
      if (pr.kind === "subject") {
        const { from = "", into = "" } = pr.payload as { from?: string; into?: string };
        return `“${named.get(from) ?? from}” and “${named.get(into) ?? into}” are the same: keep “${named.get(into) ?? into}”`;
      }
      if (pr.kind === "mission") return `The mission: ${(pr.payload as { says?: string }).says ?? ""}`;
      if (pr.kind === "line") return thought.line ? "Change what your product is becoming?" : "Is this what your product is becoming?";
      return offerTitle(offerDiff(pr), offerGtm(pr));
    };
    // An offer proposal's lines as they read now and as accepting it would make them, on the GTM it names.
    const offerGtm = (pr: Proposal): string | null => {
      const g = (pr.payload as { gtm?: string }).gtm;
      return g ? (offer.gtms.find((x) => x.id === g)?.name ?? g) : null;
    };
    const thought = becomingIn(await truth.fileOf(product));
    const offerDiff = (pr: Proposal): NonNullable<GateItem["diff"]> => (pr.kind === "offer" ? offerLines(pr.payload, offer, named) : pr.kind === "line" ? lineChanges(LineIn.parse(pr.payload), thought.line) : pr.kind === "mission" && thought.mission ? [{ label: "Mission", was: thought.mission.says, now: MissionIn.parse(pr.payload).says }] : []);
    for (const pr of open.filter((x) => x.kind !== "fact" && x.kind !== "claim")) {
      const diff = offerDiff(pr);
      items.push({ id: `proposal-${pr.id}`, kind: "proposal", title: title(pr), sub: [agentWord(pr.proposedBy), pr.rationale].filter((x) => x.trim()).join(": "), ref: { proposal: pr.id }, ...(diff.length ? { diff } : {}) });
    }
    // What agents changed on the board, waiting for Keep or Undo: one item a run.
    const live = new Set(running.map((p) => p.id));
    const undecided = (await truth.histories(product)).filter((h) => !h.settled && live.has(h.page ?? onPage));
    const runNames = undecided.length ? await activity.runNames(product, undecided.flatMap((h) => (h.run ? [h.run] : []))) : new Map<string, never>();
    items.push(...agentItems(undecided, runNames, (id) => (pages.length > 1 ? (pages.find((p) => p.id === id)?.name ?? null) : null)));
    // Setup is a to-do, not a decision: it's listed with the checks and never counted. Once it's done it's gone.
    // Online there are no commits here to check (docs/hosted.md).
    if (!online() && !hookInstalled(repo)) items.push({ id: "setup-commit-check", kind: "setup", title: "Check facts on every commit", sub: "A commit that makes a fact untrue will stop.", ref: null });
    const brief = (await board.briefs(product))[""];
    if (brief?.next) items.push({ id: brief.adopted ? "advice-taken" : "advice", kind: "advice", title: brief.next, sub: brief.adopted ? "You took this advice" : "Claude's advice", ref: null });
    // The same order the portfolio's ranked list puts them in (core/decide.ts).
    return rankItems(items, bet?.stage === "testing" ? daysLeftOf(bet.test?.by, today) : null);
  };

  const pageOf = async (product: string): Promise<string> => (await truth.pages(product)).page;

  // ------------------------------------------------------------- the canvas of real things

  const THINGS_LAYOUT = "things-layout";
  const layoutOf = async (product: string): Promise<Things["layout"]> => {
    try {
      const raw = JSON.parse((await activity.setting(product, THINGS_LAYOUT)) ?? "{}") as Record<string, unknown>;
      return Object.fromEntries(Object.entries(raw).filter((e): e is [string, [number, number]] => Array.isArray(e[1]) && e[1].length === 2 && e[1].every((n) => typeof n === "number" && Number.isFinite(n))));
    } catch {
      return {};
    }
  };
  const shotOf = async (url: string): Promise<ThingShot | null> => {
    const s = await shots.latest(url);
    return s ? { id: s.id, at: s.takenAt, width: s.width, height: s.height } : null;
  };
  const pageNow = async (url: string) => {
    // Opening the canvas asks for a fresh read (at most once per cache window), in the background.
    await previews.watch(url);
    const st = await previews.state(url);
    const versions = st.latest ? (await previews.history(url, 50)).length : 0;
    const shot = await shotOf(url);
    // A snapshot with no picture yet gets one taken now (in the background).
    if (st.latest && !shot) shots.take(url, st.latest.evidence.id).catch(() => undefined);
    return {
      state: st,
      snapshot: st.latest ? { at: st.okAt ?? st.latest.seenAt, title: st.latest.evidence.meta.title ?? st.latest.evidence.summary, versions } : null,
      shot,
      shotNote: shot ? null : (shots.problem(url) ?? (st.latest ? "Taking the page's picture." : null)),
      error: st.error,
      checkedAt: st.checkedAt,
    };
  };
  const thingsOf = async (product: string): Promise<Things> => {
    const board = await truth.architecture(product);
    const offer = await truth.offer(product);
    const claims = offer.claims;
    const pagesOut: Things["pages"] = [];
    for (const n of board.nodes.filter((x) => x.kind === "surface" && x.url && /^https?:\/\//i.test(x.url))) {
      const url = n.url ?? "";
      const p = await pageNow(url);
      const { state, ...seen } = p;
      pagesOut.push({ card: n.id, url, label: n.label, audience: n.audience ?? null, ...seen, sentences: state.latest ? claimSentences(state.latest.evidence.content, claims) : [] });
    }
    const rivals: ThingRival[] = [];
    const subjectsNow = await truth.subjects(product);
    const cardFor = new Map(board.nodes.filter((x) => x.subject).map((x) => [x.subject ?? "", x]));
    const seen = new Set<string>();
    const addRival = async (id: string, card: string | null, name: string, url: string | null) => {
      if (seen.has(id)) return;
      seen.add(id);
      if (!url || !/^https?:\/\//i.test(url)) return void rivals.push({ id, card, name, url: null, snapshot: null, shot: null, shotNote: null, error: null, changed: null });
      const p = await pageNow(url);
      const hist = await previews.history(url, 2);
      const [now, before] = hist;
      rivals.push({ id, card, name, url, snapshot: p.snapshot, shot: p.shot, shotNote: p.shotNote, error: p.error, changed: now && before ? { since: before.seenAt, ...pageChanges(before.evidence.content, now.evidence.content) } : null });
    };
    for (const x of subjectsNow.filter((y) => y.kind === "rival")) {
      const card = cardFor.get(x.id);
      await addRival(card?.id ?? x.id, card?.id ?? null, x.name, x.url ?? card?.url ?? null);
    }
    for (const n of board.nodes.filter((x) => x.kind === "competitor")) await addRival(n.id, n.id, n.label, n.url ?? null);
    const unaddressed = board.nodes.filter((x) => x.kind === "surface" && !(x.url && /^https?:\/\//i.test(x.url))).map((x) => ({ id: x.id, label: x.label }));
    const edits: Things["edits"] = [];
    for (const pr of (await truth.proposals(product)).filter((x) => x.status === "open" && (x.kind === "fact" || x.kind === "claim"))) {
      const fix = ClaimChange.safeParse(pr.payload);
      if (fix.success && fix.data.text && !fix.data.drop) edits.push({ proposal: pr.id, claim: fix.data.claim, text: fix.data.text, why: pr.rationale });
    }
    return { pages: pagesOut, rivals, unaddressed, edits, layout: await layoutOf(product) };
  };

  // Each subject with the cards that show it on the open GTM, the rules scoped to it, the claims about
  // it, and the company record (Live Signal) with its domain. The join is by domain, read each time,
  // so nothing about a company is copied into the file.
  const subjects = async (product: string, given?: Architecture): Promise<SubjectView[]> => {
    const board = given ?? (await truth.architecture(product));
    const offer = await truth.offer(product);
    const companies = new Map((await signal.entities()).flatMap((e) => (e.kind === "company" && domainOf(e.url) ? [[domainOf(e.url) as string, e.id] as const] : [])));
    return (await truth.subjects(product)).map((x) => ({
      ...x,
      cards: board.nodes.filter((n) => n.subject === x.id).map((n) => n.id),
      rules: offer.rules.filter((r) => r.scope === `audience:${x.id}`).map((r) => r.id),
      claims: [...offer.claims, ...offer.held].filter((c) => c.subject === x.id).map((c) => c.id),
      entity: x.domain ? (companies.get(x.domain) ?? null) : null,
    }));
  };
  // A find can be a person's own words when it's from a person, an email in, or a post in a community (agents
  // often file a post under its community and name no one). A market note, a page or a tool's reading can't.
  const work = createWork({
    fileOf: (product) => truth.fileOf(product),
    async find(id) {
      const s = await signal.signal(id).catch(() => null);
      const said = s?.evidenceId ? await evidence.find(s.evidenceId) : null;
      if (!s || !said) return null;
      const who = s.entityId ? (await signal.entities()).find((e) => e.id === s.entityId) : undefined;
      return { hash: said.hash, product: s.product, person: ["person", "inbound", "community"].includes(s.kind) || who?.kind === "person", name: who?.kind === "person" ? who.name : null };
    },
  });
  const readProduct = async (product: string): Promise<BecomingRead> => {
    const [file, pages, bs, proposals, signals] = await Promise.all([truth.fileOf(product), truth.pages(product), branchesFor(product, localDay()), truth.proposals(product), signal.signals({ product })]);
    const open = (kind: Proposal["kind"]) => proposals.find((p) => p.kind === kind && p.status === "open")?.payload;
    const [waiting, mission] = [open("line"), open("mission")];
    return readBecoming(becomingIn(file), { main: mainOf(pages.pages), branches: bs.map((b) => ({ id: b.id, name: b.name, status: b.status })), waiting: waiting ? LineIn.parse(waiting) : null, waitingMission: mission ? MissionIn.parse(mission) : null, signals });
  };
  const becoming: Gtm["becoming"] = {
    raw: async (product) => becomingIn(await truth.fileOf(product)),
    read: readProduct,
    async change(product, { line, mission, ...c }, why, by) {
      const file = await truth.fileOf(product);
      const saves = c.areas?.length || c.drop?.length || c.dive || c.ideas?.length;
      if (!line && !mission && !saves) throw new GtmError("Nothing to save: give a mission, a line, areas, a dive or ideas.", 400, "invalid");
      // These first: one that's refused saves nothing.
      if (mission) checkMission(file, mission);
      if (line) checkLine(file, line);
      if (saves)
        await changeProduct(file, c, by, async (id) => {
          const s = await signal.signal(id).catch(() => null);
          return s?.product === product && s.evidenceId ? ((await evidence.find(s.evidenceId))?.hash ?? null) : null;
        });
      const proposed = [...(mission ? [await truth.propose(product, "mission", { ...mission }, why, by)] : []), ...(line ? [await truth.propose(product, "line", { ...line }, why, by)] : [])];
      return { proposals: proposed.map((p) => p.id), now: await readProduct(product) };
    },
    checkVersion: async (product, is) => checkVersion(await truth.fileOf(product), is),
    setVersion: async (product, branch, is, by) => setVersion(await truth.fileOf(product), branch, is, by),
  };
  // A template's items still to go out that leave one of its {item.…} names empty. The verdict reads
  // the first item; this reads the rest.
  const itemLines = (title: string, body: string, items: Asset["items"]): string[] =>
    itemsMissing(
      `${title}\n${body}`,
      items.slice(1).filter((i) => i.state !== "sent"),
    ).map((m) => `Item ${m.key} filled in: nothing for ${m.missing.join(", ")}`);
  const checksInput = async (product: string) => {
    const offer = await truth.offer(product);
    const all = await assetsOf(product);
    const v = await verdictInput(product);
    const withFailing: (Asset & { failing: string[]; confirm?: string[] })[] = [];
    for (const a of all) {
      const suggested = a.suggested && !a.suggested.stale ? a.suggested : null;
      // New copy has no words of its own until the person accepts some: only the suggestion is checked.
      const mine = suggested && !a.title.trim() && !a.body.trim() ? null : await verdictWith(v, a);
      const own = mine ? [...mine.blocking.map((c) => `${c.label}: ${c.value}`), ...itemLines(a.title, a.body, a.items)] : [];
      // Red only because a fact it uses waits for a person's yes: name the facts, so the fix is one step.
      const confirm = mine && !itemLines(a.title, a.body, a.items).length ? (onlyUnconfirmed(mine, offer.claims)?.map((c) => c.id) ?? []) : [];
      // Words waiting for a yes count too: "Checks pass" never sits above a suggestion that fails one.
      const waiting = suggested ? [...(await verdictWith(v, { ...a, title: suggested.title, body: suggested.body })).blocking.map((c) => `${c.label}: ${c.value}`), ...itemLines(suggested.title, suggested.body, a.items)].map((x) => `Suggested words, ${x}`) : [];
      withFailing.push({ ...a, failing: [...own, ...waiting], ...(confirm.length && !waiting.length ? { confirm } : {}) });
    }
    const latest = await readings.latest(product);
    return {
      bet: offer.bet,
      board: await truth.architecture(product),
      assets: withFailing,
      outdated: (await canvas.alerts(product)).filter((al) => al.kind === "promise_vs_product").map((al) => ({ message: al.message, asset: al.refs.find((r) => r.startsWith("asset:"))?.slice(6) ?? null })),
      claims: offer.claims,
      readings: latest,
      links: (url: string) => links.get(url),
      today: localDay(),
      count: await countNow(product, offer.bet),
      tally: (await betCount(product, offer.bet))?.tally ?? offer.bet?.tally ?? [],
      trail: await trailOf(product),
      // The bet's widget is on the board once there's a bet, wherever Tidy or a drag put it.
      widgets: offer.bet?.says ? [(await layoutOf(product))["w:bet"]].filter((at): at is [number, number] => Boolean(at)) : [],
    };
  };
  // What gives a number a trail besides facts and readings: the offer and bet, what buyers said,
  // and every total of what came back by ref (all of it, and per piece of copy).
  const trailOf = async (product: string): Promise<string[]> => {
    const all = await outcomes.list(product);
    const totals = [totalsOf(all), ...Object.values(totalsByAsset(all))];
    return [...knownOf(await truth.offer(product)), ...(await quotesOf(product)).map((q) => q.quote), ...totals.flatMap((t) => [...Object.values(t.n), ...Object.values(t.money)].filter((v) => v > 0).map(String))];
  };
  const checks = async (product: string): Promise<GtmChecks> => runChecks(await checksInput(product));
  const pageProofs = async (product: string): Promise<string[]> => (await truth.offer(product)).claims.flatMap((c) => (c.anchor?.kind === "url" ? [c.anchor.url] : []));

  // The results that count toward a branch's prediction, the open one's unless `on` names another. What came back through another branch's
  // copy is that branch's: a branch nothing went out on hasn't sold anything because main did.
  const resultsHere = async (product: string, on?: string): Promise<Outcome[]> => {
    const [{ pages, page: open }, all] = await Promise.all([truth.pages(product), outcomes.list(product)]);
    const page = on ?? open;
    const main = mainOf(pages);
    if (page === main) return all;
    const mine = new Set((await assetsOf(product)).filter((a) => a.gtm === page).map((a) => a.id));
    return all.filter((o) => o.asset === null || mine.has(o.asset));
  };

  // The bet's count from what came back by ref, by its binding (or its words), with where it came
  // from in words. A rate is judged per week; people count once; MRR is subscriptions still active.
  const betCount = async (product: string, given?: Offer["bet"], today = localDay(), on?: string): Promise<(BoundCount & { says: string }) | null> => {
    const bet = given === undefined ? (await truth.offer(product)).bet : given;
    if (!bet) return null;
    // "Products with results" counts across the portfolio: every product's results by ref.
    const products = countsProducts(bindingOf(bet)) ? await Promise.all((await truth.list()).map(async (p) => ({ product: p.id, outcomes: await outcomes.list(p.id) }))) : [];
    const c = countBet(bet, await resultsHere(product, on), today, { whose: await outcomes.whose(product), products });
    return c ? { ...c, says: boundWords(c) || countWords(c) } : null;
  };
  // Tract's proposal for what counts the bet and from where, and the one smallest step that makes it
  // countable. `wait`: read the product's code now (the bet card); otherwise use what's cached (home).
  const proposalFor = async (product: string, bet: Offer["bet"], o: { wait?: boolean } = {}): Promise<CountProposal | null> => {
    if (!bet) return null;
    const repo = await truth.repoOf(product);
    const name = (await truth.list()).find((p) => p.id === product)?.name ?? product;
    const tools = o.wait ? await codeTools(repo) : (codeToolsNow(repo) ?? []);
    const site = (await truth.architecture(product)).nodes.flatMap((n) => (n.url ? [n.url] : [])).map((u) => /^https?:\/\/(?:www\.)?([^/:?#]+)/i.exec(u)?.[1] ?? "").find((h) => h && !/localhost|127\.0\.0\.1|github\.com|stripe\.com/.test(h)) ?? null;
    const { granted, connected } = await connectors.peek(product, repo);
    return proposeBinding(bet, { name, granted, connected: connected ?? [], code: { tools, site } });
  };
  // The count the bet stands at: a tool's reading its number names, else results by ref, else the person's count.
  const countNow = async (product: string, given?: Offer["bet"]): Promise<number> => {
    const bet = given === undefined ? (await truth.offer(product)).bet : given;
    const hit = primaryOf(bet?.primary, Object.values(await readings.latest(product)).flat());
    return hit?.value ?? (await betCount(product, bet))?.n ?? bet?.count?.n ?? 0;
  };
  // One product as the weekly review sees it, what waits on you for it, and its line in the menu
  // (src/home.ts keeps it until something it reads changes). A product whose file can't be read
  // has no row: the app shows it its own way.
  const entryOf = async (p: { id: string; name: string; dir: string }, today: string): Promise<RowEntry> => {
    const claimCounts: Record<(typeof CLAIM_STATUSES)[number], number> = { verified: 0, stale: 0, removed: 0, unverified: 0 };
    let o: Offer;
    try {
      o = await truth.offer(p.id);
    } catch (e) {
      // A file that's gone may be one commit away: git says which commit deleted it.
      const problem = e instanceof Error ? e.message : String(e);
      return { row: null, source: null, watch: [], wide: false, web: false, summary: { truthVersion: "", open: 0, claims: claimCounts, waiting: 0, problem, ...(e instanceof Error && /^No \.tract file/.test(e.message) ? { missing: true, lost: findLost(p.dir) } : {}) } };
    }
    for (const c of o.claims) claimCounts[c.status] += 1;
    const b = o.bet;
    const daysLeft = daysLeftOf(b?.test?.by, today);
    // The primary number is the reading whose label the bet names, if a tool measured it.
    const hit = primaryOf(b?.primary, Object.values(await readings.latest(p.id)).flat());
    const byRef = hit ? null : await betCount(p.id, b, today);
    const n = hit?.value ?? byRef?.n ?? b?.count?.n ?? 0;
    // A tool's reading has no day-by-day history here: today's count stands in for a checkpoint's day.
    const tally = hit ? [] : (byRef?.tally ?? b?.tally ?? []);
    // Results by ref carry the day-by-day count, as on the bet card: the test's start reads from them too.
    const pace = b && b.stage === "testing" ? paceOf(paceInput(byRef ? { ...b, tally: byRef.tally.map(({ on, n: c }) => ({ on, n: c })) } : b, n, byRef?.weeks?.map((w) => w.n)), today) : null;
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
              ? "Write the prediction"
              : !betWritten(b)
                ? "Finish the prediction"
                : null;
    const items = await waiting(p.id, today);
    const decisions = items.filter(isDecision);
    const all = await outcomes.list(p.id);
    const pulled = await outcomes.lastPull(p.id);
    const never = b?.stage === "testing" && !(await everCounted(p.id, b));
    // A bet that counts itself stands at 0 until something comes back, not "not counted".
    const self = never && b ? countsItself(await proposalFor(p.id, b), b.binding) : false;
    const uncounted = never && !self;
    const people = peopleLine(countsOf(await relationshipsFor(p.id, today)));
    const anchors = [...o.claims, ...o.held].flatMap((c) => (c.anchor ? [c.anchor] : []));
    // How much of the board something measures: a tool's number on it, or finds on its list.
    const steps = (await truth.architecture(p.id).catch(() => ({ nodes: [] as ArchNode[] }))).nodes.filter((x) => x.kind !== "note");
    const numbered = await readings.latest(p.id);
    const pinnedTo = await truth.evidence(p.id);
    const measured = { n: steps.filter((x) => (numbered[x.id]?.length ?? 0) > 0 || (pinnedTo.get(x.id)?.length ?? 0) > 0).length, of: steps.length };
    return {
      row: { promise: o.primaryPromise, people, measured, uncounted, results: shortLine(totalsOf(all)), pulled: pulled?.at ?? null, waiting: decisions.length, next: decisions[0]?.title ?? null, product: p.id, name: p.name, bet: b, daysLeft, primary: hit ? { label: hit.label, value: hit.value, before: hit.before, period: hit.period } : null, counted: byRef ? { n: byRef.n, says: byRef.says } : self ? { n: 0, says: "Counting itself" } : null, pace: pace ? { verdict: pace.verdict, says: paceWords(pace), chance: pace.chance } : null, checkpoint: cp && (cp.state === "later" || cp.state === "missed") ? { by: cp.by, atLeast: cp.atLeast, n: cp.n, state: cp.state, says: checkpointWords(cp) } : null, factsToCheck, due },
      source: { product: p.id, name: p.name, daysLeft: b?.stage === "testing" ? daysLeft : null, items },
      summary: { truthVersion: o.version, open: (await signal.signals({ product: p.id, status: "open" })).length, claims: claimCounts, waiting: decisions.length },
      watch: [...new Set(anchors.flatMap((a) => (a.kind === "url" ? [] : [a.path])))],
      wide: countsProducts(bindingOf(b)),
      web: anchors.some((a) => a.kind === "url"),
    };
  };
  const rows = createRows(db, entryOf);
  // Every product as the weekly review sees it, and what waits on you across all of them, ranked,
  // with alike decisions across products folded into one.
  const homeOf = async (today: string): Promise<{ products: PortfolioRow[]; decisions: Decision[] }> => {
    const entries = await rows.all(await truth.list(), today);
    const kept = [...entries.values()];
    return { products: kept.flatMap((e) => (e.row ? [e.row] : [])), decisions: groupDecisions(rankDecisions(kept.flatMap((e) => (e.source ? [e.source] : [])))) };
  };

  // Whether anything has ever counted the bet (the open branch's, unless `on` names its own): a tool's reading it names, a result by ref, or a count by hand.
  const everCounted = async (product: string, bet: NonNullable<Offer["bet"]>, on?: string): Promise<boolean> =>
    Boolean(bet.count || bet.tally?.length || primaryOf(bet.primary, Object.values(await readings.latest(product)).flat()) || (await betCount(product, bet, localDay(), on)));
  // A run's changes on every GTM: one that forked part way through is still one run.
  const runChanges = async (product: string, run: string) => (await truth.histories(product)).filter((h) => h.run === run);
  const runsNow = async (): Promise<Run[]> =>
    (await db.all("select * from runs order by id desc limit 300")).map((r) => ({
      id: num(r.id),
      product: str(r.product),
      agent: str(r.agent),
      inputs: json<string[]>(r.inputs, []),
      outputs: json<string[]>(r.outputs, []),
      truthVersion: str(r.truth_version),
      createdAt: str(r.created_at),
    }));

  const proving = {
    repoOf: (p: string) => truth.repoOf(p),
    offer: (p: string) => truth.offer(p),
    pending: async (p: string) =>
      new Set(
        (await truth.proposals(p)).flatMap((x) => {
          if (x.status !== "open" || (x.kind !== "fact" && x.kind !== "claim")) return [];
          const c = ClaimChange.safeParse(x.payload);
          return c.success ? [c.data.claim] : [];
        }),
      ),
    propose: async (p: string, change: { claim: string; proof: string; text?: string }, rationale: string) => (await truth.propose(p, "fact", change, rationale, "claude")).id,
    head: (repo: string) => {
      try {
        return gh("git", ["rev-parse", "HEAD"], repo);
      } catch {
        return null;
      }
    },
    setting: (p: string, key: string) => activity.setting(p, key),
    setSetting: (p: string, key: string, value: string) => activity.setSetting(p, key, value),
  };

  const checkOne: Gtm["checkOutcome"] = async (o) => {
    // The ref is the copy's id: the result lands on that copy when there is one.
    const copy = await assetsOf(o.product);
    const ids = copy.map((a) => a.id);
    const asset = ids.includes(o.ref.trim()) ? o.ref.trim() : null;
    // A removal, a flag or "is this a bot?" pauses the community the copy went into: it has to name one.
    if (isPauseKind(o.kind)) {
      const a = copy.find((x) => x.id === asset);
      if (!a) throw new GtmError(`No copy is called "${o.ref.trim()}". Record ${o.kind} on the reply it happened to.`, 422, "unknown_ref");
      if (!communityOfCopy(a, await signal.signals({ product: o.product }))) throw new GtmError(`"${a.id}" didn't go into a community Tract knows (a subreddit, a GitHub repo, a Discord server, a forum), so there's nothing to pause.`, 422, "no_community");
    }
    // A ref a letter or a word off a copy's id is a typo, not new copy: it would count nowhere.
    const near = asset ? null : nearRef(o.ref.trim(), ids);
    if (near) throw new GtmError(`No copy is called "${o.ref.trim()}". Did you mean "${near}"? Record it on that ref. If it's copy you haven't written yet, suggest it first, then record.`, 422, "unknown_ref");
    // A payment or donation of more than one with no currency is an amount, not that many payments:
    // it's in the offer's currency when the price says one, and refused when it doesn't.
    let currency = o.currency?.trim() ? o.currency : null;
    const value = o.value ?? 1;
    if (!currency && MONEY_KINDS.includes(o.kind) && value !== 1) {
      // The product's price, else the open GTM's, else any GTM's that says one.
      const offer = await truth.offer(o.product);
      const open = await pageOf(o.product);
      currency = [offer.price, ...[...offer.gtms].sort((a, b) => Number(b.id === open) - Number(a.id === open)).map((g) => g.price)].map(currencyOf).find(Boolean) ?? null;
      if (!currency) throw new GtmError(`Is that ${value} ${o.kind}s or an amount of ${value}? For an amount, give its currency (USD). For a count, record each ${o.kind} on its own with value 1.`, 400, "no_currency");
    }
    outcomes.check({ ...o, currency, asset });
    return { currency, asset };
  };
  const recordOne: Gtm["recordOutcome"] = async (o, who) => {
    const { currency, asset } = await checkOne(o);
    const r = await outcomes.record({ ...o, currency, asset });
    // A result on a post or email that was approved and never marked out is the proof it went out:
    // its ref only rides on the words the person approved. Marked "seen", so nobody has to come back
    // and say "it's out". A template's items are each their own send, so they're left to the person.
    if (asset && !r.duplicate) {
      const a = (await assetsOf(o.product)).find((x) => x.id === asset);
      if (a && DELIVERED.has(a.kind) && a.approved && !a.delivered && !a.items.length) {
        const done = await deliverAsset(await copyOf(o.product), asset, "seen").catch(() => null);
        if (done) {
          if (done.replies.length) await signal.setStatus(done.replies, "answered");
          await logFirstTouch(o.product, done);
          const name = done.title.trim() ? `“${done.title.trim()}”` : `The ${ASSET_KIND_LABEL[done.kind].toLowerCase()}`;
          await activity.record(o.product, { page: await pageOf(o.product), who: "Tract", kind: "copy", said: `${name} is out: a result came back on its link`, cards: done.card ? [done.card] : [] });
        }
      }
    }
    // Who it was, matched to an entity by email or profile URL (a new one when nobody matches).
    let entity: number | null = null;
    if (who && (who.email?.trim() || who.url?.trim())) {
      entity = await signal.resolveEntity({ ...who, name: who.name?.trim() || who.email?.trim() || who.url?.trim() || "" }, o.product);
      await outcomes.tie(r.outcome.id, entity);
    }
    return { ...r, entity };
  };

  return {
    store: db,
    activity,
    traces,
    record,
    statements: said,
    flows: createFlowStore(db),
    workspaces: createWorkStore(db),
    brought: createBroughtStore(db, pages.brought),
    live: createLiveStore(db, pages.hosting),
    quotes: createQuotes(db, pages.quotes),
    reach: createReach(db, pages.reach),
    projects: createProjects(),
    pictures: createPictures((p) => truth.repoOf(p), Date.now, (p) => readingOf({ activity }, p)),
    async missing(product, paths) {
      const site = await siteOf(product).catch(() => null);
      if (!site) return [];
      const asked = paths.filter((p) => !/[[\]:*{}<>]/.test(p)).slice(0, 12);
      return (await Promise.all(asked.map((p) => visit(new URL(p, site)).then((r) => (r.status === 404 || r.status === 410 ? [p] : []), () => [])))).flat();
    },
    copies: createCopies(),
    folders: foldersOf,
    shipping: pages.shipping ?? createShipping(),
    sessions: pages.sessions ?? createSessions(),
    changes,
    proveFacts: (product, runner, o) => proveFacts(proving, runner, product, o),
    async observe(product, who, o = {}) {
      await activity.observe(product, await pageOf(product), who, await truth.architecture(product), o);
    },
    async baseline(product) {
      await activity.baseline(product, await pageOf(product), await truth.architecture(product));
    },
    checks,
    async shipped(product) {
      const published = (await assetsOf(product)).find((a) => a.kind === "changelog" && a.published)?.published?.on ?? null;
      return unannouncedDetail(await truth.repoOf(product), published);
    },
    async openings(product) {
      const offer = await truth.offer(product);
      const copy = await assetsOf(product);
      const said = [offer.primaryPromise, offer.offer, ...offer.pillars, ...offer.gtms.flatMap((g) => [g.promise, g.offer]), ...copy.flatMap((a) => [`${a.title}\n${a.body}`, `${a.shown.title}\n${a.shown.body}`])];
      const since = Date.now() - 30 * 86_400_000;
      const pinned = new Map<number, string[]>();
      for (const [card, ids] of await truth.evidence(product)) for (const id of ids) pinned.set(id, [...(pinned.get(id) ?? []), card]);
      const asks = (await signal.signals({ product }))
        .filter((x) => x.status !== "dismissed" && (FROM_PEOPLE.has(x.kind) || x.entityId !== null) && atMs(x.createdAt) >= since)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 40)
        .map((x) => ({ id: x.id, quote: (x.evidence.trim() || x.title).slice(0, 400), source: x.sourceName, url: x.sourceUrl, on: x.createdAt.slice(0, 10), cards: pinned.get(x.id) ?? [] }));
      const work = await recentWork(await truth.repoOf(product));
      return {
        unsaid: unsaidFacts(offer.claims, said),
        asks,
        loose: looseNotes(await truth.architecture(product)),
        work: work.commits.map((c) => ({ sha: c.sha, subject: c.subject, on: c.at.slice(0, 10), files: c.more ? [...c.files, `…and ${c.more} more`] : c.files })),
        problem: work.problem,
      };
    },
    async checksNow(product) {
      await Promise.all([links.settle((await truth.architecture(product)).nodes.flatMap((n) => (n.url ? [n.url] : []))), previews.settle(await pageProofs(product))]);
      return checks(product);
    },
    async started(product) {
      const [offer, board] = await Promise.all([truth.offer(product), truth.architecture(product)]);
      await Promise.all([links.settle(board.nodes.flatMap((n) => (n.url ? [n.url] : []))), previews.settle(await pageProofs(product))]);
      const [c, bs, thought] = await Promise.all([checks(product), branchesFor(product), readProduct(product)]);
      const branches = bs.map((b) => ({ main: b.main, name: b.name, card: b.finding?.card ?? null, prediction: b.prediction }));
      return judgeStart(startInputOf({ offer, board, branches, checks: c.checks, becoming: thought, files: startFiles(await truth.repoOf(product)) }));
    },
    async offerNow(product) {
      await previews.settle(await pageProofs(product));
      return truth.offer(product);
    },
    async keepRun(product, run) {
      const mine = (await runChanges(product, run)).filter((h) => !h.settled);
      if (!mine.length) throw new GtmError("Nothing in that run is waiting to be kept.", 404, "no_change");
      for (const h of mine) await truth.keep(product, h.at);
      const agent = (await activity.runs(product, await truth.histories(product), 40)).find((r) => r.id === run)?.agent ?? "an agent";
      await activity.record(product, { page: await pageOf(product), who: "you", kind: "keep", said: `Kept ${mine.length === 1 ? "a change" : `${mine.length} changes`} from ${agent}`, run });
    },
    async undoRun(product, run) {
      // History is newest first: the run's oldest change is the last of its entries. Undoing it takes every later change with it.
      // A run that forked part way through is undone on every GTM it changed; the open one stays open.
      const mine = await runChanges(product, run);
      if (!mine.length) throw new GtmError("That run's changes can't be undone any more.", 404, "no_change");
      const open = await pageOf(product);
      for (const page of new Set(mine.map((h) => h.page ?? open))) {
        const oldest = mine.filter((h) => (h.page ?? open) === page).at(-1);
        if (!oldest) continue;
        if (page === open) await truth.undo(product, oldest.at);
        else await truth.undoOn(product, page, oldest.at);
      }
      await activity.observe(product, open, "you", await truth.architecture(product), { lead: "Undid a run", run });
    },
    trusted: async (product) => (await activity.setting(product, "trust")) === "on",
    async setTrusted(product, on) {
      await activity.setSetting(product, "trust", on ? "on" : null);
      await activity.record(product, { page: await pageOf(product), who: "you", kind: "keep", said: on ? "Turned on: keep agents' board changes as they land" : "Turned off: agents' board changes wait for you again" });
    },
    async restoreCheckpoint(product, which, by, o = {}) {
      const c = await activity.checkpoint(product, which);
      if (c.page !== (await pageOf(product))) throw new GtmError(`“${c.name}” is a checkpoint of another GTM. Open that one first.`, 409, "other_page");
      if (by === "you") await truth.saveProduction(product, c.board);
      else await truth.applyByAgent(product, c.board, by, `Went back to the checkpoint “${c.name}”`, { run: o.run ?? undefined });
      await activity.observe(product, c.page, by, await truth.architecture(product), { lead: `Went back to “${c.name}”`, run: o.run ?? null });
      return truth.architecture(product);
    },
    truth,
    previews,
    shots,
    requests,
    readings,
    outcomes,
    communities,
    pausedCommunities,
    async resumeCommunity(product, community) {
      const paused = (await pausedCommunities(product)).find((p) => p.community === community || p.label === community);
      if (!paused) throw new GtmError(`${community} isn't paused.`, 404, "not_paused");
      await communities.resume(product, paused.community, "you");
      await activity.record(product, { page: await pageOf(product), who: "you", kind: "copy", said: `Resumed first touches in ${paused.label}` });
    },
    connectors,
    budget: createBudget(db),
    checkOutcome: checkOne,
    recordOutcome: recordOne,
    vouch: (product, answers) => vouch(said, product, answers, async (r, by) => {
      const o = await recordOne({ product, ref: r.ref, kind: r.kind, value: r.value, currency: r.currency ?? null, observedAt: r.on, source: r.source, sourceRef: r.source_ref ?? null, key: r.key ?? null, event: r.event ?? null, createdBy: by });
      if (r.person) await outcomes.tie(o.outcome.id, r.person);
      return o.outcome;
    }),
    async said(product, sentence, choice = {}) {
      const today = localDay();
      const rels = await relationshipsFor(product, today);
      // Copy that went out, the latest first: the choices when the sentence names none and nothing went to them.
      const sentOn = (a: Asset) => [a.delivered?.on ?? "", ...a.items.map((i) => i.delivered?.on ?? "")].sort().at(-1) ?? "";
      const out = (await assetsOf(product)).filter((a) => sentOn(a)).sort((a, b) => sentOn(b).localeCompare(sentOn(a)));
      const people = rels.map((r) => ({ id: r.entity.id, name: r.entity.name, email: r.entity.email, last: r.thread.filter((t) => t.side === "sent").at(-1)?.ref.asset ?? null }));
      const read = readSaid(sentence, { people, copy: out.map((a) => ({ id: a.id, title: a.title })), refs: (await assetsOf(product)).map((a) => a.id), today, now: new Date().toISOString() }, choice);
      if (!read.ok) return { ask: read.ask };
      const r = await recordOne({ product, ref: read.ref, kind: read.kind === "no" ? "reply" : read.kind, value: read.value, currency: read.currency, observedAt: read.on, source: "you", sourceRef: null, event: read.kind === "no" ? "no" : null, createdBy: "you" });
      await outcomes.tie(r.outcome.id, read.who.id);
      return { recorded: { outcome: r.outcome, kind: read.kind, who: { id: read.who.id, name: read.who.name } } };
    },
    relationships: (product, today) => relationshipsFor(product, today),
    asks: (product) => asksOf(product),
    async buildAsk(product, theme, runner) {
      const key = themeKey(theme);
      const t = (await asksOf(product)).find((x) => x.theme === key);
      if (!t) throw new GtmError(`Nobody asked for "${theme}" yet.`, 404, "unknown_ask");
      if (t.change && (t.change.status === "running" || t.change.status === "waiting")) return changes.get(t.change.id);
      // Said before anything is filed: no stray proposal when nothing could build it.
      if (!runner) throw new GtmError("Changing the product needs Claude Code on this computer.", 409, "no_runner");
      const made = await changes.propose(product, { ...buildOf(t), by: "you" });
      return changes.start(made.id, runner);
    },
    draftShipped: (product, change) => draftShipped(product, change),
    settleShipped: (product, theme, yes) => settleShipped(product, theme, yes),
    branches: (product, today) => branchesFor(product, today),
    mergeBranch: async (product, id, why, parts) => {
      const b = (await branchesFor(product)).find((x) => x.id === id);
      if (!b) throw new GtmError(`No branch "${id}".`, 404, "no_page");
      if (b.main || b.merged) throw new GtmError(b.main ? "Main can't be merged into itself." : `“${b.name}” is already merged.`, 422, "not_mergeable");
      await truth.mergePage(product, id, localDay(), why, parts);
      return branchesFor(product);
    },
    async results(product, o = {}) {
      const all = await outcomes.list(product, o);
      return { outcomes: all, byAsset: totalsByAsset(all), bet: o.ref ? null : await betCount(product) };
    },
    board,
    assets,
    signal,
    canvas,
    events,
    logRun,
    runs: runsNow,

    waiting,

    async confirmClaim(product, claimId) {
      const c = await truth.confirmClaim(product, claimId);
      await canvas.resolve(`claim:${product}:${claimId}`);
      await activity.record(product, { page: await pageOf(product), who: "you", kind: "fact", said: `${c.kind === "decision" ? "Locked" : "Confirmed"} ${quoted(c.text)}` });
    },

    async dropClaim(product, claimId) {
      const was = (await truth.offer(product)).claims.find((c) => c.id === claimId)?.text;
      await truth.dropClaim(product, claimId);
      await activity.record(product, { page: await pageOf(product), who: "you", kind: "fact", said: `Dropped ${was ? quoted(was) : claimId}` });
    },

    async moveProof(product, claimId, to) {
      const c = await truth.moveProof(product, claimId, to);
      if (c.status === "verified") await canvas.resolve(`claim:${product}:${c.id}`);
      return c;
    },

    subjects: (product) => subjects(product),
    work,
    becoming,

    async workspace(product) {
      const architecture = await truth.architecture(product);
      const urls = new Set(architecture.nodes.flatMap((n) => (n.url ? [n.url] : [])));
      const { pages: listed, page } = await truth.pages(product);
      const latest = await readings.latest(product);
      const offer = await truth.offer(product);
      // The open GTM's bet counts itself when its primary number is a tool's reading, or results by ref.
      const counted = primaryOf(offer.bet?.primary, Object.values(latest).flat());
      const byRef = await betCount(product, offer.bet);
      // What Tract would count the bet by, and from where, until the person accepts or changes it.
      const countProposal = offer.bet && !counted ? await proposalFor(product, offer.bet, { wait: true }) : null;
      const pages = listed.map((p) => (p.id === page && p.bet && (counted || byRef) ? { ...p, bet: { ...p.bet, n: counted?.value ?? byRef?.n ?? p.bet.n, tally: counted ? p.bet.tally : (byRef?.tally.map(({ on, n }) => ({ on, n })) ?? p.bet.tally) } } : p));
      const copy = await assetsOf(product);
      const allOutcomes = await outcomes.list(product);
      const totals = totalsByAsset(allOutcomes);
      const previewsOf: SurfacePreview[] = [];
      for (const u of urls) {
        const p = await previews.get(u);
        if (p) previewsOf.push(p);
      }
      const recent = await outcomes.pulls(product);
      const last = recent[0];
      const repo = await truth.repoOf(product);
      const history = await truth.history(product);
      return {
        product,
        pages,
        page,
        file: basename(await truth.fileOf(product)),
        architecture,
        subjects: await subjects(product, architecture),
        history,
        evidence: Object.fromEntries(await truth.evidence(product)),
        lists: await listsOf(product),
        previews: previewsOf,
        requests: await requests.list(product),
        presence: await requests.presence(product),
        readings: latest,
        runner: null,
        briefs: await board.briefs(product),
        assets: copy,
        results: Object.fromEntries(
          Object.entries(totals).map(([id, t]) => {
            const a = copy.find((x) => x.id === id);
            return [id, { totals: t, line: totalsLine(t, a?.delivered?.on ?? a?.published?.on ?? null) }];
          }),
        ),
        betCount: byRef,
        countProposal,
        recentResults: allOutcomes.filter((o) => Date.now() - atMs(o.createdAt) < 30 * 86_400_000).slice(-500),
        pulls: { last: last ? { at: last.at, ok: last.ok, recorded: last.recorded, note: last.note, missing: last.missing, costUsd: last.costUsd } : null, spent: spentInDay(recent, Date.now()), ceiling: PULL_CEILING_USD },
        // Commits since the changelog was last published: what you shipped that nobody's heard about.
        unshipped: await unannounced(repo, copy.find((a) => a.kind === "changelog" && a.published)?.published?.on ?? null),
        said: await saidOf(product),
        threads: await threadsOf(product, copy),
        bet: offer.bet,
        commitCheck: hookInstalled(repo),
        waiting: await waiting(product),
        activity: await activity.list(product, { limit: 80 }),
        runs: await activity.runs(product, await truth.histories(product)),
        checks: await checks(product),
        checkpoints: (await activity.checkpoints(product)).filter((c) => c.page === page),
        trusted: (await activity.setting(product, "trust")) === "on",
        // How often each card changed today (since local midnight; Tract runs on the person's machine):
        // the cards that keep changing are the ones under-specified.
        heat: await activity.heat(product, new Date(new Date().setHours(0, 0, 0, 0)).toISOString()),
      };
    },

    lists: (product, now) => listsOf(product, now),
    async listRows(product, card) {
      const ids = new Set((await truth.evidence(product)).get(card) ?? []);
      return (await signal.signals({ product }))
        .filter((s) => ids.has(s.id))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((s): ListRow => ({ id: s.id, title: s.title, source: s.sourceName, url: s.sourceUrl, strength: s.strength, at: s.createdAt, dropped: s.status === "dismissed" }));
    },
    async setJob(product, card, job) {
      const n = allCards((await truth.architecture(product)).nodes, await truth.boards(product)).find((x) => x.id === card);
      if (!n) throw new GtmError(`No card "${card}" on the board.`, 404, "no_card");
      if (job?.on && !n.find?.trim()) throw new GtmError("Say what belongs on the list first, so Claude knows what to look for.", 400, "no_rule");
      await activity.setSetting(product, jobKey(card), job ? JSON.stringify(job) : null);
    },
    async fillRequest(product, card) {
      // The open board's card, else a card on another GTM (a branch's own card fills while main is open).
      const n = (await truth.architecture(product)).nodes.find((x) => x.id === card) ?? Object.values(await truth.boards(product)).flatMap((b) => b.nodes).find((x) => x.id === card);
      if (!n) throw new GtmError(`No card "${card}" on the board.`, 404, "no_card");
      const have = (await listsOf(product))[card]?.total ?? (await truth.evidence(product)).get(card)?.length ?? 0;
      const going = (await requests.list(product)).find((r) => (r.status === "open" || r.status === "running") && r.instruction.startsWith(fillPrefix(card)));
      return going ?? requests.file(product, [card], fillInstruction(n, have), `Fill “${n.label}”`);
    },
    things: (product) => thingsOf(product),
    async setThingsLayout(product, moves) {
      const now = { ...(await layoutOf(product)), ...moves };
      await activity.setSetting(product, THINGS_LAYOUT, JSON.stringify(now));
      return now;
    },

    portfolio: async (today = localDay()) => (await homeOf(today)).products,
    home: (today = localDay()) => homeOf(today),

    async state(o = {}) {
      const list = await truth.list();
      const entries = await rows.all(list, localDay());
      const products: ProductSummary[] = list.map((p) => ({ id: p.id, name: p.name, dir: p.dir, ...(entries.get(p.id)?.summary ?? { truthVersion: "", open: 0, claims: { verified: 0, stale: 0, removed: 0, unverified: 0 }, waiting: 0 }) }));
      // Lean: the menu only. Every find and person across every product stays on the server.
      if (o.lean) return { products, signals: [], entities: [], alerts: [], proposals: [], runs: [], channels: channelInfo() };
      return {
        products,
        signals: await signal.signals(),
        entities: await signal.entities(),
        alerts: await canvas.alerts(),
        proposals: (await truth.proposals()).filter((p) => p.status === "open"),
        runs: await runsNow(),
        channels: channelInfo(),
      };
    },
    async portfolioRow(product, today = localDay()) {
      const p = (await truth.list()).find((x) => x.id === product);
      if (!p) throw new GtmError(`No product "${product}".`, 404, "unknown_product");
      const e = await rows.one(p, today);
      return { row: e.row, source: e.source, summary: { id: p.id, name: p.name, dir: p.dir, ...e.summary } };
    },
    // Steps of traces still being written land before the store closes.
    close: async () => {
      await traces.flush();
      await db.close();
    },
  };
};
