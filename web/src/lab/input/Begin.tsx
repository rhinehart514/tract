// Starting a business from the input: an address, a repository or a sentence, and its system appears.
// A repository is read by Claude where there is one; a site is read in; a sentence sets agents looking.

import { beginWith } from "@/flow/begun";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { CATCH_UP_ASKED, catchUpAsk } from "@core/asks.ts";
import { api, type Repo } from "@/lib/api";
import { HOSTED } from "@/lib/hosted";
import { keys } from "@/lib/queries";
import { sayMine } from "@/lib/protocol";
import { tildeDir } from "@/lib/utils";
import { hashOf } from "@/now/where";
import { note } from "../shell/ctx";
import type { Begin } from "./starting.ts";

const startedIn = (says: string) => / is started: ([^\s]+?)\.(\s|$)/.exec(says)?.[1] ?? null;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const goTo = (space: string) => window.location.assign(hashOf(space));

export const startFromWords = async (name: string, goal: string): Promise<string> => {
  const r = await sayMine({ space: "~", act: "start", input: { name, ...(goal ? { goal: goal.slice(0, 1000) } : {}) } });
  const id = r.was === "done" ? startedIn(r.says) : null;
  if (!id) throw new Error(r.was === "refused" ? r.says : "It wasn't started. Try again.");
  return id;
};

export const startBusiness = async (b: Begin, name: string, say: (s: string) => void, selling: boolean): Promise<void> => {
  if (b.kind === "words") {
    const id = await startFromWords(name, b.words);
    beginWith(id, b.words);
    return goTo(id);
  }
  if (b.kind === "site") {
    say(`Starting ${name}`);
    const id = await startFromWords(name, "");
    say(`Reading ${b.url.replace(/^https?:\/\//, "")}`);
    const r = await sayMine({ space: id, act: "import", on: id, input: { url: b.url, name: `${name}'s site` } }).catch(() => null);
    note(r && r.was === "done" ? "Its site is read in. Nothing about it is counted yet." : `${name} is started. Its site couldn't be read.`, !(r && r.was === "done"));
    return goTo(id);
  }
  return startFolder(b.dir, say, selling);
};

// Already selling it: once it exists, one ask for Claude to read what's out there is filed.
export const startFolder = async (dir: string, say: (s: string) => void, selling: boolean, repo?: Repo): Promise<void> => {
  if (repo?.product) return goTo(repo.product);
  const opened = async (product: string) => {
    if (selling) await api.request(product, [], catchUpAsk(), CATCH_UP_ASKED).catch(() => undefined);
    goTo(product);
  };
  if (repo?.tract) return opened((await api.register(dir)).product);
  say("Reading the repo");
  let at;
  try {
    at = await api.start(dir);
  } catch (e) {
    if ((e as { code?: string }).code !== "no_runner") throw e;
    const made = await api.startBlank(dir);
    note("Claude Code isn't on this computer, so it starts blank.");
    return opened(made.product);
  }
  const from = at.run?.dir ?? dir;
  while (at.run?.status === "running") {
    say(`${at.run.step}. A minute or two.`);
    await sleep(2000);
    at = await api.startState(from);
  }
  if (!at.product) throw new Error(at.run?.error || "Claude finished without starting it.");
  return opened(at.product);
};

export function BeginPanel({ begin, businesses, busy, progress, name, onName, onStart, onRepo, selling, onSelling }: { selling: boolean; onSelling: (yes: boolean) => void; begin: Begin; businesses: { space: string; name: string }[]; busy: boolean; progress: string; name: string; onName: (n: string) => void; onStart: () => void; onRepo: (r: Repo) => void }) {
  const repos = useQuery({ queryKey: keys.repos, queryFn: api.repos, enabled: !HOSTED && begin.kind === "words" });
  const [all, setAll] = useState(false);
  const had = businesses.find((b) => b.name.toLowerCase() === name.trim().toLowerCase());
  const words = begin.kind === "words" ? begin.words : "";
  const fits = (repos.data ?? []).filter((r) => !r.product && (!words || r.name.toLowerCase().includes(words.toLowerCase())));
  const key = "rounded-item bg-muted px-1.5 py-0.5 font-sans text-xs text-muted-foreground";
  const does =
    begin.kind === "site"
      ? "Reads the site and draws how it would make money. Everything nobody counts shows as not known."
      : begin.kind === "folder"
        ? "Claude reads the code and draws how it works. Nothing is confirmed until you check it."
        : words
          ? "Draws it, and sends agents looking for ways to do it, inside today's budget. Nothing goes out."
          : "Type its web address, its folder, or what you want it to be.";
  return (
    <div className="max-h-[55vh] space-y-2 overflow-y-auto px-4 py-3 text-sm" onMouseDown={(e) => (e.target as HTMLElement).tagName !== "INPUT" && e.preventDefault()}>
      <p className="text-base font-medium">{had ? `You already have ${had.name}` : "A new business"}</p>
      <p className="text-muted-foreground">{progress || does}</p>
      {had ? (
        <a href={hashOf(had.space)} className="inline-block underline underline-offset-4">Open it</a>
      ) : (
        (begin.kind !== "words" || words) && (
          <p className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-muted-foreground">
              called
              <input value={name} onChange={(e) => onName(e.target.value)} maxLength={60} className="w-44 rounded-tile bg-surface px-2.5 py-1.5 text-foreground ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-ring/60" />
            </label>
            <button type="button" disabled={busy || !name.trim()} onClick={onStart} className="rounded-full bg-primary px-4 py-1.5 text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:opacity-40">{busy ? "Starting" : "Start it"}</button>
            <kbd className={key}>Enter</kbd>
          </p>
        )
      )}
      {!HOSTED && !had && (begin.kind === "folder" || (begin.kind === "words" && fits.length > 0)) && (
        <label className="flex items-center gap-2 text-muted-foreground pointer-coarse:py-2">
          <input type="checkbox" checked={selling} onChange={(e) => onSelling(e.target.checked)} />
          Already selling it: ask Claude to read what's out there
        </label>
      )}
      {begin.kind === "words" && fits.length > 0 && (
        <div>
          <p className="mt-1 text-muted-foreground">Or one of your repos</p>
          <ul>
            {fits.slice(0, all ? 30 : 4).map((r) => (
              <li key={r.dir}>
                <button type="button" disabled={busy} onClick={() => onRepo(r)} className="flex w-full items-baseline gap-3 rounded-item py-1 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-2.5">
                  <span className="truncate font-medium">{r.name}</span>
                  <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{tildeDir(r.dir)}</span>
                </button>
              </li>
            ))}
          </ul>
          {!all && fits.length > 4 && <button type="button" onClick={() => setAll(true)} className="text-muted-foreground underline underline-offset-4">{fits.length - 4} more</button>}
        </div>
      )}
    </div>
  );
}
