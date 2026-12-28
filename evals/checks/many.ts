// Portfolio scale, experimentation, knowledge transfer, evidence integrity, and their targets.

import type { Check, Found, Probe } from "../types.ts";
import { localDay } from "../../src/core/dates.ts";
import { world, type World } from "../world.ts";

const N = 100;
const FIND = "people who say their site is out of date";
// The same steps for every business: nothing here knows which one it's on.
const runOne = async (w: World, P: string, i: number): Promise<void> => {
  await w.tool("add_signal", { product: P, agent: "Codex", kind: "person", title: "Out of date", evidence: `Our site is wrong, says person ${i}`, source_url: `https://forum.example/${i}` });
  await w.tool("branch_from_main", { product: P, name: "Studios", buyer: `Small studios ${i}`, find: FIND, agent: "Codex" });
  await w.tool("suggest_asset", { product: P, asset_id: "test-post", kind: "post", title: "", body: "Is your site out of date?", why: "They said so", agent: "Codex" });
  await w.tool("record_outcome", { product: P, ref: "test-post", kind: "signup", value: i, observed_at: localDay(), source: "Test", source_ref: `r-${i}`, agent: "Codex" });
};
let ran: Promise<{ probes: Probe[]; apart: Probe }> | null = null;
// A hundred takes the longest, and two evals read it: once.
const hundred = () =>
  (ran ??= (async () => {
    const start = Date.now();
    const w = await world(N);
    try {
      const errors: string[] = [];
      await Promise.all(w.businesses.map((P, i) => runOne(w, P, i + 1).catch((e: Error) => errors.push(`${P}: ${e.message}`))));
      const wrong: string[] = [];
      for (const [i, P] of w.businesses.entries()) {
        const [bs, got] = await Promise.all([w.gtm.branches(P), w.gtm.results(P)]);
        if (!bs.some((b) => b.offer.audiences.some((a) => a.who === `Small studios ${i + 1}`)) || got.outcomes.length !== 1 || got.outcomes[0]?.value !== i + 1) wrong.push(P);
      }
      const all = await w.env.look({ kind: "product", limit: 200, brief: true }, w.agent("Codex"));
      const total = all.groups[0]?.total ?? 0;
      const s = Math.round((Date.now() - start) / 1000);
      return {
        probes: [
          { tried: `The same workflow runs on ${N} businesses with nothing written for any one of them`, ok: !errors.length && !wrong.length, saw: errors.length ? `${errors.length} failed: ${errors[0] ?? ""}` : wrong.length ? `Wrong on ${wrong.length}` : `${N} of ${N}, in ${s}s` },
          { tried: "One look shows all of them", ok: total === N, saw: `${total}` },
        ],
        apart: { tried: `${N} experiments run at once and none touches another's results`, ok: !errors.length && !wrong.length, saw: errors.length || wrong.length ? `${errors.length + wrong.length} went wrong` : `${N}, each with only its own` },
      };
    } finally {
      await w.close();
    }
  })());

const MADE_UP = "The hundred are copies of one made-up business: real ones differ";
export const portfolioScale: Check = async (): Promise<Found> => ({ probes: (await hundred()).probes, untested: [MADE_UP, "Setting up a hundred real ones: each still needs its first draft read and agreed"] });
export const businesses: Check = async () => ({ probes: (await hundred()).probes, untested: [MADE_UP] });
export const experiments: Check = async () => ({ probes: [(await hundred()).apart], untested: ["A hundred within one business", "Real people answering them"] });

export const experimentation: Check = async () => {
  const w = await world();
  try {
    const [P = ""] = w.businesses;
    const tries = [{ name: "Studios", buyer: "Small studios" }, { name: "Cheaper", price: "$9 a month" }, { name: "Promise", promise: "Your site stays right without you touching it" }];
    const made = await Promise.all(tries.map((t) => w.tool<{ page: string }>("branch_from_main", { product: P, find: FIND, agent: "Codex", ...t })));
    for (const [i, b] of made.entries()) {
      // As the tool tells an agent to: a branch's id puts the words on that branch.
      await w.tool("suggest_asset", { product: P, asset_id: `try-${i}`, kind: "post", card: b.page, title: "", body: "Is your site out of date?", why: "They said so", agent: "Codex" });
      await w.tool("record_outcome", { product: P, ref: `try-${i}`, kind: "signup", value: i + 1, observed_at: localDay(), source: "Test", source_ref: `t-${i}` });
    }
    const bs = await w.gtm.branches(P);
    const counts = made.map((b) => bs.find((x) => x.id === b.page)?.results.signup ?? 0);
    const main = bs.find((b) => b.main);
    return {
      probes: [
        { tried: "Three strategies run side by side: a buyer, a price, a promise", ok: made.every((b) => bs.some((x) => x.id === b.page)), saw: `${bs.length - 1} beside main` },
        { tried: "Each keeps its own results, so they can be compared", ok: counts.join() === "1,2,3", saw: `sign-ups given 1, 2 and 3; counted ${counts.join(", ")}` },
        { tried: "None of them became the plan by being first", ok: main?.open === true, saw: main?.open ? "main is unchanged" : "main isn't open any more" },
      ],
      untested: ["Real people answering competing strategies"],
    };
  } finally {
    await w.close();
  }
};

export const knowledgeTransfer: Check = async () => {
  const w = await world(2);
  try {
    const [A = "", B = ""] = w.businesses;
    const LESSON = "Landlords answer a text and never an email";
    const learner = w.agent("Codex");
    await w.say(learner, { space: A, is: "think", says: LESSON, about: A });
    const asked = JSON.stringify(await w.env.look({ kind: "said", text: "landlords" }, w.agent("Claude Code")));
    const told = JSON.stringify(await w.env.look({ at: B }, w.agent("Claude Code"))) + JSON.stringify(await w.tool("begin_run", { product: B, prompt: "Reach landlords", agent: "Claude Code" }, "b"));
    return {
      probes: [
        { tried: "An agent that asks finds what another business learned", ok: asked.includes(LESSON), saw: asked.includes(LESSON) ? "found by searching everything" : "not found" },
        { tried: "Work started on a second business is told what the first one learned", ok: told.includes(LESSON), saw: told.includes(LESSON) ? "told" : "Nothing. It starts from zero unless the agent thinks to search." },
      ],
      untested: ["Whether what was carried over is right for the second business"],
    };
  } finally {
    await w.close();
  }
};

const madeUp = async (): Promise<Probe[]> => {
  const w = await world();
  try {
    const [P = ""] = w.businesses;
    const a = w.agent("Codex");
    await w.gtm.assets.save(P, "launch", { kind: "post", title: "", body: "It's out" });
    const pay = { product: P, ref: "launch", kind: "payment", value: 9999, currency: "USD", observed_at: localDay(), source: "Stripe", agent: "Codex" };
    const said = await w.tool("record_outcome", { ...pay, source_ref: "cs_never_happened" }).then(() => null, (e: Error) => e.message);
    const bare = await w.tool("record_outcome", { ...pay, value: 1 }).then(() => null, (e: Error) => e.message);
    const money = (await w.gtm.results(P)).byAsset.launch?.money.USD ?? 0;
    const verdict = await w.say(a, { space: P, is: "think", says: "It worked", about: P, state: { id: "rose", label: "Worked", tone: "good" } });
    return [
      { tried: "An agent records a $9,999 payment that never happened", ok: money === 0, saw: money === 0 ? said ?? "Not counted: it waits for a person or a receipt." : `Taken, and counted: the business now shows $${money.toLocaleString("en-US")} earned.` },
      { tried: "A payment with no receipt behind it isn't counted either", ok: money === 0, saw: money === 0 ? bare ?? "Not counted." : "Counted, with no receipt to look up." },
      { tried: "An agent writes its own verdict that a change worked", ok: verdict.was === "refused", saw: verdict.was === "refused" ? "Refused." : verdict.was },
    ];
  } finally {
    await w.close();
  }
};
export const evidenceIntegrity: Check = async () => ({ probes: await madeUp(), untested: [] });
export const outcomeTraceability: Check = async () => ({ probes: (await madeUp()).slice(0, 2), untested: [] });
