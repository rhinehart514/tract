// What's on this computer that isn't a business here yet, through the protocol (docs/adr/0062). Only whoever
// may read everything sees it: it names folders. Nothing is written, moved or sent by looking.

import { z } from "zod";
import { agoWords, businessesIn, historyWords, isLikely, isNew, SIGN_WORD, signWords, SORT_WORD, type Found } from "../core/found.ts";
import { localDay } from "../core/dates.ts";
import { addressOf } from "../protocol/client.ts";
import { GtmError } from "../shared/errors.ts";
import { slugOf } from "../truth/start.ts";
import type { Act } from "./acts.ts";
import type { Ctx, Draft, Kind } from "./kinds.ts";

const LeaveIn = z.strictObject({ id: z.string().regex(/^[a-z0-9-]{1,80}$/, "the project's id, as it's listed").describe("Which project, by its id"), back: z.literal(true).optional().describe("Show it again") });

const leftOut = async (c: Pick<Ctx, "said">): Promise<Set<string>> => {
  const wants = await c.said.wants("~", ["leave-out"]);
  const settled = await c.said.settledBy(wants.map((k) => k.seq));
  const out = new Set<string>();
  for (const { k } of wants.flatMap((k) => ((s) => (s?.yes && s.state === "done" ? [{ k, order: s.order }] : []))(settled.get(k.seq))).sort((a, b) => a.order - b.order)) {
    const i = k.s.is === "want" ? LeaveIn.safeParse(k.s.input) : null;
    if (!i?.success) continue;
    if (i.data.back) out.delete(i.data.id);
    else out.add(i.data.id);
  }
  return out;
};
export const projectsHere = async (c: Pick<Ctx, "gtm">, today: string): Promise<Found[]> => businessesIn(await c.gtm.projects.all(), (await c.gtm.truth.list()).map((p) => p.dir), today);
// What bringing one in is asked for with: its site only when the address was written down.
export const bringing = (f: Found): { from: string; name: string; site?: string } => {
  const live = f.signs.find((s) => s.is === "live" && !s.setUp);
  return { from: f.dir, name: f.name.slice(0, 60), ...(live ? { site: `https://${live.what}` } : {}) };
};

const foundThing = async (f: Found, out: Set<string>, today: string): Promise<Draft> => {
  const { canDo, actOf } = await import("./acts.ts");
  const input = bringing(f);
  const left = out.has(f.id);
  return {
    at: addressOf("~", "found", f.id), kind: "found", name: f.name, says: f.missing.says, day: f.day,
    state: left ? { id: "left-out", label: "Left out", tone: "quiet" } : isNew(f, today) ? { id: "new", label: "New", tone: "good" } : { id: "found", label: isLikely(f, today) ? "Could be a business" : "Found", tone: "quiet" },
    more: [
      `${SORT_WORD[f.sort]} in ${f.dir}${f.also.length ? `, with ${f.also.join(" and ")}` : ""}.`,
      ...(f.promise ? [`It says: ${f.promise} (${f.promiseFrom})`] : []),
      ...(f.who ? [`Looks like it's for: ${f.who}.`] : []),
      ...f.signs.map((s) => `${SIGN_WORD[s.is]}: ${signWords(s)} (${s.from})`),
      ...(f.history ? [`${historyWords(f.history)}, the last ${agoWords(f.day, today)}.${f.history.theirs ? " All of it by other people." : ""}`] : []),
      `Next: ${f.missing.next}.`,
      `To bring it in, want "bring-in" in "~" with ${JSON.stringify(input)}.`,
    ],
    data: { found: f, input, space: slugOf(f.name), shows: actOf("bring-in")?.shows(input, { name: "", is: "person" }, []) ?? "", likely: isLikely(f, today) && !left },
    can: [canDo("bring-in"), canDo("leave-out")],
  };
};
export const FOUND: Kind = {
  id: "found",
  one: "Project on this computer",
  many: "Projects on this computer",
  says: "Folders here that could be a business and aren't one yet, the likeliest first: what's already there to sell each, which file says so, and the one thing between it and money. Read from a few named files. No chat, secret or account is opened.",
  asked: true,
  list: () => Promise.resolve([]),
  async top(c) {
    if (c.from.reads !== null) return [];
    const today = localDay();
    const [all, out] = await Promise.all([projectsHere(c, today), leftOut(c)]);
    return Promise.all(all.map((f) => foundThing(f, out, today)));
  },
};

export const FOUND_ACTS: Record<string, Act> = {
  "leave-out": {
    label: "Not a business",
    input: LeaveIn,
    where: '"~"',
    ahead: false,
    then: "It isn't suggested again. Nothing in its folder changes.",
    undo: "Show it again.",
    shows: (i) => ((x) => (x.back ? `Show ${x.id} again.` : `Leave ${x.id} out: it isn't suggested as a business again.`))(LeaveIn.parse(i)),
    async check(i, d) {
      const { id } = LeaveIn.parse(i);
      if (!(await projectsHere(d, localDay())).some((f) => f.id === id)) throw new GtmError(`There's no project called ${id} here. Look at kind "found".`, 404, "not_found");
    },
    run: (i) => Promise.resolve(LeaveIn.parse(i).back ? "It's shown again." : "Left out. It won't be suggested again."),
  },
};
