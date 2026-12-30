// The pin file's form (PinForm.svelte), without its looks: its rows, from
// the design's ports and the pin file as Logix Engine reads it, a folded
// bus's summary, and the pin list's search.

import type { BoardPins, DesignPort, PinEntry, PinFile, PinGroup, PinInfo } from "./backend";

/** One bit's row. */
export interface BitRow {
  /** As the pin file names it: led[0]. */
  bit: string;
  /** What the file says about it; null when it doesn't name it. */
  entry: PinEntry | null;
}

/** A port: one row, or a bus of them that folds. */
export interface PortRows {
  name: string;
  range: string;
  /** Empty when the design's ports aren't known. */
  direction: string;
  bus: boolean;
  bits: BitRow[];
}

/** The design's ports, each with its bits; without them (the design can't
 *  be read yet), those the file names. */
export function portRows(ports: DesignPort[] | null, file: PinFile | null): PortRows[] {
  const entries = file?.entries ?? [];
  if (ports) {
    return ports.map((p) => ({
      name: p.name,
      range: p.range ?? "",
      direction: p.direction,
      bus: p.range !== undefined,
      bits: p.bits.map((bit) => ({ bit, entry: entries.find((e) => e.port === bit) ?? null })),
    }));
  }
  const rows: PortRows[] = [];
  for (const entry of entries) {
    const bus = /^(.+)\[\d+\]$/.exec(entry.port)?.[1];
    const row = { bit: entry.port, entry };
    const same = bus && rows.find((r) => r.bus && r.name === bus);
    if (same) same.bits.push(row);
    else rows.push({ name: bus ?? entry.port, range: bus ? "[ ]" : "", direction: "", bus: !!bus, bits: [row] });
  }
  return rows;
}

/** The entries of ports the design doesn't have. */
export function strangers(ports: DesignPort[] | null, file: PinFile | null): PinEntry[] {
  return ports ? (file?.entries ?? []).filter((e) => e.in_design === false) : [];
}

export const hasError = (r: BitRow) => !!r.entry?.problems?.some((p) => p.level === "error");
const hasWarning = (r: BitRow) => !!r.entry?.problems?.some((p) => p.level === "warning");
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** What a folded bus says in place of its bits. */
export function busSummary(
  row: PortRows,
  pins: BoardPins | null,
): { place: string; settings: string; notes: { level: "error" | "warning"; text: string }[] } {
  const placed = row.bits.map((b) => b.entry).filter((e): e is PinEntry => !!e?.pin);
  // The group that has them all: the first one, as in the pin list.
  const group = pins?.groups.find((g) => placed.every((e) => g.pins.some((p) => p.pin === e.pin)));
  const texts = [...new Set(placed.map((e) => e.settings_text + (e.unread?.length ? "+" : "")))];
  const none = row.bits.length - placed.length;
  const bad = row.bits.filter(hasError).length;
  const noted = row.bits.filter((b) => !hasError(b) && hasWarning(b)).length;
  const notes: { level: "error" | "warning"; text: string }[] = [];
  if (none) notes.push({ level: "error", text: `${count(none, "bit has", "bits have")} no pin.` });
  if (bad) notes.push({ level: "error", text: `${count(bad, "bit has", "bits have")} a problem.` });
  if (noted) notes.push({ level: "warning", text: `${count(noted, "bit has", "bits have")} a note.` });
  return {
    place: placed.length
      ? `${group?.title ?? "Several places"}, ${count(placed.length, "pin", "pins")}`
      : "",
    settings: texts.length > 1 ? "Not all the same" : (placed[0]?.settings_text ?? ""),
    notes,
  };
}

/** The form's one line on the whole file. */
export function summary(rows: PortRows[], known: boolean): { ok: boolean; text: string } {
  const bits = rows.flatMap((r) => r.bits);
  const none = bits.filter((b) => !b.entry?.pin).length;
  const bad = bits.filter(hasError).length;
  const parts = [
    none ? `${count(none, "signal has", "signals have")} no pin` : "",
    bad ? `${count(bad, "signal has", "signals have")} a problem` : "",
  ].filter(Boolean);
  if (parts.length) return { ok: false, text: `${parts.join(", ")}.` };
  if (!known) return { ok: true, text: "" };
  return { ok: true, text: bits.length ? "Every signal has a pin." : "The design has no ports." };
}

/** A pin's name on the board: what it's wired to, else its number. */
export function pinLabel(pins: BoardPins | null, pin: string): string {
  return pins?.pins.find((p) => p.pin === pin)?.places[0] ?? `Pin ${pin}`;
}

/** The design's port on each pin, but `port` itself. A file's line for a
 *  port the design doesn't have uses nothing. */
export function usedPins(file: PinFile | null, port: string): Map<string, string> {
  const used = new Map<string, string>();
  for (const e of file?.entries ?? []) {
    if (e.pin && e.port !== port && e.in_design !== false) used.set(e.pin, e.port);
  }
  return used;
}

/**
 * The groups that match the search, a list's or a flow's with only their
 * matching pins; a connector stays whole. "pmod2" finds PMOD 2, and "35"
 * the pin 35 and what has 35 in its name. A group of pins the board uses
 * for nothing (no `places`) is searched by their numbers alone.
 */
export function findPins(board: BoardPins, search: string): PinGroup[] {
  const plain = (s: string) => s.toLowerCase().replace(/\s+/g, "");
  const q = plain(search);
  if (!q) return board.groups;
  const used = new Set(board.pins.filter((p) => p.places.length).map((p) => p.pin));
  const out: PinGroup[] = [];
  for (const g of board.groups) {
    const other = !g.pins.some((p) => used.has(p.pin));
    const pins = g.pins.filter(
      (p) =>
        p.pin.toLowerCase() === q ||
        (other
          ? p.pin.toLowerCase().startsWith(q)
          : plain(p.text).includes(q) ||
            plain(g.title).includes(q) ||
            plain(`${g.title}, pin ${p.text}`).includes(q)),
    );
    if (pins.length) out.push(g.layout === "grid" ? g : { ...g, pins });
  }
  return out;
}

/** The pin Enter picks: the search's exact pin, else the first found. */
export function firstPin(found: PinGroup[], search: string): string | null {
  const all = found.flatMap((g) => g.pins);
  const exact = all.find((p) => p.pin.toLowerCase() === search.trim().toLowerCase());
  return (exact ?? all[0])?.pin ?? null;
}

/** A pin's hover text: every place it's wired to, and who uses it. */
export function pinTitle(info: PinInfo | undefined, pin: string, usedBy?: string): string {
  return [`Pin ${pin}`, ...(info?.places ?? []), info?.warning, usedBy ? `Used by ${usedBy}` : ""]
    .filter(Boolean)
    .join("\n");
}
