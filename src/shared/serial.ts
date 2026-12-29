// One write at a time, in the order they came, within one process.
//
// With SQLite every call ran to its end before the next began, so two requests to this process
// never interleaved: a save that read the board and wrote it back couldn't be overtaken by the
// next save. Storage is async now, so the server and `cofork mcp` put each write (a request, a
// tool call) through here to keep that. Across processes, the store's transactions keep writers
// apart as before.

export type Serial = <T>(fn: () => Promise<T>) => Promise<T>;

export const serial = (): Serial => {
  let tail: Promise<unknown> = Promise.resolve();
  return (fn) => {
    const run = tail.then(fn, fn);
    // The next one waits for this one, whether it worked or not.
    tail = run.catch(() => undefined);
    return run;
  };
};
