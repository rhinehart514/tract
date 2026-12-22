// How buyers work, in the .tract file (src/core/work.ts, docs/adr/0031): the one place it's changed. An agent
// sends what it heard; this checks the source is what the agent says it is, keeps people out, and lets the
// core decide which version leads. Nothing here waits on the person: it's what agents have learned, marked
// with how, never a fact copy may state.

import { localDay } from "../core/dates.ts";
import { peopleData, peopleFindingLine } from "../core/peopledata.ts";
import { findSubject } from "../core/subjects.ts";
import type { Subject } from "../core/types.ts";
import { addHeard, FIELDS, hear, heardCount, readWork, type Field, type Heard, type How, type PageBy, type Part, type Work, type WorkRead } from "../core/work.ts";
import { foldAccents, slugify } from "../core/text.ts";
import { GtmError } from "../shared/errors.ts";
import { readDoc, updateDoc } from "./files.ts";

export interface Source {
  how: How;
  by?: PageBy;
  // A find (get_signals id): needed for `did` and `usually`, so a person's words stand behind them.
  signal?: number;
  url?: string;
}
export interface WorkChange {
  // The job's id, or for a new one its words with the group of buyers.
  work?: string;
  job?: string;
  buyers?: string;
  steps?: ({ id: string; after?: string; source: Source } & Partial<Record<Field, string>>)[];
  roles?: { id: string; name?: string; part: Part; subject?: string; source: Source }[];
  // Steps that aren't part of the job after all.
  drop?: string[];
  view?: { enter: string; says: string; why: string; unless: string; learned?: string };
  // A branch that enters at a step.
  tries?: { branch: string; step: string };
}

// What a find is, for checking a source: its evidence hash, whether it holds a person's words, and whose.
export interface FindRead {
  hash: string;
  product: string;
  person: boolean;
  name: string | null;
}
export interface WorkPorts {
  fileOf(product: string): Promise<string>;
  find(id: number): Promise<FindRead | null>;
}
export interface WorkBook {
  read(product: string): Promise<WorkRead[]>;
  change(product: string, c: WorkChange, by: string): Promise<{ work: WorkRead; made: boolean }>;
}

export const STEPS_MAX = 15;
// An id from the job's first words, never cut inside one.
const jobId = (job: string): string => {
  const whole = slugify(foldAccents(job), 200);
  return (whole.length > 40 ? whole.slice(0, 41).replace(/-[^-]*$/, "") : whole) || "job";
};
const roleName = (id: string): string => id.charAt(0).toUpperCase() + id.slice(1).replaceAll("-", " ");
// A job keeps this many of the views it replaced.
const VIEWS_KEPT = 8;
// The person's name in the words, whole and any case. Under four letters says too little to go on.
const names = (text: string, name: string): boolean => {
  const n = name.trim().toLowerCase();
  const at = n.length < 4 ? -1 : text.toLowerCase().indexOf(n);
  return at >= 0 && !/[\p{L}\p{N}]/u.test(text[at - 1] ?? "") && !/[\p{L}\p{N}]/u.test(text[at + n.length] ?? "");
};
const need: (ok: unknown, message: string, code?: string) => asserts ok = (ok, message, code = "invalid") => {
  if (!ok) throw new GtmError(message, 422, code);
};

export const createWork = (p: WorkPorts): WorkBook => {
  const heardOf = async (product: string, s: Source, where: string, agent: string, words: string): Promise<Heard> => {
    const base = { how: s.how, on: localDay(), agent };
    if (s.how === "guess" || s.how === "told") return base;
    const find = s.signal === undefined ? null : await p.find(s.signal);
    need(s.signal === undefined || find?.product === product, `${where}: no find ${s.signal} on ${product}. get_signals lists them; add_signal saves one.`, "unknown_signal");
    need(!find?.name || !names(words, find.name), `${where}: it names the person who said it. Write the role instead (“the owner”, “the technician”): people stay out of the file.`, "people_in_file");
    if (s.how === "written") {
      need(s.by, `${where}: say whose page it is (by): rule, press, job-post, seller or other. A company selling to these buyers is a seller, even when it quotes one.`);
      need(find || s.url, `${where}: a page needs its url, or the find it was saved as (signal).`);
      return { ...base, by: s.by, ...(find ? { ev: find.hash.slice(0, 12) } : {}), ...(s.url ? { url: s.url } : {}) };
    }
    need(find, `${where}: “${s.how}” means someone in the business said it, so it needs their words: add_signal with their exact words, then pass its id as signal. If you read it on a page it's written; if nobody said it, it's a guess.`, "no_source");
    need(find.person, `${where}: find ${s.signal} isn't a person's own words (it's filed as a market note, a page or a tool's reading), so it can't be “${s.how}”. Use written, with by.`, "not_a_person");
    return { ...base, ev: find.hash.slice(0, 12) };
  };

  return {
    read: async (product) => readDoc(await p.fileOf(product)).work.map((w) => readWork(w)),
    async change(product, c, by) {
      const file = await p.fileOf(product);
      // Every source is looked up before the file is read, so nothing is awaited inside the write.
      const steps = await Promise.all((c.steps ?? []).map(async (s, i) => ({ ...s, heard: await heardOf(product, s.source, `steps[${i}] (${s.id})`, by, FIELDS.map((f) => s[f] ?? "").join("\n")) })));
      const roles = await Promise.all((c.roles ?? []).map(async (r, i) => ({ ...r, heard: await heardOf(product, r.source, `roles[${i}] (${r.id})`, by, r.name ?? "") })));
      let id = "";
      let made = false;
      updateDoc(file, (d) => {
        const words = { job: c.job, steps: (c.steps ?? []).map((s) => FIELDS.map((f) => s[f])), roles: (c.roles ?? []).map((r) => r.name), view: c.view, urls: [...(c.steps ?? []), ...(c.roles ?? [])].map((x) => x.source.url) };
        const person = peopleData(words, { names: [d.product, d.name], domains: [] })[0];
        need(!person, `Nobody's name, handle or address goes here: write the role (“the owner”, “the technician”). ${person ? peopleFindingLine(person) : ""}`, "people_in_file");

        const subjects = d.subjects as Subject[];
        const known = d.work.map((w) => `${w.id} (${w.job})`).join(", ") || "none yet";
        let w: Work | undefined = c.work ? d.work.find((x) => x.id === c.work) : d.work.find((x) => c.job && x.job.toLowerCase() === c.job.trim().toLowerCase());
        need(w || !c.work, `No job “${c.work}”. Known: ${known}. For a new one give job and buyers.`, "unknown_work");
        if (!w) {
          const words = c.job?.trim();
          need(words && c.buyers, `A new job needs its words (job, like “A repair, from first call to paid”) and whose it is (buyers, a group of buyers' id from get_subjects). Known jobs: ${known}.`);
          const s = findSubject(subjects, c.buyers);
          need(s?.kind === "audience", `“${c.buyers}” isn't a group of buyers. They are: ${subjects.filter((x) => x.kind === "audience").map((x) => x.id).join(", ") || "none yet"}.`, "unknown_buyers");
          const base = jobId(words);
          let free = base;
          for (let n = 2; d.work.some((x) => x.id === free); n++) free = `${base}-${n}`;
          w = { id: free, buyers: s.id, job: words, steps: [], roles: [] };
          d.work.push(w);
          made = true;
        }
        const job = w;
        id = job.id;

        for (const r of roles) {
          let role = job.roles.find((x) => x.id === r.id);
          const subject = r.subject ? findSubject(subjects, r.subject) : null;
          need(!r.subject || subject, `No subject “${r.subject}” (get_subjects).`, "unknown_subject");
          if (!role) job.roles.push((role = { id: r.id, name: r.name?.trim() || roleName(r.id), parts: {} }));
          if (subject) role.subject = subject.id;
          role.parts[r.part] = { from: addHeard(role.parts[r.part]?.from ?? [], r.heard) };
        }
        for (const s of steps) {
          const said = FIELDS.filter((f) => s[f]?.trim());
          need(said.length, `Step “${s.id}” says nothing: give does, who, with, wrong or often. Leave out what you don't know; it shows as not known.`);
          let step = job.steps.find((x) => x.id === s.id);
          if (!step) {
            need(s.does?.trim(), `Step “${s.id}” is new: say what happens in it (does). Steps here: ${job.steps.map((x) => x.id).join(", ") || "none yet"}.`);
            need(job.steps.length < STEPS_MAX, `A job has at most ${STEPS_MAX} steps. Merge small ones, or start another job.`);
            const at = s.after ? job.steps.findIndex((x) => x.id === s.after) : job.steps.length - 1;
            need(!s.after || at >= 0, `No step “${s.after}” to put “${s.id}” after.`, "unknown_step");
            job.steps.splice(at + 1, 0, (step = { id: s.id }));
          }
          for (const f of said) step[f] = hear(step[f], s[f] as string, s.heard);
        }
        const stepIs = (x: string, what: string) => need(job.steps.some((s) => s.id === x), `${what} “${x}”, which isn't a step. Steps: ${job.steps.map((s) => s.id).join(", ") || "none yet"}.`, "unknown_step");
        for (const x of c.drop ?? []) {
          stepIs(x, "drop names");
          need(!job.tries?.some((t) => t.step === x), `A branch enters at “${x}”, so it stays.`);
          job.steps = job.steps.filter((s) => s.id !== x);
        }
        if (c.tries) {
          const { branch, step } = c.tries;
          stepIs(step, "The branch enters at");
          job.tries = [...(job.tries ?? []).filter((t) => t.id !== branch), { id: branch, step }];
        }
        if (c.view) {
          stepIs(c.view.enter, "The view enters at");
          const was = job.view;
          need(!was || c.view.learned?.trim(), "There's a view already: say what was learned since that changes it, or confirms it (learned).");
          if (was) job.views = [...(job.views ?? []), { ...was, learned: c.view.learned?.trim() ?? "" }].slice(-VIEWS_KEPT);
          job.view = { enter: c.view.enter, says: c.view.says.trim(), why: c.view.why.trim(), unless: c.view.unless.trim(), on: localDay(), by, heard: heardCount(job) };
        }
      });
      const now = readDoc(file).work.find((w) => w.id === id);
      need(now, "The job vanished while it was being written.");
      return { work: readWork(now), made };
    },
  };
};
