// Which thread an agent's connection belongs to, from what its harness puts in the environment of the
// `tract mcp` it starts: a T3 Code thread, else a Claude Code session. Empty when neither says, and
// then runs keep to the agent's name, as before (docs/adr/0025).

export const threadFromEnv = (env: Record<string, string | undefined>): string => {
  if (env.T3CODE_THREAD_ID) return `t3:${env.T3CODE_THREAD_ID}`;
  if (env.CLAUDE_CODE_SESSION_ID) return `claude:${env.CLAUDE_CODE_SESSION_ID}`;
  return "";
};

// Every name a connection's agent goes by: its thread, its session, and the piece of work Tract started it
// for. Claude Code in T3 Code has two, and either one can be what a list of running agents calls it.
export const sessionFromEnv = (env: Record<string, string | undefined>): string =>
  [env.T3CODE_THREAD_ID && `t3:${env.T3CODE_THREAD_ID}`, env.CLAUDE_CODE_SESSION_ID && `claude:${env.CLAUDE_CODE_SESSION_ID}`, env.TRACT_REQUEST && `work:${env.TRACT_REQUEST}`].filter(Boolean).join(" ").replace(/[^\x21-\x7e ]/g, "").slice(0, 600);

// Both servers ask every agent for it, in the same words.
export const SAY_PART = `Before the first change you make to the product's code for each request, say which part of the product it's for: look at your product with kind "product-part" once for the keys, then want \`on-part\`, input {"part":"<key>"}. "none" when it's about no one part, "new" with a \`name\` when it isn't listed. Say it again when that changes. The person sees it as your word.`;

// A thread as a person reads it: "T3 Code thread 5428fe97".
export const threadLabel = (thread: string): string => {
  const [kind, id = ""] = thread.split(/:(.*)/s);
  if (!thread) return "a thread that didn't say which";
  const short = id.slice(0, 8);
  if (kind === "t3") return `T3 Code thread ${short}`;
  if (kind === "claude") return `Claude Code session ${short}`;
  return thread;
};
