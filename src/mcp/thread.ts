// Which thread an agent's connection belongs to, from what its harness puts in the environment of the
// `cofork mcp` it starts: a T3 Code thread, else a Claude Code session. Empty when neither says, and
// then runs keep to the agent's name, as before (docs/adr/0025).

export const threadFromEnv = (env: Record<string, string | undefined>): string => {
  if (env.T3CODE_THREAD_ID) return `t3:${env.T3CODE_THREAD_ID}`;
  if (env.CLAUDE_CODE_SESSION_ID) return `claude:${env.CLAUDE_CODE_SESSION_ID}`;
  return "";
};

// A thread as a person reads it: "T3 Code thread 5428fe97".
export const threadLabel = (thread: string): string => {
  const [kind, id = ""] = thread.split(/:(.*)/s);
  if (!thread) return "a thread that didn't say which";
  const short = id.slice(0, 8);
  if (kind === "t3") return `T3 Code thread ${short}`;
  if (kind === "claude") return `Claude Code session ${short}`;
  return thread;
};
