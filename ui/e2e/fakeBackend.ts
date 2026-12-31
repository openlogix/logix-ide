// A fake of src/lib/backend.ts for the end-to-end UI tests (Playwright). In
// "e2e" mode, Vite replaces the real backend with this (see
// vite.config.ts), so the real UI runs in a plain browser without Tauri or
// Logix Engine. It behaves like a small, predictable Logix IDE backend:
// - the FPGA tools are ready right away, with Logix Engine's real boards,
//   Logix IDE's examples, and outputs replayed from real engine runs
//   (e2e/fixtures);
// - a build fails if main.v contains "oops" (with an error on that line);
// - Auto Format removes trailing spaces.
// Tests drive native-menu actions through `window.__fake.menu(id)`.

import type * as Real from "../src/lib/backend";
import type {
  Diagnostic,
  InfoDetail,
  MenuId,
  ProjectDoc,
  ProjectFile,
  TaskEvent,
  TaskOutcome,
  VersionEntry,
} from "../src/lib/backend";

// Everything except `backend` comes from the real module (types, toUserError).
export * from "../src/lib/backend";

// Real engine data and output (see e2e/fixtures/README.md).
import catalog from "./fixtures/catalog.json";
import realBoardPins from "./fixtures/board-pins.json";
import fpgaFamilies from "./fixtures/fpgas.json";
import { configurationOf, resolve } from "../src/lib/variants";
import { boardsProblemLines } from "../src/lib/boards";
import { NO_BUILD_SETTINGS } from "../src/lib/projectSettings";
import verifyOutput from "./fixtures/verify.json";
import verifyErrorOutput from "./fixtures/verify-error.json";
import testOutput from "./fixtures/test.json";
import realWizards from "./fixtures/wizards.json";
import diagramOutput from "./fixtures/diagram.json";
import verifyReport from "./fixtures/verify-report.json";
// The iCESugar v1.5's Blinky and Bare Minimum, as Logix IDE ships them
// (the default board: the fixtures are captured for it).
import sugarBlinkyMain from "../../examples/icesugar-1-5/blinky/main.v?raw";
import sugarBlinkyTb from "../../examples/icesugar-1-5/blinky/main_tb.v?raw";
import sugarBlinkyPins from "../../examples/icesugar-1-5/blinky/pinout.pcf?raw";
import sugarBareMain from "../../examples/icesugar-1-5/bare-minimum/main.v?raw";
import sugarBarePins from "../../examples/icesugar-1-5/bare-minimum/pinout.pcf?raw";
import sugarBareTb from "../../examples/icesugar-1-5/bare-minimum/main_tb.v?raw";
import sugarSerialMain from "../../examples/icesugar-1-5/serial/main.v?raw";
import sugarSerialWizards from "../../examples/icesugar-1-5/serial/wizards.sv?raw";
import sugarSerialTb from "../../examples/icesugar-1-5/serial/main_tb.v?raw";
import sugarSerialPins from "../../examples/icesugar-1-5/serial/pinout.pcf?raw";
import packageJson from "../../package.json";

const BOARDS: Real.Board[] = catalog.boards.map((b) => ({ ...b, custom: false }) as unknown as Real.Board);
const FPGA_FAMILIES: Real.FpgaFamily[] = fpgaFamilies;

/**
 * Logix Engine's compare_boards, from the boards' facts: each aspect the
 * same, different or unknown, with the engine's sentences.
 */
function fakeCompare(a: Real.Board | undefined, b: Real.Board | undefined): Real.BoardComparison {
  if (!a || !b) throw { message: "Unknown board." };
  const aspect = (name: string, label: string, sameLabel: string, x: string, y: string, same: boolean) => ({
    aspect: name,
    same: same ? ("yes" as const) : ("no" as const),
    from: x,
    to: y,
    text: same ? `${sameLabel}: ${x}.` : `${label}: ${x} → ${y}.`,
  });
  const ext = (x: Real.Board) => `.${x.pinExtension ?? "?"}`;
  const sameFpga = !!a.fpga?.id && a.fpga.id === b.fpga?.id;
  return {
    sameBuild: sameFpga,
    aspects: [
      aspect("board", "Board", "Same board", a.description, b.description, a.id === b.id),
      aspect("family", "FPGA family", "Same FPGA family", a.familyLabel, b.familyLabel, a.family === b.family),
      aspect("fpga", "FPGA", "Same FPGA", a.fpga?.partNumber ?? "?", b.fpga?.partNumber ?? "?", sameFpga),
      aspect("size", "Size", "Same size", a.fpga?.size ?? "?", b.fpga?.size ?? "?", a.fpga?.size === b.fpga?.size),
      aspect("constraint_format", "Pin file format", "Same pin file format", ext(a), ext(b), ext(a) === ext(b)),
      a.id === b.id
        ? { aspect: "pins", same: "yes" as const, text: "Same pins: the same board." }
        : { aspect: "pins", same: "unknown" as const, text: "Pins: not known whether they match." },
    ],
  };
}

/**
 * The project's own boards as the fake engine reads them from the board
 * files in its boards folder (on the fake disk, `fake.customBoardsOnDisk`,
 * board ID to file text): enough of Logix Engine's rules to test the UI
 * (valid JSON, an object, board IDs, an FPGA, variants with a selector),
 * with each problem at line 1 of its file, and the FPGA's family taken from
 * its ID. Files are named as the IDE asks the engine to (display_paths):
 * the folder's full path when the project is `saved`, `boards` when it
 * isn't, then the file name.
 */
function fakeProjectBoards(
  files: Record<string, string> | null,
  folder: string | null,
  saved: boolean,
): Real.ProjectBoards {
  if (files === null) return { boards: [], problem: null };
  const base = saved ? `${folder}/boards` : "boards";
  const problem = (message: string, id: string): Real.ProjectBoards => {
    const file = `${base}/${id}.json`;
    return {
      boards: [],
      problem: {
        message: `The custom boards folder has problems. ${file}:1:1: ${message}`,
        diagnostics: [{ severity: "error", file, line: 1, column: 1, message }],
      },
    };
  };
  const boards: Record<string, unknown> = {};
  for (const [id, text] of Object.entries(files)) {
    let board: unknown;
    try {
      board = JSON.parse(text);
    } catch {
      return problem("Expected value.", id);
    }
    if (typeof board !== "object" || board === null || Array.isArray(board)) {
      return problem("Expected a board: an object with name, fpga_id and variants.", id);
    }
    boards[id] = board;
  }
  try {
    // As the engine's get_catalog merges them: the file's boards with the
    // catalog's, one with a catalog board's ID replacing it, by description.
    const own = fakeBoards(boards as Record<string, unknown>);
    const ids = new Set(own.map((b) => b.id));
    const merged = [...own, ...BOARDS.filter((b) => !ids.has(b.id))].sort((x, y) =>
      x.description.toLowerCase().localeCompare(y.description.toLowerCase()),
    );
    return { boards: merged, problem: null };
  } catch (e) {
    const { message, id } = e as { message: string; id: string };
    return problem(message, id);
  }
}

function fakeBoards(boards: Record<string, unknown>): Real.Board[] {
  let current = "";
  const fail = (message: string): never => {
    throw { message, id: current };
  };
  // The family of an FPGA ID, by the start of its part number.
  const prefixes: [string, string][] = [
    ["ice40", "ice40"], ["ice5", "ice40"], ["lfe5", "ecp5"], ["gw1n", "gw1n"], ["gw2a", "gw2a"],
    ["gw5a", "gw5a"], ["xc7a", "artix7"], ["xc7s", "spartan7"], ["xc7z", "zynq7000"],
  ];
  const family = (fpga: string) => prefixes.find(([p]) => fpga.startsWith(p))?.[1] ?? "";
  // Value labels, as the catalog's boards have them.
  const labels = new Map<string, Real.Dimension["values"][number]>();
  for (const b of BOARDS) for (const d of b.dimensions) for (const v of d.values) labels.set(`${d.id}:${v.id}`, v);
  return Object.entries(boards).map(([id, item]) => {
    current = id;
    const b = { ...(item as object), id } as { id: string; name?: string; fpga_id?: string; variants?: { selector: { connection: string; memory: string }; tested: boolean }[] };
    if (!/^[a-z0-9-]+$/.test(b.id)) fail(`${JSON.stringify(b.id)} isn't a board ID: use lowercase letters, digits and hyphens.`);
    if (!b.fpga_id) fail("Missing field `fpga_id`.");
    if (!b.variants?.length) fail("A board needs at least one variant.");
    if (b.variants!.some((v) => !v.selector)) fail("Missing field `selector`.");
    const fam = family(b.fpga_id!);
    const like = BOARDS.find((x) => x.family === fam)!;
    const dims = ["connection", "memory"].map((id) => ({
      id,
      label: id === "connection" ? "Connection" : "Memory",
      values: [...new Set(b.variants!.map((v) => (id === "connection" ? v.selector.connection : v.selector.memory)))].map(
        (v) => labels.get(`${id}:${v}`) ?? { id: v, label: v },
      ),
    }));
    const sameFpga = BOARDS.find((x) => x.fpga?.id === b.fpga_id)?.fpga;
    return {
      ...like,
      id: b.id!,
      description: b.name ?? b.id!,
      fpga: sameFpga ?? { id: b.fpga_id!, partNumber: b.fpga_id!.toUpperCase(), size: "", label: b.fpga_id!.toUpperCase() },
      dimensions: dims,
      configurations: b.variants!.map((v) => ({
        when: { connection: v.selector.connection, memory: v.selector.memory },
        // As the engine labels it, from the dimension labels.
        label: [
          dims[0]?.values.find((x) => x.id === v.selector.connection)?.label ?? v.selector.connection,
          dims[1]?.values.find((x) => x.id === v.selector.memory)?.label ?? v.selector.memory,
        ].join(" · "),
        tested: v.tested,
      })),
      custom: true,
    };
  });
}
/** A console line, as the backend streams it (`TaskEvent` "line"). */
type Line = Extract<TaskEvent, { kind: "line" }>;
/** The console's events as `capture_fixtures` recorded them from Logix Engine. */
const outputLines = (events: unknown) => events as Line[];
/** A line of Logix IDE's or the engine's own. */
const plain = (line: string): Line => ({ kind: "line", line });

/**
 * The files Logix Engine reads for a task (its `checked_files`): the
 * design files, the testbenches for Run Tests and Simulate, and the pin
 * file for builds.
 */
function checkedFiles(files: ProjectFile[], task: string): string[] {
  const builds = task === "build" || task === "upload" || task === "report" || task === "debug";
  const tests = task === "test" || task === "simulate";
  return files
    .map((f) => f.name)
    .filter((n) =>
      /_tb\.s?v$/i.test(n) ? tests : /\.s?vh?$/i.test(n) ? true : /\.(pcf|lpf|cst|xdc)$/i.test(n) ? builds : false,
    );
}

/** The file formats, as Logix Engine gives them (`file_formats`). */
const FILE_FORMATS: Real.FileFormats = {
  source: ["v", "sv"],
  include: ["vh", "svh"],
  pins: FPGA_FAMILIES.flatMap((f) =>
    f.pinExtension && f.pinComment ? [{ extension: f.pinExtension, comment: f.pinComment }] : [],
  ).filter((p, i, all) => all.findIndex((q) => q.extension === p.extension) === i),
};

const BLINKY_MAIN = `module main (
    input sys_clk,
    output led
);
  reg [23:0] counter = 0;
  always @(posedge sys_clk) counter <= counter + 1;
  assign led = counter[23];
endmodule
`;

const BLINKY_TB = `\`timescale 1ns / 1ps
module main_tb;
  initial begin
    $dumpvars(0, main_tb);
    #100;
    $finish;
  end
endmodule
`;

/** The default board: the iCESugar v1.5, as in Logix IDE. */
const DEFAULT_BOARD = "icesugar-1-5";

/** The blinky example for `board`, as an unsaved project: the iCESugar
 * v1.5's real one, else a small generic one. */
function blinkyDoc(board: string): ProjectDoc {
  const sugar = board === DEFAULT_BOARD;
  return {
    dir: null,
    templateDir: `/fake/examples/${board}/blinky`,
    name: "blinky",
    files: sugar
      ? [
          { name: "main.v", text: sugarBlinkyMain },
          { name: "main_tb.v", text: sugarBlinkyTb },
          { name: "pinout.pcf", text: sugarBlinkyPins },
        ]
      : [
          { name: "main.v", text: BLINKY_MAIN },
          { name: "main_tb.v", text: BLINKY_TB },
          { name: "pinout.pcf", text: "set_io sys_clk 49\nset_io led 45\n" },
        ],
    board,
    variant: {},
    serialBaud: null,
    build: NO_BUILD_SETTINGS,
  };
}

/** The iCESugar v1.5's real serial example (its views left out). */
function serialDoc(board: string): ProjectDoc {
  return {
    dir: null,
    templateDir: `/fake/examples/${board}/serial`,
    name: "serial",
    files: [
      { name: "main.v", text: sugarSerialMain },
      { name: "wizards.sv", text: sugarSerialWizards },
      { name: "main_tb.v", text: sugarSerialTb },
      { name: "pinout.pcf", text: sugarSerialPins },
    ],
    board,
    variant: {},
    serialBaud: null,
    build: NO_BUILD_SETTINGS,
  };
}

/** A board's Bare Minimum (also File > New Project). */
function bareDoc(board: string): ProjectDoc {
  return {
    dir: null,
    templateDir: null,
    name: "untitled",
    files:
      board === DEFAULT_BOARD
        ? [
            { name: "main.v", text: sugarBareMain },
            { name: "main_tb.v", text: sugarBareTb },
            { name: "pinout.pcf", text: sugarBarePins },
          ]
        : [
            { name: "main.v", text: "module main (\n    input  sys_clk,\n    output led\n);\n\n  assign led = 0;\n\nendmodule\n" },
            { name: "pinout.pcf", text: "set_io sys_clk 49\nset_io led 45\n" },
          ],
    board,
    variant: {},
    serialBaud: null,
    build: NO_BUILD_SETTINGS,
  };
}

let preferences: Real.Preferences = {
  projectsDir: "/Users/you/Documents/OpenLogix/IDE",
  editorFontSize: 13,
  uiScale: null,
  theme: "system",
  lintOnVerify: true,
  liveChecking: true,
  hoverInfo: true,
  showOutput: "onCommand",
  autoSave: true,
};

const handlers: {
  menu?: (id: MenuId) => void;
  menuOpened?: () => void;
  output?: (event: TaskEvent) => void;
  finishSetup?: () => void;
  finishUpdates?: () => void;
  waveView?: (view: { key: string; name: string; text: string }) => void;
  debugEnded?: () => void;
  debugChooseNets?: (key: string) => void;
  debugLayout?: (event: { key: string; layout: Real.DebugLayout }) => void;
  debugPort?: (event: { key: string; port: string }) => void;
  waveOpenSource?: (at: { key: string; file: string; line: number }) => void;
  projectFilesChanged?: (change: { dir: string; names: string[] }) => void;
  diagramRequest?: (at: { key: string; module: string | null }) => void;
  diagramOpenSource?: (at: { key: string; file: string; line: number }) => void;
  serial?: (event: Real.SerialEvent) => void;
  listsChanged?: () => void;
  openFailed?: (message: string) => void;
} = {};

/** Test hooks, reachable from Playwright via `page.evaluate`. */
const fake = {
  menu: (id: MenuId) => handlers.menu?.(id),
  /** A menu of the menu bar opens. */
  menuOpened: () => handlers.menuOpened?.(),
  /** The Serial Monitor: the ports opened (with their speed) and what was sent. */
  serialOpened: [] as { port: string; baud: number; device: string | null }[],
  serialSent: [] as string[],
  /** The same, as bytes. */
  serialSentBytes: [] as number[][],
  /** Text from the board, as Logix Engine's read_serial would return it. */
  serialReceive: (text: string, events: string[] = []) =>
    fake.serialReceiveBytes([...new TextEncoder().encode(text)], events),
  serialReceiveBytes: (bytes: number[], events: string[] = []) =>
    handlers.serial?.({
      kind: "read",
      text: new TextDecoder().decode(new Uint8Array(bytes)),
      hex: bytes.map((b) => b.toString(16).padStart(2, "0")).join(""),
      events,
      open: events.length === 0,
      port: fake.serialOpened.at(-1)?.port ?? "",
    }),
  /** The engine's session ended (such as an engine restart). */
  serialEnd: (message: string) => handlers.serial?.({ kind: "ended", message }),
  /** The speed Save wrote (`saveProject`). */
  savedBaud: undefined as number | null | undefined,
  /** Connects a real Alhambra II, with its captured USB names, in place of
   * the default iCESugar v1.5: an FTDI board with two ports and a driver,
   * for the tests that need them. */
  useAlhambra: () => {
    fake.usb = [alhambraDevice];
    fake.uploadDevices = [alhambraDevice];
  },
  /** USB serial ports Logix Engine tied to no device (its
   * other_serial_ports), such as two lookalike CH340 adapters. */
  otherPorts: [] as { port: string; interface: number | null; description: string; device_name: string }[],
  /** The module the last editor right-click menu offered the diagram of. */
  editorMenuModule: null as string | null,
  /** The name the editor's right-click menu offers to rename. */
  editorMenuName: null as string | null,
  /** The project and module the last Show Project Diagram opened its window on. */
  /** The example values of the last diagram of a Code Wizard's module (null: another task). */
  wizardParameters: null as Record<string, string> | null,
  diagramShown: null as { key: string; module: string | null } | null,
  /** The Diagram window asks for another module's diagram (null: cancel). */
  diagramRequest: (key: string, module: string | null) => handlers.diagramRequest?.({ key, module }),
  /** The answers to it: each one's problem, or null. */
  diagramEnded: [] as { key: string; problem: string | null }[],
  /** A click on a block in the Diagram window. */
  diagramClick: (key: string, file: string, line: number) =>
    handlers.diagramOpenSource?.({ key, file, line }),
  /** The start screen's recent projects (`recentProjects`); `?recents=a,b`
   * sets them from the start. */
  recents: (new URLSearchParams(location.search).get("recents") ?? "")
    .split(",")
    .filter(Boolean),
  /** The USB devices Tools > Connected Devices lists (`scanDevices`); one iCESugar v1.5 by default. */
  usb: null as Real.UsbDevice[] | null,
  /** The newer Logix IDE Check for Updates finds (`checkForUpdates`). */
  updateFindsNewer: null as Real.NewerIde | null,
  /** A newer Logix IDE for the banner (`newerIdeNotice`); `?newerIde` sets one. */
  newerIde: (new URLSearchParams(location.search).has("newerIde")
    ? {
        version: "2026.12.01",
        current: "2026.11.22",
        url: "https://github.com/openlogix/logix-ide/releases/tag/2026-12-01",
        wrongDate: false,
      }
    : null) as Real.NewerIde | null,
  /** How many times the banner was dismissed (`dismissNewerIde`). */
  newerDismissed: 0,
  /** How many times the banner's Download opened the page (`openNewerIdePage`). */
  newerPageOpened: 0,
  /** The screens whose help button was clicked (`openHelp`). */
  helpOpened: [] as string[],
  /** The folder Show Project Folder showed last (`showProjectFolder`). */
  shownFolder: null as string | null,
  /** The window's title state last set (`setDocumentState`). */
  documentState: null as { name: string; dirty: boolean } | null,
  /** The last task's project (its build key), as the Waveforms window's events name it. */
  lastRun: null as { key: string; task?: string; target?: string | null } | null,
  /** The project's files, as the last task got them. */
  lastFiles: [] as ProjectFile[],
  /** The Wizards' runs (`runWizard`): which Wizard, board and parameters. */
  /** The Wizards file's edits (`editWizardsFile`, not its lists), in order. */
  wizardsEdits: [] as { operation: string; index?: number; on?: boolean; block?: string }[],
  wizardUpdates: [] as number[][],
  /** Lines the fake's Wizard adds to its code, such as "// old code" (code an older Wizard made). */
  wizardExtraLines: [] as string[],
  /** Whether the fake's Wizard suggests a module name for its values, pll_<output>mhz. */
  wizardSuggestsNames: false,
  /** Whether the fake's Output has a mode (fixed, optional or required), as the FIFO's Width has. */
  wizardModes: false,
  /** The PLL Wizard gives its module's timing too: every cycle, or some skipped. */
  wizardTiming: false as boolean | "skips" | "groups",
  /** The PLL Wizard's warnings. */
  wizardWarnings: [] as string[],
  wizardRuns: [] as { wizard: string; board: string; parameters: Record<string, unknown> }[],
  /** The text System Info's Copy copied last (`copyText`). */
  copiedText: null as string | null,
  /** The path Copy Project Folder Path copied last (`copyProjectPath`). */
  copiedPath: null as string | null,
  /** The confirmation dialogs shown (`askConfirm`), oldest first. */
  confirms: [] as { title: string; okLabel: string; kind: string }[],
  /** What the user answers in confirmation dialogs (`askConfirm`). */
  confirmAnswer: true,
  /** When set, a Save into the project's folder fails with this error (`saveProject`). */
  saveError: null as Real.UserError | null,
  /** The projects "Save changes?" asked about (`askSaveChanges`), and its answer. */
  saveChangesAsked: [] as string[],
  saveChangesAnswer: "discard" as Real.SaveChoice,
  /** When set, Save As fails with this error (`saveProjectAsDialog`). */
  saveAsError: null as Real.UserError | null,
  /** Devices reported as plugged in, with their boards (`connectedDevices`). */
  connected: [] as Real.ConnectedDevice[],
  /** The devices Upload finds that fit the board; with several, Upload
   * asks which one (`select_device`). One Alhambra II by default. */
  uploadDevices: null as Real.UsbDevice[] | null,
  /** The device id the last Upload used. */
  uploadedDevice: null as string | null,
  /**
   * Windows: the driver Upload's device has (`driver` in list_devices); a
   * driver that isn't ready makes Upload ask to install WinUSB first.
   */
  uploadDriver: null as RawDriver | null,
  /**
   * When set, Logix Engine refuses to install a driver without
   * `allowSameIds`, with this message (other devices with the same USB IDs
   * are connected).
   */
  sameIdsMessage: null as string | null,
  /** An engine error the next driver change fails with (`{message, details}`). */
  driverError: null as { message: string; details: string } | null,
  /** Devices that can't be opened yet (`list_devices` `unreachable`). */
  unreachable: [] as (Omit<Real.UnreachableDevice, "driver" | "who" | "fix" | "note" | "rank"> & { driver: RawDriver | null; who?: string; fix?: string })[],
  /** While set, Install Driver waits for it, as for Windows' prompt. */
  driverHold: null as Promise<void> | null,
  /** The status texts Upload sent while installing a driver. */
  driverStatuses: [] as string[],
  /** The drivers installed (`install_driver`), oldest first. */
  driverInstalls: [] as { device: string; allowSameIds: boolean }[],
  /** The devices whose drivers were removed (`uninstall_driver`). */
  driverRemovals: [] as string[],
  /** The menu state the UI reported last (`setMenuState`). */
  menuState: null as Real.MenuState | null,
  /** The menu state when the editor's right-click menu was shown last. */
  editorMenu: null as Real.MenuState | null,
  /** The right-click menus of texts shown (the output pane, the Serial
   * Monitor, Wizard code), oldest first: whether Copy could be chosen, and
   * whether they had Clear Output. */
  textMenus: [] as { copy: boolean; clear: boolean; paste: boolean | null }[],
  /** The clipboard, for the right-click menu's Paste (`pasteText`). */
  clipboard: "",
  /** The boards chosen most recently, newest first (`setLastBoard`). */
  recentBoards: [] as string[],
  /**
   * The boards folders on the fake disk, by project folder: board ID to
   * the text of its file, which the user edits outside Logix IDE (change it to
   * simulate an edit).
   */
  customBoardsOnDisk: {} as Record<string, Record<string, string>>,
  /** The board's pins, as Logix Engine's get_board_pins gives them, for the pin form. */
  formPins: structuredClone(realBoardPins) as unknown as Real.BoardPins,
  /** What the pin file says, in place of reading its text (`fakePinFile`). */
  pinFile: null as Real.PinFile | null,
  /** The pin form's edits, in order. */
  pinEdits: [] as Real.PinOperation[],
  /** Why the design's ports can't be listed. */
  portsError: null as string | null,
  /** The design's nets, as Logix Engine's list_nets gives them (`listDebugNets`). */
  debugNets: [
    { path: "main.clk", width: 1, kind: "input", can_watch: true, can_drive: false, pin: "35", clock_mhz: 12, why_not: "It is a port of the top module: debug files can watch it, but drive internal nets only." },
    { path: "main.count", width: 24, kind: "internal", can_watch: true, can_drive: true },
    { path: "main.led", width: 1, kind: "output", can_watch: true, can_drive: false, why_not: "It is a port of the top module: debug files can watch it, but drive internal nets only." },
    { path: "main.rgb", width: 3, kind: "internal", can_watch: false, can_drive: false, why_not: "It is wired to SB_RGBA_DRV's RGB0, the RGB LED driver's output, which only its pin may take: watch or drive the driver's input, RGB0PWM (main.count), instead." },
  ] as Real.DebugNet[],
  /** The board's pins, as Logix Engine's list_nets gives them (`board_pins`) for the iCESugar v1.5, with the fake design's ports. */
  boardPins: [
    {"pin": "10", "header": "pmod1", "position": "1", "on": ["pmod1[1]", "unclassified[2]"]},
    {"pin": "6", "header": "pmod1", "position": "2", "on": ["uart.tx", "pmod1[2]"]},
    {"pin": "3", "header": "pmod1", "position": "3", "on": ["pmod1[3]"]},
    {"pin": "48", "header": "pmod1", "position": "4", "on": ["pmod1[4]"]},
    {"pin": "9", "header": "pmod1", "position": "5", "on": ["pmod1[5]", "unclassified[1]"]},
    {"pin": "4", "header": "pmod1", "position": "6", "on": ["uart.rx", "pmod1[6]"]},
    {"pin": "2", "header": "pmod1", "position": "7", "on": ["pmod1[7]"]},
    {"pin": "47", "header": "pmod1", "position": "8", "on": ["pmod1[8]"]},
    {"pin": "46", "header": "pmod2", "position": "1", "on": ["pmod2[1]"]},
    {"pin": "44", "header": "pmod2", "position": "2", "on": ["pmod2[2]"]},
    {"pin": "42", "header": "pmod2", "position": "3", "on": ["pmod2[3]"]},
    {"pin": "37", "header": "pmod2", "position": "4", "on": ["pmod2[4]"]},
    {"pin": "45", "header": "pmod2", "position": "5", "on": ["pmod2[5]"]},
    {"pin": "43", "header": "pmod2", "position": "6", "on": ["pmod2[6]"]},
    {"pin": "38", "header": "pmod2", "position": "7", "on": ["pmod2[7]"]},
    {"pin": "36", "header": "pmod2", "position": "8", "on": ["pmod2[8]"]},
    {"pin": "34", "header": "pmod3", "position": "1", "on": ["pmod3[1]"]},
    {"pin": "31", "header": "pmod3", "position": "2", "on": ["pmod3[2]"]},
    {"pin": "27", "header": "pmod3", "position": "3", "on": ["pmod3[3]"]},
    {"pin": "25", "header": "pmod3", "position": "4", "on": ["pmod3[4]"]},
    {"pin": "32", "header": "pmod3", "position": "5", "on": ["pmod3[5]"]},
    {"pin": "28", "header": "pmod3", "position": "6", "on": ["pmod3[6]"]},
    {"pin": "26", "header": "pmod3", "position": "7", "on": ["pmod3[7]"]},
    {"pin": "23", "header": "pmod3", "position": "8", "on": ["pmod3[8]"]},
    {"pin": "21", "header": "pmod4", "position": "7", "on": ["switches[4]", "pmod4[7]"]},
    {"pin": "20", "header": "pmod4", "position": "8", "on": ["switches[3]", "pmod4[8]"]},
    {"pin": "19", "header": "pmod4", "position": "9", "on": ["switches[2]", "pmod4[9]"]},
    {"pin": "18", "header": "pmod4", "position": "10", "on": ["switches[1]", "pmod4[10]"]},
    {"pin": "35", "on": ["sys_clk"], "port": "clk"},
    {"pin": "40", "on": ["rgb_led.red"], "port": "led"},
    {"pin": "39", "on": ["rgb_led.green"]},
    {"pin": "41", "on": ["rgb_led.blue"]},
    {"pin": "11", "on": ["unclassified[3]"]},
    {"pin": "12", "on": ["unclassified[4]"]},
    {"pin": "13", "on": ["unclassified[5]"]},
    {"pin": "14", "on": ["unclassified[6]"]},
    {"pin": "15", "on": ["unclassified[7]"]},
    {"pin": "16", "on": ["unclassified[8]"]},
    {"pin": "17", "on": ["unclassified[9]"]},
  ] as Real.BoardPin[],
  /** The board's UARTs for the debugger, as list_nets gives them (`uarts`). */
  debugUarts: [{ resource: "uart", tx: "6", rx: "4" }] as Real.DebugUart[],
  /** Each choice the net picker had Logix Engine check (`checkDebugChoice`). */
  debugChecks: 0,
  /** Each choice of the net picker, as `updateDebugConfig` wrote it into debug.toml. */
  debugUpdates: [] as { clock: string; watch: string[]; drive: string[]; testPoints: Real.TestPoint[] }[],
  /** Each choice's Debugger settings, as `updateDebugConfig` wrote them into debug.toml. */
  debugSettings: [] as Real.DebugSettings[],
  /** The Help menu couldn't open a folder or a web page. */
  openFailed: (message: string) => handlers.openFailed?.(message),
  /** The serial port the last task was given for a debugger uplink on pins (`runTask`'s `debugPort`). */
  debugPort: null as string | null,
  /** Each Debugger window layout written into debug.toml (`updateDebugLayout`). */
  debugLayouts: [] as Real.DebugLayout[],
  /** The Debugger window's "Choose nets…" (the backend's "debug-choose-nets"), for the project's key. */
  debugChooseNets: (key: string) => handlers.debugChooseNets?.(key),
  /** The Debugger window's layout changed (the backend's "debug-layout"). */
  debugLayout: (event: { key: string; layout: Real.DebugLayout }) => handlers.debugLayout?.(event),
  /** The Debugger window's Port menu chose another port (the backend's "debug-port"). */
  debugPortChosen: (event: { key: string; port: string }) => handlers.debugPort?.(event),
  /** The debug session the last Debug opened, until Stop, Upload or the window closes. */
  debugSession: null as string | null,
  /** Set: the next Debug fails as Logix Engine does when the design has
   *  these ports on the debugger's UART pins (`choose_debug_uart`). */
  debugUartPorts: null as Real.UartPort[] | null,
  /** How often Stop ended a debug session (`stopDebug`). */
  debugStops: 0,
  /** The projects' keys whose Debugger window was brought to the front (`focusDebugWindow`). */
  debugFocused: [] as string[],
  /** The folder whose boards folder the last task run used (`runTask`). */
  taskBoardsFolder: null as string | null,
  /** The folder whose boards folder the last connected-devices scan used. */
  scannedBoardsFolder: null as string | null,
  /** The variant of the last task run (`runTask`). */
  taskVariant: null as Real.Variant | null,
  /** The build settings of the last task run (`runTask`). */
  taskSettings: null as Real.BuildSettings | null,
  formatSettings: null as Real.BuildSettings | null,
  /** The board and variant last saved (`saveProject`, Save As). */
  saved: null as { board: string | null; variant: Real.Variant; build: Real.BuildSettings } | null,
  /** Each Save into the project's folder (`saveProject`): the files written and deleted. */
  saves: [] as { files: string[]; removed: string[] }[],
  /** Ends a setup held at the engine's package download (`/?engineSetup`). */
  finishSetup: () => handlers.finishSetup?.(),
  /** Check for Updates waits at 42% while this is set, until finishUpdates(). */
  holdUpdates: false,
  finishUpdates: () => handlers.finishUpdates?.(),
  /** Check for Updates brings a new example (Alhambra II's fresh-from-update). */
  updateBringsExample: false,
  /** The Waveforms window saved its view (as the real backend's "wave-view" event). */
  waveView: (view: { key: string; name: string; text: string }) => handlers.waveView?.(view),
  /** The Debugger window was closed (the backend's "debug-ended"). */
  debugEnded: () => handlers.debugEnded?.(),
  /** A source line asked for in the Waveforms window ("wave-open-source"). */
  waveOpenSource: (at: { key: string; file: string; line: number }) => handlers.waveOpenSource?.(at),
  /** The folder Logix IDE watches (`watchProject`), or null. */
  watchedDir: null as string | null,
  /** Another program changes the watched folder: each file's new text, or null for deleted; a board for logix-ide.toml. */
  diskChange: (
    files: { name: string; text: string | null }[],
    settings: Real.ProjectChanges["settings"] = null,
  ) => {
    if (!fake.watchedDir) return;
    pendingDisk = { files, settings };
    const names = files.map((f) => f.name);
    if (settings) names.push("logix-ide.toml");
    handlers.projectFilesChanged?.({ dir: fake.watchedDir, names });
  },
};

/** What `readProjectChanges` returns next (`fake.diskChange`). */
let pendingDisk: Real.ProjectChanges = { files: [], settings: null };
(window as unknown as { __fake: typeof fake }).__fake = fake;

/** The engine's logix-catalog in System Info; Check for Updates moves it. */
let catalogRelease = "2026.11.14";
/** Examples Check for Updates brought (`fake.updateBringsExample`). */
const updateExamples: Real.Example[] = [];

/** The board files in `folder`'s boards folder on the fake disk (null without it). */
function boardsOnDisk(folder: string | null): Record<string, string> | null {
  return folder === null ? null : (fake.customBoardsOnDisk[folder] ?? null);
}


// ---- Logix Engine's driver texts --------------------------------------
// What Logix Engine adds to a device and its driver for people (its
// src/driver_texts.rs, who in list_devices): the fake's copy, so tests can
// set up devices with the driver's raw fields, as captured from real
// boards, and see what the engine sends.

/** A driver's raw fields, as tests set them up. */
type RawDriver = { needed: string; interface: number | null; current: string | null; ready: boolean };

function windowsName(service: string): string {
  return (
    { winusb: "WinUSB", libusbk: "libusbK", libusb0: "libusb0", ftdibus: "FTDI's driver", usbser: "the serial port driver" } as Record<string, string>
  )[service] ?? service;
}

/** A device's name for people, as Logix Engine's who. */
function engineWho(label: string, boards: string[], chosen: string | null): string {
  const name = (id: string) => BOARDS.find((b) => b.id === id)?.description ?? id;
  if (chosen !== null && boards.includes(chosen)) return `the ${name(chosen)}`;
  return boards.length === 1 ? `the ${name(boards[0])}` : label;
}

/** A driver with Logix Engine's texts and questions, for the device `who`. */
function engineDriver(d: RawDriver, who: string): Real.Driver {
  const udev = d.needed === "udev-rule";
  const currentName = !udev && d.current ? windowsName(d.current) : null;
  const canAdd = !d.ready;
  const canRemove = udev ? d.current !== null : d.ready;
  const state = udev
    ? !d.ready
      ? "Access: Linux needs a udev rule before the board can be programmed."
      : d.current
        ? `Access: ready to program the board, with Logix Engine's udev rule (${d.current}).`
        : "Access: ready to program the board."
    : d.ready
      ? `Driver: ${currentName ?? windowsName(d.needed)}, ready to program the board.`
      : `Driver: needs WinUSB on USB interface ${d.interface ?? 0} to program the board (${currentName ? `it has ${currentName} now` : "it has no driver now"}).`;
  const add: Real.Consent = udev
    ? {
        title: "Let your user account program the board?",
        lead: `To program ${who}, Linux needs a udev rule that lets your user account use it.`,
        steps: [
          "Linux asks for your password. Enter it to allow the change.",
          "The rule is only for this kind of board (its USB IDs): other connected boards of the same kind can be programmed too.",
          "Nothing else on your computer changes.",
        ],
        note: "You can remove the rule later.",
        confirm: "Add udev Rule",
        busy: "Adding the board's udev rule…",
        cancelled: "Cancelled: the udev rule wasn't added.",
      }
    : {
        title: "Install the board's USB driver?",
        lead: `To program ${who}, Windows needs to use the WinUSB driver for it.${currentName ? ` Right now Windows uses ${currentName} for it.` : ""}`,
        steps: [
          "Windows asks whether Logix Engine may make changes to your device. Choose Yes.",
          "It takes a minute or two.",
          "Only the part of the board that programs the FPGA changes. Its other parts, such as a serial port, keep working as before.",
          "Other connected boards of the same kind get the driver too.",
          "If Windows asks you to restart, try unplugging the board and plugging it in again first.",
        ],
        note: "You can remove the driver later.",
        confirm: "Install Driver",
        busy: "Installing the board's driver, which may take a minute or two…",
        cancelled: "Cancelled: the driver wasn't installed.",
      };
  const remove: Real.Consent = udev
    ? {
        title: "Remove the board's udev rule?",
        lead: `This removes Logix Engine's udev rule for ${who}.`,
        steps: [
          "Linux asks for your password. Enter it to allow the change.",
          "Then your user account can't program it, unless another rule allows it.",
          "To program the board again, add the rule again.",
        ],
        note: null,
        confirm: "Remove udev Rule",
        busy: "Removing the board's udev rule…",
        cancelled: "Cancelled: the udev rule wasn't removed.",
      }
    : {
        title: "Remove the board's USB driver?",
        lead: `This restores the original Windows driver for ${who}, if it had one, so the board maker's own tools can use it again.`,
        steps: [
          "Windows asks whether Logix Engine may make changes to your device. Choose Yes.",
          "Other connected boards of the same kind get their original driver back too.",
          "To program the board again, install WinUSB again.",
        ],
        note: null,
        confirm: "Remove Driver",
        busy: "Removing the board's driver…",
        cancelled: "Cancelled: the driver wasn't removed.",
      };
  return {
    needed: d.needed, interface: d.interface, current: d.current, ready: d.ready,
    label: udev ? "a udev rule" : "the WinUSB driver",
    state,
    tag: d.ready ? null : udev ? "no udev rule yet" : "no driver yet",
    canAdd, canRemove,
    add: canAdd ? add : null,
    remove: canRemove ? remove : null,
  };
}

/** A device as Logix Engine lists it: its who, and its driver's texts. */
function engineDevice<T extends { label: string; boards: { board: string }[]; driver: RawDriver | null }>(
  d: T,
  chosen: string | null,
): Omit<T, "driver"> & { who: string; driver: Real.Driver | null } {
  const who = engineWho(d.label, d.boards.map((b) => b.board), chosen);
  return { ...d, who, driver: d.driver ? engineDriver(d.driver, who) : null };
}

/**
 * Logix Engine's words and order for a device list asked about `board`
 * (as its list_devices gives them): each device's `rank` (those that may be
 * the board, then those that may be other boards, then the rest, devices
 * before unreachable ones within each), `other_boards` (with a strong
 * match, only the board when the device may be it) and an unreachable
 * device's `note`.
 */
function engineList<U extends Omit<Real.UsbDevice, "otherBoards" | "rank">, L extends Omit<Real.UnreachableDevice, "note" | "rank">>(
  usb: U[],
  unreachable: L[],
  board: string | null,
): Real.Devices {
  const name = (id: string) => BOARDS.find((b) => b.id === id)?.description ?? id;
  const ids = (d: { boards: { board: string }[] }) => d.boards.map((b) => b.board);
  const group = (d: { boards: { board: string }[] }) =>
    board !== null && ids(d).includes(board) ? 0 : ids(d).length > 0 ? 1 : 2;
  const all = [...usb.map((d, i) => ({ d, locked: 0, i })), ...unreachable.map((d, i) => ({ d, locked: 1, i }))];
  const order = [...all].sort((a, b) => group(a.d) - group(b.d) || a.locked - b.locked || a.i - b.i);
  const rank = (d: object) => order.findIndex((x) => x.d === d);
  return {
    usb: usb.map((d) => {
      const rest = ids(d).filter((b) => !d.likelyBoards.includes(b));
      const strong = d.boards.some((b) => b.level === "strong");
      return { ...d, otherBoards: strong ? rest.filter((b) => b === board) : rest, rank: rank(d) };
    }),
    unreachable: unreachable.map((u) => {
      const boards = ids(u);
      const note =
        board !== null && boards.includes(board)
          ? `This may be your ${name(board)}: it has the same USB IDs. ${u.fix}`
          : boards.length === 1
            ? `This may be an FPGA board, the ${name(boards[0])}: it has its USB IDs. ${u.fix}`
            : `This may be an FPGA board: ${boards.length} boards have its USB IDs. ${u.fix}`;
      return { ...u, note, rank: rank(u) };
    }),
  };
}

/** Logix Engine's question when other devices have the same USB IDs (its data.consent). */
function sameIdsConsent(lead: string): Real.Consent {
  return {
    title: "Other devices of the same kind are connected",
    lead,
    steps: [],
    note: "Unplug them and try again, or continue: they get the same driver too.",
    confirm: "Continue for All",
    busy: "Installing the board's driver, which may take a minute or two…",
    cancelled: "Cancelled: the driver wasn't installed.",
  };
}

/** The fix for people Logix Engine gives an unreachable device, on the platform its driver says. */
function engineFix(driver: RawDriver | null): string {
  return driver?.needed === "winusb"
    ? "It needs its driver first, so it can be programmed."
    : "Add a udev rule for it, so it can be programmed and its name read.";
}

/** An iCESugar v1.5, as Logix Engine lists it: captured from a real board
 * (2026-11-22, Logix Engine 2026.11.21 on macOS), its serial number's last
 * digits zeroed. Its programmer, a DAPLink, names itself; its UART is USB
 * interface 2. */
const icesugarDevice: Real.UsbDevice = {
  id: "usb:1-1.4.2:1d50:602b:07000001004300413100001056313032a5a5a5a500000000",
  label: "DAPLink CMSIS-DAP (MuseLab, 1d50:602b)",
  vid: "1d50",
  pid: "602b",
  manufacturer: "MuseLab",
  product: "DAPLink CMSIS-DAP",
  serialNumber: "07000001004300413100001056313032a5a5a5a500000000",
  release: "0100",
  boards: [{ board: "icesugar-1-5", level: "strong" }],
  likelyBoards: ["icesugar-1-5"],
  otherBoards: [],
  rank: 0,
  buildMatch: "strong", driver: null, who: "the iCESugar v1.5",
  // The DAPLink's one serial port, the board's UART.
  serialPorts: [
    { port: "/dev/cu.usbmodem114202", interface: 2, role: "uart", description: "The iCESugar v1.5's serial port" },
  ],
  serialPort: "/dev/cu.usbmodem114202",
};


/** A real Alhambra II, as Logix Engine lists it (captured from the
 * board): for the tests of connected devices, `__fake.useAlhambra()`. */
const alhambraDevice: Real.UsbDevice = {
  id: "usb:1-1:0403:6010:FTATANKC",
  label: "Alhambra II v1.0A (AlhambraBits, 0403:6010)",
  vid: "0403",
  pid: "6010",
  manufacturer: "AlhambraBits",
  product: "Alhambra II v1.0A",
  serialNumber: "FTATANKC",
  // Not captured from the board.
  release: "",
  boards: [
    { board: "alhambra-ii", level: "strong" },
    { board: "alchitry-au", level: "weak" },
  ],
  likelyBoards: ["alhambra-ii"],
  otherBoards: [],
  rank: 0,
  buildMatch: "strong", driver: null, who: "USB device (0403:6010)",
  // The FTDI chip's two channels: programming, then the UART.
  serialPorts: [
    { port: "/dev/cu.usbserial-FTATANKC0", interface: 0, role: "programmer", description: "USB device (0403:6010)'s programming port" },
    { port: "/dev/cu.usbserial-FTATANKC1", interface: 1, role: "uart", description: "USB device (0403:6010)'s serial port" },
  ],
  serialPort: "/dev/cu.usbserial-FTATANKC1",
};

const unlisten = async () => () => {};
/** Where the fake language server's answers go. */
let lspMessage: ((message: string) => void) | null = null;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

function buildOutcome(files: ProjectFile[], board: string): {
  lines: Line[];
  outcome: TaskOutcome;
} {
  const main = files.find((f) => f.name === "main.v")?.text ?? "";
  // The iCESugar blinky with the ";" missing after "reg [N-1:0] counter =
  // 0": what the engine really reports (lint's message, at the next line's
  // "always").
  if (/reg \[N-1:0\] counter = \{N\{1'b0\}\}\s*$/m.test(main)) {
    const lines = main.split("\n");
    const at = lines.findIndex((l) => /^\s*always\b/.test(l));
    return {
      lines: outputLines(verifyErrorOutput),
      outcome: {
        ok: false,
        diagnostics: [
          {
            severity: "error",
            file: "main.v",
            line: at + 1,
            column: lines[at].indexOf("always") + 1,
            message: "syntax error, unexpected always, expecting ',' or ';'",
          },
        ],
        testbenches: [],
        report: null,
        cancelled: false,
        seconds: 0.5,
        action: null,
        devices: [], driverDevice: null, sameIds: null, checkedFiles: [],
      },
    };
  }
  // The blinky with the ";" missing after "assign led = counter[23]":
  // replay what the engine really reports (lint's message, on the next line).
  if (/assign led = counter\[23\]\s*$/m.test(main)) {
    const line = main.split("\n").findIndex((l) => /^\s*endmodule/.test(l)) + 1;
    return {
      lines: outputLines(verifyErrorOutput),
      outcome: {
        ok: false,
        diagnostics: [
          {
            severity: "error",
            file: "main.v",
            line,
            column: 1,
            message: "syntax error, unexpected endmodule, expecting ',' or ';'",
          },
        ],
        testbenches: [],
        report: null,
        cancelled: false,
       
        seconds: 0.5,
        action: null,
        devices: [], driverDevice: null, sameIds: null, checkedFiles: [],
      },
    };
  }
  const bad = main.split("\n").findIndex((l) => l.includes("oops"));
  if (bad >= 0) {
    const diag: Diagnostic = {
      severity: "error",
      file: "main.v",
      line: bad + 1,
      column: null,
      message: "syntax error, unexpected identifier",
    };
    return {
      lines: [
        plain("\x1b[2m$ verilator_bin --lint-only --quiet main.v\x1b[0m"),
        plain("\x1b[2m$ yosys -q -p 'synth_ice40 -top main' -DSYNTHESIZE main.v\x1b[0m"),
        // Logix Engine gives the place the line names, for a link.
        {
          kind: "line",
          line: `\x1b[31mmain.v:${bad + 1}: ERROR: syntax error\x1b[0m`,
          tool: "yosys",
          location: { file: "main.v", line: bad + 1 },
        },
      ],
      outcome: {
        ok: false,
        diagnostics: [diag],
        testbenches: [],
        report: null,
        cancelled: false,
       
        seconds: 0.4,
        action: null,
        devices: [], driverDevice: null, sameIds: null, checkedFiles: [],
      },
    };
  }
  return {
    lines: outputLines(verifyOutput),
    outcome: {
      ok: true,
      diagnostics: [],
      testbenches: [],
      // Real Logix Engine output for the iCESugar v1.5's Blinky.
      report: verifyReport as Real.BuildReport,
      cancelled: false,
       
      seconds: 1.2,
      action: null,
      devices: [], driverDevice: null, sameIds: null, checkedFiles: [],
    },
  };
}

const failedClocks = (r: Real.BuildReport) =>
  r.clocks.filter((c) => c.result !== "ok").length + r.unusedClocks.length;

/** The build's clocks against the project's targets, as Logix Engine's `build` reports them. */
function fakeClockCheck(
  report: Real.BuildReport,
  settings: Real.BuildSettings,
  debug: boolean,
): Real.BuildReport {
  const check = settings.checkClocks && !debug;
  const clocks = report.clocks.map((c) => {
    const own = settings.clocks[c.name];
    const targetMhz = own?.mhz ?? c.knownMhz;
    const marginPercent = own?.margin ?? 20;
    const requiredMhz = targetMhz === null ? null : targetMhz * (1 + marginPercent / 100);
    const result = requiredMhz === null ? "speed_required" : c.maxMhz < requiredMhz ? "too_slow" : "ok";
    return { ...c, targetMhz, marginPercent, requiredMhz, result: check ? result : null } as typeof c;
  });
  const unusedClocks = Object.keys(settings.clocks).filter((n) => !clocks.some((c) => c.name === n));
  const checked: Real.BuildReport = { ...report, clocks, unusedClocks };
  type Line = Real.BuildReport["lines"][number];
  const others = report.lines.filter((l) => !l.text.startsWith("Clock "));
  const max = (c: Real.BuildReport["clocks"][number]) => `Clock ${c.name}: max ${c.maxMhz.toFixed(1)} MHz`;
  const target = (c: Real.BuildReport["clocks"][number]) =>
    `, target ${c.targetMhz} MHz + ${c.marginPercent}% = ${+(c.requiredMhz ?? 0).toFixed(1)} MHz`;
  if (!check) {
    const slow = (c: Real.BuildReport["clocks"][number]) =>
      !settings.checkClocks && c.requiredMhz !== null && c.maxMhz < c.requiredMhz;
    const lines = clocks.map((c): Line =>
      slow(c) ? { text: `${max(c)}${target(c)}.`, level: "warning" } : { text: `${max(c)}.`, level: "info" },
    );
    return { ...checked, lines: [...others, ...lines], clockCheck: settings.checkClocks ? "skipped" : "off" };
  }
  const lines: Line[] = [
    ...others,
    ...clocks.map((c): Line => ({
      text:
        c.requiredMhz === null
          ? `${max(c)}. Speed required.`
          : `${max(c)}${target(c)}. ${c.result === "ok" ? "OK." : "Too slow."}`,
      level: c.result === "ok" ? "info" : "error",
    })),
    ...unusedClocks.map((n): Line => ({
      text: `Clock ${n}: not in the design, whose clocks are ${clocks.map((c) => c.name).join(", ")}.`,
      level: "error",
    })),
  ];
  return { ...checked, lines, clockCheck: failedClocks(checked) ? "failed" : "passed" };
}

/** The ports of a design's main module, as Logix Engine's list_ports gives
 *  them, for a header with a port per line. */
function fakePorts(files: Real.ProjectFile[]): Real.DesignPort[] {
  const text = files.map((f) => f.text.replace(/\/\/.*/g, "")).find((t) => /\bmodule\s+main\b/.test(t)) ?? "";
  const found = text.matchAll(/\b(input|output|inout)\s+(?:wire|reg|logic)?\s*(?:\[(\d+):(\d+)\])?\s*(\w+)/g);
  return [...found].map(([, direction, high, low, name]) => {
    const bits = high ? Array.from({ length: +high - +low + 1 }, (_, i) => `${name}[${+low + i}]`) : [name];
    return {
      name,
      direction: direction as Real.DesignPort["direction"],
      ...(high ? { range: `[${high}:${low}]` } : {}),
      bits,
      clock: name.includes("clk"),
    };
  });
}

/** Logix Engine's edit_constraint_file, for the fake projects' .pcf files:
 *  pins and pull-ups. */
function fakePinFile(
  text: string,
  ports: Real.DesignPort[] | null,
  operations: Real.PinOperation[],
): Real.PinFile {
  const SET = /^set_io (-pullup yes )?(\S+) (\S+)$/;
  let lines = text.split("\n");
  for (const o of operations) {
    const at = lines.findIndex((l) => SET.exec(l)?.[2] === ("port" in o ? o.port : ""));
    if (o.op === "set_pin" && !o.pin) lines = lines.filter((_, i) => i !== at);
    else if (o.op === "set_pin" && at < 0) lines.splice(lines.at(-1) === "" ? -1 : lines.length, 0, `set_io ${o.port} ${o.pin}`);
    else if (o.op === "set_pin") lines[at] = lines[at].replace(/\S+$/, o.pin!);
    else if (o.op === "set_pull" && at >= 0)
      lines[at] = lines[at].replace(/^set_io (-pullup yes )?/, o.value ? "set_io -pullup yes " : "set_io ");
  }
  const bits = ports?.flatMap((p) => p.bits.map((bit) => ({ bit, input: p.direction !== "output" })));
  const set = lines.flatMap((l, i) => {
    const m = SET.exec(l);
    return m ? [{ line: i + 1, pull: !!m[1], port: m[2], pin: m[3] }] : [];
  });
  const now = lines.join("\n");
  return {
    text: now,
    changed: now !== text,
    entries: set.map((s) => {
      const bit = bits?.find((b) => b.bit === s.port);
      const other = set.find((o) => o !== s && o.pin === s.pin);
      return {
        port: s.port,
        line: s.line,
        pin: s.pin,
        ...(bits ? { in_design: !!bit } : {}),
        ...(s.pull ? { pull: "up" } : {}),
        settings_text: s.pull ? "pull-up" : "",
        offers: bit?.input || s.pull ? ["pull"] : [],
        ...(other ? { problems: [{ level: "error", text: `${other.port} is on this pin too.` }] } : {}),
      };
    }),
    missing: (bits ?? []).filter((b) => !set.some((s) => s.port === b.bit)).map((b) => b.bit),
    other_lines: lines.flatMap((l, i) =>
      l.trim() && !l.startsWith("#") && !SET.test(l) ? [{ line: i + 1, text: l }] : [],
    ),
  };
}

export const backend: typeof Real.backend = {
  appInfo: async () => ({
    name: "Logix IDE",
    version: packageJson.version,
    platform: "macos-arm64",
    platformSupported: true,
  }),

  setup: async (onEvent) => {
    onEvent({ kind: "stage", stage: "checking" });
    // With `/?developerSettings`, developer settings are in effect: Logix
    // IDE's first, then the engine's once it runs, as the real setup sends
    // them.
    if (new URLSearchParams(location.search).has("developerSettings")) {
      onEvent({ kind: "developerSettings", names: ["LOGIX_DEV_ENGINE_FOLDER"] });
      onEvent({
        kind: "developerSettings",
        names: ["LOGIX_DEV_ENGINE_FOLDER", "LOGIX_ENGINE_CHANNEL"],
      });
    }
    // With `/?engineSetup`, setup stops in the engine's package download
    // until a test calls `__fake.finishSetup()`.
    if (new URLSearchParams(location.search).has("engineSetup")) {
      // As the real setup: the boards and examples come after the FPGA tools.
      onEvent({ kind: "stage", stage: "downloadingEnginePackages" });
      onEvent({ kind: "log", line: "Downloading oss-cad-suite..." });
      onEvent({
        kind: "progress",
        message: "Downloading oss-cad-suite",
        percent: 42,
      });
      await new Promise<void>((resolve) => (handlers.finishSetup = resolve));
    }
    await pause(50);
    onEvent({ kind: "stage", stage: "ready" });
  },

  getBoards: async () => BOARDS,
  fileFormats: async () => FILE_FORMATS,
  getFpgaFamilies: async () => FPGA_FAMILIES,

  getExamples: async () => ({
    examples: [...catalog.examples, ...updateExamples],
    hidden: catalog.hidden,
  }),

  openBareMinimum: async (board) => bareDoc(board),
  // The iCESugar v1.5's serial example as it is; every other example is blinky.
  openExample: async (board, name) =>
    board === DEFAULT_BOARD && name === "serial" ? serialDoc(board) : blinkyDoc(board),

  runTask: async (
    task,
    target,
    key,
    sourceDir,
    _projectDir,
    files,
    board,
    variant,
    settings,
    device,
    onEvent,
    driver = { install: false, allowSameIds: false },
    debugPort = null,
    wizardParameters = null,
  ) => {
    fake.wizardParameters = wizardParameters;
    fake.taskVariant = variant;
    fake.taskSettings = settings;
    fake.debugPort = debugPort;
    fake.taskBoardsFolder = sourceDir;
    fake.lastRun = { key, task, target };
    fake.lastFiles = files;
    // As the backend: Upload and Debug end the open debug session.
    if (task === "upload" || task === "debug") fake.debugSession = null;
    // As the IDE's backend: a file with problems stops the task, its
    // problems in the console at line and column.
    const own = fakeProjectBoards(boardsOnDisk(sourceDir), sourceDir, _projectDir != null);
    if (own.problem) {
      for (const line of boardsProblemLines(own.problem)) onEvent({ kind: "line", line });
      return {
        ok: false, diagnostics: own.problem.diagnostics, testbenches: [], report: null,
        cancelled: false, seconds: 0.1, action: null, devices: [], driverDevice: null, sameIds: null,
        checkedFiles: [],
      };
    }
    if (task === "debug" && fake.debugUartPorts) {
      const ports = fake.debugUartPorts;
      fake.debugUartPorts = null;
      return {
        ok: false,
        diagnostics: [{ severity: "error", file: null, line: null, column: null,
          message: `The debugger's UART pins are already used by the design: ${ports.map((p) => `${p.role} pin ${p.pin} (${p.port})`).join(" and ")}. Remove them from the design, or choose another UART for the debugger.` }],
        testbenches: [], report: null, cancelled: false, seconds: 0.1, action: "choose_debug_uart",
        devices: [], driverDevice: null, sameIds: null, checkedFiles: [], uartPorts: ports,
      };
    }
    const onLine = (line: string) => onEvent(plain(line));
    const { lines: buildLines, outcome } = buildOutcome(files, board);
    outcome.checkedFiles = checkedFiles(files, task);
    if (outcome.report) outcome.report = fakeClockCheck(outcome.report, settings, task === "debug");
    let lines = buildLines;
    if (outcome.ok && (task === "test" || task === "simulate")) {
      lines = outputLines(testOutput);
      outcome.testbenches = [{ name: "main_tb.v", passed: true }];
      outcome.report = null;
    }
    if (outcome.ok && task === "diagram") {
      // The backend shows the engine's page in the Diagram window, which
      // the fake has none of: it records the module the window opens on.
      lines = outputLines(diagramOutput);
      fake.diagramShown = { key: key, module: target };
      outcome.report = null;
    }
    // Logix Engine reports each task's phases.
    const phase = {
      build: "Synthesizing",
      upload: "Synthesizing",
      debug: "Synthesizing",
      test: "Running main_tb.v",
      simulate: "Running main_tb.v",
      diagram: "Preparing the diagram",
      report: "Synthesizing",
    }[task];
    const phases = task === "build" || task === "upload" || task === "report" || task === "debug";
    // Debug programs the board as Upload does.
    const programs = task === "upload" || task === "debug";
    onEvent({ kind: "progress", message: phase, percent: null });
    for (const line of lines) {
      onEvent(line);
      await pause(5);
    }
    // A diagram's share of the blocks drawn, once its first module is.
    if (task === "diagram") {
      onEvent({ kind: "progress", message: phase, percent: 42 });
      await pause(50);
    }
    if (phases && outcome.report?.clockCheck === "failed") {
      // As the backend: the engine's message, and the build's report.
      const n = failedClocks(outcome.report);
      const message = `${n === 1 ? "1 clock" : `${n} clocks`} didn't pass the clock check. See Project > Project Settings.`;
      return {
        ...outcome, ok: false, action: "fix_clocks",
        diagnostics: [{ severity: "error", file: null, line: null, column: null, message }],
      };
    }
    const fits = fake.uploadDevices ?? [icesugarDevice];
    if (phases && programs && outcome.ok && !device && fits.length > 1) {
      // The engine's list_devices for the build found several devices:
      // its status says so.
      const name = BOARDS.find((b) => b.id === board)?.description ?? board;
      const message = `${fits.length} connected devices could be the ${name}. Choose the one to program.`;
      return {
        ...outcome,
        ok: false,
        report: null,
        action: "select_device",
        devices: fits,
        diagnostics: [{ severity: "error", file: null, line: null, column: null, message }],
      };
    }
    // Windows: the board needs WinUSB first. Upload asks the user, then
    // runs again with the driver to install (Logix Engine's install_driver).
    let uploadId = device ?? fits[0].id;
    const needsDriver = fake.uploadDriver && !fake.uploadDriver.ready ? fake.uploadDriver : null;
    if (phases && programs && outcome.ok && needsDriver) {
      const picked = fits.find((d) => d.id === uploadId) ?? fits[0];
      const label = picked.label;
      const who = engineWho(label, picked.boards.map((b) => b.board), board);
      const driverDevice = { id: uploadId, label, who, driver: engineDriver(needsDriver, who) };
      if (!driver.install) {
        return { ...outcome, ok: false, report: null, action: "install_drivers", driverDevice };
      }
      if (fake.sameIdsMessage && !driver.allowSameIds) {
        return {
          ...outcome, ok: false, report: null, action: "confirm_same_ids", driverDevice,
          sameIds: sameIdsConsent(fake.sameIdsMessage),
        };
      }
      // As the backend says it (engine/task.rs): the engine's busy line,
      // then its summary.
      const udev = needsDriver.needed === "udev-rule";
      const statusText = driverDevice.driver.add?.busy ?? "";
      onEvent({ kind: "status", text: statusText });
      onLine(statusText);
      fake.driverStatuses.push(statusText);
      fake.driverInstalls.push({ device: uploadId, allowSameIds: driver.allowSameIds });
      fake.uploadDriver = udev
        ? { ...needsDriver, current: "70-logix-engine-0403-6010.rules", ready: true }
        : { ...needsDriver, current: "winusb", ready: true };
      // The engine reads the serial number once the driver lets it.
      uploadId = `${uploadId}FT1`;
      onLine(udev ? `Added a udev rule for ${who}.` : `Installed the WinUSB driver for ${who}.`);
      onEvent({ kind: "status", text: null });
    }
    if (phases && programs && outcome.ok) {
      fake.uploadedDevice = uploadId;
      // The engine's messages (program_board), for the board's memory.
      const info = [...own.boards, ...BOARDS].find((b) => b.id === board);
      const memory = info && resolve(info, variant).memory === "ram" ? "RAM" : "flash";
      const name = info?.description ?? board;
      const untested = info && configurationOf(info, variant)?.tested === false ? " (untested)" : "";
      onLine(`Programming the ${memory} of the ${name} through its USB port${untested}.`);
      onEvent({ kind: "progress", message: `Writing ${memory}`, percent: 42 });
      // The programmer's progress, printed over itself (the engine's
      // redraw flag), as iceprog prints it.
      const prog = (line: string, redraw = false) =>
        onEvent({ kind: "line", line, tool: "iceprog", redraw });
      prog("programming..");
      prog("addr 0x000000   0%", true);
      await pause(5);
      prog("addr 0x000100  50%", true);
      await pause(500);
      prog("done.");
      onLine(
        `Programmed the ${memory} of the ${name}: the design ${
          memory === "RAM" ? "is lost" : "stays"
        } when the board is powered off.`,
      );
    }
    if (task === "debug" && outcome.ok) {
      // The backend opens the session and shows its panel (open_debug,
      // open_debug_panel) in the Debugger window.
      onLine("Opened the debug session on the board's UART.");
      fake.debugSession = "fake-session";
      outcome.debugSession = fake.debugSession;
    }
    return outcome;
  },

  // With `/?lastProject`, Logix IDE starts with a project (the UPduino
  // v3.1 project openProjectAt gives), as it does before its setup ends.
  openLastProject: async () =>
    new URLSearchParams(location.search).has("lastProject")
      ? backend.openProjectAt("/Users/you/Documents/OpenLogix/IDE/counter")
      : null,

  formatFile: async (name, text, settings) => {
    fake.formatSettings = settings;
    handlers.output?.(
      plain(`\x1b[2m$ verible-verilog-format --nofailsafe_success --inplace ${name}\x1b[0m`),
    );
    return {
      ok: true,
      text: text.replace(/[ \t]+$/gm, ""),
      diagnostics: [],
      checkedFiles: [name],
    };
  },

  newProject: async (board) => bareDoc(board ?? DEFAULT_BOARD),
  lastBoard: async () => DEFAULT_BOARD,
  lastVariant: async () => ({}),
  recentProjects: async () => fake.recents,
  // The fake's recent projects are all UPduino v3.1 projects (openProjectAt).
  setLastBoard: async (board) => {
    fake.recentBoards = [board, ...fake.recentBoards.filter((b) => b !== board)].slice(0, 5);
    return fake.recentBoards;
  },
  recentBoards: async () => fake.recentBoards,
  closeProject: async () => {},
  openProjectDialog: async () => null,
  saveProject: async (_dir, files, removed, board, variant, serialBaud, build) => {
    if (fake.saveError) throw fake.saveError;
    fake.saves.push({ files: files.map((f) => f.name), removed });
    fake.saved = { board, variant, build };
    fake.savedBaud = serialBaud;
  },

  saveProjectAsDialog: async (_dir, _source, suggestedName, files, _removed, board, variant, serialBaud, build) => {
    if (fake.saveAsError) throw fake.saveAsError;
    fake.saved = { board, variant, build };
    fake.savedBaud = serialBaud;
    return {
      dir: `/fake/projects/${suggestedName}`,
      templateDir: null,
      name: suggestedName,
      files,
      board,
      variant,
      serialBaud,
      build,
    };
  },

  // The Serial Monitor: the connected devices' ports, the selected board's
  // UART first, as Logix Engine marks it; the board echoes what's sent.
  serialPorts: async (_folder, _saved, board) =>
    (fake.usb ?? [icesugarDevice]).flatMap((d) =>
      d.serialPorts.map((p): Real.SerialChoice => ({
        device: d.id,
        who: d.who,
        label: d.label,
        port: p.port,
        interface: p.interface,
        usb: `${d.vid}:${d.pid}:${d.serialNumber}`,
        boardUart: !!board && d.boards.some((b) => b.board === board) && d.serialPort === p.port,
        role: p.role,
        description: p.description,
        other: false,
      })),
    )
      .concat(
        fake.otherPorts.map((p) => {
          const name = p.device_name;
          return { device: null, who: name, label: name, port: p.port, interface: p.interface,
                   usb: `${/\((\w{4}:\w{4})\)/.exec(name)?.[1] ?? ""}:`, boardUart: false, role: null, description: p.description, other: true };
        }),
      )
      .sort(
        (a, b) =>
          Number(b.boardUart) - Number(a.boardUart) ||
          Number(a.other) - Number(b.other) ||
          Number(a.role === "programmer") - Number(b.role === "programmer"),
      ),
  serialOpen: async (port, baud, device) => {
    if (!(await backend.serialPorts(null, false, null, false)).some((p) => p.port === port)) {
      throw { message: `Can't open the serial port ${port}: it isn't there. Is the board plugged in?`, details: "" };
    }
    fake.serialOpened.push({ port, baud, device });
    return `serial-${fake.serialOpened.length}`;
  },
  serialWrite: async (bytes) => {
    fake.serialSent.push(new TextDecoder().decode(bytes));
    fake.serialSentBytes.push([...bytes]);
    setTimeout(() => fake.serialReceiveBytes([...bytes]), 10);
  },
  serialClose: async () => {},
  onSerial: async (handler) => {
    handlers.serial = handler;
    return () => {};
  },

  // A saved project for the UPduino v3.1 (any folder), so tests can check that
  // opening it brings its own board.
  openProjectAt: async (dir) => {
    const doc = bareDoc("upduino31");
    return {
      ...doc,
      files: doc.files,
      dir,
      name: dir.split("/").pop() ?? dir,
    };
  },
  showProjectFolder: async (dir) => {
    fake.shownFolder = dir;
  },
  newerIdeNotice: async () => fake.newerIde,
  dismissNewerIde: async () => {
    fake.newerDismissed++;
    // As the real one: it stays away for a week.
    fake.newerIde = null;
  },
  openNewerIdePage: async () => {
    fake.newerPageOpened++;
  },
  openHelp: async (screen) => {
    fake.helpOpened.push(screen);
  },
  checkForUpdates: async (onProgress) => {
    // As the real one: the engine's progress, a console line per package
    // and its percentage for the status bar, then what changed. With
    // `__fake.holdUpdates`, it waits at 42% until `__fake.finishUpdates()`.
    const message = "Downloading logix-catalog 2026.11.30";
    handlers.output?.(plain(`${message}...`));
    for (const percent of [0, 42]) {
      onProgress({ kind: "progress", message, percent });
      await pause(5);
    }
    if (fake.holdUpdates) await new Promise<void>((resolve) => (handlers.finishUpdates = resolve));
    onProgress({ kind: "progress", message, percent: 100 });
    catalogRelease = "2026.11.30";
    // As the real one: with new examples (`__fake.updateBringsExample`),
    // the backend tells the UI to fetch the lists again.
    if (fake.updateBringsExample) {
      updateExamples.push({ board: "alhambra-ii", name: "fresh-from-update", summary: "An example the update brought", notes: [] });
      handlers.listsChanged?.();
    }
    return { changes: ["Updated logix-catalog to 2026.11.30."], newer: fake.updateFindsNewer };
  },
  systemInfo: async () => {
    // As the real one (system_info.rs): Logix IDE's entry with the
    // engine's own tree and the examples under it.
    const leaf = (name: string, version: string, kind: VersionEntry["kind"], notes: string[] = [], details: InfoDetail[] = []): VersionEntry =>
      ({ name, version, kind, notes, details, children: [] });
    const versions: VersionEntry = {
      ...leaf("Logix IDE", packageJson.version, "program", ["channel prod, commit 973dd78, remote config 003"],
        [{ label: "Repo", value: "openlogix/logix-ide" }]),
      channel: "prod",
      children: [
        {
          ...leaf("Logix Engine", "2026.11.14", "program", ["channel prod, commit a1b2c3d, remote config 003"],
            [{ label: "Pinned in", value: "Logix IDE's remote config 003, prod-channel.jsonc" }]),
          channel: "prod",
          children: [
            {
              ...leaf("logix-core", "2026.11.14", "package"),
              children: [
                leaf("OSS CAD Suite", "2026-11-04", "third_party", ["from YosysHQ/oss-cad-suite-build"],
                  [{ label: "Uses", value: "yosys, nextpnr-ice40, openFPGALoader" }]),
              ],
            },
            leaf("logix-catalog", catalogRelease, "package"),
          ],
        },
        leaf("logix-ide-examples", "2026.11.15", "package"),
      ],
    };
    return {
      facts: [
        { label: "Operating system", value: "macOS 26.5 (darwin-arm64)" },
        { label: "Log file", value: "/Users/you/.logix/ide/logs/20261115-171205-4412/ide.log" },
      ],
      developerSettings: [],
      versions,
      text: [
        `Logix IDE ${packageJson.version}`,
        "Operating system: macOS 26.5 (darwin-arm64)",
        "Log file: /Users/you/.logix/ide/logs/20261115-171205-4412/ide.log",
        "",
        "Versions:",
        `Logix IDE ${packageJson.version}`,
        "│    channel prod, commit 973dd78, remote config 003",
        "├─ Logix Engine 2026.11.14",
        "│  │    channel prod, commit a1b2c3d, remote config 003",
        "│  ├─ logix-core 2026.11.14",
        "│  │  └─ OSS CAD Suite 2026-11-04",
        "│  │          from YosysHQ/oss-cad-suite-build",
        "│  └─ logix-catalog 2026.11.14",
        "└─ logix-ide-examples 2026.11.15",
      ].join("\n"),
    };
  },
  copyText: async (text) => {
    fake.copiedText = text;
  },
  pasteText: async () => fake.clipboard,
  copyProjectPath: async (dir) => {
    fake.copiedPath = dir;
    return `'${dir}'`; // as the real one quotes a path with a space
  },
  cancelTask: async () => false,

  // debug.toml's text, in memory like the other project files: the fake
  // writes and reads only its settings and single-net entries.
  debugConfig: async (text) => {
    const none = { clockMhz: null, uart: null, tx: null, rx: null, baud: null, error: null, netLists: [], unusable: [] };
    const empty = { clock: "", ...none, watch: [], drive: [], testPoints: [], hasNets: false };
    if (text == null) return { exists: false, ...empty };
    // Text that isn't valid TOML: the fake knows only "= =".
    if (text.includes("= =")) return { exists: true, ...empty, error: "debug.toml isn't valid TOML: expected a value" };
    const str = (key: string) => new RegExp(`\\b${key} = "([^"]*)"`).exec(text)?.[1] ?? null;
    const num = (key: string) => {
      const m = new RegExp(`\\b${key} = ([0-9.]+)`).exec(text);
      return m ? Number(m[1]) : null;
    };
    const nets = (kind: string) => [...text.matchAll(new RegExp(`\\[\\[${kind}\\]\\]\\nnet = "(.*)"`, "g"))].map((m) => m[1]);
    const watch = nets("watch");
    const drive = nets("drive");
    const testPoints = [...text.matchAll(/\[\[test_point\]\]\nnet = "(.*)"\npin = (\[.*\])/g)].map((m) => ({
      net: m[1],
      pins: JSON.parse(m[2]) as string[],
    }));
    return {
      exists: true,
      clock: /^clock = "(.*)"$/m.exec(text)?.[1] ?? "",
      clockMhz: num("clock_mhz"),
      uart: str("resource"),
      tx: str("tx"),
      rx: str("rx"),
      baud: num("baud"),
      watch,
      drive,
      testPoints,
      hasNets: watch.length + drive.length + testPoints.length > 0,
      error: null,
      netLists: [],
      // An unknown setting, which the real one reports among others, and
      // a line that isn't TOML, which Logix Engine takes out (since
      // 2026-12-07): the fake knows only a `clock =` without a value.
      unusable: [
        ...(/^speed = /m.test(text) ? ["the unknown setting `speed`"] : []),
        ...text
          .split("\n")
          .flatMap((l, i) => (/^clock =\s*$/.test(l) ? [`line ${i + 1}, \`clock =\`, which isn't valid TOML`] : [])),
      ],
    };
  },
  updateDebugConfig: async (_text, settings, watch, drive, testPoints) => {
    const { clock } = settings;
    fake.debugUpdates.push({ clock, watch, drive, testPoints });
    fake.debugSettings.push(settings);
    const entries = (kind: string, nets: string[]) => nets.map((n) => `\n[[${kind}]]\nnet = "${n}"\n`).join("");
    const mhz = settings.clockMhz == null ? "" : `clock_mhz = ${settings.clockMhz}\n`;
    const on = settings.tx != null ? `tx = "${settings.tx}", rx = "${settings.rx}"` : `resource = "${settings.uart ?? "uart"}"`;
    const baud = settings.baud == null ? "" : `, baud = ${settings.baud}`;
    return `#:schema https://www.openlogix.org/schemas/logix-debug-v1.json\nclock = "${clock}"\n${mhz}uplink = { kind = "uart", ${on}${baud} }\n${entries("watch", watch)}${entries("drive", drive)}${testPoints.map((t) => `\n[[test_point]]\nnet = "${t.net}"\npin = ${JSON.stringify(t.pins)}\n`).join("")}`;
  },
  // As Logix Engine's list_nets: the clocks the debugger can use, the
  // design's inputs first, then nets named like clocks (a top-level port
  // by its name in debug.toml, other nets by their path).
  listDebugNets: async () => ({
    nets: fake.debugNets,
    board_pins: fake.boardPins,
    clock_candidates: fakeClockCandidates(),
    uarts: fake.debugUarts,
    default_baud: 115200,
    suggested_bauds: [9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600, 1000000],
  }),
  // As Logix Engine's check_debug_file with the design, for what the fake
  // design and board know: each problem at its place.
  checkDebugChoice: async (_key, _source, _dir, _files, _board, _variant, _build, _text, settings, watch, drive, testPoints) => {
    fake.debugChecks++;
    return fakeDebugProblems(settings, watch, drive, testPoints);
  },
  stopDebug: async () => {
    const was = fake.debugSession != null;
    fake.debugSession = null;
    if (was) fake.debugStops++;
    return was;
  },
  focusDebugWindow: async (key) => {
    fake.debugFocused.push(key);
  },
  updateDebugLayout: async (text, layout) => {
    fake.debugLayouts.push(layout);
    return text.includes("[panel]") ? null : `${text}\n[panel]\nrefresh_ms = ${layout.refreshMs}\n`;
  },
  onDebugChooseNets: async (handler) => {
    handlers.debugChooseNets = handler;
    return () => {};
  },
  onDebugLayout: async (handler) => {
    handlers.debugLayout = handler;
    return () => {};
  },
  onDebugPort: async (handler) => {
    handlers.debugPort = handler;
    return () => {};
  },
  onDebugEnded: async (handler) => {
    handlers.debugEnded = () => {
      fake.debugSession = null;
      handler();
    };
    return () => {};
  },

  // No real language server in the fake: it finds no live errors.
  lspStart: async () => {},
  // Answers the start, as Verible does. Without an answer, the editor gives
  // up after 3 s, in the middle of a test, and says so in the output, which
  // moves the links a test is about to click.
  lspSend: async (message: string) => {
    const { id, method } = JSON.parse(message);
    const results: Record<string, object> = { initialize: { capabilities: {} } };
    if (!results[method]) return;
    const answer = JSON.stringify({ jsonrpc: "2.0", id, result: results[method] });
    setTimeout(() => lspMessage?.(answer), 0);
  },
  lspStop: async () => {},
  onLspMessage: async (handler: (message: string) => void) => {
    lspMessage = handler;
    return () => (lspMessage = null);
  },
  onLspClosed: unlisten,
  onListsChanged: async (handler) => {
    handlers.listsChanged = handler;
    return () => {};
  },
  onWaveView: async (handler) => {
    handlers.waveView = handler;
    return () => {};
  },
  onWaveOpenSource: async (handler) => {
    handlers.waveOpenSource = handler;
    return () => {};
  },

  watchProject: async (dir) => {
    fake.watchedDir = dir;
  },
  onProjectFilesChanged: async (handler) => {
    handlers.projectFilesChanged = handler;
    return () => {};
  },
  readProjectChanges: async () => pendingDisk,

  onDiagramRequest: async (handler) => {
    handlers.diagramRequest = handler;
    return () => {};
  },
  diagramEnded: async (key, problem) => {
    fake.diagramEnded.push({ key, problem });
  },
  onDiagramOpenSource: async (handler) => {
    handlers.diagramOpenSource = handler;
    return () => {};
  },

  getPreferences: async () => ({ ...preferences }),
  setPreferences: async (p) => {
    if (p.editorFontSize < 8 || p.editorFontSize > 32) {
      throw {
        message: "The font size must be between 8 and 32.",
        details: "The font size must be between 8 and 32.",
      };
    }
    preferences = { ...p };
    return { ...preferences };
  },
  chooseFolderDialog: async () => "/Users/you/fpga",

  scanDevices: async (_folder, _saved, board) =>
    engineList(
      (fake.usb ?? [icesugarDevice]).map((d) => engineDevice(d as typeof d & { driver: RawDriver | null }, board)),
      fake.unreachable.map((u) => ({
        ...engineDevice(u as typeof u & { driver: RawDriver | null }, board),
        fix: u.fix || engineFix(u.driver),
      })),
      board,
    ),
  installDeviceDriver: async (_folder, _saved, device, allowSameIds, board, onEvent) => {
    const listed = [...(fake.usb ?? []), ...fake.unreachable].find((d) => d.id === device);
    const who = listed ? engineWho(listed.label, listed.boards.map((b) => b.board), board) : device;
    if (fake.sameIdsMessage && !allowSameIds) return { installed: false, summary: [], sameIds: sameIdsConsent(fake.sameIdsMessage) };
    if (fake.driverError) throw fake.driverError;
    // Logix Engine's phases and output, as install_driver sends them.
    onEvent({ kind: "progress", message: "Waiting for permission", percent: null });
    onEvent({ kind: "line", line: "Installing WinUSB for the Alhambra II (USB interface 0)." });
    if (fake.driverHold) await fake.driverHold;
    onEvent({ kind: "progress", message: "Installing driver", percent: null });
    onEvent({ kind: "line", line: "\x1b[2m$ wdi-simple.exe --vid 0x0403 --pid 0x6010\x1b[0m" });
    onEvent({ kind: "line", line: "Success", tool: "wdi-simple" });
    fake.driverInstalls.push({ device, allowSameIds });
    fake.usb = (fake.usb ?? []).map((d) =>
      d.id === device && d.driver ? { ...d, driver: { ...d.driver, current: "winusb", ready: true } } : d,
    );
    fake.unreachable = fake.unreachable.filter((u) => u.id !== device);
    return { installed: true, summary: [`Installed the WinUSB driver for ${who}.`], sameIds: null };
  },
  uninstallDeviceDriver: async (_folder, _saved, device, board, onEvent) => {
    const listed = (fake.usb ?? []).find((d) => d.id === device);
    const who = listed ? engineWho(listed.label, listed.boards.map((b) => b.board), board) : device;
    onEvent({ kind: "progress", message: "Removing driver", percent: null });
    onEvent({ kind: "line", line: "\x1b[2m$ pnputil /delete-driver oem12.inf /uninstall /force\x1b[0m" });
    fake.driverRemovals.push(device);
    fake.usb = (fake.usb ?? []).map((d) =>
      d.id === device && d.driver ? { ...d, driver: { ...d.driver, current: "ftdibus", ready: false } } : d,
    );
    return [`Removed the WinUSB driver for ${who}.`, "Windows uses its original driver again."];
  },
  onOpenRecent: unlisten,
  onOpenFailed: async (handler) => {
    handlers.openFailed = handler;
    return () => {};
  },

  checkFileName: async (name, existing) => {
    const n = name.trim();
    if (!n) return "Enter a file name.";
    if (/\s/.test(n)) return "A file name can't contain spaces.";
    if (!/\.(s?vh?|pcf|lpf|cst|xdc)$/i.test(n)) {
      return "Use one of these extensions: .v .sv .vh .svh .pcf .lpf .cst .xdc.";
    }
    if (existing.some((e) => e.toLowerCase() === n.toLowerCase())) {
      return `There's already a file named "${n}".`;
    }
    return null;
  },

  askConfirm: async (title, _message, okLabel, kind = "warning") => {
    fake.confirms.push({ title, okLabel, kind });
    return fake.confirmAnswer;
  },
  askSaveChanges: async (name: string) => {
    fake.saveChangesAsked.push(name);
    return fake.saveChangesAnswer;
  },
  setDocumentState: async (name: string, dirty: boolean) => {
    fake.documentState = { name, dirty };
  },
  closeWindow: async () => {},
  logOutput: async () => {},
  connectedDevices: async (folder) => {
    fake.scannedBoardsFolder = folder;
    return fake.connected;
  },
  fpgaPins: async (fpgaId) => {
    if (fpgaId !== "ice40up5k-sg48") throw `Logix Engine has no get_fpga_pins for ${fpgaId}.`;
    return "2 3 4 6 9 10 11 12 13 14 15 16 17 18 19 20 21 23 25 26 27 28 31 32 34 35 36 37 38 39 40 41 42 43 44 45 46 47 48"
      .split(" ")
      .map((pin) => ({ pin }));
  },
  projectBoards: async (folder, saved) => fakeProjectBoards(boardsOnDisk(folder), folder, saved),
  compareBoards: async (from, to, folder, saved) => {
    const own = fakeProjectBoards(boardsOnDisk(folder), folder, saved).boards;
    const find = (id: string) => own.find((b) => b.id === id) ?? BOARDS.find((b) => b.id === id);
    return fakeCompare(find(from), find(to));
  },
  // One PLL Wizard, as Logix Engine's: unavailable on boards without a PLL
  // (here the Alhambra II, as a stand-in).
  // With `?wizards=real`, for the docs' screenshots: Logix Engine's real
  // Wizards and the UART and Multiplier Wizards' code (see
  // e2e/fixtures/README.md).
  getWizards: async (board) =>
    useRealWizards() ? (realWizards.wizards as Real.WizardList) : fakeWizards(board),
  runWizard: async (wizard, board, _variant, _folder, _saved, parameters) => {
    fake.wizardRuns.push({ wizard, board, parameters });
    if (useRealWizards() && wizard === "uart") return realWizards.uart as Real.WizardOutput;
    if (useRealWizards() && wizard === "dsp") return realWizards.multiplier as Real.WizardOutput;
    // As Logix Engine: defaults for the rest, and a field its shown_when
    // hides left out of the values (and so of the marks).
    const all = fakeWizards(board).wizards[0].parameters;
    const given = { ...all.reduce((o, q) => ({ ...o, [q.id]: q.default }), {} as Record<string, unknown>), ...parameters };
    const p: Record<string, unknown> = {};
    for (const q of all) {
      const when = (q as { shown_when?: Record<string, string[]> }).shown_when ?? {};
      if (Object.entries(when).every(([id, vs]) => vs.includes(p[id] as string))) p[q.id] = given[q.id];
    }
    const output = p.output_mode === "required" ? 48 : Number(p.output_mhz);
    if (!(output > 0)) throw { message: "The output frequency must be more than 0 MHz." };
    // 100 MHz, as on an iCE40, isn't exact: the result is emphasized.
    const got = output === 100 ? 100.5 : output;
    const exact = got === output;
    const name = String(p.module_name);
    const code = [
      `module ${name} (`,
      "    input clock_in,  // The board's clock.",
      "    output clock_out,",
      "    output locked",
      ");",
      `  // ${p.input_mhz} MHz to ${output} MHz`,
      ...fake.wizardExtraLines.map((l) => `  ${l}`),
      "endmodule",
    ];
    // Between marker lines, as Logix Engine's (the checksum isn't real).
    const text = [
      "// ---- Begin Open Logix Wizard ----",
      `// { "wizard": "pll", "version": 1, "parameters": ${JSON.stringify(p)} }`,
      ...code,
      "// ---- End Open Logix Wizard (#0000) ----",
    ].join("\n") + "\n";
    return {
      text,
      file: `${name}.v`,
      instantiation: `${name} ${name}(.clock_in(clk), .clock_out(), .locked());`,
      instantiation_parameters: p.output_mode === "required" ? { OUTPUT_MHZ: "48" } : {},
      results: [
        { id: "output_mhz", label: "Frequency", value: got, unit: "MHz", emphasize: !exact },
        { id: "error", label: "Error", value: ((got - output) / output) * 100, unit: "%", emphasize: !exact },
      ],
      ...(exact
        ? {}
        : { better_values: [{ parameter: "output_mhz", label: "Exact nearby", values: [99, 100.5, 102], unit: "MHz" }] }),
      ...(fake.wizardTiming === "skips"
        ? { timing: [{ signal: "clock", values: ["1", "2", "…", "16", "17"] }, { signal: "reset", values: ["0", "1", "…", "1", "0"] }] }
        : fake.wizardTiming === "groups"
        ? {
            timing: [
              { group: "Send", signal: "clock", values: ["1", "…", "9"] },
              { group: "Send", signal: "tx", values: ["start", "…", "1"] },
              { group: "Receive", signal: "rx", values: ["start", "bit 0"] },
            ],
          }
        : fake.wizardTiming
        ? { timing: [{ signal: "enable", values: ["1", "0", "0"] }, { signal: "a, b", values: ["#1", "", ""] }] }
        : {}),
      warnings: [...fake.wizardWarnings],
      ...(fake.wizardSuggestsNames ? { module_name: `pll_${output}mhz` } : {}),
      module_text: code.join("\n"),
      ports: [
        { name: "clock_in", direction: "input", width: 1, comment: "The board's clock." },
        { name: "clock_out", direction: "output", width: 1 },
        { name: "locked", direction: "output", width: 1 },
      ],
    };
  },
  // The Wizards file, as Logix Engine's edit_wizards_file does it, on the
  // fake's marks (fakeFindWizardCode's).
  editWizardsFile: async (text, operation, options = {}) => {
    if (operation !== "list") fake.wizardsEdits.push({ operation, ...options });
    // The real file with the UART module, for the docs' screenshots.
    if (useRealWizards() && (operation === "add" || text !== "")) {
      return realWizards.wizards_file as Real.WizardsFile;
    }
    return fakeEditWizardsFile(text, operation, options);
  },
  // Logix Engine's find_definition, by text alone: the first file and line
  // with a declaration's word before the name.
  findDefinition: async (files, at) => {
    const line = files.find((f) => f.name === at.file)!.text.split("\n")[at.line - 1];
    const name = [...line.matchAll(/[A-Za-z_][\w$]*/g)].find(
      (m) => m.index <= at.column - 1 && at.column - 1 <= m.index + m[0].length,
    )![0];
    const declared = new RegExp(`\\b(?:module|input|output|wire|reg|localparam)(?: *\\[[^\\]]*\\])? +${name}\\b`);
    for (const f of files) {
      for (const [i, text] of f.text.split("\n").entries()) {
        const m = declared.exec(text);
        if (!m) continue;
        const column = m.index + m[0].length - name.length + 1;
        const declaration = text.slice(m.index).split(/ *[;,/]/)[0];
        const comment = /\/\/\s*(.*)/.exec(text)?.[1];
        return { file: f.name, line: i + 1, column, declaration, comment: comment ?? null };
      }
    }
    throw { message: `The files given have no definition of ${name}.`, details: "" };
  },
  // Logix Engine's find_name_uses, by text alone: whole words outside
  // comments, of one module that uses every name of the files.
  findNameUses: async (files, at, newName, clocks) => {
    const words = (text: string) => [...text.matchAll(/[A-Za-z_][\w$]*/g)];
    const name =
      "port" in at
        ? at.port
        : words(files.find((f) => f.name === at.file)!.text.split("\n")[at.line - 1]).find(
            (m) => m.index <= at.column - 1 && at.column - 1 <= m.index + m[0].length,
          )![0];
    if (name === "main") {
      throw { message: "Can't rename main: it's the design's top module.", details: "" };
    }
    const uses: Real.NameUse[] = [];
    let comments = 0;
    let taken = false;
    for (const f of files) {
      f.text.split("\n").forEach((text, i) => {
        const end = text.search(f.name.endsWith(".v") ? /\/\// : /#/);
        for (const m of words(text)) {
          const comment = end >= 0 && m.index > end;
          taken ||= !comment && m[0] === newName && newName !== name;
          if (m[0] !== name) continue;
          if (comment) comments += 1;
          else uses.push({ file: f.name, line: i + 1, column: m.index + 1 });
        }
      });
    }
    const problem =
      newName === null || newName === name
        ? null
        : newName === ""
          ? "Give the new name."
          : taken
            ? `The module main already uses the name ${newName}.`
            : null;
    // By the text alone, as it finds the uses.
    const renamed = (part: string) => (part === name && newName ? newName : part);
    const nets = clocks.map((c) => c.split(".").map(renamed).join("."));
    return { name, module: "main", uses, comments, problem, nets };
  },
  // Logix Engine's update_wizard_code, on the fake's marks: a block with
  // an "old code" line stands for code an older Wizard made, which the
  // Wizard now makes without that line.
  updateWizardCode: async (text, _board, _variant, _folder, _saved, update = []) => {
    fake.wizardUpdates.push(update);
    const lines = text.split("\n");
    const blocks = fakeFindWizardCode(text).map((code, index) => ({
      index,
      code,
      current_version: 1,
      parameters: code.parameters,
      outdated: lines.slice(code.first_line - 1, code.last_line).some((l) => l.includes("old code")),
      updated: false,
      warnings: [] as string[],
    }));
    let out = lines;
    for (const b of [...blocks].reverse()) {
      if (!update.includes(b.index) || !b.outdated) continue;
      const block = out
        .slice(b.code.first_line - 1, b.code.last_line)
        .filter((l) => !l.includes("old code") && !l.includes("edited by hand"));
      out = [...out.slice(0, b.code.first_line - 1), ...block, ...out.slice(b.code.last_line)];
      b.updated = true;
    }
    return { text: out.join("\n"), blocks };
  },
  listDesignPorts: async (_key, _source, _dir, files) => {
    if (fake.portsError) throw { message: fake.portsError, details: fake.portsError };
    return fakePorts(files);
  },
  boardPins: async () => fake.formPins,
  editPinFile: async (_board, _variant, _folder, _saved, text, ports, operations = []) => {
    fake.pinEdits.push(...operations);
    if (fake.pinFile) return { ...fake.pinFile, text };
    return fakePinFile(text, ports, operations);
  },
  // The text itself: it changes whenever the file does.
  customBoardsStamp: async (folder) => {
    const files = boardsOnDisk(folder);
    return files === null ? null : JSON.stringify(files);
  },
  showTextMenu: async (copy, clear, paste) => {
    fake.textMenus.push({ copy, clear, paste });
  },
  showEditorMenu: async (module, name) => {
    fake.editorMenu = fake.menuState && { ...fake.menuState };
    fake.editorMenuModule = module;
    fake.editorMenuName = name;
  },
  setMenuState: async (menu) => {
    fake.menuState = menu;
  },

  onMenu: async (handler) => {
    handlers.menu = handler;
    return () => {};
  },
  onMenuOpened: async (handler) => {
    handlers.menuOpened = handler;
    return () => {};
  },
  onToolOutput: async (handler) => {
    handlers.output = handler;
    return () => {};
  },
  onCloseRequested: unlisten,
};

/** The fake engine's Wizards for a board: one PLL Wizard in Clocks. */
function useRealWizards(): boolean {
  return new URLSearchParams(location.search).get("wizards") === "real";
}

function fakeWizards(board: string) {
  const available = board !== "alhambra-ii";
  return {
    groups: [{ id: "clocks", name: "Clocks", description: "Clocks and PLLs." }],
    wizards: [
      {
        id: "pll",
        name: "PLL Wizard",
        description: "Makes a clock of the frequency you want with the FPGA's PLL.",
        group: "clocks",
        version: 1,
        available,
        reason: available ? undefined : "This board's FPGA has no PLL.",
        parameters: [
          {
            id: "module_name",
            label: "Module name",
            type: "net" as const,
            default: "pll",
            help: "Give each PLL of a project its own name.",
          },
          // The board's clocks as get_wizards gives them (board_clocks), no arrows.
          {
            id: "input_mhz",
            label: "Input",
            type: "number" as const,
            default: 12,
            unit: "MHz",
            suggestions: [{ value: 12, label: "clk" }, { value: 25, label: "clk_b" }],
            arrows: false,
          },
          ...(fake.wizardModes
            ? [
                {
                  id: "output_mode",
                  label: "Output as",
                  type: "choice" as const,
                  default: "hard_coded",
                  mode_for: "output_mhz",
                  // As the catalog's mode parameters, the menu's hover text.
                  help: "Hard-coded: built into the module. Optional param: OUTPUT_MHZ, a parameter with this default. Required param: OUTPUT_MHZ, which each instantiation sets.",
                  choices: [
                    { value: "hard_coded", label: "Hard-coded" },
                    { value: "optional", label: "Optional param" },
                    { value: "required", label: "Required param" },
                  ],
                },
              ]
            : []),
          {
            id: "output_mhz",
            label: "Output",
            type: "number" as const,
            default: 48,
            unit: "MHz",
            help: "The frequency you want.",
            ...(fake.wizardModes
              ? {
                  shown_when: { output_mode: ["hard_coded", "optional"] },
                  // Only to test the arrows' limits.
                  min: 1,
                  max: 500,
                  // Only to test unit_when: kHz while the input is 10.
                  unit_when: [{ when: { input_mhz: [10] }, unit: "kHz" }],
                }
              : {}),
          },
          {
            id: "pll_cell",
            label: "PLL cell",
            type: "choice" as const,
            default: "SB_PLL40_PAD",
            help: "The iCE40's PLL cell. Each builds only for its kind of pin.",
            choices: [
              { value: "SB_PLL40_CORE", label: "SB_PLL40_CORE" },
              { value: "SB_PLL40_PAD", label: "SB_PLL40_PAD" },
            ],
          },
          // Only to test power_of_2: the arrows step through powers of 2.
          ...(fake.wizardModes
            ? [
                {
                  id: "taps",
                  label: "Taps",
                  type: "number" as const,
                  default: 16,
                  min: 4,
                  max: 64,
                  power_of_2: true,
                  // Only to test arrows with suggestions: a menu next to them.
                  suggestions: [{ value: 4 }, { value: 8, label: "usual" }, { value: 64 }],
                },
                // Only to test a number without arrows or suggestions.
                {
                  id: "settle_ms",
                  label: "Settle",
                  // Only to test the groups of fields.
                  group: "Timing",
                  type: "number" as const,
                  default: 2.5,
                  unit: "ms",
                  min: 0.1,
                  max: 100,
                  arrows: false,
                },
              ]
            : []),
        ],
      },
    ],
  };
}

const OFF_BEGIN = "`ifdef OPEN_LOGIX_WIZARD_OFF  // Off: this module isn't built.";
const OFF_END = "`endif  // OPEN_LOGIX_WIZARD_OFF";

/** The fake Wizards file's modules: each block's lines, with its `ifdef when off. */
function fakeSpans(lines: string[]) {
  const spans: { start: number; end: number; begin: number; last: number; on: boolean }[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (!/^\s*\/\/ ---- Begin Open Logix Wizard ----$/.test(lines[i])) continue;
    const last = lines.findIndex((l, j) => j > i && /\/\/ ---- End Open Logix Wizard\b/.test(l));
    if (last < 0) break;
    const off =
      i > 0 &&
      /^\s*`ifdef\s+OPEN_LOGIX_WIZARD_OFF\b/.test(lines[i - 1]) &&
      /^\s*`endif\b/.test(lines[last + 1] ?? "");
    spans.push({ start: off ? i - 1 : i, end: off ? last + 1 : last, begin: i, last, on: !off });
    i = last;
  }
  return spans;
}

/** Logix Engine's edit_wizards_file, on the fake's marks. */
// The fake's Wizard code: its JSON on one line, edited when a line
// between the markers says "edited by hand".
function fakeFindWizardCode(text: string): Real.WizardCode[] {
  const lines = text.split("\n");
  const blocks: Real.WizardCode[] = [];
  for (let i = 0; i < lines.length; i++) {
    const begin = /^(\s*)\/\/ ---- Begin Open Logix Wizard ----$/.exec(lines[i]);
    if (!begin) continue;
    const end = lines.findIndex((l, j) => j > i && /\/\/ ---- End Open Logix Wizard\b/.test(l));
    const json = JSON.parse(lines[i + 1].trim().slice(2)) as {
      wizard: string;
      version: number;
      parameters: Record<string, unknown>;
    };
    blocks.push({
      ...json,
      name: json.wizard === "pll" ? "PLL Wizard" : "Wizard",
      first_line: i + 1,
      last_line: end + 1,
      indent: begin[1],
      edited: lines.slice(i, end).some((l) => l.includes("edited by hand")),
      // The lines after the values, before the end line.
      module_text: lines.slice(i + 2, end).join("\n"),
    });
    i = end;
  }
  return blocks;
}

function fakeEditWizardsFile(
  text: string,
  operation: string,
  options: { index?: number; on?: boolean; block?: string },
): Real.WizardsFile {
  let lines = text === "" ? [] : text.replace(/\n$/, "").split("\n");
  const current = fakeSpans(lines);
  const blockLines = (sp: { begin: number; last: number }) => lines.slice(sp.begin, sp.last + 1);
  const placed = (block: string[], on: boolean) => (on ? block : [OFF_BEGIN, ...block, OFF_END]);
  const splice = (start: number, end: number, add: string[]) => {
    lines = [...lines.slice(0, start), ...add, ...lines.slice(end + 1)];
  };
  const newBlock = () => (options.block ?? "").replace(/\n$/, "").split("\n");
  const i = options.index ?? 0;
  if (operation !== "list" && operation !== "add" && !current[i]) {
    throw { message: `The Wizards file has no module ${i}.` };
  }
  let keepOn: number | null = null;
  if (operation === "add") {
    if (lines.length === 0) lines.push("// This project's Wizard modules.");
    if (lines[lines.length - 1].trim() !== "") lines.push("");
    lines.push(...newBlock());
    keepOn = current.length;
  } else if (operation === "replace") {
    splice(current[i].start, current[i].end, placed(newBlock(), current[i].on));
    if (current[i].on) keepOn = i;
  } else if (operation === "set_on") {
    if (current[i].on !== options.on) {
      splice(current[i].start, current[i].end, placed(blockLines(current[i]), !!options.on));
    }
    if (options.on) keepOn = i;
  } else if (operation === "duplicate") {
    splice(current[i].end + 1, current[i].end, ["", ...placed(blockLines(current[i]), false)]);
  } else if (operation === "delete") {
    const s = current[i].start;
    splice(s > 0 && lines[s - 1].trim() === "" ? s - 1 : s, current[i].end, []);
  }
  const nameOf = (sp: { begin: number; last: number }) =>
    blockLines(sp)
      .map((l) => /^\s*module\s+(\w+)/.exec(l)?.[1])
      .find(Boolean) ?? "";
  const turnedOff: number[] = [];
  if (keepOn !== null) {
    const now = fakeSpans(lines);
    const name = nameOf(now[keepOn]);
    for (let j = now.length - 1; j >= 0; j--) {
      if (j !== keepOn && now[j].on && nameOf(now[j]) === name) {
        splice(now[j].start, now[j].end, placed(blockLines(now[j]), false));
        turnedOff.unshift(j);
      }
    }
  }
  const modules = fakeSpans(lines).map((sp, index) => {
    const json = JSON.parse(lines[sp.begin + 1].trim().slice(2)) as {
      wizard: string;
      version: number;
      parameters: Record<string, unknown>;
    };
    const known = json.wizard === "pll";
    return {
      index,
      on: sp.on,
      module_name: nameOf(sp),
      code: {
        ...json,
        name: known ? "PLL Wizard" : "Wizard",
        first_line: sp.begin + 1,
        last_line: sp.last + 1,
        indent: "",
        edited: blockLines(sp).some((l) => l.includes("edited by hand")),
        module_text: lines.slice(sp.begin + 2, sp.last).join("\n"),
      },
      group: known ? "clocks" : "",
      values: Object.entries(json.parameters).map(([id, v]) => ({ id, label: id, text: String(v) })),
      // The engine's, from the PLL Wizard's summary parts.
      summary: known ? `${json.parameters.input_mhz} MHz → ${json.parameters.output_mhz} MHz` : "",
      ports: blockLines(sp).flatMap((l) => {
        const m = /^\s*(input|output|inout)\s+(\w+)/.exec(l);
        return m ? [{ name: m[2], direction: m[1] as Real.ModulePort["direction"], width: 1 }] : [];
      }),
    };
  });
  return {
    text: lines.length ? lines.join("\n") + "\n" : "",
    modules,
    turned_off: turnedOff.length ? turnedOff : undefined,
  };
}

/** list_nets' clock candidates for the fake design (Logix Engine's rule). */
function fakeClockCandidates(): Real.ClockCandidate[] {
  const clockLike = (n: Real.DebugNet) => /(^|[._])(clk|clock)/i.test(n.path.split(".").pop() ?? "");
  return fake.debugNets
    .filter((n) => n.width === 1)
    .map((n, i) => ({ n, i }))
    .sort(
      (a, b) =>
        Number(b.n.kind === "input") - Number(a.n.kind === "input") ||
        Number(clockLike(b.n)) - Number(clockLike(a.n)) ||
        a.i - b.i,
    )
    .map(({ n }) => ({
      net: n.path,
      clock: n.kind === "input" ? (n.path.split(".").pop() ?? n.path) : n.path,
      ...(n.clock_mhz ? { clock_mhz: n.clock_mhz } : {}),
    }));
}

/** check_debug_file's problems with a choice, for the fake design and board. */
function fakeDebugProblems(
  settings: Real.DebugSettings,
  watch: string[],
  drive: string[],
  testPoints: Real.TestPoint[],
): Real.DebugProblem[] {
  const out: Real.DebugProblem[] = [];
  const say = (p: Real.DebugProblem) => out.push(p);
  const fpga = new Set("2 3 4 6 9 10 11 12 13 14 15 16 17 18 19 20 21 23 25 26 27 28 31 32 34 35 36 37 38 39 40 41 42 43 44 45 46 47 48".split(" "));
  const portOn = (pin: string) => fake.boardPins.find((b) => b.pin === pin)?.port;
  // The clock.
  const clock = fakeClockCandidates().find((c) => c.clock === settings.clock);
  if (!settings.clock) say({ code: "clock_missing", place: "clock", message: "debug.toml names no clock." });
  else if (!clock)
    say({ code: "clock_not_in_design", place: "clock", message: `The clock ${settings.clock} isn't in the design.` });
  else if (!clock.clock_mhz && settings.clockMhz == null)
    say({ code: "clock_mhz_missing", place: "clock_mhz", message: `Give clock_mhz: ${settings.clock} isn't the board's clock.` });
  // The uplink.
  let uplink: string[] = [];
  if (settings.uart != null) {
    const u = fake.debugUarts.find((x) => x.resource === settings.uart);
    if (!u) say({ code: "uart_not_on_board", place: "uplink", message: `The board has no UART ${settings.uart}.` });
    else uplink = [u.tx ?? "", u.rx ?? ""].filter(Boolean);
  } else if (settings.tx && settings.rx) {
    for (const pin of [settings.tx, settings.rx])
      if (!fpga.has(pin))
        say({ code: "uart_pin_not_on_board", place: "uplink", pin, message: `${pin} isn't one of the FPGA's pins.` });
    uplink = [settings.tx, settings.rx];
  }
  for (const pin of uplink) {
    const port = portOn(pin);
    if (port)
      say({ code: "uart_in_use", place: "uplink", pin, port, message: `The design uses the debugger's UART pin ${pin} (${port}).` });
  }
  // The nets.
  const nets = (place: string, list: string[], can: (n: Real.DebugNet) => boolean, code: string) =>
    list.forEach((net, index) => {
      const n = fake.debugNets.find((x) => x.path === net);
      if (!n)
        say({ code: "net_not_in_design", place, index, net, message: `The net ${net} isn't in the design: choose another net, or take it out.` });
      else if (!can(n)) say({ code, place, index, net, message: n.why_not ?? `debug files can't use ${net} here.` });
    });
  nets("watch", watch, (n) => n.can_watch, "net_cannot_watch");
  nets("drive", drive, (n) => n.can_drive, "net_cannot_drive");
  // The test points.
  const seen = new Map<string, string>();
  testPoints.forEach((t, index) => {
    const at = (code: string, pin: string, message: string) =>
      say({ code, place: "test_point", index, net: t.net, pin, message });
    if (!fake.debugNets.some((x) => x.path === t.net))
      say({ code: "net_not_in_design", place: "test_point", index, net: t.net, message: `The net ${t.net} isn't in the design: choose another net, or take it out.` });
    for (const pin of t.pins) {
      if (!pin) continue;
      const port = portOn(pin);
      if (uplink.includes(pin)) at("test_point_pin_uplink", pin, `Pin ${pin} is the debugger's UART: choose another for ${t.net}.`);
      else if (port) at("test_point_pin_in_use", pin, `Pin ${pin} is the design's ${port}: choose a free pin for ${t.net}.`);
      else if (!fake.boardPins.some((b) => b.pin === pin))
        at("test_point_pin_not_on_board", pin, `Pin ${pin} isn't one of the board's pins: choose another for ${t.net}.`);
      else if (seen.get(pin) === t.net) at("test_point_pin_taken", pin, `Pin ${pin} is on two bits of ${t.net}'s test point.`);
      else if (seen.has(pin)) at("test_point_pin_taken", pin, `Pin ${pin} is in two test points: ${seen.get(pin)} and ${t.net}.`);
      seen.set(pin, seen.get(pin) ?? t.net);
    }
  });
  return out;
}
