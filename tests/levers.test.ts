// The two code levers: changing the product (a pull request Claude prepares in the product's repo,
// in a fresh worktree, merged by the person) and proving facts against the code. Driven by a fake
// query() stream, a real temp repo with a local bare origin, and a fake gh that writes down what it
// was asked. Never a real repo, never a real GitHub.

import { existsSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Options, SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { testCommandOf } from "../src/canvas/changes.ts";
import { BUDGETS_USD, CHANGERS, MODELS, bashAllowed, changePolicy, createAgentRunner, type AgentRunner, type QueryFn } from "../src/canvas/runner.ts";
import { buildServer } from "../src/mcp/server.ts";
import { memoryStore } from "../src/shared/store.ts";
import { fakeGh, git, kitshop } from "./kitshop.ts";

const P = "kitshop";

const base = { uuid: "00000000-0000-0000-0000-000000000000", session_id: "s", parent_tool_use_id: null };
const toolUse = (name: string, input: Record<string, unknown> = {}) => ({ ...base, type: "assistant", message: { content: [{ type: "tool_use", id: "t1", name, input }] } }) as unknown as SDKMessage;
const result = (over: Record<string, unknown>) =>
  ({ ...base, type: "result", subtype: "success", is_error: false, duration_ms: 4200, duration_api_ms: 4000, num_turns: 3, result: "", total_cost_usd: 0.42, usage: {}, modelUsage: {}, permission_denials: [], stop_reason: null, ...over }) as unknown as SDKMessage;
const fake = (script: (o: Options) => AsyncGenerator<SDKMessage>) => {
  const seen: Options[] = [];
  const query: QueryFn = ({ options = {} }) => {
    seen.push(options);
    return script(options);
  };
  return { query, seen };
};
const allowed = async (o: Options, tool: string, input: Record<string, unknown>) => (await o.canUseTool?.(tool, input, { signal: new AbortController().signal, toolUseID: "t" } as never))?.behavior;

let gtm: Gtm;
let dir: string;
let origin: string;
beforeEach(async () => {
  ({ dir, origin } = kitshop());
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
  await gtm.truth.register(dir);
  await gtm.truth.setBet(P, { stage: "testing", says: "Homeowners with mice will pay $295 to find where they get in", primary: "Kits sold", test: { by: "2027-02-15", pass: "10 kits sold" }, log: [] });
});
afterEach(async () => {
  delete process.env.TRACT_GH;
  await gtm.close();
});

const runnerWith = (query: QueryFn): AgentRunner => {
  const r = createAgentRunner(gtm.requests, gtm.connectors, { dir: ":memory:", sqlite: ":memory:" }, { query });
  if (!r) throw new Error("no runner");
  return r;
};

const REF_CHANGE = { title: "Carry ?ref= through checkout to Stripe", change: "Keep the landing page's ref and send it with the checkout form; set client_reference_id on the Stripe session in src/checkout.php.", why: "No sale can be traced to a reply today: the ref is dropped before checkout.", card: "checkout", by: "you" };

describe("Changing the product", () => {
  it("prepares a pull request in a fresh worktree, leaving the person's copy and the default branch alone", async () => {
    const gh = fakeGh();
    const mainBefore = git(origin, "rev-parse", "refs/heads/main");
    // The person's copy as it is: their branch, an edit Tract made to the .tract file (the bet), their notes.
    const statusBefore = git(dir, "status", "--porcelain");
    const tractBefore = readFileSync(join(dir, "kitshop.tract"), "utf8");
    const { query, seen } = fake(async function* (o) {
      const work = o.cwd ?? "";
      // What a real run does: read, edit a file in its copy. It also tries the .tract file, which Tract puts back.
      yield toolUse("Read", { file_path: join(work, "src/checkout.php") });
      writeFileSync(join(work, "src/checkout.php"), readFileSync(join(work, "src/checkout.php"), "utf8").replace("'metadata' => ['offer' => 'kit'],", "'metadata' => ['offer' => 'kit', 'ref' => $post['ref'] ?? ''],\n        'client_reference_id' => $post['ref'] ?? null,"));
      writeFileSync(join(work, "kitshop.tract"), "tampered\n");
      yield toolUse("Edit", { file_path: join(work, "src/checkout.php") });
      yield result({ structured_output: { title: "Carry ?ref= through checkout to Stripe", summary: "src/checkout.php: the session carries the ref as client_reference_id and metadata.ref.", tested: "No test command is declared; read the diff." } });
    });
    const runner = runnerWith(query);
    const c = await gtm.changes.propose(P, REF_CHANGE);
    const started = await gtm.changes.start(c.id, runner);
    expect(started.status).toBe("running");
    await gtm.changes.settled(c.id);
    const done = await gtm.changes.get(c.id);
    expect(done).toMatchObject({ status: "waiting", pr: { url: "https://github.com/example/kitshop/pull/12", base: "main" }, costUsd: 0.42, error: "" });
    expect(done.pr?.branch).toMatch(/^tract\/change-\d+-\d+-carry-ref-through-checkout-to-stripe$/);

    // The run: Sonnet, $2 cap, write tools only inside a copy that isn't the person's, no MCP at all.
    const o = seen[0] ?? {};
    expect(o.model).toBe(MODELS.change);
    expect(o.maxBudgetUsd).toBe(BUDGETS_USD.change);
    expect(BUDGETS_USD.change).toBe(2);
    expect(o.tools).toEqual(CHANGERS);
    expect(o.mcpServers).toEqual({});
    expect(o.settingSources).toEqual([]);
    expect(o.cwd).not.toBe(dir);
    expect(existsSync(o.cwd ?? "")).toBe(false); // removed after
    expect(await allowed(o, "Edit", { file_path: join(o.cwd ?? "", "src/checkout.php") })).toBe("allow");
    expect(await allowed(o, "Edit", { file_path: join(dir, "src/checkout.php") })).toBe("deny");
    expect(await allowed(o, "Write", { file_path: join(o.cwd ?? "", "kitshop.tract") })).toBe("deny");
    expect(await allowed(o, "Read", { file_path: "/etc/hosts" })).toBe("deny");
    expect(await allowed(o, "Bash", { command: "git push origin HEAD:main" })).toBe("deny");
    expect(await allowed(o, "Bash", { command: "git diff" })).toBe("allow");
    expect(await allowed(o, "WebFetch", { url: "https://example.com" })).toBe("deny");
    expect(await allowed(o, "mcp__tract__resolve_agent_request", {})).toBe("deny");

    // Origin's main is exactly where it was; Tract's branch holds the change and not the .tract edit.
    expect(git(origin, "rev-parse", "refs/heads/main")).toBe(mainBefore);
    const branch = done.pr?.branch ?? "";
    expect(git(origin, "show", `${branch}:src/checkout.php`)).toContain("client_reference_id");
    expect(git(origin, "show", `${branch}:kitshop.tract`)).not.toContain("tampered");
    expect(git(origin, "diff", "--name-only", "main", branch)).toBe("src/checkout.php");
    // The person's copy: same branch, their file still there, nothing changed, no worktree or branch left behind.
    expect(git(dir, "rev-parse", "--abbrev-ref", "HEAD")).toBe("my-work");
    expect(readFileSync(join(dir, "notes.txt"), "utf8")).toBe("mine\n");
    expect(readFileSync(join(dir, "src/checkout.php"), "utf8")).not.toContain("client_reference_id");
    expect(git(dir, "status", "--porcelain")).toBe(statusBefore);
    expect(readFileSync(join(dir, "kitshop.tract"), "utf8")).toBe(tractBefore);
    expect(git(dir, "worktree", "list").split("\n")).toHaveLength(1);
    expect(git(dir, "branch", "--list", "tract/*")).toBe("");

    // gh opened one pull request against main from Tract's branch, and never merged or reviewed.
    const asked = gh.asked();
    expect(asked.filter((l) => l.startsWith("pr create"))).toHaveLength(1);
    expect(asked.find((l) => l.startsWith("pr create"))).toMatch(new RegExp(`^pr create --head ${branch} --base main `));
    expect(asked.some((l) => /^(pr merge|pr review|api)\b/.test(l))).toBe(false);
    // Its description ties it to the bet and the evidence, says what it cost and that merging is the yes.
    const body = gh.bodies();
    expect(body).toContain("Homeowners with mice will pay $295");
    expect(body).toContain("the ref is dropped before checkout");
    expect(body).toContain("Every fact in the .tract file still holds.");
    expect(body).toContain("$0.42 (cap $2.00)");
    expect(body).toContain("Merging this is your yes. Tract never merges");

    // The run is an agent request with its steps and cost, answered with the link.
    const req = await gtm.requests.get(done.request ?? 0);
    expect(req).toMatchObject({ status: "done", costUsd: 0.42, model: MODELS.change, selection: ["checkout"] });
    expect(req.response).toContain("https://github.com/example/kitshop/pull/12");
    expect(req.steps).toContain("Changing the code");

    // It waits on the person's merge, on the card it serves.
    const item = (await gtm.waiting(P)).find((t) => t.kind === "change");
    expect(item).toMatchObject({ title: "Waiting on your merge: Carry ?ref= through checkout to Stripe", ref: { change: c.id, card: "checkout", url: "https://github.com/example/kitshop/pull/12" } });
    expect(item?.sub).toContain("prepared for $0.42");

    // Still open: nothing moves. Merged: done, and off the list.
    expect(await gtm.changes.refresh(P)).toEqual([]);
    gh.state("MERGED");
    expect((await gtm.changes.refresh(P)).map((x) => x.status)).toEqual(["merged"]);
    expect((await gtm.waiting(P)).some((t) => t.kind === "change")).toBe(false);
    await expect(gtm.changes.start(c.id, runner)).rejects.toThrow(/already merged/);
  });

  it("a change that makes the bet countable is the count decision, not a second one", async () => {
    // A change about something else stays its own decision.
    await gtm.changes.propose(P, REF_CHANGE);
    const before = await gtm.waiting(P);
    expect(before.find((t) => t.id === "count")?.ref?.change).toBeUndefined();
    expect(before.filter((t) => t.kind === "change")).toHaveLength(1);

    const c = await gtm.changes.propose(P, { title: "Count kits sold without a tool", change: "Write each paid checkout to a public weekly count.", why: "Nothing counts kits sold today.", by: "Claude" });
    const after = await gtm.waiting(P);
    const count = after.find((t) => t.id === "count");
    expect(count).toMatchObject({ kind: "count", title: "Change the product: Count kits sold without a tool", ref: { change: c.id } });
    expect(count?.sub).toContain("Or count it by hand on the bet.");
    expect(after.filter((t) => t.kind === "change").map((t) => t.ref?.change)).not.toContain(c.id);
    expect(after.filter((t) => t.kind === "change")).toHaveLength(1);
  });

  it("says what's missing before anything runs", async () => {
    const { query, seen } = fake(async function* () {
      yield result({});
    });
    const runner = runnerWith(query);
    fakeGh("none");
    const c = await gtm.changes.propose(P, REF_CHANGE);
    await expect(gtm.changes.start(c.id, runner)).rejects.toThrow(/gh tool isn't installed/);
    expect(await gtm.changes.get(c.id)).toMatchObject({ status: "failed" });
    expect((await gtm.waiting(P)).find((t) => t.kind === "change")).toMatchObject({ title: "Couldn't prepare: Carry ?ref= through checkout to Stripe" });
    fakeGh("signed-out");
    await expect(gtm.changes.start(c.id, runner)).rejects.toThrow(/isn't signed in/);
    fakeGh();
    git(dir, "remote", "remove", "origin");
    await expect(gtm.changes.start(c.id, runner)).rejects.toThrow(/no remote called origin/);
    await expect(gtm.changes.start(c.id, null)).rejects.toThrow(/needs Claude Code/);
    expect(seen).toHaveLength(0);
  });

  it("stops at its spend cap, keeps the cost, and pushes nothing", async () => {
    const gh = fakeGh();
    const { query } = fake(async function* (o) {
      writeFileSync(join(o.cwd ?? "", "src/checkout.php"), "half done\n");
      yield result({ subtype: "error_max_budget_usd", is_error: true, total_cost_usd: 2.01, errors: [] });
    });
    const c = await gtm.changes.propose(P, REF_CHANGE);
    await gtm.changes.start(c.id, runnerWith(query));
    await gtm.changes.settled(c.id);
    const done = await gtm.changes.get(c.id);
    expect(done).toMatchObject({ status: "failed", costUsd: 2.01 });
    expect(done.error).toMatch(/spend cap \(\$2\.00\)/);
    expect(git(origin, "branch", "--list")).toBe("* main");
    expect(gh.asked().some((l) => l.startsWith("pr create"))).toBe(false);
    expect(git(dir, "worktree", "list").split("\n")).toHaveLength(1);
    expect((await gtm.requests.get(done.request ?? 0)).status).toBe("failed");
  });

  it("fails plainly when the run changed nothing", async () => {
    fakeGh();
    const { query } = fake(async function* () {
      yield result({ structured_output: { title: "Nothing", summary: "It already does this.", tested: "" } });
    });
    const c = await gtm.changes.propose(P, REF_CHANGE);
    await gtm.changes.start(c.id, runnerWith(query));
    await gtm.changes.settled(c.id);
    expect(await gtm.changes.get(c.id)).toMatchObject({ status: "failed", error: "Claude didn't change any code. It already does this." });
  });

  it("an agent can propose one; only the person starts it", async () => {
    const t = Object.fromEntries(Object.entries((buildServer(gtm) as unknown as { _registeredTools: Record<string, { handler: (a: unknown) => Promise<unknown> }> })._registeredTools));
    expect(Object.keys(t)).toContain("propose_code_change");
    // Nothing an agent holds starts, merges or opens a change.
    expect(Object.keys(t).filter((n) => /code|pull|merge|start/.test(n) && n !== "propose_code_change" && n !== "start_product")).toEqual([]);
    await expect(t.propose_code_change?.handler({ product: P, title: "Weekly email outside the map", change: "Offer the saved-search email on every job page.", why: "Visitors don't come back.", card: "nope", agent: "claude" })).rejects.toThrow(/No card "nope"/);
    await t.propose_code_change?.handler({ product: P, title: REF_CHANGE.title, change: REF_CHANGE.change, why: REF_CHANGE.why, agent: "claude" });
    const [c] = await gtm.changes.list(P);
    expect(c).toMatchObject({ status: "proposed", proposedBy: "Claude Code" });
    const item = (await gtm.waiting(P)).find((x) => x.kind === "change");
    expect(item).toMatchObject({ title: `Change the product: ${REF_CHANGE.title}`, ref: { change: c?.id } });
    expect(item?.sub).toContain("merging it is your yes");
    // The same change again is the same proposal; letting it go takes it off the list.
    await t.propose_code_change?.handler({ product: P, title: REF_CHANGE.title, change: REF_CHANGE.change, why: REF_CHANGE.why, agent: "claude" });
    expect(await gtm.changes.list(P)).toHaveLength(1);
    await gtm.changes.dismiss(c?.id ?? 0);
    expect((await gtm.waiting(P)).some((x) => x.kind === "change")).toBe(false);
  });
});

describe("A code change's limits", () => {
  it("lets git read and stage, and the declared test command run, and nothing else", () => {
    for (const ok of ["git status", "git diff", "git diff --stat HEAD", "git log -5 --oneline", "git show HEAD~1", "git add src/checkout.php", "git grep client_reference_id"]) expect(bashAllowed(ok, null)).toBe(true);
    for (const no of ["git commit -m x", "git push origin main", "git checkout main", "git reset --hard", "git config user.name x", "git -C / status", "git diff --output=/tmp/x", "git diff --no-index /etc/hosts a", "git status; rm -rf ~", "git log | sh", "git show $(whoami)", "rm -rf src", "curl https://example.com", "npm test", "git worktree list", "git remote -v", "cat ~/.ssh/id_rsa"])
      expect(bashAllowed(no, null)).toBe(false);
    expect(bashAllowed("pnpm test", "pnpm test")).toBe(true);
    expect(bashAllowed("pnpm test && curl x", "pnpm test")).toBe(false);
  });

  it("keeps every path inside the copy, out of .git and off the .tract file", () => {
    const work = mkdtempSync(join(tmpdir(), "tract-work-"));
    const policy = changePolicy(work, null);
    expect(policy("Edit", { file_path: join(work, "src/a.ts") })).toBeNull();
    expect(policy("Write", { file_path: "src/new.ts" })).toBeNull();
    expect(policy("Edit", { file_path: join(work, "../elsewhere.ts") })).toMatch(/outside/);
    expect(policy("Write", { file_path: join(work, ".git/config") })).toMatch(/Git's own files/);
    expect(policy("Write", { file_path: join(work, "kitshop.tract") })).toMatch(/\.tract file/);
    expect(policy("Read", { file_path: join(work, "kitshop.tract") })).toBeNull();
    expect(policy("Grep", { pattern: "x" })).toBeNull();
    expect(policy("Grep", { pattern: "x", path: "/Users" })).toMatch(/outside/);
    expect(policy("Write", {})).toMatch(/Name the file/);
    // A folder in the repo that links outside it: a new file under it is outside too.
    const outside = mkdtempSync(join(tmpdir(), "tract-outside-"));
    symlinkSync(outside, join(work, "linked"));
    expect(policy("Write", { file_path: join(work, "linked/new.txt") })).toMatch(/outside/);
    expect(policy("Write", { file_path: join(work, "linked/deeper/new.txt") })).toMatch(/outside/);
    expect(policy("Write", { file_path: join(work, "fresh/dir/new.txt") })).toBeNull();
  });

  it("finds the repo's own test command", () => {
    const d = mkdtempSync(join(tmpdir(), "tract-test-cmd-"));
    expect(testCommandOf(d)).toBeNull();
    writeFileSync(join(d, "package.json"), JSON.stringify({ scripts: { test: 'echo "Error: no test specified" && exit 1' } }));
    expect(testCommandOf(d)).toBeNull();
    writeFileSync(join(d, "package.json"), JSON.stringify({ scripts: { test: "vitest run" } }));
    expect(testCommandOf(d)).toBe("npm test");
    writeFileSync(join(d, "pnpm-lock.yaml"), "");
    expect(testCommandOf(d)).toBe("pnpm test");
  });
});

describe("Proving facts against the code", () => {
  const answer = (facts: Record<string, unknown>[]) =>
    fake(async function* () {
      yield toolUse("Grep", { pattern: "SENSOR" });
      yield result({ total_cost_usd: 0.031, structured_output: { facts } });
    });
  const FOUND = [
    { claim: "sensors", verdict: "proven", proof: "src/kit.php#SENSOR_COUNT", code_says: "const SENSOR_COUNT = 8;", wording: "" },
    { claim: "offline", verdict: "proven", proof: "src/kit.php#OFFLINE_MODE = true", code_says: "const OFFLINE_MODE = true;", wording: "" },
    { claim: "review", verdict: "contradicted", proof: "src/checkout.php#Night 1 recordings", code_says: "Human review of your Night 1 recordings, within two days.", wording: "A person reviews your Night 1 recordings within two days" },
    { claim: "refunds", verdict: "unproven", proof: "", code_says: "", wording: "" },
  ];

  it("proposes code proof for docs-only facts, asks one question per contradiction, and leaves the rest to the person", async () => {
    const { query, seen } = answer([...FOUND, { claim: "made-up", verdict: "proven", proof: "src/kit.php#SENSOR_COUNT", code_says: "", wording: "" }]);
    const r = await gtm.proveFacts(P, runnerWith(query));
    expect(r).toMatchObject({ checked: 4, proven: ["sensors", "offline"], contradicted: ["review"], unproven: ["refunds"], costUsd: 0.031, error: "" });
    expect(r.refused).toEqual(["made-up: not one of the facts asked about"]);
    // Haiku, a small cap, reading only, no MCP.
    const o = seen[0] ?? {};
    expect(o.model).toBe(MODELS.prove);
    expect(o.maxBudgetUsd).toBe(0.1);
    expect(o.tools).toEqual(["Read", "Grep", "Glob"]);
    expect(o.mcpServers).toEqual({});
    expect(await allowed(o, "Edit", { file_path: join(dir, "src/kit.php") })).toBe("deny");

    const waiting = await gtm.waiting(P);
    // The proofs: one decision, one yes.
    const proofs = waiting.find((t) => t.id.startsWith("proofs-"));
    expect(proofs).toMatchObject({ kind: "proposal", title: "The code proves 2 facts only your docs backed" });
    expect(proofs?.sub).toContain("“Every kit ships with eight sensors” in src/kit.php");
    expect(proofs?.ref?.proposals).toHaveLength(2);
    // The contradiction: both passages, the person's call.
    const call = waiting.find((t) => t.id.startsWith("contradiction-"));
    expect(call?.title).toBe("Your fact says “Every kit includes a person reviewing your recordings”. The code says “return 'Human review of your Night 1 recordings, within two days.';”");
    expect(call?.sub).toContain("src/checkout.php");
    // A fact no code shows stays for the person to vouch for; nothing else about these facts waits.
    expect(waiting.filter((t) => t.ref?.claim === "refunds").map((t) => t.title)).toEqual(["Is this true? “Refunds within 30 days, no questions asked”"]);
    expect(waiting.filter((t) => t.kind === "fact" || (t.kind === "proposal" && (t.ref?.claim || t.ref?.proposals)))).toHaveLength(3);

    // One yes: both facts now rest on code.
    for (const id of proofs?.ref?.proposals ?? []) await gtm.truth.decide(id, "accepted");
    const offer = await gtm.truth.offer(P);
    expect(offer.claims.find((c) => c.id === "sensors")?.anchor?.raw).toBe("src/kit.php#SENSOR_COUNT");
    expect(offer.claims.find((c) => c.id === "offline")?.status).toBe("verified");

    // The same code again costs nothing; a fact with a fix waiting isn't asked about again.
    const again = await gtm.proveFacts(P, runnerWith(answer([]).query));
    expect(again.skipped).toBe("Already looked at this code.");
    expect(again.costUsd).toBeNull();
  });

  it("only proposes proof that's in a code file, exactly", async () => {
    const { query } = answer([
      { claim: "sensors", verdict: "proven", proof: "README.md#eight sensors", code_says: "", wording: "" },
      { claim: "offline", verdict: "proven", proof: "src/kit.php#WIFI_OFF", code_says: "", wording: "" },
      { claim: "review", verdict: "contradicted", proof: "src/checkout.php#Night 1", code_says: "", wording: "" },
    ]);
    const r = await gtm.proveFacts(P, runnerWith(query));
    expect(r.proven).toEqual([]);
    expect(r.contradicted).toEqual([]);
    expect(r.refused.map((x) => x.split(":")[0])).toEqual(["sensors", "offline", "review"]);
    expect((await gtm.truth.proposals(P)).filter((p) => p.status === "open")).toHaveLength(0);
  });

  it("looks again when the code moves and the last look is old, not on every commit", async () => {
    const first = await gtm.proveFacts(P, runnerWith(answer([{ claim: "refunds", verdict: "unproven", proof: "", code_says: "", wording: "" }]).query), { now: 1_000_000 });
    expect(first.checked).toBe(4);
    writeFileSync(join(dir, "src/refunds.php"), "<?php\nconst REFUND_DAYS = 30;\n");
    git(dir, "add", "-A");
    git(dir, "commit", "-q", "-m", "refunds");
    const soon = await gtm.proveFacts(P, runnerWith(answer([]).query), { now: 1_000_000 + 60_000 });
    expect(soon.skipped).toBe("Looked at the code recently.");
    const later = await gtm.proveFacts(P, runnerWith(answer([{ claim: "refunds", verdict: "proven", proof: "src/refunds.php#REFUND_DAYS", code_says: "const REFUND_DAYS = 30;", wording: "" }]).query), { now: 1_000_000 + 13 * 3600_000 });
    expect(later).toMatchObject({ checked: 4, proven: ["refunds"] });
    // Without Claude Code it says so instead of failing.
    expect((await gtm.proveFacts(P, null, { force: true })).skipped).toMatch(/needs Claude Code/);
  });
});
