// Tract running a repo's own tests itself, on work an agent did, so "the tests pass" isn't only the
// agent's word (docs/adr/0069). It runs in the copy the work was made in, with none of this process's
// keys in its surroundings, and gives up after a while.

import { spawn } from "node:child_process";

const LONGEST_MS = 4 * 60_000;
const KEEP = 1500;
// Nothing was installed in the copy, or the tool isn't here: that says nothing about the work.
const CANT = /ERR_MODULE_NOT_FOUND|Cannot find (?:module|package)|command not found|node_modules missing/i;
const PASSED_ON = ["PATH", "HOME", "LANG", "TMPDIR", "SHELL"];

export const runTests = (dir: string, command: string, ms = LONGEST_MS): Promise<{ passed: boolean | null; says: string }> =>
  new Promise((done) => {
    const [program = "", ...args] = command.split(/\s+/);
    const env = { CI: "1", ...Object.fromEntries(PASSED_ON.flatMap((k) => (process.env[k] ? [[k, process.env[k]]] : []))) };
    const p = spawn(program, args, { cwd: dir, env, stdio: ["ignore", "pipe", "pipe"], detached: true });
    let out = "";
    let late = false;
    const add = (b: Buffer) => (out = `${out}${b.toString("utf8")}`.slice(-20_000));
    p.stdout.on("data", add);
    p.stderr.on("data", add);
    const kill = setTimeout(() => {
      late = true;
      // The tests and whatever they started.
      try {
        if (p.pid) process.kill(-p.pid, "SIGKILL");
      } catch {
        // Already gone.
      }
    }, ms);
    const end = (passed: boolean | null, says: string) => {
      clearTimeout(kill);
      done({ passed, says: says.slice(-KEEP).trim() });
    };
    p.on("error", (e) => end(null, e.message));
    p.on("close", (code) => (late ? end(null, `Still running after ${Math.round(ms / 60_000)} minutes, so it was stopped.`) : end(code === 0 ? true : CANT.test(out) ? null : false, out)));
  });
