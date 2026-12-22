// The controlled vocabulary: no retired word in anything the app shows a person. The retired words
// and what replaced them live in one place, GLOSSARY-MAP.md's "Retired words" table; this test reads
// that table, so retiring a word is one row there.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const root = new URL("..", import.meta.url).pathname;

// Rows of the "Retired words" table: | Retired | Use instead | Why |, words split on commas.
export const retired = (): { word: string; instead: string }[] => {
  const doc = readFileSync(join(root, "GLOSSARY-MAP.md"), "utf8");
  const table = doc.split("## Retired words")[1]?.split("\n## ")[0] ?? "";
  return table
    .split("\n")
    .filter((l) => l.startsWith("|") && !/^\|\s*(Retired|-)/.test(l))
    .flatMap((l) => {
      const [words = "", instead = ""] = l.split("|").slice(1).map((c) => c.trim());
      return words.split(",").map((w) => ({ word: w.trim().replace(/`/g, ""), instead }));
    })
    .filter((r) => r.word);
};

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return f === "dev" ? [] : files(p); // the dev gallery isn't the product
    return /\.tsx?$/.test(f) ? [p] : [];
  });

// Attributes that never reach a person's eyes or ears.
const HIDDEN_ATTRS = /^(className|key|id|data-[\w-]+|href|src|type|role|name|value|htmlFor|form|rel|target)$/;

// Every piece of text in a file that can show on screen or be read aloud: JSX text, and string or
// template literals outside imports, types and hidden attributes. Prompts written for Claude are text
// too: Claude repeats their words back to the person.
const shownText = (file: string): { text: string; line: number }[] => {
  const src = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const out: { text: string; line: number }[] = [];
  const add = (n: ts.Node, text: string) => out.push({ text, line: src.getLineAndCharacterOfPosition(n.getStart()).line + 1 });
  const visit = (n: ts.Node): void => {
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n) || ts.isLiteralTypeNode(n)) return;
    if (ts.isJsxAttribute(n) && HIDDEN_ATTRS.test(n.name.getText(src))) return;
    if (ts.isJsxText(n)) add(n, n.text);
    else if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) add(n, n.text);
    else if (ts.isTemplateExpression(n)) add(n, [n.head.text, ...n.templateSpans.map((s) => s.literal.text)].join(" … "));
    // A property key or an element access names code, not words ({ gtm: … }, x["Map"]).
    if (ts.isPropertyAssignment(n)) return visit(n.initializer);
    ts.forEachChild(n, visit);
  };
  visit(src);
  return out;
};

describe("the app's words", () => {
  const words = retired();

  it("has a retired-words table to check against", () => {
    expect(words.length).toBeGreaterThan(3);
  });

  it("shows no retired word anywhere", () => {
    const hits: string[] = [];
    for (const file of files(join(root, "web/src"))) {
      for (const { text, line } of shownText(file)) {
        for (const { word, instead } of words) {
          if (new RegExp(`(?<![\\w-])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-])`).test(text))
            hits.push(`${file.slice(root.length)}:${line} says "${word}" (use ${instead}): ${text.trim().slice(0, 80)}`);
        }
      }
    }
    expect(hits).toEqual([]);
  });
});
