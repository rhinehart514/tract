// Putting a page on the person's own hosting account, with the program they already signed in to, and
// opening it afterwards from outside like anyone would (docs/adr/0046). Only ever after a person's yes.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { carries, fromTract, HOSTS, type Found, type Host } from "../core/live.ts";
import { GtmError } from "../shared/errors.ts";
import { onPath, runProgram, visit } from "./capabilities.ts";

export interface Hosting {
  has(program: string): string | null;
  run(o: { program: string; args: string[]; cwd: string; ms: number }): Promise<{ ok: boolean; text: string }>;
  // The page's own words as they came, or the number it answered with.
  open(url: string): Promise<{ status: number; text: string }>;
  wait(ms: number): Promise<void>;
}
export const realHosting: Hosting = {
  has: onPath,
  run: (o) => runProgram({ ...o, env: {} }),
  open: (url) => visit(new URL(url)),
  wait: (ms) => new Promise((r) => setTimeout(r, ms)),
};

const MINUTES = 3 * 60_000;
const no = (says: string) => new GtmError(says, 422, "failed");
const taken = (name: string, label: string) => new GtmError(`There's already something called ${name} on your ${label} account, and Cofork didn't put it there. Use another name.`, 409, "taken");
const urlsIn = (text: string, host: RegExp): string[] => [...new Set([...text.matchAll(/https:\/\/[a-z0-9.-]+/gi)].map((m) => m[0].toLowerCase()).filter((u) => host.test(new URL(u).hostname)))].sort((a, b) => a.length - b.length);

// The first list or thing in what a program printed, whatever it said around it.
const jsonIn = (text: string, open: "[" | "{", close: "]" | "}"): unknown => {
  try {
    return JSON.parse(text.slice(text.indexOf(open), text.lastIndexOf(close) + 1));
  } catch {
    return null;
  }
};

// Where it may now be, likeliest first; none when there was nothing there to take down. `whose`: what the
// host calls the place Cofork made by this name before. Only that very one is written to again: signed in to
// another account, or with something new there by the same name, this stops. `made` is told what the place is
// called and where it should be before any page goes in, so a try that stops halfway can be told from a stranger's.
export interface Put {
  host: Host;
  name: string;
  html: string;
  whose: string;
  url: string;
  down?: true;
  made: (whose: string, url: string) => Promise<void>;
}
export const putLive = async (o: Put, h: Hosting): Promise<string[]> => {
  const { label, program: name, get } = HOSTS[o.host];
  const program = h.has(name);
  if (!program) throw new GtmError(`${label}'s program isn't on this computer. ${get}`, 422, "not_found");
  const dir = mkdtempSync(join(tmpdir(), "tract-live-"));
  const site = join(dir, "site");
  mkdirSync(site);
  writeFileSync(join(site, "index.html"), o.html);
  const run = (args: string[]) => h.run({ program, args, cwd: site, ms: MINUTES });
  const said = (r: { text: string }) => no(`${label} said no:\n${r.text.trim().slice(-600)}`);
  const must = async (args: string[]): Promise<string> => {
    const r = await run(args);
    if (!r.ok) throw said(r);
    return r.text;
  };
  const json = (value: unknown): string => {
    const file = join(dir, "input.json");
    writeFileSync(file, JSON.stringify(value));
    return file;
  };
  // What's at the address it had, before anything is written there or made again.
  const now = () => (o.url ? h.open(`${o.url}?v=${Date.now().toString(36)}`).catch(() => null) : Promise.resolve(null));
  // `there`: what the host calls what it has by this name, or null when it has nothing. True to go on.
  const mayWrite = async (there: string | null): Promise<boolean> => {
    if (there !== null && there !== o.whose) throw taken(o.name, label);
    const got = await now();
    if (there !== null) {
      if (got?.status === 200 && !fromTract(got.text)) throw new GtmError(`Something else is at ${o.url} now, and Cofork won't write over it.`, 409, "taken");
      return true;
    }
    if (got?.status === 200 && fromTract(got.text)) throw new GtmError(`It's still up at ${o.url}, but not on the ${label} account this computer is signed in to. Sign in to the one that has it, then try again.`, 409, "taken");
    return !o.down;
  };
  try {
    switch (o.host) {
      case "github": {
        const who = (await must(["api", "user", "-q", ".login"])).trim();
        const repo = `repos/${who}/${o.name}`;
        // GitHub sends an old name on to the repo's new one, but a repo's number is its own for good.
        const got = await run(["api", repo, "-q", ".id"]);
        if (!got.ok && !/404/.test(got.text)) throw said(got);
        const there = got.ok ? got.text.trim() : null;
        if (!(await mayWrite(there))) return [];
        const guess = `https://${who.toLowerCase()}.github.io/${o.name}/`;
        const id = there ?? (await must(["api", "-X", "POST", "user/repos", "--input", json({ name: o.name, private: false, has_issues: false, has_wiki: false, description: "A page put here by Cofork" }), "-q", ".id"])).trim();
        await o.made(id, o.url || guess);
        const had = await run(["api", `${repo}/contents/index.html`, "-q", ".sha"]);
        await must(["api", "-X", "PUT", `${repo}/contents/index.html`, "--input", json({ message: o.down ? "Take the page down" : "Put the page up", content: Buffer.from(o.html).toString("base64"), ...(had.ok ? { sha: had.text.trim() } : {}) })]);
        const branch = (await must(["api", repo, "-q", ".default_branch"])).trim();
        const pages = await run(["api", `${repo}/pages`, "-q", ".html_url"]);
        const url = pages.ok ? pages.text.trim() : (await must(["api", "-X", "POST", `${repo}/pages`, "--input", json({ source: { branch, path: "/" } }), "-q", ".html_url"])).trim();
        return [/^https?:\/\//.test(url) ? url.replace(/^http:/, "https:") : guess];
      }
      case "cloudflare": {
        // A project has no number of its own there, so it's known by its name and the accounts signed in to.
        const accounts = [...new Set((await must(["whoami"])).match(/\b[0-9a-f]{32}\b/g) ?? [])].sort().join("+");
        if (!accounts) throw no(`${label}'s program isn't signed in. Run: wrangler login`);
        const listed = await must(["pages", "project", "list", "--json"]);
        const all = jsonIn(listed, "[", "]");
        if (!Array.isArray(all)) throw no(`${label}'s program didn't say what's on the account. A newer one does: npm i -g wrangler`);
        const id = `${accounts}/${o.name}`;
        if (!(await mayWrite(all.some((p) => (p as { "Project Name"?: unknown })["Project Name"] === o.name) ? id : null))) return [];
        const there = all.some((p) => (p as { "Project Name"?: unknown })["Project Name"] === o.name);
        const made = there ? "" : await must(["pages", "project", "create", o.name, "--production-branch", "main"]);
        await o.made(id, urlsIn(made, /\.pages\.dev$/)[0] ?? (o.url || `https://${o.name}.pages.dev`));
        const out = await must(["pages", "deploy", ".", "--project-name", o.name, "--branch", "main", "--commit-dirty=true"]);
        // Each version has an address of its own in front of the project's.
        return urlsIn(`${made}\n${out}`, /\.pages\.dev$/).flatMap((u) => ((p) => (p.length > 3 ? [`https://${p.slice(1).join(".")}`, u] : [u]))(new URL(u).hostname.split("."))).filter((u, i, us) => us.indexOf(u) === i).sort((a, b) => a.length - b.length);
      }
      case "vercel": {
        const idOf = async (): Promise<string | null> => {
          const r = await run(["project", "inspect", o.name]);
          if (!r.ok && !/not found|no project|no such project|doesn.t exist|does not exist|404/i.test(r.text)) throw said(r);
          if (!r.ok) return null;
          const id = /\bprj_\w+/.exec(r.text)?.[0];
          if (!id) throw no(`${label}'s program didn't say which project that is. A newer one does: npm i -g vercel`);
          return id;
        };
        const there = await idOf();
        if (!(await mayWrite(there))) return [];
        if (there === null) await must(["project", "add", o.name]);
        await o.made(there ?? (await idOf()) ?? "", o.url || `https://${o.name}.vercel.app`);
        return urlsIn(await must(["deploy", "--prod", "--yes", "--project", o.name]), /\.vercel\.app$/).flatMap((u, i) => (i ? [u] : [`https://${o.name}.vercel.app`, u]));
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const MOST_LINKS = 40;
// Opened from outside, as anyone would. The mark is what tells it's this page, whatever else answers there.
export const openLive = async (url: string, o: { mark: string; before?: string; links: string[] }, h: Hosting): Promise<Found> => {
  let got: { status: number; text: string };
  try {
    // Past anything still holding the version before.
    got = await h.open(`${url}${url.includes("?") ? "&" : "?"}v=${o.mark}`);
  } catch (e) {
    return { is: "missing", why: (e as Error).message, silent: true };
  }
  if (got.status === 404 || got.status === 410) return { is: "gone", why: `it answered ${got.status}.` };
  if (got.status !== 200) return { is: "missing", why: got.status === 401 || got.status === 403 ? `it answered ${got.status}, so only somebody signed in can see it.` : `it answered ${got.status}.` };
  if (!carries(got.text, o.mark)) return { is: carries(got.text, o.before ?? "") ? "before" : "changed" };
  const some = o.links.slice(0, MOST_LINKS);
  const opens = await Promise.all(some.map(async (u) => {
    // Plenty of sites turn programs away: only one that says it isn't there is a broken link.
    const s = await h.open(u).then((r) => r.status, () => 0);
    return s === 0 || s === 404 || s === 410 || s >= 500 ? u : null;
  }));
  return { is: "up", broken: opens.filter((u): u is string => u !== null), tried: some.length };
};
// Nothing opens from here, not even the host's own front page: that says nothing about the page.
export const offline = async (host: Host, h: Hosting): Promise<boolean> => h.open(HOSTS[host].home).then(() => false, () => true);
// Hosts take a moment, so it's looked for until it's there or this long has gone by.
export const awaitLive = async (urls: string[], o: { mark: string; before?: string; links: string[] }, h: Hosting, tries = 20): Promise<{ url: string; found: Found }> => {
  let last: { url: string; found: Found } = { url: urls[0] ?? "", found: { is: "missing", why: "the host didn't say where it is." } };
  for (let i = 0; i < tries && urls.length; i++) {
    if (i) await h.wait(3000);
    for (const url of urls) {
      const found = await openLive(url, o, h);
      if (found.is === "up") return { url, found };
      if (url === urls[0]) last = { url, found };
    }
  }
  return last;
};
