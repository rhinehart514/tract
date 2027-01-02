// A product opens on itself: the whole of it, as one picture (../whole). Asked how it makes money, or
// something only the business can answer, it's the business drawn (../business). With no code, nothing drawn
// and nothing known there's nothing to see, so it opens on being asked what it sells.

import { useEffect, useState } from "react";
import { useBusinesses } from "@/lab/shell/data";
import { useLook } from "@/lib/protocol";
import { keepLast } from "@/now/where";
import { Business } from "@/business/Business";
import { useModel } from "@/business/useModel";
import { usePicture } from "@/whole/usePicture";
import { Whole } from "@/whole/Whole";
import { hasBegun } from "./begun";
import { leading } from "./leading";
import { NewFlow } from "./NewFlow";

interface FrontProps {
  space: string;
  words: string | null;
  part: string | null;
  piece: string | null;
  // The address asked for the business itself, or a part of it.
  whole: boolean;
}
export function Front({ space, words, part, piece, whole }: FrontProps) {
  const name = useBusinesses().find((b) => b.space === space)?.name;
  useEffect(() => keepLast(space), [space]);
  const { data, error } = usePicture(space);
  // Once they've started on the first one, it stays there until it's drawn and opens by itself.
  const [starting, setStarting] = useState(() => hasBegun(space));
  if (starting) return <NewFlow space={space} />;
  if (whole) return <Business space={space} words={words} part={part} />;
  if (!data && !error) return <Whole space={space} name={name ?? space} piece={piece} />;
  if (data?.pieces.length || error) return <Whole space={space} name={name ?? space} piece={piece} />;
  return <Bare space={space} name={name ?? space} onStart={() => setStarting(true)} />;
}
// No code to read, so whether there's anything at all is worth asking.
function Bare({ space, name, onStart }: { space: string; name: string; onStart: () => void }) {
  const { seen, error } = useLook({ at: space, kind: "flow", limit: 50 });
  const flows = seen ? (seen.groups.find((g) => g.kind === "flow")?.things ?? []) : null;
  const { model, error: unread } = useModel(space);
  // What it sells is known already, as when it was brought in from a folder that says: never asked again.
  const known = model?.parts.some((p) => p.kind === "offer" && p.state === "on") ?? false;
  if (known || (flows && leading(flows))) return <Whole space={space} name={name} piece={null} />;
  if (flows && (model || unread)) return <NewFlow space={space} onStart={onStart} />;
  if (error || unread) return <Whole space={space} name={name} piece={null} />;
  return <div className="canvas-fill h-full" aria-busy="true" />;
}
