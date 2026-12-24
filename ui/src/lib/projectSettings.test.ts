import { describe, expect, it } from "vitest";
import {
  clockRows,
  editedSettings,
  isChanged,
  marginChoices,
  NO_BUILD_SETTINGS,
  rowProblem,
  settingsProblem,
  withMargin,
  type LastClocks,
  type ReportClock,
} from "./projectSettings";

const clock = (name: string, maxMhz: number, knownMhz: number | null): ReportClock => ({
  name, net: name, maxMhz, knownMhz, knownFrom: knownMhz === null ? null : "board",
  targetMhz: knownMhz, marginPercent: 20, requiredMhz: null, result: null,
});
const last: LastClocks = {
  board: "icesugar-1-5",
  clocks: [clock("clk", 44.9, 12), clock("pix_clk", 55, 48), clock("slow", 90, null)],
};

describe("project settings", () => {
  it("lists the last build's clocks with their known speeds, then the ones not in it", () => {
    const rows = clockRows(
      { ...NO_BUILD_SETTINGS, clocks: { old: { mhz: 5, margin: null }, pix_clk: { mhz: null, margin: 10 } } },
      last,
    );
    expect(rows.map((r) => [r.name, r.mhz, r.margin])).toEqual([
      ["clk", "12", 20], ["pix_clk", "48", 10], ["slow", "", 20], ["old", "5", 20],
    ]);
    expect(rows.map((r) => rowProblem(r, true))).toEqual([null, null, "Speed required", "Not in the design"]);
    expect(withMargin(rows[1])).toBeCloseTo(52.8);
    rows[1].margin = 20;
    expect(rowProblem(rows[1], true)).toBe("Too slow");
    // Nothing built yet: no word on whether it's in the design.
    expect(rowProblem(clockRows({ ...NO_BUILD_SETTINGS, clocks: { a: { mhz: 1, margin: null } } }, null)[0], false)).toBeNull();
  });

  it("keeps only what differs from the known speed and the defaults", () => {
    const rows = clockRows(NO_BUILD_SETTINGS, last);
    expect(editedSettings(false, rows, true, true, [])).toEqual(NO_BUILD_SETTINGS);
    rows[0].mhz = " 25.175 ";
    expect(isChanged(rows[0])).toBe(true);
    rows[1].margin = 0;
    rows[2].mhz = "3";
    expect(editedSettings(true, rows, false, true, [{ name: " W ", value: "8" }, { name: "", value: "" }])).toEqual({
      checkClocks: true,
      clocks: {
        clk: { mhz: 25.175, margin: null },
        pix_clk: { mhz: null, margin: 0 },
        slow: { mhz: 3, margin: null },
      },
      dsp: false,
      macros: [{ name: "W", value: "8" }],
      problem: null,
    });
    // An emptied field goes back to the known speed.
    rows[0].mhz = "";
    expect(editedSettings(true, rows, true, true, []).clocks.clk).toBeUndefined();
  });

  it("refuses speeds and macro names that can't be", () => {
    const rows = clockRows(NO_BUILD_SETTINGS, last);
    expect(settingsProblem(rows, [])).toBeNull();
    for (const bad of ["-1", "0", "fast"]) {
      rows[0].mhz = bad;
      expect(settingsProblem(rows, [])).toContain("target speed of clk");
    }
    expect(settingsProblem([], [{ name: "2x", value: "" }])).toContain("can't be a macro's name");
    expect(settingsProblem([], [{ name: "", value: "8" }])).toContain("needs a name");
    expect(settingsProblem([], [{ name: "A", value: "" }, { name: "A", value: "1" }])).toContain("two macros named A");
  });

  it("offers a margin written by hand too", () => {
    expect(marginChoices(20)).toEqual([0, 5, 10, 20, 30, 40, 50]);
    expect(marginChoices(12)).toEqual([0, 5, 10, 12, 20, 30, 40, 50]);
  });
});
