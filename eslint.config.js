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

// Rules for code written mostly by agents. They catch what agents get wrong most: casting
// past the type system, switches that silently miss a new variant, and functions that grow
// until nobody can review them. Style-only rules are left out on purpose.
const agentRules = {
  files: CODE,
  languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
  rules: {
    "@typescript-eslint/switch-exhaustiveness-check": ["error", { considerDefaultExhaustiveForUnions: false, requireDefaultForNonUnion: true }],
    "@typescript-eslint/consistent-type-assertions": ["error", { assertionStyle: "as", objectLiteralTypeAssertions: "never" }],
    "@typescript-eslint/no-explicit-any": "error",
    "@typescript-eslint/no-confusing-void-expression": ["error", { ignoreArrowShorthand: true }],
    "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
    "no-nested-ternary": "error",
    complexity: ["error", 15],
    "max-depth": ["error", 3],
    "max-params": ["error", 4],
    "max-lines": ["error", { max: 400, skipBlankLines: true, skipComments: true }],
    "max-lines-per-function": ["error", { max: 120, skipBlankLines: true, skipComments: true }],
  },
};

export default tseslint.config(
  { ignores: ["dist", "node_modules", "test-results", "design"] },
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
  { files: ["bin/**/*.mjs"], languageOptions: { globals: { process: "readonly", URL: "readonly" } } },
);
