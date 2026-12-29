// A document is Markdown held as blocks: a person edits one, and saving puts that one back into
// whatever the text is by then, so an agent's change to another block stays. Pure.

export type BlockKind = "heading" | "paragraph" | "item" | "quote" | "table" | "code" | "rule";
export interface Block {
  kind: BlockKind;
  // Lines of the text: from is the first, to is one past the last.
  from: number;
  to: number;
  src: string;
}

const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])(\s+|$)/;
const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const HEADING = /^\s{0,3}#{1,6}(\s|$)/;
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const QUOTE = /^\s{0,3}>/;
const TABLE = /^\s*\|/;
const starts = (l: string) => FENCE.test(l) || HEADING.test(l) || RULE.test(l) || ITEM.test(l) || QUOTE.test(l) || TABLE.test(l);

export const blocksOf = (text: string): Block[] => {
  const lines = text.split("\n");
  const out: Block[] = [];
  let i = 0;
  const line = (n: number) => lines[n] ?? "";
  const push = (kind: BlockKind, from: number, to: number) => out.push({ kind, from, to, src: lines.slice(from, to).join("\n") });
  while (i < lines.length) {
    const l = line(i);
    if (!l.trim()) {
      i++;
      continue;
    }
    const from = i++;
    const fence = FENCE.exec(l)?.[1];
    if (fence) {
      while (i < lines.length && !line(i).trim().startsWith(fence)) i++;
      push("code", from, (i = Math.min(lines.length, i + 1)));
    } else if (HEADING.test(l)) push("heading", from, i);
    else if (RULE.test(l)) push("rule", from, i);
    else if (ITEM.test(l)) {
      // What's indented under an item, and isn't an item of its own, belongs to it.
      while (i < lines.length && line(i).trim() && /^\s+/.test(line(i)) && !ITEM.test(line(i))) i++;
      push("item", from, i);
    } else if (QUOTE.test(l) || TABLE.test(l)) {
      const same = QUOTE.test(l) ? QUOTE : TABLE;
      while (i < lines.length && same.test(line(i))) i++;
      push(QUOTE.test(l) ? "quote" : "table", from, i);
    } else {
      while (i < lines.length && line(i).trim() && !starts(line(i))) i++;
      push("paragraph", from, i);
    }
  }
  return out;
};

export interface Edit {
  // The words as they were when last saved; empty for a block that isn't in the text yet.
  base: string;
  mine: string;
  // The line it was on, to tell two alike blocks apart.
  line: number;
  // The block above it then, for when its own words have changed under it.
  after: string | null;
}

const trim = (s: string) => s.replace(/^(\s*\n)+/, "").replace(/\s+$/, "");
const near = (blocks: Block[], src: string, line: number): { from: number; to: number } | null => {
  let best: { from: number; to: number } | null = null;
  for (let i = 0; i < blocks.length; i++) {
    // One block, or a run of them: what was typed can have become several.
    let said = "";
    for (let j = i; j < blocks.length && said.length <= src.length; j++) {
      const [a, b] = [blocks[j - 1], blocks[j]];
      if (!b) break;
      said = j === i ? b.src : said + "\n".repeat(b.from - (a?.to ?? b.from) + 1) + b.src;
      const from = blocks[i]?.from ?? 0;
      if (said === src && (!best || Math.abs(from - line) < Math.abs(best.from - line))) best = { from, to: b.to };
    }
  }
  return best;
};

// Puts one edit into the latest text. Returns the text and the line the block now starts on.
export const patchText = (latest: string, e: Edit): { text: string; line: number } => {
  const mine = trim(e.mine);
  const base = trim(e.base);
  const blocks = blocksOf(latest);
  const lines = latest === "" ? [] : latest.split("\n");
  const found = base ? near(blocks, base, e.line) : null;
  if (found) {
    if (mine) lines.splice(found.from, found.to - found.from, ...mine.split("\n"));
    else {
      lines.splice(found.from, found.to - found.from);
      // One blank line goes with it, so gaps don't pile up.
      if (lines[found.from] === "" && (found.from === 0 || lines[found.from - 1] === "")) lines.splice(found.from, 1);
      else if (found.from === lines.length && lines.at(-1) === "") lines.pop();
    }
    return { text: lines.join("\n"), line: found.from };
  }
  // Not there: either it's new, or somebody else rewrote it while this was typed. Theirs stays, and
  // this goes in beside it.
  if (!mine || near(blocks, mine, e.line)) return { text: latest, line: e.line };
  const above = e.after ? near(blocks, e.after, e.line) : null;
  const at = above ? above.to : (blocks.find((b) => b.from >= e.line)?.from ?? lines.length);
  const isItem = (s: string | undefined) => s !== undefined && ITEM.test(s);
  const before = at > 0 && lines[at - 1] !== "" && !(isItem(mine) && isItem(lines[at - 1])) ? [""] : [];
  const behind = at < lines.length && lines[at] !== "" && !(isItem(mine) && isItem(lines[at])) ? [""] : [];
  lines.splice(at, 0, ...before, ...mine.split("\n"), ...behind);
  return { text: lines.join("\n"), line: at + before.length };
};

// What Enter starts under an item: the next one, unticked, or counted on.
export const nextMarker = (src: string): string => {
  const m = ITEM.exec(src);
  if (!m) return "";
  const [, indent = "", mark = "-"] = m;
  const n = Number.parseInt(mark, 10);
  const next = Number.isNaN(n) ? mark : `${n + 1}${mark.slice(-1)}`;
  return `${indent}${next} ${/^\[[ xX]\]/.test(src.slice(m[0].length)) ? "[ ] " : ""}`;
};
export const itemParts = (src: string): { indent: number; number: string | null; done: boolean | null; rest: string } => {
  const m = ITEM.exec(src);
  const after = m ? src.slice(m[0].length) : src;
  const box = /^\[([ xX])\](\s+|$)/.exec(after);
  const n = m?.[2] ?? "";
  return { indent: Math.floor((m?.[1]?.length ?? 0) / 2), number: /^\d/.test(n) ? n.slice(0, -1) : null, done: box ? box[1] !== " " : null, rest: box ? after.slice(box[0].length) : after };
};
export const ticked = (src: string): string => src.replace(/\[([ xX])\]/, (_, x: string) => (x === " " ? "[x]" : "[ ]"));

export const tableRows = (src: string): string[][] =>
  src
    .split("\n")
    .filter((l) => !/^\s*\|?[\s:|-]+\|?\s*$/.test(l))
    .map((l) => l.trim().replace(/^\|/, "").replace(/\|$/, "").split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, "|")));

export type Span =
  | { is: "text"; text: string }
  | { is: "code"; text: string }
  | { is: "thing"; at: string }
  | { is: "link"; url: string; inner: Span[] }
  | { is: "strong"; inner: Span[] }
  | { is: "em"; inner: Span[] }
  | { is: "gone"; inner: Span[] };

// Only what a person can safely be sent to.
export const safeUrl = (u: string): string | null => (/^(https?:\/\/|mailto:)/i.test(u) ? u : null);

const INLINE = /`([^`\n]+)`|\[\[([^\]\n]+)\]\]|\[([^\]\n]*)\]\(((?:[^()\s]|\([^()\s]*\))+)\)|\*\*([^\n]+?)\*\*|~~([^\n]+?)~~|(?<![\w*])\*([^*\n]+?)\*(?!\w)|(?<!\w)_([^_\n]+?)_(?!\w)|(https?:\/\/[^\s<>)\]]*[^\s<>)\].,;:!?'"])/g;
// Text in, pieces out: nothing here ever becomes HTML.
export const spansOf = (s: string): Span[] => {
  const out: Span[] = [];
  let last = 0;
  for (const m of s.matchAll(INLINE)) {
    if (m.index > last) out.push({ is: "text", text: s.slice(last, m.index) });
    last = m.index + m[0].length;
    const [all, code, thing, label, url, strong, gone, em, em2, bare] = m;
    if (code !== undefined) out.push({ is: "code", text: code });
    else if (thing !== undefined) out.push({ is: "thing", at: thing.trim() });
    else if (url !== undefined) out.push(safeUrl(url) ? { is: "link", url, inner: spansOf(label || url) } : { is: "text", text: all });
    else if (strong !== undefined) out.push({ is: "strong", inner: spansOf(strong) });
    else if (gone !== undefined) out.push({ is: "gone", inner: spansOf(gone) });
    else if (bare !== undefined) out.push({ is: "link", url: bare, inner: [{ is: "text", text: bare }] });
    else out.push({ is: "em", inner: spansOf(em ?? em2 ?? "") });
  }
  if (last < s.length) out.push({ is: "text", text: s.slice(last) });
  return out;
};

// Where in the Markdown a click on the drawn words lands: the drawn letters are found in order.
export const caretIn = (src: string, drawn: string, offset: number): number => {
  let i = 0;
  for (const c of drawn.slice(0, offset)) {
    const j = src.indexOf(c, i);
    if (j >= 0) i = j + c.length;
  }
  return i;
};

// "/pri" or "[[pri" right before the caret: someone is asking for a thing.
export const asking = (draft: string, caret: number): { from: number; find: string } | null => {
  const m = /(?:\[\[([^\]\n]{0,40})|(?<=^|\s)\/([^/\s]{0,40}))$/.exec(draft.slice(0, caret));
  return m ? { from: m.index, find: (m[1] ?? m[2] ?? "").toLowerCase() } : null;
};
