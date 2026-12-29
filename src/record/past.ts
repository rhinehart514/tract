// What agents on this computer already read, before anything was listening: Claude Code keeps each
// session as a file of JSON lines, tool replies included. Reads only replies from tools Cofork has a
// reader for, and keeps only what the reader takes from them (days, pages, counts).

import { createReadStream } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { createInterface } from "node:readline";
import { localDay } from "../core/dates.ts";
import { canHear, type Heard } from "../core/overhear.ts";

interface Block {
  type?: string;
  id?: string;
  name?: string;
  input?: unknown;
  tool_use_id?: string;
  content?: unknown;
}
const textOf = (content: unknown): string =>
  typeof content === "string" ? content : Array.isArray(content) ? content.map((b: { text?: unknown }) => (typeof b.text === "string" ? b.text : "")).join("") : "";

// A long reply is kept beside the session, and the session holds a note saying where.
const whole = async (text: string, root: string): Promise<string> => {
  if (text.trimStart().startsWith("{")) return text;
  const path = /(\/[^\s"'<>]+\/tool-results\/[^\s"'<>]+\.(?:txt|json))/.exec(text)?.[1];
  if (!path || !resolve(path).startsWith(resolve(root) + sep)) return text;
  return readFile(path, "utf8").catch(() => text);
};

// `at`: the moment it was read, so two readings on one day keep their order.
type Past = Heard & { at: string };

export const heardIn = async (file: string, root: string): Promise<Past[]> => {
  const asked = new Map<string, { tool: string; input: Record<string, unknown> }>();
  const out: Past[] = [];
  for await (const line of createInterface({ input: createReadStream(file), crlfDelay: Infinity })) {
    // Parsing every line of every session would take minutes; most mention no such tool.
    const answers = asked.size > 0 && line.includes('"tool_result"') && [...asked.keys()].some((id) => line.includes(id));
    if (!answers && !line.includes('"mcp__')) continue;
    let entry: { timestamp?: string; message?: { content?: unknown } };
    try {
      entry = JSON.parse(line) as typeof entry;
    } catch {
      continue;
    }
    const content = entry.message?.content;
    if (!Array.isArray(content)) continue;
    for (const b of content as Block[]) {
      if (b.type === "tool_use" && b.id && b.name && canHear(b.name)) asked.set(b.id, { tool: b.name, input: (b.input ?? {}) as Record<string, unknown> });
      else if (b.type === "tool_result" && b.tool_use_id) {
        const q = asked.get(b.tool_use_id);
        if (!q || !entry.timestamp) continue;
        asked.delete(b.tool_use_id);
        out.push({ ...q, reply: await whole(textOf(b.content), root), on: localDay(new Date(entry.timestamp)), at: new Date(entry.timestamp).toISOString() });
      }
    }
  }
  return out;
};

const sessions = async (dir: string): Promise<string[]> => {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const found = await Promise.all(entries.map((e) => (e.isDirectory() ? sessions(join(dir, e.name)) : Promise.resolve(e.name.endsWith(".jsonl") ? [join(dir, e.name)] : []))));
  return found.flat();
};

// Everything heard since a day, oldest first, so the newest reading of a number is the one that stands.
export const heardBefore = async (root: string, sinceDays: number): Promise<{ sessions: number; heard: Heard[] }> => {
  const cutoff = Date.now() - sinceDays * 86_400_000;
  const files = await sessions(root);
  const heard: Past[] = [];
  let read = 0;
  let next = 0;
  const worker = async () => {
    for (let f = files[next++]; f; f = files[next++]) {
      const st = await stat(f).catch(() => null);
      if (!st || st.mtimeMs < cutoff) continue;
      read++;
      heard.push(...(await heardIn(f, root)));
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  return { sessions: read, heard: heard.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)) };
};

// One reply, as Claude Code's PostToolUse hook hands it over: JSON with the tool's name, what it was
// asked, and what it said.
export const heardFromHook = async (stdin: string, root: string): Promise<Heard | null> => {
  const h = JSON.parse(stdin) as { tool_name?: string; tool_input?: unknown; tool_response?: unknown };
  if (!h.tool_name || !canHear(h.tool_name)) return null;
  const said = h.tool_response as { content?: unknown } | string | unknown[] | null;
  const text = textOf(said && typeof said === "object" && !Array.isArray(said) && "content" in said ? said.content : said);
  return { tool: h.tool_name, input: (h.tool_input ?? {}) as Record<string, unknown>, reply: await whole(text || JSON.stringify(said), root), on: localDay() };
};
