// The project being edited, held in memory. Creating, renaming and deleting
// files take effect on disk when the project is saved (by auto save, soon
// after); changes made on disk by other programs come in through
// applyDiskChanges.
import type { ProjectDoc, Variant } from "./backend";
import { isHdlSource, isInclude, isPinFile } from "./formats";

/** The main file of new projects. */
export const MAIN_FILE = "main.v";

export interface OpenFile {
  name: string;
  text: string;
  /** Text as last loaded or saved, to detect edits. */
  savedText: string;
  /** Whether a file with this name exists in the project folder. */
  onDisk: boolean;
}

export interface WorkingProject {
  /** Project folder, or null for a new, never saved project. */
  dir: string | null;
  /** Example folder whose other files are copied on the first save. */
  templateDir: string | null;
  name: string;
  board: string | null;
  /** Board as last loaded or saved. */
  savedBoard: string | null;
  /**
   * The board's variant ({} for its default): how the board is connected
   * and programmed. Saved with the project, but changing it doesn't mark
   * the project unsaved (the user's decision, 2026-11-14: choosing Flash
   * or RAM isn't a change to the design).
   */
  variant: Variant;
  /**
   * The Serial Monitor's speed (null: 115200). Saved with the project, and,
   * like the variant, changing it doesn't mark the project unsaved.
   */
  serialBaud: number | null;
  /** The main file (main.v or main.sv) first. */
  files: OpenFile[];
  /** Files in the folder that were deleted or renamed since the last save. */
  removed: string[];
  /** Files were added, renamed or deleted since the last save. */
  structureChanged: boolean;
  /**
   * A project not saved yet whose board Board Setup changed: the scratch
   * folder holding its boards folder (`backend.stageBoards`), kept, like
   * its files, until the project is saved, which copies it in. Null
   * otherwise. It marks the project unsaved.
   */
  boardsDir: string | null;
}

export function fromDoc(doc: ProjectDoc): WorkingProject {
  return {
    dir: doc.dir,
    templateDir: doc.templateDir,
    name: doc.name,
    board: doc.board,
    savedBoard: doc.board,
    variant: { ...doc.variant },
    serialBaud: doc.serialBaud ?? null,
    files: doc.files.map((f) => ({
      name: f.name,
      text: f.text,
      savedText: f.text,
      onDisk: doc.dir !== null,
    })),
    removed: [],
    structureChanged: false,
    boardsDir: null,
  };
}

export function isFileDirty(p: WorkingProject, f: OpenFile): boolean {
  return f.text !== f.savedText || (p.dir !== null && !f.onDisk);
}

export function isDirty(p: WorkingProject): boolean {
  return (
    p.structureChanged ||
    p.boardsDir !== null ||
    p.board !== p.savedBoard ||
    p.files.some((f) => f.text !== f.savedText)
  );
}

/**
 * The module the cursor at `offset` is in: the last module declared before
 * it, else the file's first one; null with none.
 */
export function moduleAt(text: string, offset: number): string | null {
  let found: string | null = null;
  for (const m of text.matchAll(/^\s*module\s+([A-Za-z_][\w$]*)/gm)) {
    if (m.index! > offset && found !== null) break;
    found = m[1];
    if (m.index! > offset) break;
  }
  return found;
}

/** Identifies the project for its build folder (see build_dir.rs). */
export function buildKey(p: WorkingProject): string {
  return p.dir ?? p.templateDir ?? "untitled";
}

/** Folder whose other contents "Save As" copies along. */
export function copySource(p: WorkingProject): string | null {
  return p.dir ?? p.templateDir;
}

/** The project's main file name (main.v or main.sv): always the first. */
export function mainFile(p: WorkingProject): string {
  return p.files[0]?.name ?? MAIN_FILE;
}

/**
 * Whether a project file is a waveform view (`.view`, which the Waveforms
 * window saves; GTKWave's `.gtkw` layouts before Milestone 5): held and
 * saved with the project like the sources, but not shown as a tab (the
 * user's decision, 2026-11-17).
 */
export function isLayout(name: string): boolean {
  return /\.view$/i.test(name);
}

/**
 * The debug file (`debug.toml`): the nets Debug watches and drives. Like
 * the waveform views, held and saved with the project but not a tab: the
 * net picker writes it, and people may edit it outside Logix IDE.
 */
export const DEBUG_FILE = "debug.toml";

/** Whether a project file is the debug file. */
export function isDebugFile(name: string): boolean {
  return name.toLowerCase() === DEBUG_FILE;
}

/** Whether a project file isn't a tab: a waveform view or the debug file. */
export function isHidden(name: string): boolean {
  return isLayout(name) || isDebugFile(name);
}

/** The files shown as tabs (and in the editor): all but the waveform views and the debug file. */
export function tabFiles<F extends { name: string }>(files: F[]): F[] {
  return files.filter((f) => !isHidden(f.name));
}

export function findFile(
  p: WorkingProject,
  name: string,
): OpenFile | undefined {
  return p.files.find((f) => f.name === name);
}

// Whether a file is Verilog or SystemVerilog source (what Auto Format
// handles), by Logix Engine's extensions (formats.ts).
export { isHdlSource };

/** Whether a file is a testbench (`*_tb.v` or `*_tb.sv`), as Logix IDE names them. */
export function isTestbench(name: string): boolean {
  return /_tb\.s?v$/i.test(name);
}

/** What a project file is for, as shown on its tab (icon and tooltip). */
export type FileRole =
  "main" | "design" | "include" | "testbench" | "pins" | "otherPins";

/**
 * The project's own boards: a folder in the project, a board file each in
 * Logix Catalog's format, named by board ID (`boards/my-board.json`),
 * edited outside Logix IDE (not tabs). Logix Engine reads it as
 * `custom_boards_folder`.
 */
export const CUSTOM_BOARDS_FOLDER = "boards";

/** How messages name the project's custom boards folder. */
export const BOARDS_FOLDER_NAME = "boards folder";

/** Whether `file` (as a diagnostic names it) is one of the project's board files. */
export function isBoardFile(file: string): boolean {
  return (
    file.endsWith(".json") &&
    (file.startsWith(`${CUSTOM_BOARDS_FOLDER}/`) ||
      file.includes(`/${CUSTOM_BOARDS_FOLDER}/`))
  );
}

/**
 * The role of the project file `name`; `main` is the project's main file
 * and `pinExtension` the board's pin file extension (e.g. "pcf"; null if
 * unknown). A pin file of another kind (e.g. .lpf on an iCE40 board) isn't
 * used with the board: `otherPins`.
 */
export function fileRole(
  name: string,
  main: string,
  pinExtension: string | null = null,
): FileRole {
  if (name === main) return "main";
  if (isTestbench(name)) return "testbench";
  if (isPinFile(name)) {
    const ext = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
    return pinExtension === null || ext === pinExtension.toLowerCase()
      ? "pins"
      : "otherPins";
  }
  if (isInclude(name)) return "include";
  return "design";
}

/**
 * A tab's tooltip: what the file is for, and for others than the main
 * file, how to rename it. `pinExtension` as in `fileRole`.
 */
export function roleTooltip(
  role: FileRole,
  pinExtension: string | null = null,
): string {
  const what: Record<FileRole, string> = {
    main: "Main file: the design's top module, named main",
    design: "Design file: part of your design",
    include: "Include file: text other Verilog files include",
    testbench: "Testbench: check your design with Run Tests or Simulate",
    pins: "Pin file: connects your design's signals to the board's pins",
    otherPins: `Pin file for another kind of board: not used with this board${
      pinExtension ? `, whose pin file is a .${pinExtension} file` : ""
    }`,
  };
  return role === "main"
    ? `${what.main}.`
    : `${what[role]}. Double-click to rename; right-click for more.`;
}

/** The project's testbench files. */
export function testbenches(p: WorkingProject): string[] {
  return p.files.map((f) => f.name).filter(isTestbench);
}

/**
 * Starting text for a new file: a testbench skeleton for `*_tb.v`, an
 * empty module for other Verilog files, and nothing otherwise.
 */
export function starterText(name: string): string {
  const match = /^([A-Za-z_][A-Za-z0-9_$]*)\.(s?v)$/i.exec(name);
  if (!match) return "";
  const module = match[1];
  if (isTestbench(name)) return testbenchTemplate(module);
  return `module ${module} (\n);\n\nendmodule\n`;
}

function testbenchTemplate(module: string): string {
  return `// Testbench. Run it with Project > Run Tests, or view its signals
// with Project > Simulate.

\`timescale 1ns / 1ps

module ${module};

  initial begin
    $dumpvars(0, ${module});

    // Your test steps go here. To fail the test when a check fails:
    //   if (actual !== expected)
    //     $error("expected %h, got %h", expected, actual);
    // Run Tests stops at the first error; Simulate runs to the end and
    // shows the signals in the Waveforms window.

    #100;
    $finish;
  end

endmodule
`;
}

export function addFile(p: WorkingProject, name: string, text: string) {
  p.files.push({ name, text, savedText: text, onDisk: false });
  p.structureChanged = true;
}

/** A testbench's waveform view (`main_tb.v`: `main_tb.view`); null for other files. */
export function layoutOf(name: string): string | null {
  return isTestbench(name) ? name.replace(/\.s?v$/i, ".view") : null;
}

/** The testbench a design file would have (`adder.v`: `adder_tb.v`); null for testbenches and other files. */
export function testbenchOf(name: string): string | null {
  return /\.s?v$/i.test(name) && !isTestbench(name)
    ? name.replace(/(\.s?v)$/i, "_tb$1")
    : null;
}

/**
 * Renames a file. A testbench's layout goes along (the user's decision,
 * 2026-11-20: left behind, it had no tab, so it stayed in the project
 * unseen, and Simulate lost the testbench's layout).
 */
export function renameFile(
  p: WorkingProject,
  oldName: string,
  newName: string,
) {
  const f = findFile(p, oldName);
  if (!f || oldName === mainFile(p)) return;
  if (f.onDisk) p.removed.push(oldName);
  f.name = newName;
  f.onDisk = false;
  p.structureChanged = true;
  const [from, to] = [layoutOf(oldName), layoutOf(newName)];
  const layout = from && findFile(p, from);
  if (layout && to && !findFile(p, to)) {
    if (layout.onDisk) p.removed.push(from);
    layout.name = to;
    layout.onDisk = false;
  }
}

/** Deletes a file, and a testbench's layout with it. */
export function deleteFile(p: WorkingProject, name: string) {
  const i = p.files.findIndex((f) => f.name === name);
  if (i < 0 || name === mainFile(p)) return;
  if (p.files[i].onDisk) p.removed.push(name);
  p.files.splice(i, 1);
  p.structureChanged = true;
  const layout = layoutOf(name);
  if (layout && findFile(p, layout)) deleteFile(p, layout);
}

/**
 * After a successful save of `saved` (from `filesForSave`) and `board`
 * into `dir`, which may be new after Save As (the variant is saved too, but
 * never makes the project unsaved). Changes made while saving stay unsaved.
 */
export function markSaved(
  p: WorkingProject,
  dir: string,
  name: string,
  saved: { name: string; text: string }[],
  board: string | null,
  /** The deletions the save made; all of them when not given. */
  removed?: string[],
) {
  p.dir = dir;
  p.templateDir = null;
  p.boardsDir = null;
  p.name = name;
  p.savedBoard = board;
  for (const f of p.files) {
    const s = saved.find((x) => x.name === f.name);
    if (s) {
      f.savedText = s.text;
      f.onDisk = true;
    }
  }
  // Only the deletions this save made: a file deleted or renamed while it
  // ran stays to be saved (auto save runs often, the user's decision,
  // 2026-11-20).
  const done = removed ?? p.removed;
  p.removed = p.removed.filter((r) => !done.includes(r));
  // A file this save wrote that was deleted or renamed meanwhile is on
  // disk now: the next save deletes it.
  for (const s of saved) {
    if (
      !p.files.some((f) => f.name === s.name) &&
      !p.removed.includes(s.name)
    ) {
      p.removed.push(s.name);
    }
  }
  p.structureChanged = p.removed.length > 0 || p.files.some((f) => !f.onDisk);
}

/** A project file as read from disk after a change: its text, or null if it's gone (or not text). */
export interface DiskFile {
  name: string;
  text: string | null;
}

/** What `applyDiskChanges` changed, for the editor and the status line. */
export interface DiskChanges {
  /** Files whose text now comes from disk; `hadEdits`: unsaved edits were replaced. */
  reloaded: { name: string; text: string; hadEdits: boolean }[];
  added: { name: string; text: string }[];
  removed: string[];
}

/**
 * Applies changes another program (an AI agent, another editor) made in
 * the project folder, without asking (the user's rule, 2026-11-20;
 * spec/design/ai-side-by-side.md): a changed file takes the disk's text,
 * even over unsaved edits (the editor keeps them in its undo history); a
 * new project file is added; a file deleted on disk goes, except the main
 * file, which is written again by the next save. Logix IDE's own saves
 * come back as no change: the disk holds what it last saved, or what it
 * holds now. Files deleted in Logix IDE and not saved yet are left alone.
 */
export function applyDiskChanges(
  p: WorkingProject,
  disk: DiskFile[],
): DiskChanges {
  const out: DiskChanges = { reloaded: [], added: [], removed: [] };
  for (const { name, text } of disk) {
    const f = findFile(p, name);
    if (!f) {
      if (text !== null && !p.removed.includes(name)) {
        p.files.push({ name, text, savedText: text, onDisk: true });
        out.added.push({ name, text });
      }
      continue;
    }
    if (text === null) {
      if (!f.onDisk) continue; // Not saved yet: it never was on disk.
      if (name === mainFile(p)) {
        f.onDisk = false; // The next save writes it again.
        p.structureChanged = true;
        continue;
      }
      p.files.splice(p.files.indexOf(f), 1);
      out.removed.push(name);
      continue;
    }
    if (text === f.savedText && f.onDisk) continue; // As Logix IDE last saved it.
    if (text === f.text) {
      f.savedText = text; // Already what Logix IDE holds.
      f.onDisk = true;
      continue;
    }
    const hadEdits = f.text !== f.savedText;
    f.text = text;
    f.savedText = text;
    f.onDisk = true;
    out.reloaded.push({ name, text, hadEdits });
  }
  return out;
}

/** The files as the backend wants them for saving. */
export function filesForSave(p: WorkingProject) {
  return p.files.map((f) => ({ name: f.name, text: f.text }));
}

/**
 * Only the files that changed since they were last saved (new, renamed or
 * edited), for a save into the project's own folder: writing the others
 * would only touch them, and might overwrite a change another program (an
 * AI agent) just made to a file Logix IDE hasn't reloaded yet.
 */
export function changedFiles(p: WorkingProject) {
  return p.files
    .filter((f) => !f.onDisk || f.text !== f.savedText)
    .map((f) => ({ name: f.name, text: f.text }));
}
