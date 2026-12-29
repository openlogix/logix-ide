import { describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(), Channel: vi.fn() }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn() }));

const { firstSentence } = await import("./hover");
const { nameInText } = await import("./codeHover");

describe("firstSentence", () => {
  it("keeps the first sentence, on one line", () => {
    expect(firstSentence("The text, with a line feed (written in octal as\n\\012) after it. The ones before")).toBe(
      "The text, with a line feed (written in octal as \\012) after it.",
    );
    expect(firstSentence('Where it starts otherwise: "Hello".')).toBe('Where it starts otherwise: "Hello".');
  });
  it("doesn't stop inside a number or at e.g.", () => {
    expect(firstSentence("Clocks of 1.5 ms, e.g. for a button. More.")).toBe("Clocks of 1.5 ms, e.g. for a button.");
  });
  it("stops at a list or an empty line, and takes a comment without a period", () => {
    expect(firstSentence("The states\n- idle\n- busy")).toBe("The states");
    expect(firstSentence("Clock\n\nMore. Text.")).toBe("Clock");
    expect(firstSentence("100 MHz clock")).toBe("100 MHz clock");
  });
});

describe("nameInText", () => {
  const code = "// clk here\nmodule m(input clk);\n  /* a\n  b */ wire x = 4'd3;";
  const at = (text: string, from = 0) => nameInText(code, code.indexOf(text, from) + 1);
  it("gives a name with its line and column", () => {
    expect(at("clk", 12)).toMatchObject({ name: "clk", line: 2, column: 15 });
    expect(at("x =")).toMatchObject({ name: "x", line: 4, column: 12 });
  });
  it("gives none in a comment, a number or a word of the language", () => {
    for (const x of [at("clk"), at("b */"), at("d3"), at("wire")]) expect(x).toBeNull();
  });
});
