import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin, type ProxyOptions } from "vite";

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// The Cofork server the dev app talks to (`pnpm start`, or `cofork open`).
const API = `http://127.0.0.1:${process.env.TRACT_PORT ?? 4317}`;
const META = /<meta name="tract-key" content="([^"]+)"/;

// The server writes its launch key into the page it serves (src/server/guard.ts). In dev, Vite serves
// the page, so it asks the running server for that page and copies the key into its own.
const launchKey = (): Plugin => ({
  name: "tract-launch-key",
  apply: "serve",
  transformIndexHtml: async (html) => {
    try {
      const key = META.exec(await (await fetch(`${API}/`)).text())?.[1];
      return key ? html.replace("<head>", `<head>\n    <meta name="tract-key" content="${key}" />`) : html;
    } catch {
      return html; // no server yet: start it, then reload
    }
  },
});

// The commit this page was built from, to compare with the server's (GET /api/build): a page built
// before the server last moved is version skew.
const COMMIT = spawnSync("git", ["-C", r(".."), "rev-parse", "--short=10", "HEAD"], { encoding: "utf8" }).stdout?.trim() ?? "";

const SAME: ProxyOptions = {
  target: API,
  // The server only answers its own Host, and only writes whose Origin is its own: the dev page's
  // origin is passed on as the server's. Any other origin goes through as it is, and is refused.
  changeOrigin: true,
  configure: (proxy) => {
    proxy.on("proxyReq", (req, incoming) => {
      const origin = incoming.headers.origin;
      const host = incoming.headers.host;
      if (origin && host && /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) && origin === `http://${host}`) req.setHeader("origin", API);
    });
  },
};

export default defineConfig({
  root: r("."),
  define: { __TRACT_COMMIT__: JSON.stringify(COMMIT) },
  plugins: [react(), tailwindcss(), launchKey()],
  resolve: { alias: { "@": r("./src"), "@core": r("../src/core"), "@protocol": r("../src/protocol") } },
  build: {
    outDir: r("../dist/web"),
    emptyOutDir: true,
    // Served from this machine, never over a network: one bigger chunk costs nothing.
    chunkSizeWarningLimit: 1200,
  },
  server: {
    proxy: {
      "/tract": SAME,
      "/frame": SAME,
      "/api": SAME,
    },
  },
});
