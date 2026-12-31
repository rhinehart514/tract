// What can be done with one approach, from where it stands: pause, resume, stop, keep running, take in
// whole or in part, branch, combine with another, or use it in another business.

import { useState } from "react";
import { PART_WORDS, PARTS } from "@core/forks.ts";
import { Button } from "@/components/ui/button";
import { run, type Row } from "./data.ts";

const WORDS: Record<string, string> = { "pause-fork": "Pause", "resume-fork": "Resume", "stop-fork": "Stop", "bring-back": "Bring back", "keep-running": "Keep running", "take-in": "Take it in", branch: "Branch", "fork-idea": "Branch", combine: "Combine" };
const INPUT = "rounded-item bg-surface px-2 py-1.5 text-sm ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-ring/60";

export function ApproachDeeds({ node, space, others, businesses, done }: { node: { at: string; can: string[] }; space: string; others: Row[]; businesses: { space: string; name: string }[]; done: () => void }) {
  const [open, setOpen] = useState("");
  const [words, setWords] = useState("");
  const [parts, setParts] = useState<string[]>([]);
  const [anyway, setAnyway] = useState(false);
  const can = node.can.filter((c) => WORDS[c]);
  const send = (act: string, input: Record<string, unknown>, at = space, on: string | null = node.at) =>
    run({ space: at, act, ...(on ? { on } : {}), input }).then((r) => {
      if (!r || r.was === "refused") return;
      setOpen("");
      setWords("");
      done();
    });
  const elsewhere = businesses.filter((b) => b.space !== space);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1">
        {can.map((c) => (
          <Button key={c} size="sm" variant="outline" aria-expanded={open === c} onClick={() => (["pause-fork", "resume-fork", "bring-back"].includes(c) ? void send(c, {}) : (setOpen(open === c ? "" : c), setWords("")))}>{WORDS[c]}</Button>
        ))}
        {elsewhere.length > 0 && <Button size="sm" variant="outline" aria-expanded={open === "reuse"} onClick={() => setOpen(open === "reuse" ? "" : "reuse")}>Use in another business</Button>}
      </div>
      {open === "branch" && <NewVersion send={(input) => void send("branch", input, space, null)} />}
      {(open === "stop-fork" || open === "keep-running" || open === "fork-idea") && (
        <form className="flex gap-2" onSubmit={(e) => (e.preventDefault(), void send(open, open === "stop-fork" ? { why: words } : open === "keep-running" ? { for: words } : { how: words }))}>
          <input autoFocus required={open === "stop-fork" || open === "keep-running"} value={words} onChange={(e) => setWords(e.target.value)} aria-label={WORDS[open]} placeholder={open === "stop-fork" ? "Why it's stopped" : open === "keep-running" ? "Who this one is for" : "What should be different (or leave it to the agent)"} className={`${INPUT} min-w-0 flex-1`} />
          <Button size="sm" type="submit">{WORDS[open]}</Button>
        </form>
      )}
      {open === "take-in" && (
        <form className="space-y-2 text-sm" onSubmit={(e) => (e.preventDefault(), void send("take-in", { why: words, anyway, others: "leave", ...(parts.length ? { parts } : {}) }))}>
          <fieldset className="flex flex-wrap gap-3">
            <legend className="mb-1 text-muted-foreground">Which parts (none ticked is all of it)</legend>
            {PARTS.map((p) => (
              <label key={p} className="flex items-center gap-1.5"><input type="checkbox" checked={parts.includes(p)} onChange={() => setParts(parts.includes(p) ? parts.filter((x) => x !== p) : [...parts, p])} />{PART_WORDS[p]}</label>
            ))}
          </fieldset>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={anyway} onChange={(e) => setAnyway(e.target.checked)} />Even where the business changed since this branched off</label>
          <input value={words} onChange={(e) => setWords(e.target.value)} aria-label="Why" placeholder="Why (optional)" className={`${INPUT} w-full`} />
          <p className="text-muted-foreground">What it says becomes what the business says. You read it before it happens.</p>
          <Button size="sm" type="submit">Take it in</Button>
        </form>
      )}
      {open === "combine" && (
        <Combine options={others.filter((o) => o.space === space && o.at !== node.at).map((o) => ({ id: o.at, name: o.name }))} send={(input) => void send("combine", input)} />
      )}
      {open === "reuse" && <Choose label="Use it in" options={elsewhere.map((b) => ({ id: b.space, name: b.name }))} empty="" choose={(id) => void send("reuse", { from: node.at }, id, null)} />}
    </div>
  );
}

// A version of the business with one thing changed, so the two can be compared.
function NewVersion({ send }: { send: (input: Record<string, unknown>) => void }) {
  const [f, setF] = useState({ name: "", what: "buyer", to: "", find: "" });
  const field = (k: "name" | "to" | "find", label: string, min: number) => <input required minLength={min} aria-label={label} placeholder={label} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className={`${INPUT} w-full`} />;
  return (
    <form className="space-y-2" onSubmit={(e) => (e.preventDefault(), send({ name: f.name, [f.what]: f.to, find: f.find }))}>
      {field("name", "What to call it", 1)}
      <div className="flex gap-2">
        <select aria-label="What's different" value={f.what} onChange={(e) => setF({ ...f, what: e.target.value })} className={INPUT}>
          <option value="buyer">Different people</option>
          <option value="promise">A different promise</option>
          <option value="price">A different price</option>
        </select>
        {field("to", "What it becomes", f.what === "promise" ? 10 : f.what === "buyer" ? 3 : 1)}
      </div>
      {field("find", "Who to look for, in the words they'd use", 10)}
      <Button size="sm" type="submit">Branch</Button>
    </form>
  );
}

// Where the two differ, what the combined one says has to be said; left empty, it's asked for.
function Combine({ options, send }: { options: { id: string; name: string }[]; send: (input: Record<string, unknown>) => void }) {
  const [f, setF] = useState({ with: "", who: "", says: "" });
  if (!options.length) return <p className="text-sm text-muted-foreground">No other approach in this business.</p>;
  const field = (k: "who" | "says", label: string) => <input aria-label={label} placeholder={label} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className={`${INPUT} w-full`} />;
  return (
    <form className="space-y-2" onSubmit={(e) => (e.preventDefault(), send(Object.fromEntries(Object.entries(f).filter(([, v]) => v.trim()))))}>
      <select autoFocus required aria-label="Combine with" value={f.with} onChange={(e) => setF({ ...f, with: e.target.value })} className={`${INPUT} w-full`}>
        <option value="">Combine with…</option>
        {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
      {field("who", "Who the combined one is for, if they differ")}
      {field("says", "What it is, if they differ")}
      <Button size="sm" type="submit">Combine</Button>
    </form>
  );
}

function Choose({ label, options, empty, choose }: { label: string; options: { id: string; name: string }[]; empty: string; choose: (id: string) => void }) {
  const [id, setId] = useState("");
  if (!options.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <form className="flex gap-2" onSubmit={(e) => (e.preventDefault(), id && choose(id))}>
      <select autoFocus required aria-label={label} value={id} onChange={(e) => setId(e.target.value)} className={`${INPUT} min-w-0 flex-1`}>
        <option value="">{label}…</option>
        {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
      <Button size="sm" type="submit">{label.split(" ")[0]}</Button>
    </form>
  );
}
