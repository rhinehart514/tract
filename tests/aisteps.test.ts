import { describe, expect, it } from "vitest";
import { NAMED_CHECK, stepsOf } from "../src/core/aisteps.ts";
import { shapeOf } from "../src/core/shape.ts";
import type { Piece } from "../src/core/picture.ts";

const is = (path: string, text: string) => stepsOf(path, text).map((s) => s.is);

describe("work a product's AI does, found in its code", () => {
  it("knows a call to a model however it's made", () => {
    for (const text of [
      'import { generateText } from "ai";\nawait generateText({ model });',
      'import Anthropic from "@anthropic-ai/sdk";\nawait new Anthropic().messages.create({});',
      'import OpenAI from "openai";\nawait client.responses.create({});',
      'const { GoogleGenAI } = require("@google/genai");\nai.models.generateContent({});',
      'await fetch("https://api.openai.com/v1/chat/completions", {});',
    ]) expect(is("lib/read.ts", text), text).toEqual(["call"]);
    for (const text of ["import anthropic\nclient.messages.create()", "from openai import OpenAI\nclient.chat.completions.create()", "import litellm\nlitellm.completion()"]) expect(is("app/read.py", text), text).toEqual(["call"]);
  });
  it("knows an agent, and what it's handed to use", () => {
    expect(stepsOf("lib/desk.ts", 'import { ToolLoopAgent } from "ai";\nexport const desk = new ToolLoopAgent({ model, tools: { findOrder, sendRefund } });')).toMatchObject([{ is: "agent", sure: true, uses: ["findOrder", "sendRefund"] }]);
    expect(stepsOf("lib/desk.ts", 'import { Agent } from "@openai/agents";\nconst a = new Agent({ name: "Front desk" });')).toMatchObject([{ is: "agent", name: "Front desk" }]);
    expect(is("lib/desk.ts", 'import { query } from "@anthropic-ai/claude-agent-sdk";\nfor await (const m of query({ prompt })) {}')).toEqual(["agent"]);
    expect(is("desk.py", "from pydantic_ai import Agent\na = Agent('x')")).toEqual(["agent"]);
    expect(is("desk.py", "from langgraph.prebuilt import create_react_agent\na = create_react_agent(m, [])")).toEqual(["agent"]);
  });
  it("reads work done step by step, in the order it's written", () => {
    expect(stepsOf("inngest/intake.ts", 'import { inngest } from "./client";\nimport { Inngest } from "inngest";\ninngest.createFunction({ id: "handle-request" }, {}, async ({ step }) => { await step.run("read it", f); await step.run("sort it", g); });')).toMatchObject([{ is: "workflow", name: "handle-request", steps: ["read it", "sort it"] }]);
    expect(stepsOf("workflows/intake.ts", 'import { sleep } from "workflow";\nexport async function intake(id: string) {\n  "use workflow";\n  await read(id);\n}\nasync function read(id: string) {\n  "use step";\n}\nasync function reply(id: string) {\n  "use step";\n}')).toMatchObject([{ is: "workflow", name: "intake", steps: ["read", "reply"] }]);
    expect(stepsOf("graph.py", 'from langgraph.graph import StateGraph\ng = StateGraph(S)\ng.add_node("plan", p)\ng.add_node("write", w)')).toMatchObject([{ is: "workflow", steps: ["plan", "write"] }]);
  });
  it("knows where a person has to say yes, in old words and new", () => {
    expect(stepsOf("lib/desk.ts", 'import { ToolLoopAgent } from "ai";\nnew ToolLoopAgent({ toolApproval: { sendRefund: "user-approval" } });').at(-1)).toMatchObject({ is: "review", name: "Yes to sendRefund", sure: true });
    expect(is("lib/desk.ts", 'import { tool, generateText } from "ai";\ntool({ needsApproval: true }); generateText({});')).toEqual(["call", "review"]);
    expect(is("lib/x.ts", 'import { Inngest } from "inngest";\ni.createFunction({ id: "x" }, {}, async ({ step }) => step.waitForEvent("wait for approval", { event: "request/approved" }))')).toEqual(["workflow", "review"]);
    expect(is("w/x.ts", 'import { createHook } from "workflow";\nexport async function w() { "use workflow"; using approval = createHook(); }')).toEqual(["workflow", "review"]);
    expect(is("g.py", "from langgraph.types import interrupt\nfrom langgraph.graph import StateGraph\ng = StateGraph(S)\nx = interrupt('ok?')")).toEqual(["workflow", "review"]);
  });
  it("takes nothing for AI that isn't", () => {
    expect(is("lib/sms.ts", 'import twilio from "twilio";\nclient.messages.create({ to });')).toEqual([]);
    expect(is("lib/agent.ts", "class Agent {}\nnew Agent();")).toEqual([]);
    expect(is("lib/task.ts", "const task = (x) => x;\ntask(1);")).toEqual([]);
    expect(is("lib/words.ts", 'export const help = "Use generateText( to write";')).toEqual([]);
    expect(is("lib/desk.ts", 'import { tool, generateText } from "ai";\ntool({ needsApproval: false }); generateText({});')).toEqual(["call"]);
    expect(is("tests/read.test.ts", 'import { generateText } from "ai";\ngenerateText({});')).toEqual([]);
    expect(is("scripts/try.ts", 'import { generateText } from "ai";\ngenerateText({});')).toEqual([]);
  });
  it("says it isn't sure when only part of it shows", () => {
    expect(stepsOf("lib/read.ts", 'import { client } from "./model";\nclient.chat.completions.create({});')).toMatchObject([{ is: "call", sure: false }]);
    expect(["/approvals/", "/admin/review-queue/", "/moderation/"].map(NAMED_CHECK)).toEqual([true, true, true]);
    expect(["/reviews/", "/improve/", "/queue/"].map(NAMED_CHECK)).toEqual([false, false, false]);
  });
});

describe("how a product is drawn", () => {
  const page = (n: number) => Array.from({ length: n }, (_, i): Piece => ({ key: `p${i}`, name: `P${i}`, is: "page", at: [], code: [], on: [] }));
  const step = (n: number, s: "call" | "agent" | "workflow" = "call", sure = true) => Array.from({ length: n }, (_, i): Piece => ({ key: `${s}${i}${sure}`, name: "S", is: s, at: [], code: [], on: [], ai: { because: "", sure, steps: [], uses: [] } }));
  it("leads with what it's mostly made of, and says why", () => {
    expect(shapeOf(page(9))).toEqual({ is: "pages", why: "9 pages and no AI steps in the code" });
    expect(shapeOf(step(3, "agent"))).toEqual({ is: "work", why: "3 AI steps in the code" });
    expect(shapeOf([...page(7), ...step(4)])).toEqual({ is: "both", why: "7 pages and 4 AI steps in the code" });
    expect(shapeOf([...page(2), ...step(1, "workflow")]).is).toBe("work");
    expect(shapeOf([])).toEqual({ is: "parts", why: "No pages or AI steps found in the code" });
  });
  it("doesn't turn a product of pages into one of work over a helper or a guess", () => {
    expect(shapeOf([...page(9), ...step(1)]).is).toBe("pages");
    expect(shapeOf([...page(40), ...step(3)]).is).toBe("pages");
    expect(shapeOf([...page(9), ...step(4, "call", false)])).toEqual({ is: "pages", why: "9 pages in the code, and 4 parts that might be AI" });
  });
  it("counts jobs somebody really counted", () => {
    expect(shapeOf(page(9), { visits: true, jobs: true }).is).toBe("both");
  });
});
