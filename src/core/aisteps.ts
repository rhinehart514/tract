// The work a product's AI does, found in its code: an agent it runs, work done step by step, a call to a
// model, and a place where a person has to say yes. Only what a known tool's own words show is called
// found. What only a name suggests is kept as not sure, and said that way. Patterns, like ./codefile.ts:
// nothing is run, and a file somebody is halfway through typing still has to be read. Pure.
//
// The words were checked against each tool's own docs on 2027-01-02: AI SDK 7 (toolApproval, and the
// older needsApproval), Workflow SDK ("use workflow", createHook). The rest are the long-standing ones.

import { IS_TEST } from "./codefile.ts";

export type StepSort = "agent" | "workflow" | "call" | "review";
export interface StepFound {
  is: StepSort;
  // What the code itself calls it. Empty when it has no name of its own.
  name: string;
  // What in the code shows it, in a few words.
  because: string;
  // False: a name suggests it and nothing else does.
  sure: boolean;
  // Its own steps, in the order they're written.
  steps: string[];
  // What it's handed to use, by the names the code gives them.
  uses: string[];
}

const AI_JS = /(?:from\s*|import\s*|require\(\s*|import\(\s*)["'](ai|@ai-sdk\/[\w-]+|openai|@openai\/agents(?:-[\w]+)?|@anthropic-ai\/[\w-]+|@google\/genai|@google\/generative-ai|@mistralai\/mistralai|cohere-ai|groq-sdk|ollama|replicate|@langchain\/[\w-]+|langchain|@mastra\/[\w-]+|llamaindex|@aws-sdk\/client-bedrock-runtime|@openrouter\/[\w-]+)(?:\/[\w/-]+)?["']/;
const AI_PY = /^\s*(?:from|import)\s+(anthropic|openai|langchain\w*|langgraph|crewai|pydantic_ai|agents|claude_agent_sdk|google\.genai|google\.generativeai|litellm|llama_index|dspy|autogen\w*|smolagents|instructor)\b/m;
const WORKS_JS = /(?:from\s*|require\(\s*)["'](inngest|@trigger\.dev\/[\w-]+|workflow|@temporalio\/workflow|@mastra\/core(?:\/workflows?)?|@upstash\/workflow(?:\/[\w-]+)?|@langchain\/langgraph|cloudflare:workers)["']/;
const HOSTS = /https:\/\/(?:api\.openai\.com|api\.anthropic\.com|generativelanguage\.googleapis\.com|openrouter\.ai\/api|api\.mistral\.ai|api\.groq\.com)\b/;
// Not part of the product somebody uses.
const BESIDE = /(^|\/)(scripts?|evals?|examples?|docs?|benchmarks?|notebooks?|node_modules|\.[^/]+)\//;
export const CAN_HOLD_STEPS = (path: string): boolean => /\.(tsx?|jsx?|mjs|mts|cjs|py)$/.test(path) && !IS_TEST.test(path) && !/(^|\/)test_|_test\.py$/.test(path) && !BESIDE.test(path);

const CALL_JS = /\b(generateText|streamText|generateObject|streamObject|embedMany|embed|experimental_generateImage|generateImage)\s*\(/;
const CALL_ANY = /\.(chat\.completions|responses)\.(create|parse|stream)\s*\(|\.models\.generate_?[cC]ontent\w*\s*\(|\.generate_?[cC]ontent\w*\s*\(|\blitellm\.a?completion\s*\(/;
const CALL_MESSAGES = /\.messages\.(create|stream|parse)\s*\(/;
const AGENT_JS = /\b(?:new\s+(?:ToolLoopAgent|Agent|Experimental_Agent|RealtimeAgent)\s*(?:<[^>]*>)?\s*\(|createReactAgent\s*\(|createAgent\s*\(|Agent\.create\s*\()/;
const AGENT_PY = /\b(?:Agent|create_react_agent|create_agent|Crew|ClaudeSDKClient|CodeAgent)\s*\(/;
const AGENT_SDK = /["']@anthropic-ai\/claude-agent-sdk["']/;
const FLOW_JS = /\.createFunction\s*\(|\b(?:task|schemaTask|createWorkflow|new\s+StateGraph|schedules\.task)\s*(?:<[^>]*>)?\s*\(|["']use workflow["']|extends\s+WorkflowEntrypoint|\bserve\s*(?:<[^>]*>)?\s*\(\s*async\s*\(\s*context/;
const FLOW_PY = /\bStateGraph\s*\(|@workflow\.defn\b|@flow\b/;

const named = (text: string, from: number): string => {
  // Its own `name` or `id`, near where it's made.
  const near = text.slice(from, from + 600);
  const m = /\b(?:name|id)\s*[:=]\s*["'`]([^"'`$\n]{2,60})["'`]/.exec(near);
  return m?.[1] ?? "";
};
const first = (text: string, r: RegExp): number => text.search(r);
const unique = (xs: string[]): string[] => [...new Set(xs.filter(Boolean))];

const stepsIn = (text: string): string[] => {
  const own = [...text.matchAll(/\b(?:step|context|ctx)\.(?:run|do|ai\.wrap|ai\.infer|invoke)\s*(?:<[^>]*>)?\s*\(\s*["'`]([^"'`$\n]{2,60})["'`]/g)].map((m) => m[1] ?? "");
  if (own.length) return unique(own).slice(0, 12);
  const nodes = [...text.matchAll(/\.(?:addNode|add_node)\s*\(\s*["'`]([^"'`$\n]{2,60})["'`]/g)].map((m) => m[1] ?? "");
  if (nodes.length) return unique(nodes).slice(0, 12);
  // "use step" functions, in the order they're written.
  return unique([...text.matchAll(/function\s+([A-Za-z_$][\w$]*)\s*\([^)]*\)[^{]*\{\s*["']use step["']/g)].map((m) => m[1] ?? "")).slice(0, 12);
};
const usesIn = (text: string): string[] => {
  const inside = /\btools\s*[:=]\s*[{[]([^{}[\]]{1,400})[}\]]/.exec(text)?.[1];
  return inside ? unique(inside.split(",").map((s) => /^\s*(?:["']?[\w-]+["']?\s*:\s*)?([A-Za-z_][\w.]*)\s*$/.exec(s)?.[1] ?? "")).filter((s) => s !== "tools").slice(0, 12) : [];
};

// A person's yes, asked for in so many words.
const reviewsIn = (path: string, text: string, ai: boolean, works: boolean): StepFound[] => {
  const of = (name: string, because: string, sure = true): StepFound[] => [{ is: "review", name, because, sure, steps: [], uses: [] }];
  if (ai) {
    const asked = /\btoolApproval\s*:\s*\{([\s\S]{0,600}?)\}/.exec(text)?.[1];
    const tools = asked ? [...asked.matchAll(/["']?([\w-]+)["']?\s*:\s*["']user-approval["']/g)].map((m) => m[1] ?? "") : [];
    if (tools.length || /["']user-approval["']/.test(text)) return of(tools.length ? `Yes to ${tools.slice(0, 2).join(" and ")}` : "", "a tool it uses waits for a person’s yes");
    if (/\b(needsApproval|needs_approval|requireApproval)\s*[:=](?!\s*(?:false|False)\b)/.test(text)) return of("", "a tool it uses waits for a person’s yes");
    if (/\bhuman_input\s*=\s*True/.test(text)) return of("", "it asks a person before it goes on");
    if (/\blang(?:chain|graph)/.test(text) && /\binterrupt\s*\(/.test(text)) return of("", "it stops until a person answers");
    if (AGENT_SDK.test(text) && /\bcanUseTool\b/.test(text)) return of("", "something decides before it uses a tool, and that may be a person", false);
  }
  if (works) {
    const event = /\.waitForEvent\s*\(\s*["'`]([^"'`\n]*)["'`][\s\S]{0,200}/.exec(text)?.[0] ?? "";
    if (/approv|review|sign.?off/i.test(event)) return of("", "it waits for an approval before it goes on");
    if (/\b(createHook|wait\.forToken|createWebhook)\b/.test(text) && /approv|sign.?off/i.test(text)) return of("", "it waits for an approval before it goes on");
  }
  return [];
};
const CHECKS = /(^|\/)(?:\([^/]*\)\/)?(approvals?|review-?queue|human-?review|needs-?review|moderation|sign-?offs?)(\/|\.[a-z]+$)/i;
// Only its name says so.
export const NAMED_CHECK = (path: string): boolean => CHECKS.test(path);

export const stepsOf = (path: string, text: string): StepFound[] => {
  if (!CAN_HOLD_STEPS(path)) return [];
  const py = path.endsWith(".py");
  const ai = py ? AI_PY.test(text) : AI_JS.test(text);
  const works = py ? FLOW_PY.test(text) : WORKS_JS.test(text);
  const out: StepFound[] = [];
  const flow = py ? FLOW_PY : FLOW_JS;
  const makes = (works || ai) && flow.test(text);
  const agent = ai && (py ? AGENT_PY : AGENT_JS).test(text) ? (py ? AGENT_PY : AGENT_JS) : ai && !py && AGENT_SDK.test(text) && /\bquery\s*\(/.test(text) ? /\bquery\s*\(/ : null;
  const calls = (ai && (CALL_ANY.test(text) || CALL_MESSAGES.test(text) || (!py && /["']ai["']/.test(text) && CALL_JS.test(text)))) || HOSTS.test(text);
  if (makes) {
    const at = first(text, flow);
    const fn = /(?:function\s+|const\s+)([A-Za-z_$][\w$]*)[^\n]*\n?[^{]*\{\s*["']use workflow["']/.exec(text)?.[1] ?? "";
    out.push({ is: "workflow", name: fn || named(text, at), because: "it does its work step by step", sure: true, steps: stepsIn(text), uses: usesIn(text) });
  }
  if (agent) out.push({ is: "agent", name: named(text, first(text, agent)), because: "it runs an agent with its own instructions", sure: true, steps: [], uses: usesIn(text) });
  if (calls) out.push({ is: "call", name: "", because: "it calls a model", sure: true, steps: [], uses: usesIn(text) });
  // Its words are a model's, and where it got the model from isn't in this file.
  else if (!ai && /\.chat\.completions\.create\s*\(|\.responses\.create\s*\(/.test(text)) out.push({ is: "call", name: "", because: "it looks like a call to a model, made through something else", sure: false, steps: [], uses: [] });
  return [...out, ...reviewsIn(path, text, ai, works)];
};
