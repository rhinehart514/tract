// Correcting how it works by touching it: how it earns, the price, the aim. Each save is one want.

import { useState, type FormEvent, type ReactNode } from "react";
import type { SystemData } from "@core/systemread.ts";
import { SHAPE_WORD, SHAPES } from "@core/system.ts";
import { say } from "../system/say.ts";

export const FIELD = "min-w-0 rounded-tile bg-surface px-3 py-2 text-sm ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:text-base";
export const SOLID = "rounded-full bg-primary px-4 py-2 text-sm whitespace-nowrap text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 disabled:opacity-40";
export const QUIET = "rounded-full px-3 py-2 text-sm whitespace-nowrap outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60";

export function Box({ title, children, onSubmit, onClose }: { title: string; children: ReactNode; onSubmit: () => Promise<string | null>; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const ok = await onSubmit();
    setBusy(false);
    if (ok !== null) onClose();
  };
  return (
    <form onSubmit={(e) => void submit(e)} onKeyDown={(e) => e.key === "Escape" && onClose()} aria-label={title} className="flex w-full max-w-xl flex-wrap items-center gap-2 rounded-panel bg-background p-3 shadow-float">
      <p className="w-full px-1 text-sm font-medium">{title}</p>
      {children}
      <span className="ml-auto flex gap-1">
        <button type="button" onClick={onClose} className={QUIET}>
          Cancel
        </button>
        <button type="submit" disabled={busy} className={SOLID}>
          Save
        </button>
      </span>
    </form>
  );
}

export function EarnsForm({ data, onClose }: { data: SystemData; onClose: () => void }) {
  const [shape, setShape] = useState(data.earns.shape);
  const [price, setPrice] = useState(data.earns.price ? String(data.earns.price.amount) : "");
  const [per, setPer] = useState(data.earns.price?.per ?? "once");
  return (
    <Box title="How it makes money" onClose={onClose} onSubmit={() => say(data.space, "set-system", { earns: shape, ...(Number(price) > 0 ? { price: Number(price), per } : {}) })}>
      <select aria-label="How it earns" autoFocus value={shape} onChange={(e) => setShape(e.target.value as typeof shape)} className={`${FIELD} flex-1 basis-56`}>
        {SHAPES.map((s) => (
          <option key={s} value={s}>
            {SHAPE_WORD[s]}
          </option>
        ))}
      </select>
      <label className="flex items-center gap-1 text-sm">
        $
        <input aria-label="Price in dollars" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d.]/g, ""))} placeholder="price" className={`${FIELD} w-24`} />
      </label>
      <select aria-label="How often" value={per} onChange={(e) => setPer(e.target.value as typeof per)} className={FIELD}>
        <option value="once">once</option>
        <option value="month">a month</option>
        <option value="year">a year</option>
      </select>
    </Box>
  );
}

export function AimForm({ data, onClose }: { data: SystemData; onClose: () => void }) {
  const [says, setSays] = useState(data.aim?.says ?? "");
  const [by, setBy] = useState(data.aim?.date ?? "");
  return (
    <Box title="What you're aiming for" onClose={onClose} onSubmit={async () => (says.trim().length < 3 ? null : say(data.space, "aim", { says: says.trim(), ...(by ? { by } : {}) }))}>
      <input aria-label="The aim" autoFocus value={says} onChange={(e) => setSays(e.target.value)} placeholder="$5,000 a month, 10 sold, 500 weekly visitors" className={`${FIELD} flex-1 basis-64`} />
      <label className="flex items-center gap-1 text-sm text-muted-foreground">
        by
        <input type="date" aria-label="By when" value={by} onChange={(e) => setBy(e.target.value)} className={FIELD} />
      </label>
    </Box>
  );
}
