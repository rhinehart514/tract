// One product's workspace, with optimistic saves of the board: edits show at once
// and roll back with an error if the server refuses them.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import { rebase } from "@core/architecture.ts";
import type { Architecture, Workspace } from "@core/types.ts";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";

// Saves go one at a time, in order: two in flight can land out of order and the older one
// would win on disk. Each carries the board it was made on, so the server writes only what
// it changed. Edits made while a save is in flight go out together as the next one. Only the newest
// save's answer is shown.
let saves = 0;
const nextSave = () => ++saves;
const lastSave = () => saves;

// `by: "tract"`: the app made this edit on its own (the first-open layout); Activity credits Tract.
type Save = { product: string; architecture: Architecture; base: Architecture; by?: "tract" };

export function useWorkspace(product: string | null) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: keys.workspace(product ?? ""),
    queryFn: () => api.workspace(product ?? ""),
    enabled: product !== null,
  });
  // A save's failure, until the next save lands.
  const [saveError, setSaveError] = useState<string | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  // The save waiting its turn. Edits that land while another save is in flight join it: it goes out
  // once, carrying the oldest base and the newest board, so a burst of nudges is one write.
  const next = useRef<(Save & { run?: Promise<Workspace> }) | null>(null);

  const mutation = useMutation({
    mutationKey: keys.save(product ?? ""),
    // Waits for the save before it; runs even if that one failed.
    mutationFn: ({ product: p, architecture, base, by }: Save) => {
      const waiting = next.current;
      if (waiting?.run && waiting.product === p) {
        waiting.architecture = architecture;
        // Joined with one of yours, it's yours.
        if (by !== waiting.by) delete waiting.by;
        return waiting.run;
      }
      const mine: Save & { run?: Promise<Workspace> } = { product: p, architecture, base, ...(by ? { by } : {}) };
      // Once it starts, later edits wait for the next save.
      const go = () => {
        if (next.current === mine) next.current = null;
        return api.saveArchitecture(mine.product, mine.architecture, mine.base, mine.by);
      };
      const run = queue.current.then(go, go);
      mine.run = run;
      next.current = mine;
      queue.current = run;
      return run;
    },
    onMutate: async ({ product: p, architecture, base }: Save) => {
      const mine = nextSave();
      // A load already on its way would land on top of the edit.
      await qc.cancelQueries({ queryKey: keys.workspace(p) });
      const before = qc.getQueryData<Workspace>(keys.workspace(p));
      if (before) qc.setQueryData<Workspace>(keys.workspace(p), { ...before, architecture: rebase(before.architecture, base, architecture) });
      return { mine, before };
    },
    onSuccess: (w, { product: p }, ctx) => {
      if (ctx.mine !== lastSave()) return;
      qc.setQueryData(keys.workspace(p), w);
      setSaveError(null);
    },
    onError: (e, { product: p }) => {
      setSaveError(e.message);
      // Show what the server really has.
      void qc.invalidateQueries({ queryKey: keys.workspace(p) });
    },
  });
  const { mutateAsync } = mutation;

  const ws = query.data && query.data.product === product ? query.data : null;

  const save = useCallback(
    // `base` is the board the edit was made on. Resolves once the server has it (or refused it).
    (architecture: Architecture, base: Architecture, by?: "tract"): Promise<void> => {
      if (!product || !ws) return Promise.resolve();
      return mutateAsync({ product, architecture, base, ...(by ? { by } : {}) }).then(
        () => undefined,
        () => undefined,
      );
    },
    [product, ws, mutateAsync],
  );

  const { refetch } = query;
  const reload = useCallback(() => {
    if (product) void refetch();
  }, [product, refetch]);

  // A refused save, or a load that failed (a broken .tract file) until one succeeds.
  return { ws, error: saveError ?? query.error?.message ?? null, reload, save };
}
