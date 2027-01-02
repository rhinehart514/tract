// What one JavaScript or TypeScript file says about the files around it, read from its text: what it
// imports, what it passes on, which of the product's own addresses it calls. Patterns, not a parser: a
// product has thousands of files, one changes every few seconds, and a file somebody is halfway through
// typing still has to be read. Pure, and nothing here runs the code it reads.

export interface Taken {
  from: string;
  // The names it takes, or null for all of it.
  names: string[] | null;
}
export interface CodeFacts {
  takes: Taken[];
  // `export { a } from "./a"`: names as others see them, mapped to what the other file calls them.
  passes: { from: string; names: Map<string, string> | null }[];
  gives: Set<string>;
  // Nothing of its own: a file that only hands others on.
  onlyPasses: boolean;
  // "/api/links/*/stats", as it's called from here.
  calls: string[];
  // "links.list", a call through a typed client (tRPC and the like).
  asks: string[];
  // It makes a router, or joins some up.
  router: boolean;
  // A router's own list of what answers what: key, then the name it was imported as.
  answers: [string, string][];
}

export const IS_CODE = /\.(tsx?|jsx?|mjs|cjs|mts|cts)$/;
export const IS_TEST = /(^|\/)(__tests__|__mocks__|__fixtures__|tests?|e2e|playwright|cypress|fixtures)\/|\.(test|spec|stories|e2e)\.[a-z]+$|[._](servertest|clienttest)\./;

const FROM = /(?:^|[\n;])\s*(import|export)\s+(type\s+)?([^;"'`]*?)\s*from\s*["']([^"'\n]+)["']/g;
const BARE = /(?:^|[\n;])\s*import\s*["']([^"'\n]+)["']/g;
const LATER = /(?:\bimport|\brequire)\(\s*["'`]([^"'`\n$]+)["'`]/g;
const GIVES = /(?:^|\n)\s*export\s+(?:declare\s+)?(?:default\s+)?(?:async\s+)?(?:abstract\s+)?(?:const\s+enum|const|let|var|function\*?|class|enum|type|interface)\s+([A-Za-z_$][\w$]*)/g;
const LISTS = /(?:^|\n)\s*export\s*(?:type\s*)?\{([^}]*)\}(?!\s*from)/g;
const CALLS = /["'`](?:\$\{[^}]*\}|https?:\/\/[^/"'`\s$]+)?(\/api\/(?:\$\{[^}]*\}|[^"'`\s?#$\\])*)/g;
const ASKS = /\b(?:trpc|api|utils|trpcUtils|apiUtils|orpc|trpcClient|apiClient|caller)(?:\.(?:useUtils|useContext)\(\))?\.([a-zA-Z_]\w*)(?:\.([a-zA-Z_]\w*))?/g;
const ROUTER = /\b(?:router|createTRPCRouter|createRouter|createTRPCRouter|mergeRouters)\s*\(/;
const PAIR = /(?:^|[,{\n])\s*([A-Za-z_]\w*)\s*(?::\s*([A-Za-z_]\w*))?\s*(?=,|\}|\n)/g;

// "{ a, type B, c as d }" as what the other file calls each, beside what this one does.
const namesIn = (list: string): [string, string][] =>
  list
    .replace(/[{}]/g, " ")
    .split(",")
    .map((n) => n.trim())
    .filter((n) => n && !/^type\s/.test(n))
    .map((n) => {
      const [was = "", now] = n.split(/\s+as\s+/);
      return [was.trim(), (now ?? was).trim()];
    });

export const readCode = (text: string): CodeFacts => {
  const takes: Taken[] = [];
  const passes: CodeFacts["passes"] = [];
  const gives = new Set<string>();
  const known = new Map<string, string>();
  for (const [, verb, type, what = "", from = ""] of text.matchAll(FROM)) {
    // A type is gone by the time it runs: changing one moves nobody's page.
    if (type) continue;
    if (verb === "export") {
      passes.push({ from, names: what.trim().startsWith("*") ? null : new Map(namesIn(what).map(([was, now]) => [now, was])) });
      continue;
    }
    const inside = /\{([^}]*)\}/.exec(what)?.[1];
    const outside = what.replace(/\{[^}]*\}/, "").replace(/,/g, " ").trim();
    const named = inside === undefined ? [] : namesIn(inside);
    if (inside !== undefined && !named.length && !outside) continue;
    for (const [was, now] of named) known.set(now, was);
    if (outside) known.set(outside.replace(/^\*\s+as\s+/, ""), "default");
    takes.push({ from, names: outside.startsWith("*") ? null : [...named.map(([was]) => was), ...(outside ? ["default"] : [])] });
  }
  for (const [, from = ""] of text.matchAll(BARE)) takes.push({ from, names: null });
  for (const [, from = ""] of text.matchAll(LATER)) takes.push({ from, names: null });
  for (const [, name = ""] of text.matchAll(GIVES)) gives.add(name);
  for (const [, list = ""] of text.matchAll(LISTS)) for (const [, now] of namesIn(list)) gives.add(now);
  if (/\bexport\s+default\b/.test(text)) gives.add("default");
  const answers: [string, string][] = [];
  if (ROUTER.test(text)) for (const [, key = "", as] of text.slice(text.search(ROUTER)).matchAll(PAIR)) if (known.has(as ?? key)) answers.push([key, as ?? key]);
  return {
    takes,
    passes,
    gives,
    onlyPasses: passes.length > 0 && gives.size === 0,
    calls: [...new Set([...text.matchAll(CALLS)].map((m) => (m[1] ?? "").replace(/\$\{[^}]*\}/g, "*").replace(/\/+$/, "")))],
    asks: [...new Set([...text.matchAll(ASKS)].map((m) => (m[2] ? `${m[1] ?? ""}.${m[2]}` : (m[1] ?? ""))))],
    router: ROUTER.test(text),
    answers,
  };
};
