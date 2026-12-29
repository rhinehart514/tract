// Reads and writes the scratch layer's JSON Canvas file, `<product>.canvas` beside the .tract file.
// A write names the version it was built on; when the file changed since (another window, Obsidian,
// an agent's file tools), it's refused, so nobody's note is lost without a word. Written whole to a
// temp file and renamed, so a reader never sees half a file.

import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { canvasText, EMPTY_CANVAS, versionOf, type JsonCanvas } from "../core/scratch.ts";
import { GtmError } from "../shared/errors.ts";

const num = z.number().finite();
export const CanvasSchema = z
  .object({
    nodes: z
      .array(
        z
          .object({ id: z.string().min(1).max(64), type: z.enum(["text", "file", "link", "group"]), x: num, y: num, width: num.positive(), height: num.positive(), text: z.string().max(4000).optional(), file: z.string().max(500).optional(), url: z.string().max(2000).optional(), label: z.string().max(200).optional(), color: z.string().max(16).optional() })
          .passthrough(),
      )
      .max(500),
    edges: z.array(z.object({ id: z.string().min(1).max(64), fromNode: z.string(), toNode: z.string(), label: z.string().max(200).optional() }).passthrough()).max(1000),
  })
  .passthrough();

export const scratchPath = (tractFile: string): string => tractFile.replace(/\.tract$/, "") + ".canvas";

export const readScratch = (tractFile: string): { canvas: JsonCanvas; version: string } => {
  const path = scratchPath(tractFile);
  if (!existsSync(path)) return { canvas: EMPTY_CANVAS, version: "" };
  const text = readFileSync(path, "utf8");
  const parsed = CanvasSchema.safeParse(JSON.parse(text || "{}"));
  if (!parsed.success) throw new GtmError(`${path} isn't a JSON Canvas file Cofork can read.`, 422, "bad_canvas");
  return { canvas: parsed.data, version: versionOf(text) };
};

export const writeScratch = (tractFile: string, canvas: JsonCanvas, base: string): { canvas: JsonCanvas; version: string } => {
  const path = scratchPath(tractFile);
  const now = existsSync(path) ? versionOf(readFileSync(path, "utf8")) : "";
  if (now !== base) throw new GtmError("The scratch layer changed since you opened it. Reload to see the newest notes.", 409, "scratch_changed");
  // Edges to notes that are gone go with them.
  const ids = new Set(canvas.nodes.map((n) => n.id));
  const clean: JsonCanvas = { ...canvas, edges: canvas.edges.filter((e) => ids.has(e.fromNode) && ids.has(e.toNode)) };
  const text = canvasText(clean);
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, text);
  renameSync(tmp, path);
  return { canvas: clean, version: versionOf(text) };
};
