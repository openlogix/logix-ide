import { describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(), Channel: vi.fn() }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn() }));

const { firstSentence } = await import("./hover");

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
