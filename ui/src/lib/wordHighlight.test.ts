import { describe, expect, it } from "vitest";
import { selectedWord, wordRanges } from "./wordHighlight";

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
