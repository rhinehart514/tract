// A card on a phone, as a sheet: its inspector, then what you asked Claude about it, then the box to
// ask. The same turns and the same box as the Claude tab (board/Thread.tsx, board/Composer.tsx).

import { useState } from "react";
import type { AgentRequest, Architecture } from "@core/types.ts";
import { api } from "@/lib/api";
import { Composer, type Mentionable } from "./board/Composer";
import { Turns } from "./board/Thread";

export function AgentThread({
  product,
  runner,
  requests,
  arch,
  selection,
  candidates,
  onChanged,
  rundown,
  placeholder,
}: {
  // What's selected, explained, with action buttons that ask Claude.
  rundown: (ask: (instruction: string, asked?: string) => void, busy: boolean) => React.ReactNode;
  placeholder: string;
  product: string;
  runner: string | null;
  requests: AgentRequest[];
  arch: Architecture;
  selection: string[];
  candidates: Mentionable[];
  onChanged: () => void;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const running = requests.filter((r) => r.status === "running");
  // `asked` is what the person sees in the thread; the instruction is what Claude is told.
  const ask = (instruction: string, sel: string[], asked = "") =>
    api.request(product, sel, instruction, asked).then(onChanged, (e: Error) => setError(e.message));
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto pb-4">
        {rundown((i, asked) => void ask(i, selection, asked), running.length > 0)}
        <div className="px-4">
          <Turns requests={requests} arch={arch} runner={runner} onChanged={onChanged} onError={setError} />
        </div>
      </div>
      {error && (
        <p role="alert" className="px-4 text-sm text-destructive">
          {error}
        </p>
      )}
      <Composer
        value={text}
        onChange={setText}
        placeholder={placeholder}
        scope={candidates.filter((c) => selection.includes(c.id))}
        candidates={candidates}
        busy={running.length > 0}
        onSend={(t, named, stop) => {
          setText("");
          void Promise.all(stop ? running.map((r) => api.cancelRequest(r.id)) : []).then(() => ask(t, [...new Set([...selection, ...named])], t));
        }}
      />
    </div>
  );
}
