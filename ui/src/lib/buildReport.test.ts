import { describe, expect, it } from "vitest";
import type { BuildReport } from "./backend";
import { clockCheckText, outputReport, percentText, reportRows, reportText, unusedCount } from "./buildReport";

// As Logix Engine's build gives them (resources sorted by name).
const ice40: BuildReport = {
  resources: [
    { name: "ICESTORM_LC", description: "Logic cell: a 4-input LUT, a flip-flop and carry logic", used: 27, available: 7680, percent: 0.4, displayPercent: "1%" },
    { name: "ICESTORM_RAM", description: "Block RAM, 4 Kbit", used: 0, available: 32, percent: 0, displayPercent: "0%" },
    { name: "NEW_THING", description: null, used: 3, available: 0, percent: null, displayPercent: null },
    { name: "SB_IO", description: "I/O pin", used: 9, available: 107, percent: 8.4, displayPercent: "9%" },
  ],
  clocks: [
    {
      name: "sys_clk", net: "sys_clk$SB_IO_IN_$glb_clk", maxMhz: 194.3634, knownMhz: 12, knownFrom: "board",
      targetMhz: 12, marginPercent: 20, requiredMhz: 14.4, result: null,
    },
  ],
  clockCheck: "off",
  unusedClocks: [],
  text: "The design uses 27 of 7680 logic cells (0.4%).",
  summaryLine: "Uses 0.4% of logic cells.",
};

describe("build report window", () => {
  it("shows the used resources by default, all on request", () => {
    expect(reportRows(ice40, false, "").map((r) => r.name)).toEqual(["ICESTORM_LC", "NEW_THING", "SB_IO"]);
    expect(reportRows(ice40, true, "")).toHaveLength(4);
    expect(unusedCount(ice40)).toBe(1);
  });

  it("filters by name or description, ignoring case", () => {
    expect(reportRows(ice40, true, "ram").map((r) => r.name)).toEqual(["ICESTORM_RAM"]);
    expect(reportRows(ice40, true, "icestorm_lc").map((r) => r.name)).toEqual(["ICESTORM_LC"]);
    expect(reportRows(ice40, true, "pin").map((r) => r.name)).toEqual(["SB_IO"]);
    // Unused rows stay hidden while filtering, unless shown.
    expect(reportRows(ice40, false, "ram")).toEqual([]);
  });

  it("shows the engine's shares, empty when unused, n/a when invalid", () => {
    const r = (used: number, displayPercent: string | null) => ({
      name: "X", description: null, used, available: 100, percent: null, displayPercent,
    });
    expect(percentText(r(0, "0%"))).toBe("");
    expect(percentText(r(1, "1%"))).toBe("1%");
    expect(percentText(r(5, null))).toBe("n/a");
  });

  it("copies as text columns", () => {
    const rows = reportRows(ice40, false, "");
    expect(reportText("Board Utilization: blinky", rows, ice40)).toBe(
      [
        "Board Utilization: blinky",
        "",
        "Resource     Used  Available    %  Description",
        "ICESTORM_LC    27       7680   1%  Logic cell: a 4-input LUT, a flip-flop and carry logic",
        "NEW_THING       3          0  n/a",
        "SB_IO           9        107   9%  I/O pin",
        "",
        "Clock check: off",
        "",
        "Clock    Target speed  Margin  With margin  Max speed  Net",
        "sys_clk      12.0 MHz     20%     14.4 MHz  194.4 MHz  sys_clk$SB_IO_IN_$glb_clk",
        "",
      ].join("\n"),
    );
  });

  it("says how the clock check went, with the clocks that failed in red", () => {
    const failed: BuildReport = {
      ...ice40,
      clocks: [
        { ...ice40.clocks[0], result: "ok" },
        { ...ice40.clocks[0], name: "pix_clk", targetMhz: 200, requiredMhz: 240, result: "too_slow" },
      ],
      clockCheck: "failed",
      unusedClocks: ["old"],
      text: "The design uses 27 of 7680 logic cells (0.4%).\nClock sys_clk: max 194.4 MHz. OK.\nClock pix_clk: Too slow.\nClock old: not in the design.",
    };
    expect(clockCheckText(failed)).toBe("Clock check: on, 2 of 3 clocks failed");
    expect(clockCheckText({ ...failed, clockCheck: "passed" })).toBe("Clock check: on, all clocks passed");
    expect(outputReport(failed)).toEqual([
      "The design uses 27 of 7680 logic cells (0.4%).",
      "Clock sys_clk: max 194.4 MHz. OK.",
      "\x1b[31mClock pix_clk: Too slow.\x1b[0m",
      "\x1b[31mClock old: not in the design.\x1b[0m",
    ]);
    // With the check off, a clock too slow for its target is red too.
    const off: BuildReport = {
      ...failed,
      clocks: failed.clocks.map((c) => ({ ...c, result: null })),
      clockCheck: "off",
      unusedClocks: [],
      text: "Clock sys_clk: max 194.4 MHz.\nClock pix_clk: max 194.4 MHz.",
    };
    const red = (r: BuildReport) => outputReport(r).filter((l) => l.startsWith("\x1b[31m"));
    expect(red(off)).toEqual([
      "\x1b[31mClock pix_clk: max 194.4 MHz, target 200 MHz + 20% = 240 MHz.\x1b[0m",
    ]);
    // Not in a debug build, which the debugger slows down.
    expect(red({ ...off, clockCheck: "skipped" })).toEqual([]);
    const copied = reportText("T", [], failed);
    expect(copied).toContain("Clock check: on, 2 of 3 clocks failed");
    expect(copied).toMatch(/pix_clk +200\.0 MHz +20% +240\.0 MHz +194\.4 MHz +Too slow +sys_clk\$/);
    expect(copied).toMatch(/old +Not in the design/);
  });
});
