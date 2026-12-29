// What the product is and could become, in the .tract file (src/core/becoming.ts, docs/adr/0032): the one
// place it's changed. Agents write the areas, dives, ideas and versions; git is the undo. The mission and the line
// steer every agent, so they change only when the person accepts the proposal that carries them (src/truth/index.ts).

import { z } from "zod";
import { NOTHING_YET, onlyMore, type Becoming, type Dive, type Fate, type IdeaDoes, type LineChange, type MissionChange } from "../core/becoming.ts";
import { localDay } from "../core/dates.ts";
import { peopleData, peopleFindingLine } from "../core/peopledata.ts";
import { foldAccents, slugify } from "../core/text.ts";
import { GtmError } from "../shared/errors.ts";
import { readDoc, updateDoc, type Cofork } from "./files.ts";

export const LineIn = z.object({
  today: z.string().trim().min(10).max(240),
  becomes: z.string().trim().min(10).max(240),
  learned: z.string().trim().min(3).max(400).optional(),
});

export const MissionIn = z.object({ says: z.string().trim().min(5).max(300), learned: z.string().trim().min(3).max(400).optional() });

export interface ProductChange {
  areas?: { id: string; name?: string; today?: string; becomes?: string; fate?: Fate; into?: string }[];
  // Areas that aren't part of the product after all.
  drop?: string[];
  dive?: { area: string; signals?: number[] } & Pick<Dive, "really" | "fullest" | "changes" | "breaks">;
  ideas?: { id?: string; says?: string; area?: string; does?: IdeaDoes; why?: string; reopen?: string; is?: "open" | "turned-down" }[];
}

export const AREAS_MAX = 9;
const LINES_KEPT = 8;
const need: (ok: unknown, message: string, code?: string) => asserts ok = (ok, message, code = "invalid") => {
  if (!ok) throw new GtmError(message, 422, code);
};
const noPeople = (d: Cofork, words: unknown): void => {
  const person = peopleData(words, { names: [d.product, d.name], domains: [] })[0];
  need(!person, `Nobody's name, handle or address goes here: write the role (“a café owner”). ${person ? peopleFindingLine(person) : ""}`, "people_in_file");
};
const mine = (d: Cofork): Becoming => (d.becoming ??= structuredClone(NOTHING_YET));
const freeId = (says: string, taken: { id: string }[]): string => {
  const base = slugify(foldAccents(says.split(/\s+/).slice(0, 5).join(" ")), 40).replace(/-$/, "") || "idea";
  let id = base;
  for (let n = 2; taken.some((x) => x.id === id); n++) id = `${base}-${n}`;
  return id;
};

export const becomingIn = (file: string): Becoming => readDoc(file).becoming ?? NOTHING_YET;

// Checked when it's proposed and again when it's accepted.
export const checkLine = (file: string, to: LineChange): void => {
  const d = readDoc(file);
  noPeople(d, to);
  const was = d.becoming?.line;
  need(!was || to.learned, "There's an agreed line already: say what was learned since that changes it (learned).");
  need(was?.today !== to.today || was.becomes !== to.becomes, "That's the agreed line, word for word.", "same_line");
};
export const setLine = (file: string, to: LineChange, by: string): void =>
  void updateDoc(file, (d) => {
    const b = mine(d);
    if (b.line) b.lines = [...(b.lines ?? []), { ...b.line, learned: to.learned ?? "" }].slice(-LINES_KEPT);
    b.line = { today: to.today, becomes: to.becomes, on: localDay(), by };
  });
export const checkMission = (file: string, to: MissionChange): void => {
  const d = readDoc(file);
  noPeople(d, to);
  const was = d.becoming?.mission;
  need(!was || to.learned, "There's a mission already: say why the person is changing it (learned).");
  need(was?.says !== to.says, "That's the mission, word for word.", "same_mission");
};
export const setMission = (file: string, to: MissionChange, by: string): void =>
  void updateDoc(file, (d) => {
    const b = mine(d);
    if (b.mission) b.missions = [...(b.missions ?? []), { ...b.mission, learned: to.learned ?? "" }].slice(-LINES_KEPT);
    b.mission = { says: to.says, on: localDay(), by };
  });
// A line the person said no to is kept, so no agent brings it back as new.
export const turnDownLine = (file: string, to: LineChange, by: string): void =>
  void updateDoc(file, (d) => {
    const b = mine(d);
    const no = { does: "changes", why: "Turned down as the line; no reason given.", is: "turned-down", on: localDay(), by } as const;
    // It may already be here as an open idea.
    const was = b.ideas.find((i) => i.says.toLowerCase() === to.becomes.toLowerCase());
    if (!was) b.ideas.push({ id: freeId(to.becomes, b.ideas), says: to.becomes, ...no });
    else if (was.is !== "turned-down") Object.assign(was, no);
  });

export const setVersion = (file: string, branch: string, is: string, by: string): void =>
  void updateDoc(file, (d) => {
    const b = mine(d);
    b.versions = [...b.versions.filter((v) => v.id !== branch), { id: branch, is: is.trim(), on: localDay(), by }];
  });
export const checkVersion = (file: string, is: string): void => noPeople(readDoc(file), is);

// `evidence`: a find's evidence hash, or null when it isn't this product's.
export const changeProduct = async (file: string, c: ProductChange, by: string, evidence: (signal: number) => Promise<string | null>): Promise<void> => {
  // Looked up before the file is read, so nothing is awaited inside the write.
  const ev = await Promise.all((c.dive?.signals ?? []).map(async (id) => {
    const hash = await evidence(id);
    need(hash, `No find ${id} on this product. get_signals lists them.`, "unknown_signal");
    return hash.slice(0, 12);
  }));
  updateDoc(file, (d) => {
    noPeople(d, c);
    const b = mine(d);
    const first = b.areas.length === 0;
    const on = localDay();
    const known = () => b.areas.map((a) => a.id).join(", ") || "none yet";
    for (const id of c.drop ?? []) {
      need(b.areas.some((a) => a.id === id), `No area “${id}” to drop. Areas: ${known()}.`, "unknown_area");
      b.areas = b.areas.filter((a) => a.id !== id);
    }
    for (const a of c.areas ?? []) {
      const was = b.areas.find((x) => x.id === a.id);
      const name = a.name ?? was?.name;
      const today = a.today ?? was?.today;
      const becomes = a.becomes ?? was?.becomes;
      const fate = a.fate ?? was?.fate;
      const into = fate === "merges" ? (a.into ?? was?.into) : undefined;
      need(name && today && becomes && fate, `Area “${a.id}” is new: give its name, today, becomes and fate.`);
      const whole = { id: a.id, name, today, becomes, fate, ...(into ? { into } : {}), ...(was?.dive ? { dive: was.dive } : {}) };
      if (was) b.areas[b.areas.indexOf(was)] = whole;
      else b.areas.push(whole);
    }
    need(b.areas.length <= AREAS_MAX, `That makes ${b.areas.length} areas; the most is ${AREAS_MAX}. Merge the ones a user wouldn't tell apart.`);
    const more = first ? onlyMore(b.areas) : null;
    need(!more, more ?? "", "only_more");
    // Checked once all of them are in, so an area can join one sent beside it.
    for (const a of b.areas) if (a.fate === "merges") need(a.into && a.into !== a.id && b.areas.some((x) => x.id === a.into), `“${a.name}” joins another area: say which (into). Areas: ${known()}.`, "unknown_area");
    if (c.dive) {
      const { area, really, fullest, changes, breaks } = c.dive;
      const at = b.areas.find((a) => a.id === area);
      need(at, `No area “${area}” to look into. Areas: ${known()}. Send it in areas first, or in the same call.`, "unknown_area");
      at.dive = { really, fullest, changes, breaks, ...(ev.length ? { ev } : {}), on, by };
    }
    for (const i of c.ideas ?? []) {
      need(!i.area || b.areas.some((a) => a.id === i.area), `No area “${i.area}”. Areas: ${known()}.`, "unknown_area");
      const was = i.id ? b.ideas.find((x) => x.id === i.id) : b.ideas.find((x) => i.says && x.says.toLowerCase() === i.says.trim().toLowerCase());
      need(was || !i.id, `No idea “${i.id}”. Ideas: ${b.ideas.map((x) => x.id).join(", ") || "none yet"}. Leave id out for a new one.`, "unknown_idea");
      if (was?.is === "turned-down" && i.is !== "turned-down") need(i.is === "open" && i.why && i.why !== was.why, `“${was.says}” was turned down on ${was.on}: ${was.why} To bring it back, pass is: "open" and say in why what changed.`, "turned_down");
      if (was && i.is === "turned-down" && was.is !== "turned-down") need(i.why, "Say why it was turned down (why), in the person's words when they gave a reason.");
      const says = i.says?.trim() ?? was?.says;
      const why = i.why?.trim() ?? was?.why;
      const does = i.does ?? was?.does;
      need(says && why && does, "A new idea needs says, does and why.");
      const is = i.is ?? was?.is ?? "open";
      const area = i.area ?? was?.area;
      const reopen = is === "turned-down" ? (i.reopen ?? was?.reopen) : undefined;
      const idea = { id: was?.id ?? freeId(says, b.ideas), says, ...(area ? { area } : {}), does, why, ...(reopen ? { reopen } : {}), is, on, by };
      if (was) b.ideas[b.ideas.indexOf(was)] = idea;
      else b.ideas.push(idea);
    }
    // An area that went leaves its ideas behind, on no area.
    for (const i of b.ideas) if (i.area && !b.areas.some((a) => a.id === i.area)) delete i.area;
  });
};
