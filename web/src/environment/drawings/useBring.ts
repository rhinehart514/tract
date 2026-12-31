// Anything from outside, dropped or pasted onto the bench: a file is read here into words, a link is
// read by Tract, and either comes in as rows to work with (docs/adr/0044). The file never leaves.

import { useEffect, useRef, useState } from "react";
import { ask, why } from "@/work/ask";
import { ACCEPT, wordsOf } from "@/work/files";
import { note } from "../../lab/shell/ctx";

export { ACCEPT };

export const useBring = (space: string, on: string) => {
  const [over, setOver] = useState(false);
  const one = async (input: Record<string, unknown>) => {
    const out = await ask({ space, act: "import", on, input });
    note((out.was === "done" ? out.says : why(out)).replace(/\s*\S+\/surface\/\S+/g, ""), out.was !== "done");
  };
  const link = (url: string) => {
    note("Reading it");
    void one({ url }).catch((e: Error) => note(e.message, true));
  };
  const files = (list: File[]) => {
    if (!list.length) return;
    note(list.length === 1 ? `Opening ${list[0]?.name ?? "it"}` : `Opening ${list.length} files`);
    void (async () => {
      // Each stands on its own: one that can't be read is said, and the rest still come in. It's said
      // last, so what came in after it doesn't write over it.
      const not: string[] = [];
      for (const f of list) {
        try {
          for (const w of await wordsOf(f)) {
            await one({ name: w.name, text: w.text, ...(w.part ? { part: true } : {}) });
            if (w.left) not.push(w.left);
          }
        } catch (e) {
          not.push(`${f.name}: ${(e as Error).message}`);
        }
      }
      if (not.length) note(not.join(" "), true);
    })();
  };
  const latest = useRef(files);
  useEffect(() => {
    latest.current = files;
  });
  useEffect(() => {
    // Cells copied from a spreadsheet carry a picture of themselves too: the words are what's wanted.
    const paste = (e: ClipboardEvent) => {
      const got = [...(e.clipboardData?.files ?? [])];
      if (!got.length || e.clipboardData?.getData("text/plain")) return;
      e.preventDefault();
      latest.current(got);
    };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, []);
  const carries = (e: React.DragEvent) => e.dataTransfer.types.includes("Files") || e.dataTransfer.types.includes("text/uri-list");
  return {
    over,
    files,
    zone: {
      onDragOver: (e: React.DragEvent) => {
        if (!carries(e)) return;
        e.preventDefault();
        setOver(true);
      },
      onDragLeave: (e: React.DragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      },
      onDrop: (e: React.DragEvent) => {
        setOver(false);
        if (!carries(e)) return;
        e.preventDefault();
        const got = [...e.dataTransfer.files];
        const url = e.dataTransfer.getData("text/uri-list").split("\n").find((l) => /^https?:/i.test(l))?.trim();
        if (got.length) files(got);
        else if (url) link(url);
      },
    },
  };
};
