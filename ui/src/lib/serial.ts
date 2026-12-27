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

// The Hex view (the user's request, Milestone 9): every byte, 16 a line, with
// its text beside it.

/** One line of the Hex view: up to 16 bytes, or a note. */
export interface HexLine {
  /** Its place in all the lines since the start, for drawing only new ones. */
  id: number;
  /** "rx": from the board; "tx": sent, with Local echo; "note": a message. */
  kind: "rx" | "tx" | "note";
  bytes: number[];
  note: string;
  /** When its bytes started to arrive, on the first line of a run; null on
   * the lines that go on with it. */
  time: string | null;
  /** When its last byte came (milliseconds). */
  last: number;
}

/** Bytes on a line of the Hex view. */
export const HEX_WIDTH = 16;
/** A pause this long (milliseconds) starts a new line, so a design's
 * packets stand apart. Longer than USB serial adapters' latency (FTDI's
 * timer is 16 ms), which delivers in bursts. */
export const HEX_PAUSE_MS = 50;

/** Adds bytes that came from the board ("rx") or were sent ("tx"), or a
 * note. A pause or something sent starts a new line. Returns the new list. */
export function hexLines(
  lines: HexLine[],
  kind: HexLine["kind"],
  what: number[] | string,
  now: Date,
): HexLine[] {
  const out = lines.slice();
  const at = now.getTime();
  let id = (out[out.length - 1]?.id ?? -1) + 1;
  if (typeof what === "string") {
    out.push({ id, kind, bytes: [], note: what, time: clock(now), last: at });
  } else {
    let from = 0;
    const last = out[out.length - 1];
    const goesOn = kind === "rx" && last?.kind === "rx" && at - last.last < HEX_PAUSE_MS;
    if (goesOn && what.length) {
      from = HEX_WIDTH - last.bytes.length;
      out[out.length - 1] = { ...last, bytes: [...last.bytes, ...what.slice(0, from)], last: at };
    }
    for (; from < what.length; from += HEX_WIDTH) {
      const time = goesOn || from > 0 ? null : clock(now);
      out.push({ id: id++, kind, bytes: what.slice(from, from + HEX_WIDTH), note: "", time, last: at });
    }
  }
  return out.length > MAX_LINES ? out.slice(out.length - MAX_LINES) : out;
}

const hex2 = (b: number) => b.toString(16).toUpperCase().padStart(2, "0");

/** A line's bytes as hex digits in two groups of 8, as wide as a full line,
 * so the text beside them lines up. */
export function hexDigits(bytes: number[]): string {
  const digits = bytes.map(hex2);
  const half = HEX_WIDTH / 2;
  const groups = digits.slice(0, half).join(" ") + (digits.length > half ? "  " + digits.slice(half).join(" ") : "");
  return groups.padEnd(HEX_WIDTH * 3);
}

/** A line's bytes as text, in stretches: a byte that isn't a printable
 * ASCII character is a dot, and those are apart (`dots`), to be shown dimmed. */
export function hexText(bytes: number[]): { text: string; dots: boolean }[] {
  const parts: { text: string; dots: boolean }[] = [];
  for (const b of bytes) {
    const dots = b < 0x20 || b > 0x7e;
    const c = dots ? "." : String.fromCharCode(b);
    const last = parts[parts.length - 1];
    if (last && last.dots === dots) last.text += c;
    else parts.push({ text: c, dots });
  }
  return parts;
}

/** Two hex digits a byte, as Logix IDE's backend gives them. */
export function hexBytes(hex: string): number[] {
  return (hex.match(/../g) ?? []).map((d) => parseInt(d, 16));
}

/**
 * The bytes typed in the Hex view's message bar: hex digits, two a byte,
 * with spaces or commas between bytes or not, and 0x before them or not; a
 * digit alone is a byte. `error` says what isn't right; `unfinished`: only
 * that the last byte misses a digit, which may still come.
 */
export function parseHex(text: string): { bytes: number[]; error: string | null; unfinished: boolean } {
  const bytes: number[] = [];
  const words = text.split(/[\s,]+/).filter((w) => w !== "");
  for (const [i, word] of words.entries()) {
    const atEnd = i === words.length - 1 && text.endsWith(word);
    const digits = word.replace(/^0x/i, "");
    if (!/^[0-9a-f]+$/i.test(digits)) {
      return {
        bytes: [],
        error: `"${word}" isn't hex. Type bytes such as 41 0D FF.`,
        unfinished: atEnd && /^0x$/i.test(word),
      };
    }
    if (digits.length === 1) bytes.push(parseInt(digits, 16));
    else if (digits.length % 2) {
      return {
        bytes: [],
        error: `"${word}" has an odd number of digits. Two digits make a byte.`,
        unfinished: atEnd,
      };
    } else bytes.push(...hexBytes(digits));
  }
  return { bytes, error: null, unfinished: false };
}

/** The ASCII control characters' names, by code. */
const CONTROL_NAMES = [
  "null", "start of heading", "start of text", "end of text", "end of transmission", "enquiry",
  "acknowledge", "bell", "backspace", "tab", "line feed", "vertical tab", "form feed", "carriage return",
  "shift out", "shift in", "data link escape", "device control 1 (XON)", "device control 2",
  "device control 3 (XOFF)", "device control 4", "negative acknowledge", "synchronous idle",
  "end of transmission block", "cancel", "end of medium", "substitute", "escape", "file separator",
  "group separator", "record separator", "unit separator",
];

/** A stretch of a line's text, or one control character: `title`, its
 * hover text, is set for those only, and `copy`, what copying it gives:
 * the character itself (the user's decision, 2026-12-21; not for byte 0,
 * where Windows' clipboard text would end). */
export interface TextPart {
  text: string;
  title?: string;
  copy?: string;
}

/** How one control character shows, on its own. */
export function controlPart(c: string): TextPart {
  const code = c.charCodeAt(0);
  const hex = code.toString(16).padStart(2, "0");
  if (code >= 0x80) {
    return { text: `\\x${hex}`, title: `Control character U+00${hex.toUpperCase()}`, copy: c };
  }
  const key = String.fromCharCode(code ^ 0x40);
  const name = code === 0x7f ? "delete" : CONTROL_NAMES[code];
  const ctrl = code === 0x7f ? "" : `Ctrl+${key}, `;
  return { text: `^${key}`, title: `${ctrl}byte ${code} (0x${hex}): ${name}`, ...(code && { copy: c }) };
}

const CONTROL = /[\x00-\x08\x0a-\x1f\x7f-\x9f]/;

/**
 * A line's text split for showing: the control characters the monitor
 * doesn't act on (all but line feed, carriage return, backspace and tab)
 * are parts of their own, shown in a small box, so nothing the board sends
 * is invisible and Ctrl+D doesn't look like the characters ^ and D (the
 * user's decision, 2026-12-21). ^ and a character for 0 to 31 and 127, as
 * terminals write them; \x and two hex digits for 128 to 159.
 */
export function textParts(text: string): TextPart[] {
  if (!CONTROL.test(text)) return text ? [{ text }] : [];
  const parts: TextPart[] = [];
  let plain = "";
  for (const c of text) {
    if (!CONTROL.test(c)) {
      plain += c;
      continue;
    }
    if (plain) parts.push({ text: plain });
    plain = "";
    parts.push(controlPart(c));
  }
  if (plain) parts.push({ text: plain });
  return parts;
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

/**
 * The lines sent from the message bar (Line buffer), for Up and Down, as in
 * a shell: Up shows the line sent before, Down the one after, and Down past
 * the newest brings back what was being typed. Empty lines and a repeat of
 * the line before aren't kept; at most `max` lines, for this session only.
 */
export class LineHistory {
  private list: string[] = [];
  /** Where Up and Down are: list.length is the line being typed. */
  private at = 0;
  /** What was being typed when Up first left it. */
  private draft = "";

  constructor(private max = 100) {}

  /** A line was sent: kept, and Up and Down start again from the end. */
  add(line: string) {
    if (line !== "" && this.list[this.list.length - 1] !== line) {
      this.list.push(line);
      if (this.list.length > this.max) this.list.shift();
    }
    this.at = this.list.length;
    this.draft = "";
  }

  /** Up: the line before, or null at the oldest. `current` is the bar's text. */
  up(current: string): string | null {
    if (this.at === 0) return null;
    if (this.at === this.list.length) this.draft = current;
    return this.list[--this.at];
  }

  /** Down: the line after, the draft past the newest, or null when there. */
  down(): string | null {
    if (this.at >= this.list.length) return null;
    this.at++;
    return this.at === this.list.length ? this.draft : this.list[this.at];
  }
}

/** The Ctrl keys Windows and Linux use in Logix IDE, with those of the menu
 * bar (menu.rs, CmdOrCtrl+): they never go to the board there. */
const APP_KEYS = "ajnopqrstuvwxyz";

/**
 * The control character a key gives, as in a terminal, or null: Escape,
 * and Ctrl with a letter, [, \ or ], such as Ctrl+C (byte 3, which stops a
 * word in the Forth example) and Ctrl+D (byte 4), but not APP_KEYS on
 * Windows and Linux. Without Line buffer it goes to the board at once; with
 * it, into the line, like any other character (the user's decision,
 * 2026-12-21). On Windows and Linux, Ctrl+C with text selected still copies
 * it (as Windows Terminal does); on macOS, ⌘C copies, so every Ctrl key is
 * the board's, also in place of macOS's own editing keys (Ctrl+A, Ctrl+K).
 */
export function controlByte(
  e: {
    key: string;
    ctrlKey: boolean;
    metaKey: boolean;
    altKey: boolean;
    shiftKey: boolean;
  },
  hasSelection: boolean,
  platform: string,
): string | null {
  if (e.metaKey || e.altKey || e.shiftKey) return null;
  if (!e.ctrlKey) return e.key === "Escape" ? "\x1b" : null;
  const mac = /^Mac/i.test(platform);
  const key = e.key.toLowerCase();
  if (key === "c" && !mac && hasSelection) return null;
  if (!/^[a-z[\\\]]$/.test(key) || (!mac && APP_KEYS.includes(key))) return null;
  return String.fromCharCode(key.charCodeAt(0) & 0x1f);
}
