// Which pages of a site a source file makes: a commit's files read as the paths it touched, so what
// it did can be looked for there. A file many pages share (a layout, a component) says nothing about
// where, and gives none: better no answer than the wrong pages.

const SERVED = /\.(php|html?|md|mdx|txt|xml)$/;
const HIDDEN = /(^|\/)(tests?|docs?|vendor|node_modules|includes?|lib|scripts?|cron|founder|gtm|classes|\.[^/]+)\//i;

// Notes for whoever works on the code, which nobody visits: SECURITY.md, Contributing.md, a setup guide.
const NOTES = /^(security|contribut(ing|ors)|code[_-]of[_-]conduct|governance|maintainers|support|history|releas(e|es|ing)|roadmap|todo|notice|install(ation|ing)?|set-?up|getting[_-]started|self[_-]?host(ing|ed)?|deploy(ment|ing)?|develop(ment|ing)?|docker|architecture|migrat(ion|ing)|upgrad(e|ing)|testing|troubleshooting)([_.-][\w-]+)*\.(mdx?|txt)$/i;
// At the top of a project, or of an app or package in it, rather than among a site's own pages.
const TOP = /^((apps|packages|services)\/[^/]+\/)?[^/]+$/;

const clean = (p: string): string => {
  const path = `/${p}`.replace(/\/{2,}/g, "/");
  return path.length > 1 ? path.replace(/\/$/, "") : path;
};

const nextApp = (file: string): string | null => {
  const m = /(?:^|\/)app\/(.*)$/.exec(file);
  if (!m?.[1]) return null;
  const parts = m[1].split("/");
  const name = parts.pop() ?? "";
  const page = /^(page|route)\.(tsx?|jsx?|mdx?)$/.test(name);
  // A file beside a page belongs to it, unless the folder is private or shared.
  if (!page && !/\.(tsx?|jsx?)$/.test(name)) return null;
  if (!page && /^(layout|template|error|loading|not-found|global|robots|sitemap|manifest|middleware)/.test(name)) return null;
  if (parts.some((p) => p.startsWith("_") || p === "api" || p === "components")) return null;
  const path = parts.filter((p) => !/^\(.*\)$/.test(p) && !p.startsWith("@")).map((p) => (/^\[.*\]$/.test(p) ? "*" : p));
  if (!page && !path.length) return null;
  return clean(path.join("/"));
};

const nextPages = (file: string): string | null => {
  const m = /(?:^|\/)pages\/(.*)\.(tsx?|jsx?|mdx?|astro|vue|svelte)$/.exec(file);
  if (!m?.[1] || /^(api\/|_)/.test(m[1])) return null;
  return clean(m[1].split("/").map((p) => (/^\[.*\]$/.test(p) ? "*" : p)).join("/").replace(/(^|\/)index$/, ""));
};

const isNotes = (file: string): boolean => {
  const name = file.split("/").pop() ?? "";
  if (/^(README|AGENTS|CLAUDE|LICENSE|CHANGELOG)/i.test(name)) return true;
  if (/^[A-Z][A-Z0-9]*([_.-][A-Z0-9]+)*\.(mdx?|txt)$/.test(name)) return true;
  return TOP.test(file) && NOTES.test(name);
};

const served = (file: string): string | null => {
  if (!SERVED.test(file) || HIDDEN.test(file) || isNotes(file)) return null;
  const path = file.replace(/^(public|static|site|www|dist)\//, "");
  return clean(path.replace(/(^|\/)index\.(php|html?)$/, "$1"));
};

export const routeOf = (file: string): string | null => nextApp(file) ?? nextPages(file) ?? served(file);

// Code that isn't one page's own: what it reaches can't be read from its name.
export const isShared = (file: string): boolean => routeOf(file) === null && /\.(php|tsx?|jsx?|vue|svelte|astro|css|liquid|erb|py|rb)$/.test(file) && !/(^|\/)(tests?|e2e|scripts?|docs?)\/|\.(test|spec)\./.test(file);

// The paths a set of files touched. Ten or more pages in one folder read as the folder.
export const routesOf = (files: readonly string[]): string[] => {
  const all = [...new Set(files.map(routeOf).filter((r): r is string => r !== null))];
  const by = new Map<string, string[]>();
  for (const r of all) {
    const folder = r.slice(0, r.lastIndexOf("/") + 1);
    by.set(folder, [...(by.get(folder) ?? []), r]);
  }
  return [...by].flatMap(([folder, rs]) => (rs.length >= 10 && folder !== "/" ? [`${folder}*`] : rs));
};
