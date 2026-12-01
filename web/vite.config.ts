import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: r("."),
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": r("./src"), "@core": r("../src/core"), "@channels": r("../src/channels") } },
  build: { outDir: r("../dist/web"), emptyOutDir: true },
  server: { proxy: { "/api": "http://127.0.0.1:4317" } },
});
