// What a business that's mostly dark could turn on, and what each would open: lines, not a grey void.

import type { SystemData } from "@core/systemread.ts";

export function Turn({ data, onStep }: { data: SystemData; onStep: (id: string) => void }) {
  const main = data.steps.filter((s) => s.route === "main");
  if (main.filter((s) => s.number).length > 1) return null;
  const by = new Map<string, typeof main>();
  for (const s of main) if (!s.number && s.connect) by.set(s.connect, [...(by.get(s.connect) ?? []), s]);
  if (!by.size) return null;
  const changes = data.constraint.why.find((w) => /changes were made/.test(w));
  return (
    <section aria-label="What would light it up" className="max-w-3xl">
      <h2 className="text-base font-medium">What would light it up</h2>
      {changes && <p className="mt-1 text-sm text-muted-foreground">{changes}</p>}
      <ol className="mt-3 divide-y divide-border border-y border-border">
        {[...by].map(([connect, steps], i) => (
          <li key={connect} className="flex flex-wrap items-baseline gap-x-6 gap-y-1 py-2.5 text-sm">
            <span className={`w-full sm:w-80 ${i === 0 ? "font-medium" : ""}`}>{connect.charAt(0).toUpperCase() + connect.slice(1)}</span>
            <span className="min-w-0 flex-1 text-muted-foreground">
              counts{" "}
              {steps.map((s, k) => (
                <span key={s.id}>
                  {k ? " and " : ""}
                  <button type="button" onClick={() => onStep(s.id)} className="rounded-item text-foreground underline decoration-border underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring/60">
                    {s.label.toLowerCase()}
                  </button>
                </span>
              ))}
            </span>
            {i === 0 && <span className="text-muted-foreground">Start here</span>}
          </li>
        ))}
      </ol>
      <p className="mt-2 text-sm text-muted-foreground">Until then, touch a step and say what you think it is. It's drawn as your guess.</p>
    </section>
  );
}
