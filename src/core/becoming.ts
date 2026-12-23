// What the product is and what it could become (docs/adr/0032). One line for today and one for where it's
// going, its areas now and then, what each deep look found, the ideas kept and turned down, and which
// branches try a different version of the product. Over it all, the mission, when the person has said one. The
// person agrees the mission and the line; agents write the rest. Every agent starts from them, so what gets built and what gets sold are the same product.
//
// It holds thinking, never a list of what exists: agents read that fresh from the code.
//
// Pure: no Node imports (docs/adr/0017). No people in here (docs/adr/0011).

import { FROM_PEOPLE } from "./think.ts";
import { shortDay } from "./dates.ts";

// Where the person says the product is going, in their words. A branch or a line can fail without touching it.
export interface Mission {
  says: string;
  on: string;
  by: string;
}
export interface Line {
  // What the product does for someone today, honestly.
  today: string;
  // What it could turn into.
  becomes: string;
  on: string;
  // Who agreed it.
  by: string;
}
export interface PastLine extends Line {
  // Why the next line replaced it.
  learned: string;
}

// What happens to an area on the way from today's product to the one it's becoming.
export const FATES = ["stays", "grows", "merges", "splits", "fades", "new"] as const;
export type Fate = (typeof FATES)[number];
export const FATE_WORD: Record<Fate, string> = { stays: "stays", grows: "grows", merges: "joins another", splits: "splits", fades: "fades back", new: "new" };

// One area taken all the way down.
export interface Dive {
  // What it's really about, under its name.
  really: string;
  // What happens for a person when it's as good as it can be.
  fullest: string;
  // What it does to the other areas and the line.
  changes: string;
  // The strongest reason it could be wrong.
  breaks: string;
  // The start of the hash of each person's words it rests on; the words stay on this machine.
  ev?: string[];
  on: string;
  by: string;
}
export interface ProductArea {
  id: string;
  // A short noun a user would say: Jobs, Events, Profiles.
  name: string;
  today: string;
  becomes: string;
  fate: Fate;
  // The area it joins.
  into?: string;
  dive?: Dive;
}

export const IDEA_DOES = ["fits", "changes", "fights"] as const;
export type IdeaDoes = (typeof IDEA_DOES)[number];
export const IDEA_IS = ["open", "turned-down"] as const;
export interface Idea {
  id: string;
  says: string;
  area?: string;
  // What it does to the line: makes it truer, changes it, or pulls against it.
  does: IdeaDoes;
  why: string;
  // What would bring it back, once it's turned down.
  reopen?: string;
  is: (typeof IDEA_IS)[number];
  on: string;
  by: string;
}
// A branch that is a different version of the product, not the same one at another price. `id` is the branch's.
export interface ProductVersion {
  id: string;
  is: string;
  on: string;
  by: string;
}

export interface Becoming {
  mission?: Mission;
  missions?: (Mission & { learned: string })[];
  line?: Line;
  lines?: PastLine[];
  areas: ProductArea[];
  ideas: Idea[];
  versions: ProductVersion[];
}
export const NOTHING_YET: Becoming = { areas: [], ideas: [], versions: [] };

// A new line, waiting for the person's yes.
export interface LineChange {
  today: string;
  becomes: string;
  learned?: string;
}

export interface MissionChange {
  says: string;
  // Why it changed, when there was one.
  learned?: string;
}

// ---------------------------------------------------------------- reading it

export interface BecomingContext {
  main: string;
  branches: { id: string; name: string; status: string }[];
  waiting: LineChange | null;
  waitingMission: MissionChange | null;
  signals: { kind: string; createdAt: string; themes: string[] }[];
}
export interface BecomingRead {
  mission: Mission | null;
  waitingMission: MissionChange | null;
  missions: (Mission & { learned: string })[];
  line: Line | null;
  waiting: LineChange | null;
  lines: PastLine[];
  areas: ProductArea[];
  ideas: Idea[];
  versions: (ProductVersion & { branch: string; status: string })[];
  // Live branches that sell the product as it is: another buyer, promise or price.
  sameProduct: string[];
  // What people have said since the line was agreed.
  heard: { since: string; people: number; themes: { theme: string; n: number }[] } | null;
  next: string;
}

const THEMES_SHOWN = 5;
// People speaking since the line was agreed: a reason to look at it again. Themes and counts, no names.
const heardSince = (line: Line | undefined, signals: BecomingContext["signals"]): BecomingRead["heard"] => {
  if (!line) return null;
  const said = signals.filter((s) => FROM_PEOPLE.has(s.kind) && s.createdAt.slice(0, 10) > line.on);
  const n = new Map<string, number>();
  for (const t of said.flatMap((s) => s.themes)) n.set(t, (n.get(t) ?? 0) + 1);
  return { since: line.on, people: said.length, themes: [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, THEMES_SHOWN).map(([theme, k]) => ({ theme, n: k })) };
};

// Parts that only get bigger are today's product with more in it. Told in the method, and again after saving,
// agents still did it: so a first sorting like this is refused (src/truth/becoming.ts), and a later one is told.
const TURNS = new Set<Fate>(["new", "fades", "splits"]);
export const onlyMore = (areas: ProductArea[]): string | null =>
  areas.length >= 3 && !areas.some((a) => TURNS.has(a.fate))
    ? "Nothing here is new, fades or splits, so this reads as today's product with more in it. What could a person do that nobody can now, and what does that make pointless? Think of three futures that disagree about what the product is, take one, and work back from it: rewrite the line and the areas together."
    : null;

const nextOf = (b: Becoming, r: Pick<BecomingRead, "waiting" | "waitingMission" | "sameProduct" | "versions" | "heard">): string => {
  if (r.waitingMission) return "The mission waits for the person's yes in the app.";
  if (r.waiting) return "A new line waits for the person's yes in the app. Until then, work from the agreed one.";
  if (!b.line) return "No line yet. Say what the product is today and what it could turn into (propose_product, line).";
  if (!b.areas.length) return "The line has no areas yet: sort the product into the parts a user would name, today and in what it becomes.";
  const more = onlyMore(b.areas);
  if (more) return more;
  if (r.heard && r.heard.people >= HEARD_ENOUGH) return `${r.heard.people} people have said something since the line was agreed. Read their words (get_signals) and say whether it still holds.`;
  const undived = b.areas.filter((a) => a.fate !== "stays" && a.fate !== "fades" && !a.dive);
  if (undived[0]) return `Go deep on one area next. Not looked into yet: ${undived.map((a) => a.name).join(", ")}.`;
  if (r.sameProduct.length && !r.versions.length) return "Every branch sells the same product. Try a different version of it (branch_from_main, version).";
  return "";
};
// Fewer than this since the line was agreed says too little to go back to it.
export const HEARD_ENOUGH = 5;

const LIVE = new Set(["draft", "live"]);
export const readBecoming = (b: Becoming, c: BecomingContext): BecomingRead => {
  const branches = c.branches.filter((x) => x.id !== c.main);
  // A branch taken out by hand leaves its version behind: it isn't one any more.
  const versions = b.versions.flatMap((v) => {
    const on = branches.find((x) => x.id === v.id);
    return on ? [{ ...v, branch: on.name, status: on.status }] : [];
  });
  const r = {
    mission: b.mission ?? null,
    waitingMission: c.waitingMission,
    missions: b.missions ?? [],
    line: b.line ?? null,
    waiting: c.waiting,
    lines: b.lines ?? [],
    areas: b.areas,
    ideas: b.ideas,
    versions,
    sameProduct: branches.filter((x) => LIVE.has(x.status) && !versions.some((v) => v.id === x.id)).map((x) => x.name),
    heard: heardSince(b.line, c.signals),
  };
  return { ...r, next: nextOf(b, r) };
};

// What an agent reads as it starts any work here: the one product it's building and selling. Null until the
// person agrees one. `branch`: the branch the work is on, which may be its own version of the product.
export const productLine = (b: Pick<Becoming, "mission" | "line" | "versions">, branch?: string): string | null => {
  const v = branch ? b.versions.find((x) => x.id === branch) : undefined;
  if (!b.mission && !b.line && !v) return null;
  const parts = b.mission ? [`Mission: ${b.mission.says}`] : [];
  if (b.line) parts.push(`Today: ${b.line.today}`, `Becoming: ${b.line.becomes}`);
  if (v) parts.push(`On this branch the product is: ${v.is}`);
  return [...parts, "Build and sell this one product. If the job pulls another way, say so. Copy states only facts, never what it's becoming."].join("\n");
};

// The two lines a new line changes, as they read now and as they would.
export const lineChanges = (to: LineChange, was: Line | undefined): { label: string; was: string; now: string }[] => [
  { label: "Today", was: was?.today ?? "", now: to.today },
  { label: "Becoming", was: was?.becomes ?? "", now: to.becomes },
];

// It all as a page of plain text, for the terminal.
export const becomingText = (r: BecomingRead): string => {
  const out: string[] = r.mission ? [`Mission    ${r.mission.says}`, `           ${r.mission.by}, ${shortDay(r.mission.on)}`, ""] : [];
  if (r.waitingMission) out.push(`Mission, waiting for your yes in the app: ${r.waitingMission.says}`, "");
  out.push(...(r.line ? [`Today      ${r.line.today}`, `Becoming   ${r.line.becomes}`, `           agreed by ${r.line.by}, ${shortDay(r.line.on)}`] : ["No line agreed yet."]));
  if (r.waiting) out.push("", "Waiting for your yes in the app", `  Today      ${r.waiting.today}`, `  Becoming   ${r.waiting.becomes}`);
  if (r.areas.length) {
    out.push("", "Areas");
    for (const a of r.areas) {
      const into = a.fate === "merges" && a.into ? `joins ${r.areas.find((x) => x.id === a.into)?.name ?? a.into}` : FATE_WORD[a.fate];
      out.push(`  ${a.name} (${into})`, `    today: ${a.today}`, `    becomes: ${a.becomes}`);
      if (a.dive) out.push(`    really: ${a.dive.really}`, `    could break it: ${a.dive.breaks}`);
    }
  }
  if (r.versions.length) out.push("", "Branches that are a different product", ...r.versions.map((v) => `  ${v.branch}: ${v.is}`));
  if (r.sameProduct.length) out.push("", `Branches that sell it as it is: ${r.sameProduct.join(", ")}`);
  const open = r.ideas.filter((i) => i.is === "open");
  const down = r.ideas.filter((i) => i.is === "turned-down");
  if (open.length) out.push("", "Ideas", ...open.map((i) => `  ${i.says}`));
  if (down.length) out.push("", "Turned down", ...down.map((i) => `  ${i.says} (${i.why}${i.reopen ? `; back if ${i.reopen}` : ""})`));
  if (r.next) out.push("", `Next: ${r.next}`);
  return out.join("\n");
};
