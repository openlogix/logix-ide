import { describe, expect, it } from "vitest";
import { selectedWord, textMatches, wordRanges } from "./wordHighlight";

describe("selectedWord", () => {
  it("takes one word, spaces around it aside", () => {
    expect(selectedWord("clk")).toBe("clk");
    expect(selectedWord("  clock_out\n")).toBe("clock_out");
    expect(selectedWord("$display")).toBe("$display");
  });
  it("refuses anything else", () => {
    expect(selectedWord("")).toBeNull();
    expect(selectedWord("a b")).toBeNull();
    expect(selectedWord("clk)")).toBeNull();
  });
});

describe("wordRanges", () => {
  it("finds whole words, ignoring case", () => {
    const text = "pll pll(.CLK(clk), .clk_out(Clk));";
    expect(wordRanges(text, "clk").map(([a, b]) => text.slice(a, b))).toEqual(["CLK", "clk", "Clk"]);
    expect(wordRanges(text, "PLL")).toEqual([
      [0, 3],
      [4, 7],
    ]);
  });
  it("skips parts of longer names", () => {
    expect(wordRanges("clk_div clk2 my_clk $clk", "clk")).toEqual([]);
    expect(wordRanges("anything", "")).toEqual([]);
  });
});

describe("textMatches", () => {
  it("finds text inside words too, ignoring case", () => {
    const text = "clk_out(Clk), .clock(c)";
    expect(textMatches(text, "CLK").map(([a, b]) => text.slice(a, b))).toEqual(["clk", "Clk"]);
    expect(textMatches(text, "(c")).toEqual([[7, 9], [20, 22]]);
  });
  it("finds nothing for nothing, and doesn't overlap", () => {
    expect(textMatches("aaaa", "")).toEqual([]);
    expect(textMatches("aaaa", "aa")).toEqual([[0, 2], [2, 4]]);
  });
});
