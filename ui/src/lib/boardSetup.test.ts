import { describe, expect, it } from "vitest";
import type { Board } from "./backend";
import {
  connectors,
  emptyState,
  fieldsToSave,
  formOf,
  formProblem,
  hasChanges,
  gridKept,
  newForm,
  nextPositionId,
  PMOD_DRAWING,
  PMOD_LAYOUT,
  pmodPinsFrom,
  pmodPinProblems,
  pmodRepeated,
  resourceAt,
  pinUsers,
  put,
  remove,
  resourceOf,
  stateFromDoc,
  stateFromFile,
  stripResource,
  whereText,
} from "./boardSetup";

const board = (id: string, extra: Partial<Board> = {}): Board => ({
  id,
  description: id,
  family: "ice40",
  familyLabel: "Lattice iCE40",
  familyOrder: 0,
  pinExtension: "pcf",
  pinComment: "#",
  dimensions: [],
  configurations: [],
  custom: false,
  fpga: null,
  ...extra,
});

const words = { type_label: "x", pins_text: "x", notes_text: "x" };
const base = board("icesugar", {
  resources: {
    clk: { type: "clock", pin: "35", mhz: 12, ...words },
    led: { type: "leds", pins: ["39", "40"], active: "low", source: { kind: "schematic" }, ...words },
    pmod2: { type: "pmod", pins: ["46", "44", "42", "37", "36", "38", "43", "45"], ...words },
  },
});

describe("stripResource", () => {
  it("drops the engine's words, and drive requirements' text only", () => {
    const r = {
      type: "leds",
      pins: ["1"],
      ...words,
      requires: [
        { type: "drive", name: "en", pins: ["2"], level: "high", text: "Drive en" },
        { type: "setup", text: "Close J1" },
      ],
    };
    expect(stripResource(r)).toEqual({
      type: "leds",
      pins: ["1"],
      requires: [
        { type: "drive", name: "en", pins: ["2"], level: "high" },
        { type: "setup", text: "Close J1" },
      ],
    });
  });
});

describe("a board's setup", () => {
  const doc = {
    $schema: "https://www.openlogix.org/schemas/logix-board-v1.json",
    name: "iCESugar",
    fpga_id: "ice40up5k-sg48",
    variants: [{ selector: { connection: "usb", memory: "flash" }, programmer: "icesprog", tested: true }],
    resources: base.resources,
    ai_hints: ["Use the RGB driver."],
  };

  it("reads a whole board file, keeping the fields it doesn't edit", () => {
    const s = stateFromDoc("mine", doc);
    expect(s.name).toBe("iCESugar");
    expect(s.fpgaId).toBe("ice40up5k-sg48");
    expect(Object.keys(s.working)).toEqual(["clk", "led", "pmod2"]);
    expect(s.working.clk).toEqual({ type: "clock", pin: "35", mhz: 12 });
    expect(s.extra).toEqual({ ai_hints: ["Use the RGB driver."] });
    expect(fieldsToSave(s)).toEqual({
      ai_hints: ["Use the RGB driver."],
      name: "iCESugar",
      fpga_id: "ice40up5k-sg48",
      variants: doc.variants,
      resources: {
        clk: { type: "clock", pin: "35", mhz: 12 },
        led: { type: "leds", pins: ["39", "40"], active: "low", source: { kind: "schematic" } },
        pmod2: { type: "pmod", pins: ["46", "44", "42", "37", "36", "38", "43", "45"] },
      },
    });
  });

  it("removes, changes, renames and adds resources, saving them in full", () => {
    const s = stateFromDoc("mine", doc);
    const before = stateFromDoc("mine", doc);
    expect(hasChanges(s, before)).toBe(false);
    remove(s, "pmod2");
    put(s, "clk", "clk12", { ...s.working.clk! });
    put(s, null, "uart", { type: "uart", tx: "46", rx: "44" });
    expect(Object.keys(s.working)).toEqual(["clk12", "led", "uart"]);
    expect(hasChanges(s, before)).toBe(true);
    expect(fieldsToSave(s).resources).toEqual({
      clk12: { type: "clock", pin: "35", mhz: 12 },
      led: { type: "leds", pins: ["39", "40"], active: "low", source: { kind: "schematic" } },
      uart: { type: "uart", tx: "46", rx: "44" },
    });
  });

  it("starts an empty board with only its name", () => {
    expect(fieldsToSave(emptyState("mine", "My board"))).toEqual({
      name: "My board",
      fpga_id: "",
      variants: [],
      resources: {},
    });
  });
});

describe("pins and connectors", () => {
  it("finds PMOD positions, pin users and where a resource is", () => {
    const s = stateFromDoc("icesugar", { resources: base.resources });
    const conns = connectors(s.working);
    expect(conns[0].pins.slice(3, 5)).toEqual([
      { position: "4", pin: "37" },
      { position: "7", pin: "36" },
    ]);
    put(s, null, "uart", { type: "uart", tx: "46", rx: "44" });
    expect(whereText(s.working.uart!, conns)).toBe("pmod2, pins 1 and 2");
    expect(whereText(s.working.clk!, conns)).toBe("");
    put(s, null, "btn", { type: "buttons", pins: ["46"] });
    expect(pinUsers(s.working).get("46")).toEqual(["uart", "btn"]);
  });

  it("reads header positions wired to pins", () => {
    const conns = connectors({ j1: { type: "header", positions: { "1": { pin: "A1" }, "2": { power: "GND" } } } });
    expect(conns).toEqual([{ name: "j1", pins: [{ position: "1", pin: "A1" }] }]);
  });
});

describe("the resource form", () => {
  it("round-trips a resource, keeping its source when nothing changed", () => {
    const r = stripResource(base.resources!.led);
    expect(resourceOf(formOf("led", r), r)).toEqual(r);
  });

  it("marks changed facts as the user's", () => {
    const r = stripResource(base.resources!.led);
    const f = formOf("led", r);
    f.pins = ["39"];
    expect(resourceOf(f, r)).toEqual({ type: "leds", pins: ["39"], active: "low", source: { kind: "user" } });
  });

  it("builds a new UART and checks the form", () => {
    const f = newForm("uart", ["uart"]);
    expect(f.name).toBe("uart2");
    expect(formProblem(f, [])).toMatch(/TX/);
    f.pin = { tx: "46", rx: "44" };
    expect(formProblem(f, ["uart2"])).toMatch(/already/);
    expect(formProblem(f, [])).toBeNull();
    expect(resourceOf(f, null)).toEqual({ type: "uart", tx: "46", rx: "44", source: { kind: "user" } });
    f.name = "2bad";
    expect(formProblem(f, [])).toMatch(/identifier/);
  });

  it("needs a clock's frequency and a PMOD's 8 pins", () => {
    const c = newForm("clock", []);
    c.pin = { pin: "35" };
    expect(formProblem(c, [])).toMatch(/MHz/);
    c.mhz = "12";
    expect(resourceOf(c, null)).toEqual({ type: "clock", pin: "35", mhz: 12, source: { kind: "user" } });
    const p = newForm("pmod", []);
    p.pins[0] = "1";
    expect(formProblem(p, [])).toMatch(/8 positions/);
  });

  it("refuses a pin twice in one resource, as Logix Engine does", () => {
    // The file Board Setup once wrote and the engine then refused.
    const p = newForm("pmod", []);
    p.pins = ["uuuu", "jj", "dd", "dd", "dd", "dd", "dd", "dd"];
    expect(formProblem(p, [])).toBe("Pin dd is at positions 3, 4, 7, 8, 9 and 10: a pin can be at only one position.");
    p.pins = ["9", "6", "6", "10", "9", "10", "20", "26"];
    expect(pmodPinProblems(p.pins)).toEqual([
      "Pin 9 is at positions 1 and 7: a pin can be at only one position.",
      "Pin 6 is at positions 2 and 3: a pin can be at only one position.",
      "Pin 10 is at positions 4 and 8: a pin can be at only one position.",
    ]);
    expect(formProblem(p, [])).toBe("Pin 9 is at positions 1 and 7: a pin can be at only one position.");
    // Repeats count even while the PMOD is partly filled in.
    expect(pmodPinProblems(["6", "6", "", "", "", "", "", ""])).toEqual([
      "Pin 6 is at positions 1 and 2: a pin can be at only one position.",
      "Give the FPGA pin of each of the PMOD's 8 positions.",
    ]);
    expect(pmodRepeated(p.pins)).toEqual(["1", "2", "3", "4", "7", "8"]);
    p.pins = ["1", "2", "3", "4", "5", "6", "7", "8"];
    expect(formProblem(p, [])).toBeNull();
    const u = newForm("uart", []);
    u.pin = { tx: "46", rx: "46" };
    expect(formProblem(u, [])).toMatch(/Pin 46 is in this resource twice/);
    const three = newForm("leds", []);
    three.pins = ["5", "5", "5"];
    expect(formProblem(three, [])).toMatch(/Pin 5 is in this resource 3 times/);
    const l = newForm("leds", []);
    l.pins = ["1", "1", "2", "2"];
    expect(formProblem(l, [])).toMatch(/Pins 1 and 2 are each in this resource more than once/);
    const h = newForm("header", []);
    h.positions = [
      { id: "1", kind: "pin", value: "12" },
      { id: "2", kind: "pin", value: "12" },
    ];
    expect(formProblem(h, [])).toMatch(/Pin 12/);
  });

  describe("a header", () => {
    const j1 = {
      type: "header",
      positions: { "1": { pin: "21" }, "2": { power: "GND" }, "3": { net: "SDA" }, "4": { unconnected: true }, "5": { unknown: true } },
      grid: [["1", "3", "5"], ["2", "4", null]],
      source: { kind: "schematic" },
    };

    it("round-trips, keeping its grid and source", () => {
      const f = formOf("j1", j1);
      expect(f.positions[1]).toEqual({ id: "2", kind: "power", value: "GND" });
      expect(f.positions[3]).toEqual({ id: "4", kind: "unconnected", value: "" });
      expect(resourceOf(f, j1)).toEqual(j1);
    });

    it("starts new with one position and checks its rows", () => {
      const f = newForm("header", []);
      expect(f.positions).toEqual([{ id: "1", kind: "pin", value: "" }]);
      expect(formProblem(f, [])).toMatch(/FPGA pin/);
      f.positions[0].value = "21";
      expect(formProblem(f, [])).toBeNull();
      f.positions.push({ id: nextPositionId(f.positions), kind: "power", value: "3V3" });
      expect(f.positions[1].id).toBe("2");
      expect(formProblem(f, [])).toMatch(/GND, VIN/);
      f.positions[1] = { id: "1", kind: "power", value: "3.3V" };
      expect(formProblem(f, [])).toMatch(/twice/);
      f.positions[1].id = "A 1";
      expect(formProblem(f, [])).toMatch(/letters, digits/);
      f.positions[1] = { id: "2", kind: "net", value: " " };
      expect(formProblem(f, [])).toMatch(/net/);
      f.positions = [];
      expect(formProblem(f, [])).toMatch(/at least one/);
    });

    it("drops its grid when its positions change", () => {
      const f = formOf("j1", j1);
      f.positions[0].kind = "unknown";
      expect(gridKept(j1, f.positions)).toBe(true);
      f.positions.pop();
      expect(gridKept(j1, f.positions)).toBe(false);
      expect(resourceOf(f, j1).grid).toBeUndefined();
    });

    it("saves a header's changes as the user's", () => {
      const s = stateFromDoc("b", { resources: { j1: { ...j1, ...words } } });
      const f = formOf("j1", s.working.j1!);
      f.positions[4] = { id: "5", kind: "pin", value: "22" };
      f.positions.splice(3, 1);
      put(s, "j1", "j1", resourceOf(f, s.working.j1!));
      const saved = (fieldsToSave(s).resources as Record<string, Record<string, unknown>>).j1;
      expect(saved.grid).toBeUndefined();
      expect(saved.source).toEqual({ kind: "user" });
      expect(Object.keys(saved.positions as object)).not.toContain("4");
      expect((saved.positions as Record<string, unknown>)["5"]).toEqual({ pin: "22" });
    });
  });
});

describe("stateFromFile", () => {
  it("takes the project's board file as it is", () => {
    const s = stateFromFile("own", JSON.stringify({ name: "Own", fpga_id: "up5k-sg48", resources: { clk: { type: "clock", pin: "35" } } }));
    expect(s).toEqual({
      boardId: "own",
      name: "Own",
      fpgaId: "up5k-sg48",
      variants: [],
      working: { clk: { type: "clock", pin: "35" } },
      extra: {},
    });
  });
  it("says why it can't read a file", () => {
    expect(stateFromFile("x", "{ bad")).toMatch(/isn't valid JSON/);
    expect(stateFromFile("x", "[]")).toMatch(/isn't a JSON object/);
  });
});

describe("PMOD_LAYOUT", () => {
  it("draws the 12 positions, the 8 pins in order and 5, 6, 11, 12 as power", () => {
    expect(PMOD_LAYOUT.map((p) => p.position)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"]);
    expect(PMOD_LAYOUT.filter((p) => !p.power).map((p) => p.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(PMOD_LAYOUT.filter((p) => p.power).map((p) => `${p.position} ${p.power}`)).toEqual(["5 GND", "6 3.3V", "11 GND", "12 3.3V"]);
  });
});

describe("PMOD_DRAWING and pmodPinsFrom", () => {
  it("draws the connector facing it, pin 1 at the top right", () => {
    expect(PMOD_DRAWING.map((row) => row.map((p) => p.power ?? p.index))).toEqual([
      ["3.3V", "GND", 3, 2, 1, 0],
      ["3.3V", "GND", 7, 6, 5, 4],
    ]);
  });
  it("copies positions 1 to 4 and 7 to 10 of a connector", () => {
    const pins = ["1", "2", "3", "4", "7", "8", "9", "10"].map((position) => ({ position, pin: `P${position}` }));
    expect(pmodPinsFrom({ name: "j2", pins: pins.slice(1) })).toEqual(["", "P2", "P3", "P4", "P7", "P8", "P9", "P10"]);
  });
});

describe("resourceAt", () => {
  const text = JSON.stringify(
    { base: "upduino31", resources: { pmod: { type: "pmod", pins: ["dd", "dd"], io_standard: "LVCMOS33" }, led: null } },
    null,
    2,
  );
  const lineOf = (s: string) => text.split("\n").findIndex((l) => l.includes(s)) + 1;
  it("names the resource a line is in", () => {
    expect(resourceAt(text, lineOf('"dd"'), null)).toBe("pmod");
    expect(resourceAt(text, lineOf("io_standard"), 9)).toBe("pmod");
    expect(resourceAt(text, lineOf('"pmod": {'), null)).toBe("pmod");
    expect(resourceAt(text, lineOf('"led"'), null)).toBe("led");
  });
  it("gives null outside the resources", () => {
    expect(resourceAt(text, lineOf('"base"'), null)).toBe(null);
    expect(resourceAt(text, 1, 1)).toBe(null);
    expect(resourceAt(text, 99, null)).toBe(null);
    expect(resourceAt("{ nope", 1, 3)).toBe(null);
  });
  it("uses the column on a one-line file", () => {
    const one = JSON.stringify({ base: "x", resources: { a: { type: "led" }, b: { io_standard: "y" } } });
    expect(resourceAt(one, 1, one.indexOf('"io_standard"') + 1)).toBe("b");
    expect(resourceAt(one, 1, one.indexOf('"led"') + 1)).toBe("a");
    expect(resourceAt(one, 1, one.indexOf('"base"') + 1)).toBe(null);
  });
});
