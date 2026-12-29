import type { SurfaceProps } from "../types";

export function Document({ surface }: SurfaceProps) {
  return <p className="p-4 text-sm text-muted-foreground">{surface.says ?? surface.name}</p>;
}
