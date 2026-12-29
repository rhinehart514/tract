// The locked frame an agent's page runs in (docs/adr/0043): one static page, the same for everybody,
// with its own policy. The app frames it sandboxed, it frames the agent's page sandboxed again, and only
// messages pass between them (the MCP Apps sandbox proxy, with Cofork's policy instead of the page's).
//
// How it's kept off the network:
//   - Connection-Allowlist "()" (Chrome 152+): the browser connects to nothing for this page or any frame
//     in it. It's the only rule that also stops the connection Chrome opens as a navigation starts, even
//     one the policy then refuses (a host name is enough to carry something out), and WebRTC;
//   - default-src and connect-src 'none' for requests, form-action 'none' for forms;
//   - frame-src 'none' on this page, which is what stops the agent's page from sending itself somewhere:
//     a child's navigation is checked against its parent's frame-src;
//   - for browsers without the first: the only inline script the policy allows is BOOT (by hash). BOOT
//     takes WebRTC away and then runs the page's own scripts itself. A frame the page makes inherits the
//     policy, so the only script that can ever start in it is BOOT again: there's no fresh window with
//     WebRTC still in it. In those browsers a refused navigation can still open a connection.
// The tests in tests/madeframe.test.ts attack each of these in a real browser.

import { createHash } from "node:crypto";

export const FRAME_PATH = "/frame/made";

// Runs first in the agent's page, and in any frame that page makes. No "</script" may appear in it.
const BOOT = String.raw`(() => {
  "use strict";
  const w = window;
  for (const k of ["RTCPeerConnection", "webkitRTCPeerConnection", "mozRTCPeerConnection", "RTCDataChannel", "RTCIceTransport", "RTCDtlsTransport", "RTCSctpTransport", "RTCIceGatherer", "RTCSessionDescription", "RTCIceCandidate", "RTCRtpSender", "RTCRtpReceiver", "RTCRtpTransceiver", "WebTransport", "WebSocket", "WebSocketStream", "EventSource"]) {
    try { delete w[k]; } catch {}
    try { Object.defineProperty(w, k, { value: undefined, writable: false, configurable: false }); } catch {}
  }
  const up = w.parent;
  const post = (m) => up.postMessage(m, "*");
  const me = document.currentScript;

  // ---- what a page is given to write with: window.tract
  let n = 0;
  let hello = null;
  const waiting = new Map();
  const heard = { kept: [], things: [], context: [] };
  const now = { kept: {}, things: [], context: {} };
  const tell = (e) => { for (const f of heard[e]) { try { f(now[e]); } catch (x) { console.error(x); } } };
  const request = (method, params) => new Promise((ok, no) => {
    const id = "tract-" + ++n;
    waiting.set(id, { ok, no });
    post({ jsonrpc: "2.0", id, method, params });
  });
  const ready = () => (hello ??= request("ui/initialize", { appInfo: { name: "tract-helper", version: "1" }, appCapabilities: {}, protocolVersion: "2026-01-26" }).then((r) => {
    now.context = r.hostContext || {};
    post({ jsonrpc: "2.0", method: "ui/notifications/initialized" });
    return now.context;
  }));
  const call = async (name, args) => {
    await ready();
    const r = await request("tools/call", { name, arguments: args });
    if (r.isError) throw new Error((r.content && r.content[0] && r.content[0].text) || "Cofork refused it.");
    return r.structuredContent;
  };
  Object.defineProperty(w, "tract", { value: Object.freeze({
    ready,
    look: (query) => call("look", query),
    keep: (values) => call("keep", { values }),
    ask: (act, on, input, why) => call("say", { act, on, input: input || {}, why }),
    on: (event, fn) => {
      if (!heard[event]) throw new Error("tract.on takes kept, things or context.");
      heard[event].push(fn);
      ready();
      return () => { const i = heard[event].indexOf(fn); if (i >= 0) heard[event].splice(i, 1); };
    },
    get kept() { return now.kept; },
  }) });

  // ---- pointing: a click says which part, and does nothing else
  let point = false;
  let hover = null;
  const pathOf = (el) => {
    const s = [];
    for (; el && el !== document.body && el.nodeType === 1; el = el.parentElement) {
      let i = 1;
      for (let p = el; p.previousElementSibling; p = p.previousElementSibling) i++;
      s.unshift(el.localName + ":" + i);
    }
    return s.join(">").slice(0, 400);
  };
  const nameOf = (el) => String(el.getAttribute("aria-label") || el.getAttribute("alt") || el.innerText || el.textContent || el.getAttribute("placeholder") || el.localName).replace(/\s+/g, " ").trim().slice(0, 80) || el.localName;
  const at = (el) => {
    if (hover) hover.removeAttribute("data-tract-hover");
    hover = el;
    if (el) el.setAttribute("data-tract-hover", "");
  };
  const elementIn = (e) => (e.target instanceof Element && e.target !== document.documentElement && e.target !== document.body ? e.target : null);
  const choose = (el, more) => post({ jsonrpc: "2.0", method: "tract/pointed", params: { part: pathOf(el), name: nameOf(el), more: !!more } });
  const parts = () => [...document.body.querySelectorAll("h1,h2,h3,h4,p,li,a,button,input,textarea,select,img,svg,label,blockquote,table,section,header,footer,nav")].filter((x) => x.getClientRects().length);
  for (const type of ["pointerdown", "pointerup", "mousedown", "mouseup", "dblclick", "touchstart", "touchend"])
    w.addEventListener(type, (e) => { if (point) { e.stopImmediatePropagation(); if (type !== "touchstart" && type !== "touchend") e.preventDefault(); } }, { capture: true, passive: false });
  w.addEventListener("pointerover", (e) => { if (point) at(elementIn(e)); }, true);
  w.addEventListener("click", (e) => {
    if (point) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const el = elementIn(e);
      if (el) choose(el, e.shiftKey || e.metaKey);
      return;
    }
    // A link would send the frame away, which the policy refuses, leaving an error where the page was.
    const a = e.target instanceof Element ? e.target.closest("a[href], area[href]") : null;
    if (!a) return;
    e.preventDefault();
    const href = a.getAttribute("href") || "";
    if (href.startsWith("#") && href.length > 1) {
      const to = document.getElementById(href.slice(1));
      if (to) to.scrollIntoView({ block: "start" });
    }
  }, true);
  w.addEventListener("submit", (e) => e.preventDefault(), false);
  w.addEventListener("keydown", (e) => {
    if (!point) return;
    if (e.key === "Escape") { post({ jsonrpc: "2.0", method: "tract/pointed", params: { done: true } }); return; }
    const all = parts();
    const i = all.indexOf(hover);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const next = all[Math.max(0, Math.min(all.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))];
      if (next) { at(next); next.scrollIntoView({ block: "nearest" }); }
    } else if ((e.key === "Enter" || e.key === " ") && hover) choose(hover, e.shiftKey || e.metaKey);
    else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);

  w.addEventListener("message", (e) => {
    const m = e.data;
    if (e.source !== up || !m || m.jsonrpc !== "2.0") return;
    if (m.id !== undefined && waiting.has(m.id)) {
      const c = waiting.get(m.id);
      waiting.delete(m.id);
      if (m.error) c.no(new Error(m.error.message));
      else c.ok(m.result || {});
      return;
    }
    const p = m.params || {};
    if (m.method === "tract/point") {
      point = !!p.on;
      document.documentElement.toggleAttribute("data-tract-point", point);
      if (!point) at(null);
    } else if (m.method === "tract/picked") {
      for (const el of document.querySelectorAll("[data-tract-picked]")) el.removeAttribute("data-tract-picked");
      for (const path of Array.isArray(p.parts) ? p.parts : []) {
        try {
          const el = document.body.querySelector(":scope>" + String(path).split(">").map((s) => { const [tag, i] = s.split(":"); return CSS.escape(tag) + ":nth-child(" + Number(i) + ")"; }).join(">"));
          if (el) el.setAttribute("data-tract-picked", "");
        } catch {}
      }
    } else if (m.method === "ui/notifications/tool-result") {
      const s = p.structuredContent || {};
      if (s.kept) { now.kept = s.kept; tell("kept"); }
      if (s.things) { now.things = s.things; tell("things"); }
    } else if (m.method === "ui/notifications/host-context-changed") {
      Object.assign(now.context, p);
      tell("context");
    }
  });

  // ---- the page's own scripts, and its on… attributes, run from here
  // Each script runs inside the scope of the ones before it, so a later one (and a handler) sees what
  // an earlier one declared, as it would natively.
  let inside = (code) => (0, eval)(code);
  const wire = (el) => {
    for (const a of [...(el.attributes || [])]) {
      if (!a.name.startsWith("on")) continue;
      const code = a.value;
      el.removeAttribute(a.name);
      try {
        const f = inside("(function (event) {\n" + code + "\n})");
        el[a.name] = function (e) { return f.call(this, e); };
      } catch (x) { console.error(x); }
    }
  };
  const wireAll = (root) => {
    if (root.nodeType !== 1) return;
    wire(root);
    for (const el of root.querySelectorAll("*")) wire(el);
  };
  document.addEventListener("DOMContentLoaded", () => {
    const scripts = [...document.querySelectorAll("script")].filter((s) => s !== me && !s.src);
    const module = (s) => s.type === "module";
    const classic = (s) => ["", "text/javascript", "application/javascript"].includes(s.type.trim().toLowerCase());
    for (const s of scripts.filter(classic)) {
      try { inside = inside(s.textContent + "\n;((code) => eval(code))"); } catch (x) { console.error(x); }
    }
    for (const s of scripts.filter(module)) {
      try { inside('"use strict";(async () => {' + s.textContent.replace(/^\s*export\s*\{[^}]*\};?\s*$/gm, "") + "\n})().catch((e) => console.error(e))"); } catch (x) { console.error(x); }
    }
    wireAll(document.documentElement);
    new MutationObserver((changes) => {
      for (const c of changes) {
        if (c.type === "attributes") { if (c.attributeName.startsWith("on") && c.target.hasAttribute(c.attributeName)) wire(c.target); }
        else for (const node of c.addedNodes) wireAll(node);
      }
    }).observe(document.documentElement, { subtree: true, childList: true, attributes: true });
    // Whoever waited for the page to be read, waited while its scripts were still to run.
    document.dispatchEvent(new Event("DOMContentLoaded", { bubbles: true }));
  }, { once: true });
})();`;

// The proxy: takes a page from the app, puts it in a sandbox of its own, and passes messages.
const PROXY = `(() => {
  "use strict";
  const BOOT = ${JSON.stringify(BOOT).replace(/</g, "\\u003c")};
  const host = window.parent;
  let frame = null;
  let since = 0;
  let count = 0;
  const say = (method, params) => host.postMessage({ jsonrpc: "2.0", method, params: params || {} }, "*");
  const write = (p) => {
    const doc = new DOMParser().parseFromString(String(p.html), "text/html");
    // What a browser would act on before any policy or script: warming up a connection, sending the page away.
    for (const el of doc.querySelectorAll("link, meta[http-equiv], base, iframe[src], frame, object, embed")) el.remove();
    const attrs = (el) => [...el.attributes].map((a) => " " + a.name + '="' + a.value.replace(/&/g, "&amp;").replace(/"/g, "&quot;") + '"').join("");
    const css = String(p.css || "").replace(/<\\/style/gi, "");
    if (frame) frame.remove();
    frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("referrerpolicy", "no-referrer");
    frame.title = String(p.title || "Made by an agent");
    frame.srcdoc = "<!doctype html><html" + attrs(doc.documentElement) + '><head><meta charset="utf-8"><script>' + BOOT + "<" + "/script><style>" + css + "</style>" + doc.head.innerHTML + "</head>" + doc.body.outerHTML + "</html>";
    let loads = 0;
    frame.addEventListener("load", (e) => {
      if (e.target !== frame) return;
      // It only loads twice by sending itself somewhere, which the policy refuses: what's left is an error.
      if (++loads > 1) { frame.remove(); frame = null; say("tract/left"); } else say("tract/loaded");
    });
    document.body.append(frame);
  };
  window.addEventListener("message", (e) => {
    const m = e.data;
    if (!m || typeof m !== "object" || m.jsonrpc !== "2.0") return;
    if (e.source === host) {
      if (m.method === "ui/notifications/sandbox-resource-ready") write(m.params || {});
      else if (m.method === "tract/ping") say("tract/pong");
      else if (frame) frame.contentWindow.postMessage(m, "*");
      return;
    }
    if (!frame || e.source !== frame.contentWindow) return;
    // The page can't speak for this proxy.
    if (typeof m.method === "string" && (m.method.startsWith("ui/notifications/sandbox-") || ["tract/pong", "tract/flooded", "tract/loaded", "tract/left"].includes(m.method))) return;
    // A flood stops here, before it costs the app anything.
    const t = Date.now();
    if (t - since > 1000) { since = t; count = 0; }
    if (++count > 200) {
      frame.remove();
      frame = null;
      say("tract/flooded");
      return;
    }
    let size = 0;
    try { size = JSON.stringify(m).length; } catch { return; }
    if (size > 100000) return;
    host.postMessage(m, "*");
  });
  say("ui/notifications/sandbox-proxy-ready");
})();`;

const hash = (s: string): string => `'sha256-${createHash("sha256").update(s, "utf8").digest("base64")}'`;

export const FRAME_CSP = [
  "default-src 'none'",
  `script-src ${hash(PROXY)} ${hash(BOOT)} 'unsafe-eval'`,
  "style-src 'unsafe-inline'",
  "img-src data: blob:",
  "media-src data: blob:",
  "font-src data:",
  "connect-src 'none'",
  "frame-src 'none'",
  "worker-src 'none'",
  "object-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
  "frame-ancestors 'self'",
  "sandbox allow-scripts",
].join("; ");

export const FRAME_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>Made by an agent</title><style>html,body{margin:0;height:100%;overflow:hidden}iframe{display:block;width:100%;height:100%;border:0}</style></head><body><script>${PROXY}</script></body></html>`;

export const FRAME_HEADERS: Record<string, string> = {
  "content-type": "text/html; charset=utf-8",
  "content-security-policy": FRAME_CSP,
  // Nothing at all may be connected to, navigations and WebRTC included (Chrome 152 and later).
  "connection-allowlist": "();webrtc=block",
  "x-content-type-options": "nosniff",
  "x-dns-prefetch-control": "off",
  "referrer-policy": "no-referrer",
  "cache-control": "no-store",
};
