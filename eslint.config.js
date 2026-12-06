import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import { builtinModules } from "node:module";

// The core is the pure kernel the web app shares (docs/adr/0017): no Node, no shell.
const coreBoundary = {
  files: ["src/core/**/*.ts"],
  rules: {
    "no-restricted-imports": [
      "error",
      {
        patterns: [
          { group: ["node:*", ...builtinModules, ...builtinModules.map((m) => `${m}/*`)], message: "src/core stays pure: no Node imports (the web app uses it)." },
          { regex: "^(\\.\\./)+(truth|signal|canvas|server|mcp|shared)(/|$)", message: "src/core can't import the shell: truth, signal, canvas, server, mcp or shared." },
          { regex: "^(\\.\\./)+(app|cli)(\\.ts)?$", message: "src/core can't import src/app.ts or src/cli.ts." },
          { regex: "^(\\.\\./)+web(/|$)", message: "src/core can't import the web app." },
        ],
      },
    ],
  },
};

export default tseslint.config(
  { ignores: ["dist", "node_modules"] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    files: ["web/src/**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "no-restricted-syntax": [
        "error",
        { selector: "Literal[value=/#[0-9a-fA-F]{3,8}\\b|rgb\\(|hsl\\(/]", message: "Use a color token from styles.css." },
      ],
    },
  },
  coreBoundary,
  // Storage is async (Postgres, docs/adr/0011): a promise nobody awaits is a write that may not
  // have happened, or a check that's always true.
  {
    files: ["src/**/*.ts", "tests/**/*.ts", "e2e/**/*.ts"],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      "@typescript-eslint/no-floating-promises": ["error", { ignoreVoid: false }],
      "@typescript-eslint/no-misused-promises": "error",
      "@typescript-eslint/await-thenable": "error",
    },
  },
  { files: ["bin/**/*.mjs"], languageOptions: { globals: { process: "readonly", URL: "readonly" } } },
);
