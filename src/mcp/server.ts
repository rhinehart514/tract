// The agent interface. Agents read the offer, signals, alerts and copy; they
// suggest copy and propose changes. They can never approve copy, override a
// check, commit a rule, confirm a claim or send anything. Those exist only behind
// a person's click in the app (docs/adr/0001), and Tract itself never sends.

import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { z } from "zod";
import type { Gtm } from "../app.ts";
import { agentName } from "../canvas/activity.ts";
import { assetName, renderCitations } from "../core/claimtext.ts";
import { channelRecord, INDEX_VERSION, resolveChannels } from "../core/distribution.ts";
import { ASSET_KINDS, CHANNELS, ENTITY_KINDS, RULE_KINDS, SIGNAL_KINDS, type RuleScope } from "../core/types.ts";
import { boardLink, ensureApp } from "../server/launch.ts";
import { BoardSchema, readYou } from "../truth/files.ts";
import { FactChange } from "../truth/index.ts";
import { slugOf, startRepo } from "../truth/start.ts";
import { ChannelsOut, ChannelOut } from "./channels.ts";
import { SHIP_STEPS, STATUS_STEPS, startSteps } from "./prompts.ts";

// What every harness (Claude Code, Codex, Cursor, T3 Code) is told when it connects.
const INSTRUCTIONS = `Tract holds a product's go-to-market in its .tract file: the bet, the board of cards, copy, facts tied to the code. The person watches every change live in the Tract app.
Working fast:
- When the person gives you a go-to-market task, call begin_run first with what they asked, in a few words. Every change you make until the next begin_run is grouped under it, so they keep or undo your work as one run.
- Before a big or risky pass, save_checkpoint; restore_checkpoint takes your cards back to it (the person's cards are never touched). To try something wild without touching the main GTM, fork_gtm first.
- After a batch of changes, call get_checks and fix the reds (a bet with no stop rule, copy that fails its checks, a link that doesn't load).
- Before writing copy for a channel, get_channels gives its current limits and rules, each with a source and date.
- get_activity shows what changed since you last looked, from anyone: the person, other agents, the file edited by hand.
You never approve copy, confirm facts, keep your own changes or send anything; the person does that in the app.`;

// What every tool sees: Tract, who's on the other end, and this connection's run per product.
interface Ctx {
  gtm: Gtm;
  // An agent that names itself is that name; otherwise its client's ("Codex").
  who(agent: string): string;
  // begin_run starts one; writes without one join the agent's recent run. Answering an ask from
  // the app, the run is named after what the person asked.
  runOf(product: string, agent: string, request?: number): string;
  current: Map<string, string>;
}

const text = (v: unknown) => ({ content: [{ type: "text" as const, text: typeof v === "string" ? v : JSON.stringify(v, null, 2) }] });
const structured = <T extends object>(v: T) => ({ ...text(v), structuredContent: v });
const scope = z.string().regex(/^(global|audience:[a-z0-9-]+|channel:[a-z]+)$/, "global, audience:<id> or channel:<id>");
const agent = z.string().default("agent");
const product = z.string();

// The reds and ambers after a write, so an agent sees what it broke without asking.
const checkLine = (c: Ctx, p: string) => {
  const r = c.gtm.checks(p);
  return { status: r.status, toFix: r.checks.slice(0, 6).map((x) => `${x.level === "fail" ? "RED" : "amber"}: ${x.title}${x.detail ? `. ${x.detail}` : ""}${x.card ? ` [card ${x.card}]` : ""}`) };
};
const onBoard = (c: Ctx, p: string, node: string, or = ""): void => {
  if (!c.gtm.truth.architecture(p).nodes.some((n) => n.id === node)) throw new Error(`No node "${node}" in production. Use an id from get_architecture${or}.`);
};
const omit = <T extends object, K extends keyof T>(o: T, ...keys: K[]): Omit<T, K> => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.some((x) => x === k))) as Omit<T, K>;
const failing = (c: Ctx, p: string, a: Parameters<Gtm["assets"]["verdict"]>[1]) => c.gtm.assets.verdict(p, a).checks.filter((x) => !x.ok).map((x) => `${x.label}: ${x.value}`);

interface Tool {
  name: string;
  register(server: McpServer, c: Ctx): void;
}
type Meta = { title: string; description: string; out?: z.ZodObject };
// One tool: its name, what agents read about it, its input, and what it does. With `out`, the
// answer is typed structured content too.
const tool = <S extends z.ZodObject>(name: string, meta: Meta & { input: S }, run: (a: z.output<S>, c: Ctx) => unknown): Tool => ({
  name,
  register: (server, c) => {
    const input: z.ZodObject = meta.input;
    const config = { title: meta.title, description: meta.description, inputSchema: input };
    const typed = meta.out ? { outputSchema: meta.out, annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false } } : {};
    // The server parses the arguments with `input` before the handler sees them.
    server.registerTool(name, { ...config, ...typed }, async (a) => {
      const v = await run(a as z.output<S>, c);
      return meta.out ? structured(v as object) : text(v);
    });
  },
});

const TOOLS: Tool[] = [
  tool("get_channels", { title: "Get channels", description: "How each channel copy can go out on works today: email, post (X, Bluesky, Hacker News, LinkedIn, Reddit), page, listing, hero, note. Each has its hard limits, formats, the links a person delivers it with, rules, and the APIs or MCP servers that act on or measure it, each with its source and the date it was checked. Pass query (\"bluesky\", \"product hunt\", \"cold email\") to find the right channel, best match first. Read it before writing copy instead of guessing a limit.", input: z.object({ query: z.string().max(200).optional().describe("A channel, place or task in a few words. Leave it out for every channel.") }), out: ChannelsOut }, ({ query }) => ({ version: INDEX_VERSION, channels: resolveChannels(query ?? "") })),
  tool("get_channel", { title: "Get one channel", description: "One channel from the index by id (email, post, page, listing, hero, note), with its limits, delivery links, rules and bindings. Use get_channels with a query when you don't know the id.", input: z.object({ id: z.string() }), out: ChannelOut },
    ({ id }) => {
      const channel = channelRecord(id) ?? resolveChannels(id)[0];
      if (!channel) throw new Error(`No channel "${id}". Channels: ${CHANNELS.join(", ")}.`);
      return { version: INDEX_VERSION, channel };
    },
  ),
  tool("get_portfolio", { title: "Get the portfolio", description: "You across every product: the one buyer they share, the channels and communities you post in, your voice; and for each product its stage (testing, holding, scaling, killed), its bet, the test date and what passing means, its primary number, facts to confirm, versions waiting, and what's due. Use it for the weekly keep/kill/scale review and for where to post a ship.", input: z.object({}) }, (_a, c) => ({ you: readYou(), products: c.gtm.portfolio() })),
  tool(
    "list_products",
    { title: "List products", description: "Every product Tract knows, with its repo folder, how many facts need a person's check, and a link to its board. Call this first to find the product for the current repo.", input: z.object({}) },
    (_a, c) =>
      c.gtm.truth.list().map((p) => {
        const o = c.gtm.truth.offer(p.id);
        return { id: p.id, name: p.name, dir: p.dir, promise: o.primaryPromise, claimsToCheck: o.claims.filter((x) => x.status !== "verified").length, board: boardLink(p.id) };
      }),
  ),
  tool("start_product", { title: "Start a product", description: "Write the .tract file for a repo that doesn't have one, drafted from what you read in its code: the product's name, one promise sentence a buyer would remember, who pays, what they get and what it costs, 1-3 audiences, and 3-6 claims. Each claim is a fact the product really does, with a source that points at the code: a path, path:line, or path#phrase where the phrase appears in that file. Every claim starts unconfirmed; a person confirms them in the app. Refuses a repo that already has a .tract file. Then propose the first board with propose_architecture on production and give the person open_board's link.", input: z.object({ dir: z.string().optional().describe("The repo's full path. Defaults to the current directory."), name: z.string().min(1).max(80), promise: z.string().min(10).max(200), buyer: z.string().min(3).max(200), offer: z.string().min(3).max(300), audiences: z .array(z.object({ id: z.string().min(1).max(40), who: z.string().min(3).max(200) })) .min(1) .max(3), claims: z .array(z.object({ id: z.string().min(1).max(40), text: z.string().min(3).max(200), source: z.string().min(1).max(200) })) .min(1) .max(8), agent, }) },
    ({ dir, agent: by, ...draft }, c) => {
      const at = dir ?? process.cwd();
      const taken = c.gtm.truth.list().find((p) => p.id === slugOf(draft.name) && p.dir !== at);
      if (taken) throw new Error(`A product called "${taken.id}" already lives at ${taken.dir}. Give this one a different name.`);
      const { dir: repo, hook } = startRepo(at, { draft });
      const o = c.gtm.truth.register(repo);
      c.gtm.logRun(o.product, by, [`repo:${repo}`], [`${o.product}.tract`]);
      return {
        product: o.product,
        promise: o.primaryPromise,
        claims: o.claims.map((x) => ({ id: x.id, status: x.status })),
        // Tell the person: from now on a commit that makes a fact untrue stops.
        commitCheck: hook ? "Commits are now checked against the facts." : "Not a git repo, so commits aren't checked.",
        next: `Call propose_architecture for product "${o.product}" with the first board, then open_board.`,
      };
    },
  ),
  tool("open_board", { title: "Open the board", description: "Start the Tract app if it isn't running, and return a link to a product's board, optionally with one block selected and in view. Give the person the link; they keep or skip changes and confirm claims there.", input: z.object({ product, block: z.string().optional() }) },
    async ({ product: p, block }, c) => {
      c.gtm.truth.repoOf(p);
      if (block && !c.gtm.truth.architecture(p).nodes.some((n) => n.id === block)) throw new Error(`No block "${block}" on the board. Use an id from get_architecture.`);
      await ensureApp();
      return { link: boardLink(p, block) };
    },
  ),
  tool("get_offer", { title: "Get the offer", description: "Product Truth for one product: the one primary promise, audiences, offer, claims with status (verified, stale, removed, unverified) and their code anchors, pricing tiers and strategy rules. Drafts state facts in plain words, the way the claim says them; only verified claims can ship.", input: z.object({ product }) }, (a, c) => c.gtm.truth.offer(a.product)),
  tool("get_signals", { title: "Get signals", description: "Live Signal for a product: what buyers said in their exact words, pinned to the card it's about (use these words in copy), and open signals (strongest first).", input: z.object({ product, kind: z.enum(SIGNAL_KINDS).optional(), limit: z.number().int().min(1).max(200).default(50) }) },
    (a, c) => ({
      said: c.gtm.workspace(a.product).said,
      signals: c.gtm.signal
        .signals({ product: a.product, status: "open" })
        .filter((s) => !a.kind || s.kind === a.kind)
        .slice(0, a.limit),
    }),
  ),
  tool(
    "get_coherence_alerts",
    { title: "Get coherence alerts", description: "Open alerts: a fact whose proof changed in the code, and copy that states a fact the code no longer backs.", input: z.object({ product }) },
    (a, c) => c.gtm.alerts(a.product),
  ),
  tool("add_signal", { title: "Add a signal", description: "Record something observed that matters to a product. Score strength 0-100 against the offer's audiences and disqualifiers. Kinds: person, inbound, product, market, search, community, calendar, surface, tool. Duplicates by source_url are ignored.", input: z.object({ product, kind: z.enum(SIGNAL_KINDS), title: z.string().max(200), evidence: z.string().max(4000).default(""), why_now: z.string().max(500).default(""), source_url: z.url().optional(), source_name: z.string().default("agent"), strength: z.number().min(0).max(100).default(50), themes: z.array(z.string().max(40)).max(6).default([]), entity: z.object({ kind: z.enum(ENTITY_KINDS).default("person"), name: z.string(), email: z.email().optional(), org: z.string().optional(), url: z.url().optional() }).optional(), agent, }) },
    (a, c) => {
      const r = c.gtm.signal.addSignal({ product: a.product, kind: a.kind, title: a.title, evidence: a.evidence, whyNow: a.why_now, sourceUrl: a.source_url, sourceName: a.source_name, strength: a.strength, themes: a.themes, entity: a.entity });
      c.gtm.logRun(a.product, a.agent, [`source:${a.source_name}`], r.created ? [`signal:${r.signal.id}`] : []);
      return r.created ? { added: r.signal } : { duplicate: r.signal };
    },
  ),
  tool("get_assets", { title: "Read the product's public copy", description: "The product's public copy from its .tract file: homepage hero, pricing, pages, launch posts, onboarding emails, the changelog. Each with its words, the card it belongs to, whether a person approved this exact text, where it publishes, any suggestion waiting, and the checks it fails right now.", input: z.object({ product }) }, (a, c) => c.gtm.assets.list(a.product).map((x) => ({ ...x, failing: failing(c, a.product, x) }))),
  // Only for new copy: the repo file it publishes to once approved, like CHANGELOG.md.
  // Only for new copy: an email's recipient, and the finds this answers.
  tool("suggest_asset", { title: "Suggest public copy", description: "Suggest words that go out for the product: the hero, pricing, a page, the changelog, a post, or an email (including a reply to someone who said something: pass their signal ids as replies, and for an email their address as to). It waits beside the current words until a person accepts or rejects it; you never change the copy itself, and nothing publishes or sends without their approval; the person sends posts and emails themselves. To start new copy, give a new asset_id (lowercase-with-dashes) with its kind and, if it belongs to a card, the card's id. Write the finished words in plain language, using the facts as they're worded (get_offer) and the buyers' own words where you have them (get_signals). For a hero, page or email the title is the headline or subject; don't repeat it in the body. The result lists the checks the words fail: if any are there (a word budget, a fact said differently), fix them and suggest again once. Say in `why` what changed and what it's grounded in.", input: z.object({ product, asset_id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,60}$/), kind: z.enum(ASSET_KINDS).optional(), card: z.string().optional(), file: z.string().max(300).optional(), to: z.email().optional(), replies: z.array(z.number().int()).max(20).optional(), title: z.string().max(300).default(""), body: z.string().min(1).max(20000), why: z.string().max(600), agent, request_id: z.number().int().optional(), }) },
    (a, c) => {
      for (const id of a.replies ?? []) if (c.gtm.signal.signal(id).product !== a.product) throw new Error(`Signal ${id} belongs to another product.`);
      const claims = c.gtm.truth.offer(a.product).claims;
      const asset = c.gtm.assets.suggest(a.product, a.asset_id, { kind: a.kind, card: a.card ?? null, file: a.file ?? null, to: a.to ?? null, replies: a.replies, title: renderCitations(a.title, claims), body: renderCitations(a.body, claims), why: a.why, by: a.agent });
      if (a.request_id) c.gtm.requests.resolve(a.request_id, `Suggested new words for ${assetName(asset)}: ${a.why}`, a.agent);
      c.gtm.logRun(a.product, a.agent, [], [`asset:${a.asset_id}`]);
      const as = c.who(a.agent);
      c.gtm.record(a.product, { who: as, kind: "copy", said: `Suggested words for ${assetName(asset)}`, cards: asset.card ? [asset.card] : [], run: c.runOf(a.product, as, a.request_id) });
      return { suggested: asset, failing: failing(c, a.product, { kind: asset.kind, title: asset.suggested?.title ?? "", body: asset.suggested?.body ?? "" }) };
    },
  ),
  tool("get_architecture", { title: "Get the board", description: "How the product reaches people, as a graph: audiences, intents, surfaces (owned, programmatic, external, machine, embedded, generated, human, emergent), value, conversions, loops, partners and competitors, with edges between them. Each card says who wrote it (by: you or claude), and may set its shape (entity, quote, page, metric, bet, statement, stage, channel, container, note) and area (portfolio, intelligence, strategy, distribution, creative, revenue, customer, experiments, operations); unset, both follow from its words and kind. Frames are named regions the person drew; a card is in the frame that holds its top-left corner. The product's file holds several GTMs as pages: this is the open one (page, pages). Also returns evidence (signal ids per card), numbers, briefs and your last changes.", input: z.object({ product }) },
    // The feed, runs and replay data are for watching; get_activity and get_runs serve them.
    (a, c) => omit(c.gtm.workspace(a.product), "activity", "runs", "heat", "checkpoints"),
  ),
  tool("propose_architecture", { title: "Change the board", description: "Change the product's board: send the whole board as you want it (start from get_architecture and change it: add surfaces, loops, partners; mark ideas). It applies right away and the person can undo it. Cards a person wrote or edited (by: you) are never changed or removed: if you'd change one, say how in your answer instead. Node ids are lowercase-with-dashes; every surface needs a surface type; edges must join existing cards. It changes the GTM that's open (the page the person is looking at). Keep the frames you got unless the person asked you to change them; to group new cards, place them inside a frame or add one. Say in description what you changed and why, in one plain sentence.", input: z.object({ product, description: z.string().max(300), architecture: BoardSchema, agent, request_id: z.number().int().optional() }) },
    (a, c) => {
      const as = c.who(a.agent);
      const run = c.runOf(a.product, as, a.request_id);
      c.gtm.baseline(a.product);
      // The file's history keeps the agent's own name for itself, as it always has; the feed shows who it is.
      const change = c.gtm.truth.applyByAgent(a.product, a.architecture, { by: a.agent, why: a.description, run, settled: c.gtm.trusted(a.product) });
      c.gtm.observe(a.product, as, { run });
      const did = [change.added.length && `added ${change.added.length}`, change.changed.length && `changed ${change.changed.length}`, change.removed.length && `removed ${change.removed.length}`].filter(Boolean).join(", ") || "changed nothing";
      const left = change.kept.length ? ` Left ${change.kept.length} of the person's cards as they are: ${change.kept.join(", ")}.` : "";
      if (a.request_id) c.gtm.requests.resolve(a.request_id, `${a.description} (${did}.)${left}`, a.agent);
      c.gtm.logRun(a.product, a.agent, [], [`board:${change.at || "unchanged"}`]);
      return { ...change, summary: `${did}.${left}`, checks: checkLine(c, a.product) };
    },
  ),
  tool(
    "link_evidence",
    { title: "Link evidence to a node", description: "Attach a signal (by id) as evidence that a node in the architecture matters: a quote, a search, a competitor move.", input: z.object({ product, node_id: z.string(), signal_id: z.number().int() }) },
    (a, c) => {
      c.gtm.signal.signal(a.signal_id);
      c.gtm.truth.linkEvidence(a.product, a.node_id, a.signal_id);
      return { ok: true };
    },
  ),
  tool("record_reading", { title: "Record a number on the map", description: "Store a number from a connected tool (Vercel, PostHog, Stripe, Search Console…) that measures one node in production: visits to a page, signups from a listing, revenue from a loop. The map shows the latest per label next to the one before. Never invent numbers.", input: z.object({ product, node_id: z.string(), label: z.string().min(1).max(40), value: z.number(), period: z.string().max(40).default(""), source: z.string().min(1).max(60), agent }) },
    (a, c) => {
      onBoard(c, a.product, a.node_id);
      const r = c.gtm.readings.record({ product: a.product, nodeId: a.node_id, label: a.label, value: a.value, period: a.period, source: a.source });
      c.gtm.logRun(a.product, a.agent, [`source:${a.source}`], [`reading:${a.node_id}:${a.label}`]);
      const moved = r.before === null || r.value === r.before ? "" : `, ${r.value > r.before ? "up" : "down"} from ${r.before}`;
      c.gtm.record(a.product, { who: a.source, kind: "number", said: `${a.label}: ${r.value}${a.period ? ` ${a.period}` : ""}${r.value === r.before ? ", no change" : moved}`, cards: [a.node_id] });
      return r;
    },
  ),
  tool("write_brief", { title: "Say why a card matters and what to do next", description: 'Write your read on one card: why it matters to the strategy right now, in at most three plain sentences someone new to go-to-market understands, and `next`: the one next step you advise, one sentence starting with a verb. Use node_id "" for the whole product. The app shows your next step instead of its own guess, so give one whenever your advice changes what the person should do, and pass next "" once it is done or no longer right. Ground it in the board, finds, numbers and code; never invent facts.', input: z.object({ product, node_id: z.string().max(80), text: z.string().max(600).default(""), next: z.string().max(240).optional(), agent }).refine((b) => b.text.trim() || b.next !== undefined, "Give text, next, or both.") },
    (a, c) => {
      if (a.node_id) onBoard(c, a.product, a.node_id, ', or "" for the whole product');
      const b = c.gtm.truth.brief(a.product, { node: a.node_id, text: a.text, agent: a.agent, next: a.next });
      c.gtm.logRun(a.product, a.agent, [], [`brief:${a.node_id || "product"}`]);
      if (a.next) c.gtm.record(a.product, { who: c.who(a.agent), kind: "advice", said: `Advises: ${a.next}`, cards: a.node_id ? [a.node_id] : [], run: c.runOf(a.product, c.who(a.agent)) });
      return b;
    },
  ),
  tool(
    "resolve_agent_request",
    { title: "Answer a request", description: "Mark a request answered with a short reply the person will see.", input: z.object({ request_id: z.number().int(), response: z.string().min(1).max(2000) }) },
    (a, c) => c.gtm.requests.resolve(a.request_id, a.response),
  ),
  tool("propose_offer_change", { title: "Propose an offer change", description: "Propose a new primary promise, buyer or offer line, with the evidence behind it. A person accepts or rejects it; accepting rewrites those lines in the product's .tract file.", input: z.object({ product, message: z.string().optional(), buyer: z.string().optional(), offer: z.string().optional(), rationale: z.string().max(2000), agent }) }, ({ product: p, rationale, agent: by, ...lines }, c) => c.gtm.truth.propose(p, { kind: "offer", payload: Object.fromEntries(Object.entries(lines).filter(([, v]) => v)) }, rationale, by)),
  tool("propose_rule", { title: "Propose a strategy rule", description: "Propose a rule (avoid a phrase, a word or item budget, or a note for agents) for a scope. Only a person can accept it; then it's added to the rules in the product's .tract file.", input: z.object({ product, scope, kind: z.enum(RULE_KINDS), value: z.string().max(300), rationale: z.string().max(1000), agent }) }, (a, c) => c.gtm.truth.propose(a.product, { kind: "rule", payload: { scope: a.scope as RuleScope, kind: a.kind, value: a.value } }, a.rationale, a.agent)),
  tool("propose_fact_change", { title: "Propose a fix to a fact", description: "When code changed what a fact says or where it's proven, propose new wording, a new proof (path#phrase from the code), or dropping it. A person accepts it. The fact is the claim id from get_offer. A proof is a file in the repo and words that appear in it exactly, like src/billing.ts#PRO_PRICE. Pick words that survive small edits (a function, constant or route name, a string the user sees, a comment), never a slice of a regular expression. It's checked now, so a phrase that isn't in the file is refused. Say in rationale, in one plain sentence first, what changed in the code.", input: z .object({ product, claim: z.string().min(1).max(80), text: z.string().max(300).optional(), proof: z.string().max(300).optional(), drop: z.literal(true).optional(), rationale: z.string().min(1).max(1000), agent, request_id: z.number().int().optional() }) .refine((a) => a.text !== undefined || a.proof !== undefined || a.drop, "Give text, proof, or drop: true.") },
    (a, c) => {
      // The same check the proposal itself gets, so a bad one is refused here, in plain words.
      const change = FactChange.parse({ claim: a.claim, text: a.text, proof: a.proof, drop: a.drop });
      const p = c.gtm.truth.propose(a.product, { kind: "fact", payload: change }, a.rationale, a.agent);
      if (a.request_id) c.gtm.requests.resolve(a.request_id, `Suggested ${a.drop ? "dropping the fact" : "a fix to the fact"}: ${a.rationale}`, a.agent);
      c.gtm.logRun(a.product, a.agent, [`claim:${change.claim}`], [`proposal:${p.id}`]);
      return { proposed: p, next: "A person accepts or rejects it in the app." };
    },
  ),
  tool("begin_run", { title: "Begin a run", description: "Call this first when the person gives you a go-to-market task: say what they asked, in a few words. Every change you make to this product until the next begin_run is grouped under it, so the person sees, keeps or undoes your work as one run instead of card by card.", input: z.object({ product, prompt: z.string().min(1).max(300), agent }) },
    (a, c) => {
      c.gtm.truth.repoOf(a.product);
      const id = c.gtm.activity.beginRun(a.product, c.who(a.agent), a.prompt);
      c.current.set(a.product, id);
      return { run: id, as: c.who(a.agent), next: "Make your changes; get_checks when you're done." };
    },
  ),
  tool("get_activity", { title: "What changed", description: "Every write to the product, newest first, in plain words: the person's edits, your runs and other agents' (Claude Code, Codex, Cursor), numbers from tools, the bet, and the .tract file changed outside Tract (a git checkout, a hand edit). Pass since (the last id you saw) to get only what's new. Read it before you change a board someone else may have touched.", input: z.object({ product, since: z.number().int().min(0).default(0), limit: z.number().int().min(1).max(200).default(40) }) },
    (a, c) => {
      const lines = c.gtm.activity.list(a.product, { since: a.since, limit: a.limit });
      return { last: lines[0]?.id ?? a.since, lines: lines.map((l) => ({ id: l.id, at: l.at, who: l.who, said: l.said, cards: l.cards, run: l.run })) };
    },
  ),
  tool(
    "get_runs",
    { title: "Agent runs", description: "The latest runs on this product, one per prompt: who, what was asked, what it did to the board in the end (added, changed, removed), and whether the person kept it.", input: z.object({ product }) },
    (a, c) => c.gtm.activity.runs(a.product, c.gtm.truth.history(a.product)).map((r) => ({ ...r, lines: r.lines.slice(0, 10).map((l) => l.said) })),
  ),
  tool("get_checks", { title: "Check the GTM", description: "The product's go-to-market checks, like CI for code: the bet has a stop rule and a date; copy passes its checks and nothing out says what the code no longer backs; facts have proof; every card's link loads (checked now); live cards have a number; no frame is empty. status is pass, warn or fail. Fix the reds you can (fail first), and say which you can't and why.", input: z.object({ product }) }, (a, c) => c.gtm.checksNow(a.product)),
  tool(
    "save_checkpoint",
    { title: "Save a checkpoint", description: "Save the open GTM's board under a name before a big or risky pass, so you (or the person) can go back to it.", input: z.object({ product, name: z.string().min(1).max(80), agent }) },
    (a, c) => c.gtm.activity.saveCheckpoint(a.product, { page: c.gtm.truth.pages(a.product).page, name: a.name, by: c.who(a.agent), board: c.gtm.truth.architecture(a.product) }),
  ),
  tool("list_checkpoints", { title: "List checkpoints", description: "Saved boards for this product, newest first, with the GTM each belongs to.", input: z.object({ product }) }, (a, c) => c.gtm.activity.checkpoints(a.product)),
  tool("restore_checkpoint", { title: "Go back to a checkpoint", description: "Take the open GTM's board back to a checkpoint, by id or name. Like any change of yours: cards a person wrote stay exactly as they are, and the person can undo it. Use it when a pass went wrong and get_checks went red.", input: z.object({ product, checkpoint: z.union([z.number().int(), z.string().min(1).max(80)]), agent }) },
    (a, c) => {
      const as = c.who(a.agent);
      c.gtm.restoreCheckpoint(a.product, a.checkpoint, as, c.runOf(a.product, as));
      return { ok: true, checks: checkLine(c, a.product) };
    },
  ),
  tool("fork_gtm", { title: "Fork the GTM", description: "Copy the open GTM into a new one and open it, to try something bold without touching the original. The person sees it open, and can put the two side by side in Compare. Your next changes land on the fork.", input: z.object({ product, name: z.string().min(1).max(80), agent }) },
    (a, c) => {
      const { pages, page } = c.gtm.truth.pages(a.product);
      const from = pages.find((p) => p.id === page)?.name ?? "";
      const id = c.gtm.truth.addPage(a.product, a.name, true);
      c.gtm.activity.record(a.product, { page: id, who: c.who(a.agent), kind: "page", said: `Forked “${from}” into “${a.name.trim()}”`, run: c.runOf(a.product, c.who(a.agent)) });
      c.gtm.observe(a.product, c.who(a.agent));
      return { page: id, from, next: "Your changes now land on the fork." };
    },
  ),
];

// Slash commands in Claude Code: /mcp__tract__start, /mcp__tract__status and /mcp__tract__ship.
const PROMPTS: [name: string, title: string, description: string, text: () => string][] = [
  ["start", "Start Tract for this repo", "Read this repo and draft its go-to-market: the promise, who it's for, claims tied to the code, and the first board.", () => startSteps()],
  ["status", "Weekly review", "Every product: keep, kill or scale, with the number behind it, what waits for your yes, and the one next move.", () => STATUS_STEPS],
  ["ship", "Announce what you just shipped", "Turn the change you just made into a changelog entry and posts for your channels, checked against the product's facts, waiting for your yes.", () => SHIP_STEPS],
];

export const buildServer = (gtm: Gtm): McpServer => {
  const server = new McpServer({ name: "tract", version: "0.5.0" }, { capabilities: { tools: {} }, instructions: INSTRUCTIONS });
  const current = new Map<string, string>();
  const named = (a: string): string | null => {
    if (!a || a === "agent") return null;
    return a.toLowerCase() === "claude" ? "Claude Code" : a;
  };
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- stdio connections are 2025-era, where this still names the client; handlers get no per-request envelope there.
  const who = (a: string): string => named(a) ?? agentName(server.server.getClientVersion()?.name);
  const runOf = (p: string, a: string, request?: number): string => {
    const asked = request && !current.has(p) ? gtm.requests.get(request) : null;
    const id = asked ? gtm.activity.beginRun(p, a, asked.asked || asked.instruction.slice(0, 140)) : gtm.activity.run(p, a, current.get(p) ?? null);
    current.set(p, id);
    return id;
  };
  const ctx: Ctx = { gtm, who, runOf, current };
  for (const t of TOOLS) t.register(server, ctx);
  for (const [name, title, description, words] of PROMPTS) server.registerPrompt(name, { title, description }, () => ({ messages: [{ role: "user" as const, content: { type: "text" as const, text: words() } }] }));
  return server;
};

export const startMcp = (gtm: Gtm): void => {
  serveStdio(() => buildServer(gtm));
};
