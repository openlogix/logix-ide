import { describe, expect, it } from "vitest";
import { selectedWord, textMatches } from "./wordHighlight";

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
