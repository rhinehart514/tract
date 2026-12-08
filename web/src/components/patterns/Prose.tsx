// Claude's words, with the little markdown it writes: paragraphs, - and 1. lists, **bold**, *italic*, `code`
// and [links](https://...). Nothing else is parsed, and nothing is ever set as HTML.

import { Fragment, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const INLINE = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g;

function inline(text: string): ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) return <strong key={i} className="font-medium">{part.slice(2, -2)}</strong>;
    if (/^\*[^*]/.test(part) && part.endsWith("*") && part.length > 2) return <em key={i}>{part.slice(1, -1)}</em>;
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) return <code key={i} className="rounded-[4px] bg-muted px-1 font-mono text-[0.92em]">{part.slice(1, -1)}</code>;
    const link = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(part);
    if (link) return <a key={i} href={link[2]} target="_blank" rel="noreferrer" className="underline decoration-border underline-offset-2 hover:decoration-foreground">{link[1]}</a>;
    return <Fragment key={i}>{part}</Fragment>;
  });
}

export function Prose({ text, className }: { text: string; className?: string }) {
  const blocks = text.trim().split(/\n{2,}/);
  return (
    <div className={cn("max-w-[65ch] space-y-2", className)}>
      {blocks.map((b, i) => {
        const lines = b.split("\n");
        const bullet = lines.every((l) => /^\s*[-*•]\s+/.test(l));
        const numbered = lines.every((l) => /^\s*\d+[.)]\s+/.test(l));
        if (bullet || numbered) {
          const List = numbered ? "ol" : "ul";
          return (
            <List key={i} className={cn("space-y-1 pl-4", numbered ? "list-decimal" : "list-disc", "marker:text-muted-foreground")}>
              {lines.map((l, j) => (
                <li key={j}>{inline(l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, ""))}</li>
              ))}
            </List>
          );
        }
        return (
          <p key={i} className="whitespace-pre-wrap">
            {inline(b)}
          </p>
        );
      })}
    </div>
  );
}
