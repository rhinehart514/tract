// Flags: what a check someone ran found, or an agent's judgment, pinned to the card it's about
// (docs/explorations/visual-canvas.md, opt-in reality check). Running a check is an act: nothing is
// flagged until someone asks. Flags live in Postgres (canvas_flags), never in the .tract file.
//
// - A deterministic flag (by "check") clears itself when its check passes on the next pass.
// - A judgment flag (by an agent, from flag_cards) clears when the person says it's not a problem, its
//   agent clears it, or that agent checks the same cards again in a later run and doesn't file it again.
// - The person clears any flag; an agent clears only its own. No agent approves anything here (adr 0001).

import { FLAG_CHECKS, type Flag, type FlagCheck } from "../core/cards.ts";
import { boardChecks, flagKey, scopeCards, type FlagInput, type FlagScope, type NewFlag } from "../core/flagchecks.ts";
import { MAIN_PAGE } from "../core/types.ts";
import { GtmError } from "../shared/errors.ts";
import { json, num, str, strOrNull, type Row, type Sql } from "../shared/sql.ts";
import type { Activity } from "./activity.ts";

// At most this many judgment flags per call: a wall of badges is the opposite of opt-in.
export const MAX_FILED = 8;
// The person, as `by` and `cleared_by`.
export const PERSON = "you";

export interface FlagPorts {
  // The open GTM and what the checks read: the board resolved, its copy, facts and offer.
  input(product: string): Promise<{ page: string; input: FlagInput }>;
  // An id a flag may cite: a card on the open board, a fact, a piece of copy, or evidence.
  resolves(product: string, id: string): Promise<boolean>;
}

export interface CheckResult {
  // What the check found in scope, open now (new and still firing).
  flags: Flag[];
  // The checks that ran and found nothing in scope.
  passed: FlagCheck[];
  // Flags it cleared: deterministic ones that stopped firing, and the agent's own earlier judgment.
  cleared: number;
  // The cards it covered.
  cards: string[];
}

export interface Flags {
  // Open flags on the open GTM (or `page`), oldest first.
  open(product: string, page?: string): Promise<Flag[]>;
  get(id: number): Promise<Flag & { product: string; page: string }>;
  // Run the deterministic checks over a scope and pin what fails. `by`: the person ("you") or the agent.
  checkBoard(product: string, scope: FlagScope, o: { by: string; run?: string | null; checks?: FlagCheck[]; priceChecks?: NewFlag[] }): Promise<CheckResult>;
  // An agent's judgment, pinned to the cards it's about.
  file(product: string, flags: NewFlag[], o: { by: string; run?: string | null }): Promise<Flag[]>;
  // "Not a problem": the person clears any flag; an agent only its own.
  clear(product: string, id: number, who: string): Promise<Flag>;
  // Tract's own flag, from an event no check can see again later (a fact's words changed under copy
  // that's already out). Pinned once, by "tract", on whatever it's about (a card, or copy or a fact by
  // id); no check clears it, only the person.
  pin(product: string, f: NewFlag): Promise<void>;
  // Tract's open flags of one check on this product, whatever they're pinned to.
  pinned(product: string, check: FlagCheck): Promise<Flag[]>;
}

// Who pins a flag from an event.
export const TRACT = "tract";

const toFlag = (r: Row): Flag => ({
  id: num(r.id),
  card: str(r.card),
  level: str(r.level) as Flag["level"],
  check: str(r.check) as FlagCheck,
  says: str(r.says),
  cites: json<string[]>(r.cites, []),
  by: str(r.by),
  run: strOrNull(r.run),
  at: str(r.at),
  clearedAt: strOrNull(r.cleared_at),
});

const now = () => new Date().toISOString();
const cards = (n: number) => `${n} card${n === 1 ? "" : "s"}`;
const problems = (n: number) => (n === 1 ? "1 problem" : `${n} problems`);
const scopeWords = (scope: FlagScope, n: number): string => ("board" in scope ? "the board" : "frame" in scope ? `the frame “${scope.frame}”` : "view" in scope ? "the view" : cards(n));

export const createFlags = (db: Sql, activity: Activity, ports: FlagPorts): Flags => {
  const openOn = async (product: string, page: string): Promise<Flag[]> => (await db.all("select * from canvas_flags where product = ? and page = ? and cleared_at is null order by id", product, page)).map(toFlag);
  const insert = async (product: string, page: string, f: NewFlag, by: string, run: string | null): Promise<Flag> => {
    const r = await db.one('insert into canvas_flags (product, page, card, level, "check", says, cites, by, run, at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) returning *', product, page, f.card, f.level, f.check, f.says, JSON.stringify(f.cites), by, run, now());
    if (!r) throw new GtmError("Couldn't pin the flag.", 500, "internal");
    return toFlag(r);
  };
  const clearRow = (id: number, by: string) => db.run("update canvas_flags set cleared_at = ?, cleared_by = ? where id = ? and cleared_at is null", now(), by, id);

  return {
    async open(product, page) {
      return openOn(product, page ?? (await ports.input(product)).page);
    },

    async get(id) {
      const r = await db.one("select * from canvas_flags where id = ?", id);
      if (!r) throw new GtmError(`No flag ${id}.`, 404, "no_flag");
      return { ...toFlag(r), product: str(r.product), page: str(r.page) };
    },

    checkBoard: (product, scope, o) =>
      db.tx(async () => {
        const { page, input } = await ports.input(product);
        const covered = scopeCards(input, scope);
        const inScope = new Set(covered);
        const ran = o.checks?.length ? FLAG_CHECKS.filter((c) => o.checks?.includes(c)) : [...FLAG_CHECKS];
        const found = boardChecks({ ...input, ...(o.priceChecks ? { priceChecks: o.priceChecks } : {}) }, scope, ran);
        const run = o.run ?? null;
        const open = await openOn(product, page);
        // Deterministic flags in scope: the ones that still fire stay as they are, the rest clear.
        const stillFiring = new Set(found.map(flagKey));
        let cleared = 0;
        const kept = new Map<string, Flag>();
        for (const f of open.filter((x) => x.by === "check" && inScope.has(x.card) && ran.includes(x.check))) {
          if (stillFiring.has(flagKey(f)) && !kept.has(flagKey(f))) kept.set(flagKey(f), f);
          else cleared += (await clearRow(f.id, "check")).changes;
        }
        // An agent checking the same cards again in a new run: its earlier judgment there is cleared,
        // and opens again if it files the same flag in this run (file()).
        if (o.by !== PERSON && run)
          for (const f of open.filter((x) => x.by === o.by && x.run !== run && inScope.has(x.card))) cleared += (await clearRow(f.id, `pass:${run}`)).changes;
        const flags: Flag[] = [];
        const seen = new Set<string>();
        for (const f of found) {
          const k = flagKey(f);
          if (seen.has(k)) continue;
          seen.add(k);
          flags.push(kept.get(k) ?? (await insert(product, page, f, "check", run)));
        }
        const passed = ran.filter((c) => !flags.some((f) => f.check === c));
        const onCards = new Set(flags.map((f) => f.card)).size;
        await activity.record(product, {
          page,
          who: o.by,
          kind: "flag",
          said: `Checked ${scopeWords(scope, covered.length)}: ${flags.length ? `${problems(flags.length)} on ${cards(onCards)}` : "nothing to fix"}${cleared ? `; ${cleared} cleared` : ""}`,
          cards: [...new Set(flags.map((f) => f.card))],
          run,
        });
        return { flags, passed, cleared, cards: covered };
      }),

    file: (product, filed, o) =>
      db.tx(async () => {
        if (!filed.length) throw new GtmError("Give at least one flag.", 400, "no_flags");
        if (filed.length > MAX_FILED) throw new GtmError(`At most ${MAX_FILED} flags a call: pin the ones that matter most.`, 400, "too_many_flags");
        const { page, input } = await ports.input(product);
        const onBoard = new Set(input.board.nodes.map((n) => n.id));
        for (const f of filed) {
          if (!onBoard.has(f.card)) throw new GtmError(`No card "${f.card}" on the board. get_architecture lists the cards.`, 400, "no_card");
          const cites = [...new Set(f.cites.map((c) => c.trim()).filter(Boolean))];
          if (!cites.length) throw new GtmError(`The flag on "${f.card}" cites nothing. Cite the cards, facts, copy or evidence it rests on.`, 400, "no_cites");
          for (const c of cites) if (!(await ports.resolves(product, c))) throw new GtmError(`"${c}" isn't a card, fact, copy or evidence id. Cite only what the flag rests on.`, 400, "unknown_cite");
          if (!f.says.trim()) throw new GtmError(`The flag on "${f.card}" says nothing.`, 400, "no_says");
        }
        const run = o.run ?? null;
        const out: Flag[] = [];
        for (const f of filed) {
          const clean: NewFlag = { ...f, says: f.says.trim(), cites: [...new Set(f.cites.map((c) => c.trim()).filter(Boolean))] };
          const k = flagKey(clean);
          const same = (await db.all("select * from canvas_flags where product = ? and page = ? and by = ? and card = ? order by id desc", product, page, o.by, clean.card)).map((r) => ({ f: toFlag(r), by: str(r.cleared_by) })).filter((x) => flagKey(x.f) === k);
          const open = same.find((x) => !x.f.clearedAt);
          if (open) {
            out.push(open.f);
            continue;
          }
          // Filed again in the pass that cleared it: the same flag, open again.
          const back = run ? same.find((x) => x.by === `pass:${run}`) : undefined;
          if (back) {
            await db.run("update canvas_flags set cleared_at = null, cleared_by = null, level = ?, cites = ?, run = ? where id = ?", clean.level, JSON.stringify(clean.cites), run, back.f.id);
            out.push({ ...back.f, level: clean.level, cites: clean.cites, run, clearedAt: null });
            continue;
          }
          out.push(await insert(product, page, clean, o.by, run));
        }
        await activity.record(product, { page, who: o.by, kind: "flag", said: `Flagged ${cards(new Set(out.map((f) => f.card)).size)}: ${out[0]?.says ?? ""}${out.length > 1 ? ` (and ${out.length - 1} more)` : ""}`, cards: [...new Set(out.map((f) => f.card))], run });
        return out;
      }),

    clear: (product, id, who) =>
      db.tx(async () => {
        const r = await db.one("select * from canvas_flags where id = ? and product = ?", id, product);
        if (!r) throw new GtmError(`No flag ${id} on ${product}.`, 404, "no_flag");
        const f = toFlag(r);
        if (who !== PERSON && f.by !== who) throw new GtmError(`That flag is ${f.by === "check" ? "a check's" : `${f.by}'s`}, not yours. Only the person or whoever filed it can clear it.`, 403, "not_your_flag");
        if (f.clearedAt) return f;
        const at = now();
        await db.run("update canvas_flags set cleared_at = ?, cleared_by = ? where id = ?", at, who, id);
        await activity.record(product, { page: str(r.page), who, kind: "flag", said: `${who === PERSON ? "Not a problem" : "Cleared a flag"}: ${f.says}`, cards: [f.card] });
        return { ...f, clearedAt: at };
      }),

    pin: (product, f) =>
      db.tx(async () => {
        const open = (await db.all('select * from canvas_flags where product = ? and by = ? and card = ? and "check" = ? and cleared_at is null', product, TRACT, f.card, f.check)).map(toFlag);
        if (open.some((x) => flagKey(x) === flagKey(f))) return;
        await insert(product, MAIN_PAGE, f, TRACT, null);
      }),

    pinned: async (product, check) => (await db.all('select * from canvas_flags where product = ? and by = ? and "check" = ? and cleared_at is null order by id', product, TRACT, check)).map(toFlag),
  };
};
