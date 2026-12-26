import { describe, expect, test } from "vitest";
import {
  columnOf,
  filesAre,
  filesText,
  followUndo,
  matchesOf,
  placesText,
  renameClocks,
  replaceIn,
  type Renamed,
} from "./rename";

const use = (file: string, line: number, column: number) => ({ file, line, column });
const FILES = [
  { name: "main.v", text: "input clk;\n/* 😀 */ clk <= clk;" },
  { name: "pinout.pcf", text: "set_io clk 35\n" },
];

describe("rename", () => {
  test("replaces each use, by characters, not by code units", () => {
    // 😀 is one character and two code units.
    expect(columnOf("/* 😀 */ clk", 9)).toBe(9);
    expect(columnOf("clk 😀 b", 7)).toBe(7);
    const uses = [use("main.v", 1, 7), use("main.v", 2, 9), use("main.v", 2, 16), use("pinout.pcf", 1, 8)];
    const found = matchesOf(FILES, "clk", uses)!;
    expect(replaceIn(FILES[0].text, found.get("main.v")!, "clock")).toBe(
      "input clock;\n/* 😀 */ clock <= clock;",
    );
    expect(replaceIn(FILES[1].text, found.get("pinout.pcf")!, "c")).toBe("set_io c 35\n");
    expect(placesText(uses)).toBe("4 places in 2 files");
    expect(placesText(uses.slice(3))).toBe("1 place in 1 file");
    expect(filesText(uses)).toBe("main.v 3 · pinout.pcf 1");
  });

  test("refuses places that no longer have the name", () => {
    expect(matchesOf(FILES, "clk", [use("main.v", 1, 6)])).toBeNull();
    expect(matchesOf(FILES, "clk", [use("main.v", 9, 1)])).toBeNull();
    expect(matchesOf(FILES, "clk", [use("gone.v", 1, 1)])).toBeNull();
  });

  test("clock targets follow names of the top module", () => {
    const t = { mhz: 12, margin: null };
    expect(renameClocks({ clk: t, "pll.out": t }, "main", "clk", "clock")?.after).toEqual({
      clock: t,
      "pll.out": t,
    });
    expect(renameClocks({ "pll.out": t }, "main", "pll", "p")?.after).toEqual({ "p.out": t });
    expect(renameClocks({ "pll.out": t }, "main", "out", "o")).toBeNull();
    expect(renameClocks({ clk: t }, "blinker", "clk", "clock")).toBeNull();
  });

  test("undo and redo in one file go for all of a rename's files", () => {
    const renamed: Renamed = {
      name: "a",
      newName: "b",
      clocks: null,
      files: [
        { file: "x.v", before: "a", after: "b" },
        { file: "y.v", before: "a;", after: "b;" },
      ],
    };
    const files = (x: string, y: string) => [
      { name: "x.v", text: x },
      { name: "y.v", text: y },
    ];
    expect(followUndo(files("b", "b;"), [renamed], "x.v", "a")).toEqual({ renamed, to: "before" });
    expect(followUndo(files("a", "a;"), [renamed], "y.v", "b;")).toEqual({ renamed, to: "after" });
    // Another edit, or the other file changed since.
    expect(followUndo(files("b", "b;"), [renamed], "x.v", "bb")).toBeNull();
    expect(followUndo(files("b", "b; "), [renamed], "x.v", "a")).toBeNull();
    expect(filesAre(files("b", "b;"), renamed, "after")).toBe(true);
    expect(filesAre(files("b", "a;"), renamed, "after")).toBe(false);
  });
});
