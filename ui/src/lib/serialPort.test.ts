import { describe, expect, it } from "vitest";
import type { SerialChoice } from "./backend";
import { findPort, portToOpen, savedPort, savePort } from "./serialPort";

const port = (port: string, usb: string, more: Partial<SerialChoice> = {}): SerialChoice => ({
  device: `usb:1-1:${usb}`, who: "a device", label: "a device", port, usb, interface: 0,
  boardUart: false, role: null, description: "", other: false, ...more,
});
const mini = port("/dev/ttyACM0", "1209:0002:");
const adapter = port("/dev/ttyUSB0", "0403:6014:FT1");

describe("the port to open", () => {
  it("never takes a port only because it's the only one", () => {
    expect(portToOpen([adapter], null)).toBeUndefined();
    expect(portToOpen([adapter], mini)).toBeUndefined();
    expect(portToOpen([], null)).toBeUndefined();
  });

  it("takes the chosen port, else the board's own", () => {
    const uart = port("/dev/ttyUSB1", "0403:6010:A1", { interface: 1, boardUart: true });
    expect(portToOpen([uart, mini], mini)).toBe(mini);
    expect(portToOpen([adapter, uart], null)).toBe(uart);
    // A chosen port that's away: the board's own, never another board's.
    expect(portToOpen([adapter, uart], mini)).toBe(uart);
    // Another board of the same kind: its own port is the board's as well.
    const second = { ...uart, usb: "0403:6010:B2", port: "/dev/ttyUSB3" };
    expect(portToOpen([adapter, second], uart)).toBe(second);
  });

  it("knows a port by its device, not its name", () => {
    // Another device got the Mini's old name.
    expect(portToOpen([{ ...adapter, port: "/dev/ttyACM0" }], mini)).toBeUndefined();
    // The Mini is back under another name, in another USB socket.
    const moved = { ...mini, port: "/dev/ttyACM1", device: "usb:2-4:1209:0002:" };
    expect(portToOpen([adapter, moved], mini)).toBe(moved);
    // The same chip's other port, and another chip of the same kind.
    expect(findPort([{ ...adapter, interface: 1 }], adapter)).toBeUndefined();
    expect(findPort([{ ...adapter, usb: "0403:6014:FT2" }], adapter)).toBeUndefined();
  });

  it("goes by the name when nothing else tells two devices apart", () => {
    const a = port("/dev/ttyUSB0", "1a86:7523:", { device: null, other: true });
    const b = { ...a, port: "/dev/ttyUSB1" };
    expect(findPort([a, b], b)).toBe(b);
    // One without its serial number: only under the same name.
    const known = port("/dev/ttyUSB0", "1a86:7523:S1");
    expect(findPort([a], known)).toBe(a);
    expect(findPort([b], known)).toBeUndefined();
  });

  it("keeps a chosen port, and reads the names kept before", () => {
    expect(savedPort(savePort(mini))).toEqual(mini);
    expect(savedPort("")).toBeNull();
    expect(savedPort("{broken")).toBeNull();
    const old = savedPort("/dev/ttyUSB0")!;
    expect(portToOpen([mini, adapter], old)).toBe(adapter);
    expect(portToOpen([mini], old)).toBeUndefined();
  });
});
