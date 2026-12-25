// The Project Settings window's logic (`ProjectSettings.svelte`): the
// project's build settings (`[clocks]`, `[build]` and `[macros]` in
// logix-ide.toml) and the clocks of its last build, as rows to edit. The
// speeds, targets and default margin come from Logix Engine's build
// (`clocks_summary`); only what the user changes is kept in the project.
import type { BuildReport, BuildSettings, ClockTarget } from "./backend";

export type ReportClock = BuildReport["clocks"][number];

/** The clocks of the project's last build, for the board it was built for. */
export interface LastClocks {
  board: string | null;
  clocks: ReportClock[];
}

/** Logix Engine's margin for a clock without one, in percent. */
export const DEFAULT_MARGIN = 20;
/** The margins the menu offers, in percent. */
const MARGINS = [0, 5, 10, 20, 30, 40, 50];

export const NO_BUILD_SETTINGS: BuildSettings = {
  checkClocks: false,
  clocks: {},
  dsp: null,
  warningsAsErrors: false,
  verboseSynthesis: false,
  verbosePnr: false,
  indentation: null,
  lineLength: null,
  macros: [],
  problem: null,
};

/** A clock in the window, with its target as edited. */
export interface ClockRow {
  name: string;
  /** The target speed's field, in MHz ("" for none). */
  mhz: string;
  margin: number;
  /** The clock in the last build; null when it isn't in the design (or nothing was built). */
  clock: ReportClock | null;
}

/** A speed as people write it: up to three decimals, without trailing zeros. */
export function mhzNumber(mhz: number): string {
  return String(Math.round(mhz * 1000) / 1000);
}

/** The clocks of the last build, then those only the settings name. */
export function clockRows(settings: BuildSettings, last: LastClocks | null): ClockRow[] {
  const row = (name: string, clock: ReportClock | null): ClockRow => {
    const own = settings.clocks[name];
    const mhz = own?.mhz ?? clock?.knownMhz ?? null;
    return {
      name,
      mhz: mhz === null ? "" : mhzNumber(mhz),
      margin: own?.margin ?? DEFAULT_MARGIN,
      clock,
    };
  };
  const built = last?.clocks ?? [];
  const others = Object.keys(settings.clocks)
    .filter((name) => !built.some((c) => c.name === name))
    .sort();
  return [...built.map((c) => row(c.name, c)), ...others.map((name) => row(name, null))];
}

/**
 * The target speed a row's field holds: NaN when it isn't a speed. Empty is
 * the speed Logix Engine knows the clock has, null when it knows none.
 */
export function rowMhz(row: ClockRow): number | null {
  const text = row.mhz.trim();
  if (text === "") return row.clock?.knownMhz ?? null;
  const n = Number(text);
  return n > 0 ? n : NaN;
}

/** The target with the margin; null without a (valid) target. */
export function withMargin(row: ClockRow): number | null {
  const mhz = rowMhz(row);
  return mhz === null || Number.isNaN(mhz) ? null : mhz * (1 + row.margin / 100);
}

/** Whether the target differs from the speed Logix Engine knows the clock has. */
export function isChanged(row: ClockRow): boolean {
  const known = row.clock?.knownMhz ?? null;
  const text = row.mhz.trim();
  return known !== null && text !== "" && text !== mhzNumber(known);
}

/** What the clock check says about a row now; null when all is well. */
export function rowProblem(row: ClockRow, built: boolean): string | null {
  if (!row.clock) return built ? "Not in the design" : null;
  const required = withMargin(row);
  if (required === null) return "Speed required";
  return row.clock.maxMhz < required ? "Too slow" : null;
}

/** The margin menu's values, with the clock's own when it's another one (written by hand). */
export function marginChoices(margin: number): number[] {
  return MARGINS.includes(margin) ? MARGINS : [...MARGINS, margin].sort((a, b) => a - b);
}

const FROM: Record<string, string> = { board: "Board clock", pll: "PLL", oscillator: "Oscillator" };

/**
 * What the clock is, for people: also when its target is another speed,
 * with the known one then ("Board clock, 12 MHz").
 */
export function fromText(row: ClockRow): string {
  const from = row.clock?.knownFrom ? (FROM[row.clock.knownFrom] ?? "") : "";
  const known = row.clock?.knownMhz ?? null;
  return from && known !== null && isChanged(row) ? `${from}, ${mhzNumber(known)} MHz` : from;
}

/** A list with the entry at `i` moved by one, up (-1) or down (1). */
export function moved<T>(list: T[], i: number, by: -1 | 1): T[] {
  const to = i + by;
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[i], next[to]] = [next[to], next[i]];
  return next;
}

/** The macros by name, letter case aside; those without a name yet stay last. */
export function sortedMacros<T extends { name: string }>(macros: T[]): T[] {
  const key = (m: T) => m.name.trim().toLowerCase();
  return [...macros].sort((a, b) => {
    const [x, y] = [key(a), key(b)];
    if (x === "" || y === "") return Number(x === "") - Number(y === "");
    return x < y ? -1 : x > y ? 1 : 0;
  });
}

/** The first thing in the window that isn't right, or null. */
export function settingsProblem(rows: ClockRow[], macros: BuildSettings["macros"]): string | null {
  const bad = rows.find((r) => Number.isNaN(rowMhz(r) ?? 0));
  if (bad) return `The target speed of ${bad.name} must be a number above 0, in MHz.`;
  const names = new Set<string>();
  for (const m of macros) {
    const name = m.name.trim();
    if (name === "") {
      if (m.value.trim() === "") continue;
      return `The macro with the value ${m.value} needs a name.`;
    }
    if (!/^[A-Za-z_][A-Za-z0-9_$]*$/.test(name)) {
      return `"${name}" can't be a macro's name: use letters, digits and _, not starting with a digit.`;
    }
    if (names.has(name)) return `There are two macros named ${name}.`;
    names.add(name);
  }
  return null;
}

/** The style when the project doesn't set it: the examples' and the Wizards' modules'. */
export const DEFAULT_INDENTATION = 2;
export const DEFAULT_LINE_LENGTH = 80;

/** A menu's choices, with the current value among them when the file has another. */
export function choicesWith(choices: number[], current: number): number[] {
  return [...new Set([...choices, current])].sort((a, b) => a - b);
}

/** The settings to keep: only what differs from the defaults and the known speeds. */
export function editedSettings(
  check: boolean,
  rows: ClockRow[],
  dsp: boolean | null,
  dspDefault: boolean | null,
  switches: Pick<BuildSettings, "warningsAsErrors" | "verboseSynthesis" | "verbosePnr">,
  style: { indentation: number; lineLength: number },
  macros: BuildSettings["macros"],
): BuildSettings {
  const clocks: Record<string, ClockTarget> = {};
  for (const row of [...rows].sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const known = row.clock?.knownMhz ?? null;
    const mhz = rowMhz(row);
    const target: ClockTarget = {
      mhz: mhz !== null && (known === null || isChanged(row)) ? mhz : null,
      margin: row.margin === DEFAULT_MARGIN ? null : row.margin,
    };
    if (target.mhz !== null || target.margin !== null) clocks[row.name] = target;
  }
  return {
    checkClocks: check,
    clocks,
    // On an FPGA without DSP blocks there's no choice: what's kept stays.
    dsp: dspDefault !== null && dsp === dspDefault ? null : dsp,
    ...switches,
    indentation: style.indentation === DEFAULT_INDENTATION ? null : style.indentation,
    lineLength: style.lineLength === DEFAULT_LINE_LENGTH ? null : style.lineLength,
    macros: macros
      .filter((m) => m.name.trim() !== "")
      .map((m) => ({ name: m.name.trim(), value: m.value })),
    problem: null,
  };
}
