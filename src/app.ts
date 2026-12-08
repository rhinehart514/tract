// The composition root. It builds the three contexts, gives each only the ports
// it needs, wires domain events between them, and exposes the use cases that
// span contexts plus the read models the app and agents look at.
//
//   Product Truth ──CodeClaimChanged──────────▶ Strategy Canvas (alert; copy using it blocked)
//   Product Truth ──ClaimRevised──────────────▶ Strategy Canvas (that fact's alert resolved)
//   Live Signal ───SignalsDismissed───────────▶ Product Truth (rule proposal)
//   Copy delivered (a reply sent) ─────────────▶ Live Signal (the finds it answers, answered)

import { frameOf, priceTrouble, resolveCards, wiresOf, type Arm } from "./core/cards.ts";
import type { StripePrice } from "./core/stripe.ts";
import { pinnedOf } from "./core/boardops.ts";
import { proposalChanges, ripples, type NamedValueChange, type Ripple } from "./core/ripple.ts";
import { createPrices, type Prices } from "./signal/prices.ts";
import { countingFor, racesOf } from "./core/race.ts";
import { cadenceOf, compareChannels, keepCallOf, keepItem, LATER_DAYS, DAY_MS, linksIn, liveSince, newestLive, scoreboardOf, weekLine, type ChannelComparison, type Scoreboard } from "./core/live.ts";
import { callDay, compareCustomers, compareWideChannels, copyIn, customerFrames, cutCallOf, cutItem, freeId, siteOf as siteInCopy, slug, type Customer, type WideFrame, type WideView } from "./core/wide.ts";
import { bringBack, cutFrame, doubleDown, goWide, type WideBy, type WideResult } from "./truth/wide.ts";
import type { Subject } from "./core/types.ts";
import type { PageLoad } from "./core/count.ts";
import { createLive, type LiveStore } from "./canvas/live.ts";
import { forkCards, keepArm, undoRaceStep, type ForkInput, type ForkResult } from "./truth/races.ts";
import { dryRun, forkFrame, shipFrame, undoShip } from "./truth/ship.ts";
import { readDoc } from "./truth/files.ts";
import { undoRefusal } from "./truth/architecture.ts";
import type { PersonBy } from "./truth/yeses.ts";
import type { FrameFork, ShipDiff, ShipHow, ShipInput, ShipResult } from "./core/ship.ts";
import type { FlagInput } from "./core/flagchecks.ts";
import type { FrameValue } from "./core/types.ts";
import { createBoardHistory } from "./truth/history.ts";
import { createRunReviews, createViews, type BoardViews, type RunReview } from "./canvas/view.ts";
import { basename } from "node:path";
import { checkpointsOf, checkpointWords, chanceShort, nextCheckpoint, paceInput, paceOf, paceWords, perWeek, primaryOf } from "./core/bet.ts";
import { bindingOf, kindsOf, boundWords, countBet, countsItself, countsProducts, proposeBinding, type BoundCount, type CountProposal } from "./core/binding.ts";
import { codeTools, codeToolsNow } from "./truth/codetools.ts";
import { coherence } from "./canvas/coherence.ts";
import { localDay } from "./core/dates.ts";
import { daysLeftOf, progressOf, findDecisions, groupDecisions, rankDecisions, rankItems, reconfirmDue, reconfirmItem, type Decision, type DecisionSource } from "./core/decide.ts";
import { createAgentRequests, type AgentRequests } from "./canvas/requests.ts";
import { createBoard, type Board } from "./canvas/board.ts";
import { channelInfo, outgoing, TOO_LONG_FOR } from "./core/channels.ts";
import { checkCopy, knownOf, type Verdict } from "./core/checks.ts";
import { audienceOf } from "./core/rulecheck.ts";
import { ASSET_CHANNEL, ASSET_KIND_LABEL, CLAIM_KIND_WORD, isDraftNote, MAIN_PAGE, type AgentRequest, type Asset, type AssetItem, type AssetKind, type Claim, type GateItem, type Quote, type CLAIM_STATUSES, type PortfolioRow, type Workspace, type ProductSummary, type Proposal, type State, type SubjectView, type SurfacePreview } from "./core/types.ts";
import { domainOf } from "./core/subjects.ts";
import { GtmError } from "./shared/errors.ts";
import { eventBus, type EventBus } from "./shared/events.ts";
import type { WorkspaceStore } from "./core/store.ts";
import { createRows, type RowEntry } from "./home.ts";
import { backfillSignalEvidence, createLiveSignal, type LiveSignal } from "./signal/index.ts";
import { createConnectors, discoverWithClaude, type Connectors, type Discover } from "./signal/connectors.ts";
import { createEvidence } from "./signal/evidence.ts";
import { createPreviews, pageExcerpt, type FetchHtml, type Previews } from "./signal/previews.ts";
import { createShots, type Shoot, type Shots } from "./signal/shots.ts";
import { claimSentences, pageChanges, type ThingRival, type Things, type ThingShot } from "./core/things.ts";
import { createReadings, type Readings } from "./signal/readings.ts";
import { createOutcomes, type OutcomeInput, type Outcomes } from "./signal/outcomes.ts";
import type { EntityInput } from "./signal/entities.ts";
import { answeredAsks, askedAssetId, countsOf, peopleLine, relationshipsOf, type Relationship, type Shipped } from "./core/relationships.ts";
import { atMs, countWords, fromAgents, ORIGIN_WORDS, originOf, PULL_CEILING_USD, shortLine, spentInDay, totalsByAsset, totalsLine, totalsOf, type BetCount, type Outcome, type Totals } from "./core/outcomes.ts";
import { SAVED_IN_GMAIL, type AgentRunner } from "./canvas/runner.ts";
import { createCodeChanges, type CodeChanges } from "./canvas/changes.ts";
import { proveFacts, type ProveResult } from "./canvas/proving.ts";
import { checkOffer } from "./truth/check.ts";
import { parseAnchor, readAnchor } from "./truth/anchors.ts";
import { approveAsset, approveTemplate, decideSuggestion, deleteAsset, DELIVERED, deliverAsset, itemValues, listAssets, publishAsPullRequest, publishAsset, saveAsset, settlePullRequests, suggestAsset, type ItemInput } from "./truth/assets.ts";
import { freshWorktree, lookWithGh, pullRequestReady, pushAndOpen, runCommand, watchPullRequests, type GhRun, type PullRequestLook } from "./truth/pullrequest.ts";
import { linesOf, namedValues } from "./core/offers.ts";
import { createProductTruth, type ProductTruth } from "./truth/index.ts";
import { recentWork, unannounced, unannouncedDetail, type ShippedDetail } from "./truth/shipped.ts";
import { FROM_PEOPLE, looseNotes, unsaidFacts, type Openings } from "./core/think.ts";
import { findLost } from "./truth/lost.ts";
import { hookInstalled, hooksDir } from "./truth/start.ts";
import { citedIds, claimsUsed, quoted, renderCitations, writtenOnly } from "./core/claimtext.ts";
import { INDEX, placesNamed } from "./core/distribution.ts";
import { isWebUrl } from "./core/ref.ts";
// Every channel's length and count limits, by check id.
const LIMIT_IDS = new Set(Object.values(INDEX).flatMap((r) => r.limits.map((l) => l.id)));
import { ClaimChange } from "./truth/index.ts";
import { createActivity, type Activity } from "./canvas/activity.ts";
import { createBudget, type Budget } from "./canvas/budget.ts";
import { createLinkCheck, runChecks } from "./canvas/gtmchecks.ts";
import { createFlags, type Flags } from "./canvas/flags.ts";
import { createCountChecks, siteFromRepo, type CountChecks } from "./canvas/count.ts";
import { createFirstRuns, type FirstRuns } from "./canvas/firstpost.ts";
import { betFromFirst, firstVisitOf, FIRST_IDS, nounOfFrame, type FirstRunView } from "./core/firstpost.ts";
import type { ArchNode, Architecture, Check, GtmChecks, Offer } from "./core/types.ts";

export interface Gtm {
  truth: ProductTruth;
  signal: LiveSignal;
  events: EventBus;
  previews: Previews;
  // Pictures of pages, taken when a snapshot is (when this machine has a browser for it).
  shots: Shots;
  requests: AgentRequests;
  readings: Readings;
  // What the person's Stripe last said about each price a fact rests on.
  prices: Prices;
  outcomes: Outcomes;
  connectors: Connectors;
  // One daily budget for agent work across every product (src/canvas/budget.ts).
  budget: Budget;
  board: Board;
  assets: Assets;
  // Changes to the product's own code, prepared as pull requests (src/canvas/changes.ts).
  changes: CodeChanges;
  // Can this product count? Its code and live page, checked with a test ref (src/canvas/count.ts).
  count: CountChecks;
  // The first run: five drafts for one channel, seeded once on a new board (src/canvas/firstpost.ts).
  firstRuns: FirstRuns;
  // Re-proves facts only docs back against the code (src/canvas/proving.ts).
  proveFacts(product: string, runner: AgentRunner | null, o?: { force?: boolean; now?: number }): Promise<ProveResult>;

  // Where people data lives (Postgres): the app's live feed listens to it.
  store: WorkspaceStore;

  // A result that came back by ref: tied to the copy the ref names, kept once per tool and its id.
  // `who`: the person or company a tool said it was (a Stripe customer's email), matched to an entity
  // here and tied to the result in Postgres; the result itself never carries it.
  recordOutcome(o: Omit<OutcomeInput, "asset">, who?: EntityInput): Promise<{ outcome: Outcome; duplicate: boolean; entity: number | null }>;
  // Where each person or company stands with a product, derived from signals, copy that went to them
  // and results tied to them (core/relationships.ts). People data: for this machine only.
  relationships(product: string, today?: string): Promise<Relationship[]>;
  // A person says a result isn't real (forged or a mistake): it stops counting toward copy, the bet and
  // races, and `real` takes that back. The person's alone: no MCP tool reaches it.
  notReal(product: string, id: number, by?: PersonBy): Promise<Outcome>;
  real(product: string, id: number, by?: PersonBy): Promise<Outcome>;
  // What came back for a product: every outcome, totals per copy, and the bet's count from them.
  results(product: string, o?: { ref?: string }): Promise<{ outcomes: Outcome[]; byAsset: Record<string, Totals>; bet: (BetCount & { says: string }) | null }>;

  activity: Activity;
  // Flags a check someone ran, or an agent's judgment, pinned to cards (src/canvas/flags.ts).
  flags: Flags;

  // The board as it is now, compared with the last one seen: what changed goes in the feed.
  observe(product: string, who: string, o?: { run?: string | null; lead?: string }): Promise<void>;
  // Remember the board as it is before a write, the first time Tract sees this GTM.
  baseline(product: string): Promise<void>;
  // The GTM's checks with what's known about links now; checksNow waits for the links first.
  checks(product: string): Promise<GtmChecks>;
  // What shipped since the changelog last went out, each commit with a short body and the files it touched.
  shipped(product: string): Promise<{ commits: ShippedDetail[]; problem: string | null }>;
  checksNow(product: string): Promise<GtmChecks>;
  // What Claude judges openings, conflicts and drift from (get_openings, tract context): facts nothing
  // public says yet, what people asked in the last 30 days, the person's notes nothing has answered,
  // and the last 14 days of commits. `problem`: git couldn't be read.
  openings(product: string): Promise<Openings & { problem: string | null }>;
  // Read the pages the product's facts rest on (each at most once per cache window), then the offer.
  offerNow(product: string): Promise<Offer>;
  // Keep or undo every change in one agent run.
  // `by`: where the person said yes (src/truth/yeses.ts).
  keepRun(product: string, run: string, by?: PersonBy): Promise<void>;
  undoRun(product: string, run: string): Promise<void>;
  // The person's switch: Claude's board changes are kept as they land. Off unless they turn it on.
  trusted(product: string): Promise<boolean>;
  setTrusted(product: string, on: boolean): Promise<void>;

  // Human use cases that cross contexts.
  confirmClaim(product: string, claimId: string, by?: PersonBy): Promise<void>;
  // What changing named values would do to every piece of copy that names them (core/ripple.ts).
  ripples(product: string, changes: NamedValueChange[]): Promise<Ripple[]>;
  // Take a fact out of the .tract file, and any alert about it with it.
  dropClaim(product: string, claimId: string): Promise<void>;

  // `lean`: the menu only, with no finds or people (what the app reads).
  state(o?: { lean?: boolean }): Promise<State>;
  // One product's row, its decisions and its menu line: what the app reads again when only that
  // product changed.
  portfolioRow(product: string, today?: string): Promise<{ row: PortfolioRow | null; source: DecisionSource | null; summary: ProductSummary }>;
  // What waits on the person for one product, most pressing first. Nothing else asks for a click.
  waiting(product: string, today?: string): Promise<GateItem[]>;
  // Everything the app needs for one product.
  workspace(product: string): Promise<Workspace>;
  // The product's real things: its pages with proof under each sentence that states a fact, its
  // rivals' pages and what changed on them, and where you put each on the canvas.
  things(product: string): Promise<Things>;
  // The product's subjects, each with what references it and the company record it matches by domain.
  subjects(product: string): Promise<SubjectView[]>;
  // Every product as the weekly review sees it: its bet, its test, its number, what's due.
  portfolio(today?: string): Promise<PortfolioRow[]>;
  // What to decide first across every product, ranked (core/decide.ts): each product's waiting
  // items in one list, with the portfolio rows, read once.
  home(today?: string): Promise<Home>;
  close(): Promise<void>;
  // Races on the board (src/truth/races.ts): fork a group into arms; keeping an arm, and undoing a
  // person's fork or keep, are the person's alone.
  races: {
    fork(product: string, o: ForkInput): Promise<ForkResult>;
    keep(product: string, race: string, arm: Arm, o?: { out?: boolean; by?: PersonBy }): Promise<{ step: string; said: string }>;
    undo(product: string, step: string): Promise<{ said: string }>;
  };
  // When copy went live (core/live.ts, src/canvas/live.ts): "It's live" and its undo are the person's alone;
  // a frame shipped as a pull request goes live when it merges. `since`: each live copy's start, by id.
  live: LiveStore & {
    since(product: string): Promise<Record<string, string>>;
    // The newest live time among a product's copy: the first 48 hours after it are read every hour.
    newest(product: string): Promise<number | null>;
    // Which post or channel brought sign-ups (or the bet's own kind), by ref.
    channels(product: string): Promise<ChannelComparison>;
  };
  // A frame forked with one value changed, and shipped through a diff (src/truth/ship.ts). The person's
  // alone: no MCP tool reaches these (docs/adr/0001).
  frames: {
    fork(product: string, frame: string, o: { base: string; value?: { id: FrameValue; to: string } | null }): Promise<FrameFork>;
    diff(product: string, frame: string, seen: string | null): Promise<ShipDiff>;
    // `run`: how git and gh run (tests pass a fake; the app never does).
    ship(product: string, frame: string, o: { base: string; how: ShipHow; holds: string[]; run?: GhRun; by?: PersonBy }): Promise<ShipResult>;
    undo(product: string, step: string): Promise<{ said: string }>;
  };
  // Going wide (core/wide.ts, src/truth/wide.ts): one angle for every kind of customer, on several channels at
  // once. An agent only drafts (draft_for_customers: suggestions in its run); cutting a kind of customer,
  // doubling down on the leader, and the day the call comes are the person's alone (docs/adr/0001).
  wide: {
    draft(product: string, ask: WideAsk, o: WideBy): Promise<WideResult>;
    // Each kind of customer and each channel side by side, and the day the call comes; null with none.
    view(product: string): Promise<WideView | null>;
    // The call on home, answered: cut the weakest, draft the next ten for the leader, or both. Each is a yes.
    answer(product: string, o: { cut?: string; winner?: string; by?: PersonBy }): Promise<{ said: string; steps: string[] }>;
    bringBack(product: string, frame: string, o?: { by?: PersonBy }): Promise<{ said: string }>;
    undo(product: string, step: string): Promise<{ said: string }>;
    // The day the call comes (null: a week after the frames went live), and "Not yet" (a week from today).
    setDay(product: string, day: string | null): Promise<void>;
    later(product: string): Promise<string>;
  };
  // What the person is looking at in the app, and one run's review (src/canvas/view.ts).
  views: BoardViews;
  reviewRun(product: string, run: string): Promise<RunReview | null>;
}

// The home: what to decide first, every product's row, progress on the bet, the scoreboard (revenue traced to
// links this month, per hour of approving), and each product that went wide, its kinds of customer and
// channels side by side.
export interface Home {
  products: PortfolioRow[];
  decisions: Decision[];
  progress: { n: number; of: number; says: string };
  scoreboard: Scoreboard;
  wide: { product: string; name: string; view: WideView }[];
}

// One angle for several kinds of customer: each is a subject already there (by id) or a new one by name.
export interface WideAsk {
  angle: string;
  customers: { subject?: string; name: string; asks: string }[];
  frames: WideFrame[];
  // The link the copy carries; the one most of the product's copy already links to when left out.
  site?: string | null;
  drafts?: Record<string, { title: string; body: string }>;
}

// Every word that goes out, in the .tract file. Agents only suggest; a person approves,
// then publishes it into the repo or sends it themselves.
export interface Assets {
  list(product: string): Promise<Asset[]>;
  // Checked against the offer of the GTM it's for (`gtm`), with its named values filled in. A template
  // is checked as its first item reads; `item` checks one item.
  verdict(product: string, a: Pick<Asset, "kind" | "title" | "body"> & { id?: string; to?: string | null; replies?: number[]; card?: string | null; gtm?: string | null; items?: Pick<AssetItem, "key" | "to" | "with">[] }, item?: string): Promise<Verdict>;
  save(product: string, id: string, patch: { kind?: AssetKind; card?: string | null; title?: string; body?: string; file?: string | null; to?: string | null; items?: ItemInput[] | null }): Promise<Asset>;
  // `run`: the agent run it came from, kept with the suggestion.
  suggest(product: string, id: string, s: { kind?: AssetKind; card?: string | null; file?: string | null; to?: string | null; replies?: number[]; items?: ItemInput[]; title: string; body: string; why: string; by: string; run?: string }): Promise<Asset>;
  decide(product: string, id: string, accept: boolean): Promise<Asset>;
  // `expect`: the hash of the words the person read; `reads`: of the words as they read, values filled
  // in. `override`: their reason to approve past a limit.
  approve(product: string, id: string, expect: string, override?: string, reads?: string, by?: PersonBy): Promise<Asset>;
  // Human-only: a template approved once, after its sample and what it touches were shown. Every item
  // is checked; any that fails comes back on its own.
  approveTemplate(product: string, id: string, seen: { hash: string; sample: string[]; touches: string }, by?: PersonBy): Promise<{ asset: Asset; approved: string[]; held: { key: string; why: string[] }[] }>;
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
export const GMAIL_ASKED = "Put it in Gmail drafts";


// `pages`: how pages are fetched and how long a reading counts (tests use a local server).
// `pages.shoot`: how a page's picture is taken (the app passes Playwright's; without it, pages show
// their link preview).
// `gh`: how git and gh run for pull requests (tests pass one that records what it was asked).
// `pullRequests`: how a pull request's state is read (gh pr view).
export const createGtm = async (db: WorkspaceStore, discover: Discover = discoverWithClaude(), pages: { fetchHtml?: FetchHtml; freshMs?: number; timeoutMs?: number; shoot?: Shoot | null; pullRequests?: PullRequestLook; gh?: GhRun; loadPage?: (url: string) => Promise<PageLoad> } = {}): Promise<Gtm> => {
  const events = eventBus(db);
  // The board's undo history (Postgres): a race step an agent takes lands in it like any agent change.
  const boardHistory = createBoardHistory(db);
  const evidence = createEvidence(db);
  const shots = createShots(db, pages.shoot ?? null);
  const previews = createPreviews(db, evidence, pages.fetchHtml, { ...pages, shots });
  // Proof on a page is checked against its latest snapshot. Reading a fact asks for a fresh one in
  // the background; a page that didn't answer keeps its last snapshot and says so.
  const prices = createPrices(db);
  const truth = createProductTruth(db, events, {
    evidence: async (id) => (await evidence.find(id)) !== null,
    // A Stripe price is checked against what the person's own Stripe last returned (src/signal/prices.ts).
    stripe: (product, price) => prices.read(product, price),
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
  const liveStore = createLive(db);
  const connectors = createConnectors(db, discover);
  const board = createBoard((p) => truth.fileOf(p));
  const activity = createActivity(db);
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
    factProblems: async (dir) => checkOffer(await truth.inspect(dir)).flatMap((f) => (f.level === "fail" ? [f.what] : [])),
  });
  // The product's live address: a fact proved by its URL, else a link its copy carries, else what the repo
  // names (package.json's homepage, the README's first site link).
  const siteOf = async (product: string): Promise<string | null> => {
    const offer = await truth.offer(product);
    const proved = offer.claims.flatMap((c) => (c.anchor?.kind === "url" ? [c.anchor.url] : []))[0];
    if (proved) return proved;
    const linked = (await assetsOf(product)).flatMap((a) => linksIn(`${a.title}\n${a.body}`)).find((u) => !/stripe\.com|github\.com|x\.com|twitter\.com|bsky\.app/.test(u));
    return linked ?? siteFromRepo(await truth.repoOf(product));
  };
  const countChecks = createCountChecks(db, changes, { repoOf: (p) => truth.repoOf(p), siteOf: (p) => siteOf(p), ...(pages.loadPage ? { load: pages.loadPage } : {}), said: (p, line) => activity.record(p, { who: "Tract", kind: "advice", said: line }).then(() => undefined) });
  const firstRuns = createFirstRuns(db, {
    repoOf: (p) => truth.repoOf(p),
    offer: async (p) => {
      const o = await truth.offer(p);
      return { name: o.name, promise: o.primaryPromise, bet: o.bet };
    },
    siteOf: (p) => siteOf(p),
    assets: (p) => assetsOf(p),
    save: (p, id, patch) => assets.save(p, id, patch),
    architecture: (p) => truth.architecture(p),
    rev: (p) => truth.rev(p),
    applyOps: (p, b) => truth.applyOps(p, b),
  });
  // The first run is on until the first result comes back: no bet is asked for before it (go-wide 7).
  const firstPending = async (product: string): Promise<boolean> => (await firstRuns.get(product)) !== null && !(await outcomes.list(product)).some((o) => o.asset && !o.removedAt && o.value > 0);
  // What the board shows of the first run, or null once the bet is written or there never was one.
  const firstRunOf = async (product: string, copy: Asset[], live: Record<string, string>, board: Architecture, bet: Offer["bet"]): Promise<FirstRunView | null> => {
    const seed = await firstRuns.get(product);
    if (!seed || bet?.says) return null;
    const frameOf = new Map(board.nodes.flatMap((n) => (n.kind === "copy" && n.copy && n.frame ? [[n.copy, n.frame] as const] : [])));
    const firstVisit = firstVisitOf(live, await outcomes.list(product), (id) => nounOfFrame(frameOf.get(id)));
    // Said once in Activity when it comes, where the person sees what came back.
    if (firstVisit && (await activity.setting(product, "first-visit")) === null) {
      await activity.setSetting(product, "first-visit", new Date(firstVisit.at).toISOString());
      await activity.record(product, { who: "Tract", kind: "number", said: firstVisit.line }).catch(() => undefined);
    }
    return {
      channel: seed.channel,
      site: seed.site,
      drafts: FIRST_IDS.filter((id) => copy.some((a) => a.id === id)),
      cadence: Object.keys(live).length ? cadenceOf(newestLive(Object.values(live)), Date.now()) : null,
      firstVisit,
      bet: firstVisit ? betFromFirst(seed.channel) : null,
    };
  };
  // Where a product's copy lives: its words in the .tract file, who it goes to in the store.
  const copyOf = async (product: string) => ({ db, product, file: await truth.fileOf(product) });
  // A person's approval, with where they said it (src/truth/yeses.ts).
  const recordApproval = async (product: string, id: string, by: PersonBy) => {
    const hash = readDoc(await truth.fileOf(product)).assets[id]?.approved?.hash;
    if (hash) await truth.yeses.record(product, "approve", id, hash, by);
  };
  // A pull request Tract opened is checked through the person's gh (cached) whenever copy is read,
  // so a merge publishes the copy and a close says so, without anyone coming back to tell Tract.
  // (A test passes its own look, asked every time.)
  const prLook = pages.pullRequests ?? watchPullRequests(lookWithGh);
  const assetsOf = async (product: string): Promise<Asset[]> => {
    const copy = await copyOf(product);
    await settlePullRequests(copy, await truth.repoOf(product), prLook).catch(() => false);
    return listAssets(copy);
  };

  // When each piece of copy went live: a person's "It's live", a merged pull request (Tract's own for the
  // copy, or a shipped frame's, read through the same cached gh look), or a post marked as sent.
  const liveSinceOf = async (product: string, copy?: Asset[]): Promise<Record<string, string>> => {
    const repo = await truth.repoOf(product);
    await liveStore.settle(product, (url) => prLook(url, repo)).catch(() => []);
    const stamps = new Map((await liveStore.stamps(product)).map((x) => [x.asset, x]));
    const out: Record<string, string> = {};
    for (const a of copy ?? (await assetsOf(product))) {
      const since = liveSince(a, stamps.get(a.id));
      if (since) out[a.id] = since;
    }
    return out;
  };
  // What counts as a race's success: the bet's own kinds, sign-ups by default.
  const countingOf = async (product: string) => countingFor(kindsOf(bindingOf((await truth.offer(product)).bet)));
  // Races whose every version is live, with the call due on each (core/live.ts keepCallOf), less any put off.
  const raceCalls = async (product: string, now = Date.now()): Promise<GateItem[]> => {
    const board = await truth.architecture(product);
    if (!(board.frames ?? []).some((f) => board.nodes.some((n) => n.race?.race === f.id))) return [];
    const copy = await assetsOf(product);
    const since = await liveSinceOf(product, copy);
    const totals = totalsByAsset(await outcomes.list(product));
    const items: GateItem[] = [];
    for (const r of racesOf(board, totals, await countingOf(product))) {
      // Each version's first live copy; the race runs from when the last of them went out.
      const starts = r.arms.map((a) => a.copy.map((c) => since[c]).filter((x): x is string => Boolean(x)).sort()[0] ?? null);
      if (starts.some((x) => x === null)) continue;
      const from = (starts as string[]).sort().at(-1) ?? null;
      const call = keepCallOf(r, from, now);
      if (call && !(await liveStore.later(product, r.race, now))) items.push(keepItem(call));
    }
    return items;
  };
  const channelsOf = async (product: string): Promise<ChannelComparison> => {
    const copy = await assetsOf(product);
    const since = await liveSinceOf(product, copy);
    const board = await truth.architecture(product);
    const frameOf = new Map(board.nodes.flatMap((n) => (n.kind === "copy" && n.copy && n.frame ? [[n.copy, n.frame] as const] : [])));
    const success = (await countingOf(product)).success[0] ?? "signup";
    return compareChannels(
      copy.map((a) => ({ asset: a.id, title: a.title.trim() || ASSET_KIND_LABEL[a.kind], kind: a.kind, frame: frameOf.get(a.id) ?? null, live: Boolean(since[a.id]) })),
      totalsByAsset(await outcomes.list(product)),
      success,
    );
  };

  // Going wide: each kind of customer and channel side by side, and the day the call comes.
  const DAY_KEY = "wide:day";
  const ASKED_KEY = "wide:asked";
  const wideView = async (product: string): Promise<WideView | null> => {
    const board = await truth.architecture(product);
    const frames = customerFrames(board);
    if (!frames.length) return null;
    const copy = await assetsOf(product);
    const since = await liveSinceOf(product, copy);
    const frameOfCopy = new Map(board.nodes.flatMap((n) => (n.kind === "copy" && n.copy && n.frame ? [[n.copy, n.frame] as const] : [])));
    const success = (await countingOf(product)).success[0] ?? "signup";
    const results = totalsByAsset(await outcomes.list(product));
    const list = copy.map((a) => ({ asset: a.id, title: a.title.trim() || ASSET_KIND_LABEL[a.kind], kind: a.kind, frame: frameOfCopy.get(a.id) ?? null, live: Boolean(since[a.id]) }));
    const inWide = new Set(frames.filter((f) => !f.cut).flatMap((f) => copyIn(board, f).flatMap((n) => (n.copy ? [n.copy] : []))));
    const liveFrom = [...inWide].map((id) => since[id]).filter((x): x is string => Boolean(x)).sort()[0] ?? null;
    const set = await activity.setting(product, DAY_KEY);
    return {
      customers: compareCustomers(board, list, results, success),
      channels: compareWideChannels(board, list, results, success),
      frames: frames.map((f) => ({ id: f.id, label: f.label, cut: f.cut ?? null, pieces: copyIn(board, f).length })),
      liveFrom,
      day: callDay(liveFrom, set),
      set: Boolean(set),
    };
  };
  // The call on the kinds of customer, once for its day: asked again only when the person sets a new day.
  const wideCalls = async (product: string, today: string): Promise<GateItem[]> => {
    const v = await wideView(product);
    if (!v?.day || (await activity.setting(product, ASKED_KEY)) === v.day) return [];
    const call = cutCallOf(v.customers, { day: v.day, today });
    return call ? [cutItem(call)] : [];
  };
  const widePlace = async (product: string) => ({ db, product, file: await truth.fileOf(product), history: boardHistory });

  await backfillSignalEvidence(db, evidence);
  const signal = createLiveSignal(db, events, { offer: (p) => truth.offer(p) }, evidence);


  // What the board's checks read (src/core/flagchecks.ts): the board resolved, its copy and
  // facts, and what backs a number besides them (readings, what buyers said).
  const flagInput = async (product: string): Promise<{ page: string; input: FlagInput }> => {
    const board = await truth.architecture(product);
    const offer = await truth.offer(product);
    const page = MAIN_PAGE;
    const assets = await assetsOf(product);
    const gtm = linesOf(offer);
    const claims = [...new Map([...offer.claims, ...offer.pricingTiers, ...offer.held].map((c) => [c.id, c])).values()];
    const latest = await readings.latest(product);
    const trail = [...Object.values(latest).flat().map((r) => `${r.label} ${r.value}`), ...(await quotesOf(product)).map((q) => q.quote)];
    return { page, input: { board, cards: resolveCards({ board, offer: gtm, claims, assets, readings: latest, results: {}, bet: null, subjects: await truth.subjects(product) }), assets, claims, offer, gtm, trail, stripe: await stripeOf(product, claims) } };
  };
  // Shipping a frame (src/truth/ship.ts) reads what the checks read, against the file's revision now.
  const shipPlace = async (product: string) => ({ db, product, file: await truth.fileOf(product), repo: await truth.repoOf(product), history: boardHistory });
  const shipInput = async (product: string, frame: string, seen: string | null): Promise<ShipInput> => {
    const rev = await truth.rev(product);
    const { input } = await flagInput(product);
    return { board: input.board, frame, rev, seen, gtm: input.gtm, claims: input.claims, assets: input.assets, stripe: input.stripe ?? {}, checks: input };
  };
  const flags = createFlags(db, activity, {
    input: flagInput,
    async resolves(product, id) {
      if ((await truth.architecture(product)).nodes.some((n) => n.id === id)) return true;
      const o = await truth.offer(product);
      if ([...o.claims, ...o.pricingTiers, ...o.held].some((c) => c.id === id)) return true;
      if ((await assetsOf(product)).some((a) => a.id === id)) return true;
      const ev = /^(?:evidence:)?(\d+)$/.exec(id);
      return ev ? (await evidence.find(Number(ev[1]))) !== null : false;
    },
  });

  // Copy that says what the product no longer backs: copy stating a fact whose proof moved or went
  // (worked out now, src/canvas/coherence.ts), and copy already out that still says a fact's old words
  // (a flag Tract pinned when the fact changed; it ends once that copy goes out again with new words).
  const outdatedOf = async (product: string, offer: Offer, copy: Asset[]): Promise<{ key: string; message: string; asset: string }[]> => {
    const outNow = new Map(copy.map((a) => [a.id, a.published?.hash ?? a.delivered?.hash ?? ""]));
    const pinned = (await flags.pinned(product, "drift")).filter((f) => {
      const out = f.cites.find((c) => c.startsWith("out:"))?.slice(4);
      return out === undefined || outNow.get(f.card) === out;
    });
    return [
      ...coherence(offer, copy).map((f) => ({ key: f.key, message: f.message, asset: f.refs.find((r) => r.startsWith("asset:"))?.slice(6) ?? "" })),
      ...pinned.map((f) => ({ key: `flag-${f.id}`, message: f.says, asset: f.card })),
    ];
  };


  // ------------------------------------------------------------- event wiring

  events.on("ClaimRevised", async (e) => {
    // Copy already out that still says the old words now says something the product doesn't
    // back. It stays flagged until that copy goes out again (its published or sent words change).
    const now = (await truth.offer(e.product)).claims.find((c) => c.id === e.claimId);
    if (now && now.text === e.was && !e.dropped) return;
    const old: Claim = { id: e.claimId, text: e.was, anchor: null, status: "removed", confirmedExcerpt: null, currentExcerpt: null };
    for (const a of await assetsOf(e.product)) {
      const out = a.published?.hash ?? a.delivered?.hash;
      if (!out || claimsUsed(`${a.title}\n${a.body}`, [old]).length === 0) continue;
      const name = a.title.trim() ? `“${a.title.trim()}”` : `The ${ASSET_KIND_LABEL[a.kind].toLowerCase()}`;
      await flags.pin(e.product, { card: a.id, level: "fail", check: "drift", says: `${name} is out and still says ${quoted(e.was)}, which is no longer true. Update it and put it out again.`, cites: [a.id, e.claimId, `out:${out}`] });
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

  // A verdict on copy, given what it's checked against (read once when many pieces are checked).
  type VerdictInput = { offer: Offer; buyerWords: string[]; board: Architecture; stripe: Record<string, StripePrice> };
  const verdictWith = async (i: VerdictInput, a: Parameters<Assets["verdict"]>[1], item?: string): Promise<Verdict> => {
    // Copy is checked against the product's offer, and finds its card on the board.
    const offer = i.offer;
    const audience = audienceOf(i.board, a.card);
    // A template reads as one item: the one asked for, else the first.
    const it = a.items?.find((x) => x.key === item) ?? a.items?.[0];
    // An item's own words go in first, so a value named inside them is checked like one in the body.
    const values = namedValues(offer);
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
      { channel: ASSET_CHANNEL[a.kind], meant: placesNamed(ASSET_CHANNEL[a.kind], [a.id ?? "", a.title, i.board.nodes.find((n) => n.id === a.card)?.label ?? "", ...i.board.nodes.flatMap((n) => (n.kind === "copy" && n.copy === a.id && n.frame ? [n.frame] : []))]), audience, claims: offer.claims, values, rules: offer.rules, evidence: [...i.buyerWords, ...answered], firstTouch: a.kind === "email", known: [...knownOf(offer), ...(it ? Object.values(it.with).map((v) => v.replace(/\d/g, " ")) : [])], buyerWords: i.buyerWords },
    );
    // A changelog or post may have no title, and a changelog isn't an article: its length and
    // a page title's length don't apply.
    const skip = new Set([...(a.title.trim() || a.kind === "page" || a.kind === "hero" ? [] : ["title_len"]), ...(a.kind === "changelog" ? ["depth"] : [])]);
    // Copy that names {price} waits while the Stripe price behind it moved or disagrees with the words
    // (docs/explorations/visual-canvas.md, step 7). A fact problem, so no reason gets past it.
    const trouble = /\{price\}/i.test(`${a.title}\n${a.body}`) ? priceTrouble(offer.price, [...offer.claims, ...offer.pricingTiers], i.stripe) : null;
    const priced: Check[] = trouble ? [{ id: "claims_price", label: "The price against Stripe", value: trouble.says, ok: false, hard: true, hint: `Fix {price} or the price in Stripe, then confirm “${trouble.fact.text}” again.` }] : [];
    const checks = [...v.checks.filter((c) => !skip.has(c.id)), ...priced];
    return { ...v, checks, blocking: checks.filter((c) => c.hard && !c.ok) };
  };
  // What people said, pinned to a card: what copy should sound like, and the only outside
  // backing a number gets. A quote taken off its card stops counting.
  // What Stripe last returned for each price a fact rests on (`stripe:price_…`), by the fact's id.
  const stripeOf = async (product: string, claims: Claim[]): Promise<Record<string, StripePrice>> => {
    const out: Record<string, StripePrice> = {};
    for (const c of claims) {
      if (c.anchor?.kind !== "stripe") continue;
      const r = await prices.read(product, c.anchor.price);
      if (r.found) out[c.id] = r.price;
    }
    return out;
  };
  const verdictInput = async (product: string): Promise<VerdictInput> => {
    const offer = await truth.offer(product);
    return { offer, buyerWords: (await quotesOf(product)).map((q) => q.quote), board: await truth.architecture(product), stripe: await stripeOf(product, offer.pricingTiers) };
  };
  const factsOf = (blocking: Verdict["blocking"]) => blocking.filter((c) => c.id.startsWith("claims_")).map((c) => `${c.label} (${c.value})`);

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
        const v = await assets.verdict(product, { id, kind, card: s.card ?? was?.card ?? null, items, to: s.to ?? was?.to ?? null, replies: s.replies ?? was?.replies ?? [], title: s.title, body: s.body });
        const fix = v.blocking.filter((c) => c.id === "claims_filled" || (LIMIT_IDS.has(c.id) && c.value.includes(TOO_LONG_FOR)));
        if (fix.length) throw new GtmError(`Not offered yet: ${fix.map((c) => `${c.label} (${c.value})`).join("; ")}. Fix it and call suggest_asset again; the person only sees words that pass.`, 422, "fix_first");
      }
      return suggestAsset(await copyOf(product), await truth.repoOf(product), id, s);
    },
    decide: async (product, id, accept) => decideSuggestion(await copyOf(product), id, accept),
    async approve(product, id, expect, override, reads, by = "app") {
      const a = await one(product, id);
      const blocking = (await assets.verdict(product, a)).blocking;
      const said = (c: { label: string; value: string }) => `${c.label} (${c.value})`;
      // A fact the code doesn't back is never approved past; a limit can be, with a reason.
      const done = await approveAsset(await copyOf(product), id, expect, { facts: factsOf(blocking), limits: blocking.filter((c) => !c.id.startsWith("claims_")).map(said) }, override, reads);
      await recordApproval(product, id, by);
      return done;
    },
    async approveTemplate(product, id, seen, by = "app") {
      const a = await one(product, id);
      // Every item is checked on its own, as it reads; any hard check it fails holds it back.
      const input = await verdictInput(product);
      const failing: Record<string, string[]> = {};
      for (const it of a.items.filter((x) => x.state !== "sent")) {
        const blocking = (await verdictWith(input, a, it.key)).blocking;
        if (blocking.length) failing[it.key] = blocking.map((c) => `${c.label} (${c.value})`);
      }
      const done = await approveTemplate(await copyOf(product), id, seen, failing);
      await recordApproval(product, id, by);
      return done;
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
      if (item !== undefined) return deliverAsset(await copyOf(product), id, via, item);
      const a = await sendable(product, id);
      // Only Gmail's own answer counts: Claude saying it's done isn't proof the draft exists.
      if (via === "gmail" && !(await gmailRequests(product, a, await gmailInstruction(product, a))).some((r) => r.status === "done" && r.steps.includes(SAVED_IN_GMAIL))) throw new GtmError("Gmail hasn't confirmed the draft yet.", 409, "not_confirmed");
      const done = await deliverAsset(await copyOf(product), id, via);
      // A reply sent answers the finds it was written for.
      if (done.replies.length) await signal.setStatus(done.replies, "answered");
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

  // Where each person or company stands with the product, read fresh each time from what happened.
  const relationshipsFor = async (product: string, today = localDay(), given?: Asset[]): Promise<Relationship[]> => {
    const whose = await outcomes.whose(product);
    return relationshipsOf({
      product,
      today,
      entities: await signal.entities(),
      signals: await signal.signals({ product }),
      copy: (given ?? (await assetsOf(product))).map((a) => ({ id: a.id, title: a.title, to: a.to, replies: a.replies, delivered: a.delivered, items: a.items.map((i) => ({ key: i.key, to: i.to, delivered: i.delivered })) })),
      outcomes: (await outcomes.list(product)).flatMap((o) => (whose.has(o.id) ? [{ ...o, entityId: whose.get(o.id) ?? null }] : [])),
    });
  };
  // You asked, we shipped: people still at "asked" whose theme a commit or copy that went out since
  // names. One decision per theme, in place of a find per person; once Claude drafts the replies (one
  // email filled in for each), the decision opens them, and the person still says yes.
  const askedOf = async (product: string, assets: Asset[], repo: string, today: string): Promise<GateItem[]> => {
    const rels = (await relationshipsFor(product, today, assets)).filter((r) => r.stage === "asked" && r.asks.some((a) => a.themes.length));
    if (!rels.length) return [];
    const oldest = rels.flatMap((r) => r.asks.map((a) => a.on)).sort()[0] ?? null;
    const shipped: Shipped[] = [
      ...unannounced(repo, oldest).commits.map((c): Shipped => ({ kind: "commit", id: c.sha, text: c.subject, on: c.at })),
      ...assets.flatMap((a): Shipped[] => {
        const on = a.published?.on ?? (a.kind !== "email" ? a.delivered?.on : undefined);
        return on && !a.id.startsWith("asked-") ? [{ kind: "copy", id: a.id, text: `${a.title}\n${a.body}`, on }] : [];
      }),
    ];
    return answeredAsks(rels, shipped).map((g) => {
      const id = askedAssetId(g.theme);
      const draft = assets.find((a) => a.id === id && !a.delivered && (a.suggested || a.body.trim()));
      const n = g.people.length;
      const who = n === 1 ? "1 person" : `${n} people`;
      const noEmail = g.people.filter((p) => !p.email).length;
      const what = g.shipped.kind === "commit" ? quoted(g.shipped.text) : quoted(assets.find((a) => a.id === g.shipped.id)?.title.trim() || g.shipped.id);
      const lead = !draft ? `${what} went out ${day(g.shipped.on)}.` : draft.approved ? "Approved. Send each from your own account." : `Read one, then say yes to ${n === 1 ? "it" : "all of them"}.`;
      const sub = [lead, noEmail ? `${noEmail === 1 ? "1 has" : `${noEmail} have`} no email: reply where they asked.` : ""].filter(Boolean).join(" ");
      const state = !draft ? "" : draft.approved ? "; the replies are approved" : "; the replies are drafted";
      return { id, kind: "asked" as const, title: `${who} asked for ${g.theme}. It shipped${state}`, sub, ref: { ...(draft ? { asset: id } : {}), signals: g.people.flatMap((p) => p.signals), theme: g.theme } };
    });
  };

  const waiting = async (product: string, today = localDay()): Promise<GateItem[]> => {
    const offer = await truth.offer(product);
    const bet = offer.bet;
    const items: GateItem[] = [];
    // A killed bet is settled: nothing about it waits on you, and nothing here brings it back (the
    // bet card does, on purpose). A call is a test whose date has passed.
    if (bet?.stage === "killed") return [];
    if (bet?.stage === "testing" && bet.test?.by && bet.test.by < today)
      items.push({ id: "call", kind: "call", title: `The test ended ${day(bet.test.by)}. Keep it or kill it?`, sub: bet.count || (await betCount(product, bet)) ? `${await countNow(product, bet)} so far${bet.test.pass ? `, against ${bet.test.pass}` : ""}.` : `Nothing counted${bet.test.pass ? ` against ${bet.test.pass}` : ""}.`, ref: null });
    // A race that's been called (one version clearly ahead, or two weeks live): keep one?
    items.push(...(await raceCalls(product).catch(() => [])));
    // Kinds of customer called a week after going live: cut the weakest, double down on the leader?
    items.push(...(await wideCalls(product, today).catch(() => [])));
    // On a first run the bet waits for the first result, and is written from it (go-wide 7).
    if (!bet?.says) {
      if (!(await firstPending(product))) items.push({ id: "bet", kind: "bet", title: "Write the bet", sub: "", ref: null });
    }
    // A bet under test that nothing has ever counted shows no line and no chance: count it once.
    else if (bet.stage === "testing" && bet.test?.by && bet.test.by >= today && !(await everCounted(product, bet))) {
      // Never a silent "not measured": the one smallest step that makes it countable, when there is one.
      const proposed = bet.binding?.from === "you" ? null : await proposalFor(product, bet);
      const step = proposed?.step ?? null;
      const what = bet.primary ? bet.primary.toLowerCase() : "it";
      // Counting itself already (Tract's own results, a granted tool): nothing to ask.
      if (!countsItself(proposed, bet.binding)) items.push({ id: "count", kind: "count", title: step ? `${step} to count ${what}` : "The bet has never been counted", sub: step ? `${proposed?.why ?? ""} Or count it by hand on the bet. Ends ${day(bet.test.by)}.`.trim() : `Ends ${day(bet.test.by)}. Nothing counts ${what} yet, so there's no chance to show.`, ref: null });
    }
    // Words ready to go out, then words Claude wrote for you to read.
    const assets = await assetsOf(product);
    // Copy the person said is live is out: nothing asks to publish or send it again.
    const isLive = await liveSinceOf(product, assets).catch((): Record<string, string> => ({}));
    for (const a of assets) {
      // Its title, else what kind it is: "Send the post". Never its id.
      const name = a.title.trim() ? quoted(a.title) : `the ${ASSET_KIND_LABEL[a.kind].toLowerCase()}`;
      if (a.approved && !a.delivered && !isLive[a.id] && !(a.published && a.published.hash === a.hash))
        items.push({ id: `copy-${a.id}`, kind: "copy", title: DELIVERED.has(a.kind) ? `Send ${name}` : `Publish ${name}`, sub: DELIVERED.has(a.kind) ? "Approved" : `Approved · ${a.file ?? "no file chosen"}`, ref: { asset: a.id } });
      else if (a.suggested && !a.suggested.stale) items.push({ id: `copy-${a.id}`, kind: "copy", title: `Read Claude's words for ${name}`, sub: a.suggested.why, ref: { asset: a.id } });
      // Approved, then a value it names changed (core/ripple.ts): it waits for a fresh read before it counts.
      else if (a.lapsed.length && !a.delivered) items.push({ id: `copy-${a.id}`, kind: "copy", title: `Read ${name} again`, sub: a.lapsed.map((l) => `{${l.id}} changed from “${l.was}” to “${l.now}” since you approved it.`).join(" "), ref: { asset: a.id } });
    }
    // Claude's suggested fixes to facts sit right under the fact they fix.
    const open = (await truth.proposals(product)).filter((x) => x.status === "open");
    const factFixes = new Map<string, GateItem[]>();
    const repoDir = await truth.repoOf(product);
    // Code proof for facts only your docs backed, the words unchanged: one yes covers them all.
    const proofs: { id: number; claim: string; text: string; path: string }[] = [];
    for (const pr of open.filter((x) => x.kind === "fact" || x.kind === "claim")) {
      const parsed = ClaimChange.safeParse(pr.payload);
      const fix = parsed.success ? parsed.data : null;
      const current = fix && offer.claims.find((c) => c.id === fix.claim);
      const keys = fix ? Object.keys(fix).filter((k) => fix[k as keyof typeof fix] !== undefined) : [];
      if (!fix?.proof || !current || keys.some((k) => k !== "claim" && k !== "proof")) continue;
      const path = fix.proof.slice(0, fix.proof.indexOf("#")).trim();
      if (writtenOnly({ anchor: { kind: "file", raw: path, path } }) || !(writtenOnly(current) || !current.anchor)) continue;
      proofs.push({ id: pr.id, claim: current.id, text: current.text, path });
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
    for (const o of await outdatedOf(product, offer, assets)) items.push({ id: `outdated-${o.key}`, kind: "alert", title: o.message, sub: "", ref: { asset: o.asset } });
    // Changes to the product's code: one to start, a pull request to merge, a run that failed.
    // A proposed change that names what the bet counts ("Count weekly visitors without cookies") is
    // the step that makes the bet countable: one decision, in the count's place, never two.
    const changeItems = await changes.items(product);
    const countAt = items.findIndex((t) => t.id === "count");
    const counts = bet?.primary?.trim().toLowerCase() ?? "";
    const counting = countAt < 0 || !counts ? -1 : changeItems.findIndex((t) => t.title.startsWith("Change the product") && `${t.title} ${t.sub}`.toLowerCase().includes(counts));
    const lever = changeItems[counting];
    if (lever && bet?.test?.by) {
      changeItems.splice(counting, 1);
      items[countAt] = { ...lever, id: "count", kind: "count", sub: `${lever.sub} Or count it by hand on the bet. Ends ${day(bet.test.by)}.` };
    }
    items.push(...changeItems);
    const repo = repoDir;
    const shipped = unannounced(repo, assets.find((a) => a.kind === "changelog" && a.published)?.published?.on ?? null);
    if (shipped.commits.length && !(await announcing(product, assets)))
      items.push({ id: "ship", kind: "ship", title: `Tell people what you shipped: ${shipped.commits.length >= 50 ? "50+" : shipped.commits.length} ${shipped.commits.length === 1 ? "change" : "changes"}`, sub: `Latest: “${shipped.commits[0]?.subject ?? ""}”.`, ref: null });
    // People who asked for what shipped: one decision per theme, and their drafted replies inside it.
    const asked = await askedOf(product, assets, repo, today);
    const answering = new Set(asked.flatMap((t) => t.ref?.signals ?? []));
    const inAsked = new Set(asked.flatMap((t) => (t.ref?.asset ? [t.ref.asset] : [])));
    for (let i = items.length - 1; i >= 0; i -= 1) if (items[i]?.kind === "copy" && inAsked.has(items[i]?.ref?.asset ?? "")) items.splice(i, 1);
    items.push(...asked);
    // What someone said that isn't pinned to a card or answered yet.
    const pinned = new Set([...(await truth.evidence(product)).values()].flat());
    // People asking about the same thing are one decision, with the replies drafted for them inside it.
    const finds = (await signal.signals({ product, status: "open" })).filter((x) => PEOPLE_KINDS.has(x.kind) && !isDraftNote(x) && !pinned.has(x.id) && !answering.has(x.id));
    const replies = assets.filter((a) => a.replies.length && !a.delivered && (a.suggested || a.body.trim())).map((a) => ({ asset: a.id, replies: a.replies, approved: Boolean(a.approved) }));
    const grouped = findDecisions(finds, replies);
    for (let i = items.length - 1; i >= 0; i -= 1) if (items[i]?.kind === "copy" && grouped.inside.has(items[i]?.ref?.asset ?? "") && !items[i]?.sub.startsWith("Approved")) items.splice(i, 1);
    items.push(...grouped.items);
    const named = new Map((await truth.subjects(product)).map((x) => [x.id, x.name]));
    const title = (pr: Proposal): string => {
      if (pr.kind === "rule") return `New rule: ${String((pr.payload as { value?: string }).value ?? "")}`;
      if (pr.kind === "subject") {
        const { from = "", into = "" } = pr.payload as { from?: string; into?: string };
        return `“${named.get(from) ?? from}” and “${named.get(into) ?? into}” are the same: keep “${named.get(into) ?? into}”`;
      }
      // Name the line it changes and its new words, so the row says what accepting it does.
      const o = pr.payload as { message?: string; price?: string; offer?: string };
      const lines = [o.price && `price “${o.price}”`, o.message && `promise “${o.message}”`, o.offer && `offer line “${o.offer}”`].filter(Boolean);
      return lines.length ? `A new ${lines.join(", ")}` : "A new promise or offer line";
    };
    for (const pr of open.filter((x) => x.kind !== "fact" && x.kind !== "claim")) items.push({ id: `proposal-${pr.id}`, kind: "proposal", title: title(pr), sub: pr.rationale, ref: { proposal: pr.id } });
    // Setup is a to-do like any other, not a status light: once it's done it's gone. A folder that isn't the
    // top of a git repo has no commits to check, so it's never asked.
    if (hooksDir(repo) && !hookInstalled(repo)) items.push({ id: "setup-commit-check", kind: "setup", title: "Check facts on every commit", sub: "A commit that makes a fact untrue will stop.", ref: null });
    const brief = (await board.briefs(product))[""];
    if (brief?.next) items.push({ id: brief.adopted ? "advice-taken" : "advice", kind: "advice", title: brief.next, sub: brief.adopted ? "You took this advice" : "Claude's advice", ref: null });
    // A proposal that changes a named value carries its ripple: every frame it reaches, before and after.
    const rippling = open.filter((x) => proposalChanges(x.kind, x.payload).length);
    if (rippling.length) {
      const input = { offer, assets, board: await truth.architecture(product) };
      for (const t of items) {
        const pr = rippling.find((x) => x.id === t.ref?.proposal);
        if (pr) t.ripple = ripples(input, proposalChanges(pr.kind, pr.payload));
      }
    }
    // The same order the portfolio's ranked list puts them in (core/decide.ts).
    return rankItems(items, bet?.stage === "testing" ? daysLeftOf(bet.test?.by, today) : null);
  };

  // ------------------------------------------------------------- the canvas of real things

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
    // The product's pages: each page a fact rests on, as the fact card that shows it (or the fact).
    const pageUrls = new Map<string, string>();
    for (const c of claims) if (c.anchor?.kind === "url" && /^https?:\/\//i.test(c.anchor.url) && !pageUrls.has(c.anchor.url)) pageUrls.set(c.anchor.url, c.id);
    for (const [url, claim] of pageUrls) {
      const p = await pageNow(url);
      const { state, ...seen } = p;
      const card = board.nodes.find((x) => x.kind === "fact" && x.claim === claim)?.id ?? claim;
      pagesOut.push({ card, url, label: url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, ""), ...seen, sentences: state.latest ? claimSentences(state.latest.evidence.content, claims) : [] });
    }
    const rivals: ThingRival[] = [];
    const subjectsNow = await truth.subjects(product);
    const cardFor = new Map(board.nodes.flatMap((x) => (x.value?.startsWith("subject:") ? [[x.value.slice(8), x] as const] : [])));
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
      await addRival(card?.id ?? x.id, card?.id ?? null, x.name, x.url ?? null);
    }
    const edits: Things["edits"] = [];
    for (const pr of (await truth.proposals(product)).filter((x) => x.status === "open" && (x.kind === "fact" || x.kind === "claim"))) {
      const fix = ClaimChange.safeParse(pr.payload);
      if (fix.success && fix.data.text && !fix.data.drop) edits.push({ proposal: pr.id, claim: fix.data.claim, text: fix.data.text, why: pr.rationale });
    }
    return { pages: pagesOut, rivals, edits };
  };

  // Each subject with the cards that show it on the board, the rules scoped to it, the claims about
  // it, and the company record (Live Signal) with its domain. The join is by domain, read each time,
  // so nothing about a company is copied into the file.
  const subjects = async (product: string, given?: Architecture): Promise<SubjectView[]> => {
    const board = given ?? (await truth.architecture(product));
    const offer = await truth.offer(product);
    const companies = new Map((await signal.entities()).flatMap((e) => (e.kind === "company" && domainOf(e.url) ? [[domainOf(e.url) as string, e.id] as const] : [])));
    return (await truth.subjects(product)).map((x) => ({
      ...x,
      cards: board.nodes.filter((n) => n.value === `subject:${x.id}` || x.mergedFrom?.some((m) => n.value === `subject:${m.id}`)).map((n) => n.id),
      rules: offer.rules.filter((r) => r.scope === `audience:${x.id}`).map((r) => r.id),
      claims: [...offer.claims, ...offer.held].filter((c) => c.subject === x.id).map((c) => c.id),
      entity: x.domain ? (companies.get(x.domain) ?? null) : null,
    }));
  };
  const checksInput = async (product: string) => {
    const offer = await truth.offer(product);
    const all = await assetsOf(product);
    const v = await verdictInput(product);
    const withFailing: (Asset & { failing: string[] })[] = [];
    for (const a of all) {
      const failing = (await verdictWith(v, a)).blocking.map((c) => `${c.label}: ${c.value}`);
      // Words waiting for a yes count too: "Checks pass" never sits above a suggestion that fails one.
      const waiting = a.suggested && !a.suggested.stale ? (await verdictWith(v, { ...a, title: a.suggested.title, body: a.suggested.body })).blocking.map((c) => `Suggested words, ${c.label}: ${c.value}`) : [];
      withFailing.push({ ...a, failing: [...failing, ...waiting] });
    }
    const latest = await readings.latest(product);
    return {
      bet: offer.bet,
      board: await truth.architecture(product),
      assets: withFailing,
      outdated: (await outdatedOf(product, offer, all)).map(({ message, asset }) => ({ message, asset })),
      claims: offer.claims,
      readings: latest,
      links: (url: string) => links.get(url),
      today: localDay(),
      count: await countNow(product, offer.bet),
      tally: (await betCount(product, offer.bet))?.tally ?? offer.bet?.tally ?? [],
      trail: await trailOf(product),
      countCheck: await countChecks.get(product),
      firstRun: await firstPending(product),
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

  // The bet's count from what came back by ref, by its binding (or its words), with where it came
  // from in words. A rate is judged per week; people count once; MRR is subscriptions still active.
  const betCount = async (product: string, given?: Offer["bet"], today = localDay()): Promise<(BoundCount & { says: string; agents?: number }) | null> => {
    const bet = given === undefined ? (await truth.offer(product)).bet : given;
    if (!bet) return null;
    // "Products with results" counts across the portfolio: every product's results by ref.
    const products = countsProducts(bindingOf(bet)) ? await Promise.all((await truth.list()).map(async (p) => ({ product: p.id, outcomes: await outcomes.list(p.id) }))) : [];
    const mine = await outcomes.list(product);
    const c = countBet(bet, mine, today, { whose: await outcomes.whose(product), products });
    if (!c) return null;
    // How much of the count an agent recorded on its own word, said with it.
    const agents = fromAgents(mine, c.outcomes);
    return { ...c, agents, says: boundWords(c) || countWords(c) };
  };
  // Tract's proposal for what counts the bet and from where, and the one smallest step that makes it
  // countable. `wait`: read the product's code now (the bet card); otherwise use what's cached (home).
  const proposalFor = async (product: string, bet: Offer["bet"], o: { wait?: boolean } = {}): Promise<CountProposal | null> => {
    if (!bet) return null;
    const repo = await truth.repoOf(product);
    const name = (await truth.list()).find((p) => p.id === product)?.name ?? product;
    const tools = o.wait ? await codeTools(repo) : (codeToolsNow(repo) ?? []);
    const site = (await pageProofs(product)).map((u) => /^https?:\/\/(?:www\.)?([^/:?#]+)/i.exec(u)?.[1] ?? "").find((h) => h && !/localhost|127\.0\.0\.1|github\.com|stripe\.com/.test(h)) ?? null;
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
    const claimCounts = { verified: 0, stale: 0, removed: 0, unverified: 0 } as Record<(typeof CLAIM_STATUSES)[number], number>;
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
    const pace = b && b.stage === "testing" ? paceOf(paceInput(b, n, byRef?.weeks?.map((w) => w.n)), today) : null;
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
    const items = await waiting(p.id, today);
    const all = await outcomes.list(p.id);
    const pulled = await outcomes.lastPull(p.id);
    const never = b?.stage === "testing" && !(await everCounted(p.id, b));
    // A bet that counts itself stands at 0 until something comes back, not "not counted".
    const self = never && b ? countsItself(await proposalFor(p.id, b), b.binding) : false;
    const uncounted = never && !self;
    const people = peopleLine(countsOf(await relationshipsFor(p.id, today)));
    const anchors = [...o.claims, ...o.held].flatMap((c) => (c.anchor ? [c.anchor] : []));
    // How much of the board something measures: a tool's number on it, or finds on its list.
    // A fork's copies (cards in a frame forked from another, or racing arms) are the same steps again, not new ones.
    const board = await truth.architecture(p.id).catch((): Pick<Architecture, "nodes" | "frames"> => ({ nodes: [] }));
    const forks = (board.frames ?? []).filter((f) => f.of);
    const copy = (x: ArchNode) => Boolean(x.race) || Boolean(x.at && forks.length && frameOf({ frames: forks }, x.at));
    const steps = board.nodes.filter((x) => x.kind !== "note" && !copy(x));
    const numbered = await readings.latest(p.id);
    const pinnedTo = await truth.evidence(p.id);
    // `cards`: every card on the board, comments too, so a board of only comments isn't "no board".
    const measured = { n: steps.filter((x) => (numbered[x.id]?.length ?? 0) > 0 || (pinnedTo.get(x.id)?.length ?? 0) > 0).length, of: steps.length, cards: board.nodes.length };
    return {
      row: { people, measured, uncounted, results: shortLine(totalsOf(all)), week: weekLine(all, Date.parse(`${today}T12:00:00Z`)), tied: all.some((x) => x.asset !== null), pulled: pulled?.at ?? null, waiting: items.length, next: items[0]?.title ?? null, product: p.id, name: p.name, bet: b, daysLeft, primary: hit ? { label: hit.label, value: hit.value, before: hit.before, period: hit.period } : null, counted: byRef ? { n: byRef.n, says: byRef.says } : self ? { n: 0, says: "Counting itself" } : null, pace: pace ? { verdict: pace.verdict, says: paceWords(pace), chance: pace.chance } : null, checkpoint: cp && (cp.state === "later" || cp.state === "missed") ? { by: cp.by, atLeast: cp.atLeast, n: cp.n, state: cp.state, says: checkpointWords(cp) } : null, factsToCheck, due },
      source: { product: p.id, name: p.name, daysLeft: b?.stage === "testing" ? daysLeft : null, items },
      summary: { truthVersion: o.version, open: (await signal.signals({ product: p.id, status: "open" })).length, claims: claimCounts, waiting: items.length },
      watch: [...new Set(anchors.flatMap((a) => (a.kind === "url" || a.kind === "stripe" || a.kind === "event" ? [] : a.kind === "route" ? (a.file ? [a.file] : []) : [a.path])))],
      wide: countsProducts(bindingOf(b)),
      web: anchors.some((a) => a.kind === "url"),
    };
  };
  const rows = createRows(db, entryOf);
  // Every product as the weekly review sees it, and what waits on you across all of them, ranked,
  // with alike decisions across products folded into one.
  const homeOf = async (today: string): Promise<Home> => {
    const list = await truth.list();
    const entries = await rows.all(list, today);
    const kept = [...entries.values()];
    const products = kept.flatMap((e) => (e.row ? [e.row] : []));
    // The scoreboard reads every product's results and the person's yeses, this month.
    const allOutcomes: Outcome[] = [];
    const yeses: { at: string; by: string }[] = [];
    const wide: Home["wide"] = [];
    for (const p of list) {
      allOutcomes.push(...(await outcomes.list(p.id).catch(() => [])));
      yeses.push(...(await truth.yeses.list(p.id).catch(() => [])));
      const view = await wideView(p.id).catch(() => null);
      if (view) wide.push({ product: p.id, name: p.name, view });
    }
    // Progress on Tract's own bet, in plain words: how many products have results tied to their links.
    return { products, decisions: groupDecisions(rankDecisions(kept.flatMap((e) => (e.source ? [e.source] : [])))), progress: progressOf(products), scoreboard: scoreboardOf(allOutcomes, yeses, Date.parse(`${today}T12:00:00Z`)), wide };
  };

  // Whether anything has ever counted the bet: a tool's reading it names, a result by ref, or a count by hand.
  const everCounted = async (product: string, bet: NonNullable<Offer["bet"]>): Promise<boolean> =>
    Boolean(bet.count || bet.tally?.length || primaryOf(bet.primary, Object.values(await readings.latest(product)).flat()) || (await betCount(product, bet)));
  const runChanges = async (product: string, run: string) => (await truth.history(product)).filter((h) => h.run === run);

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

  return {
    store: db,
    activity,
    flags,
    changes,
    count: countChecks,
    firstRuns,
    proveFacts: (product, runner, o) => proveFacts(proving, runner, product, o),
    async observe(product, who, o = {}) {
      await activity.observe(product, MAIN_PAGE, who, await truth.architecture(product), o);
    },
    async baseline(product) {
      await activity.baseline(product, MAIN_PAGE, await truth.architecture(product));
    },
    checks,
    async shipped(product) {
      const published = (await assetsOf(product)).find((a) => a.kind === "changelog" && a.published)?.published?.on ?? null;
      return unannouncedDetail(await truth.repoOf(product), published);
    },
    async openings(product) {
      const offer = await truth.offer(product);
      const copy = await assetsOf(product);
      const said = [offer.primaryPromise, offer.offer, ...offer.pillars, ...copy.flatMap((a) => [`${a.title}\n${a.body}`, `${a.shown.title}\n${a.shown.body}`])];
      const since = Date.now() - 30 * 86_400_000;
      const pinned = new Map<number, string[]>();
      for (const [card, ids] of await truth.evidence(product)) for (const id of ids) pinned.set(id, [...(pinned.get(id) ?? []), card]);
      const asks = (await signal.signals({ product }))
        .filter((x) => x.status !== "dismissed" && (FROM_PEOPLE.has(x.kind) || x.entityId !== null) && atMs(x.createdAt) >= since)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 40)
        .map((x) => ({ id: x.id, quote: (x.evidence.trim() || x.title).slice(0, 400), source: x.sourceName, url: x.sourceUrl, on: x.createdAt.slice(0, 10), cards: pinned.get(x.id) ?? [] }));
      const work = recentWork(await truth.repoOf(product));
      return {
        unsaid: unsaidFacts(offer.claims, said),
        asks,
        loose: looseNotes(await truth.architecture(product)),
        work: work.commits.map((c) => ({ sha: c.sha, subject: c.subject, on: c.at.slice(0, 10), files: c.more ? [...c.files, `…and ${c.more} more`] : c.files })),
        problem: work.problem,
      };
    },
    async checksNow(product) {
      await Promise.all([links.settle(await pageProofs(product)), previews.settle(await pageProofs(product))]);
      return checks(product);
    },
    async offerNow(product) {
      await previews.settle(await pageProofs(product));
      return truth.offer(product);
    },
    async keepRun(product, run, by = "app") {
      const mine = (await runChanges(product, run)).filter((h) => !h.settled);
      if (!mine.length) throw new GtmError("Nothing in that run is waiting to be kept.", 404, "no_change");
      for (const h of mine) await truth.keep(product, h.at, by);
      await truth.yeses.record(product, "keep_run", run, "", by);
      const agent = (await activity.runs(product, await truth.history(product), 40)).find((r) => r.id === run)?.agent ?? "an agent";
      await activity.record(product, { page: MAIN_PAGE, who: "you", kind: "keep", said: `Kept ${mine.length === 1 ? "a change" : `${mine.length} changes`} from ${agent}`, run });
    },
    async undoRun(product, run) {
      // History is newest first, so the run's changes undo newest first, each by itself: a later change
      // from another run that touched the same card refuses it with that change named, and nothing
      // else on the board or in the history goes with it.
      const mine = await runChanges(product, run);
      if (!mine.length) throw new GtmError("That run's changes can't be undone any more.", 404, "no_change");
      // Checked for the whole run first, so a refusal leaves all of it as it was.
      const list = [...(await truth.history(product))].reverse();
      const board = await truth.architecture(product);
      const also = new Set(mine.map((h) => h.at));
      const name = (id: string) => `“${board.nodes.find((n) => n.id === id)?.label.trim() || board.frames?.find((f) => `frame:${f.id}` === id)?.label || id.replace(/^frame:/, "")}”`;
      for (const h of mine) {
        const refused = undoRefusal(list, h.at, also, name);
        if (refused) throw new GtmError(refused, 409, "changed_since");
      }
      for (const h of mine) await truth.undo(product, h.at);
      await activity.observe(product, MAIN_PAGE, "you", await truth.architecture(product), { lead: "Undid a run", run });
    },
    trusted: async (product) => (await activity.setting(product, "trust")) === "on",
    async setTrusted(product, on) {
      await activity.setSetting(product, "trust", on ? "on" : null);
      await activity.record(product, { page: MAIN_PAGE, who: "you", kind: "keep", said: on ? "Turned on: keep agents' board changes as they land" : "Turned off: agents' board changes wait for you again" });
    },
    truth,
    previews,
    shots,
    requests,
    readings,
    prices,
    outcomes,
    connectors,
    budget: createBudget(db),
    async recordOutcome(o, who) {
      // The ref is the copy's id: the result lands on that copy when there is one.
      const asset = (await assetsOf(o.product)).some((a) => a.id === o.ref.trim()) ? o.ref.trim() : null;
      const r = await outcomes.record({ ...o, asset });
      // Who it was, matched to an entity by email or profile URL (a new one when nobody matches).
      let entity: number | null = null;
      if (who && (who.email?.trim() || who.url?.trim())) {
        entity = await signal.resolveEntity({ ...who, name: who.name?.trim() || who.email?.trim() || who.url?.trim() || "" }, o.product);
        await outcomes.tie(r.outcome.id, entity);
      }
      return { ...r, entity };
    },
    relationships: (product, today) => relationshipsFor(product, today),
    async notReal(product, id, by = "app") {
      const o = await outcomes.remove(product, id, by);
      await truth.yeses.record(product, "outcome", String(id), "not_real", by);
      await activity.record(product, { page: MAIN_PAGE, who: "you", kind: "number", said: `Said a result isn't real: ${o.value} ${o.kind} on ${o.ref}, ${ORIGIN_WORDS[originOf(o)]}` });
      return o;
    },
    async real(product, id, by = "app") {
      const o = await outcomes.restore(product, id);
      await truth.yeses.record(product, "outcome", String(id), "real", by);
      await activity.record(product, { page: MAIN_PAGE, who: "you", kind: "number", said: `Took back "not real" on a result: ${o.value} ${o.kind} on ${o.ref}` });
      return o;
    },
    async results(product, o = {}) {
      const all = await outcomes.list(product, o);
      return { outcomes: all, byAsset: totalsByAsset(all), bet: o.ref ? null : await betCount(product) };
    },
    board,
    assets,
    signal,
    events,

    waiting,

    async ripples(product, changes) {
      return ripples({ offer: await truth.offer(product), assets: await assetsOf(product), board: await truth.architecture(product) }, changes);
    },

    async confirmClaim(product, claimId, by = "app") {
      await truth.confirmClaim(product, claimId, by);
    },

    dropClaim: (product, claimId) => truth.dropClaim(product, claimId),

    subjects: (product) => subjects(product),

    async workspace(product) {
      // The revision first: a write landing while this reads makes the board newer than it, never older.
      const rev = await truth.rev(product);
      const architecture = await truth.architecture(product);
      const pinned = pinnedOf(architecture);
      const page = MAIN_PAGE;
      const latest = await readings.latest(product);
      const offer = await truth.offer(product);
      const urls = new Set(offer.claims.flatMap((c) => (c.anchor?.kind === "url" ? [c.anchor.url] : [])));
      // The bet counts itself when its primary number is a tool's reading, or results by ref.
      const counted = primaryOf(offer.bet?.primary, Object.values(latest).flat());
      const byRef = await betCount(product, offer.bet);
      // What Tract would count the bet by, and from where, until the person accepts or changes it.
      const countProposal = offer.bet && !counted ? await proposalFor(product, offer.bet, { wait: true }) : null;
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
      const gtmOffer = linesOf(offer);
      const claims = [...new Map([...offer.claims, ...offer.pricingTiers, ...offer.held].map((c) => [c.id, c])).values()];
      const cards = resolveCards({ board: architecture, offer: gtmOffer, claims, assets: copy, readings: latest, results: totals, bet: byRef ? { n: byRef.n, tally: byRef.tally.map(({ on, n }) => ({ on, n })) } : null, pinned: new Set(pinned), flags: await flags.open(product, page), subjects: await truth.subjects(product) });
      // The lines the board draws: from what each card points at, and the facts each piece of copy cites.
      const factIds = new Set(claims.map((c) => c.id));
      const wires = wiresOf(cards, Object.fromEntries(copy.map((a) => [a.id, citedIds(`${a.title}\n${a.body}`).filter((id) => factIds.has(id))])));
      return {
        product,
        cards,
        wires,
        file: basename(await truth.fileOf(product)),
        architecture,
        subjects: await subjects(product, architecture),
        history,
        evidence: Object.fromEntries(await truth.evidence(product)),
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
        unshipped: unannounced(repo, copy.find((a) => a.kind === "changelog" && a.published)?.published?.on ?? null),
        said: await saidOf(product),
        threads: await threadsOf(product, copy),
        bet: offer.bet,
        commitCheck: hookInstalled(repo),
        waiting: await waiting(product),
        activity: await activity.list(product, { limit: 80 }),
        runs: await activity.runs(product, history),
        checks: await checks(product),
        count: await countChecks.get(product),
        trusted: (await activity.setting(product, "trust")) === "on",
        // How often each card changed today (since local midnight; Tract runs on the person's machine):
        // the cards that keep changing are the ones under-specified.
        heat: await activity.heat(product, new Date(new Date().setHours(0, 0, 0, 0)).toISOString()),
        rev,
        pinned,
        // When each piece of copy went live, what waits on a merge to, which post or channel brought
        // sign-ups, and whether to ask (once) where results show up.
        ...(await (async () => {
          const live = await liveSinceOf(product, copy);
          const merging = (await liveStore.stamps(product)).filter((x) => !x.since && x.pr).map((x) => x.asset);
          return { live, merging, channels: await channelsOf(product), askWhere: Object.keys(live).length > 0 && !(await liveStore.asked(product)), firstRun: await firstRunOf(product, copy, live, architecture, offer.bet) };
        })()),
        // Races on the open board: each arm's visits and sign-ups (or the bet's own kind) by ref, and who leads.
        races: racesOf(architecture, totals, countingFor(kindsOf(bindingOf(offer.bet))), (id) => Boolean(copy.find((a) => a.id === id && (a.published || a.delivered)))),
      };
    },

    things: (product) => thingsOf(product),

    portfolio: async (today = localDay()) => (await homeOf(today)).products,
    home: (today = localDay()) => homeOf(today),

    async state(o = {}) {
      const list = await truth.list();
      const entries = await rows.all(list, localDay());
      const products: ProductSummary[] = list.map((p) => ({ id: p.id, name: p.name, dir: p.dir, ...(entries.get(p.id)?.summary ?? { truthVersion: "", open: 0, claims: { verified: 0, stale: 0, removed: 0, unverified: 0 }, waiting: 0 }) }));
      // Lean: the menu only. Every find and person across every product stays on the server.
      if (o.lean) return { products, signals: [], entities: [], proposals: [], channels: channelInfo() };
      return {
        products,
        signals: await signal.signals(),
        entities: await signal.entities(),
        proposals: (await truth.proposals()).filter((p) => p.status === "open"),
        channels: channelInfo(),
      };
    },
    async portfolioRow(product, today = localDay()) {
      const p = (await truth.list()).find((x) => x.id === product);
      if (!p) throw new GtmError(`No product "${product}".`, 404, "unknown_product");
      const e = await rows.one(p, today);
      return { row: e.row, source: e.source, summary: { id: p.id, name: p.name, dir: p.dir, ...e.summary } };
    },
    close: () => db.close(),
    races: {
      // Read the board first, so a file from before the history moved to Postgres gives it up before an agent's fork lands in it.
      fork: async (product, o) => (await truth.architecture(product), forkCards({ db, product, file: await truth.fileOf(product), history: boardHistory }, o)),
      keep: async (product, race, arm, o = {}) => {
        const r = await keepArm({ db, product, file: await truth.fileOf(product), history: boardHistory }, race, arm, { out: o.out });
        await truth.yeses.record(product, "keep_race", race, arm, o.by ?? "app");
        return r;
      },
      undo: async (product, step) => undoRaceStep({ db, product, file: await truth.fileOf(product), history: boardHistory }, step),
    },
    frames: {
      fork: async (product, frame, o) => (await truth.architecture(product), forkFrame(await shipPlace(product), frame, o)),
      diff: async (product, frame, seen) => dryRun(await shipPlace(product), await shipInput(product, frame, seen)),
      ship: async (product, frame, o) => {
        const file = await truth.fileOf(product);
        const was = readDoc(file).assets;
        const r = await shipFrame(await shipPlace(product), await shipInput(product, frame, o.base), o);
        if (!r.ok) return r;
        const by = o.by ?? "app";
        await truth.yeses.record(product, "ship", frame, r.how, by);
        // Copy the ship carried an approval onto is approved by this yes.
        if (r.how === "apply") for (const [id, a] of Object.entries(readDoc(file).assets)) if (a.approved && a.approved.hash !== was[id]?.approved?.hash) await truth.yeses.record(product, "approve", id, a.approved.hash, by);
        // Shipped as a pull request: its copy goes live by itself when the pull request merges.
        if (r.how === "pr" && r.pr) await liveStore.onMerge(product, r.live, r.pr);
        return r;
      },
      undo: async (product, step) => undoShip(await shipPlace(product), step),
    },
    live: {
      ...liveStore,
      since: (product) => liveSinceOf(product),
      newest: async (product) => newestLive(Object.values(await liveSinceOf(product))),
      channels: (product) => channelsOf(product),
    },
    wide: {
      draft: async (product, ask, o) => {
        await truth.architecture(product);
        const offer = await truth.offer(product);
        const have = await truth.subjects(product);
        const taken = new Set(have.map((x) => x.id));
        const added: Subject[] = [];
        const customers: Customer[] = ask.customers.map((c) => {
          const known = (c.subject ? have.find((x) => x.id === c.subject) : null) ?? have.find((x) => x.name.trim().toLowerCase() === c.name.trim().toLowerCase());
          if (c.subject && !known) throw new GtmError(`No subject "${c.subject}". get_subjects lists them; give a name instead to add a new kind of customer.`, 400, "no_subject");
          if (known) return { subject: known.id, name: c.name.trim() || known.name, asks: c.asks.trim() || known.about || "" };
          const id = freeId(slug(c.name, "customer"), taken);
          taken.add(id);
          added.push({ id, kind: "audience", name: c.name.trim(), ...(c.asks.trim() ? { about: c.asks.trim() } : {}) });
          return { subject: id, name: c.name.trim(), asks: c.asks.trim() };
        });
        const site = ask.site?.trim() || siteInCopy((await assetsOf(product)).map((a) => `${a.body}\n${a.suggested?.body ?? ""}`));
        return goWide(await widePlace(product), { angle: ask.angle, customers, frames: ask.frames, product: offer.name, promise: offer.primaryPromise, site, ...(ask.drafts ? { drafts: ask.drafts } : {}) }, { ...o, subjects: added });
      },
      view: (product) => wideView(product),
      answer: async (product, o) => {
        const by = o.by ?? "app";
        const steps: string[] = [];
        const said: string[] = [];
        const view = await wideView(product);
        if (o.cut) {
          const r = await cutFrame(await widePlace(product), o.cut, localDay());
          await truth.yeses.record(product, "cut", o.cut, r.step, by);
          steps.push(r.step);
          said.push(r.said);
        }
        if (o.winner) {
          const offer = await truth.offer(product);
          const copy = await assetsOf(product);
          const success = (await countingOf(product)).success[0] ?? "signup";
          const r = await doubleDown(await widePlace(product), o.winner, { results: totalsByAsset(await outcomes.list(product)), success, product: offer.name, promise: offer.primaryPromise, site: siteInCopy(copy.map((a) => `${a.body}\n${a.suggested?.body ?? ""}`)) });
          await truth.yeses.record(product, "double_down", o.winner, r.step, by);
          steps.push(r.step);
          said.push(r.said);
        }
        // The call is answered for its day: home doesn't ask again until the person sets a new one.
        if (view?.day) await activity.setSetting(product, ASKED_KEY, view.day);
        return { said: said.join(". "), steps };
      },
      bringBack: async (product, frame, o = {}) => {
        const r = await bringBack(await widePlace(product), frame);
        await truth.yeses.record(product, "cut", frame, "back", o.by ?? "app");
        return r;
      },
      undo: async (product, step) => undoRaceStep(await widePlace(product), step),
      setDay: async (product, day) => {
        await activity.setSetting(product, DAY_KEY, day);
        await activity.setSetting(product, ASKED_KEY, null);
      },
      later: async (product) => {
        const until = new Date(Date.now() + LATER_DAYS * DAY_MS).toISOString().slice(0, 10);
        await activity.setSetting(product, DAY_KEY, until);
        return until;
      },
    },
    views: createViews(db),
    reviewRun: (product, run) =>
      createRunReviews(db, {
        runs: async (p) => activity.runs(p, await truth.history(p), 40),
        offer: (p) => truth.offer(p),
        assets: assetsOf,
        proposals: (p) => truth.proposals(p),
        changes: (p) => changes.list(p),
        board: (p) => truth.architecture(p),
      }).review(product, run),
  };
};
