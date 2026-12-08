// A yes typed at a terminal (docs/canvas.md "Trust"). The CLI commands that approve, confirm, keep,
// add results or raise the budget run only with a person at the keyboard: stdin and stdout are a
// terminal, and the person types the word asked for. With no terminal (an agent's shell, a script, CI)
// they refuse in one sentence. A program can fake a terminal; this is a speed bump an agent has to
// mean to drive over, and each yes is recorded as said at a terminal (src/truth/yeses.ts).

import { createInterface } from "node:readline/promises";

export const NO_KEYBOARD = "This needs a person at the keyboard: run it yourself in a terminal, or do it in the Tract app.";

export type Keyboard = { input: NodeJS.ReadableStream & { isTTY?: boolean }; output: NodeJS.WritableStream & { isTTY?: boolean } };

export class NotAtKeyboard extends Error {}

// Shows what the yes covers, then asks for `word`. True only when the person typed it.
export const confirmAtKeyboard = async (what: string[], word = "yes", io: Keyboard = { input: process.stdin, output: process.stdout }): Promise<boolean> => {
  if (!io.input.isTTY || !io.output.isTTY) throw new NotAtKeyboard(NO_KEYBOARD);
  for (const line of what) io.output.write(`${line}\n`);
  const rl = createInterface({ input: io.input, output: io.output, terminal: true });
  try {
    return (await rl.question(`Type ${word} to go ahead: `)).trim().toLowerCase() === word;
  } finally {
    rl.close();
  }
};
