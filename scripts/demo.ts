// Fills a throwaway store with four made-up businesses, 12 loops that feed each other and about 300
// people at every stage, then serves it, so anyone can see the map full:
//
//   pnpm build && pnpm build:node && node scripts/demo.ts            a new temp folder, port 4455
//   node scripts/demo.ts --new          somebody's first time: no business, and projects to find
//   node scripts/demo.ts --port 4460 --dir /tmp/my-demo --no-serve
//
// Everything goes through the protocol, as the agents and as the person. It only ever writes to a folder
// under the temp folder that it made itself, so it can't touch a real store. No agent is started.

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const arg = (name: string): string | undefined => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? undefined : process.argv[i + 1];
};
const port = Number(arg("port") ?? 4455);
if (port === 4317) throw new Error("4317 is your own Tract. Pick another port.");

// ---- only ever a throwaway folder

const MARK = "tract-demo";
const temps = [tmpdir(), "/tmp", "/private/tmp"].filter((d) => existsSync(d)).map((d) => realpathSync(d) + sep);
const asked = arg("dir");
if (asked) mkdirSync(resolve(asked), { recursive: true });
const root = realpathSync(asked ? resolve(asked) : mkdtempSync(join(tmpdir(), "tract-demo-")));
if (!temps.some((t) => (root + sep).startsWith(t))) throw new Error(`${root} isn't under the temp folder. The demo only fills a throwaway store.`);
if (readdirSync(root).length) throw new Error(`${root} isn't empty. The demo only fills a new folder.`);
writeFileSync(join(root, MARK), "A made-up Tract. Safe to delete.\n");
writeFileSync(join(root, "you.tract"), "");
const env = {
  TRACT_DB: join(root, "tract.db"),
  TRACT_STORE: join(root, "tract.pg"),
  TRACT_YOU: join(root, "you.tract"),
  TRACT_FOLDER: join(root, "businesses"),
  TRACT_STORE_IDLE_MS: "5000",
  // Only made-up projects are found here, never the ones on this computer.
  TRACT_HOME: join(root, "home"),
  // Programs that aren't there: nothing here may start a real agent.
  TRACT_CLAUDE: "tract-demo-no-agent",
  TRACT_CODEX: "tract-demo-no-agent",
};
Object.assign(process.env, env);

const { makeHome } = await import("./demohome.ts");
makeHome(env.TRACT_HOME);
const app = fileURLToPath(new URL("..", import.meta.url));
const serve = (): void => {
  // From an empty folder, so no product file where it starts is put beside the made-up ones.
  const empty = join(root, "empty");
  mkdirSync(empty);
  const server = spawn(process.execPath, [join(app, "bin/tract.mjs"), "open", "--no-open"], { cwd: empty, stdio: "inherit", env: { ...process.env, TRACT_PORT: String(port) } });
  for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, () => server.kill());
  server.on("exit", (code) => process.exit(code ?? 0));
};
if (process.argv.includes("--new")) {
  serve();
  console.log(`Nobody's been here: http://127.0.0.1:${port}/ (Ctrl-C to stop; the folder is ${root})`);
  await new Promise(() => undefined);
}

const { createGtm } = await import("../src/app.ts");
const { flowsOnce } = await import("../src/env/engine.ts");
const { createEnv } = await import("../src/env/index.ts");
const { addDays, localDay } = await import("../src/core/dates.ts");
const { newId } = await import("../src/protocol/client.ts");
const { makeKey, signAnswer } = await import("../src/protocol/sign.ts");
const { fillWorkspace } = await import("./demo-workspace.ts");
const { connectStore, stopHost } = await import("../src/shared/storehost.ts");
type Speaker = import("../src/env/said.ts").Speaker;
type Item = import("../src/env/flowstore.ts").Item;
type Thing = import("../src/protocol/types.ts").Thing;

const gtm = await createGtm(await connectStore(env.TRACT_STORE, { sqlite: env.TRACT_DB }), () => Promise.resolve([]));
const tract = createEnv(gtm);
const key = await makeKey();
const person = (await gtm.statements.speaker((await gtm.statements.addKey({ name: "You", is: "person", publicKey: key.public })).token)) as Speaker;
const bot: Speaker = { key: "mcp:demo", who: { name: "Demo agent", is: "agent" }, publicKey: "", reads: null, speaks: null, people: null };

const say = async (from: Speaker, space: string, s: Record<string, unknown>) => {
  const [r] = await tract.say([{ id: newId(), space, ...s }], from);
  if (!r || r.was === "refused" || r.was === "stale") throw new Error(`${space}: ${JSON.stringify(s).slice(0, 200)} was ${JSON.stringify(r).slice(0, 300)}`);
  return r;
};
const want = (from: Speaker, space: string, act: string, input: Record<string, unknown> = {}, on?: string) => say(from, space, { is: "want", act, input, ...(on ? { on } : {}) });
const yes = async (space: string, at: string, digest: string) => {
  const a = { to: at, yes: true, digest };
  return say(person, space, { is: "answer", ...a, signed: await signAnswer(key.key.privateKey, a) });
};
const pass = async (now?: number) => {
  const failed = (await flowsOnce(gtm, tract, null, now)).find((t) => t.did === "failed");
  if (failed) throw new Error(failed.says);
};

// ---- the businesses and their loops

const flow = (...lines: string[]): string => ["flowchart LR", ...lines.map((l) => `  ${l}`)].join("\n");
const starts = (title: string, sort: string) => `s(["signal: ${title} / ${sort}"])`;
const writes = (id: string, job: string) => `${id}[["agent: Writer / ${job} / as they come / asks first"]]`;

// Someone turns up, gets written to, and if they answer it says so for the next loop.
const meet = (title: string, sort: string, job: string, next: string, nextSort: string) =>
  flow(starts(title, sort), writes("w", job), 'g["wait: Give them time, 3"]', 'r{"if: Did they reply?"}', `h(["signal: ${next} / ${nextSort}"])`, 'n["note: Leave them"]', "s --> w", "w --> g", "g --> r", 'r -->|"replied"| h', 'r -->|"otherwise"| n');
// The same, trying two openers against each other.
const race = (title: string, sort: string, a: string, b: string, next: string, nextSort: string) =>
  flow(starts(title, sort), 't["split: Which opener, 50"]', writes("a", a), writes("b", b), 'g["wait: Give them time, 3"]', 'r{"if: Did they reply?"}', `h(["signal: ${next} / ${nextSort}"])`, 'n["note: Leave them"]', "s --> t", "t --> a", "t --> b", "a --> g", "b --> g", "g --> r", 'r -->|"replied"| h', 'r -->|"otherwise"| n');
// Offered a price: paid or not.
const sell = (title: string, sort: string, job: string, next: string, nextSort: string) =>
  flow(starts(title, sort), writes("w", job), 'g["wait: Give them time, 3"]', 'r{"if: Did they pay?"}', `h(["signal: ${next} / ${nextSort}"])`, 'n["note: Leave them"]', "s --> w", "w --> g", "g --> r", 'r -->|"paid"| h', 'r -->|"otherwise"| n');
// Ask a happy one for someone else.
const again = (title: string, sort: string, job: string) =>
  flow(starts(title, sort), writes("w", job), 'g["wait: Give them time, 3"]', 'r{"if: Did they reply?"}', 'o["goal: Friends sent, 10"]', 'n["note: Leave them"]', "s --> w", "w --> g", "g --> r", 'r -->|"replied"| o', 'r -->|"otherwise"| n');

interface Plan {
  id: string;
  name: string;
  text: string;
  // People who turn up from outside; the rest are passed on by the loop before.
  people: number;
  // Of 10 written to: how many answer (or pay). By way, for a loop that tries two.
  answers: number | { a: number; b: number };
  price?: number;
}
interface Business {
  id: string;
  name: string;
  what: string;
  who: string;
  loops: Plan[];
}
const w = (s: string) => `${s}.example`;
const BUSINESSES: Business[] = [
  {
    id: "demo-bakery", name: "Demo Bakery", what: "Party cakes, ready by Saturday", who: "Parents planning a party",
    loops: [
      { id: "market", name: "Market stall sign-ups", people: 50, answers: 4, text: meet("Signs up at the stall", "waitlist", "Say hello and ask the date", "Wants a cake", `${w("bakery")}/wants`) },
      { id: "quote", name: "Cake quotes", people: 0, answers: 6, price: 85, text: sell("Wants a cake", `${w("bakery")}/wants`, "Send one price and a date", "Bought a cake", `${w("bakery")}/bought`) },
      { id: "friends", name: "Ask for a friend", people: 0, answers: 5, text: again("Bought a cake", `${w("bakery")}/bought`, "Ask who else has a party") },
    ],
  },
  {
    id: "demo-walks", name: "Demo Dog Walks", what: "Your dog, walked by noon", who: "People with a dog and a job",
    loops: [
      { id: "flyer", name: "Flyer scans", people: 56, answers: { a: 6, b: 1 }, text: race("Scans the flyer", `${w("walks")}/scanned`, "Ask the dog's name", "Send the full price list", "Wants a trial", `${w("walks")}/trial`) },
      { id: "trial", name: "Trial walk", people: 0, answers: 4, price: 18, text: sell("Wants a trial", `${w("walks")}/trial`, "Offer a day for the trial", "Took a trial", `${w("walks")}/walked`) },
      { id: "weekly", name: "Go weekly", people: 0, answers: 5, price: 60, text: sell("Took a trial", `${w("walks")}/walked`, "Offer the weekly plan", "Went weekly", `${w("walks")}/weekly`) },
    ],
  },
  {
    id: "demo-books", name: "Demo Books", what: "Your books, done by the 5th", who: "Plumbers, roofers and electricians",
    loops: [
      { id: "asked", name: "Tax questions", people: 40, answers: 5, text: meet("Asks a tax question on Reddit", "reddit.com/asked", "Answer it in two lines", "Has messy books", `${w("books")}/messy`) },
      { id: "tidy", name: "Books tidy-up", people: 0, answers: 4, price: 240, text: sell("Has messy books", `${w("books")}/messy`, "Price a one-off tidy", "Books tidied", `${w("books")}/tidied`) },
      { id: "monthly", name: "Stay monthly", people: 6, answers: { a: 6, b: 4 }, text: race("Books tidied", `${w("books")}/tidied`, "Offer monthly", "Offer a free month", "Stays on", `${w("books")}/monthly`) },
    ],
  },
  {
    id: "demo-lessons", name: "Demo Lessons", what: "A first piano lesson this week", who: "Parents of beginners",
    loops: [
      { id: "recital", name: "Recital sign-ups", people: 36, answers: 2, text: meet("Signs up at the recital", "waitlist", "Ask who it's for", "Wants a lesson", `${w("lessons")}/wants`) },
      { id: "first", name: "First lesson", people: 0, answers: 6, price: 40, text: sell("Wants a lesson", `${w("lessons")}/wants`, "Offer two times", "Had a lesson", `${w("lessons")}/had`) },
      { id: "term", name: "Book a term", people: 0, answers: 5, price: 320, text: sell("Had a lesson", `${w("lessons")}/had`, "Offer the term", "Booked a term", `${w("lessons")}/term`) },
    ],
  },
];

const made = (name: string, ...on: string[]) => JSON.stringify({ name, dependencies: Object.fromEntries(on.map((p) => [p, "1"])) });
const BUILT: Record<string, Record<string, string>> = {
  "demo-bakery": { "package.json": made("demo-bakery", "next", "stripe", "@vercel/analytics", "resend", "@supabase/supabase-js"), "vercel.json": "{}" },
  "demo-walks": { "package.json": made("demo-walks", "astro", "@lemonsqueezy/lemonsqueezy.js", "posthog-js"), "netlify.toml": "" },
  "demo-books": { "package.json": made("demo-books", "react", "@paypal/react-paypal-js", "@clerk/clerk-react"), "wrangler.toml": "" },
  "demo-lessons": { "package.json": made("demo-lessons", "next", "stripe", "firebase"), "firebase.json": "{}" },
};
for (const b of BUSINESSES) {
  const dir = join(root, b.id);
  mkdirSync(dir);
  writeFileSync(join(dir, `${b.id}.tract`), `tract: 1\nproduct: ${b.id}\nname: ${b.name}\npromise: ${b.what}\noffer: ${b.what}\nprice: $${b.loops.find((l) => l.price)?.price ?? 0}\naudiences:\n  - id: nearby\n    who: ${b.who}\n`);
  // What each is built with, as its own folder would say it.
  for (const [path, text] of Object.entries(BUILT[b.id] ?? {})) writeFileSync(join(dir, path), text);
  await gtm.truth.register(dir);
}
const LATER = addDays(localDay(), 45);
for (const b of BUSINESSES)
  for (const l of b.loops) {
    await want(bot, b.id, "draw", { id: l.id, name: l.name, text: l.text });
    const r = await want(bot, b.id, "turn-on", { text: l.text, a_day: 500, spend: 20, until: LATER }, `${b.id}/flow/${l.id}`);
    if (r.was !== "waiting") throw new Error(`turn-on: ${r.was}`);
    await yes(b.id, r.at, r.digest);
  }
console.log("12 loops on.");
// What nothing counts: one business has said what a cake costs and how many fit in the oven, one has only
// an agent's guess, and two have said nothing, so what they keep is a gap.
await want(person, "demo-bakery", "shape-business", { say: [{ is: "each", value: 31 }, { is: "month", name: "Market pitch", value: 120 }, { is: "limit", name: "Oven space", value: 12, per: "week" }] });
await want(bot, "demo-walks", "shape-business", { say: [{ is: "each", value: 6 }, { is: "needs", name: "Somebody free at noon" }] });
await want(person, "demo-bakery", "branch", { name: "Offices in town", buyer: "Offices with 20 to 200 people", find: "Office managers who say they forgot a birthday at work" });

// ---- people

const FIRST = ["Ada", "Ben", "Cam", "Dee", "Eli", "Fay", "Gus", "Hal", "Ivy", "Jo", "Kit", "Lou", "Max", "Nia", "Ola", "Pip", "Quin", "Rae", "Sol", "Tess", "Uma", "Val", "Wes", "Xan", "Yui", "Zed"];
const LAST = "ABCDEFGHIJKLMNOPRSTVW";
let n = 0;
const nameOf = (i: number) => `${FIRST[i % FIRST.length]} ${LAST[(i * 7 + Math.floor(i / FIRST.length)) % LAST.length]}.`;
for (const b of BUSINESSES)
  for (const l of b.loops) {
    const sort = /signal: [^"]*? \/ ([^"]+)"/.exec(l.text)?.[1] ?? "";
    for (let i = 0; i < l.people; i++, n++) {
      const who = nameOf(n);
      await say(bot, b.id, { is: "saw", from: "demo.example", event: { sort, says: `${who} ${sort === "reddit.com/asked" ? "asked about tax" : "signed up"}`, who, key: newId() } });
    }
  }
await pass();
console.log(`${n} people in.`);

const plans = new Map(BUSINESSES.flatMap((b) => b.loops.map((l) => [`${b.id}/${l.id}`, l] as const)));
const items = async (space: string, state: Item["state"]) => (await gtm.flows.items(space, { live: true })).filter((i) => i.state === state).reverse();
// What the made-up writer sends, by what the box asks for.
const WORDS: Record<string, string> = {
  "Say hello and ask the date": "Hi, lovely to meet you at the stall. What date is the party?",
  "Send one price and a date": "A two-layer cake is $85, ready Friday the 12th. Shall I hold it?",
  "Ask who else has a party": "So glad you liked it. Know anyone else with a party coming up?",
  "Ask the dog's name": "Thanks for scanning! What's your dog called?",
  "Send the full price list": "Here's everything: 30 minutes $18, an hour $28, weekly from $60.",
  "Offer a day for the trial": "I've got Tuesday lunchtime free for a trial walk, $18. Want it?",
  "Offer the weekly plan": "Biscuit did great. Three walks a week is $60. Keep the slot?",
  "Answer it in two lines": "Yes, you can claim the van. Keep the mileage log from today.",
  "Price a one-off tidy": "I can have last year tidied for $240, done in a week. Go ahead?",
  "Offer monthly": "Want me to keep them tidy each month?",
  "Offer a free month": "First month's on me if you want to try me monthly.",
  "Ask who it's for": "Lovely recital! Is the lesson for you or your child?",
  "Offer two times": "I have Monday 4pm or Saturday 10am, $40. Which suits?",
  "Offer the term": "That went well. A term of ten is $320. Shall I book it?",
};
// Every open piece of work is taken and handed back with words.
const work = async (space: string, leave: number) => {
  const open = (await gtm.flows.wakes(space, { state: ["open"] })).slice(leave);
  for (const k of open) {
    const on = `${space}/wake/${k.id}`;
    await want(bot, space, "take", {}, on);
    const job = "job" in k.ask ? k.ask.job : "";
    await want(bot, space, "hand-back", { says: "Wrote it.", words: WORDS[job] ?? "Hi, good to meet you." }, on);
  }
};
const waiting = async (space: string): Promise<Thing[]> => {
  const out: Thing[] = [];
  let after: string | null = null;
  do {
    const g: import("../src/protocol/types.ts").Group | undefined = (await tract.look({ at: space, kind: "waiting", limit: 200, ...(after ? { after } : {}) }, person)).groups.find((x) => x.kind === "waiting");
    out.push(...(g?.things ?? []));
    after = g?.more ?? null;
  } while (after);
  return out;
};
const approve = async (space: string) => {
  for (const t of await waiting(space)) if (t.waits && t.asks?.act === "go-on") await yes(space, t.at, t.waits.digest);
};
const post = async (space: string, ids: Item[]) => {
  const wakes = new Map((await gtm.flows.wakes(space, { items: ids.map((i) => i.id) })).map((k) => [k.item, k.id]));
  for (const i of ids) await want(person, space, "posted", {}, `${space}/wake/${wakes.get(i.id)}`);
};

// How many days ago each one turned up, so the last 7 and 30 days say different things.
const age = (i: Item) => (i.id * 13) % 38;
// What becomes of the one at this place in its loop: said nothing, answered, or still to hear from.
const seen = new Map<string, number>();
const fate = (i: Item): "silent" | "answered" | "waiting" => {
  const l = plans.get(`${i.space}/${i.flow}`) as Plan;
  const way = i.walker.took?.includes("t>b") ? "b" : "a";
  const at = `${i.space}/${i.flow}/${way}`;
  const k = seen.get(at) ?? 0;
  seen.set(at, k + 1);
  const tens = typeof l.answers === "number" ? l.answers : l.answers[way];
  // One in seven is still being waited on; of the rest, the loop's share answer.
  if (k % 7 === 3) return "waiting";
  return (k * 3) % 10 < tens ? "answered" : "silent";
};
const hear = async (i: Item) => {
  const l = plans.get(`${i.space}/${i.flow}`) as Plan;
  const on = addDays(localDay(), -Math.floor(age(i) / 2));
  await want(person, i.space, "heard", l.price ? { what: "paid", amount: l.price, on } : { what: "replied", on }, `${i.space}/step/${i.id}`);
};

// Three loops deep: what one passes on is worked through by the next round.
const later = () => Date.now() + 4 * 86_400_000;
for (let round = 0; round < 3; round++) {
  for (const b of BUSINESSES) await work(b.id, 0);
  await pass();
  for (const b of BUSINESSES) await approve(b.id);
  await pass();
  const fates = new Map<string, Item[]>();
  for (const b of BUSINESSES) for (const i of await items(b.id, "post")) ((f) => fates.set(`${b.id}|${f}`, [...(fates.get(`${b.id}|${f}`) ?? []), i]))(fate(i));
  const of = (space: string, f: string) => fates.get(`${space}|${f}`) ?? [];
  // The silent ones first, and their wait runs out, before anybody else is waiting.
  for (const b of BUSINESSES) await post(b.id, of(b.id, "silent"));
  await pass();
  await pass(later());
  for (const b of BUSINESSES) {
    await post(b.id, of(b.id, "answered"));
    for (const i of of(b.id, "answered")) await hear(i);
  }
  await pass();
  for (const b of BUSINESSES) await post(b.id, of(b.id, "waiting"));
  await pass();
  console.log(`Round ${round + 1} of 3.`);
}

// ---- what's left for the person: 6 yeses, 3 to post, and work still being done

const fresh: [string, string, string, number][] = [
  ["demo-bakery", "waitlist", "signed up", 8],
  ["demo-walks", "walks.example/scanned", "scanned the flyer", 9],
  ["demo-books", "reddit.com/asked", "asked about tax", 7],
  ["demo-lessons", "waitlist", "signed up", 6],
];
for (const [space, sort, did, count] of fresh)
  for (let i = 0; i < count; i++, n++) await say(bot, space, { is: "saw", from: "demo.example", event: { sort, says: `${nameOf(n)} ${did}`, who: nameOf(n), key: newId() } });
await pass();
// Some are left for an agent to do; three are said yes to and not yet posted; six wait for a yes.
await work("demo-bakery", 5);
await work("demo-walks", 4);
await work("demo-books", 4);
await work("demo-lessons", 4);
await pass();
let toPost = 3;
let toAnswer = 6;
for (const b of BUSINESSES)
  for (const t of await waiting(b.id)) {
    if (!t.waits || t.asks?.act !== "go-on") continue;
    if (toPost > 0) {
      await yes(b.id, t.at, t.waits.digest);
      toPost--;
    } else if (toAnswer > 0) toAnswer--;
    else {
      await yes(b.id, t.at, t.waits.digest);
      await pass();
      const last = (await items(b.id, "post")).at(-1);
      if (last) await post(b.id, [last]);
    }
  }
await pass();

// Spread over the last five weeks. Only a demo does this: the store is one it made a minute ago.
for (const b of BUSINESSES)
  for (const i of await gtm.flows.items(b.id)) {
    const days = age(i);
    const back = "to_char(started_at::timestamp - (?::int * interval '1 day'), 'YYYY-MM-DD HH24:MI:SS')";
    await gtm.store.run(`update flow_items set started_at = ${back}, moved_at = to_char(moved_at::timestamp - (?::int * interval '1 day'), 'YYYY-MM-DD HH24:MI:SS') where id = ?`, days, Math.floor(days / 2), i.id);
  }

let people = 0;
let posts = 0;
let asks = 0;
for (const b of BUSINESSES) {
  people += (await gtm.flows.items(b.id)).length;
  posts += (await items(b.id, "post")).length;
  asks += (await waiting(b.id)).filter((t) => t.waits && t.asks?.act === "go-on").length;
}
console.log(`${BUSINESSES.length} made-up businesses, ${plans.size} loops, ${people} people, ${asks} yeses, ${posts} to post.`);
await fillWorkspace(want, async (at, kind) => (await tract.look({ at, kind }, person)).groups[0]?.things.map((t) => t.at) ?? [], yes, bot, person);
await gtm.close();
await stopHost(env.TRACT_STORE);

if (process.argv.includes("--no-serve")) {
  console.log(`Kept in ${root}.`);
  process.exit(0);
}
serve();
console.log(`A workspace: http://127.0.0.1:${port}/#/in/demo-bakery?at=workspace%2Ffive-thousand-a-month`);
console.log(`The map: http://127.0.0.1:${port}/#/map (Ctrl-C to stop; the folder is ${root})`);
