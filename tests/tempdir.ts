import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Every test run gets one temp folder, deleted when the run ends. Tests and the store hosts they
// start inherit TMPDIR, so a new test can't leak by forgetting to delete its own folder. The name
// stays short because store sockets live here too, and macOS caps socket paths at 104 bytes.
export default function setup(): () => void {
  const before = process.env.TMPDIR;
  const dir = mkdtempSync(join(tmpdir(), "tract-t-"));
  process.env.TMPDIR = dir;
  return () => {
    if (before === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = before;
    // A store host can still be writing as it shuts down.
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  };
}
