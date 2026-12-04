import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: r("."),
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": r("./src"), "@core": r("../src/core") } },
  build: {
    outDir: r("../dist/web"),
    emptyOutDir: true,
    // Served from this machine, never over a network: one bigger chunk costs nothing.
    chunkSizeWarningLimit: 1200,
  },
  server: { proxy: { "/api": "http://127.0.0.1:4317" } },
});
