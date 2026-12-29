// The app's side of the locked frame (src/server/frame.ts): hands it a page, speaks the MCP Apps
// protocol with it, and stops it when it floods or stops answering. It takes messages from this frame's
// own window and no other.

import geist from "@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { limiter } from "./Made.bridge";

export const FRAME = "/frame/made";

export interface LockedProps {
  html: string;
  title: string;
  // Its own look (a landing page) in place of Cofork's.
  bare?: boolean;
  // Answers tools/call. Left out, the page can call nothing.
  tool?: (name: string, args: Record<string, unknown>) => Promise<Record<string, unknown>>;
  // What it's told as a tool result, again whenever it changes.
  data?: Record<string, unknown>;
  // A click says which part, and does nothing else.
  point?: boolean;
  picked?: string[];
  onPointed?: (part: string, name: string, more: boolean) => void;
  onPointDone?: () => void;
  width: number;
  height: number;
  className?: string;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const token = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const variables = () => ({
  "--color-background-primary": token("--background"),
  "--color-background-secondary": token("--surface"),
  "--color-text-primary": token("--foreground"),
  "--color-text-secondary": token("--muted-foreground"),
  "--color-border-primary": token("--border"),
  "--color-ring-primary": token("--selection"),
  "--font-sans": '"Geist", ui-sans-serif, system-ui, sans-serif',
  "--border-radius-md": "14px",
});

// The frame has no network, so the face travels as data.
let face: Promise<string> | null = null;
const font = (): Promise<string> =>
  (face ??= fetch(geist)
    .then((r) => (r.ok ? r.blob() : Promise.reject(new Error("no font"))))
    .then(
      (b) =>
        new Promise<string>((ok, no) => {
          const r = new FileReader();
          r.onload = () => ok(`@font-face{font-family:Geist;font-weight:100 900;src:url(${typeof r.result === "string" ? r.result : ""}) format("woff2")}`);
          r.onerror = () => no(new Error("no font"));
          r.readAsDataURL(b);
        }),
    )
    .catch(() => ""));

const styles = (bare: boolean, fonts: string): string => {
  const ring = token("--selection");
  const own = bare
    ? "html{background:" + token("--background") + "}"
    : `${fonts}:root{${Object.entries(variables()).map(([k, v]) => `${k}:${v}`).join(";")}}html{color:var(--color-text-primary);background:var(--color-background-primary);font:14px/1.45 var(--font-sans);font-variant-numeric:tabular-nums}body{margin:0;padding:12px 16px}button,input,select,textarea{font:inherit;color:inherit}button{border:0;border-radius:999px;background:${token("--muted")};padding:6px 14px;cursor:pointer}input,select,textarea{border:1px solid var(--color-border-primary);border-radius:10px;padding:6px 10px;background:var(--color-background-primary)}table{border-collapse:collapse}td,th{border-bottom:1px solid var(--color-border-primary);padding:6px 12px 6px 0;text-align:left}:focus-visible{outline:2px solid ${ring};outline-offset:2px}`;
  return `${own}[data-tract-point] *{cursor:crosshair!important}[data-tract-hover]{outline:2px solid color-mix(in srgb,${ring} 55%,transparent)!important;outline-offset:2px}[data-tract-picked]{outline:2px solid ${ring}!important;outline-offset:2px}`;
};

type Stopped = "flooded" | "quiet" | "left" | null;
const WHY = { flooded: "Stopped: it sent too much.", quiet: "Stopped: it stopped answering.", left: "Stopped: it tried to go somewhere else." };
const PING = 2000;
const HUNG = 7000;

export function Locked({ html, title, bare = false, tool, data, point = false, picked, onPointed, onPointDone, width, height, className }: LockedProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [stopped, setStopped] = useState<Stopped>(null);
  const [run, setRun] = useState(0);
  const latest = useRef({ html, title, bare, tool, data, point, picked, onPointed, onPointDone, width, height });
  useEffect(() => {
    latest.current = { html, title, bare, tool, data, point, picked, onPointed, onPointDone, width, height };
  });
  // What this run of the frame has got to: the proxy listening, and the page having said hello.
  const at = useRef({ proxy: false, view: false, pong: 0, running: 0, dropped: 0 });

  const post = useCallback((m: Record<string, unknown>) => frame.current?.contentWindow?.postMessage({ jsonrpc: "2.0", ...m }, "*"), []);
  const give = useCallback(() => {
    const { html: h, title: t, bare: b } = latest.current;
    void font().then((fonts) => post({ method: "ui/notifications/sandbox-resource-ready", params: { html: h, title: t, css: styles(b, fonts), sandbox: "allow-scripts" } }));
  }, [post]);
  const tellData = useCallback(() => {
    const d = latest.current.data;
    if (at.current.view && d) post({ method: "ui/notifications/tool-result", params: { content: [{ type: "text", text: JSON.stringify(d).slice(0, 20_000) }], structuredContent: d } });
  }, [post]);
  const tellPoint = useCallback(() => {
    post({ method: "tract/point", params: { on: latest.current.point } });
    post({ method: "tract/picked", params: { parts: latest.current.picked ?? [] } });
  }, [post]);

  useEffect(() => {
    if (stopped) return;
    const allow = limiter(80, 40);
    const calls = limiter(20, 5);
    at.current = { proxy: false, view: false, pong: Date.now(), running: 0, dropped: 0 };
    const hear = (e: MessageEvent) => {
      const w = frame.current?.contentWindow;
      if (!w || e.source !== w) return;
      const m: unknown = e.data;
      if (!isRecord(m) || m.jsonrpc !== "2.0" || typeof m.method !== "string") return;
      at.current.pong = Date.now();
      const id = typeof m.id === "string" || typeof m.id === "number" ? m.id : undefined;
      const p = isRecord(m.params) ? m.params : {};
      const reply = (result: Record<string, unknown>) => id !== undefined && post({ id, result });
      const no = (message: string, code = -32_000) => id !== undefined && post({ id, error: { code, message } });
      if (m.method === "tract/pong") return;
      if (m.method === "tract/flooded") return setStopped("flooded");
      if (m.method === "tract/left") return setStopped("left");
      if (!allow()) {
        if (++at.current.dropped > 300) setStopped("flooded");
        return no("Slow down.");
      }
      if (m.method === "ui/notifications/sandbox-proxy-ready") {
        at.current.proxy = true;
        at.current.view = false;
        give();
      } else if (m.method === "tract/loaded") tellPoint();
      else if (m.method === "ui/initialize") {
        const now = latest.current;
        reply({
          protocolVersion: typeof p.protocolVersion === "string" ? p.protocolVersion.slice(0, 20) : "2026-01-26",
          hostInfo: { name: "Cofork", version: "1" },
          hostCapabilities: { serverTools: {}, logging: {} },
          hostContext: {
            theme: "light",
            styles: { variables: variables() },
            displayMode: "inline",
            availableDisplayModes: ["inline"],
            containerDimensions: { width: now.width, height: now.height },
            locale: navigator.language,
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            platform: "web",
            userAgent: "cofork",
            deviceCapabilities: { touch: matchMedia("(pointer: coarse)").matches, hover: matchMedia("(hover: hover)").matches },
            toolInfo: { tool: { name: "surface", inputSchema: { type: "object" } } },
          },
        });
      } else if (m.method === "ui/notifications/initialized") {
        at.current.view = true;
        post({ method: "ui/notifications/tool-input", params: { arguments: {} } });
        tellData();
      } else if (m.method === "ping") reply({});
      else if (m.method === "ui/request-display-mode") reply({ mode: "inline" });
      else if (m.method === "tools/call") {
        const call = latest.current.tool;
        if (!call) return no("This page can't call anything.", -32_601);
        if (!calls() || at.current.running >= 4) return no("Too many at once.");
        at.current.running++;
        const name = typeof p.name === "string" ? p.name : "";
        void call(name, isRecord(p.arguments) ? p.arguments : {})
          .then(
            (out) => reply({ content: [{ type: "text", text: JSON.stringify(out).slice(0, 100_000) }], structuredContent: out }),
            (err: unknown) => reply({ isError: true, content: [{ type: "text", text: err instanceof Error ? err.message : "It didn't work." }] }),
          )
          .finally(() => at.current.running--);
      } else if (m.method === "tract/pointed") {
        if (!latest.current.point) return;
        if (p.done === true) latest.current.onPointDone?.();
        else if (typeof p.part === "string" && typeof p.name === "string") latest.current.onPointed?.(p.part.slice(0, 400), p.name.slice(0, 80), p.more === true);
      } else no("Cofork doesn't do that.", -32_601);
    };
    window.addEventListener("message", hear);
    // A page stuck in a loop can't answer. A hidden tab's timers crawl, so it isn't judged by them.
    const seen = () => (at.current.pong = Date.now());
    document.addEventListener("visibilitychange", seen);
    const beat = window.setInterval(() => {
      if (document.hidden || !at.current.proxy) return;
      if (Date.now() - at.current.pong > HUNG) setStopped("quiet");
      else post({ method: "tract/ping" });
    }, PING);
    return () => {
      window.removeEventListener("message", hear);
      document.removeEventListener("visibilitychange", seen);
      window.clearInterval(beat);
    };
  }, [stopped, run, post, give, tellData, tellPoint]);

  useEffect(() => {
    if (at.current.proxy) {
      at.current.view = false;
      give();
    }
  }, [html, bare, give]);
  useEffect(tellData, [data, tellData]);
  useEffect(tellPoint, [point, picked, tellPoint]);
  useEffect(() => {
    if (at.current.view) post({ method: "ui/notifications/host-context-changed", params: { containerDimensions: { width, height } } });
  }, [width, height, post]);

  if (stopped)
    return (
      <div role="status" className={className} style={{ width, height }}>
        <div className="flex items-center gap-3 p-4 text-sm">
          <span>{WHY[stopped]}</span>
          <Button size="sm" variant="secondary" onClick={() => (setStopped(null), setRun((n) => n + 1))}>
            Run again
          </Button>
        </div>
      </div>
    );
  return <iframe key={run} ref={frame} src={FRAME} title={title} sandbox="allow-scripts" allow="" referrerPolicy="no-referrer" className={className} style={{ width, height, border: 0, display: "block" }} />;
}
