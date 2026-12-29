// Runs hosted Cofork (docs/hosted.md), and what whoever runs it can do.
//
//   node src/hosted/main.ts serve
//   node src/hosted/main.ts new "Jacob's businesses" [--from packed.json]
//   node src/hosted/main.ts link <id>        a way in, used once, for an hour
//   node src/hosted/main.ts list
//   node src/hosted/main.ts bring-back <id>  a deleted one, before its day
//
// COFORK_ROOT is where workspaces are kept, COFORK_ORIGIN the address people open, COFORK_PORT the port.

import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { createCells } from "./cells.ts";
import { createGate } from "./gate.ts";
import { folderShelf, KEPT_DAYS } from "./shelf.ts";

const out = (s: string): void => void process.stdout.write(`${s}\n`);
const root = resolve(process.env.COFORK_ROOT ?? join(homedir(), ".local", "share", "cofork-hosted"));
const port = Number(process.env.COFORK_PORT ?? 4400);
const origin = new URL(process.env.COFORK_ORIGIN ?? `http://127.0.0.1:${port}`).origin;

// Two of these over the same workspaces would open one's data twice.
const alone = (): void => {
  const lock = join(root, "serving");
  const running = (pid: number): boolean => {
    try {
      return pid > 0 && pid !== process.pid && process.kill(pid, 0);
    } catch {
      return false;
    }
  };
  const pid = existsSync(lock) ? Number(readFileSync(lock, "utf8")) : 0;
  if (running(pid)) throw new Error(`Hosted Cofork already runs here (process ${pid}).`);
  writeFileSync(lock, String(process.pid));
  process.once("exit", () => rmSync(lock, { force: true }));
};

const main = async (): Promise<void> => {
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const shelf = folderShelf(root);
  const cells = createCells((id) => shelf.boxOf(id));
  const [verb = "serve", ...args] = process.argv.slice(2);
  const linked = (id: string) => `${origin}/enter#${shelf.link(id)}`;
  switch (verb) {
    case "serve": {
      alone();
      const sweep = () => { for (const id of shelf.sweep()) out(`Erased ${id}: deleted ${KEPT_DAYS} days ago.`); };
      sweep();
      setInterval(sweep, 3_600_000).unref();
      const gate = createGate({ shelf, cells, origin });
      const stop = () => {
        gate.close();
        gate.closeAllConnections();
        cells.stopAll().then(() => process.exit(0), () => process.exit(1));
      };
      process.once("SIGTERM", stop);
      process.once("SIGINT", stop);
      gate.listen(port, process.env.COFORK_BIND ?? "127.0.0.1", () => out(`Hosted Cofork is at ${origin}. Workspaces are in ${root}.`));
      return;
    }
    case "new": {
      const from = args.includes("--from") ? args[args.indexOf("--from") + 1] : undefined;
      const w = shelf.create(args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--from") ?? "");
      try {
        if (from) copyFileSync(resolve(from), join(shelf.boxOf(w.id), "incoming.json"));
        // Opened once, in its own process, so what can't be brought in is said now.
        (await cells.open(w.id)).release();
      } catch (e) {
        await cells.stopAll();
        rmSync(join(shelf.boxOf(w.id), ".."), { recursive: true, force: true });
        throw e;
      }
      await cells.stopAll();
      return out(`${w.name} is made: ${w.id}\nSign in, once, within the hour: ${linked(w.id)}`);
    }
    case "link":
      return out(linked(args[0] ?? ""));
    case "list":
      for (const w of shelf.list()) out(`${w.id}  ${w.name}, since ${w.madeAt.slice(0, 10)}${w.goneAt ? `, deleted ${w.goneAt.slice(0, 10)}` : ""}`);
      return;
    case "bring-back":
      shelf.bringBack(args[0] ?? "");
      return out(`It's back. Sign in: ${linked(args[0] ?? "")}`);
    default:
      throw new Error("Say serve, new, link, list or bring-back.");
  }
};
main().catch((e: unknown) => {
  process.stderr.write(`${e instanceof Error ? e.message : String(e)}\n`);
  process.exitCode = 1;
});
