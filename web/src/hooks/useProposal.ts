// An agent's branch, shown as changes on production. Keeping a change writes it
// into production (a person's click); skipping one takes it out of the branch.
// Keep all merges; discard deletes the branch.

import { useCallback, useEffect, useMemo, useState } from "react";
import { overlay, type Ghost } from "@core/architecture.ts";
import type { ArchNode, Architecture, Branch, Workspace } from "@core/types.ts";
import { api } from "@/lib/api";

export type Proposal = {
  branch: Omit<Branch, "architecture">;
  arch: Architecture;
  ghosts: Record<string, Ghost>;
  ghostEdges: Set<string>;
  next: Architecture;
  index: number;
  count: number;
};

const touching = (id: string) => (e: { from: string; to: string }) => e.from === id || e.to === id;

export function useProposal(ws: Workspace | null, active: boolean, save: (a: Architecture) => void, onDone: () => void) {
  // Agent branches, newest answered request first.
  const names = useMemo(() => {
    if (!ws || ws.branch !== "production") return [];
    const agentBranches = ws.branches.filter((b) => b.createdBy !== "you").map((b) => b.name);
    const order = ws.requests.flatMap((r) => (r.status === "done" ? [/branch ([a-z0-9-]+)/.exec(r.response)?.[1] ?? ""] : []));
    return [...agentBranches].sort((a, b) => (order.indexOf(a) === -1 ? 999 : order.indexOf(a)) - (order.indexOf(b) === -1 ? 999 : order.indexOf(b)));
  }, [ws]);
  const [pick, setPick] = useState(0);
  const name = names[Math.min(pick, names.length - 1)] ?? null;
  const [next, setNext] = useState<{ name: string; arch: Architecture } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!ws || !name || !active) return;
    let live = true;
    api
      .workspace(ws.product, name)
      .then((w) => live && (setNext({ name, arch: w.architecture }), setError(null)))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [ws, name, active, nonce]);

  const proposal: Proposal | null = useMemo(() => {
    if (!ws || !name || !next || next.name !== name) return null;
    const branch = ws.branches.find((b) => b.name === name);
    if (!branch) return null;
    const o = overlay(ws.architecture, next.arch, branch.since);
    return { branch, arch: o.arch, ghosts: o.ghosts, ghostEdges: o.ghostEdges, next: next.arch, index: names.indexOf(name), count: names.length };
  }, [ws, name, next, names]);

  const fail = (e: Error) => setError(e.message);
  const saveBranch = useCallback(
    (a: Architecture) => {
      if (!ws || !name) return;
      setNext({ name, arch: a });
      api.saveArchitecture(ws.product, name, a).then(() => setNonce((n) => n + 1), fail);
    },
    [ws, name],
  );

  const keep = (id: string) => {
    if (!ws || !proposal) return;
    const prod = ws.architecture;
    const g = proposal.ghosts[id];
    const theirs = proposal.next.nodes.find((n) => n.id === id);
    if (g === "new" && theirs) {
      const nodes = [...prod.nodes, theirs];
      const ids = new Set(nodes.map((n) => n.id));
      const edges = [...prod.edges, ...proposal.next.edges.filter(touching(id)).filter((e) => ids.has(e.from) && ids.has(e.to))];
      save({ nodes, edges });
    } else if (g === "removed") save({ nodes: prod.nodes.filter((n) => n.id !== id), edges: prod.edges.filter((e) => !touching(id)(e)) });
    else if (g === "changed" && theirs) save({ ...prod, nodes: prod.nodes.map((n): ArchNode => (n.id === id ? { ...theirs, at: n.at } : n)) });
  };

  const skip = (id: string) => {
    if (!ws || !proposal) return;
    const b = proposal.next;
    const g = proposal.ghosts[id];
    const mine = ws.architecture.nodes.find((n) => n.id === id);
    if (g === "new") saveBranch({ nodes: b.nodes.filter((n) => n.id !== id), edges: b.edges.filter((e) => !touching(id)(e)) });
    else if (g === "removed" && mine) {
      const nodes = [...b.nodes, mine];
      const ids = new Set(nodes.map((n) => n.id));
      saveBranch({ nodes, edges: [...b.edges, ...ws.architecture.edges.filter(touching(id)).filter((e) => ids.has(e.from) && ids.has(e.to))] });
    } else if (g === "changed" && mine) saveBranch({ ...b, nodes: b.nodes.map((n) => (n.id === id ? mine : n)) });
  };

  const keepAll = () => ws && name && api.merge(ws.product, name).then(onDone, fail);
  const discard = () => ws && name && api.dropBranch(ws.product, name).then(onDone, fail);
  const step = () => setPick((p) => (p + 1) % Math.max(1, names.length));
  const show = (branch: string) => names.includes(branch) && setPick(names.indexOf(branch));

  return { proposal, error, keep, skip, keepAll, discard, step, show };
}
