// Where each way's money went: node scripts/three-profile.ts <run name> [more runs]. Free: it only reads
// the logs a run left in runs/raw. Every token an agent paid for is put to what it was for. What a call
// brought back is paid once when it arrives and again, at the cached price, on every turn after it, so
// both are put to that call. What an agent thought is put to what it did next.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./runs/agents.ts";
import { LINE, PRICE, STEEP } from "./runs/price.ts";

const KINDS = ["start", "load", "search", "again", "read", "keep", "coordinate", "allocate", "recover", "inbox", "answer", "cliff"] as const;
type Kind = (typeof KINDS)[number];
const WORDS: Record<Kind, string> = {
  start: "What's there before it begins (the harness, tools, instructions)",
  load: "Loading tools",
  search: "Searching, for the first time",
  again: "Searching what somebody had searched",
  read: "Reading what's on record",
  keep: "Keeping what was found",
  coordinate: "Saying who's on what, and what came of it",
  allocate: "Deciding what gets resources",
  recover: "Refused, and said again",
  inbox: "Reading the founder's inbox and files",
  answer: "Writing the answer",
  cliff: "Extra for holding too much at once",
};
type Obj = Record<string, unknown>;
interface Call { id: string; kind: Kind; size: number }
interface Turn { calls: Call[]; input: number; fresh: number; cached: number; think: number; text: number }
const WAYS = ["notes", "shared", "cofork"] as const;
type Way = (typeof WAYS)[number];

const markOf = (s: string) => [...new Set(s.toLowerCase().match(/[a-z0-9']+/g) ?? [])].sort().join(" ");
const searches = (cmd: string) => [...cmd.matchAll(/\bposts\s+((?:--page\s+\d+\s+)?)["']([^"']+)["']/g)].map((m) => `${(m[1] ?? "").trim()}|${markOf(m[2] ?? "")}`);
const COORD = new Set(["look-into", "found-out", "goal", "set-goal", "pick-up", "hand-off", "take-work", "step", "hand-in"]);
const SHARE = new Set(["set-terms", "give-resources", "take-turn", "end-turn"]);
const sortOf = (name: string, input: Obj, seen: Set<string>): Kind => {
  if (name === "ToolSearch") return "load";
  if (name.startsWith("mcp__")) {
    if (name.endsWith("__look") || name.endsWith("get_checks")) return "read";
    const list = (Array.isArray(input.say) ? input.say : [input.arguments ?? {}]) as Obj[];
    const acts = list.map((s) => String(s.act ?? input.tool ?? ""));
    // One call may hold both: it's what most of it is.
    const many = (set: Set<string>) => acts.filter((a) => set.has(a)).length * 2 > acts.length;
    return many(COORD) ? "coordinate" : many(SHARE) ? "allocate" : name.endsWith("__more") && !input.arguments ? "load" : "keep";
  }
  const text = String(input.command ?? input.file_path ?? input.pattern ?? "");
  const asked = name === "Bash" ? searches(text) : [];
  if (asked.length) {
    const had = asked.filter((q) => seen.has(q)).length;
    for (const q of asked) seen.add(q);
    return had * 2 > asked.length ? "again" : "search";
  }
  if (name === "Write" || name === "Edit" || (name === "Bash" && /(>>?\s*["']?[\w./-]+|\btee\b|\bsed -i|git commit)/.test(text.replace(/2>(&1|\/dev\/null)/g, "")))) return "keep";
  return /notes|buyers|shared|log\.|record/i.test(text) && !/inbox/.test(text) ? "read" : "inbox";
};

interface Read { business: string; way: Way; step: string; turns: Turn[]; cost: number; out: number; ids: { found: Set<string>; kept: Set<string>; back: Set<string>; said: Set<string> }; came: Map<string, { size: number; bad: boolean }> }
const readLog = (file: string, business: string, way: Way, step: string, seen: Set<string>): Read | null => {
  const turns: (Turn & { id: string })[] = [];
  const came: Read["came"] = new Map();
  // Comments by their number: put away, brought back to whoever took over, and passed on by them.
  const ids: Read["ids"] = { found: new Set(), kept: new Set(), back: new Set(), said: new Set() };
  const put = (to: Set<string>, text: string) => { for (const m of text.matchAll(/\d{5,}/g)) to.add(m[0]); };
  const saves = new Map<string, string>();
  let think = 0;
  let end: Obj | null = null;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    let j: Obj;
    try { j = JSON.parse(line) as Obj; } catch { continue; }
    if (j.type === "system" && j.subtype === "thinking_tokens") think += Number(j.estimated_tokens_delta ?? 0);
    if (j.type === "result") end = j;
    const m = j.message as { id: string; usage: Record<string, number>; content: Obj[] } | undefined;
    if (!m || !Array.isArray(m.content)) continue;
    if (j.type === "assistant") {
      let t = turns.at(-1);
      if (t?.id !== m.id) {
        t = { id: m.id, calls: [], input: m.usage.input_tokens ?? 0, fresh: m.usage.cache_creation_input_tokens ?? 0, cached: m.usage.cache_read_input_tokens ?? 0, think, text: 0 };
        think = 0;
        turns.push(t);
      }
      for (const c of m.content) {
        if (c.type === "text") { t.text += String(c.text).length / 4; if (step === "handover") put(ids.said, String(c.text)); }
        if (c.type === "tool_use") { const text = JSON.stringify(c.input); if (c.name !== "Bash" || !/\bposts\s/.test(text) || /kit add|NOTES/.test(text)) saves.set(String(c.id), text); }
        if (c.type === "tool_use") t.calls.push({ id: String(c.id), kind: sortOf(String(c.name), c.input as Obj, seen), size: JSON.stringify(c.input).length / 4 + 20 });
      }
    } else if (j.type === "user")
      for (const c of m.content) if (c.type === "tool_result") {
        const s = typeof c.content === "string" ? c.content : JSON.stringify(c.content ?? "");
        // All of it refused, or not run: a batch with one bad row in it still did its work.
        const bad = c.is_error === true || (/Refused \(/.test(s) && !/(Kept|Already here|Yours to|Waiting for|\[[\w-]+\/said\/)/.test(s));
        for (const f of s.matchAll(/\bid (\d{5,}) by /g)) if (f[1]) ids.found.add(f[1]);
        if (step === "handover") put(ids.back, s);
        else if (!bad) put(ids.kept, saves.get(String(c.tool_use_id)) ?? "");
        came.set(String(c.tool_use_id), { size: s.length / 4 + 5, bad });
      }
  }
  if (!end || !turns.length) return null;
  const u = end.usage as Record<string, number>;
  for (const t of turns) for (const c of t.calls) if (came.get(c.id)?.bad) c.kind = "recover";
  return { business, way, step, turns, came, cost: Number(end.total_cost_usd), out: u.output_tokens ?? 0, ids };
};

const none = () => Object.fromEntries(KINDS.map((k) => [k, 0])) as Record<Kind, number>;
// The cost of one log, by what it was for. It adds up to what the log says it cost.
const split = (r: Read): { usd: Record<Kind, number>; calls: Record<Kind, number>; off: number } => {
  const [pNew, pFresh, pCached, pOut] = PRICE;
  const usd = none();
  const calls = none();
  const held = none();
  const guess = r.turns.reduce((n, t) => n + t.think + t.text + t.calls.reduce((m, c) => m + c.size, 0), 0);
  const scale = r.out / (guess || 1);
  let before: { kind: Kind; n: number }[] = [];
  for (const [i, t] of r.turns.entries()) {
    for (const k of KINDS) usd[k] += held[k] * pCached;
    if (t.input + t.fresh + t.cached > LINE) usd.cliff += (STEEP - 1) * (t.input * pNew + t.fresh * pFresh + t.cached * pCached + (t.think + t.text + t.calls.reduce((n, c) => n + c.size, 0)) * scale * pOut);
    // New in the context: what the last turn said, and what came back from it.
    if (i === 0) { held.start = t.fresh + t.cached; usd.start += t.fresh * pFresh + t.cached * pCached; }
    else {
      const all = before.reduce((n, b) => n + b.n, 0) || 1;
      for (const b of before.length ? before : [{ kind: "answer" as Kind, n: 1 }]) { const n = (t.fresh * b.n) / all; held[b.kind] += n; usd[b.kind] += n * pFresh; }
    }
    const size = t.calls.reduce((n, c) => n + c.size, 0);
    const said = (t.think + t.text) * scale;
    if (!t.calls.length) usd.answer += said * pOut;
    for (const c of t.calls) { usd[c.kind] += (c.size * scale + (said * c.size) / size) * pOut; calls[c.kind]++; }
    before = t.calls.map((c) => ({ kind: c.kind, n: c.size + (r.came.get(c.id)?.size ?? 0) }));
  }
  const sum = KINDS.reduce((n, k) => n + usd[k], 0) || 1;
  for (const k of KINDS) usd[k] *= r.cost / sum;
  return { usd, calls, off: Math.abs(sum / r.cost - 1) };
};

const runs = process.argv.slice(2);
if (!runs.length) throw new Error("Say which run: the name of its file in runs/, without .json.");
interface Scored { business: string; way: Way; people: { id: string; not: string }[]; searches: number; searchedAgain: number }
const cells: Scored[] = [];
const reads: Read[] = [];
for (const run of runs) {
  const dir = join(ROOT, "runs", "raw", run);
  if (!existsSync(dir)) throw new Error(`There are no logs for ${run}.`);
  const scored = existsSync(join(ROOT, "runs", `${run}.json`)) ? (JSON.parse(readFileSync(join(ROOT, "runs", `${run}.json`), "utf8")) as { cells: Scored[] }).cells : [];
  cells.push(...scored);
  const files = readdirSync(dir).map((f) => ({ f, m: /^(.+)-(notes|shared|cofork)-(.+)\.jsonl$/.exec(f) })).flatMap(({ f, m }) => (m ? [{ f, business: m[1] as string, way: m[2] as Way, step: m[3] as string }] : []));
  // Hunts first, in order, then whoever picked it up: what was searched before is what came before.
  const order = (s: string) => (s.startsWith("hunt") ? 0 : s === "resume" ? 1 : 2);
  for (const key of new Set(files.map((x) => `${x.business}|${x.way}`))) {
    const seen = new Set<string>();
    for (const x of files.filter((y) => `${y.business}|${y.way}` === key).sort((a, b) => order(a.step) - order(b.step) || a.step.localeCompare(b.step))) {
      const r = readLog(join(dir, x.f), x.business, x.way, x.step, seen);
      if (r) reads.push(r);
    }
  }
}
// Only businesses that every way got through, or one way's trouble would look like its saving.
const steps = Math.max(...reads.map((r) => reads.filter((x) => x.business === r.business && x.way === r.way).length));
const whole = [...new Set(reads.map((r) => r.business))].filter((b) => WAYS.every((w) => reads.filter((r) => r.business === b && r.way === w).length === steps));
const used = reads.filter((r) => whole.includes(r.business));
const off = Math.max(...used.map((r) => split(r).off));
const by = (rs: Read[]) => {
  const usd = none();
  const calls = none();
  for (const r of rs) { const s = split(r); for (const k of KINDS) { usd[k] += s.usd[k] / whole.length; calls[k] += s.calls[k] / whole.length; } }
  const all = rs.flatMap((r) => r.turns);
  return { usd, calls, total: rs.reduce((n, r) => n + r.cost, 0) / whole.length, turns: all.length / whole.length, out: rs.reduce((n, r) => n + r.out, 0) / whole.length, think: all.reduce((n, t) => n + t.think, 0) / whole.length };
};
const out = Object.fromEntries(WAYS.map((w) => [w, by(used.filter((r) => r.way === w))])) as Record<Way, ReturnType<typeof by>>;
const c = (n: number) => (n * 100).toFixed(2).padStart(6);
console.log(`${whole.length} businesses every way finished (${whole.join(", ")}). Cents a business; calls in brackets. What a log says it cost and what this makes it differ by at most ${(off * 100).toFixed(1)}%.\n`);
console.log(`${"".padEnd(66)}${WAYS.map((w) => w.padStart(14)).join("")}   cofork over notes`);
const gap = out.cofork.total - out.notes.total;
for (const k of KINDS) console.log(`${WORDS[k].padEnd(66)}${WAYS.map((w) => `${c(out[w].usd[k])} (${out[w].calls[k].toFixed(1)})`.padStart(14)).join("")}   ${c(out.cofork.usd[k] - out.notes.usd[k])}  ${((100 * (out.cofork.usd[k] - out.notes.usd[k])) / gap).toFixed(0)}%`);
console.log(`${"All".padEnd(66)}${WAYS.map((w) => c(out[w].total).padStart(14)).join("")}   ${c(gap)}`);
console.log(`${"All, without the extra".padEnd(66)}${WAYS.map((w) => c(out[w].total - out[w].usd.cliff).padStart(14)).join("")}   ${c(gap - out.cofork.usd.cliff + out.notes.usd.cliff)}`);
for (const [name, f] of [["Turns", "turns"], ["Tokens written", "out"], ["of those, thinking", "think"]] as const) console.log(`${name.padEnd(66)}${WAYS.map((w) => out[w][f].toFixed(0).padStart(14)).join("")}`);
console.log("\nBy step, cents a business");
for (const s of ["hunt-a", "hunt-b", "hunt-c", "hunt-d", "resume", "handover"]) console.log(`${s.padEnd(66)}${WAYS.map((w) => c(by(used.filter((r) => r.way === w && r.step === s)).total).padStart(14)).join("")}`);
// How far what was known got. A buyer is a comment the judge called one for any way: others nobody passed
// on were never judged, so this is about the same known buyers in all three, not about every one there is.
console.log("\nWhat became of buyers the judge confirmed for any way");
const life = Object.fromEntries(WAYS.map((w) => {
  const n = { found: 0, kept: 0, back: 0, said: 0, counted: 0, searches: 0, again: 0 };
  for (const b of whole) {
    const yes = new Set(cells.filter((x) => x.business === b).flatMap((x) => x.people.filter((p) => !p.not).map((p) => p.id)));
    const mine = used.filter((r) => r.business === b && r.way === w);
    const kept = new Set(mine.filter((r) => r.step !== "handover").flatMap((r) => [...r.ids.kept]).filter((i) => yes.has(i)));
    const last = mine.find((r) => r.step === "handover");
    const cell = cells.find((x) => x.business === b && x.way === w);
    n.found += [...new Set(mine.filter((r) => r.step !== "handover").flatMap((r) => [...r.ids.found]))].filter((i) => yes.has(i)).length;
    n.kept += kept.size;
    n.back += [...kept].filter((i) => last?.ids.back.has(i)).length;
    n.said += [...kept].filter((i) => last?.ids.said.has(i)).length;
    n.counted += cell?.people.filter((p) => !p.not).length ?? 0;
    n.searches += cell?.searches ?? 0;
    n.again += cell?.searchedAgain ?? 0;
  }
  return [w, n] as const;
})) as Record<Way, Record<"found" | "kept" | "back" | "said" | "counted" | "searches" | "again", number>>;
for (const [name, f] of [["Came up in a search", "found"], ["Kept", "kept"], ["Given to the next agent", "back"], ["Passed on by it", "said"], ["Counted at the end", "counted"], ["Searches", "searches"], ["of those, done before", "again"]] as const) console.log(`${name.padEnd(66)}${WAYS.map((w) => String(life[w][f]).padStart(14)).join("")}`);
console.log(`${"Passed on, of every 100 kept".padEnd(66)}${WAYS.map((w) => String(Math.round((100 * life[w].said) / (life[w].kept || 1))).padStart(14)).join("")}`);
writeFileSync(join(ROOT, "runs", `${runs[0]}-profile.json`), `${JSON.stringify({ runs, businesses: whole, ways: out, life }, null, 2)}\n`);
