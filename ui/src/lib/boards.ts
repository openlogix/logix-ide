import type { Board, BoardComparison, ProjectBoards } from "./backend";

/** A titled group of boards in the board picker. */
export interface BoardGroup {
  /** Unique among the groups: its label. */
  key: string;
  label: string;
  boards: Board[];
  /**
   * "custom" (the project's boards folder) and "recent" (Recently
   * used) start expanded; FPGA family groups start collapsed, and their
   * state is remembered. All can be collapsed.
   */
  kind: "custom" | "recent" | "family";
}

/** The board picker's group of the project's own boards (boards folder). */
export const CUSTOM_GROUP = "Custom boards";
/** The board picker's group of the boards chosen most recently. */
export const RECENT_GROUP = "Recently used";

/** What groups a board by FPGA family, as Logix Engine describes it. */
type Family = Pick<Board, "family" | "familyLabel" | "familyOrder">;

/**
 * Splits `items` by FPGA family (`board` gives an item's board), in Logix
 * Engine's order (its catalog's `families`), then others by name.
 */
export function groupByFamily<T>(
  items: T[],
  board: (item: T) => Family,
): { label: string; items: T[] }[] {
  const families = new Map<string, Family>();
  for (const item of items) {
    const b = board(item);
    if (!families.has(b.family)) families.set(b.family, b);
  }
  return [...families.values()]
    .sort((a, b) => a.familyOrder - b.familyOrder || a.familyLabel.localeCompare(b.familyLabel))
    .map((a) => ({
      label: a.familyLabel,
      items: items.filter((item) => board(item).family === a.family),
    }));
}

/**
 * The console lines for problems Logix Engine found in the project's
 * boards folder, in red: one per problem at line and column, the
 * file named as the engine was asked (`/Users/you/blinky/boards folder:4:3:
 * error: Trailing comma.` in a saved project), like build errors, so the
 * user can find them in the editor they edit it with; the engine's message
 * when it gives no locations.
 */
export function boardsProblemLines(problem: NonNullable<ProjectBoards["problem"]>): string[] {
  const red = (text: string) => `\x1b[31m${text}\x1b[0m`;
  if (problem.diagnostics.length === 0) return [red(problem.message)];
  return problem.diagnostics.map((d) => {
    const at = [d.file ?? "", d.line, d.column].filter((x) => x != null).join(":");
    return red(`${at}: ${d.severity === "error" ? "error" : "warning"}: ${d.message}`);
  });
}

/**
 * The board picker's groups: "Custom boards", the project's own boards
 * (boards folder; "custom" rather than "project", since a project's
 * catalog board is its board too: the user's naming, 2026-11-07), then the
 * boards chosen most recently (`recent`, newest first, the ones still
 * offered), then every board by FPGA family, the project's own
 * boards included. With a search query, only boards whose name, id,
 * family or FPGA (part number or ID) contains it; empty groups are
 * left out, except "Custom boards" when `customProblem` (its file has
 * problems, so the group says so instead of listing boards).
 */
export function boardGroups(
  boards: Board[],
  recent: string[],
  query: string,
  customProblem = false,
): BoardGroup[] {
  const q = query.trim().toLowerCase();
  // The FPGA's part number and ID count too, though the list doesn't show
  // them, so "up5k" or "xc7a35t" finds the boards with that FPGA.
  const matches = (b: Board) =>
    !q ||
    [b.description, b.id, b.familyLabel, b.fpga?.partNumber ?? "", b.fpga?.id ?? ""].some((t) =>
      t.toLowerCase().includes(q),
    );
  const shown = boards.filter(matches);

  const groups: BoardGroup[] = [];
  // The project's own boards first (also in their family's group);
  // with problems in its file, the group stays, empty, to say so.
  const custom = shown.filter((b) => b.custom);
  if (custom.length > 0 || customProblem)
    groups.push({ key: CUSTOM_GROUP, label: CUSTOM_GROUP, boards: custom, kind: "custom" });
  const recentBoards = recent
    .map((id) => shown.find((b) => b.id === id))
    .filter((b): b is Board => b !== undefined);
  if (recentBoards.length > 0)
    groups.push({ key: RECENT_GROUP, label: RECENT_GROUP, boards: recentBoards, kind: "recent" });
  // In their family's group too, first.
  const customFirst = [...custom, ...shown.filter((b) => !b.custom)];
  for (const g of groupByFamily(customFirst, (b) => b)) {
    groups.push({ key: g.label, label: g.label, boards: g.items, kind: "family" });
  }
  return groups;
}

/**
 * One point of a board-change note: the change itself (the first point),
 * or one of its implications, all risky (shown in red: the user's
 * decision, since every implication is a possible problem).
 */
export interface NotePoint {
  text: string;
  kind: "change" | "risky";
}

/**
 * What moving a project from one board to another means for a Logix IDE
 * project, which keeps its sources as they are: 2 to 4 points (the user's
 * design), the first naming the change at its highest level
 * (FPGA family, FPGA or board), the rest the risks of keeping the
 * sources. Empty for the same board. The facts come from Logix Engine's
 * `compare_boards` (`c`); the wording is the IDE's, since what a change
 * means depends on the project model. `pinFile` is the project's pin file,
 * such as "pinout.pcf".
 */
export function boardChangeNote(c: BoardComparison | null, pinFile: string | null): NotePoint[] {
  if (!c) return [];
  const aspect = (name: string) => c.aspects.find((a) => a.aspect === name);
  const differs = (name: string) => aspect(name)?.same === "no";
  const change = (text: string): NotePoint => ({ text, kind: "change" });
  const risk = (text: string): NotePoint => ({ text, kind: "risky" });
  const pins = pinFile ?? "the pin file";
  // The clock, when the engine knows both boards' (`clock`, MHz lists).
  const clock = aspect("clock");
  const mhz = (v: unknown) =>
    Array.isArray(v) ? v.map((f) => `${f} MHz`).join(" and ") : null;
  const clockChange =
    clock?.same === "no" && mhz(clock.from) && mhz(clock.to)
      ? `The clock changes from ${mhz(clock.from)} to ${mhz(clock.to)}`
      : null;
  const clockSame = clock?.same === "yes";
  /** The wiring point: the clock's change when known, then what may differ. */
  const wiring = (mayDiffer: string[], check: string) => {
    const unknown = [...mayDiffer, ...(clockChange || clockSame ? [] : ["clock frequency"]), "LED and button wiring"];
    const list =
      unknown.length === 1 ? unknown[0] : `${unknown.slice(0, -1).join(", ")} and ${unknown[unknown.length - 1]}`;
    return clockChange
      ? `${clockChange}, and the ${list} may differ: check ${check}.`
      : `The ${list} may differ: check ${check}.`;
  };
  const family = aspect("family");
  if (family && differs("family")) {
    // Another pin file format means another toolchain: little carries over.
    if (differs("constraint_format")) {
      const format = aspect("constraint_format")?.to as string | undefined;
      const needs = format ? `a ${format} pin file` : "another kind of pin file";
      return [
        change(family.text),
        risk(`Needs ${needs}${pinFile ? ` instead of ${pinFile}` : ""}, with this board's pins.`),
        risk(`Probably significant changes: ${String(family.from)} parts, such as I/O cells and PLLs, won't build.`),
        risk(wiring([], "the design")),
      ];
    }
    // A related family, such as GW1N and GW2A: the same kind of pin file.
    return [
      change(family.text),
      risk(`${String(family.from)} parts, such as PLLs and special cells, may need changes.`),
      risk("The design may not fit, or may not reach its clock speed."),
      risk(wiring(["pins"], `${pins} and the design`)),
    ];
  }
  const fpga = aspect("fpga");
  if (fpga && differs("fpga")) {
    return [
      change(fpga.text),
      risk("FPGA-specific parts, such as PLLs and special cells, may need changes."),
      risk("The design may not fit, or may not reach its clock speed."),
      risk(wiring(["pins"], `${pins} and the design`)),
    ];
  }
  const board = aspect("board");
  if (!board || !differs("board")) return [];
  return [
    change([board.text, fpga?.text].filter(Boolean).join(" ")),
    ...(aspect("pins")?.same === "yes" ? [] : [risk(`The pins may differ: check ${pins}.`)]),
    risk(wiring([], "the design")),
  ];
}

/**
 * The tooltip of a project board's mark (board picker, Board Explorer):
 * a supported board this project customized (its file has the base's own
 * ID) says so and names its file; a board of the project's own says where
 * it's from. Null for a supported board as it is.
 */
export function customNote(b: Pick<Board, "id" | "custom" | "base">): string | null {
  if (!b.custom) return null;
  return b.base === b.id ? `Customized in this project: boards/${b.id}.json` : "From this project's boards folder";
}

/**
 * The output's line under a task's first line when the board isn't a
 * supported board as it is (the user's rule, 2026-12-04: what matters is
 * standard or not, since a supported board is the trusted one), worded as
 * the mark's tooltip (`customNote`). Null for a supported board as it is.
 */
export function customOutputLine(b: Pick<Board, "id" | "custom" | "base">): string | null {
  if (!b.custom) return null;
  return b.base === b.id
    ? `The board is customized in this project: boards/${b.id}.json.`
    : "The board is from this project's boards folder.";
}
