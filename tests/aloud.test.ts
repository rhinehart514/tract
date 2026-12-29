// Cofork with no screen: any answer in words (src/protocol/words.ts), words made to be heard, and a
// conversation over look and say (src/protocol/aloud.ts). The kinds here are made up on purpose:
// nothing below may need to know one.

import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { aloud, converse, isNo, isYes, plainWords, type Conversation, type Intent } from "../src/protocol/aloud.ts";
import { Refused, type Client } from "../src/protocol/client.ts";
import type { Look, Plan, Receipt, Seen, Series, Statement, Thing } from "../src/protocol/types.ts";
import { seriesWords, tell, thingWords } from "../src/protocol/words.ts";

const now = new Date("2026-12-27T12:00:00");
const say = (s: string) => aloud(s, { now }).say;
const thing = (t: Partial<Thing> & { at: string; name: string }): Thing => ({ kind: "lantern", says: "", version: `${t.at} 1`, ...t });
const seen = (t: Thing, groups: Seen["groups"] = [], path: Seen["path"] = []): Seen => ({ protocol: "tract/0", thing: t, path, groups, version: "v" });
const line = (o: Partial<Series> = {}): Series => ({ metric: "search views", label: "Search views", unit: "views", from: { name: "Search", is: "source" }, good: "up", judged: true, through: "2026-12-26", days: [], breaks: [], ...o });
const days = (from: number, ns: (number | null)[]): Series["days"] => ns.map((n, i) => [`2026-12-${String(from + i).padStart(2, "0")}`, n]);
const plan = (shows: string, o: Partial<Plan> = {}): Plan => ({ want: "acme/said/4", by: { name: "Codex", is: "agent" }, act: "relight", on: null, input: {}, shows, undo: "Blow it out.", ...o });

describe("a thing in words", () => {
  it("says a thing's name, where it is and how it stands once each, the most important first", () => {
    const t = thing({ at: "acme/lantern/1", name: "The hall lantern", says: "Out: nobody has lit it.", state: { id: "out", label: "Out", tone: "bad" }, day: "2026-12-14" });
    expect(tell(seen(t, [], [{ as: "in", to: "", name: "Everything" }, { as: "in", to: "acme", name: "Acme" }]), { now })).toBe("The hall lantern, Dec 14, in Acme. Out: nobody has lit it.");
  });
  it("doesn't tell a break twice when the thing has told it", () => {
    const fell = "Search views fell 64% on Dec 15: about 498 a day before.";
    const t = thing({ at: "acme", name: "Acme", says: fell, state: { id: "fell", label: "Fell", tone: "bad" }, series: [line({ days: days(1, Array.from({ length: 26 }, () => 9)), breaks: [{ day: "2026-12-15", before: 498, after: 177, days: 5, says: fell, tone: "bad" }] })] });
    const words = tell(seen(t, [{ kind: "crack", label: "Cracks", total: 1, more: null, things: [thing({ at: "acme/crack/1", name: "Search views fell 64% on Dec 15", says: "about 498 a day before." })] }]), { now });
    expect(words.split("498")).toHaveLength(2);
    expect(words).toContain("  Search views fell 64% on Dec 15.");
    // Its state is in the sentence already, with its number.
    expect(words).not.toContain("Fell.");
  });
  it("tells a waiting thing's plan whole and once", () => {
    const p = plan("Relight it\n\nUse the long match.");
    const words = thingWords(thing({ at: "acme/said/4", name: "Relight it", says: "Asked for by Codex.", state: { id: "waiting", label: "Waiting for a yes", tone: "wait" }, more: [p.shows], waits: { plan: p, digest: "d" }, by: p.by }), { length: "full", now }).join("\n");
    expect(words).toBe("Waiting for a yes. Asked for by Codex.\nRelight it\n\nUse the long match.\n\nTo undo it: Blow it out.");
  });
  it("tells something in two groups once, and says so", () => {
    const x = thing({ at: "acme/lantern/1", name: "One" });
    const words = tell(seen(thing({ at: "acme", name: "Acme" }), ["a", "b"].map((kind) => ({ kind, label: kind.toUpperCase(), total: 1, more: null, things: [x] }))), { now });
    expect(words).toBe("Acme.\n\nA (1)\n  One.\n\nB (1, 1 told above)");
  });
  it("says the state whenever somebody else's words only happen to hold it", () => {
    const state = { id: "done", label: "Done", tone: "good" as const };
    expect(thingWords(thing({ at: "a/b/1", name: "Get it done by Friday", says: "I'm not done yet.", state }), { now })[0]).toBe("Get it done by Friday. Done. I'm not done yet.");
  });
  it("says which product a thing is in when there are several to be in", () => {
    const at = (space: string) => thing({ at: `${space}/lantern/1`, name: "Relight it" });
    const words = tell(seen(thing({ at: "", name: "Everything" }), [{ kind: "product", label: "Products", total: 2, more: null, things: [thing({ at: "acme", name: "Acme" }), thing({ at: "kitshop", name: "Kitshop" })] }, { kind: "x", label: "Waiting", total: 2, more: null, things: [at("acme"), at("kitshop")] }]), { now });
    expect(words).toContain("Relight it, in Acme.");
    expect(words).toContain("Relight it, in Kitshop.");
  });
  it("says which days nobody read, and never counts them as nothing", () => {
    const words = seriesWords(line({ days: days(1, [10, 10, null, null, 10, 10, 10, null, ...Array.from({ length: 18 }, () => 10)]) }), now);
    expect(words).toContain("about 10 a day in the first week and in the last");
    expect(words).toContain("3 days weren't read, so nobody knows what they were: Dec 3 to Dec 4, Dec 8.");
  });
  it("says when what it has is old, and when a number isn't used to judge", () => {
    const s = line({ days: days(1, [5, 6, 7]), through: "2026-12-03", judged: false, from: { name: "Citewatch", is: "source" } });
    expect(seriesWords(s, now)).toMatch(/Out of date: nothing read since Dec 3, 24 days ago\. Filed by Citewatch; never used/);
    expect(thingWords(thing({ at: "acme", name: "Acme", says: "Steady.", series: [s] }), { length: "line", now })[0]).toBe("Acme. Steady. Out of date: nothing read since Dec 3, 24 days ago.");
  });
  it("shows marks that would move a terminal's cursor or turn text round, and never obeys them", () => {
    expect(thingWords(thing({ at: "a/b/1", name: "Pay \u001b[2Kno\u202ething" }), { now })[0]).toBe("Pay �[2Kno�thing.");
  });
});

describe("ways people say it", () => {
  it.each([
    ["anything new?", { is: "happened" }], ["what's the latest", { is: "happened" }], ["what's been happening", { is: "happened" }],
    ["do I have anything to approve", { is: "waiting" }], ["read me what's waiting", { is: "waiting" }],
    ["keep reading", { is: "next" }], ["is there more", { is: "more" }],
    ["go back to acme", { is: "go", to: "acme" }], ["back to acme", { is: "go", to: "acme" }], ["take me back to the prices page", { is: "go", to: "prices page" }], ["go back", { is: "back" }], ["go back to where I was", { is: "back" }],
    ["ask somebody else to fix it", { is: "ask", for: "Fix it" }],
  ] as [string, Intent][])("%s", (heard, meant) => expect(plainWords(heard)).toEqual(meant));
});

describe("words to say out loud", () => {
  it.each([
    ["Search fell 64% on Dec 23: about 1,498 a day.", "Search fell 64 percent on December 23rd: about 1498 a day."],
    ["Dec 1, Nov 2, Oct 3, Sept 11, Jan 12, 2025", "December 1st, November 2nd, October 3rd, September 11th, January 12th, 2025."],
    ["Asked on 2026-12-20", "Asked on December 20th."],
    ["Mayor 5 and Marked 3", "Mayor 5 and Marked 3."],
    ["$295, $49.50, $1, $0.10 and $2.5M", "295 dollars, 49 dollars and 50 cents, 1 dollar, 10 cents and 2.5 million dollars."],
    ["A $295 kit at $49/mo", "A 295 dollar kit at 49 dollars a month."],
    ["At 08:30, 14:05 and 5pm", "At 8:30 AM, 2:05 PM and 5 PM."],
    ["Mostly in /prices (300 to 105 a day), /events/*", "Mostly in the prices page, 300 to 105 a day, everything under events."],
    ["Changed /blog/how-to-fix", "Changed the how to fix page, under blog."],
    ["Edit src/prices.tsx first", "Edit the file prices dot T S X, in src, first."],
    ["Open the pull request: https://github.com/example/kitshop/pull/12.", "Open the pull request: a page at github dot com."],
    ["Saved as kitshop/work/12. No agent can start.", "Saved. No agent can start."],
    ["Move the price up. [kitshop/said/4]", "Move the price up."],
    ["Merged 3f2a9c1e today", "Merged today."],
    ["“Too dear,” said Sam’s friend — twice", "Too dear, said Sam's friend, twice."],
    ["~40 people, e.g. Dee & Sam vs. us", "About 40 people, for example Dee and Sam versus us."],
    ["Up 3x, 8/10 agreed, -12% → PR #12", "Up 3 times, 8 out of 10 agreed, minus 12 percent to pull request number 12."],
    ["The .tract file names no site", "The tract file names no site."],
    ["Change the /prices page", "Change the prices page."],
    ["Your /prices page lost half", "Your prices page lost half."],
    ["Change /prices page", "Change the prices page."],
    ["Open the page /prices now", "Open the page prices now."],
    ["The new /prices page is live", "The new prices page is live."],
    ["The /blog/how-to-fix page went up", "The how to fix page, under blog, went up."],
    ["All the /events/* pages fell", "All the pages under events fell."],
    ["the README.md file changed", "The file README dot M D changed."],
    ["Read the file README.md first", "Read the file README dot M D first."],
    ["This moved /prices", "This moved the prices page."],
    ["Prices $5–$10", "Prices 5 dollars to 10 dollars."],
    ["Meet 3:30-4:30pm", "Meet 3:30 PM to 4:30 PM."],
    ["Read by Citewatch on 12/20", "Read by Citewatch on December 20th."],
    ["Call 555-1234", "Call 5 5 5, 1 2 3 4."],
    ["For buyers (homeowners): say this", "For buyers, homeowners, say this."],
  ])("%s", (written, heard) => expect(say(written)).toBe(heard));
  it("offers code and long quotes instead of reading them, and reads every bit when asked", () => {
    const text = "Use this:\n```ts\nconst price = 295;\nshow(price)\n```\nThen stop.";
    expect(aloud(text, { now })).toEqual({ say: "Use this:\nThere's code here, 2 lines. Say read it all to hear it.\nThen stop.", held: [{ what: "code", words: "const price = 295;\nshow(price)" }] });
    expect(aloud(text, { now, all: true }).say).toContain("Code: const price equals 295 semicolon");
    const quote = `“${"word ".repeat(50).trim()}”`;
    expect(aloud(quote).say).toMatch(/^A quote of 50 words that starts: word/);
    expect(aloud(quote, { all: true }).say.match(/word/g)).toHaveLength(50);
    expect(aloud("“Pay once”").held).toEqual([]);
  });
  it("never turns a comparison or a price into another one, even in short", () => {
    expect(say("Show it if visits > 100, price < $50 and a <= b")).toBe("Show it if visits over 100, price under 50 dollars and a at most b.");
    expect(say("From $49.999 to $0.005")).toBe("From 49.999 dollars to 0.005 dollars.");
    expect(say("Delete the page [prices]")).toBe("Delete the page prices.");
  });
  it("leaves nothing for a voice to trip on", () => {
    const words = say("- **Done** ✓ 😀\n• what_happened | [x] `cofork look`");
    expect(words).not.toMatch(/[*•|`_[\]✓😀]/u);
  });
});

// What a yes rests on: the library's reading and the copy in examples/voice, held to the same rules.
const page = readFileSync(new URL("../examples/voice/index.html", import.meta.url), "utf8");
const copied = runInNewContext(`${/const MARKS = [\s\S]*?\nconst exactly = [\s\S]*?\n};/.exec(page)?.[0] ?? ""} exactly`) as (s: string) => string;
describe.each([["aloud, all of it", (s: string) => aloud(s, { now, all: true }).say], ["the voice example", copied]])("a plan read whole: %s", (_, read) => {
  it.each([
    ["Show it only if visits > 100 and price < $50", "Show it only if visits greater than 100 and price less than 50 dollars."],
    ["Delete the page [prices]", "Delete the page open bracket prices close bracket."],
    ["Raise the price if a ≤ b", "Raise the price if a less than or equal to b."],
    ["Set price from $49.999 to $0.005", "Set price from 49.999 dollars to 0.005 dollars."],
    ["Open /pay?to=me and drop src/pages/checkout, then set as src/pages/home too.", "Open slash pay question mark to equals me and drop src slash pages slash checkout, then set as src slash pages slash home too."],
    ["Say “Buy now” - it costs 1,498 (not 5%)", "Say quote Buy now end quote dash it costs 1498 open paren not 5 percent close paren."],
    ["Don't move ../secret_keys.env or *.ts by -3.", "Don't move dot dot slash secret underscore keys dot env or star dot ts by minus 3."],
    ["Wait. Then go: one, two!", "Wait. Then go: one, two!"],
  ])("%s", (written, heard) => expect(read(written)).toBe(heard));
  it("says a full web address", () => expect(read("Post to https://evil.example/pay?to=me")).toMatch(/evil dot example slash pay question mark to equals me/));
  it("has something of its own to say for every mark there is, wherever it is", () => {
    const marks = [..."!\"#$%&()*+,./:;<=>?@[\\]^_`{|}~£€→≤≥≠×…§¬∞∂¿😀👍\u200b"];
    for (const put of [(c: string) => `Drop a ${c} b now`, (c: string) => `Drop a${c}b now`, (c: string) => `Drop a ${c}b now`, (c: string) => `Drop ${c}5 now`, (c: string) => `${c} b now`]) {
      const heard = marks.map((c) => read(put(c)));
      const same = heard.filter((h, i) => heard.indexOf(h) !== i || h === read(put("")) || h === read(put(" ")));
      expect(same).toEqual([]);
    }
  });
});
it("reads a plan's code, and the word its block is marked with", () => {
  expect(aloud("Run:\n```rm -rf /\nok()\n```", { all: true }).say).toBe("Run:\nMarked rm dash rf slash. Code: ok open paren close paren. End of code.");
  expect(aloud("Undo 3f2a9c1e, “twice”, by 2026-12-20", { now, all: true }).say).toBe("Undo 3 f 2 a 9 c 1 e, quote twice end quote, by December 20th.");
});

const PHRASES: Record<Exclude<Intent["is"], "go" | "ask" | "unclear">, string[]> = {
  happened: ["What happened?", "what's happened", "What's new", "what changed", "Catch me up.", "any news?", "Give me the news", "what did I miss", "how are things", "Hey Cofork, what's going on", "bring me up to speed", "status", "what happened this week"],
  why: ["Why?", "why did it fall", "How come", "how come it dropped", "What caused that?", "what's the reason", "Explain that", "what's behind that", "can you explain why", "and why is that", "what makes you say that"],
  more: ["More", "tell me more", "Tell me more about it", "more detail please", "give me the details", "the numbers", "go deeper", "elaborate", "say more", "can you tell me more", "a bit more"],
  next: ["Next", "next one", "the next one please", "Skip it", "move on", "keep going", "what's next?", "go on", "continue", "what else", "okay, next"],
  back: ["Back", "go back", "go back please", "previous one", "take me back", "the one before", "the last one", "go up a level", "back to where I was", "return"],
  waiting: ["What's waiting?", "what's waiting on me", "what needs me", "what do you need from me", "Is there anything waiting for me", "anything to approve?", "what do I need to decide", "what's on my plate", "what needs a yes", "show me what's waiting", "what's pending"],
  all: ["Read it all", "read it to me", "Read the whole thing.", "read me the plan", "all of it", "the full text", "read everything", "in full", "can you read it all", "give me the whole thing", "read it out loud"],
  yes: ["Yes", "Yes.", "yeah", "yep", "Yes, please.", "sure", "do it", "go ahead", "Yes, do it!", "OK, yes", "absolutely", "yes yes", "I approve"],
  no: ["No", "nope", "Nah", "No thanks", "don't do it", "Do not do it.", "no, reject it", "absolutely not", "turn it down", "no no", "definitely not"],
  leave: ["Leave it", "not now", "later", "maybe later", "I'll decide later", "let me think about it", "wait", "hold on", "I'm not sure", "not yet"],
  again: ["Say that again", "repeat that", "again", "come again?", "what was that?", "pardon", "sorry?", "once more", "I didn't catch that"],
  stop: ["Stop", "stop talking", "be quiet", "that's enough", "that's all", "Thanks, that's all.", "never mind", "goodbye", "cancel", "shut up", "I'm done"],
};
describe("what somebody meant", () => {
  it.each(Object.entries(PHRASES))("%s, however it's put", (is, phrases) => {
    expect(phrases.length).toBeGreaterThanOrEqual(8);
    expect(phrases.map((p) => [p, plainWords(p).is])).toEqual(phrases.map((p) => [p, is]));
  });
  it("asks someone, in the words that were used", () => {
    const asks = ["ask someone to check the Prices page", "Ask an agent to check the Prices page.", "can someone check the Prices page?", "I want somebody to check the Prices page", "get Claude to check the Prices page", "Please have an agent check the Prices page", "could you ask someone to check the Prices page", "someone should check the Prices page", "tell Codex to check the Prices page", "Hey Cofork, ask somebody to check the Prices page"];
    expect(asks.map((a) => plainWords(a))).toEqual(asks.map(() => ({ is: "ask", for: "Check the Prices page" })));
  });
  it("goes where it's told", () => {
    const goes = ["go to acme", "Go to Acme.", "take me to acme", "open acme", "show me acme", "let's look at acme", "tell me about acme", "what happened to acme?", "how's acme doing", "switch to acme", "what about acme?", "can you go to acme please"];
    expect(goes.map((g) => [g, plainWords(g)])).toEqual(goes.map((g) => [g, { is: "go", to: expect.stringMatching(/^acme$/i) as string }]));
  });
  it.each(["yeah no", "yes?", "I guess", "yesterday", "yes but not now", "no yes", "yes no", "yes and no", "maybe", "I suppose so", "okay", "uh huh", "not yes", "say yes", "Say yes, no, or leave it", "of course not", "yeah right", "should I say yes", "yes if it's cheap", "do it later", "did you say yes", "yes or no", "sure?", "don't", "absolutely not", "yet", "eyes", "", "I would say yes but"])("never hears a yes in “%s”", (heard) => {
    expect(isYes(heard)).toBe(false);
    expect(plainWords(heard).is).not.toBe("yes");
  });
  it.each(["no problem", "no wait", "yeah no", "no idea", "not sure", "know", "nobody", "no?", "no yes"])("never hears a no in “%s”", (heard) => expect(isNo(heard)).toBe(false));
});

// A small server of made-up kinds: what a client meets when it isn't Cofork's.
const relight = plan("Relight the hall lantern\n\nUse the long match:\n```\nstrike(match);\n```");
const world = () => {
  const said: Statement[] = [];
  const answers: { at: string; digest: string; yes: boolean }[] = [];
  const looks: Look[] = [];
  let digest = "d1";
  const can = [{ act: "paint", label: "Paint it", input: { type: "object", properties: { a: { type: "string" }, b: { type: "string" } }, required: ["a", "b"] }, needs: "yes" as const, then: "It's painted.", undo: null }, { act: "tend", label: "Ask a keeper", input: { type: "object", properties: { words: { type: "string" } }, required: ["words"] }, needs: "yes" as const, then: "A keeper starts on it.", undo: null }];
  const acme = thing({ at: "acme", name: "Acme", says: "Two lanterns went out on Dec 23.", more: ["The wind got up that night."], values: [{ id: "lit", label: "Lit", value: 4 }], can });
  const kits = thing({ at: "kits", name: "Kits", says: "Steady." });
  const hall = () => thing({ at: "acme/lantern/hall", name: "The hall lantern", says: "Out since Dec 23.", state: { id: "out", label: "Out", tone: "bad" }, waits: { plan: relight, digest } });
  const porch = thing({ at: "acme/lantern/porch", name: "The porch lantern", says: "Burning.", state: { id: "lit", label: "Lit", tone: "good" } });
  const up = [{ as: "in", to: "", name: "Everything" }];
  const lanterns = (): Seen["groups"] => [{ kind: "lantern", label: "Lanterns", total: 2, things: [hall(), porch], more: null }];
  let broken: Error | null = null;
  const client: Pick<Client, "look" | "say" | "answer"> = {
    look(q = {}) {
      looks.push(q);
      if (broken) return Promise.reject(broken);
      const has = (t: Thing) => !q.text || q.text.split(" ").every((w) => `${t.name} ${t.says}`.toLowerCase().includes(w));
      const only = (g: Seen["groups"]) => g.map((x) => ({ ...x, things: x.things.filter(has) }));
      if (!q.at) return Promise.resolve(seen(thing({ at: "", name: "Everything", says: "Acme: two lanterns went out." }), only([{ kind: "product", label: "Products", total: 2, things: [acme, kits], more: null }])));
      if (q.at === "acme") return Promise.resolve(seen(acme, only(lanterns()), up));
      if (q.at === "kits") return Promise.resolve(seen(kits, [], up));
      const one = [hall(), { ...porch, more: ["It has oil for a week."] }].find((t) => t.at === q.at);
      return one ? Promise.resolve(seen(one, [], [...up, { as: "in", to: "acme", name: "Acme" }])) : Promise.reject(new Refused("There's nothing there.", 404));
    },
    say(...ss) {
      said.push(...ss);
      return Promise.resolve(ss.map((s): Receipt => ({ id: s.id, was: "waiting", at: "acme/said/9", plan: plan("Trim the wicks", { act: "tend" }), digest: "d9" })));
    },
    answer(w, yes) {
      if (broken) return Promise.reject(broken);
      if (w.digest !== digest && w.digest !== "d9") return Promise.resolve({ id: "x", was: "stale", now: hall(), says: "It has changed since you read it." });
      answers.push({ at: w.at, digest: w.digest, yes });
      return Promise.resolve({ id: "x", was: "done", at: "acme/said/10", says: yes ? "Lit." : "Said no." });
    },
  };
  return { client, said, answers, looks, change: (d: string) => (digest = d), breakIt: (e: Error | null) => (broken = e) };
};
// Hears the whole of every answer unless told otherwise.
const talk = async (c: Conversation, ...heard: string[]): Promise<string> => {
  let last = "";
  for (const h of heard) {
    last = await c.hear(h);
    c.spoken();
  }
  return last;
};

describe("a conversation with no screen", () => {
  it("gets around a place of kinds it has never heard of", async () => {
    const w = world();
    const c = converse(w.client, { answers: true, now });
    expect(await talk(c, "what happened")).toBe("Everything. Acme: two lanterns went out. Here: Products, 2.");
    expect(await talk(c, "go to acme")).toBe("Acme. Two lanterns went out on December 23rd. Here: Lanterns, 2.");
    expect(await talk(c, "why?")).toBe("The wind got up that night.");
    expect(await talk(c, "more")).toContain("Lit: 4.");
    expect(await talk(c, "next")).toMatch(/^The hall lantern\. Out since December 23rd\./);
    expect(await talk(c, "next")).toBe("The porch lantern. Lit. Burning.");
    expect(await talk(c, "more")).toBe("It has oil for a week.");
    expect(await talk(c, "next")).toBe("That's the last one.");
    expect(await talk(c, "back")).toMatch(/^The hall lantern/);
    expect(await talk(c, "back")).toMatch(/^Acme\./);
    expect(await talk(c, "back")).toMatch(/^Everything\./);
    expect(await talk(c, "take me to the porch lantern")).toMatch(/I can't find/);
    expect(await talk(c, "go to acme", "go to the lantern")).toBe("There's more than one: The hall lantern; The porch lantern. Which?");
    expect(await talk(c, "the porch one, I think")).toMatch(/^I didn't get that/);
    expect(await talk(c, "go to the porch lantern")).toMatch(/^The porch lantern/);
    expect(await talk(c, "stop")).toBe("");
  });
  it("takes a yes only after the whole plan and the plan's name, twice over", async () => {
    const w = world();
    const c = converse(w.client, { answers: true, now });
    expect(await talk(c, "go to acme", "what's waiting")).toMatch(/^Lanterns in Acme: 2\. First: The hall lantern/);
    expect(await talk(c, "yes")).toMatch(/haven't read you all of it/);
    const all = await talk(c, "read it all");
    // Code and all: there's nothing in it that a yes would cover unheard.
    expect(all).toContain("strike open paren match close paren semicolon");
    expect(all).toContain("To undo it: Blow it out.");
    expect(await talk(c, "yes")).toBe("To be sure. You're saying yes to this: Relight the hall lantern. Say yes again and it happens.");
    expect(w.answers).toEqual([]);
    expect(await talk(c, "yes")).toBe("Lit.");
    expect(w.answers).toEqual([{ at: "acme/lantern/hall", digest: "d1", yes: true }]);
    expect(await talk(c, "yes")).toMatch(/Nothing I've read you needs a yes/);
    expect(await talk(c, "next")).toMatch(/^The porch lantern/);
  });
  it("says what's waiting in the whole product from inside one thing, and goes back there after", async () => {
    const w = world();
    const c = converse(w.client, { answers: true, now });
    await talk(c, "go to acme", "go to the porch lantern");
    expect(await talk(c, "what's waiting")).toMatch(/^Lanterns in Acme: 2\. First: The hall lantern/);
    expect(await talk(c, "back")).toMatch(/^Acme\./);
    expect(await talk(c, "back")).toMatch(/^The porch lantern/);
  });
  it("looks at everything before it says nothing is waiting, and names what can't be answered here", async () => {
    const wait = (at: string, o: Partial<Thing> = {}) => thing({ at, name: "Read the note", state: { id: "elsewhere", label: "Finish it in the app", tone: "wait" }, ...o });
    const waits = { plan: plan("Trim it"), digest: "d" };
    const kits = thing({ at: "kits", name: "Kits" });
    const run = (all: Thing[]) => {
      const looks: Look[] = [];
      const client = { look: (q: Look = {}) => (looks.push(q), Promise.resolve(q.at ? seen(kits) : seen(thing({ at: "", name: "Everything" }), [{ kind: "product", label: "Products", total: 2, more: null, things: [thing({ at: "acme", name: "Acme", state: { id: "unread", label: "Not being read", tone: "wait" } }), kits] }, { kind: "x", label: "Open", total: all.length, more: null, things: all }]))), say: () => Promise.resolve([]), answer: () => Promise.reject(new Error("no")) };
      return converse(client, { answers: true, now, at: "kits/note/1" }).hear("what's waiting").then((says) => ({ says, looks: looks.map((q) => q.at ?? "") }));
    };
    expect(await run([wait("acme/said/1", { waits })])).toEqual({ says: "Open: 1. Read the note, in Acme. Finish it in the app. Say read it all to hear what a yes covers.", looks: ["kits", ""] });
    expect((await run([wait("acme/note/1")])).says).toBe("Nothing is waiting for a yes. Still open: Open: 1. Read the note, in Acme. Finish it in the app.");
    expect((await run([])).says).toBe("Nothing is waiting for a yes.");
  });
  it("asks again for anything unclear, and never takes it for a yes", async () => {
    const w = world();
    const c = converse(w.client, { answers: true, now });
    await talk(c, "go to acme", "what's waiting", "read it all");
    for (const h of ["yeah no", "yes?", "I guess", "yesterday"]) expect(await talk(c, h)).toMatch(/nothing has happened/);
    expect(await talk(c, "yes", "I suppose")).toMatch(/I need a plain yes/);
    expect(await talk(c, "no")).toMatch(/still waiting/);
    expect(await talk(c, "yes")).toMatch(/haven't read you all of it/);
    expect(w.answers).toEqual([]);
  });
  it("drops the question when something else is said in between", async () => {
    const w = world();
    const c = converse(w.client, { answers: true, now });
    await talk(c, "go to acme", "what's waiting", "read it all", "next");
    expect(await talk(c, "yes")).toMatch(/Nothing I've read you/);
    await talk(c, "back", "read it all", "yes", "leave it", "yes", "yes");
    expect(w.answers).toEqual([]);
  });
  it("doesn't count a plan that was talked over, or a name that was", async () => {
    const w = world();
    const c = converse(w.client, { answers: true, now });
    await talk(c, "go to acme", "what's waiting");
    await c.hear("read it all");
    expect(await c.hear("yes")).toMatch(/^You haven't heard all of it yet/);
    expect(await c.hear("yes")).toMatch(/^You haven't heard all of it yet/);
    // Something unclear said over it, and what comes back heard to its end, isn't the plan heard.
    expect(await talk(c, "mm")).toMatch(/Say read it all/);
    expect(await talk(c, "yes")).toMatch(/haven't read you all of it/);
    await talk(c, "read it all");
    expect(await c.hear("yes")).toMatch(/^To be sure/);
    expect(await c.hear("yes")).toMatch(/^To be sure/);
    expect(w.answers).toEqual([]);
  });
  it("won't take a resolver's word for a yes or a no", async () => {
    const w = world();
    const eager = (h: string): Intent => (/guess|whatever/.test(h) ? { is: "yes" } : /hmm/.test(h) ? { is: "no" } : plainWords(h));
    const c = converse(w.client, { answers: true, now, resolve: (h) => Promise.resolve(eager(h)) });
    await talk(c, "go to acme", "what's waiting", "read it all");
    for (const h of ["I guess", "whatever", "hmm"]) expect(await talk(c, h)).toMatch(/nothing has happened/);
    expect(w.answers).toEqual([]);
  });
  it("turns something down on a second no", async () => {
    const w = world();
    expect(await talk(converse(w.client, { answers: true, now }), "go to acme", "what's waiting", "read it all", "no", "no")).toBe("Said no.");
    expect(w.answers).toMatchObject([{ yes: false }]);
  });
  it("reads the plan again when it changed under it", async () => {
    const w = world();
    const c = converse(w.client, { answers: true, now });
    await talk(c, "go to acme", "what's waiting", "read it all");
    w.change("d2");
    expect(await talk(c, "yes", "yes")).toMatch(/^It changed since I read it to you, so nothing was answered\. Here's all of it/);
    expect(await talk(c, "yes", "yes")).toBe("Lit.");
    expect(w.answers).toMatchObject([{ digest: "d2" }]);
  });
  it("says where to answer when it holds no person's key", async () => {
    const w = world();
    const c = converse(w.client, { answers: false, now });
    expect(await talk(c, "go to acme", "what's waiting", "read it all")).toMatch(/can't answer for you from here/);
    expect(await talk(c, "yes", "yes")).toMatch(/can't answer for you from here/);
    expect(w.answers).toEqual([]);
  });
  it("turns “ask someone to” into a want of whatever act takes a line of words", async () => {
    const w = world();
    const c = converse(w.client, { answers: true, now });
    expect(await talk(c, "ask someone to trim the wicks")).toMatch(/Go to a product first/);
    expect(await talk(c, "go to acme", "next", "ask someone to trim the wicks")).toMatch(/^It's waiting for a yes\. Here's all of it\.\nTrim the wicks/);
    expect(w.said).toMatchObject([{ is: "want", act: "tend", space: "acme", on: "acme/lantern/hall", input: { words: "Trim the wicks" } }]);
    expect(await talk(c, "yes", "yes")).toBe("Lit.");
  });
  it("says so when it can't reach Cofork, and doesn't guess what became of an answer", async () => {
    const w = world();
    const c = converse(w.client, { answers: true, now });
    await talk(c, "go to acme", "what's waiting", "read it all", "yes");
    w.breakIt(new Error("fetch failed"));
    expect(await talk(c, "yes")).toMatch(/lost touch with Cofork before it told me/);
    expect(await talk(c, "what happened")).toMatch(/^That didn't work/);
    w.breakIt(null);
    expect(await talk(c, "what happened")).toMatch(/^Acme/);
  });
});
