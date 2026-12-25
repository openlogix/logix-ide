import { describe, expect, it } from "vitest";
import { choicesWith,
  clockRows,
  editedSettings,
  fromText,
  isChanged,
  marginChoices,
  moved,
  NO_BUILD_SETTINGS,
  rowProblem,
  settingsProblem,
  sortedMacros,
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

const OFF = { warningsAsErrors: false, verboseSynthesis: false, verbosePnr: false };
const STYLE = { indentation: 2, lineLength: 80 };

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
    expect(editedSettings(false, rows, true, true, OFF, STYLE, [])).toEqual(NO_BUILD_SETTINGS);
    rows[0].mhz = " 25.175 ";
    expect(isChanged(rows[0])).toBe(true);
    // Still the board's clock, with its own speed in view.
    expect(fromText(rows[0])).toBe("Board clock, 12 MHz");
    expect(fromText(rows[1])).toBe("Board clock");
    expect(fromText(rows[2])).toBe("");
    rows[1].margin = 0;
    rows[2].mhz = "3";
    expect(editedSettings(true, rows, false, true, { ...OFF, warningsAsErrors: true, verbosePnr: true }, { indentation: 4, lineLength: 80 }, [{ name: " W ", value: "8" }, { name: "", value: "" }])).toEqual({
      checkClocks: true,
      clocks: {
        clk: { mhz: 25.175, margin: null },
        pix_clk: { mhz: null, margin: 0 },
        slow: { mhz: 3, margin: null },
      },
      dsp: false,
      warningsAsErrors: true,
      verboseSynthesis: false,
      verbosePnr: true,
      indentation: 4,
      lineLength: null,
      macros: [{ name: "W", value: "8" }],
      problem: null,
    });
    // An emptied field goes back to the known speed.
    rows[0].mhz = "";
    expect(withMargin(rows[0])).toBeCloseTo(14.4);
    expect(editedSettings(true, rows, true, true, OFF, STYLE, []).clocks.clk).toBeUndefined();
  });

  it("offers a value of the file's own", () => {
    expect(choicesWith([2, 4, 8], 4)).toEqual([2, 4, 8]);
    expect(choicesWith([2, 4, 8], 3)).toEqual([2, 3, 4, 8]);
  });

  it("orders the macros by hand and by name", () => {
    const names = (list: { name: string }[]) => list.map((m) => m.name).join(" ");
    const list = ["b", "", "C", "a"].map((name) => ({ name, value: "" }));
    expect(names(sortedMacros(list))).toBe("a b C ");
    expect(names(moved(list, 2, -1))).toBe("b C  a");
    expect(names(moved(list, 0, 1))).toBe(" b C a");
    expect(moved(list, 0, -1)).toBe(list);
    expect(moved(list, 3, 1)).toBe(list);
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
