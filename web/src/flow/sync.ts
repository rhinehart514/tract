// The drawing on screen and the one Tract holds. Every change is shown at once and said a moment later;
// undo is just saying the one before. When someone else redrew it meanwhile, theirs is taken in and
// yours is kept to put back. No browser or protocol in here: what saves it is handed in.

export interface Held {
  text: string;
  version: string;
}
export type Saved = { was: "done"; now: Held | null } | { was: "stale"; now: Held } | { was: "refused"; says: string };
export type Save = (text: string, read: string | undefined) => Promise<Saved>;

export interface State {
  text: string;
  unsaved: boolean;
  error: string | null;
  // Someone else redrew it: what was here before.
  mine: string | null;
  undo: boolean;
  redo: boolean;
}

const SOON = 600;
// Changes of the same thing this close together are one step back.
const TOGETHER = 1500;
// An answer this old can still arrive saying what this screen said itself.
const ECHO = 10_000;

export class Drawing {
  private state: State;
  private base: string;
  private version: string | undefined;
  private past: string[] = [];
  private future: string[] = [];
  private last: { key: string; at: number } | null = null;
  private sent = new Map<string, number>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running: Promise<void> | null = null;
  private subs = new Set<() => void>();
  private readonly save: Save;

  constructor(held: Held, save: Save) {
    this.save = save;
    this.base = held.text;
    this.version = held.version;
    this.state = { text: held.text, unsaved: false, error: null, mine: null, undo: false, redo: false };
  }

  subscribe = (f: () => void): (() => void) => {
    this.subs.add(f);
    return () => void this.subs.delete(f);
  };
  get = (): State => this.state;
  private put(next: Partial<State>) {
    const text = next.text ?? this.state.text;
    this.state = { ...this.state, ...next, unsaved: text !== this.base, undo: this.past.length > 0, redo: this.future.length > 0 };
    for (const f of this.subs) f();
  }

  // `key`: what's being changed, so typing or sliding is one step back.
  edit(text: string, key = "") {
    if (text === this.state.text) return;
    const now = Date.now();
    if (!key || this.last?.key !== key || now - this.last.at > TOGETHER) this.past = [...this.past.slice(-99), this.state.text];
    this.last = key ? { key, at: now } : null;
    this.future = [];
    this.put({ text, mine: null, error: null });
    this.soon();
  }
  undo() {
    this.step(this.past, this.future);
  }
  redo() {
    this.step(this.future, this.past);
  }
  private step(from: string[], to: string[]) {
    const text = from.pop();
    if (text === undefined) return;
    to.push(this.state.text);
    this.last = null;
    this.put({ text, mine: null, error: null });
    this.soon();
  }

  // What Tract says it is now.
  heard(held: Held) {
    if (held.text === this.base) {
      this.version = held.version;
      return;
    }
    const ours = this.sent.get(held.text);
    if (ours !== undefined && Date.now() - ours < ECHO) return;
    // Something of yours is still on its way: saving it finds this out.
    if (this.state.text !== this.base || this.running) return;
    this.take(held);
  }
  private take(held: Held) {
    const mine = this.state.text;
    this.past.push(mine);
    this.future = [];
    this.base = held.text;
    this.version = held.version;
    this.last = null;
    this.put({ text: held.text, mine });
  }
  keepTheirs() {
    this.put({ mine: null });
  }

  private soon() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), SOON);
  }
  // Says it now. Done when what's on screen is what's held, or it can't be.
  flush(): Promise<void> {
    clearTimeout(this.timer);
    if (this.running) return this.running.then(() => (this.state.text !== this.base && !this.state.error ? this.flush() : undefined));
    if (this.state.text === this.base) return Promise.resolve();
    this.running = this.send().finally(() => (this.running = null));
    return this.running;
  }
  private async send() {
    let tries = 0;
    while (this.state.text !== this.base) {
      const text = this.state.text;
      this.sent.set(text, Date.now());
      let r: Saved;
      try {
        r = await this.save(text, this.version);
      } catch (e) {
        return this.put({ error: `Not saved. ${(e as Error).message}` });
      }
      if (r.was === "refused") return this.put({ error: `Not saved. ${r.says}` });
      if (r.was === "done") {
        // What it was until now can still arrive late, and isn't anybody putting it back.
        this.sent.set(this.base, Date.now());
        this.base = text;
        this.version = r.now?.version;
        this.put({ error: null });
        if (r.now && r.now.text !== text && this.state.text === text) this.take(r.now);
      } else if (r.now.text === this.base && tries++ < 5) {
        // Only its numbers moved on: say it again over what's there now.
        this.version = r.now.version;
      } else {
        return this.take(r.now);
      }
    }
  }
}
