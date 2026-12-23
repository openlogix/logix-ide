// Which serial port the Serial Monitor opens (SerialMonitor.svelte). It
// never opens a port because it's the only one there: that may be another
// board's (a contributor's report, 2026-12-22). It opens the port the user
// chose for the board, told by its USB device, not by its name, which the
// computer may give to another device, or the board's own port, which Logix
// Engine knows; otherwise the user chooses.
import type { SerialChoice } from "./backend";

/** What to keep for a port the user chose (localStorage). */
export function savePort(c: SerialChoice): string {
  return JSON.stringify(c);
}

/** What savePort kept; null for none. Logix IDE 2026.12.21 and earlier kept
 * only the port's name: it stands for whatever device has that name. */
export function savedPort(text: string): SerialChoice | null {
  if (!text) return null;
  const named = (port: string): SerialChoice => ({
    device: null, who: "", label: "", port, interface: null, usb: "",
    boardUart: false, role: null, description: "", other: false,
  });
  if (!text.startsWith("{")) return named(text);
  try {
    const v = JSON.parse(text) as Partial<SerialChoice>;
    return typeof v.port === "string" ? { ...named(v.port), ...v } : null;
  } catch {
    return null;
  }
}

/** A device's USB IDs, and its serial number ("" without one). */
function usbParts(usb: string): { ids: string; serial: string } {
  const [vid = "", pid = "", ...serial] = usb.split(":");
  return { ids: `${vid}:${pid}`.toLowerCase(), serial: serial.join(":").toLowerCase() };
}

/** Whether two ports are the same one: the same USB device and interface,
 * whatever its name is now. */
function samePort(a: SerialChoice, b: SerialChoice): boolean {
  // Only a name is known (see savedPort).
  if (!a.usb || !b.usb) return a.port === b.port;
  if (a.interface != null && b.interface != null && a.interface !== b.interface) return false;
  const x = usbParts(a.usb);
  const y = usbParts(b.usb);
  if (x.ids !== y.ids) return false;
  // One of them without its serial number (a port Logix Engine tied to no
  // device): its name has to match too.
  return x.serial === y.serial || ((!x.serial || !y.serial) && a.port === b.port);
}

/** The port `wanted` among those there now, if it is: one with the same
 * name first, for devices nothing tells apart (no serial numbers). */
export function findPort(choices: SerialChoice[], wanted: SerialChoice): SerialChoice | undefined {
  const same = choices.filter((c) => samePort(c, wanted));
  return same.find((c) => c.port === wanted.port) ?? same[0];
}

/** The port to open: `wanted` (the one chosen, or open before) if it's
 * there, else the board's own port, which is never another board's (the
 * user's report, 2026-12-22: a port chosen earlier, gone since, kept the
 * Tang Nano 9K's own from opening). Undefined: wait for it, or let the user
 * choose. */
export function portToOpen(choices: SerialChoice[], wanted: SerialChoice | null): SerialChoice | undefined {
  return (wanted && findPort(choices, wanted)) ?? choices.find((c) => c.boardUart);
}
