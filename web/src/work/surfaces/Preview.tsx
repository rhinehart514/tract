import type { SurfaceProps } from "../types";

export function Preview({ surface }: SurfaceProps) {
  return <p className="p-4 text-sm text-muted-foreground">{surface.says ?? surface.name}</p>;
}
