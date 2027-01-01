#!/usr/bin/env node
/* global process, console */
// What the middle way has in place of Cofork: the same things can be saved, listed, changed and taken
// out, in files every agent on the business shares. No more than files: nothing is checked or worked out.
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const KINDS = (process.env.KIT_KINDS ?? "people,results,rules,work,notes").split(",");
const dir = process.env.KIT_DIR;
mkdirSync(dir, { recursive: true });
const [verb, kind, ...rest] = process.argv.slice(2);
const file = (k) => join(dir, `${k}.jsonl`);
const read = (k) => (existsSync(file(k)) ? readFileSync(file(k), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
const show = (k) => `${k} (${read(k).length})\n${read(k).map((r) => JSON.stringify(r)).join("\n")}`;
const bad = (s) => { console.log(s); process.exit(1); };
if (verb === "all") console.log(KINDS.map(show).join("\n\n"));
else if (!verb || verb === "help") console.log(`kit all                      everything kept, in full\nkit list <what>              one kind: ${KINDS.join(", ")}\nkit add <what> '<json>'      keep one, or a [list] of them\nkit change <what> <n> '<json>'  put new fields on number n\nkit remove <what> <n>        take number n out\n\n${process.env.KIT_SAYS ?? `People: {"comment_id", "author", "words", "why"}. Results: money, replies. Work: what you're on, so others don't do it too.`}`);
else if (!KINDS.includes(kind)) bad(`What to keep is one of ${KINDS.join(", ")}.`);
else if (verb === "list") console.log(show(kind));
else {
  const n = verb === "add" ? 0 : Number(rest.shift());
  let given = {};
  if (verb !== "remove") try { given = JSON.parse(rest.join(" ")); } catch { bad("That isn't JSON."); }
  // Four agents use this at once: one changes a file at a time, so nobody's row is lost or numbered twice.
  const lock = join(dir, `${kind}.lock`);
  const until = Date.now() + 10_000;
  for (;;) {
    try { mkdirSync(lock); break; } catch (e) {
      if (e.code !== "EEXIST" || Date.now() > until) bad("Somebody else is saving. Try again.");
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 15);
    }
  }
  process.on("exit", () => rmdirSync(lock));
  if (verb === "add") {
    let next = Math.max(0, ...read(kind).map((r) => r.n));
    const rows = (Array.isArray(given) ? given : [given]).map((g) => ({ n: ++next, ...g }));
    appendFileSync(file(kind), rows.map((r) => `${JSON.stringify(r)}\n`).join(""));
    console.log(`Kept ${kind} ${rows.map((r) => r.n).join(", ")}`);
  } else if (verb === "change" || verb === "remove") {
    if (!read(kind).some((r) => r.n === n)) bad(`There's no ${kind} ${n}.`);
    writeFileSync(file(kind), read(kind).flatMap((r) => (r.n !== n ? [r] : verb === "remove" ? [] : [{ ...r, ...given, n }])).map((r) => `${JSON.stringify(r)}\n`).join(""));
    console.log("Done.");
  } else bad("Run kit help.");
}
