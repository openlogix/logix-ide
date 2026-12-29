// Rename (Edit > Rename): Logix Engine finds the uses of a name
// (`find_name_uses`); this replaces them in the project's files, those that
// aren't tabs included (the debugger's file, the waveform views), and keeps
// an Undo of all of them together.

import type { NameUse } from "./backend";
import type { Match } from "./find";

/** What a rename changed: each file's text before and after. The clocks of
 *  Project Settings that go by the name follow it (`renameClock`). */
export interface Renamed {
  name: string;
  newName: string;
  files: { file: string; before: string; after: string }[];
  /** The clocks it renamed: a clock goes by its net's path from the top
   *  module (clk, div1.tick), which any module's rename may change. */
  clocks: { before: string; after: string }[];
}

type TextFile = { name: string; text: string };

/** The engine's place (from 1, in characters) as an offset in the line. */
export function offsetIn(line: string, column: number): number {
  return [...line].slice(0, column - 1).join("").length;
}

/** The engine's column (from 1, in characters) of an offset in a line. */
export function columnOf(line: string, offset: number): number {
  return [...line.slice(0, offset)].length + 1;
}

/** The uses, by file, as the editor's matches; null when a file no longer
 *  has the name where the engine found it (it changed since). */
export function matchesOf(
  files: TextFile[],
  name: string,
  uses: NameUse[],
): Map<string, Match[]> | null {
  const lines = new Map(files.map((f) => [f.name, f.text.split("\n")]));
  const found = new Map<string, Match[]>();
  for (const use of uses) {
    const text = lines.get(use.file)?.[use.line - 1];
    if (text === undefined) return null;
    const column = offsetIn(text, use.column);
    if (text.slice(column, column + name.length) !== name) return null;
    const match = { file: use.file, line: use.line, column, length: name.length, text };
    found.set(use.file, [...(found.get(use.file) ?? []), match]);
  }
  return found;
}

/** A text with its matches replaced. */
export function replaceIn(text: string, matches: Match[], newName: string): string {
  const lines = text.split("\n");
  // From the last one back, so the places before it stay right.
  for (const m of [...matches].sort((a, b) => b.line - a.line || b.column - a.column)) {
    const line = lines[m.line - 1];
    lines[m.line - 1] = line.slice(0, m.column) + newName + line.slice(m.column + m.length);
  }
  return lines.join("\n");
}

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;

/** "4 places in 3 files". */
export function placesText(uses: NameUse[]): string {
  return `${count(uses.length, "place")} in ${count(new Set(uses.map((u) => u.file)).size, "file")}`;
}

/** A clock's name after a rename, or after its Undo ("before"). */
export function renameClock(clock: string, r: Renamed, to: "before" | "after"): string {
  const from = to === "after" ? "before" : "after";
  return r.clocks.find((c) => c[from] === clock)?.[to] ?? clock;
}

/** Whether every file of a rename, but `except`, has the given text. */
export function filesAre(
  files: TextFile[],
  renamed: Renamed,
  which: "before" | "after",
  except: string | null = null,
): boolean {
  return renamed.files.every(
    (r) => r.file === except || files.find((f) => f.name === r.file)?.text === r[which],
  );
}

/**
 * The editor's Undo and Redo act on one file, and half a rename doesn't
 * build: when an edit takes one file of a rename back (or makes it again)
 * and the others are still as the rename left them, which text those must
 * get. Null for any other edit.
 */
export function followUndo(
  files: TextFile[],
  renames: Renamed[],
  file: string,
  text: string,
): { renamed: Renamed; to: "before" | "after" } | null {
  const now = files.find((f) => f.name === file)?.text;
  for (const renamed of [...renames].reverse()) {
    const r = renamed.files.find((r) => r.file === file);
    if (!r) continue;
    for (const [from, to] of [["after", "before"], ["before", "after"]] as const) {
      if (now === r[from] && text === r[to] && filesAre(files, renamed, from, file))
        return { renamed, to };
    }
  }
  return null;
}
