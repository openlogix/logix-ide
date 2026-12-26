import { describe, expect, it } from "vitest";
import {
  countText,
  escapeRegex,
  findInFiles,
  lineParts,
  patternOf,
  replacementFor,
  type Query,
} from "./find";

const query = (text: string, more: Partial<Query> = {}): Query => ({
  text,
  matchCase: false,
  wholeWord: false,
  regex: false,
  ...more,
});

const files = [
  { name: "main.v", text: "input clk,\r\n  .clk_in(clk), .CLK(clk_out)\r\n" },
  { name: "pinout.pcf", text: "set_io clk 35\nset_io led[0] 40\n" },
  { name: "empty.v", text: "" },
];
const places = (q: Query) =>
  findInFiles(files, q).flatMap((f) => f.matches.map((m) => `${m.file}:${m.line}:${m.column}`));

describe("findInFiles", () => {
  it("finds every place, in any case, whatever the line endings", () => {
    expect(places(query("clk"))).toEqual([
      "main.v:1:6",
      "main.v:2:3",
      "main.v:2:10",
      "main.v:2:17",
      "main.v:2:21",
      "pinout.pcf:1:7",
    ]);
    expect(findInFiles(files, query("clk"))[0].matches[1].text).toBe("  .clk_in(clk), .CLK(clk_out)");
  });

  it("matches case and whole names", () => {
    expect(places(query("CLK", { matchCase: true }))).toEqual(["main.v:2:17"]);
    expect(places(query("clk", { wholeWord: true, matchCase: true }))).toEqual([
      "main.v:1:6",
      "main.v:2:10",
      "pinout.pcf:1:7",
    ]);
  });

  it("takes the text as it is, not as a pattern", () => {
    expect(places(query("led[0]"))).toEqual(["pinout.pcf:2:7"]);
    expect(places(query("led[", { wholeWord: true }))).toEqual(["pinout.pcf:2:7"]);
    expect(places(query("c.k"))).toEqual([]);
  });

  it("finds a whole name that starts inside a longer match", () => {
    const f = [{ name: "a.v", text: "a a a_b" }];
    expect(findInFiles(f, query("a a", { wholeWord: true }))[0].matches.map((m) => m.column)).toEqual([0]);
    const g = [{ name: "a.v", text: "xa a a" }];
    expect(findInFiles(g, query("a a", { wholeWord: true }))[0].matches.map((m) => m.column)).toEqual([3]);
  });

  it("finds a regular expression, within a line", () => {
    const regex = (text: string, more: Partial<Query> = {}) => query(text, { regex: true, ...more });
    expect(places(regex("c.k"))).toHaveLength(6);
    expect(places(regex("^set_io \\w+"))).toEqual(["pinout.pcf:1:0", "pinout.pcf:2:0"]);
    expect(places(regex("\\d+$"))).toEqual(["pinout.pcf:1:11", "pinout.pcf:2:14"]);
    expect(places(regex("CLK", { matchCase: true }))).toEqual(["main.v:2:17"]);
    expect(places(regex("c\\w+", { wholeWord: true }))).not.toContain("main.v:2:4");
    // One being typed, and one that finds nothing at all everywhere.
    expect(patternOf(regex("("))).toBeNull();
    expect(places(regex("("))).toEqual([]);
    expect(places(regex("x*"))).toEqual([]);
    expect(places(regex(escapeRegex("led[0]")))).toEqual(["pinout.pcf:2:7"]);
  });

  it("finds nothing for an empty text", () => {
    expect(findInFiles(files, query(""))).toEqual([]);
  });
});

describe("replacementFor", () => {
  const one = (q: Query, text: string, at = 0) =>
    replacementFor(findInFiles(files, q)[0].matches[at], q, text);

  it("takes a text as it is", () => {
    expect(one(query("clk"), "$1 $&")).toBe("$1 $&");
  });

  it("fills in a regular expression's groups", () => {
    const q = query("(\\w+)\\((\\w+)\\)", { regex: true });
    expect(one(q, "$2[$1]")).toBe("clk[clk_in]");
    expect(one(q, "$2[$1]", 1)).toBe("clk_out[CLK]");
    expect(one(q, "$$1 $& $12 $5")).toBe("$1 clk_in(clk) clk_in2 $5");
    // What is around the match counts, as when it was found.
    expect(one(query("(?<=\\.)clk(?=_)", { regex: true }), "<$&>")).toBe("<clk>");
  });
});

describe("the list", () => {
  it("shows a line without its indentation, and the part around a far match", () => {
    const [f] = findInFiles([{ name: "a.v", text: "    x = y;\n" + "z".repeat(100) + "y" }], query("y"));
    expect(lineParts(f.matches[0])).toEqual({ before: "x = ", found: "y", after: ";" });
    expect(lineParts(f.matches[1])).toEqual({ before: "…" + "z".repeat(60), found: "y", after: "" });
  });

  it("counts", () => {
    expect(countText([])).toBe("Not found");
    expect(countText(findInFiles(files, query("led")))).toBe("1 found in 1 file");
    expect(countText(findInFiles(files, query("clk")))).toBe("6 found in 2 files");
  });
});
