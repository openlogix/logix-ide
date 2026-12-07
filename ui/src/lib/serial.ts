// The Serial Monitor's lines (SerialMonitor.svelte): what arrives, as a
// terminal shows it (a line feed starts a new line; after a carriage return
// the line is overwritten in place, and what's left of the old one is
// erased when the new one ends), and notes (such as "Opened COM5").

/** One line of the Serial Monitor. */
export interface SerialLine {
  /** "rx": text from the board; "note": a message from Logix IDE or Logix Engine. */
  kind: "rx" | "note";
  text: string;
  /** When the line was last written from its start (hh:mm:ss.mmm); null before any text. Shown with Timestamps on. */
  time: string | null;
  /** Whether the line has ended (a line feed came); the next text starts a new one. */
  done: boolean;
  /** Where the next character goes on the open line: its end, or from 0
   * after a carriage return, over the old text. */
  column: number;
  /** Whether characters were written since the last carriage return: then
   * the next carriage return or line feed erases what's past them. */
  written: boolean;
}

/** The most lines kept; older ones are dropped. */
export const MAX_LINES = 5000;

function clock(d: Date): string {
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

/**
 * Adds `text` from the board, or a `note` on a line of its own, as a
 * terminal would show it:
 *   - a line feed ends the line and starts the next at once, empty, as a
 *     terminal moves its cursor down (the user's report, 2026-11-19);
 *   - after a carriage return, characters overwrite the line from its
 *     start, as in a terminal, so a value updates in place without the line
 *     going blank, however slowly they come (the user's request,
 *     2026-11-20);
 *   - when that new line ends (the next carriage return or line feed),
 *     whatever is past its last character is erased, so a shorter line
 *     leaves nothing behind (a strict terminal would show "count: 0x0021006";
 *     the user's report, 2026-11-20). With nothing written in between, as in
 *     a carriage return and a line feed, nothing is erased;
 *   - a backspace moves back one character without erasing it, as in a
 *     terminal (Local echo erases with a backspace, a space and a
 *     backspace, as terminals do).
 * All by the characters' order, never their timing.
 * `now` timestamps a line when it's written from its start (null: no
 * timestamps). Returns the new list.
 */
export function serialLines(
  lines: SerialLine[],
  text: string | null,
  now: Date | null,
  note?: string,
): SerialLine[] {
  const out = lines.slice();
  if (note !== undefined) {
    // A note gets its time too, so it lines up with the text around it.
    const entry: SerialLine = {
      kind: "note",
      text: note,
      time: now ? clock(now) : null,
      done: true,
      column: 0,
      written: false,
    };
    // Before the empty line a line feed started, which stays last.
    const last = out[out.length - 1];
    if (last && last.kind === "rx" && !last.done && last.text === "")
      out.splice(out.length - 1, 0, entry);
    else out.push(entry);
  } else if (text) {
    // The open line: the last one, if it's text from the board still open.
    let line: SerialLine | null = null;
    const last = out[out.length - 1];
    if (last && last.kind === "rx" && !last.done) line = { ...last };
    else line = null;
    const close = () => {
      if (line) out[out.length - 1] = line;
    };
    // The end of a line written over an old one: erase what's past it.
    const trim = (l: SerialLine) => {
      if (l.written) l.text = [...l.text].slice(0, l.column).join("");
      l.written = false;
    };
    for (const c of text) {
      if (c === "\n") {
        if (!line)
          out.push(
            (line = {
              kind: "rx",
              text: "",
              time: null,
              done: false,
              column: 0,
              written: false,
            }),
          );
        trim(line);
        line.done = true;
        close();
        out.push(
          (line = {
            kind: "rx",
            text: "",
            time: null,
            done: false,
            column: 0,
            written: false,
          }),
        );
        continue;
      }
      if (!line)
        out.push(
          (line = {
            kind: "rx",
            text: "",
            time: null,
            done: false,
            column: 0,
            written: false,
          }),
        );
      if (c === "\r") {
        trim(line);
        line.column = 0;
        continue;
      }
      if (c === "\b") {
        if (line.column > 0) line.column -= 1;
        continue;
      }
      // A character: written at the column, over what's there.
      if (line.column === 0 && now) line.time = clock(now);
      const chars = [...line.text];
      chars[line.column] = c;
      line.text = chars.join("");
      line.column += 1;
      line.written = true;
    }
    close();
  }
  return out.length > MAX_LINES ? out.slice(out.length - MAX_LINES) : out;
}

// Pasted text, a line at a time (the user's decision, 2026-12-07). A board
// reads what arrives at its own pace, and a paste comes at the port's full
// speed: a design that echoes each character and answers each line (the
// Forth example does both) falls behind, and once its input queue is full
// characters are lost. So a paste with line breaks goes a line at a time,
// each after the board has answered the one before, as SwapForth's shell
// does; it waits for no prompt of its own, so it fits any design.

/** A paste split at its line breaks: the complete lines (without their
 * breaks), and what follows the last break (empty when it ends with one). */
export function splitPaste(text: string): { lines: string[]; rest: string } {
  const parts = text.split(/\r\n|\r|\n/);
  const rest = parts.pop() ?? "";
  return { lines: parts, rest };
}

/** How long to wait after a line. */
export const PACE = {
  /** No answer by then: the design doesn't echo, so the next line goes. */
  firstReplyMs: 200,
  /** The answer has paused this long: done. Longer than USB serial
   * adapters' latency (FTDI's timer is 16 ms), which delivers in bursts. */
  quietMs: 50,
  /** How often to look. */
  pollMs: 10,
};

/** What `sendPaced` needs from the Serial Monitor. */
export interface PacedIo {
  /** Sends one line, ending included. */
  write: (text: string) => Promise<void>;
  /** When something last arrived from the board, in `now`'s clock. */
  lastRx: () => number;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  /** Whether to stop: Stop, Disconnect or the port closing. */
  stopped: () => boolean;
  /** Line `n` of `count` (from 1) is being sent. */
  progress: (n: number, count: number) => void;
}

/**
 * Sends `lines`, each followed by `ending`, one at a time: after each, it
 * waits until the board has answered and its answer has paused for
 * `quietMs`, or, with no answer within `firstReplyMs`, goes on. Returns
 * whether every line was sent (false: stopped).
 */
export async function sendPaced(
  lines: string[],
  ending: string,
  io: PacedIo,
  pace = PACE,
): Promise<boolean> {
  for (let i = 0; i < lines.length; i++) {
    if (io.stopped()) return false;
    io.progress(i + 1, lines.length);
    const sent = io.now();
    await io.write(lines[i] + ending);
    if (i === lines.length - 1) break;
    for (;;) {
      await io.sleep(pace.pollMs);
      if (io.stopped()) return false;
      const now = io.now();
      const rx = io.lastRx();
      if (
        rx >= sent ? now - rx >= pace.quietMs : now - sent >= pace.firstReplyMs
      )
        break;
    }
  }
  return true;
}
