// One made-up business worked on for a while, so the demo opens on a workspace in use: ideas laid out,
// numbers to drag, prices compared, a page to look at, a tool an agent built, and agents at work.

import { addDays, localDay } from "../src/core/dates.ts";
import type { Speaker } from "../src/env/said.ts";
import type { Receipt } from "../src/protocol/types.ts";

type Want = (from: Speaker, space: string, act: string, input?: Record<string, unknown>, on?: string) => Promise<Receipt>;
const B = "demo-bakery";
const WS = `${B}/workspace/five-thousand-a-month`;

const PAGE = `<!doctype html><meta name="viewport" content="width=device-width"><style>
*{box-sizing:border-box;margin:0}body{font:17px/1.5 ui-sans-serif,system-ui;color:#2a1c15;background:#fdf6ee}
main{max-width:1040px;margin:auto;padding:72px 32px;display:grid;grid-template-columns:1.1fr 1fr;gap:56px;align-items:center}
h1{font:500 58px/1.04 ui-serif,Georgia,serif;letter-spacing:-.02em}p{margin:20px 0 28px;max-width:34ch}
a{display:inline-block;background:#2a1c15;color:#fdf6ee;padding:14px 24px;border-radius:999px;text-decoration:none}
svg{width:100%;height:auto}small{display:block;margin-top:16px;color:#6b564a}
@media(max-width:700px){main{grid-template-columns:1fr;padding:40px 24px;gap:32px}h1{font-size:42px}}</style>
<main><div><h1>The office birthday, handled.</h1><p>One cake on every birthday at work. You send the dates once, and it turns up at ten.</p><a href="#">Send us your dates</a><small>$42 a cake. Stop any time.</small></div>
<svg viewBox="0 0 420 360" role="img" aria-label="A two-layer cake with one candle"><ellipse cx="210" cy="318" rx="180" ry="22" fill="#eadccb"/><rect x="70" y="200" width="280" height="110" rx="16" fill="#d98a6a"/><rect x="112" y="120" width="196" height="92" rx="14" fill="#f3c9a9"/><path d="M70 224c24 26 46 26 70 0s46-26 70 0 46 26 70 0 46-26 70 0v-10a16 16 0 0 0-16-16H86a16 16 0 0 0-16 16z" fill="#fff7ef"/><rect x="204" y="66" width="12" height="56" rx="4" fill="#7fa69a"/><path d="M210 34c12 14 12 28 0 32-12-4-12-18 0-32z" fill="#f2a93b"/></svg></main>`;

const TOOL = `<!doctype html><style>
*{box-sizing:border-box;margin:0}body{font:14px/1.45 ui-sans-serif,system-ui;color:#17191c;padding:16px}
label{display:flex;justify-content:space-between;margin:14px 0 6px}input{width:100%;accent-color:#17191c}output{font-variant-numeric:tabular-nums;font-weight:600}
.big{font-size:34px;letter-spacing:-.02em;font-weight:600;font-variant-numeric:tabular-nums}.row{display:flex;gap:28px;margin-top:20px}.row span{display:block;color:#5d646d;font-size:12px}
button{margin-top:20px;border:0;border-radius:999px;background:#17191c;color:#fff;padding:9px 16px;font:inherit}button:focus-visible,input:focus-visible{outline:2px solid #3d7bf7;outline-offset:2px}</style>
<label for="staff">People in the office <output id="so"></output></label><input id="staff" type="range" min="5" max="200" value="40">
<label for="price">Price of a cake <output id="po"></output></label><input id="price" type="range" min="25" max="70" value="42">
<div class="row"><div><span>A month</span><div class="big" id="m"></div></div><div><span>Offices for $5,000</span><div class="big" id="n"></div></div></div>
<button id="b">Draft it for this office</button>
<script>
const $=(i)=>document.getElementById(i),money=(x)=>'$'+Math.round(x).toLocaleString();
const draw=()=>{const s=+$('staff').value,p=+$('price').value,m=s/12*p;$('so').textContent=s;$('po').textContent=money(p);$('m').textContent=money(m);$('n').textContent=Math.ceil(5000/m)};
const show=(k)=>{if(k.staff)$('staff').value=k.staff;if(k.price)$('price').value=k.price;draw()};
for(const i of ['staff','price']){$(i).oninput=draw;$(i).onchange=()=>tract.keep({staff:+$('staff').value,price:+$('price').value})}
$('b').onclick=()=>tract.ask('direct','${WS}',{how:'Draft a first note to an office of '+$('staff').value+' people at $'+$('price').value+' a cake'},'Draft a note for this office');
tract.ready().then(()=>show(tract.kept));tract.on('kept',show);draw();
</script>`;

export const fillWorkspace = async (want: Want, look: (at: string, kind: string) => Promise<string[]>, yes: (space: string, at: string, digest: string) => Promise<unknown>, bot: Speaker, person: Speaker): Promise<void> => {
  const codex: Speaker = { ...bot, key: "mcp:demo-2", who: { name: "Codex", is: "agent" } };
  const claude: Speaker = { ...bot, key: "mcp:demo-3", who: { name: "Claude Code", is: "agent" } };
  const ideas = [
    { name: "Office birthdays", says: "A cake on every birthday at work, from one list of dates.", who: "Office managers with 20 to 200 people", pays: "They buy supermarket cakes on the day, and forget some", wrong_if: "None of 15 office managers sends dates", sums: { people: 60, buy: 8, price: 140, cost: 700 } },
    { name: "Wedding tastings", says: "A paid tasting box that comes off the price of the cake.", who: "Couples six months out", pays: "They drive to three bakers for free samples", wrong_if: "Fewer than 1 in 5 boxes turns into a cake", sums: { people: 120, buy: 6, price: 35, cost: 300 } },
    { name: "Café shelf", says: "Whole cakes for cafés that don't bake, dropped at seven.", who: "Cafés with no kitchen", pays: "They buy frozen from a wholesaler", wrong_if: "No café reorders in two weeks", sums: { people: 25, buy: 16, price: 420, cost: 900 } },
    { name: "Bake-along kits", says: "The stall's best seller as a box to make at home.", who: "Parents at the market stall", pays: "They buy craft kits at the same price", wrong_if: "Under 10 sell in three Saturdays", sums: { people: 400, buy: 4, price: 24, cost: 180 } },
  ];
  for (const { sums, ...x } of ideas) {
    await want(claude, B, "idea", x);
    const at = (await look(B, "idea"))[0] ?? "";
    await want(claude, B, "assume", sums, at);
  }
  const all = await look(B, "idea");
  const [kits, cafe, tasting, office] = all;
  await want(person, B, "workspace", {
    name: "Five thousand a month", id: "five-thousand-a-month", goal: "Get to $5,000 a month without working Sundays",
    surfaces: [
      { id: "takes", shows: "model", name: "What it takes", says: "Office birthdays, month by month", w: 12, model: {
        months: 12,
        inputs: [
          { id: "offices", name: "Offices asked a month", value: 20, min: 5, max: 60 },
          { id: "join", name: "Join, of every 100", value: 12, min: 2, max: 40, unit: "%" },
          { id: "cakes", name: "Cakes an office a month", value: 3, min: 1, max: 8 },
          { id: "price", name: "Price of a cake", value: 42, min: 25, max: 70, unit: "$" },
          { id: "leave", name: "Leave each month", value: 4, min: 0, max: 15, unit: "%" },
          { id: "make", name: "Costs to make one", value: 14, min: 8, max: 24, unit: "$" },
        ],
        outputs: [
          { id: "customers", name: "Offices", is: "was.customers * (1 - leave / 100) + offices * join / 100" },
          { id: "revenue", name: "Comes in a month", is: "customers * cakes * price", unit: "$" },
          { id: "left", name: "Left a month", is: "customers * cakes * (price - make)", unit: "$" },
        ],
        goal: { out: "revenue", at: 5000 },
      } },
      { id: "ways", shows: "canvas", name: "Ways to get there", w: 5, h: 4, at: all, notes: [{ id: "n1", says: "Whatever it is, no Sunday baking." }], lines: [{ id: "l1", a: office ?? "", b: cafe ?? "", says: "same van round" }, { id: "l2", a: kits ?? "", b: tasting ?? "" }] },
    ],
  });
  const change = (from: Speaker, ...ops: Record<string, unknown>[]) => want(from, B, "arrange", { ops }, WS);
  await change(codex, { put: { id: "rivals", shows: "compare", name: "Who else does it", w: 7, h: 4, options: [{ id: "ours", name: "Office birthdays", at: office }, { id: "shop", name: "Supermarket" }, { id: "big", name: "National delivery" }], rows: [{ id: "price", name: "A cake", good: "down", unit: "$" }, { id: "remember", name: "Remembers the date" }, { id: "notice", name: "Days of notice", good: "down" }, { id: "fresh", name: "Baked that day" }], cells: {
    "ours.price": { value: 42 }, "ours.remember": { value: "Yes" }, "ours.notice": { value: 0, why: "They sent the list once" }, "ours.fresh": { value: "Yes" },
    "shop.price": { value: 18, why: "Made up for the demo" }, "shop.remember": { value: "No" }, "shop.notice": { value: 0 }, "shop.fresh": { value: "No" },
    "big.price": { value: 65, why: "Made up for the demo" }, "big.remember": { value: "Reminder email" }, "big.notice": { value: 3 }, "big.fresh": { value: "No" },
  }, pick: "ours" } });
  await change(claude, { put: { id: "office", shows: "made", name: "One office", w: 5, h: 6, html: TOOL, keeps: { staff: 40, price: 42 } } });
  await change(claude, { put: { id: "page", shows: "preview", name: "The page", w: 7, h: 6, html: PAGE } });
  await change(person, { put: { id: "plan", shows: "document", name: "Plan", w: 5, h: 5, text: `# Fifteen offices by the end of March\n\nStart with the ones that already order from the stall.\n\n- [x] Price it at $42\n- [x] A page they can send their dates to\n- [ ] Ask five offices this week\n- [ ] One van round, done by ten\n\n## Rests on\n\n[[${office}]]` } });
  await change(codex, { put: { id: "work", shows: "run", name: "Agents at work", w: 7, h: 5, look: { kind: "work", limit: 30 } } }, { put: { id: "quotes", shows: "loop", name: "Cake quotes", w: 12, h: 4, at: [`${B}/flow/quote`] } });

  // Work handed over, and done by agents that connected.
  const hand = async (how: string, act = "direct", on = WS): Promise<string> => {
    const r = await want(person, B, act, { how, into: WS }, on);
    if (r.was === "waiting") await yes(B, r.at, r.digest);
    return (await look(B, "work"))[0] ?? "";
  };
  const step = (from: Speaker, on: string, says: string, more: Record<string, unknown> = {}) => want(from, B, "step", { says, ...more }, on);
  const first = await hand("Find what an office pays for cakes now");
  await want(codex, B, "take-work", {}, first);
  await step(codex, first, "Reading what's on the workspace", { kind: "tool", tool: "look", input: WS });
  await step(codex, first, "Comparing three ways an office buys a cake", { made: [`${B}/surface/five-thousand-a-month.rivals`], cost: 0.09 });
  await want(codex, B, "hand-in", { answer: "The comparison is filled in. Remembering the date is the part nobody else does, so I'd lead with it.", cost: 0.14 }, first);
  const second = await hand("Write a first note to five offices near the stall", "execute", office);
  await want(claude, B, "take-work", {}, second);
  await step(claude, second, "Looking at who ordered from the stall", { kind: "tool", tool: "look", input: `${B}/person` });
  await step(claude, second, "Writing the first two notes", { cost: 0.06 });
  await hand("Is $42 too much for an office of ten?", "verify", `${B}/surface/five-thousand-a-month.takes`);

  // One objective's money, work, decisions and people shared out between four ways of getting there.
  const day = (n: number) => addDays(localDay(), n);
  await want(person, B, "goal", { goal: "Ten offices on a birthday list", measure: "10 paying offices", due: day(45) });
  const goal = (await look(B, "goal"))[0] ?? "";
  const bets = [
    { name: "Ask offices near the stall", says: "Walk in with a cake and ask who keeps the birthdays.", who: "Offices within ten minutes of the stall", terms: { steps: [{ if: [{ of: "reply", at_least: 3 }], by: day(10) }, { if: [{ of: "payment", at_least: 2 }], by: day(30) }], stop: [{ of: "reply", at_most: 1, out_of: { of: "reached", at_least: 20 } }] } },
    { name: "A page for “office birthday cake”", says: "One page that answers the search, with the price on it.", who: "Office managers searching the week before", terms: { steps: [{ if: [{ of: "clicks", at_least: 20 }], by: day(21) }, { if: [{ of: "signup", at_least: 5 }], by: day(40) }], stop: [] } },
    { name: "Through two coworking spaces", says: "They offer it to their members and keep a tenth.", who: "Coworking spaces with a front desk", terms: { steps: [{ if: [{ of: "intro_made", at_least: 1 }], by: day(14) }], stop: [] } },
    { name: "Ads to office managers", says: "A small paid test on one job title.", who: "Office managers in town", terms: null },
  ];
  for (const { terms, ...x } of bets) {
    await want(claude, B, "idea", x, goal);
    const at = (await look(B, "idea"))[0] ?? "";
    if (terms) await want(claude, B, "set-terms", terms, at);
  }
  const give = await want(person, B, "give-resources", { work: 12, money: 60, decisions: 6, people: 40, at_once: 3, until: day(45) }, goal);
  if (give.was === "waiting") await yes(B, give.at, give.digest);
  const turn = async (from: Speaker, end?: Record<string, unknown>) => {
    const r = await want(from, B, "take-turn", {}, goal);
    const at = /^Yours: (\S+), with/.exec("says" in r ? (r.says ?? "") : "")?.[1] ?? "";
    if (end) await want(from, B, "end-turn", end, at);
    return at;
  };
  const asked = await turn(claude, { spent: 0.62, note: "Three of five wrote back. Ask for the dates, not the order." });
  const ref = `idea-${asked.split("/").at(-1) ?? ""}`;
  await want(claude, B, "result", { ref, kind: "reply", value: 3, on: localDay(), source: "Gmail", source_ref: "demo-thread-1" }, undefined);
  await turn(codex, { spent: 0.35, note: "The page is drafted. Nobody local ranks for it." });
  await turn(codex);
  await want(claude, B, "look-into", { ask: ["what offices near the stall pay for cakes", "who ranks for office birthday cake", "coworking spaces with a front desk in town"], decides: "Which way goes first" });
  await want(claude, B, "found-out", { rows: [{ ask: "what offices near the stall pay for cakes", says: "$18 to $30 at the supermarket, bought on the day.", came: 4 }, { ask: "who ranks for office birthday cake", says: "Two national delivery firms. Nobody local.", came: 2 }] });
};
