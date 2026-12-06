import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { createLive } from "../src/server/live.ts";
import { apply } from "../web/src/lib/changes.ts";
import { keys } from "../web/src/lib/queries.ts";

const until = async (check: () => boolean, ms = 3_000) => {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 20));
  }
};

// A person or an agent edits the .tract file by hand while the board's own save is on its way
// (ADR 0007: the file is the truth). The save answers with the board as it read it, before the
// edit; the edit must still reach the board once the save lands.
describe("a hand edit while a save is in flight", () => {
  it("reaches the live feed and the board's next read", async () => {
    const dir = mkdtempSync(join(tmpdir(), "tract-handedit-"));
    const file = join(dir, "alpha.tract");
    writeFileSync(file, "name: Coding agents\n");
    const read = () => readFileSync(file, "utf8");

    const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
    // The open board: a query someone watches, so an invalidation loads it again.
    const unwatch = new QueryObserver(qc, { queryKey: keys.workspace("alpha"), queryFn: async () => read() }).subscribe(() => undefined);
    await until(() => qc.getQueryData(keys.workspace("alpha")) === "name: Coding agents\n");

    const live = createLive({ products: async () => [{ id: "alpha", dir }], store: null, every: 50 });
    const files: string[] = [];
    const off = live.subscribe((e) => {
      if (e.kind !== "file" || !e.product) return;
      files.push(e.product);
      apply(qc, { product: e.product, kind: "file" });
    });
    await new Promise((r) => setTimeout(r, 150));

    // The save reads the board, then takes its time answering (the store's writes).
    let land: () => void = () => undefined;
    const landed = new Promise<void>((r) => (land = r));
    const answer = read();
    const save = qc
      .getMutationCache()
      .build(qc, {
        mutationKey: keys.save("alpha"),
        mutationFn: async () => {
          await landed;
          return answer;
        },
        onSuccess: (w: string) => qc.setQueryData(keys.workspace("alpha"), w),
      })
      .execute(undefined);

    writeFileSync(file, read().replace("name: Coding agents\n", "name: Coding agents by Claude\n"));
    // The feed says the file changed while the save is still out.
    await until(() => files.includes("alpha"));
    expect(qc.isMutating({ mutationKey: keys.save("alpha") })).toBe(1);
    land();
    await save;

    await until(() => qc.getQueryData(keys.workspace("alpha")) === "name: Coding agents by Claude\n");
    off();
    unwatch();
    live.close();
  });
});
