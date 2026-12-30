import { describe, expect, it } from "vitest";
import type { BoardPins, DesignPort, PinEntry, PinFile } from "./backend";
import { busSummary, findPins, firstPin, pinLabel, portRows, strangers, summary, usedPins } from "./pinForm";

const entry = (port: string, pin: string | undefined, more: Partial<PinEntry> = {}): PinEntry => ({
  port, pin, line: 1, in_design: true, settings_text: "", offers: [], ...more,
});
const file = (...entries: PinEntry[]): PinFile => ({ text: "", changed: false, entries, missing: [], other_lines: [] });
const ports: DesignPort[] = [
  { name: "clk", direction: "input", bits: ["clk"], clock: true },
  { name: "led", direction: "output", range: "[1:0]", bits: ["led[0]", "led[1]"], clock: false },
];
const pins: BoardPins = {
  groups: [
    { title: "Clocks", layout: "list", pins: [{ pin: "35", text: "Clock, 12 MHz" }] },
    { title: "LEDs", layout: "list", pins: [{ pin: "10", text: "LED 0" }, { pin: "11", text: "LED 1" }] },
    { title: "PMOD 2", layout: "grid", pins: [{ pin: "3", text: "1" }, { pin: "46", text: "2" }], grid: [] },
    { title: "Other pins of the FPGA", layout: "flow", pins: [{ pin: "13", text: "13" }, { pin: "36", text: "36" }] },
  ],
  pins: [
    { pin: "35", places: ["Clock, 12 MHz"] },
    { pin: "10", places: ["LED 0", "PMOD 1, pin 1"] },
    { pin: "11", places: ["LED 1"] },
    { pin: "3", places: ["PMOD 2, pin 1"] },
    { pin: "46", places: ["PMOD 2, pin 2"] },
    { pin: "13", places: [] },
    { pin: "36", places: [] },
  ],
  settings: { settings: [], io_standards: [], pulls: [], global_clocks: [], bank_voltages: [] },
};

describe("the pin form's rows", () => {
  it("are the design's ports, with what the file says of each bit", () => {
    const f = file(entry("clk", "35"), entry("led[1]", "11"), entry("old", "9", { in_design: false }));
    const rows = portRows(ports, f);
    expect(rows.map((r) => [r.name, r.bus, r.bits.map((b) => b.entry?.pin)])).toEqual([
      ["clk", false, ["35"]],
      ["led", true, [undefined, "11"]],
    ]);
    expect(strangers(ports, f).map((e) => e.port)).toEqual(["old"]);
    expect(summary(rows, true)).toEqual({ ok: false, text: "1 signal has no pin." });
    expect(usedPins(f, "clk")).toEqual(new Map([["11", "led[1]"]]));
  });

  it("are the file's own while the design can't be read", () => {
    const f = file(entry("clk", "35", { in_design: undefined }), entry("led[0]", "10"), entry("led[1]", "11"));
    const rows = portRows(null, f);
    expect(rows.map((r) => [r.name, r.bits.length])).toEqual([["clk", 1], ["led", 2]]);
    expect(strangers(null, f)).toEqual([]);
    expect(summary(rows, false)).toEqual({ ok: true, text: "" });
  });

  it("say what a folded bus holds", () => {
    const led = (...e: PinEntry[]) => busSummary(portRows(ports, file(...e))[1], pins);
    expect(led(entry("led[0]", "10"), entry("led[1]", "11"))).toEqual({ place: "LEDs, 2 pins", settings: "", notes: [] });
    const mixed = led(
      entry("led[0]", "10", { settings_text: "3.3 V", problems: [{ level: "error", text: "x" }] }),
      entry("led[1]", "3", { settings_text: "1.8 V", problems: [{ level: "warning", text: "x" }] }),
    );
    expect(mixed.place).toBe("Several places, 2 pins");
    expect(mixed.settings).toBe("Not all the same");
    expect(mixed.notes.map((n) => n.text)).toEqual(["1 bit has a problem.", "1 bit has a note."]);
    expect(led().notes.map((n) => n.text)).toEqual(["2 bits have no pin."]);
  });
});

describe("the pin list", () => {
  const found = (q: string) => findPins(pins, q).map((g) => [g.title, g.pins.map((p) => p.pin)]);
  it("finds a pin by its name, its connector or its number", () => {
    expect(found("led 1")).toEqual([["LEDs", ["11"]]]);
    expect(found("pmod2")).toEqual([["PMOD 2", ["3", "46"]]]);
    expect(found("35")).toEqual([["Clocks", ["35"]]]);
    expect(found("3")).toEqual([["PMOD 2", ["3", "46"]], ["Other pins of the FPGA", ["36"]]]);
    expect(found("nothing")).toEqual([]);
    expect(found(" ")).toHaveLength(4);
  });
  it("picks the exact pin on Enter, else the first", () => {
    expect(firstPin(findPins(pins, "46"), "46")).toBe("46");
    expect(firstPin(findPins(pins, "led"), "led")).toBe("10");
    expect(firstPin([], "x")).toBeNull();
  });
  it("names a pin by its main place", () => {
    expect(pinLabel(pins, "10")).toBe("LED 0");
    expect(pinLabel(pins, "13")).toBe("Pin 13");
  });
});
