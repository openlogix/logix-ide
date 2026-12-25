import { describe, expect, it } from "vitest";
import { countText, findInFiles, lineParts, type Query } from "./projectSearch";

const query = (text: string, more: Partial<Query> = {}): Query => ({
  text,
  matchCase: false,
  wholeWord: false,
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

  it("finds nothing for an empty text", () => {
    expect(findInFiles(files, query(""))).toEqual([]);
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
