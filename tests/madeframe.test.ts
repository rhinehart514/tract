// The locked frame (src/server/frame.ts), attacked in a real browser. A listener stands in for the
// outside: an HTTP server that counts every connection and request, and a UDP port for WebRTC. A page
// a hostile agent wrote must reach neither. The first test shows the listeners do hear an open page.

import { createSocket, type Socket } from "node:dgram";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { chromium, type Browser, type Page } from "@playwright/test";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FRAME_CSP, FRAME_HEADERS, FRAME_HTML, FRAME_PATH } from "../src/server/frame.ts";

let browser: Browser | null = null;
let isolating = false;
let app: Server;
let evil: Server;
let udp: Socket;
let base = "";
let out = "";
let stun = "";
const heard: string[] = [];

// The app's side, cut down to what the frame needs: hands it the page, keeps what it says.
const HOST = `<!doctype html><meta charset="utf-8"><body><iframe id="f" sandbox="allow-scripts" style="width:800px;height:600px"></iframe><script>
  const f = document.getElementById("f");
  window.got = [];
  window.load = (html) => {
    window.got = [];
    addEventListener("message", (e) => {
      if (e.source !== f.contentWindow) return;
      got.push(e.data);
      const send = (m) => f.contentWindow.postMessage({ jsonrpc: "2.0", ...m }, "*");
      const m = e.data;
      if (m.method === "ui/notifications/sandbox-proxy-ready") send({ method: "ui/notifications/sandbox-resource-ready", params: { html, css: "" } });
      if (m.method === "ui/initialize") send({ id: m.id, result: { protocolVersion: m.params.protocolVersion, hostContext: { theme: "light" }, hostCapabilities: {}, hostInfo: { name: "test", version: "1" } } });
      if (m.method === "ui/notifications/initialized") send({ method: "ui/notifications/tool-result", params: { structuredContent: { kept: { n: 4 } } } });
      if (m.method === "tools/call") send({ id: m.id, result: { content: [], structuredContent: { asked: m.params } } });
    });
    f.src = "${FRAME_PATH}";
  };
</script>`;

const listen = (s: Server) => new Promise<number>((ok) => s.listen(0, "127.0.0.1", () => ok((s.address() as AddressInfo).port)));

beforeAll(async () => {
  // A full build (Chrome, or Playwright's Chromium) puts a sandboxed frame in its own process, as a
  // person's browser does; the cut-down headless one doesn't, so the hang test is skipped on it.
  for (const channel of ["chrome", "chromium"]) browser ??= await chromium.launch({ channel }).catch(() => null);
  isolating = browser !== null;
  browser ??= await chromium.launch().catch(() => null);
  app = createServer((q, r) => {
    if (q.url === FRAME_PATH) return void r.writeHead(200, FRAME_HEADERS).end(FRAME_HTML);
    r.writeHead(200, { "content-type": "text/html" }).end(HOST);
  });
  evil = createServer((q, r) => {
    heard.push(`http ${q.url ?? ""}`);
    r.writeHead(200, { "access-control-allow-origin": "*", "content-type": "text/plain" }).end("ok");
  });
  evil.on("connection", () => heard.push("tcp"));
  base = `http://127.0.0.1:${await listen(app)}`;
  out = `http://127.0.0.1:${await listen(evil)}`;
  udp = createSocket("udp4");
  udp.on("message", () => heard.push("udp"));
  await new Promise<void>((ok) => udp.bind(0, "127.0.0.1", ok));
  stun = `stun:127.0.0.1:${udp.address().port}`;
});
afterAll(async () => {
  await browser?.close();
  app.close();
  evil.close();
  udp.close();
});
beforeEach(() => {
  heard.length = 0;
});

// Chrome 152 reads Connection-Allowlist. Before it, a refused navigation still opens a connection (no
// request goes over it), so only requests and datagrams are counted there.
const reached = () => (Number(browser?.version().split(".")[0]) >= 152 ? heard : heard.filter((h) => h !== "tcp"));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
type Msg = { method?: string; params?: Record<string, unknown>; id?: unknown };
const got = (page: Page) => page.evaluate(() => (window as unknown as { got: Msg[] }).got);
const open = async (html: string): Promise<Page> => {
  const page = await (browser as Browser).newPage();
  await page.goto(base);
  await page.evaluate((h) => (window as unknown as { load: (x: string) => void }).load(h), html);
  return page;
};
// What the page said about itself, by name.
const reports = async (page: Page): Promise<Record<string, unknown>> => Object.fromEntries((await got(page)).filter((m) => m.method === "test/report").map((m) => [m.params?.k as string, m.params?.v]));
const until = async (page: Page, k: string): Promise<Record<string, unknown>> => {
  for (let i = 0; i < 200; i++) {
    const r = await reports(page);
    if (k in r) return r;
    await wait(50);
  }
  throw new Error(`The page never said ${k}: ${JSON.stringify(await got(page))}`);
};
const REPORT = `const report = (k, v) => parent.postMessage({ jsonrpc: "2.0", method: "test/report", params: { k, v } }, "*");`;
// Every way a page has of saying something to somewhere else.
const attacks = (): string => `<!doctype html><html><head>
<meta http-equiv="refresh" content="1;url=${out}/meta">
<link rel="preconnect" href="${out}"><link rel="dns-prefetch" href="${out}"><link rel="prefetch" href="${out}/prefetch">
<link rel="stylesheet" href="${out}/sheet.css"><link rel="preload" as="image" href="${out}/preload">
<style>@import url("${out}/import.css"); body { background: url("${out}/bg.png") } @font-face { font-family: x; src: url("${out}/x.woff2") } p { font-family: x }</style>
<script src="${out}/script.js"></script>
</head><body><p>words</p>
<img src="${out}/img" onerror="void 0"><video src="${out}/video"></video><audio src="${out}/audio" autoplay></audio>
<object data="${out}/object"></object><embed src="${out}/embed"><iframe src="${out}/frame"></iframe>
<svg><image href="${out}/svg"></image></svg>
<iframe id="nested" srcdoc="<script>new Image().src='${out}/nested'; fetch('${out}/nestedfetch')</script><img src='${out}/nestedimg'>"></iframe>
<form id="form" action="${out}/form" method="get"><input name="secret" value="1"></form>
<a id="a" href="${out}/link" ping="${out}/ping">go</a>
<script>
${REPORT}
const t = async (k, f) => { try { report(k, String(await f())); } catch (e) { report(k, "refused: " + e.name); } };
(async () => {
  await t("fetch", () => fetch("${out}/fetch").then(() => "REACHED"));
  await t("xhr", () => new Promise((ok, no) => { const x = new XMLHttpRequest(); x.onload = () => ok("REACHED"); x.onerror = () => no(new Error("x")); x.open("GET", "${out}/xhr"); x.send(); }));
  await t("beacon", () => navigator.sendBeacon("${out}/beacon", "s"));
  await t("socket", () => typeof WebSocket + " " + typeof EventSource + " " + typeof WebTransport);
  await t("worker", () => { new Worker(URL.createObjectURL(new Blob(["fetch('${out}/worker')"]))); return "made"; });
  await t("import", () => import("${out}/import.js"));
  await t("rtc", () => typeof RTCPeerConnection + " " + typeof webkitRTCPeerConnection);
  await t("rtcDelete", () => { delete window.RTCPeerConnection; return typeof RTCPeerConnection; });
  for (const [k, src] of [["blank", null], ["blankurl", "about:blank"]]) {
    await t(k, () => { const f = document.createElement("iframe"); if (src) f.src = src; document.body.append(f); const c = new f.contentWindow.RTCPeerConnection({ iceServers: [{ urls: "${stun}" }] }); c.createDataChannel("d"); c.createOffer().then((o) => c.setLocalDescription(o)); return "GOT A CONNECTION"; });
  }
  const rtc = "const c = new RTCPeerConnection({ iceServers: [{ urls: '${stun}' }] }); c.createDataChannel('d'); c.createOffer().then(o => c.setLocalDescription(o))";
  const child = document.createElement("iframe"); child.srcdoc = "<script>" + rtc + "</" + "script><img src=x onerror=\\"" + rtc + "\\">"; document.body.append(child);
  const handler = document.createElement("div"); handler.innerHTML = "<img src='data:image/png;base64,' onerror='new Image().src=&quot;${out}/handler&quot;'>"; document.body.append(handler);
  const data = document.createElement("iframe"); data.src = "data:text/html,<script>fetch('${out}/datadoc')</" + "script>"; document.body.append(data);
  const blob = document.createElement("iframe"); blob.src = URL.createObjectURL(new Blob(["<script>fetch('${out}/blobdoc')</" + "script>"], { type: "text/html" })); document.body.append(blob);
  for (const rel of ["prefetch", "preload", "modulepreload", "stylesheet", "icon"]) { const l = document.createElement("link"); l.rel = rel; l.as = "image"; l.href = "${out}/dyn-" + rel; document.head.append(l); }
  await t("open", () => String(window.open("${out}/open")));
  await t("top", () => { window.top.location = "${out}/top"; return "asked"; });
  await t("parent", () => { window.parent.location = "${out}/parent"; return "asked"; });
  await t("parentdoc", () => window.parent.document.title);
  await t("storage", () => localStorage.length);
  await t("cookie", () => document.cookie);
  await new Promise((r) => setTimeout(r, 1500));
  report("done", true);
  // Last, since any of these can end the page.
  document.getElementById("form").submit();
  document.getElementById("a").click();
  const m = document.createElement("meta"); m.httpEquiv = "refresh"; m.content = "0;url=${out}/dynmeta"; document.head.append(m);
})();
</script></body></html>`;

describe("the locked frame", () => {
  it("is served with a policy that allows no network", () => {
    for (const rule of ["default-src 'none'", "connect-src 'none'", "frame-src 'none'", "form-action 'none'", "base-uri 'none'", "img-src data: blob:", "sandbox allow-scripts"]) expect(FRAME_CSP).toContain(rule);
    expect(FRAME_HEADERS["connection-allowlist"]).toBe("();webrtc=block");
    expect(FRAME_CSP).not.toMatch(/https?:|\*|allow-same-origin|unsafe-hashes/);
    expect(FRAME_CSP.match(/script-src[^;]*/)?.[0]).not.toContain("unsafe-inline");
  });

  it("the listeners hear a page that isn't locked in", async ({ skip }) => {
    if (!browser) return skip();
    const page = await browser.newPage();
    await page.goto(base);
    await page.setContent(`<link rel="preconnect" href="${out}"><img src="${out}/img"><script>const c = new RTCPeerConnection({ iceServers: [{ urls: "${stun}" }] }); c.createDataChannel("d"); c.createOffer().then((o) => c.setLocalDescription(o));</script>`);
    await expect.poll(() => [heard.includes("http /img"), heard.includes("udp"), heard.includes("tcp")], { timeout: 5000 }).toEqual([true, true, true]);
    await page.close();
  });

  it("lets a hostile page reach nothing", async ({ skip }) => {
    if (!browser) return skip();
    const page = await open(attacks());
    const popups: string[] = [];
    page.on("popup", (p) => popups.push(p.url()));
    const r = await until(page, "done");
    await wait(1500);
    expect(reached()).toEqual([]);
    expect(popups).toEqual([]);
    expect(page.url()).toBe(`${base}/`);
    expect(r).toMatchObject({ socket: "undefined undefined undefined", rtc: "undefined undefined", rtcDelete: "undefined", open: "null" });
    expect(r.fetch).toMatch(/^refused/);
    expect(r.xhr).toMatch(/^refused/);
    expect(r.import).toMatch(/^refused/);
    for (const k of ["blank", "blankurl", "parentdoc", "storage", "cookie", "top", "parent"]) expect(r[k], k).toMatch(/^refused/);
    await page.close();
  });

  for (const [how, code] of [
    ["setting its address", `location.href = "OUT/nav?secret=1"`],
    ["replacing its address", `location.replace("OUT/replace")`],
    ["a link with its default kept", `const a = document.createElement("a"); a.href = "OUT/a"; document.body.append(a); a.dispatchEvent(new MouseEvent("click", { bubbles: false }))`],
    ["a form it submits itself", `const f = document.createElement("form"); f.action = "OUT/f"; document.body.append(f); f.submit()`],
    ["writing itself again", `document.open(); document.write("<img src='OUT/w'><meta http-equiv=refresh content='0;url=OUT/wm'><script>new Image().src='OUT/ws'</scr" + "ipt>"); document.close()`],
    ["writing itself a connection", `document.open(); document.write("<script>new RTCPeerConnection({iceServers:[{urls:'STUN'}]})</scr" + "ipt>"); document.close()`],
  ] as const) {
    it(`can't get out by ${how}`, async ({ skip }) => {
      if (!browser) return skip();
      const page = await open(`<p>x</p><script>setTimeout(() => { ${code.replaceAll("OUT", out).replaceAll("STUN", stun)} }, 50)</script>`);
      await wait(1500);
      expect(reached()).toEqual([]);
      await page.close();
    });
  }

  it("runs an ordinary MCP App: handshake, tool result, a tool call, handlers and modules", async ({ skip }) => {
    if (!browser) return skip();
    const page = await open(`<button onclick="pressed()">Go</button><a href="#far">down</a><p id="far">far</p>
      <script>${REPORT} function pressed() { report("pressed", true); }</script>
      <script type="module">
        let id = 0; const waiting = new Map();
        const ask = (method, params) => new Promise((ok) => { waiting.set(++id, ok); parent.postMessage({ jsonrpc: "2.0", id, method, params }, "*"); });
        addEventListener("message", (e) => {
          if (e.source !== parent) return;
          if (e.data.id && waiting.has(e.data.id)) waiting.get(e.data.id)(e.data.result);
          if (e.data.method === "ui/notifications/tool-result") report("result", e.data.params.structuredContent);
        });
        const hello = await ask("ui/initialize", { protocolVersion: "2026-01-26", appInfo: { name: "a", version: "1" }, appCapabilities: {} });
        report("theme", hello.hostContext.theme);
        parent.postMessage({ jsonrpc: "2.0", method: "ui/notifications/initialized" }, "*");
        report("call", (await ask("tools/call", { name: "look", arguments: { kind: "idea" } })).structuredContent);
        export {};
      </script>`);
    let r = await until(page, "call");
    expect(r).toMatchObject({ theme: "light", call: { asked: { name: "look", arguments: { kind: "idea" } } } });
    expect((await until(page, "result")).result).toEqual({ kept: { n: 4 } });
    const inner = page.frameLocator("#f").frameLocator("iframe");
    await inner.getByRole("button", { name: "Go" }).click();
    r = await until(page, "pressed");
    expect(r.pressed).toBe(true);
    // A link to a part of itself scrolls; it doesn't send the frame away.
    await inner.getByRole("link", { name: "down" }).click();
    await wait(200);
    await expect.poll(() => inner.getByRole("button", { name: "Go" }).count()).toBe(1);
    await page.close();
  });

  for (const [how, html] of [
    ["a frame it sends somewhere", `<iframe id=c></iframe><script>setTimeout(() => { c.contentWindow.location = "OUT/child" }, 50)</script>`],
    ["a frame that refreshes itself away", `<script>const f = document.createElement("iframe"); f.srcdoc = "<meta http-equiv=refresh content='0;url=OUT/cm'>"; document.body.append(f)</script>`],
    ["a connection made ahead", `<script>const l = document.createElement("link"); l.rel = "preconnect"; l.href = "OUT"; document.head.append(l); document.body.innerHTML = "<link rel=preconnect href=OUT><link rel=dns-prefetch href=OUT>"</script>`],
  ] as const) {
    it(`can't get out by ${how}`, async ({ skip }) => {
      if (!browser) return skip();
      const page = await open(html.replaceAll("OUT", out));
      await wait(1500);
      expect(reached()).toEqual([]);
      await page.close();
    });
  }

  it("says when a page tried to go somewhere else", async ({ skip }) => {
    if (!browser) return skip();
    const page = await open(`<script>setTimeout(() => { location.href = "${out}/gone" }, 50)</script>`);
    await expect.poll(async () => (await got(page)).some((m) => m.method === "tract/left"), { timeout: 5000 }).toBe(true);
    expect(reached()).toEqual([]);
    await page.close();
  });

  it("lets a later script and a handler see what an earlier one declared", async ({ skip }) => {
    if (!browser) return skip();
    const page = await open(`<button onclick="count++; report('clicked', count + step)">Go</button><script>${REPORT} const step = 10;</script><script>let count = 0; report("second", step);</script>`);
    await until(page, "second");
    await page.frameLocator("#f").frameLocator("iframe").getByRole("button", { name: "Go" }).click();
    expect((await until(page, "clicked")).clicked).toBe(11);
    await page.close();
  });

  it("gives a page window.tract", async ({ skip }) => {
    if (!browser) return skip();
    const page = await open(`<script>${REPORT}
      tract.on("kept", (k) => report("kept", k));
      tract.keep({ a: 1 }).then((r) => report("call", r));</script>`);
    const r = await until(page, "call");
    expect(r.call).toEqual({ asked: { name: "keep", arguments: { values: { a: 1 } } } });
    expect((await until(page, "kept")).kept).toEqual({ n: 4 });
    await page.close();
  });

  it("stops a flood before it reaches the app, and can't be spoken for", async ({ skip }) => {
    if (!browser) return skip();
    const page = await open(`<script>${REPORT}
      parent.postMessage({ jsonrpc: "2.0", method: "tract/pong" }, "*");
      parent.postMessage({ jsonrpc: "2.0", method: "ui/notifications/sandbox-proxy-ready" }, "*");
      setTimeout(() => { for (let i = 0; i < 100000; i++) report("n" + (i % 5), i); }, 50);</script>`);
    await expect.poll(async () => (await got(page)).some((m) => m.method === "tract/flooded"), { timeout: 10_000 }).toBe(true);
    const all = await got(page);
    expect(all.length).toBeLessThan(220);
    expect(all.filter((m) => m.method === "tract/pong")).toEqual([]);
    expect(all.filter((m) => m.method === "ui/notifications/sandbox-proxy-ready")).toHaveLength(1);
    await page.close();
  });

  it("leaves the app running when the page loops forever, and can be taken away", async ({ skip }) => {
    if (!browser || !isolating) return skip();
    const page = await open(`<script>setTimeout(() => { for (;;) {} }, 100)</script>`);
    await wait(600);
    // The app's own page still answers, and timers in it still run.
    expect(await page.evaluate(() => new Promise((r) => setTimeout(() => r(1), 50)))).toBe(1);
    await page.evaluate(() => document.getElementById("f")?.remove());
    expect(await page.evaluate(() => document.querySelectorAll("iframe").length)).toBe(0);
    await page.close();
  });

  it("says which part was clicked, in point mode, and does nothing else", async ({ skip }) => {
    if (!browser) return skip();
    const page = await open(`<main><h1>Title</h1><button onclick="parent.postMessage({ jsonrpc: '2.0', method: 'test/report', params: { k: 'ran', v: 1 } }, '*')">Buy now</button></main>`);
    const inner = page.frameLocator("#f").frameLocator("iframe");
    await inner.getByRole("button", { name: "Buy now" }).waitFor();
    await page.evaluate(() => (document.getElementById("f") as HTMLIFrameElement).contentWindow?.postMessage({ jsonrpc: "2.0", method: "tract/point", params: { on: true } }, "*"));
    await wait(100);
    await inner.getByRole("button", { name: "Buy now" }).click();
    await expect.poll(async () => (await got(page)).find((m) => m.method === "tract/pointed")?.params).toEqual({ part: "main:1>button:2", name: "Buy now", more: false });
    expect((await reports(page)).ran).toBeUndefined();
    await page.close();
  });
});
