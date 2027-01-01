// An outside tool's own logo, on a small white tile with a hairline, wherever Cofork names one: in a
// picture of a business, a box of a drawing, a row. Which tool it is, is src/core/brands.ts. One that
// isn't known gets a plain icon, never a made-up logo. The files are in the app, so nothing is fetched.

import { AtSign, Database, Globe, Plug, Smartphone, Terminal, type LucideIcon } from "lucide-react";
import { createElement } from "react";
import type { BrandId, Uses } from "@core/brands.ts";
import { cn } from "@/lib/utils";

const FILES = import.meta.glob<string>("./files/*.svg", { query: "?url&no-inline", import: "default", eager: true });
export const logoOf = (brand: BrandId): string | undefined => FILES[`./files/${brand}.svg`];

export function Logo({ brand, className }: { brand: BrandId; className?: string }) {
  return <img src={logoOf(brand)} alt="" draggable={false} decoding="async" className={cn("size-4 shrink-0 object-contain select-none", className)} />;
}

const PLAIN: [RegExp, LucideIcon][] = [[/database|sql/i, Database], [/purchases|phone|app$/i, Smartphone], [/mail/i, AtSign], [/^[\w-]+(\.[\w-]+)+$/, Globe], [/command|program|cli/i, Terminal]];
export const plainIcon = (name: string): LucideIcon => PLAIN.find(([r]) => r.test(name))?.[1] ?? Plug;

const SIZE = { sm: ["size-5 rounded-sm", "size-3.5"], md: ["size-8 rounded-item", "size-4.5"], lg: ["size-11 rounded-tile", "size-6"] } as const;
export type TileSize = keyof typeof SIZE;
// What's on it says nothing to a screen reader: its name is always beside it, or on what holds it.
export function LogoTile({ brand, name = "", icon, size = "md", gap = false, className }: { brand: BrandId | null; name?: string; icon?: LucideIcon; size?: TileSize; gap?: boolean; className?: string }) {
  const [tile, mark] = SIZE[size];
  return (
    <span aria-hidden="true" data-logo={brand ?? undefined} className={cn("grid shrink-0 place-items-center bg-background", tile, gap ? "border border-dashed border-muted-foreground/60" : "ring-1 ring-border", className)}>
      {brand ? <Logo brand={brand} className={mark} /> : createElement(icon ?? plainIcon(name), { className: cn(mark, "text-muted-foreground"), strokeWidth: 1.6 })}
    </span>
  );
}

// Several at once, each overlapping the one before it, and how many more.
export function LogoRow({ uses, most = 4, size = "sm", className }: { uses: Pick<Uses, "brand" | "name">[]; most?: number; size?: TileSize; className?: string }) {
  if (!uses.length) return null;
  const shown = uses.length > most ? uses.slice(0, most - 1) : uses;
  return (
    <span aria-hidden="true" className={cn("flex shrink-0 items-center gap-1", className)}>
      {shown.map((u) => <LogoTile key={u.name} brand={u.brand} name={u.name} size={size} />)}
      {uses.length > shown.length && <span className="text-xs tabular-nums">+{uses.length - shown.length}</span>}
    </span>
  );
}
