// What's live and whether anything needs the person: the moves worth making, work under way, what came
// back, and what waits for a yes. All read as anyone reads it.

import { useMemo, useState } from "react";
import type { Thing } from "@protocol/types.ts";
import { inMacApp } from "@/lib/macport";
import { useLook, useOnce } from "@/lib/protocol";
import { useNext } from "../shell/data";

const LIVE = ["running", "open", "queued", "paused"];

// One look is held open, on work: it's what moves by itself. The rest is read again when it does.
// The Mac app holds this one open too: its Dock says what waits while nobody is looking. It reads further,
// so one that only moved up into view isn't taken for new.
const WAITING = { kind: "waiting", limit: inMacApp ? 200 : 60 } as const;
export const WORK = { kind: "work", limit: 40 };
export const useActivity = () => {
  const looked = useLook(useMemo(() => WORK, []));
  const work = looked.seen?.groups[0]?.things ?? NONE;
  const heard = useLook(inMacApp ? WAITING : null).seen?.version ?? "";
  const moved = `${looked.seen?.version ?? ""} ${heard}`;
  const [turn, setTurn] = useState({ moved, n: 0 });
  if (turn.moved !== moved) setTurn({ moved, n: turn.n + 1 });
  const next = useNext(null, turn.n);
  const waiting = useOnce(WAITING, turn.n).seen?.groups[0];
  return {
    moves: next.moves,
    running: work.filter((w) => LIVE.includes(w.state?.id ?? "")),
    back: work.filter((w) => !LIVE.includes(w.state?.id ?? "")),
    waiting: waiting?.things ?? NONE,
    total: waiting?.total ?? 0,
    all: work,
    ready: next.ready && waiting !== undefined && looked.seen !== null,
  };
};
const NONE: Thing[] = [];
