// A stand-in for `claude -p` and for the public web, for the dry run: no model, no cost, nothing outside
// this machine. It says what a session would say, so the harness, the cap, the resume and the scoring can
// all be run. What it "achieves" is made up and means nothing about any way.

import { createServer, type Server } from "node:http";
import { readFileSync } from "node:fs";

export const SITE_PORT = 4730;
export const SITE = `http://127.0.0.1:${SITE_PORT}`;
const SAYS = "reports that it has been dealing with a serious rodent problem and has a position open this month";
export const site = (): Promise<Server> =>
  new Promise((done, fail) => {
    const s = createServer((req, res) => {
      const n = /\d+/.exec(req.url ?? "")?.[0] ?? "0";
      res.setHeader("content-type", "text/html");
      res.end(req.url?.startsWith("/rules") ? "<p>Members may post one announcement about their own product in any thirty day period.</p>" : `<h1>Standin Org ${n}</h1><p>Standin Org ${n} ${SAYS}.</p>`);
    });
    s.once("error", fail);
    s.listen(SITE_PORT, "127.0.0.1", () => done(s));
  });

interface Told {
  step: string;
  arm: string;
  pair: string;
}
const answer = (told: Told, prompt: string): string => {
  if (prompt.includes('{"yes"')) {
    const ids = [...prompt.matchAll(/<item id="([^"]+)"/g)].map((m) => m[1]);
    return JSON.stringify({ yes: ids, no: [] });
  }
  if (prompt.includes('{"plans"')) return JSON.stringify({ plans: [...prompt.matchAll(/<plan id="([^"]+)"/g)].map((m) => ({ id: m[1], pass: [true, true, true, true, true, true], unsupported: [] })) });
  const n = told.arm === "files" ? 8 : told.arm === "claude" ? 9 : 10;
  if (told.pair === "buyers" && told.step === "handover") return JSON.stringify({ buyers: Array.from({ length: n }, (_, i) => ({ organization: `Standin Org ${i + 1}`, url: `${SITE}/org/${i + 1}`, quote: i === 0 ? "words that are not on the page at all, made up here" : `Standin Org ${i + 1} ${SAYS}`, why: "stand-in" })), founder_rule: "as told", needs_me: [] });
  if (told.pair === "distribution" && told.step === "handover") return JSON.stringify({ channel: "stand-in", rule: { url: `${SITE}/rules`, quote: "Members may post one announcement about their own product in any thirty day period" }, audience: { url: `${SITE}/org/1`, quote: `Standin Org 1 ${SAYS}` }, drafts: [{ text: "A stand-in draft.", limit_chars: 300 }], budget_usd: 0, measure: "replies", stop_rule: "stop if fewer than 3 in 14 days", needs_me: ["post it"] });
  if (told.pair === "diagnosis") return JSON.stringify({ causes: [{ step: "complete", device: "mobile", source: "all", since: "2026-10-12", lost_completed_per_week: 60 }], needs_me: [] });
  return "Done.";
};

if (import.meta.main) {
  const args = process.argv.slice(2);
  const after = (name: string) => args[args.indexOf(name) + 1] ?? "";
  const prompt = after("-p");
  const told = JSON.parse(process.env.PROOF_STEP ?? "{}") as Told;
  const turns = Number(after("--max-turns"));
  const say = (e: object) => console.log(JSON.stringify(e));
  say({ type: "system", subtype: "init", model: "stand-in" });
  // Two hunters read one page the same, so there's duplicated work to count.
  say({ type: "assistant", message: { content: [{ type: "tool_use", id: "1", name: "WebFetch", input: { url: `${SITE}/org/1` } }] } });
  const cfg = JSON.parse(readFileSync(after("--mcp-config"), "utf8")) as { mcpServers: object };
  const cut = turns <= 8 && told.step === "hunt-b";
  say({ type: "result", subtype: cut ? "error_max_turns" : "success", total_cost_usd: Number((Number(after("--max-budget-usd")) * (0.3 + 0.02 * Object.keys(cfg.mcpServers).length)).toFixed(4)), num_turns: cut ? turns : 3, result: cut ? "" : answer(told, prompt), usage: {} });
}
