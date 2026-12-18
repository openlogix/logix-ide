import { describe, expect, it } from "vitest";
import { modulePorts } from "./modulePorts";

describe("modulePorts", () => {
  it("reads a Wizard's header, one port a line, with its comment", () => {
    const text = [
      "module uart (",
      "    input  wire       clk,              // 12 MHz",
      "    input  wire [7:0] tx_data,          // The byte to send",
      "    output reg  [7:0] rx_data = 8'd0,   // The last byte received",
      "    inout  wire       sda",
      ");",
      "  wire [3:0] inside;",
      "endmodule",
    ].join("\n");
    expect(modulePorts(text)).toEqual([
      { name: "clk", direction: "input", range: "", comment: "12 MHz" },
      { name: "tx_data", direction: "input", range: "[7:0]", comment: "The byte to send" },
      { name: "rx_data", direction: "output", range: "[7:0]", comment: "The last byte received" },
      { name: "sda", direction: "inout", range: "", comment: "" },
    ]);
  });

  it("skips the module's parameters, a range in them included", () => {
    const text = [
      "module counter #(",
      "    parameter integer WIDTH = 8,  // bits (the default)",
      "    parameter [3:0] STEP = 1",
      ") (",
      "    input  wire               clk,",
      "    output reg  [WIDTH - 1:0] count = 0  // (WIDTH bits)",
      ");",
      "endmodule",
    ].join("\n");
    expect(modulePorts(text).map((p) => [p.name, p.range])).toEqual([
      ["clk", ""],
      ["count", "[WIDTH-1:0]"],
    ]);
  });

  it("gives none for text without a module", () => {
    expect(modulePorts("// just a comment")).toEqual([]);
  });
});
