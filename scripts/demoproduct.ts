// A made-up Next.js product with its own history, a change under way on a branch, and made-up answers from
// GitHub, Claude Code and T3 Code, so the whole-product screen can be seen full without anybody's real ones.
// For the demo, the browser tests and pictures. Sample isn't anybody's.

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const page = (head: string, line: string, button: string, more = "") => `${more}export default function Page() {\n  return <main><h1>${head}</h1><p>${line}</p><Button>${button}</Button></main>;\n}\n`;
const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`;
const FILES: Record<string, string> = {
  "package.json": json({ name: "sample", dependencies: { next: "16", react: "19", "@supabase/supabase-js": "2", stripe: "20", resend: "6", "@vercel/analytics": "1" } }),
  "next.config.ts": "export default {};\n",
  "tsconfig.json": json({ compilerOptions: { paths: { "@/*": ["./*"] } } }),
  "vercel.json": json({ crons: [{ path: "/api/cron/remind", schedule: "0 9 * * *" }, { path: "/api/cron/payouts", schedule: "0 6 * * 1" }] }),
  "supabase/migrations/001.sql": "create table requests (id uuid);\ncreate table members (id uuid);\ncreate table reviews (id uuid);\n",
  "app/layout.tsx": 'import { Nav } from "@/components/nav";\nexport const metadata = { title: "Sample" };\nexport default function L({ children }) { return <body><Nav />{children}</body>; }\n',
  "components/nav.tsx": "export const Nav = () => <nav><button>Menu</button></nav>;\n",
  "app/page.tsx": page("Requests handled the day they arrive", "Say what you need. It’s done, or a person picks it up.", "Start a request", 'import { members } from "@/lib/match/find";\n'),
  "app/members/page.tsx": page("Everyone on it", "Who takes what, and who’s free.", "Invite someone", 'import { members } from "@/lib/match/find";\nimport { Map } from "@/lib/maps/map";\n'),
  "app/request/page.tsx": page("New request", "Say what it is and when it’s needed.", "Send it", 'import { checkout } from "@/lib/payments/checkout";\nimport { requests } from "@/lib/requests/requests";\n'),
  "app/reports/page.tsx": page("Reports", "What was asked, and what came of it.", "Export them", 'import { requests } from "@/lib/requests/requests";\nimport { user } from "@/lib/auth/session";\n'),
  "app/pricing/page.tsx": '\nimport { checkout } from "@/lib/payments/checkout";\nexport default function Page() {\n  return <main><h1>Free to try. $29 a month for a team.</h1><p>No charge for each request.</p><b>$29/mo</b><Button>Start a team</Button></main>;\n}\n',
  "app/join/page.tsx": page("Join a team", "Set the days you work. Requests come to you.", "Join", 'import { user } from "@/lib/auth/session";\nimport { Upload } from "@/lib/files/upload";\n'),
  "app/help/page.tsx": page("How can we help?", "Changing a date, a refund, or a request that went wrong.", "Ask us"),
  "app/blog/[slug]/page.tsx": "export default function Post({ post }) { return <article><h1>{post.title}</h1></article>; }\n",
  "app/about/page.tsx": page("Who makes this", "Sample is made up, for showing and testing Cofork.", "Say hello"),
  "app/api/cron/remind/route.ts": 'import { remind } from "@/lib/reminders/send";\nexport const GET = () => remind();\n',
  "app/api/cron/payouts/route.ts": 'import { payout } from "@/lib/payments/checkout";\nexport const GET = () => payout();\n',
  "app/api/stripe/route.ts": 'import { checkout } from "@/lib/payments/checkout";\nexport const POST = () => checkout();\n',
  "lib/match/find.ts": 'import { db } from "@/lib/db";\nexport const members = () => db.from("members").select();\n',
  "lib/maps/map.tsx": "export const Map = () => null;\n",
  "lib/requests/requests.ts": 'import { db } from "@/lib/db";\nexport const requests = () => db.from("requests").select();\n',
  "lib/payments/checkout.ts": 'import Stripe from "stripe";\nexport const checkout = () => new Stripe("x");\nexport const payout = () => null;\n',
  "lib/reminders/send.ts": 'import { send } from "@/lib/email/send";\nimport { requests } from "@/lib/requests/requests";\nexport const remind = async () => { await requests(); return send(); };\n',
  "lib/email/send.ts": 'import { Resend } from "resend";\nexport const send = () => new Resend("x");\n',
  "lib/auth/session.ts": 'import { createClient } from "@supabase/supabase-js";\nexport const user = () => createClient("x", "y").auth.getUser();\n',
  "lib/files/upload.tsx": 'import { db } from "@/lib/db";\nexport const Upload = () => db;\n',
  "lib/db.ts": 'import { createClient } from "@supabase/supabase-js";\nexport const db = createClient("x", "y");\n',
  "sample.tract": "tract: 1\nproduct: sample\nname: Sample\npromise: Requests handled the day they arrive\noffer: Request handling for a small team\nprice: $29 a month for a team\naudiences:\n  - id: teams\n    who: Small teams with too many requests\n",
};
// Days ago, what was merged and the files in it, the oldest first.
const MERGES: [number, string, string[]][] = [
  [40, "Members can set their days", ["app/members/page.tsx", "lib/match/find.ts"]],
  [21, "Prices without a fee", ["app/pricing/page.tsx"]],
  [9, "A request says when it’s ready", ["app/request/page.tsx", "lib/requests/requests.ts"]],
  [4, "Sign in by email link", ["lib/auth/session.ts"]],
  // The last one that was put live is the one before this.
  [1, "Members can add files", ["lib/files/upload.tsx", "app/join/page.tsx"]],
];
export const THREAD = "00000000-0000-4000-8000-000000000001";
export const SESSION = "00000000-0000-4000-8000-000000000002";
const LOOSE = "00000000-0000-4000-8000-000000000003";

export interface Made {
  dir: string;
  env: { TRACT_GH: string; TRACT_CLAUDE: string; TRACT_T3: string };
}
export const makeSample = (root: string, o: { agents?: boolean } = {}): Made => {
  const dir = join(root, "sample");
  const branch = join(root, "sample-reminders");
  const bin = join(root, "pretend");
  const put = (at: string, text: string, how = {}) => {
    mkdirSync(dirname(at), { recursive: true });
    writeFileSync(at, text, how);
  };
  const git = (at: string, days: number, ...a: string[]) => {
    const on = new Date(Date.now() - days * 86_400_000).toISOString();
    return execFileSync("git", ["-C", at, "-c", "user.name=Sample", "-c", "user.email=sample@example.com", ...a], { encoding: "utf8", env: { ...process.env, GIT_AUTHOR_DATE: on, GIT_COMMITTER_DATE: on } }).trim();
  };
  for (const [f, text] of Object.entries(FILES)) put(join(dir, f), text);
  git(dir, 60, "init", "-q", "-b", "main");
  git(dir, 60, "add", "-A");
  git(dir, 60, "commit", "-q", "-m", "The first Sample");
  for (const [days, says, files] of MERGES) {
    for (const f of files) put(join(dir, f), `${FILES[f] ?? ""}// ${says}\n`);
    git(dir, days, "commit", "-q", "-am", says);
  }
  const [head, live] = git(dir, 0, "log", "-2", "--format=%H").split("\n");
  // Nothing is ever asked of it: gh here is the pretend one below.
  git(dir, 0, "remote", "add", "origin", "https://github.com/example/sample.git");
  git(dir, 0, "update-ref", "refs/remotes/origin/main", head ?? "");
  git(dir, 0, "worktree", "add", "-q", "-b", "text-reminders", branch);
  put(join(branch, "lib/reminders/send.ts"), `${FILES["lib/reminders/send.ts"] ?? ""}export const text = () => null;\n`);
  put(join(branch, "lib/reminders/text.ts"), "export const words = () => \"Your request is ready tomorrow\";\n");

  const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
  const program = (name: string, text: string) => (put(join(bin, name), text, { mode: 0o755 }), join(bin, name));
  const runs = JSON.stringify({ check_runs: [{ name: "Tests", status: "completed", conclusion: "success", html_url: "https://example.com/checks", completed_at: ago(1) }] });
  const gh = program("gh", `#!/bin/sh
case "$4" in
  *check-runs*) echo '${runs}' ;;
  *statuses*) echo '${JSON.stringify([{ state: "success", environment_url: "https://sample.example", created_at: ago(3) }])}' ;;
  *deployments*) echo '${JSON.stringify([{ id: 1, sha: live, environment: "Production", created_at: ago(3) }])}' ;;
  *) exit 1 ;;
esac
`);
  const claudes = o.agents === false ? [] : [
    { sessionId: SESSION, cwd: dir, name: "Keep the date on the request page", status: "waiting", startedAt: ago(0.02) },
    { sessionId: LOOSE, cwd: dir, name: "Tidy up the code", status: "idle", startedAt: ago(0.1) },
  ];
  const claude = program("claude", `#!/bin/sh\n[ "$1" = agents ] && echo '${JSON.stringify(claudes)}' && exit 0\nexit 1\n`);
  const thread = { threadId: THREAD, providerInstanceId: "claudeAgent", title: "Send reminders by text", status: "running", updatedAt: ago(0.01), link: `https://example.com/threads/${THREAD}` };
  const t3 = program("t3", `#!/bin/sh\ncase "$2" in\n  list) echo '${JSON.stringify(o.agents === false ? [] : [thread])}' ;;\n  show) echo '${JSON.stringify({ thread: { ...thread, worktreePath: branch, branch: "text-reminders" } })}' ;;\n  *) exit 1 ;;\nesac\n`);
  return { dir, env: { TRACT_GH: gh, TRACT_CLAUDE: claude, TRACT_T3: t3 } };
};
// A made-up product that's mostly the work its AI does: one job's steps, an agent, two calls to a model, a
// place a person has to say yes, one that only might be, and a page to watch it on. Nobody's either.
const WORK: Record<string, string> = {
  "package.json": json({ name: "relay", dependencies: { next: "16", react: "19", ai: "7", "@ai-sdk/anthropic": "4", inngest: "4", resend: "6", "@supabase/supabase-js": "2" } }),
  "tsconfig.json": json({ compilerOptions: { paths: { "@/*": ["./*"] } } }),
  "supabase/migrations/001.sql": "create table requests (id uuid);\ncreate table answers (id uuid);\n",
  "app/layout.tsx": "export default function L({ children }) { return <body>{children}</body>; }\n",
  "app/page.tsx": page("Send a request. Get it back done.", "Relay reads it, does it, and asks a person when it should.", "Send one"),
  "app/approvals/page.tsx": page("Waiting for a yes", "Anything Relay won’t do alone.", "Say yes", 'import { requests } from "@/lib/requests/requests";\n'),
  "app/api/inngest/route.ts": 'import { intake } from "@/inngest/intake";\nexport const POST = () => intake;\n',
  "inngest/intake.ts": 'import { Inngest } from "inngest";\nimport { sort } from "@/lib/desk/sort";\nimport { answer } from "@/lib/desk/answer";\nimport { look } from "@/lib/desk/double-check";\nimport { send } from "@/lib/email/send";\nexport const intake = new Inngest({ id: "relay" }).createFunction({ id: "handle-a-request" }, { event: "request/sent" }, async ({ step }) => {\n  await step.run("read-it", sort);\n  await step.run("do-it", answer);\n  await step.run("check-the-answer", look);\n  await step.run("send-it-back", send);\n});\n',
  "lib/desk/sort.ts": 'import { generateObject } from "ai";\nexport const sort = () => generateObject({});\n',
  "lib/desk/double-check.ts": 'import { generateText } from "ai";\nexport const look = () => generateText({});\n',
  "lib/desk/answer.ts": 'import { ToolLoopAgent } from "ai";\nimport { requests } from "@/lib/requests/requests";\nexport const answer = new ToolLoopAgent({ model: "anthropic/claude", tools: { findRequest, changeDate, sendRefund }, toolApproval: { sendRefund: "user-approval" } });\n',
  "lib/summary/write.ts": 'import { client } from "./model";\nexport const summary = () => client.chat.completions.create({});\n',
  "app/api/summary/route.ts": 'import { summary } from "@/lib/summary/write";\nexport const GET = () => summary();\n',
  "lib/requests/requests.ts": 'import { createClient } from "@supabase/supabase-js";\nconst db = createClient("x", "y");\nexport const requests = () => db.from("requests").select();\nexport const answers = () => db.from("answers").select();\n',
  "lib/email/send.ts": 'import { Resend } from "resend";\nexport const send = () => new Resend("x");\n',
  "relay.tract": "tract: 1\nproduct: relay\nname: Relay\npromise: Send a request and get it back done\noffer: Request handling by the month\nprice: $400 a month\naudiences:\n  - id: teams\n    who: Teams with more requests than people\n",
};
export const makeRelay = (root: string): string => {
  const dir = join(root, "relay");
  for (const [f, text] of Object.entries(WORK)) {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    writeFileSync(join(dir, f), text);
  }
  const git = (...a: string[]) => execFileSync("git", ["-C", dir, "-c", "user.name=Sample", "-c", "user.email=sample@example.com", ...a], { encoding: "utf8" }).trim();
  git("init", "-q", "-b", "main");
  git("add", "-A");
  git("commit", "-q", "-m", "The first Relay");
  git("remote", "add", "origin", "https://github.com/example/relay.git");
  git("update-ref", "refs/remotes/origin/main", git("rev-parse", "HEAD"));
  writeFileSync(join(dir, "lib/desk/answer.ts"), `${WORK["lib/desk/answer.ts"] ?? ""}// Shorter answers\n`);
  return dir;
};
const pageAt = (path: string) => `sample/page/${encodeURIComponent(path)}`;
// Seven days of visits and errors for each page, as an agent would file them.
export const sampleNumbers = (days: readonly string[]): { metric: string; day: string; value: number; about: string }[] =>
  days.flatMap((day, i) => [
    ...([["/", 176], ["/members", 92], ["/request", 41], ["/reports", 19], ["/pricing", 28], ["/join", 9], ["/help", 6]] as const).map(([about, n]) => ({ metric: "visits", day, value: n + ((i * 7) % 11), about: pageAt(about) })),
    { metric: "errors", day, value: i > 4 ? 3 : 0, about: pageAt("/reports") }, { metric: "errors", day, value: 0, about: pageAt("/request") },
  ]);
