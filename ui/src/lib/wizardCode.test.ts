import { describe, expect, it } from "vitest";
import { moduleCode } from "./wizardCode";

// A block as Logix Engine writes it: the begin line, the hint, the values
// (with an inner object, whose "}" is indented), the module's own comments,
// the module and the end line.
const BLOCK = [
  "// ---- Begin Open Logix Wizard ----",
  "// To change this code, open it in its Wizard again, with the values below.",
  "// {",
  '//   "wizard": "clock_divider",',
  '//   "version": 4,',
  '//   "parameters": {',
  '//     "module_name": "clock_divider"',
  "//   }",
  "// }",
  "// Clock enable: enable is 1 for one cycle of clk every DIVISOR cycles.",
  "// DIVISOR, 2 or more, must be set where the module is instantiated.",
  "module clock_divider;",
  "endmodule",
  "// ---- End Open Logix Wizard (#cab2) ----",
].join("\n");

describe("moduleCode", () => {
  it("keeps the module's own comments above it, without the hint and values", () => {
    expect(moduleCode(BLOCK)).toBe(
      [
        "// Clock enable: enable is 1 for one cycle of clk every DIVISOR cycles.",
        "// DIVISOR, 2 or more, must be set where the module is instantiated.",
        "module clock_divider;",
        "endmodule",
      ].join("\n"),
    );
  });

  it("leaves out every opening comment line when there are no values", () => {
    const block = [
      "// ---- Begin Open Logix Wizard ----",
      "// A note",
      "module m;",
      "endmodule",
      "// ---- End Open Logix Wizard ----",
    ].join("\n");
    expect(moduleCode(block)).toBe("module m;\nendmodule");
  });

  it("gives text without a begin line as it is", () => {
    expect(moduleCode("module m;\nendmodule")).toBe("module m;\nendmodule");
  });
});
