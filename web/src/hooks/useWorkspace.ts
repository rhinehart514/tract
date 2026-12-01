// One product's architecture on one branch, with optimistic saves: edits show at
// once and roll back with an error if the server refuses them.

import { useCallback, useEffect, useState } from "react";
import type { Architecture, Workspace } from "@core/types.ts";
import { api } from "@/lib/api";

export function useWorkspace(product: string | null, branch: string) {
  const [ws, setWs] = useState<Workspace | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!product) return;
    let live = true;
    api
      .workspace(product, branch)
      .then((w) => {
        if (!live) return;
        setWs(w);
        setError(null);
      })
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [product, branch, nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);

  const save = useCallback(
    (architecture: Architecture) => {
      if (!product || !ws) return;
      const before = ws;
      setWs({ ...ws, architecture });
      api
        .saveArchitecture(product, branch, architecture)
        .then((w) => {
          setWs(w);
          setError(null);
        })
        .catch((e: Error) => {
          setWs(before);
          setError(e.message);
        });
    },
    [product, branch, ws],
  );

  const current = ws && ws.product === product && ws.branch === branch ? ws : null;
  return { ws: current, error, reload, save, setError };
}
