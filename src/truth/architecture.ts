// The distribution architecture in git: gtm/architecture.yaml is production (what
// exists), gtm/branches/<name>.yaml are possible futures. Agents may write branches;
// only a person merges a branch into production.

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse, stringify } from "yaml";
import { z } from "zod";
import { anchorTo, layout, problems } from "../core/architecture.ts";
import { NODE_KINDS, NODE_STATUSES, SURFACE_TYPES, type Architecture, type Branch } from "../core/types.ts";
import { GtmError, TruthError } from "../shared/errors.ts";

const Node = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "node ids are lowercase-with-dashes"),
  kind: z.enum(NODE_KINDS),
  label: z.string().min(1),
  status: z.enum(NODE_STATUSES).default("idea"),
  surface: z.enum(SURFACE_TYPES).optional(),
  url: z.url().optional(),
  audience: z.string().optional(),
  perception: z.string().optional(),
  agentReadable: z.boolean().optional(),
  notes: z.string().optional(),
  at: z.tuple([z.number(), z.number()]).optional(),
});
const Edge = z.object({ from: z.string(), to: z.string(), label: z.string().optional() });
export const ArchitectureSchema = z.object({ nodes: z.array(Node).default([]), edges: z.array(Edge).default([]) });
const BranchFile = z.object({
  description: z.string().default(""),
  createdBy: z.string().default("you"),
  since: z.object({ nodes: z.array(z.string()), edges: z.array(z.string()) }).optional(),
  architecture: ArchitectureSchema,
});

export const PRODUCTION = "production";
const BRANCH_NAME = /^[a-z0-9][a-z0-9-]{0,40}$/;

const readYaml = (path: string): unknown => (existsSync(path) ? (parse(readFileSync(path, "utf8")) ?? {}) : null);

// Positions are filled in for nodes that have none, so every reader sees a placed graph.
const parseArch = (raw: unknown, where: string, base?: Architecture): Architecture => {
  const r = ArchitectureSchema.safeParse(raw ?? {});
  if (!r.success) throw new TruthError(`${where}: ${r.error.issues[0]?.path.join(".") ?? ""} ${r.error.issues[0]?.message ?? "invalid"}`);
  const arch = r.data as Architecture;
  const issues = problems(arch);
  if (issues.length) throw new TruthError(`${where}: ${issues[0]}`);
  // A branch sits on production's map: shared nodes keep production's place.
  return base ? anchorTo(base, arch) : layout(arch);
};

const clean = (a: Architecture): Architecture => ({
  nodes: a.nodes.map((n) => Object.fromEntries(Object.entries(n).filter(([, v]) => v !== undefined && v !== "")) as typeof n),
  edges: a.edges,
});

export const readProduction = (gtmDir: string): Architecture => parseArch(readYaml(join(gtmDir, "architecture.yaml")), "gtm/architecture.yaml");

export const writeProduction = (gtmDir: string, a: Architecture): void => {
  const issues = problems(a);
  if (issues.length) throw new GtmError(issues[0] ?? "Invalid architecture.", 422, "architecture_invalid");
  writeFileSync(join(gtmDir, "architecture.yaml"), `# Distribution architecture: what exists today. Merge branches into it from the app.\n${stringify(clean(a))}`);
};

export const listBranches = (gtmDir: string): Branch[] => {
  const dir = join(gtmDir, "branches");
  if (!existsSync(dir)) return [];
  const base = readProduction(gtmDir);
  return readdirSync(dir)
    .filter((f) => f.endsWith(".yaml"))
    .sort()
    .map((f) => {
      const name = f.replace(/\.yaml$/, "");
      const r = BranchFile.safeParse(readYaml(join(dir, f)));
      if (!r.success) throw new TruthError(`gtm/branches/${f}: ${r.error.issues[0]?.message ?? "invalid"}`);
      return { name, description: r.data.description, createdBy: r.data.createdBy, since: r.data.since, architecture: parseArch(r.data.architecture, `gtm/branches/${f}`, base) };
    });
};

export const writeBranch = (gtmDir: string, b: Branch): void => {
  if (b.name === PRODUCTION || !BRANCH_NAME.test(b.name)) throw new GtmError(`"${b.name}" can't be a branch name. Use lowercase-with-dashes, not "production".`, 400, "bad_branch");
  const issues = problems(b.architecture);
  if (issues.length) throw new GtmError(issues[0] ?? "Invalid architecture.", 422, "architecture_invalid");
  const dir = join(gtmDir, "branches");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${b.name}.yaml`), `# A possible future. Compare it in the app; a person merges it.\n${stringify({ description: b.description, createdBy: b.createdBy, ...(b.since ? { since: b.since } : {}), architecture: clean(b.architecture) })}`);
};

export const deleteBranch = (gtmDir: string, name: string): void => {
  const path = join(gtmDir, "branches", `${name}.yaml`);
  if (!BRANCH_NAME.test(name) || !existsSync(path)) throw new GtmError(`No branch "${name}".`, 404, "unknown_branch");
  rmSync(path);
};
