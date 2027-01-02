import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import { builtinModules } from "node:module";

const CODE = ["src/**/*.ts", "web/src/**/*.{ts,tsx}"];

// The core is the pure kernel the web app shares (docs/adr/0017): no Node, no shell.
const coreBoundary = {
  files: ["src/core/**/*.ts"],
  rules: {
    "no-restricted-imports": [
      "error",
      {
        patterns: [
          { group: ["node:*", ...builtinModules, ...builtinModules.map((m) => `${m}/*`)], message: "src/core stays pure: no Node imports (the web app uses it)." },
          { regex: "^(\\.\\./)+(?!core)[a-z]+(/|$)", message: "src/core can't import the shell." },
          { regex: "^(\\.\\./)+(app|cli)(\\.ts)?$", message: "src/core can't import src/app.ts or src/cli.ts." },
          { regex: "^(\\.\\./)+web(/|$)", message: "src/core can't import the web app." },
        ],
      },
    ],
  },
};

// Rules for code written mostly by agents. They catch what agents get wrong most: casting past the
// type system, and switches that silently miss a new variant. Style-only rules are left out on purpose.
// Off, for now: rules that fire on hundreds of lines today (nested ternaries, complexity and size caps,
// unknown in catch callbacks, conditions the types call unnecessary, void in expressions), the
// deprecations the MCP SDK and zod still ship, and awaits Promise-returning interfaces don't need.
const agentRules = {
  files: CODE,
  languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
  rules: {
    "@typescript-eslint/switch-exhaustiveness-check": ["error", { considerDefaultExhaustiveForUnions: false, requireDefaultForNonUnion: true }],
    "@typescript-eslint/consistent-type-assertions": ["error", { assertionStyle: "as", objectLiteralTypeAssertions: "never" }],
    "@typescript-eslint/no-explicit-any": "error",
    "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
    "@typescript-eslint/use-unknown-in-catch-callback-variable": "off",
    "@typescript-eslint/no-unnecessary-condition": "off",
    "@typescript-eslint/no-confusing-void-expression": "off",
    "@typescript-eslint/no-deprecated": "off",
    "@typescript-eslint/require-await": "off",
    "@typescript-eslint/no-misused-spread": "off",
  },
};

export default tseslint.config(
  { ignores: ["dist", "node_modules", "test-results", "design", "e2e/.run"] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  ...tseslint.configs.strictTypeChecked.map((c) => ({ ...c, files: CODE })),
  agentRules,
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
  // The protocol is what other people build on: it imports nothing but itself (docs/adr/0036).
  { files: ["src/protocol/**/*.ts"], rules: { "no-restricted-imports": ["error", { patterns: [{ regex: "^(?!\\./)", message: "src/protocol imports only itself." }] }] } },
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
