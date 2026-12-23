// Your notes under the branches: thinking, never truth. They live in a JSON Canvas file beside the
// .tract file (`<product>.canvas`), so Obsidian and any agent can open them, and an edit made there
// shows here within a few seconds. Shown as cards in reading order; where a note sits in the file,
// its groups and its lines stay as they are.

import { EMPTY_CANVAS, noteId, type CanvasNode, type JsonCanvas } from "@core/scratch.ts";
import { X } from "@/components/ui/icons";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";

const NOTE = { width: 220, height: 120, gap: 20 };

export function Notes({ product }: { product: string }) {
  const [scratch, setScratch] = useState<JsonCanvas>(EMPTY_CANVAS);
  // The newest notes, ahead of React's next render: every edit builds on this, and every save sends it.
  const latest = useRef<JsonCanvas>(EMPTY_CANVAS);
  const put = useCallback((next: JsonCanvas) => {
    latest.current = next;
    setScratch(next);
  }, []);
  const version = useRef("");
  const dirty = useRef(false);
  const [editing, setEditing] = useState<string | null>(null);
  const loadScratch = useCallback(
    () =>
      api.scratch(product).then(
        (r) => {
          if (dirty.current) return;
          version.current = r.version;
          put(r.canvas);
        },
        () => undefined,
      ),
    [product, put],
  );
  useEffect(() => {
    void loadScratch();
    // The file is yours too: an edit in Obsidian or by an agent shows up here within a few seconds.
    const t = setInterval(() => void loadScratch(), 4000);
    return () => clearInterval(t);
  }, [loadScratch]);
  // One write at a time, each on the version the last one returned: an edit made while a write is out
  // waits for it instead of racing it into a refusal. Only a change from elsewhere is refused.
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const writing = useRef(false);
  const again = useRef(false);
  const flush = useCallback(async () => {
    if (writing.current) {
      again.current = true;
      return;
    }
    writing.current = true;
    try {
      do {
        again.current = false;
        version.current = (await api.writeScratch(product, latest.current, version.current)).version;
      } while (again.current);
      dirty.current = false;
    } catch (e) {
      dirty.current = false;
      toast.show((e as Error).message);
      void loadScratch();
    } finally {
      writing.current = false;
    }
  }, [product, loadScratch]);
  const save = useCallback(
    (next: JsonCanvas) => {
      put(next);
      dirty.current = true;
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => void flush(), 500);
    },
    [put, flush],
  );
  const change = (id: string, patch: Partial<CanvasNode>) => {
    const s = latest.current;
    save({ ...s, nodes: s.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)) });
  };
  const removeNote = (id: string) => {
    const s = latest.current;
    save({ ...s, nodes: s.nodes.filter((n) => n.id !== id), edges: s.edges.filter((e) => e.fromNode !== id && e.toNode !== id) });
    setEditing(null);
  };

  const add = () => {
    // Under the lowest note in the file, so it covers nothing when the file is opened as a canvas.
    const s = latest.current;
    const y = s.nodes.length ? Math.round(Math.max(...s.nodes.map((n) => n.y + n.height))) + NOTE.gap : 0;
    const n: CanvasNode = { id: noteId(), type: "text", x: s.nodes[0]?.x ?? 0, y, width: NOTE.width, height: NOTE.height, text: "" };
    save({ ...s, nodes: [...s.nodes, n] });
    setEditing(n.id);
  };
  const shown = scratch.nodes.filter((n) => n.type !== "group");
  return (
    <section aria-label="Your notes" className="space-y-2">
      <div className="flex items-center gap-2 px-1">
        <h2 className="flex-1 text-sm font-medium">Your notes</h2>
        <Button size="sm" variant="ghost" onClick={add}>
          Add a note
        </Button>
      </div>
      {shown.length > 0 && (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] items-start gap-3">
          {shown.map((n) => (
            <li key={n.id}>
              <Note node={n} editing={editing === n.id} onEdit={() => setEditing(n.id)} onText={(text) => change(n.id, { text })} onDone={() => setEditing((e) => (e === n.id ? null : e))} onRemove={() => removeNote(n.id)} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Note({ node: n, editing, onEdit, onText, onDone, onRemove }: { node: CanvasNode; editing: boolean; onEdit: () => void; onText: (t: string) => void; onDone: () => void; onRemove: () => void }) {
  const words = (n.type === "text" ? n.text : n.type === "link" ? n.url : n.file) ?? "";
  const label = `Your note: ${words.slice(0, 60) || "empty"}`;
  return (
    <div className="group relative rounded-item bg-(--note) text-sm text-(--note-ink) shadow-card">
      {editing ? (
        <div className="p-3">
          <NoteEditor initial={n.text ?? ""} onText={onText} onDone={onDone} />
        </div>
      ) : n.type === "text" ? (
        <button type="button" aria-label={label} onClick={onEdit} className="block w-full rounded-item p-3 pr-9 text-left leading-snug break-words whitespace-pre-wrap outline-none focus-visible:ring-2 focus-visible:ring-selection">
          {words || "Empty note"}
        </button>
      ) : (
        <p aria-label={label} className="p-3 pr-9 leading-snug break-words">
          {words}
        </p>
      )}
      {!editing && (
        <button type="button" aria-label={`Delete the note: ${words.slice(0, 60) || "empty"}`} onClick={onRemove} className="absolute top-1.5 right-1.5 grid size-7 place-items-center rounded-full text-(--note-ink)/60 outline-none hover:text-(--note-ink) focus-visible:ring-2 focus-visible:ring-selection">
          <X className="size-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

// Mounted only while writing, so it starts from the note's words as they are now.
function NoteEditor({ initial, onText, onDone }: { initial: string; onText: (t: string) => void; onDone: () => void }) {
  const [text, setText] = useState(initial);
  // Leaving the view closes the editor without a blur: what was typed is kept on the way out too.
  const words = useRef({ text: initial, onText });
  useEffect(() => {
    words.current = { text, onText };
  });
  useEffect(
    () => () => {
      if (words.current.text !== initial) words.current.onText(words.current.text);
    },
    [initial],
  );
  return (
    <textarea
      aria-label="Your note"
      autoFocus
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        if (text !== initial) onText(text);
        words.current = { text: initial, onText };
        onDone();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") (e.target as HTMLTextAreaElement).blur();
      }}
      placeholder="A thought, a question, a next step"
      className="min-h-20 w-full flex-1 resize-none bg-transparent leading-snug outline-none placeholder:text-(--note-ink)/50"
    />
  );
}
