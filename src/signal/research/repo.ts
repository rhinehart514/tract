import { readFileSync, realpathSync, statSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, relative, isAbsolute } from "node:path";
import { Config, CONFIG_FILE } from "./model.ts";
import { readTruth } from "../../truth/files.ts";
import { fingerprint } from "./cache.ts";

export const configOf = (repo: string): Config => Config.parse(JSON.parse(readFileSync(join(repo, CONFIG_FILE), "utf8")) as unknown);
export const repoRoot = (cwd: string): string => execFileSync("git", ["rev-parse", "--show-toplevel"], { cwd, encoding: "utf8" }).trim();
export const headOf = (repo: string): string => execFileSync("git", ["rev-parse", "HEAD"], { cwd: repo, encoding: "utf8" }).trim();
export type FileEvidence = { file: string; status: "read"; hash: string; content: string } | { file: string; status: "unavailable"; reason: string };
export const fileEvidence = (repo: string, file: string): FileEvidence => {
  try {
    const full = realpathSync(join(repo, file));
    const rel = relative(realpathSync(repo), full);
    if (rel === ".." || rel.startsWith("../") || rel.startsWith("..\\") || isAbsolute(rel) || rel.split(/[\\/]/).some((p) => p === ".git" || p.startsWith(".env") || p === "node_modules")) throw new Error("Outside permitted repo paths");
    const info = statSync(full);
    if (!info.isFile() || info.size > 512_000) throw new Error("Not a small text file");
    const content = readFileSync(full, "utf8");
    if (content.includes("\0")) throw new Error("Binary file");
    return { file, status: "read", hash: fingerprint(content), content };
  } catch (e) {
    return { file, status: "unavailable", reason: e instanceof Error ? e.name : "unavailable" };
  }
};
export const normalize = (s: string): string => s.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
export const has = (s: string, phrase: string): boolean => normalize(s).includes(normalize(phrase));

type FactIssue = { id: string; file: string; source: string; expected: string; kind: "source-changed" | "missing-literal"; hash: string | null };
export const repoFacts = (repo: string, c: Config) => {
  const issues = c.facts.flatMap<FactIssue>((rule) => {
    const proof = fileEvidence(repo, rule.source);
    if (proof.status !== "read" || !has(proof.content, rule.expected)) return [{ id: rule.id, file: rule.source, source: rule.source, expected: rule.expected, kind: "source-changed" as const, hash: proof.status === "read" ? proof.hash : null }];
    return rule.targets.flatMap((target) => {
      const doc = fileEvidence(repo, target);
      return doc.status === "read" && has(doc.content, rule.expected) ? [] : [{ id: rule.id, file: target, source: rule.source, expected: rule.expected, kind: "missing-literal" as const, hash: doc.status === "read" ? doc.hash : null }];
    });
  });
  const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: repo, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }).split("\0").filter(Boolean);
  const inventory = tracked.filter((f) => /(^|\/)(README|PRODUCT|llms|pricing|openapi|schema|route|page|sitemap|robots|api|mcp)([./_-]|$)/i.test(f)).slice(0, 2000);
  const truth = readdirSync(repo).some((f) => f.endsWith(".tract")) ? readTruth(repo) : null;
  const productTruth = truth ? { name: truth.name, promise: truth.message, offer: truth.offer, price: truth.price, version: truth.version, facts: truth.claims.filter((c) => c.kind === "fact").map((c) => ({ id: c.id, text: c.text, source: c.source, lastConfirmation: truth.lock[c.id]?.confirmedAt ?? null })) } : null;
  return { head: headOf(repo), issues, inventory, productTruth, canonical: c.facts.map((f) => ({ ...f, sourcePresent: (() => { const e = fileEvidence(repo, f.source); return e.status === "read" && has(e.content, f.expected); })() })) };
};
