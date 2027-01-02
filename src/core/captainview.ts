// What a client is shown of a product's captain (docs/adr/0069): kind "captain", as its data. Pure.

import type { Gap } from "./reading.ts";

export interface Logged {
  id: number;
  what: "turn" | "job" | "read";
  at: string;
  state: "running" | "done" | "failed" | "stopped";
  woke: string[];
  did: string;
  why: string;
  tell: string;
  title: string;
  kind: string;
  result: string;
  cost: number | null;
  turn: number | null;
  branch?: string;
  passed?: boolean | null;
}
// A move it finished, or one that only needs a yes, and what there is of it to look at.
export interface Brought {
  id: number;
  title: string;
  says: string;
  whyNow: string;
  asks: string;
  kind: "code" | "draft" | "find-out" | "";
  changed: string;
  sources: string[];
  look: { is: "code" | "words"; text: string; files: string[]; facts: string } | null;
}
export interface Coming {
  id: number;
  title: string;
  says: string;
  state: "todo" | "doing" | "ready";
}
export interface CaptainData {
  move: Brought | null;
  // Why its last run didn't happen, in a line a person can act on.
  trouble: string;
  // Whether there's an agent on this computer that can be one.
  able: boolean;
  waiting: number;
  doing: { id: number; title: string; says: string } | null;
  next: { id: number; title: string; says: string }[];
  gaps: Partial<Record<Gap, Coming>>;
  read: { is: string; who: string; at: string; parts: number } | null;
  answered: { id: number; title: string; state: string; reason: string; at: string }[];
  is: "off" | "paused" | "reading" | "thinking" | "working" | "limit" | "watching";
  aDay: number;
  jobsADay: number;
  may: string[];
  rules: string;
  used: number;
  held: number;
  jobs: number;
  message: { id: number; says: string; at: string; because: string } | null;
  now: { title: string; kind: string; since: string } | null;
  log: Logged[];
}
