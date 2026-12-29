// A file somebody dropped, as words Cofork can take apart: a spreadsheet as its rows, a document or a PDF
// as its paragraphs. Read here in the browser, so the file itself never goes anywhere.

import { MOST_TEXT } from "../../../src/core/brought.ts";

export interface Words {
  name: string;
  text: string;
  // Only the start of it fitted.
  part?: true;
  // What was left out, to be said.
  left?: string;
}
export class Unread extends Error {}

// ---- the zip a spreadsheet or a document is

const MOST_OUT = 80_000_000;
const TOO_BIG = "That file is too big to read here. Save the part you need as its own file.";
// Counted as it comes out, since a file can say it's smaller than it is.
const wordsFrom = async (from: ReadableStream<Uint8Array<ArrayBuffer>>, room: (n: number) => boolean): Promise<string> => {
  const parts: Uint8Array<ArrayBuffer>[] = [];
  const r = from.getReader();
  for (let got = await r.read(); !got.done; got = await r.read()) {
    if (!room(got.value.length)) {
      await r.cancel();
      throw new Unread(TOO_BIG);
    }
    parts.push(got.value);
  }
  return new Blob(parts).text();
};
export const unzip = async (data: ArrayBuffer): Promise<Map<string, () => Promise<string>>> => {
  const v = new DataView(data);
  // The box old Office files, and new ones with a password, come in.
  if (data.byteLength > 8 && v.getUint32(0) === 0xd0cf11e0) throw new Unread("It's locked with a password, or saved by an old Office. Open it there, take the password off, and save it as a new file.");
  let end = data.byteLength - 22;
  while (end >= 0 && end > data.byteLength - 70_000 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0 || v.getUint32(end, true) !== 0x06054b50) throw new Unread("That file isn't whole.");
  const files = new Map<string, () => Promise<string>>();
  let at = v.getUint32(end + 16, true);
  let out = 0;
  const room = (n: number) => (out += n) <= MOST_OUT;
  for (let i = v.getUint16(end + 10, true); i > 0 && at + 46 <= data.byteLength && v.getUint32(at, true) === 0x02014b50; i--) {
    const [how, packed] = [v.getUint16(at + 10, true), v.getUint32(at + 20, true)];
    const [name, extra, note, from] = [v.getUint16(at + 28, true), v.getUint16(at + 30, true), v.getUint16(at + 32, true), v.getUint32(at + 42, true)];
    files.set(new TextDecoder().decode(new Uint8Array(data, at + 46, name)), async () => {
      const start = from + 30 + v.getUint16(from + 26, true) + v.getUint16(from + 28, true);
      const bytes = new Blob([new Uint8Array(data, start, packed)]);
      if (how === 0) return wordsFrom(bytes.stream(), room);
      if (how !== 8) throw new Unread("That file is packed in a way Cofork can't open.");
      return wordsFrom(bytes.stream().pipeThrough(new DecompressionStream("deflate-raw")), room);
    });
    at += 46 + name + extra + note;
  }
  return files;
};
const xml = (s: string): Document => new DOMParser().parseFromString(s, "application/xml");
const all = (n: Document | Element, tag: string): Element[] => [...n.getElementsByTagNameNS("*", tag)];

// ---- a spreadsheet, one table a sheet

const quoted = (c: string): string => (/[",\n\r]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c);
const colOf = (ref: string): number => [...ref].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
// Days since the last one of 1899, the way spreadsheets keep a date.
const dayOf = (n: number, from1904: boolean): string => new Date(Math.round((n + (from1904 ? 1462 : 0) - 25569) * 86_400_000)).toISOString().slice(0, 10);
const timeOf = (n: number): string => ((m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`)(Math.round((n % 1) * 1440) % 1440);
const MOST_SHEETS = 10;
export const sheets = async (data: ArrayBuffer): Promise<{ name: string; text: string; part?: true }[]> => {
  const zip = await unzip(data);
  const read = async (p: string) => zip.get(p)?.();
  const book = xml((await read("xl/workbook.xml")) ?? "<x/>");
  const rels = new Map(all(xml((await read("xl/_rels/workbook.xml.rels")) ?? "<x/>"), "Relationship").map((r) => [r.getAttribute("Id"), r.getAttribute("Target") ?? ""]));
  const strings = all(xml((await read("xl/sharedStrings.xml")) ?? "<x/>"), "si").map((si) => all(si, "t").filter((t) => t.parentElement?.localName !== "rPh").map((t) => t.textContent).join(""));
  const styles = xml((await read("xl/styles.xml")) ?? "<x/>");
  const custom = new Map(all(styles, "numFmt").map((f) => [Number(f.getAttribute("numFmtId")), (f.getAttribute("formatCode") ?? "").replace(/\[\$([^\]-]*)[^\]]*\]/g, "$1").replace(/\[(?!h|m|s)[^\]]*\]/gi, "").replace(/"([$€£¥])"/g, "$1").replace(/"[^"]*"|\\./g, "")]));
  const looks = all(styles, "cellXfs").flatMap((x) => all(x, "xf")).map((x): "day" | "time" | "long" | "%" | "$" | "€" | "£" | "¥" | "" => {
    const id = Number(x.getAttribute("numFmtId"));
    const code = custom.get(id) ?? "";
    if ((id >= 14 && id <= 17) || id === 22 || /[yd]/i.test(code)) return "day";
    // Hours worked can pass a day; a time of day can't.
    if (id === 46 || /\[h+\]/i.test(code)) return "long";
    if ((id >= 18 && id <= 21) || id === 45 || id === 47 || /[hs]/i.test(code)) return "time";
    if (id === 9 || id === 10 || code.includes("%")) return "%";
    return (id >= 5 && id <= 8) || id === 42 || id === 44 || code.includes("$") ? "$" : code.includes("€") ? "€" : code.includes("£") ? "£" : code.includes("¥") ? "¥" : "";
  });
  const from1904 = all(book, "workbookPr").some((p) => /^(1|true)$/.test(p.getAttribute("date1904") ?? ""));
  const out: { name: string; text: string; part?: true }[] = [];
  for (const s of all(book, "sheet")) {
    if (/hidden/i.test(s.getAttribute("state") ?? "") || out.length > MOST_SHEETS) continue;
    const target = rels.get(s.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id") ?? s.getAttribute("r:id")) ?? "";
    const body = await read(target.startsWith("/") ? target.slice(1) : `xl/${target}`);
    if (!body) continue;
    const rows: string[][] = [];
    let size = 0;
    let part = false;
    for (const r of all(xml(body), "row")) {
      const cells: string[] = [];
      let col = -1;
      for (const c of all(r, "c")) {
        // Some programs leave out where a cell is: it's then the one after the last.
        const ref = /^[A-Z]+/.exec(c.getAttribute("r") ?? "")?.[0];
        col = ref ? colOf(ref) : col + 1;
        const kind = c.getAttribute("t");
        const v = all(c, "v")[0]?.textContent ?? "";
        const look = looks[Number(c.getAttribute("s") ?? 0)] ?? "";
        const n = Number(v);
        const says = kind === "s" ? (strings[n] ?? "") : kind === "inlineStr" ? all(c, "t").map((t) => t.textContent).join("") : kind === "b" ? (v === "1" ? "yes" : "no") : kind === "e" || v === "" ? "" : kind === "str" || kind === "d" ? v : look === "day" && n > 0 ? dayOf(n, from1904) : look === "time" || (look === "day" && n === 0) ? timeOf(n) : look === "long" ? `${Math.floor(n * 24 + 1e-9)}:${timeOf(n).slice(3)}` : look === "%" ? `${Math.round(n * 1e6) / 1e4}%` : look ? `${n < 0 ? "-" : ""}${look}${Math.round(Math.abs(n) * 100) / 100}` : v;
        if (col < 16_384) cells[col] = says;
      }
      const line = Array.from(cells, (c) => quoted((c as string | undefined) ?? ""));
      if (line.some(Boolean)) rows.push(line);
      if ((size += line.reduce((n, c) => n + c.length + 1, 0)) > MOST_TEXT) {
        part = true;
        break;
      }
    }
    // As wide in every row: a sheet leaves off the empty cells at the end of one.
    const wide = rows.reduce((n, x) => Math.max(n, x.length), 0);
    if (rows.length) out.push({ name: s.getAttribute("name") ?? "Sheet", text: rows.map((x) => [...x, ...Array.from({ length: wide - x.length }, () => "")].join(",")).join("\n"), ...(part ? { part: true as const } : {}) });
  }
  return out;
};

// ---- a document

const document_ = async (data: ArrayBuffer): Promise<string> => {
  const body = await (await unzip(data)).get("word/document.xml")?.();
  if (!body) throw new Unread("There are no words in that document.");
  const doc = xml(body);
  // The same words again, for programs that can't draw a text box.
  for (const x of all(doc, "Fallback")) x.remove();
  // The paragraph a run is in: one in a text box is in the box's, not in the one the box hangs from.
  const up = (n: Element): Element | null => ((x) => (!x || x.localName === "p" ? x : up(x)))(n.parentElement);
  return all(doc, "p")
    .map((p) => {
      const style = all(p, "pStyle")[0]?.getAttributeNS("http://schemas.openxmlformats.org/wordprocessingml/2006/main", "val") ?? "";
      const words = all(p, "r").filter((r) => up(r) === p).flatMap((r) => [...r.children].map((x) => (x.localName === "t" ? x.textContent : x.localName === "tab" ? "\t" : x.localName === "br" ? "\n" : ""))).join("");
      const level = /^heading\s?([1-4])$/i.exec(style)?.[1] ?? (/^Title$/i.test(style) ? "1" : "");
      return level && words.trim() ? `${"#".repeat(Number(level))} ${words.trim()}` : words;
    })
    .join("\n\n");
};
const pdf = async (data: ArrayBuffer): Promise<string> => {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const doc = await getDocumentProxy(new Uint8Array(data));
  try {
    const { text } = await extractText(doc);
    return text.map((t) => t.replace(/\n{2,}/g, "\n").trim()).filter(Boolean).join("\n\n");
  } finally {
    await doc.loadingTask.destroy();
  }
};

// ---- any of them

const PLAIN = /\.(csv|tsv|txt|md|markdown|json|jsonl|ndjson|html?|log|xml|yaml|yml)$/i;
export const ACCEPT = ".csv,.tsv,.xlsx,.docx,.pdf,.txt,.md,.markdown,.json,.jsonl,.html,.htm";
const fit = (name: string, text: string): Words => {
  if (text.length <= MOST_TEXT) return { name, text };
  // A row or a line cut in two would read as something it isn't.
  const to = text.lastIndexOf("\n", MOST_TEXT);
  return { name, text: text.slice(0, to > 0 ? to : MOST_TEXT), part: true };
};
const flat = (s: string): string => s.replace(/\s+/g, " ").trim();
const BLOCK = "address,article,aside,blockquote,dd,div,dl,dt,figcaption,figure,form,h1,h2,h3,h4,h5,h6,header,hr,li,main,ol,p,pre,section,table,tbody,td,tfoot,th,thead,tr,ul";
const shown = (html: string): string => {
  const doc = new DOMParser().parseFromString(html, "text/html");
  for (const x of doc.querySelectorAll("script,style,nav,footer,svg,noscript,template")) x.remove();
  const words = flat(doc.body.textContent);
  const big = [...doc.querySelectorAll("table")].sort((a, b) => b.rows.length - a.rows.length)[0];
  // The table, when that's what the page is. An email is laid out in tables too, but one cell to a row.
  if (big && big.rows.length > 5 && [...big.rows].filter((r) => r.cells.length > 1).length > big.rows.length * 0.8 && flat(big.textContent).length > words.length * 0.6) return [...big.rows].map((r) => [...r.cells].map((c) => quoted(flat(c.textContent))).join(",")).join("\n");
  // Every word once, in the order it's read, a line for each block.
  const lines: string[] = [];
  let line = "";
  const end = (mark = "") => {
    if (flat(line)) lines.push(`${mark}${flat(line)}`);
    line = "";
  };
  const read = (n: Node): void => {
    for (const c of n.childNodes) {
      if (c.nodeType === Node.TEXT_NODE) line += c.textContent ?? "";
      else if (c instanceof Element) {
        const block = c.matches(BLOCK);
        if (block || c.tagName === "BR") end();
        read(c);
        if (block) end(/^H[1-4]$/.test(c.tagName) ? "## " : "");
      }
    }
  };
  read(doc.body);
  end();
  return lines.join("\n\n");
};
// Text as it was saved: with its mark, as UTF-8, or the way older Windows programs write it.
const textIn = async (f: File): Promise<string> => {
  const data = await f.arrayBuffer();
  const [a, b] = new Uint8Array(data, 0, Math.min(2, data.byteLength));
  if ((a === 0xff && b === 0xfe) || (a === 0xfe && b === 0xff)) return new TextDecoder(a === 0xff ? "utf-16le" : "utf-16be").decode(data);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(data);
  } catch {
    return new TextDecoder("windows-1252").decode(data);
  }
};
export const wordsOf = async (f: File): Promise<Words[]> => {
  const name = f.name.slice(-80);
  if (f.size > 50_000_000) throw new Unread(`${name} is bigger than 50 MB. Save the part you need as its own file.`);
  try {
    if (/\.xls[xm]$/i.test(name)) {
      const every = await sheets(await f.arrayBuffer());
      const tabs = every.slice(0, MOST_SHEETS);
      return tabs.map((t, i): Words => ({ ...fit(tabs.length > 1 ? `${name.replace(/\.xls[xm]$/i, "")}, ${t.name}`.slice(0, 80) : name, t.text), ...(t.part ? { part: true } : {}), ...(i === 0 && every.length > tabs.length ? { left: `Only the first ${MOST_SHEETS} sheets of ${name} are here.` } : {}) }));
    }
    if (/\.docx$/i.test(name)) return [fit(name, await document_(await f.arrayBuffer()))];
    if (/\.pdf$/i.test(name)) return [fit(name, await pdf(await f.arrayBuffer()))];
    if (/\.html?$/i.test(name)) return [fit(name, shown(await textIn(f)))];
    if (PLAIN.test(name) || f.type.startsWith("text/") || f.type === "application/json") return [fit(name, await textIn(f))];
  } catch (e) {
    if (e instanceof Unread) throw new Unread(`${name}: ${e.message}`);
    throw new Unread(`${name} couldn't be opened. It may be damaged or locked with a password.`);
  }
  throw new Unread(/\.xls$/i.test(name) ? `${name} is the old Excel kind. Save it as .xlsx or CSV and drop that.` : `Cofork can't read ${name}. It reads spreadsheets, PDFs, Word documents and text.`);
};
