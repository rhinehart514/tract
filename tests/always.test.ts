import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { alwaysPlist, alwaysUnit, freshen, keepAwake, waitTurn } from "../src/always.ts";

afterEach(() => vi.unstubAllEnvs());
const at = { bin: "/opt/tract/bin/tract.mjs", node: "/usr/local/bin/node", env: { PATH: "/opt/homebrew/bin:/usr/bin", TRACT_STORE: "/tmp/a & b", TRACT_REDDIT_SECRET: "hush" } };

describe("staying on", () => {
  it("a Mac starts it at sign-in and again when it stops, with the person's programs and no secret", () => {
    vi.stubEnv("XDG_STATE_HOME", mkdtempSync(join(tmpdir(), "tract-on-")));
    const x = alwaysPlist(at);
    expect(x).toContain("<key>RunAtLoad</key><true/>");
    expect(x).toContain("<key>KeepAlive</key><true/>");
    expect(x).toContain("--stay");
    // Background work is put to the back of the line, and a person is waiting on every screen.
    expect(x).toContain("<key>ProcessType</key><string>Interactive</string>");
    expect(x).toContain("<key>PATH</key><string>/opt/homebrew/bin:/usr/bin</string>");
    expect(x).toContain("/tmp/a &amp; b");
    expect(x).not.toContain("hush");
  });
  it.runIf(process.platform === "darwin")("one turned on as background work is put right once, and nothing else in it moves", () => {
    vi.stubEnv("XDG_STATE_HOME", mkdtempSync(join(tmpdir(), "tract-on-")));
    const path = join(mkdtempSync(join(tmpdir(), "tract-plist-")), "x.plist");
    expect(freshen(path)).toBe(false);
    const right = alwaysPlist(at);
    writeFileSync(path, right.replace("<string>Interactive</string>", "<string>Background</string>"));
    expect(freshen(path)).toBe(true);
    expect(readFileSync(path, "utf8")).toBe(right);
    expect(freshen(path)).toBe(false);
  });
  it("Linux does the same through systemd", () => {
    const u = alwaysUnit(at);
    expect(u).toContain('ExecStart="/usr/local/bin/node" "/opt/tract/bin/tract.mjs" "open" "--no-open" "--stay"');
    expect(u).toContain("Restart=always");
    expect(u).toContain('Environment="TRACT_STORE=/tmp/a & b"');
    expect(u).not.toContain("hush");
  });
  it("waits while another Tract has the port, and goes ahead once it's gone", async () => {
    const other = createServer((_, r) => r.writeHead(403, { "content-type": "application/json" }).end('{"code":"no_key"}'));
    await new Promise<void>((r) => other.listen(0, "127.0.0.1", r));
    const port = (other.address() as { port: number }).port;
    let went = false;
    const turn = waitTurn(port, 10).then(() => (went = true));
    await new Promise((r) => setTimeout(r, 80));
    expect(went).toBe(false);
    other.closeAllConnections();
    await new Promise((r) => other.close(r));
    await turn;
    expect(went).toBe(true);
  });
  it("keeps the Mac awake only while an agent is working", async () => {
    let on = false;
    let held = 0;
    const k = keepAwake(() => Promise.resolve(on), { hold: () => (held++, { kill: () => (held--, true) }) });
    await k.look();
    expect(held).toBe(0);
    on = true;
    await k.look();
    await k.look();
    expect(held).toBe(1);
    on = false;
    await k.look();
    expect(held).toBe(0);
    k.stop();
  });
});
