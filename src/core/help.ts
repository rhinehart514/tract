// What `tract`, `tract --help` and a mistyped command print: the few commands a person needs first, then the
// rest by what they're for. This is the one list of commands; src/cli.ts dispatches them. Pure: no Node.

export interface Cmd {
  // What to type, with its arguments.
  use: string;
  // What it does, in a sentence.
  does: string;
}

// The handful a person needs, in the order they need them.
export const FIRST: readonly Cmd[] = [
  { use: "tract start", does: "In a product's repo: write its .tract file, draft its cards, open the app. Run this first." },
  { use: "tract open", does: "Open the app for your products (plain tract does too)." },
  { use: "tract on", does: "Keep Tract going with its window closed, so loops and agents carry on." },
  { use: "tract off", does: "Stop keeping Tract going." },
  { use: "tract status", does: "What to decide first across your products, and each one's bet and number." },
  { use: "tract look [address | /page] [--all] [--kind change] [--where state=worked] [--text words] [--order -day] [--limit 20]", does: "Read anything Tract holds, by its address: everything, a product, a page, a change." },
  { use: "tract look [address] --watch | --brief | --json | --addresses", does: "Follow a place and print what changes, a line each; or say it shorter, as data, or with addresses." },
  { use: 'tract say did|think|saw|want|unsay "<words>" [--day 2026-12-20] [--about /prices] [--product acme]', does: 'Add what you did, think, saw or want: tract say did "Posted on the forum" --day yesterday. Plain tract say shows one of each.' },
  { use: 'tract signal "what happened" --sort cancelled [--from Stripe] [--url --who --ref --key --fact plan=pro]', does: "File something that happened, so it can be acted on." },
  { use: "tract say '<json>'", does: "The same as JSON, one statement or several, here or on stdin." },
  { use: "tract answer <address> [yes | no]", does: "Hear the whole of something that's waiting, then type yes or no. Yours alone: an agent can't." },
  { use: "tract key [add <name> --spaces acme | end <number>]", does: "Keys for programs that use Tract. Yours alone to make and end." },
  { use: "tract happened [product] [--days 60] [--page /path] [--json]", does: "What each change did: what worked, what went down, and what broke, from numbers your agents read." },
  { use: "tract branches", does: "Main and its branches: people, the prediction against what came back." },
  { use: "tract setup", does: "Once per computer: put Tract in Claude Code and Codex, and in Applications." },
  { use: "tract doctor", does: "Check the setup and say what to fix." },
];

export const MORE: readonly { title: string; cmds: readonly Cmd[] }[] = [
  {
    title: "Start and connect",
    cmds: [
      { use: "tract init [slug] [Name]", does: "Write a .tract file here from what the repo says (its README's title, its description), no agent." },
      { use: "tract guard", does: "Keep agents from saying yes for you (Claude Code's project rules; tract start does it too)." },
      { use: "tract connect", does: "How to add the tract MCP to Codex, Cursor, T3 Code or any other agent." },
      { use: "tract register [dir]", does: "Add a repo with a .tract file to Tract." },
      { use: "tract mcp", does: "Serve the agent interface over stdio." },
      { use: "tract context", does: "In a repo with a .tract file: a short brief for a coding session." },
    ],
  },
  {
    title: "Facts and checks",
    cmds: [
      { use: "tract facts", does: "Each fact and whether its code still proves it." },
      { use: 'tract facts add "<what\'s true>" <file>#<words>', does: "Add a fact, proven by those words in that file." },
      { use: "tract facts confirm <id|--all> [--yes]", does: "Show each fact beside its proof's line, then confirm it's true of the code (y/N, or --yes)." },
      { use: "tract facts move <id> <file>[#<words>]", does: "Point a fact at where it's true now (a renamed file keeps its words)." },
      { use: "tract facts drop <id>", does: "Take a fact out: it isn't true any more." },
      { use: "tract facts --history <id>", does: "Every version a fact (or belief, number, decision) has had, and who made each." },
      { use: "tract facts prove [--force]", does: "Look in the code for proof of facts only your docs back (Haiku, $0.10 cap)." },
      { use: "tract check [--strict] [--web]", does: "Fail when a fact's proof changed or is gone (CI and the commit hook); --web reads pages too." },
      { use: "tract ci [product]", does: "The GTM's checks (bet, copy, facts, links, numbers, frames); exits 1 on a red." },
      { use: "tract hooks", does: "Run tract check before every commit in this repo." },
      { use: "tract proof [product]", does: "Write PROOF.md and tract-proof.svg here: each fact beside its proof, and the bet's number." },
      { use: "tract merge-file <base> <ours> <theirs>", does: "Git's merge rule for .tract files (tract start sets it up)." },
    ],
  },
  {
    title: "Branches and people",
    cmds: [
      { use: "tract merge [product] <branch> [--why ...]", does: "Fold a branch someone paid on into main (your call, never an agent's)." },
      { use: "tract people [product] [--json]", does: "Where each person or company stands, who waits on you, and what you promised them." },
      { use: 'tract said "<sentence>" [--product p] [--who id] [--kind k] [--ref copy]', does: 'A result in one sentence: "Dee replied, wants a call Thursday", "Sam paid $49".' },
      { use: "tract overhear [--past [days]]", does: "Keep the numbers your agents look up. --past reads the Claude Code sessions already on this computer; without it, a hook hands over one reply." },
      { use: "tract record", does: "Keep numbers from any command: JSON lines in, each {site, source, metric, day, value, about?} (about is a path)." },
      { use: "tract outcomes [product] [--json]", does: "What came back by ref: totals per piece of copy, and the bet's count." },
      { use: "tract outcomes add <ref> <kind> [value] [--currency USD] [--on YYYY-MM-DD] [--source you] [--product p]", does: "Log one result by hand (visit, signup, payment, reply, install, booking, call, donation, listing, subscriber, other)." },
      { use: "tract results pull [product]", does: "Read the tools you granted for results by ref since the last pull (Haiku, $0.10 cap)." },
      { use: "tract communities [product]", does: "Communities first touches go into: their rules as read, and which are paused." },
      { use: "tract communities resume <community> [--product p]", does: "Let first touches go into a paused community again." },
      { use: "tract channels [id|query] [--json]", does: "How each channel works: limits, delivery links, rules, APIs, with sources." },
      { use: "tract subjects [product] [--json]", does: "The real things the GTM is about: audiences, rivals, partners, channels, markets." },
      { use: "tract product [product] [--json]", does: "What the product is and what it's becoming: its areas now and then, ideas kept and turned down, and which branches try a different version of it." },
      { use: "tract work [product] [--json]", does: "How your buyers do their job, step by step: how each detail is known, where to enter, what to find out next." },
      { use: "tract subjects merge <a> <b> [--product p]", does: "a and b are one thing: fold a into b." },
    ],
  },
  {
    title: "Building what people ask for",
    cmds: [
      { use: 'tract build "<theme>"', does: 'Claude prepares the pull request for what people asked for; merging it drafts "it shipped" to each of them.' },
      { use: 'tract change "<what>" [--card id] [--why "..."]', does: "Claude prepares a pull request that changes the product ($2 cap)." },
      { use: "tract changes [--start <id>]", does: "Changes to the product's code: proposed, waiting on your merge, merged." },
      { use: 'tract shipped ["<theme>"] [--not]', does: "Say that something already out shipped what people asked for (or that it didn't)." },
    ],
  },
  {
    title: "Agents and budget",
    cmds: [
      { use: "tract watch [product]", does: "Every write to a product as it happens, in plain words." },
      { use: "tract traces [product] [--run <id>] [--json]", does: "The paths agents walked: each run's job and its tools in order, errors marked." },
      { use: "tract paths [product] [--days 7] [--json]", does: "Desire paths: what agents did that no one tool supports, and how to pave it. It proposes; nothing changes." },
      { use: "tract budget [dollars]", does: "The daily budget for agent work across every product, and what's spent today." },
      { use: "tract share <product> <product>...", does: "These products are one business: their agents may read each other's people." },
      { use: "tract share --off <product>", does: "Take a product out of its group again (`tract share` lists the groups)." },
    ],
  },
  {
    title: "This computer",
    cmds: [
      { use: "tract digest [--on | --off]", does: "Run the background jobs once and say what waits on you; turn the 08:30 morning digest on or off." },
      { use: "tract store", does: "Where people data lives (Postgres), and the SQLite file it came from." },
      { use: "tract pack [file.json]", does: "Everything here as one plain file: every business, every record. Yours to keep or take anywhere." },
      { use: "tract unpack <file.json> <new folder>", does: "Open a packed file as a workspace of its own on this computer." },
      { use: "tract store export <file.db>", does: "Every row written back into a new SQLite file (a backup, or the way back)." },
      { use: "tract promote [--drop]", does: "In a repo: put what a dev build of Tract wrote into the real .tract file, or drop it." },
    ],
  },
];

// Every command the CLI answers to, for "did you mean". Aliases and the ones only the app uses included.
export const COMMANDS: readonly string[] = [
  ...new Set([...FIRST, ...MORE.flatMap((g) => g.cmds)].map((c) => c.use.split(/\s+/)[1] ?? "")),
  "app",
  "window",
  "claims",
  "results",
  "help",
];

const pad = (cmds: readonly Cmd[], width: number): string[] => cmds.map((c) => (c.use.length > width ? `  ${c.use}\n  ${" ".repeat(width)}  ${c.does}` : `  ${c.use.padEnd(width)}  ${c.does}`));

export const helpText = (): string => {
  const groups = MORE.map((g) => `${g.title}\n${pad(g.cmds, 44).join("\n")}`).join("\n\n");
  return `Tract: your go-to-market in a file in your repo, checked against your code.\n\nStart here\n${pad(FIRST, 14).join("\n")}\n\n${groups}`;
};

// What `tract <command> --help` prints: that command's own lines. Null when there are none to print.
export const helpFor = (cmd: string): string | null => {
  const mine = [...FIRST, ...MORE.flatMap((g) => g.cmds)].filter((c) => c.use.split(/\s+/)[1] === cmd);
  return mine.length ? `${mine.map((c) => `${c.use}\n  ${c.does}`).join("\n")}\n\n\`tract --help\` lists every command.` : null;
};

// Edit distance, for the closest real command to a typo.
const distance = (a: string, b: string): number => {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0] ?? 0;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const up = row[j] ?? 0;
      row[j] = Math.min(up + 1, (row[j - 1] ?? 0) + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = up;
    }
  }
  return row[b.length] ?? 0;
};

// The real command a mistyped one most likely meant, or null when nothing is close.
export const closestCommand = (typed: string): string | null => {
  const t = typed.toLowerCase();
  const scored = COMMANDS.map((c) => ({ c, d: distance(t, c) })).sort((x, y) => x.d - y.d);
  const best = scored[0];
  return best && best.d <= Math.min(2, Math.floor(t.length / 2)) && /^[a-z]/.test(t) ? best.c : null;
};

export const unknownCommand = (typed: string): string => {
  const close = closestCommand(typed);
  return `"${typed}" isn't a tract command.${close ? ` Did you mean \`tract ${close}\`?` : ""} \`tract --help\` lists them.`;
};
