import { describe, expect, it } from "vitest";
import {
  controlByte,
  LineHistory,
  MAX_LINES,
  sendPaced,
  serialLines,
  splitPaste,
  type PacedIo,
  type SerialLine,
  textParts,
} from "./serial";

const texts = (lines: SerialLine[]) => lines.map((l) => `${l.kind}:${l.text}`);

describe("serial lines", () => {
  it("splits on line feeds and joins text that arrives in pieces", () => {
    let l = serialLines([], "Hello from ", null);
    l = serialLines(l, "your FPGA board\r\nA", null);
    expect(texts(l)).toEqual(["rx:Hello from your FPGA board", "rx:A"]);
    expect(l[0].done).toBe(true);
    expect(l[1].done).toBe(false);
    l = serialLines(l, "B\n", null);
    // The line feed starts the next line at once, empty.
    expect(texts(l)).toEqual(["rx:Hello from your FPGA board", "rx:AB", "rx:"]);
  });

  it("overwrites in place after a carriage return, erasing the rest at the new line's end", () => {
    // Slow, one character at a time: overwritten in place, never blank.
    let o = serialLines([], "123456\r", null);
    o = serialLines(o, "a", null);
    expect(texts(o)).toEqual(["rx:a23456"]);
    o = serialLines(o, "bcd", null);
    expect(texts(o)).toEqual(["rx:abcd56"]);
    // Its end (a carriage return) erases what's past it.
    o = serialLines(o, "\r", null);
    expect(texts(o)).toEqual(["rx:abcd"]);
    // So does a line feed, and blank lines stay.
    const l = serialLines([], "abc\rX\n\nc", null);
    expect(texts(l)).toEqual(["rx:X", "rx:", "rx:c"]);
    // Opened mid-line: the end of a line, then whole lines, leave nothing behind.
    let mid = serialLines([], "0x0020006\r", null);
    mid = serialLines(mid, "count: 0x0021\r", null);
    expect(texts(mid)).toEqual(["rx:count: 0x0021"]);
    // Typed one key at a time: a, Enter (a line feed), b.
    let k = serialLines([], "a", null);
    k = serialLines(k, "\n", null);
    expect(texts(k)).toEqual(["rx:a", "rx:"]);
    k = serialLines(k, "b", null);
    expect(texts(k)).toEqual(["rx:a", "rx:b"]);
  });

  it("updates a value in place, line after line ending in a carriage return", () => {
    let l = serialLines(
      [],
      "count:0x0001\r",
      new Date(2026, 10, 20, 9, 0, 0, 0),
    );
    l = serialLines(l, "count:0x0002\r", new Date(2026, 10, 20, 9, 0, 1, 0));
    expect(texts(l)).toEqual(["rx:count:0x0002"]);
    // The time is the latest write's.
    expect(l[0].time).toBe("09:00:01.000");
    // A carriage return and a line feed just end the line.
    l = serialLines(l, "\r\nnext", null);
    expect(texts(l)).toEqual(["rx:count:0x0002", "rx:next"]);
  });

  it("moves back on a backspace, and erases with a backspace, a space and a backspace", () => {
    let l = serialLines([], "abc\b", null);
    // A backspace alone moves back without erasing.
    expect(texts(l)).toEqual(["rx:abc"]);
    expect(l[0].column).toBe(2);
    l = serialLines(l, " \bd", null);
    expect(texts(l)).toEqual(["rx:abd"]);
    // Erased at the line's end; no further back than its start.
    l = serialLines([], "ab\b \b\b\b\b \b\n", null);
    expect(texts(l)).toEqual(["rx:", "rx:"]);
  });

  it("puts notes on lines of their own", () => {
    let l = serialLines([], "abc", null);
    l = serialLines(l, null, null, "Opened COM5.");
    l = serialLines(l, "d", null);
    expect(texts(l)).toEqual(["rx:abc", "note:Opened COM5.", "rx:d"]);
    // After a line feed, a note goes before the empty line it started.
    let m = serialLines([], "x\n", null);
    m = serialLines(m, null, null, "Paused.");
    expect(texts(m)).toEqual(["rx:x", "note:Paused.", "rx:"]);
    // A note gets its time too, to line up with the board's lines.
    const n = serialLines(
      [],
      null,
      new Date(2026, 10, 20, 9, 5, 7, 42),
      "Opened COM5.",
    );
    expect(n[0].time).toBe("09:05:07.042");
  });

  it("timestamps each new line", () => {
    const l = serialLines([], "x\ny", new Date(2026, 10, 19, 9, 5, 7, 42));
    expect(l.map((x) => x.time)).toEqual(["09:05:07.042", "09:05:07.042"]);
    // An empty line gets its time with its first text.
    let e = serialLines([], "x\n", new Date(2026, 10, 19, 9, 5, 7, 42));
    expect(e[1].time).toBeNull();
    e = serialLines(e, "y", new Date(2026, 10, 19, 9, 5, 8, 0));
    expect(e[1].time).toBe("09:05:08.000");
  });

  it("keeps the newest lines", () => {
    const l = serialLines([], "x\n".repeat(MAX_LINES + 10), null);
    expect(l.length).toBe(MAX_LINES);
  });
});

describe("splitPaste", () => {
  it("splits on any line break and keeps the text after the last", () => {
    expect(splitPaste("a\r\nb\rc\nd")).toEqual({
      lines: ["a", "b", "c"],
      rest: "d",
    });
    expect(splitPaste("a\n")).toEqual({ lines: ["a"], rest: "" });
    expect(splitPaste("abc")).toEqual({ lines: [], rest: "abc" });
  });
});

describe("sendPaced", () => {
  /** A fake clock and board: `reply` says, for a line sent, after how many
   * ms the board answers and for how long, or null for no answer. */
  function fake(
    reply: (line: string) => { after: number; lasts: number } | null,
  ) {
    let t = 0;
    let rx = -1;
    const answers: { from: number; to: number }[] = [];
    const log: string[] = [];
    let stop = false;
    const io: PacedIo = {
      write: async (text) => {
        log.push(`${t} ${text}`);
        const r = reply(text);
        if (r) answers.push({ from: t + r.after, to: t + r.after + r.lasts });
      },
      lastRx: () => rx,
      now: () => t,
      sleep: async (ms) => {
        t += ms;
        for (const a of answers)
          if (t >= a.from) rx = Math.max(rx, Math.min(t, a.to));
      },
      stopped: () => stop,
      progress: () => {},
    };
    /** Stop is pressed during the wait after line n. */
    const stopAfter = (n: number) => {
      const sleep = io.sleep;
      io.sleep = async (ms) => {
        await sleep(ms);
        if (log.length >= n) stop = true;
      };
    };
    return { io, log, stopAfter };
  }

  it("waits for each reply to end before the next line", async () => {
    const f = fake(() => ({ after: 20, lasts: 30 }));
    expect(await sendPaced(["a", "b", "c"], "\n", f.io)).toBe(true);
    // Reply from 20 to 50, then 50 ms quiet: the next line at 100.
    expect(f.log).toEqual(["0 a\n", "100 b\n", "200 c\n"]);
  });

  it("goes on after a while when the board doesn't answer", async () => {
    const f = fake(() => null);
    await sendPaced(["a", "b"], "\r", f.io);
    expect(f.log).toEqual(["0 a\r", "200 b\r"]);
  });

  it("stops when asked", async () => {
    const f = fake(() => null);
    f.stopAfter(1);
    expect(await sendPaced(["a", "b", "c"], "\n", f.io)).toBe(false);
    expect(f.log).toEqual(["0 a\n"]);
  });
});

describe("LineHistory", () => {
  it("walks the sent lines with Up and Down, back to the draft", () => {
    const h = new LineHistory();
    h.add("1 2 +");
    h.add("WORDS");
    expect(h.up("dra")).toBe("WORDS");
    expect(h.up("WORDS")).toBe("1 2 +");
    expect(h.up("1 2 +")).toBeNull();
    expect(h.down()).toBe("WORDS");
    expect(h.down()).toBe("dra");
    expect(h.down()).toBeNull();
  });
  it("skips empty lines and repeats, and keeps at most max", () => {
    const h = new LineHistory(2);
    for (const l of ["a", "", "b", "b", "c"]) h.add(l);
    expect(h.up("")).toBe("c");
    expect(h.up("")).toBe("b");
    expect(h.up("")).toBeNull();
  });
  it("starts again from the end after a line is sent", () => {
    const h = new LineHistory();
    h.add("a");
    h.add("b");
    h.up("");
    h.up("");
    h.add("a");
    expect(h.up("")).toBe("a");
    expect(h.up("")).toBe("b");
  });
  it("does nothing with no lines", () => {
    const h = new LineHistory();
    expect(h.up("x")).toBeNull();
    expect(h.down()).toBeNull();
  });
});

describe("controlByte", () => {
  const key = (
    k: string,
    mods: Partial<
      Record<"ctrlKey" | "metaKey" | "altKey" | "shiftKey", boolean>
    > = {},
  ) => ({
    key: k,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    ...mods,
  });
  it("is byte 3 for Ctrl+C alone", () => {
    expect(controlByte(key("c", { ctrlKey: true }), false, "Win32")).toBe("\x03");
    expect(controlByte(key("c"), false, "Win32")).toBe(null);
    expect(controlByte(key("c", { metaKey: true }), false, "MacIntel")).toBe(null);
    expect(
      controlByte(key("c", { ctrlKey: true, shiftKey: true }), false, "Linux x86_64"),
    ).toBe(null);
    expect(controlByte(key("v", { ctrlKey: true }), false, "Win32")).toBe(null);
  });
  it("is only Ctrl+C and Ctrl+D with Line buffer", () => {
    for (const k of ["a", "g", "["]) expect(controlByte(key(k, { ctrlKey: true }), false, "MacIntel")).toBe(null);
    expect(controlByte(key("Escape"), false, "MacIntel")).toBe(null);
  });
  it("is every Ctrl key and Escape without it, but the app's own on Windows and Linux", () => {
    const sent = (platform: string) =>
      [..."abcdefghijklmnopqrstuvwxyz[\\]"]
        .filter((k) => {
          const byte = controlByte(key(k, { ctrlKey: true }), false, platform, true);
          if (byte !== null) expect(byte.charCodeAt(0)).toBe(k.toUpperCase().charCodeAt(0) - 64);
          return byte !== null;
        })
        .join("");
    expect(sent("MacIntel")).toBe("abcdefghijklmnopqrstuvwxyz[\\]");
    expect(sent("Win32")).toBe("bcdefghiklm[\\]");
    expect(sent("Linux x86_64")).toBe("bcdefghiklm[\\]");
    expect(controlByte(key("Escape"), false, "Win32", true)).toBe("\x1b");
    expect(controlByte(key("g"), false, "MacIntel", true)).toBe(null);
    expect(controlByte(key("1", { ctrlKey: true }), false, "MacIntel", true)).toBe(null);
    expect(controlByte(key("g", { ctrlKey: true, altKey: true }), false, "Win32", true)).toBe(null);
  });
  it("copies a selection on Windows and Linux, never on macOS", () => {
    expect(controlByte(key("c", { ctrlKey: true }), true, "Win32")).toBe(null);
    expect(controlByte(key("c", { ctrlKey: true }), true, "Linux x86_64")).toBe(null);
    expect(controlByte(key("c", { ctrlKey: true }), true, "MacIntel")).toBe("\x03");
  });
  it("is byte 4 for Ctrl+D alone, with or without a selection", () => {
    for (const p of ["Win32", "Linux x86_64", "MacIntel"]) {
      expect(controlByte(key("d", { ctrlKey: true }), false, p)).toBe("\x04");
      expect(controlByte(key("D", { ctrlKey: true }), true, p)).toBe("\x04");
    }
    expect(controlByte(key("d"), false, "Win32")).toBe(null);
    expect(controlByte(key("d", { metaKey: true }), false, "MacIntel")).toBe(null);
    expect(controlByte(key("d", { ctrlKey: true, shiftKey: true }), false, "Win32")).toBe(null);
  });
});

describe("textParts", () => {
  it("keeps plain text whole, tabs, invalid bytes and ^D as typed included", () => {
    expect(textParts("")).toEqual([]);
    expect(textParts("a\tb é\ufffd ^D")).toEqual([{ text: "a\tb é\ufffd ^D" }]);
  });
  it("sets each control character apart, with its byte and name", () => {
    expect(textParts("Bye\x04!\x00\x1b[31m\x7f\x85")).toEqual([
      { text: "Bye" },
      { text: "^D", title: "Ctrl+D, byte 4 (0x04): end of transmission", copy: "\x04" },
      { text: "!" },
      { text: "^@", title: "Ctrl+@, byte 0 (0x00): null" },
      { text: "^[", title: "Ctrl+[, byte 27 (0x1b): escape", copy: "\x1b" },
      { text: "[31m" },
      { text: "^?", title: "byte 127 (0x7f): delete", copy: "\x7f" },
      { text: "\\x85", title: "Control character U+0085", copy: "\x85" },
    ]);
    expect(textParts("\x1f")[0].title).toBe("Ctrl+_, byte 31 (0x1f): unit separator");
  });
});
