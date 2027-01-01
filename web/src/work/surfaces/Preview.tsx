// The real thing before anyone else sees it: a page, an offer, an email or a live site, at a desk's
// width or a phone's, scaled to fit and clickable. Pointing at a part picks it, so the person can say
// what to change about it. The version before is a press away.

import { ExternalLink, Monitor, MousePointerClick, Smartphone } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Thing } from "@protocol/types.ts";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { pickKey, type SurfaceProps } from "../types";
import { useHtml } from "./Made";
import { Locked } from "./Made.Locked";
import { framable, inside, shownInside, useVersions, type Version } from "./Preview.data";

const WIDE = 1280;
const PHONE = 390;

export function Preview(p: SurfaceProps) {
  const { surface, at, things, width, height, picked, onPick } = p;
  const html = useHtml(at, surface.html, surface.long);
  const copy: Thing | undefined = things.find((t) => t.kind === "copy");
  const version = useMemo<Version | null>(() => {
    if (surface.html !== undefined || surface.long) return html === undefined ? null : { html };
    if (surface.url) return { url: surface.url };
    return copy ? { title: copy.name, body: copy.more?.[0] ?? copy.says } : null;
  }, [html, surface.html, surface.long, surface.url, copy]);
  const before = useVersions(at, version);
  const [old, setOld] = useState(false);
  const [size, setSize] = useState<"desk" | "phone" | null>(null);
  const [point, setPoint] = useState(false);
  const [okay, setOkay] = useState(false);
  const shown = old && before ? before : version;

  const isPhone = (size ?? (width < 520 ? "phone" : "desk")) === "phone";
  const frame = isPhone ? PHONE : WIDE;
  const room = { w: Math.max(120, width), h: Math.max(80, height - 44) };
  const scale = Math.min(1, room.w / frame);
  const inner = { w: frame, h: Math.round(room.h / scale) };

  // The parts of this surface that are picked, as the frame knows them.
  const parts = useMemo(() => [...picked].flatMap((k) => (k.startsWith(`${at}#el:`) ? [k.slice(at.length + 4)] : [])), [picked, at]);
  const onPointed = useCallback((part: string, name: string, more: boolean) => onPick({ at, name: `“${name}” in ${surface.name}`, part: `el:${part}` }, more), [at, surface.name, onPick]);
  const done = useCallback(() => setPoint(false), []);
  useEffect(() => {
    if (!p.active) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && point) {
        e.stopPropagation();
        setPoint(false);
      }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [p.active, point]);

  if (!shown)
    return surface.html !== undefined || surface.long ? (
      <Skeleton className="m-4 h-24 rounded-tile" />
    ) : (
      <p className="px-4 py-3 text-sm text-muted-foreground">Nothing to see yet.</p>
    );

  const site = "url" in shown ? framable(shown.url, window.location) : null;
  const pointable = "html" in shown;
  // Words with nothing to flip between have no controls, so no empty strip above them.
  const bare = "body" in shown && !before;
  return (
    <div className="flex flex-col" style={{ width, height }}>
      <div className={cn("flex h-11 shrink-0 items-center gap-2 px-3", bare && "hidden")}>
        {"url" in shown ? (
          <a href={shown.url} target="_blank" rel="noreferrer noopener" className="flex min-w-0 items-center gap-1 rounded-item px-1 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:min-h-11">
            <span className="truncate">{shown.url.replace(/^https?:\/\//, "")}</span>
            <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
            <span className="sr-only">Open in a new tab</span>
          </a>
        ) : (
          pointable && (
            <Tooltip label="Point at a part">
              <Button size="sm" variant={point ? "secondary" : "ghost"} aria-pressed={point} aria-label="Point at a part" className="pointer-coarse:min-h-11" onClick={() => setPoint(!point)}>
                <MousePointerClick />
                {width >= 480 && "Point"}
              </Button>
            </Tooltip>
          )
        )}
        <span className="ml-auto flex shrink-0 items-center gap-2">
          {before && <SegmentedControl label="Which version" value={old ? "before" : "now"} onValueChange={(v) => setOld(v === "before")} options={[{ value: "before", label: "Before" }, { value: "now", label: "Now" }]} />}
          {!("body" in shown) && (
            <span role="group" aria-label="Width" className="flex">
              {(
                [
                  ["desk", "Desktop width", Monitor],
                  ["phone", "Phone width", Smartphone],
                ] as const
              ).map(([id, label, Icon]) => (
                <Tooltip key={id} label={label}>
                  <Button size="icon" variant="ghost" aria-label={label} aria-pressed={isPhone === (id === "phone")} className="size-8 aria-pressed:bg-muted aria-pressed:text-foreground pointer-coarse:size-11" onClick={() => setSize(id)}>
                    <Icon />
                  </Button>
                </Tooltip>
              ))}
            </span>
          )}
        </span>
      </div>
      <div className={cn("relative min-h-0 flex-1 overflow-hidden", !bare && "border-t border-border")}>
        {"body" in shown ? (
          <Words p={p} title={shown.title} body={shown.body} />
        ) : (
          <div className={cn("mx-auto", isPhone && room.w > PHONE && "box-content border-x border-border")} style={{ width: inner.w * scale, height: room.h }}>
            <div className="origin-top-left" style={{ width: inner.w, height: inner.h, transform: `scale(${scale})` }}>
              {"html" in shown ? (
                <Locked key={old ? "before" : "now"} html={shown.html} title={`${surface.name}, a preview`} bare point={point && !old} picked={parts} onPointed={onPointed} onPointDone={done} width={inner.w} height={inner.h} />
              ) : site && !okay && !shownInside.has(site) ? (
                <div className="flex flex-col items-start gap-3 p-4">
                  <p className="text-sm text-foreground">{inside(site) ? "This one is on your own network." : "The live page isn't loaded here until you ask. Some sites won't show inside another page; the link above opens it."}</p>
                  <Button size="sm" variant="secondary" className="pointer-coarse:min-h-11" onClick={() => { shownInside.add(site); setOkay(true); }}>Show it here</Button>
                </div>
              ) : site ? (
                // A real site needs its own origin to work; it isn't Tract's, and it can't move this page.
                <iframe src={site} title={`${surface.name}, the live site`} sandbox="allow-scripts allow-same-origin allow-forms" referrerPolicy="no-referrer" style={{ width: inner.w, height: inner.h, border: 0, display: "block" }} />
              ) : (
                <p className="p-4 text-sm text-muted-foreground">Tract won’t frame this address.</p>
              )}
            </div>
          </div>
        )}
        {"url" in shown && site && (okay || shownInside.has(site)) && (
          // Whether a site refuses to be framed can't be read from outside it, so the way out is always here.
          <a href={site} target="_blank" rel="noreferrer noopener" className="absolute right-2 bottom-2 rounded-item bg-background px-3 py-1.5 text-xs shadow-float ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-selection">
            Blank? Open it
          </a>
        )}
      </div>
    </div>
  );
}

// An email, a post, an offer: its own words, each paragraph a part that can be picked.
function Words({ p, title, body }: { p: SurfaceProps; title: string; body: string }) {
  const paragraphs = body.split(/\n{2,}/).filter((x) => x.trim());
  const part = (id: string, text: string, className: string) => (
    <button
      key={id}
      type="button"
      aria-pressed={p.picked.has(pickKey({ at: p.at, part: id }))}
      onClick={(e) => p.onPick({ at: p.at, name: `“${text.slice(0, 60)}” in ${p.surface.name}`, part: id }, e.shiftKey || e.metaKey)}
      className={cn("-mx-2 block w-[calc(100%+1rem)] rounded-item px-2 py-1 text-left whitespace-pre-wrap wrap-anywhere outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection aria-pressed:ring-2 aria-pressed:ring-selection", className)}
    >
      {text}
    </button>
  );
  return (
    <article aria-label={title} className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[36rem] space-y-2 px-5 py-4">
        {part("line:title", title, "text-base font-medium")}
        {paragraphs.map((x, i) => part(`line:${i}`, x, "text-sm leading-relaxed"))}
      </div>
    </article>
  );
}
