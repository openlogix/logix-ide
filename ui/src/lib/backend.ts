// The only place the UI talks to the Rust backend. Every Tauri command the
// UI uses gets a typed wrapper here; components never call `invoke` directly.
import { Channel, invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export interface AppInfo {
  name: string;
  version: string;
  /** Platform id, e.g. "macos-arm64", or "unknown". */
  platform: string;
  /** False when the IDE doesn't support this platform yet. */
  platformSupported: boolean;
}

/** A newer Logix IDE, for the banner under the toolbar (`newer.rs`). */
export interface NewerIde {
  /** The version to get, yyyy.mm.dd: the channel's newest release. */
  version: string;
  /** This build's version. */
  current: string;
  /** The release's page, where its installers and install steps are. */
  url: string;
  /** This build's date is wrong, too far after `version` (`newer.rs`). */
  wrongDate: boolean;
}

/** What Help > Check for Updates found. */
export interface UpdatesFound {
  /** What changed, a line each, or a line saying everything is up to date;
   * empty when only a newer Logix IDE was found. */
  changes: string[];
  newer: NewerIde | null;
}

/** Error returned by backend commands (see `UserError` in Rust). */
export interface UserError {
  /** Short plain-language message for the user. */
  message: string;
  /** Full technical details, for the console. */
  details: string;
}

/** Normalizes anything a backend call rejects with into a `UserError`. */
export function toUserError(e: unknown): UserError {
  if (
    typeof e === "object" &&
    e !== null &&
    typeof (e as UserError).message === "string"
  ) {
    const { message, details } = e as Partial<UserError>;
    return { message: message!, details: details ?? message! };
  }
  const text = String(e);
  return { message: text, details: text };
}

/**
 * The error's message with its reason, for a banner the user reads without
 * opening the output: "Couldn't save the project. There's a file there…".
 * The details hold the message, then each cause after ": ".
 */
export function withReason(err: UserError): string {
  const rest = err.details.startsWith(err.message)
    ? err.details.slice(err.message.length).replace(/^:\s*/, "").trim()
    : "";
  if (!rest) return err.message;
  const reason = rest.charAt(0).toUpperCase() + rest.slice(1);
  return `${err.message} ${/[.!?]$/.test(reason) ? reason : `${reason}.`}`;
}

/** One label and value: a System Info fact or a version entry's detail. */
export interface InfoDetail {
  label: string;
  value: string;
}

/**
 * One entry of System Info's version tree: a program, a package or a
 * third-party release, with its own dependencies under it.
 */
export interface VersionEntry {
  name: string;
  version: string;
  kind: "program" | "package" | "third_party";
  /** A program's release channel, such as prod. */
  channel?: string | null;
  /** The developer setting that replaces this entry. */
  overriddenBy?: string | null;
  /** Lines under the entry in the text (what Copy gives). */
  notes: string[];
  /** Why the entry is incomplete, shown on its row. */
  problem?: string | null;
  /** The rest, shown on hover. */
  details: InfoDetail[];
  children: VersionEntry[];
}

/** A developer setting in effect: an environment variable and its value. */
export interface DeveloperSetting {
  name: string;
  value: string;
}

/** Help > System Info's report. */
export interface SystemInfo {
  /** Logix IDE's facts: the operating system, the log file. */
  facts: InfoDetail[];
  developerSettings: DeveloperSetting[];
  versions: VersionEntry;
  /** The whole report as plain text, what Copy gives. */
  text: string;
}

export type SetupStage =
  | "checking"
  | "downloadingEngine"
  | "downloadingEnginePackages"
  | "ready";

/**
 * Progress events sent while setting up Logix Engine (see
 * `SetupEvent` in Rust). `progress` is the engine's package download: the
 * current phase (e.g. "Downloading oss-cad-suite") and its percentage.
 */
export type SetupEvent =
  | { kind: "stage"; stage: SetupStage }
  | { kind: "progress"; message: string; percent: number | null }
  | { kind: "log"; line: string }
  /**
   * Developer settings are in effect (such as LOGIX_DEV_ENGINE_FOLDER or
   * LOGIX_IDE_CHANNEL): their names, Logix IDE's and then the engine's.
   */
  | { kind: "developerSettings"; names: string[] };

/** One of an FPGA's package pins (Logix Engine's get_fpga_pins). */
export interface FpgaPin {
  /** The pin's name, as board files use it, such as 35 or B2. */
  pin: string;
  /** Its function, where the FPGA tools' database gives one (Gowin and Xilinx). */
  function?: string;
}

export interface ProjectFile {
  name: string;
  text: string;
}

/** A project's files and settings as read after a change on disk (`readProjectChanges`). */
export interface ProjectChanges {
  /** Each file's text, or null when it's gone (or isn't text). */
  files: { name: string; text: string | null }[];
  /** The project file's values, when it changed. */
  settings: {
    board: string | null;
    variant: Variant;
    serialBaud: number | null;
    build: BuildSettings;
  } | null;
}

/** A project as the UI sees it. `dir` is null for a new, unsaved project. */
export interface ProjectDoc {
  dir: string | null;
  /** For an unsaved project opened from an example: the example's folder. */
  templateDir: string | null;
  /** Display name (the folder name, or "untitled"). */
  name: string;
  /** The project's source files, main.v first. */
  files: ProjectFile[];
  board: string | null;
  /** The board's variant (`[variant]` in logix-ide.toml); {} for its default. */
  variant: Variant;
  /** The Serial Monitor's speed (`[serial] baud`); null for the default, 115200. */
  serialBaud: number | null;
  /** Its build settings (Project > Project Settings…). */
  build: BuildSettings;
}

/** A clock's target; a value left out (null) is Logix Engine's. */
export interface ClockTarget {
  mhz: number | null;
  /** In percent. */
  margin: number | null;
}

/** The project's build settings, in logix-ide.toml's `[clocks]`, `[build]` and `[macros]`. */
export interface BuildSettings {
  /** Fail the build when a clock is too slow. */
  checkClocks: boolean;
  /** By the clock's name in the build report. */
  clocks: Record<string, ClockTarget>;
  /** Multiply with DSP blocks; null for the FPGA's default. */
  dsp: boolean | null;
  /** Fail the build on any warning. */
  warningsAsErrors: boolean;
  /** Print all that synthesis, and place and route, say. */
  verboseSynthesis: boolean;
  verbosePnr: boolean;
  /** Upload whole Xilinx bitstreams instead of compressed ones: a temporary
   * fallback that people write in logix-ide.toml by hand, not in Project Settings. */
  disableXilinxCompression: boolean;
  /** Spaces per level, in Auto Format and the editor; null for 2. */
  indentation: number | null;
  /** Auto Format's line length and the editor's vertical line; null for 80. */
  lineLength: number | null;
  macros: { name: string; value: string }[];
  /** The first value in the file that isn't right (after an edit by hand). */
  problem: string | null;
}

/**
 * A board's variant: values of its dimensions by dimension id, e.g.
 * `{ memory: "ram" }`. The engine uses the first configuration with these
 * values; {} means the board's first (default) configuration.
 */
export type Variant = Record<string, string>;

/** One kind of choice a board offers for programming it, e.g. "Memory". */
export interface Dimension {
  id: string;
  label: string;
  values: { id: string; label: string; help?: string }[];
}

/** One combination of dimension values that exists for a board. */
export interface Configuration {
  /** The value of every dimension. */
  when: Variant;
  /** The engine's label for people, e.g. "USB · Flash". */
  label: string;
  /** Whether programming this way was tried on hardware. */
  tested: boolean;
  /** Warnings for users, e.g. to hold a button while plugging the board in. */
  userNotes?: string;
  /**
   * The program the engine runs to program the board this way, such as
   * `dfu-util`, and its arguments, with the `${...}` placeholders the
   * engine fills in at Upload (optional only so tests can leave them out).
   */
  programmer?: string;
  args?: string;
}

/**
 * The project's own boards as Logix Engine reads them from its
 * boards folder (the file on disk), or the problems it found there:
 * its message, and a diagnostic for each problem at line and column, the
 * file named as the user knows it (its full path in a saved project,
 * `boards folder` in one never saved).
 */
export interface ProjectBoards {
  boards: Board[];
  problem: { message: string; diagnostics: Diagnostic[] } | null;
}

/**
 * Two boards compared by Logix Engine's `compare_boards`: facts only (the
 * IDE words them, `boardChangeNote`).
 */
export interface BoardComparison {
  /** Whether a build for one board is valid for the other. */
  sameBuild: boolean;
  /**
   * Every aspect, in the engine's order: board, family, fpga, size,
   * constraint_format, pins, clock (MHz lists), leds (counts); later
   * engines may add more, and older ones lack clock and leds.
   */
  aspects: {
    aspect: string;
    same: "yes" | "no" | "unknown";
    /** The two values, when known: any JSON type, by aspect. */
    from?: unknown;
    to?: unknown;
    /** For people, e.g. "FPGA: ICE40HX4K-TQ144 → ICE40UP5K-SG48.". */
    text: string;
  }[];
}

export type SaveChoice = "save" | "discard" | "cancel";

/** An FPGA family and its FPGAs, from Logix Engine's catalog. */
export interface FpgaFamily {
  /** e.g. "gw1n", as `Board.family` names it. */
  id: string;
  /** e.g. "Gowin GW1N". */
  label: string;
  /** Its pin files' extension, e.g. "cst" (null if unknown). */
  pinExtension: string | null;
  /** What starts a comment line in its pin files, e.g. "//" (null if unknown). */
  pinComment: string | null;
  fpgas: Fpga[];
}

export interface Board {
  /** Board id, e.g. "alhambra-ii". */
  id: string;
  /** e.g. "Alhambra II (Lattice, iCE40)". */
  description: string;
  /** FPGA family, e.g. "ice40", "ecp5", "gw1n", "artix7" ("" if unknown). */
  family: string;
  /** The family's name for people, from Logix Engine, e.g. "Lattice iCE40". */
  familyLabel: string;
  /** The family's place in Logix Engine's order, for the board list. */
  familyOrder: number;
  /** The extension of the board's pin files, from Logix Engine, e.g. "pcf" (null if unknown). */
  pinExtension: string | null;
  /** What starts a comment line in those pin files, from Logix Engine: "#", or "//" for Gowin's .cst (null if unknown). */
  pinComment: string | null;
  /** How the board is programmed: Connection and Memory, for every board. */
  dimensions: Dimension[];
  /** The combinations that exist; the first is the default. */
  configurations: Configuration[];
  /** One of the project's own boards (boards folder), not a catalog board. */
  custom: boolean;
  /** The board's FPGA, from Logix Engine's catalog (null if it doesn't say). */
  fpga: Fpga | null;
  /**
   * What the board wires to FPGA pins, by port name, as Logix Engine gives
   * it: each with its `type` (clock, leds, uart…) and that type's fields,
   * and the engine's words for people: `type_label`, `pins_text` and
   * `notes_text`.
   */
  resources?: Record<string, Record<string, unknown>>;
  /** What every design for the board must do (drives and setups), as the engine gives it, each with its `text` for people. */
  requires?: Record<string, unknown>[];
  /** The board's own hints for AI agents, and people, writing designs for it (its resources have their own `ai_hints`). */
  aiHints?: string[];
}

/** A board's FPGA. */
export interface Fpga {
  /** The catalog's FPGA ID, e.g. "ice40hx4k-tq144-8k": boards with the same ID have the same FPGA (every board's FPGA is a catalog FPGA). */
  id: string;
  /** The vendor's part number, e.g. "ICE40HX4K-TQ144". */
  partNumber: string;
  /** The device size, e.g. "8k". */
  size: string;
  /** The FPGA for people, by Logix Engine, e.g. "Lattice iCE40 ICE40HX4K-TQ144 (8k)". */
  label: string;
  /** Whether builds multiply with its DSP blocks by default; null when the tools can't use any on it. */
  dspDefault?: boolean | null;
  /** Whether builds compress its bitstream, so the project can turn that off. */
  compressed?: boolean;
}

/**
 * Which files are Verilog sources, includes and pin files, with each pin
 * file format's line comment: Logix Engine's (`hdl_extensions`, the
 * families' `constraint_extension` and `constraint_comment`), or the
 * backend's built-in copy until the engine has answered.
 */
export interface FileFormats {
  source: string[];
  include: string[];
  pins: { extension: string; comment: string }[];
}

export interface Example {
  board: string;
  name: string;
  /** What it does, in one line. */
  summary: string;
  /** More about it, a line each (empty when none), e.g. "Not yet tried on the board." */
  notes: string[];
}

/** "report" is Board Utilization: a build without lint, then the report. */
/** "debug" is Debug: a debug build (the project's debug.toml), Upload, then the debug panel. */
export type Task = "build" | "upload" | "test" | "simulate" | "diagram" | "report" | "debug";

/** What the net picker needs from the project's debug.toml (`debug_config`). */
/**
 * The Debugger window's layout: its rows' names in order (an entry's name, else its net), read rate and chart span,
 * and (panels since 2026-11-28) each row's format and color by name, absent when the panel gives none.
 */
export interface DebugLayout {
  watch: string[];
  drive: string[];
  refreshMs: number | null;
  windowS: number | null;
  formats?: Record<string, string> | null;
  colors?: Record<string, string> | null;
}

/**
 * The Debugger settings of debug.toml, as the net picker edits them: the
 * debugger's clock and its uplink (Logix Engine's `docs/debugger.md`).
 */
export interface DebugSettings {
  /** The clock net: a port of the top module by its name, or an internal net by its path ("main.pll_clk"); empty when unset. */
  clock: string;
  /** The clock's frequency in MHz: needed for an internal clock; null takes the board's clock pin's. */
  clockMhz: number | null;
  /** The uplink on a board UART resource, by its name ("uart"); null when it's on pins. */
  uart: string | null;
  /** The uplink on pins: the FPGA's TX and RX pins, by the board's pin names; null on a resource. */
  tx: string | null;
  rx: string | null;
  /** The uplink's baud rate; null for the engine's default (115200). */
  baud: number | null;
}

export interface DebugConfig extends DebugSettings {
  /** Whether the project has a debug.toml. */
  exists: boolean;
  /** The watched and driven nets, by path (entries with one net). */
  watch: string[];
  drive: string[];
  /** The test points: nets wired to free pins, each with its pins, most significant bit first (entries with one net). */
  testPoints: TestPoint[];
  /** Whether any net is chosen at all (a net list included). */
  hasNets: boolean;
  /** Why the file isn't valid TOML, or null: then nothing else of it is read, and Debug writes a new one. */
  error: string | null;
  /** The entries with a list of nets (a bus), which the net picker shows only when one of their nets is gone. */
  netLists: NetList[];
  /** What the file has that Logix Engine would refuse, each said for people: Debug leaves it out when it writes the file. */
  unusable: string[];
}

/** A debug.toml entry with a list of nets, in its section. */
export interface NetList {
  /** `watch`, `drive` or `test_point`. */
  section: string;
  nets: string[];
}

/** A debug.toml test point: a net wired to board pins in a debug build, for an oscilloscope or a logic analyzer. */
export interface TestPoint {
  net: string;
  /** Its pins, most significant bit first: one per bit. */
  pins: string[];
}

/** One of the FPGA's pins, from Logix Engine's list_nets (`board_pins`): header and PMOD pins first, then those no board resource names, then the others. */
export interface BoardPin {
  /** The FPGA pin. */
  pin: string;
  /** The header or PMOD it's on, and its position there. */
  header?: string;
  position?: string;
  /** Every board resource on it, such as "pmod1[2]" or "uart.tx". */
  on: string[];
  io_standard?: string;
  /** The design's port already on it, in the pin file. */
  port?: string;
  /** The pin's function, where the FPGA tools' database gives one. */
  function?: string;
}

/**
 * list_nets' answer: the design's nets and the board's pins, with what the
 * debugger's settings offer (Logix Engine decides them: Engine first).
 */
export interface DebugNets {
  nets: DebugNet[];
  board_pins: BoardPin[];
  /** The nets the debugger's clock can be, the most likely first (the default), each by the name debug.toml gives it. */
  clock_candidates: ClockCandidate[];
  /** The board's UARTs the debugger's uplink can use, with their FPGA pins. */
  uarts: DebugUart[];
  /** The uplink's baud rate when debug.toml gives none. */
  default_baud: number;
  /** The baud rates to offer, slowest first. */
  suggested_bauds: number[];
}

/** A net the debugger's clock can be (list_nets' `clock_candidates`). */
export interface ClockCandidate {
  /** Its path, such as "main.clk". */
  net: string;
  /** Its name in debug.toml's `clock`: a port's name, or an internal net's path. */
  clock: string;
  /** The board clock's frequency, when it's the board's clock. */
  clock_mhz?: number;
}

/** A board UART resource for the debugger's uplink (list_nets' `uarts`). */
export interface DebugUart {
  resource: string;
  tx?: string;
  rx?: string;
}

/**
 * A problem with the debug file against the design (Logix Engine's
 * check_debug_file): `place` is "file", "clock", "clock_mhz", "uplink",
 * "watch", "drive" or "test_point", with the entry's `index` there, and
 * the net, pin and design port it's about where it has one.
 */
export interface DebugProblem {
  code: string;
  place: string;
  index?: number | null;
  net?: string | null;
  pin?: string | null;
  port?: string | null;
  message: string;
}

/** A net of the design, from Logix Engine's list_nets. */
export interface DebugNet {
  /** Its path from the top module, such as "main.count". */
  path: string;
  /** Its width in bits. */
  width: number;
  /** "input", "output" or "inout" for a port of main; "internal" otherwise. */
  kind: string;
  /** Whether the debug file may watch it, and drive it. */
  can_watch: boolean;
  can_drive: boolean;
  /** Why it can't be watched or driven, when either is false. */
  why_not?: string;
  /** A 1-bit port's pin in the project's pin file, when it has one. */
  pin?: string;
  /** The board clock's frequency on that pin, when it's the board's clock. */
  clock_mhz?: number;
  /** Its name in debug.toml's `clock`, when it can be the debugger's clock. */
  clock_name?: string;
}

/** A design port on the debugger's UART pins (Logix Engine's choose_debug_uart). */
export interface UartPort {
  port: string;
  /** Its pin, and "TX" or "RX": the debugger's line on that pin. */
  pin: string | null;
  role: string | null;
}

export interface Diagnostic {
  severity: "error" | "warning";
  /** Project file name, if the message points into one. */
  file: string | null;
  /** 1-based line and column, if known. */
  line: number | null;
  column: number | null;
  message: string;
}

export interface TestbenchResult {
  name: string;
  passed: boolean;
}

/** Resource usage and clocks after a successful build. */
export interface BuildReport {
  /**
   * Every resource, from Logix Engine's `resources`, sorted by name: the
   * toolchain's name (e.g. "ICESTORM_LC"), a short description (null when
   * the engine has none), used, available and the share in percent (null
   * when nextpnr's numbers aren't valid).
   */
  resources: {
    name: string;
    description: string | null;
    used: number;
    available: number;
    percent: number | null;
    /** The engine's share for people, e.g. "1%" (null when percent is). */
    displayPercent: string | null;
  }[];
  /** Each clock, from the engine's `clocks_summary`. */
  clocks: {
    name: string;
    net: string;
    /** The speed it can run at. */
    maxMhz: number;
    /** The speed the engine knows it has, and from where. */
    knownMhz: number | null;
    knownFrom: string | null;
    /** The project's target, else the known speed. */
    targetMhz: number | null;
    marginPercent: number;
    /** The target with the margin. */
    requiredMhz: number | null;
    /** With the clock check on. */
    result: "ok" | "too_slow" | "speed_required" | null;
  }[];
  /** "skipped": asked for in a debug build, which is never checked. */
  clockCheck: "off" | "passed" | "failed" | "skipped";
  /** Clocks the project has targets for that aren't in the design. */
  unusedClocks: string[];
  /**
   * The engine's report for people (`report_lines`): `level` marks what
   * people should notice, such as a clock too slow for its target.
   */
  lines: { text: string; level: "error" | "warning" | "info" }[];
  /** The engine's one-line report (`report_summary`), for the status bar. */
  summaryLine: string;
}

export interface TaskOutcome {
  ok: boolean;
  diagnostics: Diagnostic[];
  /** For "test": each testbench that ran, in order. */
  testbenches: TestbenchResult[];
  /** For a successful "build" or "upload", and a build that only failed its clock check. */
  report: BuildReport | null;
  /** Stopped by the user. */
  cancelled: boolean;
  seconds: number;
  /**
   * Logix Engine's suggested action when it failed, e.g. "connect_board",
   * or "select_device" when Upload found several devices that fit the
   * board (in `devices`).
   */
  action: string | null;
  /** For Upload's "select_device": the devices that fit, best first. */
  devices: UsbDevice[];
  /**
   * For Upload's "install_drivers": the device that needs the WinUSB driver
   * (Windows) or a udev rule (Linux) first, for the user to agree; also
   * for "confirm_same_ids", when Logix Engine refused because other
   * connected devices have the same USB IDs (its question in `sameIds`).
   */
  driverDevice: DriverDevice | null;
  sameIds: Consent | null;
  /**
   * For Debug's "choose_debug_uart": the design's ports on the debugger's
   * UART pins, which it can't share. Absent otherwise.
   */
  uartPorts?: UartPort[];
  /**
   * The files Logix Engine read and checked (its `checked_files`): their
   * earlier problems are replaced with these; the others' stay. Empty when
   * no tool ran.
   */
  checkedFiles: string[];
  /**
   * For a successful "debug": Logix Engine's debug session, open until
   * Stop, Upload, another Debug or the Debugger window closes. The
   * backend shows its panel in the Debugger window.
   */
  debugSession?: string | null;
}

/** For Upload (Windows and Linux): install the board's driver or udev rule first, which the user agreed to. */
export interface UploadDriver {
  install: boolean;
  /** Also while other devices with the same USB IDs are connected. */
  allowSameIds: boolean;
}
export const NO_DRIVER: UploadDriver = { install: false, allowSameIds: false };

/** A device that needs a driver before Upload can program it. */
export interface DriverDevice {
  /** Logix Engine's device id, for Upload with `installDriver`. */
  id: string;
  /** The engine's name for people. */
  label: string;
  /** Logix Engine's name for it in a sentence, such as "the Alhambra II". */
  who: string;
  /** Logix Engine's `driver` for it, with its texts and the question to ask. */
  driver: Driver;
}

/**
 * What a device needs for its board's programmer (Logix Engine's `driver`).
 * On Windows, for a board whose programmer needs one: the driver it needs
 * (`needed` "winusb") on which USB interface, the one Windows has on it,
 * and whether the programmer can use it. On Linux, for every board: a udev
 * rule (`needed` "udev-rule", no interface), Logix Engine's rule file when
 * there's one (`current`), and whether the board can be opened (`ready`).
 */
export interface Driver {
  needed: string;
  interface: number | null;
  current: string | null;
  ready: boolean;
  /**
   * Logix Engine's texts for people, the same in every frontend and naming
   * none (moved from Logix IDE, 2026-11-18): what it needs ("a udev rule",
   * "the WinUSB driver"), its state, and a short tag while not ready.
   */
  label: string;
  state: string;
  tag: string | null;
  /** Whether Install/Add and Remove apply, by the engine. */
  canAdd: boolean;
  canRemove: boolean;
  /** The engine's questions before each. */
  add: Consent | null;
  remove: Consent | null;
}

/**
 * One of Logix Engine's questions before a driver or udev rule change, with
 * its status line while it runs (`busy`) and the line when the user
 * declines (`cancelled`).
 */
export interface Consent {
  title: string;
  lead: string;
  steps: string[];
  note: string | null;
  /** The agreeing button's label, such as "Install Driver". */
  confirm: string;
  busy: string;
  cancelled: string;
}

/** What Install Driver did (Tools > Connected Devices). */
export interface DriverInstalled {
  /** False when the driver was ready already. */
  installed: boolean;
  /** What was done, for people (Logix Engine's `summary`, a sentence each). */
  summary: string[];
  /**
   * Set when Logix Engine refused because other connected devices have the
   * same USB IDs: its question, naming them.
   */
  sameIds: Consent | null;
}

/** Streamed while a task runs: console lines, and the current phase. */
/** A place in a project file, as Logix Engine gives it for an output line. */
export interface Location {
  file: string;
  line: number;
  column?: number;
}

export type TaskEvent =
  | {
      kind: "line";
      line: string;
      /** The program that printed it; absent for the IDE's and engine's own lines. */
      tool?: string;
      /** The tool prints over it: replace it with that tool's next line. */
      redraw?: boolean;
      /** The place in a project file the line names, by Logix Engine, for a link. */
      location?: Location;
    }
  | { kind: "progress"; message: string; percent: number | null }
  /**
   * What the task does now, when it isn't what its name says (Upload
   * installing the board's driver first); null: back to the task's own text.
   */
  | { kind: "status"; text: string | null };

/** The result of Auto Format. */
export interface FormatResult {
  ok: boolean;
  /** The formatted text, if formatting succeeded. */
  text: string | null;
  diagnostics: Diagnostic[];
  /** The files Logix Engine checked: the file. */
  checkedFiles: string[];
}

export interface UsbDevice {
  /** Logix Engine's device id, for Upload. Opaque and short-lived. */
  id: string;
  /** The engine's name for people, e.g. "Alhambra II v1.0A (AlhambraBits, 0403:6010)". */
  label: string;
  /** USB vendor and product ids, as 4 hex digits. */
  vid: string;
  pid: string;
  manufacturer: string;
  product: string;
  serialNumber: string;
  /** Its USB release (bcdDevice, four hex digits, such as "0100"); empty when it reports none. */
  release: string;
  /** The boards it may be, strongest first, each with its match level. */
  boards: { board: string; level: MatchLevel }[];
  /** The boards it most likely is, by the engine (none when only weak matches). */
  likelyBoards: string[];
  /**
   * The other boards worth naming after those, by the engine (with a
   * strong match, only the selected board when the device may be it).
   */
  otherBoards: string[];
  /** Its place in one list with the unreachable devices, 0 first, by the engine. */
  rank: number;
  /** For Upload's candidates: how well it matches the build's board. */
  buildMatch: MatchLevel | null;
  /** Logix Engine's name for it in a sentence, such as "the Alhambra II". */
  who: string;
  /** On Windows and Linux, the driver or udev rule its board needs and has; null elsewhere. */
  driver: Driver | null;
  /** Its serial ports, each with its USB interface when known, and what it's for, by the engine. */
  serialPorts: { port: string; interface: number | null; role: "uart" | "programmer" | null; description: string }[];
  /** Its board's UART port, by the engine; null when it can't tell. */
  serialPort: string | null;
}

/** A serial port the Serial Monitor can open. */
export interface SerialChoice {
  /** The device it's on (Logix Engine's id); null for a port the engine tied to no device (`other`). */
  device: string | null;
  /** The device for people, such as "the Alhambra II". */
  who: string;
  /** The device's full name, such as "Alhambra II v1.0A (AlhambraBits, 0403:6010)". */
  label: string;
  /** Such as COM5, /dev/cu.usbserial-A10 or /dev/ttyUSB1. */
  port: string;
  interface: number | null;
  /** Its device's USB IDs and serial number, "vid:pid:serial" (the serial
   * number empty without one): what a chosen port is known by, since the
   * computer may give its name to another device. */
  usb: string;
  /** The selected board's UART, by the engine: the port to open by itself. */
  boardUart: boolean;
  /** What it's for, by the engine: the board's UART, its programmer's interface, or not known. */
  role: "uart" | "programmer" | null;
  /** The engine's phrase for people, such as "The Alhambra II's programming port". */
  description: string;
  /** A USB serial port Logix Engine tied to no device, such as one of two lookalike adapters: listed under "Other serial ports". */
  other: boolean;
}

/** What the Serial Monitor's read loop sends. */
export type SerialEvent =
  /** `text`: what arrived, as UTF-8; `hex`: the same, exactly, two hex digits a byte. */
  | { kind: "read"; text: string; hex: string; events: string[]; open: boolean; port: string }
  | { kind: "ended"; message: string };

/**
 * Logix Engine's match level: what a match means for the user, never its
 * cause (the engine's criteria are internal and change without notice).
 * "strong": very likely this board; "possible": a few other boards look the
 * same; "weak": many boards fit. Only show and compare levels.
 */
export type MatchLevel = "strong" | "possible" | "weak";

/** A device that may be a board but can't be opened yet. */
export interface UnreachableDevice {
  /** Logix Engine's device id, for Install Driver (not for Upload). */
  id: string;
  /** The engine's name for people, e.g. "USB device (0403:6014)". */
  label: string;
  vid: string;
  pid: string;
  /** The suggested fix, e.g. "fix_device_permissions". */
  action: string;
  /** Logix Engine's name for it in a sentence. */
  who: string;
  /** What to do, for people, by Logix Engine. */
  fix: string;
  /** What it may be and what to do, for people, by Logix Engine, ending with `fix`. */
  note: string;
  /** Its place in one list with the other devices, 0 first, by the engine. */
  rank: number;
  /** On Windows, the driver its board needs and has. */
  driver: Driver | null;
  /** The boards whose USB IDs it has (all weak: its names can't be read yet). */
  boards: { board: string; level: MatchLevel }[];
}

/** Connected devices, from Logix Engine. */
export interface Devices {
  usb: UsbDevice[];
  /** Devices that need a driver or permissions before they can be used. */
  unreachable: UnreachableDevice[];
}

/** A connected USB device that fits catalog boards. */
export interface ConnectedDevice {
  /** The engine's device id: unique among the connected devices. */
  id: string;
  /** Its name for people, e.g. "Digilent USB Device". */
  name: string;
  /** Its serial number, "" when it has none. */
  serial: string;
  /** The boards it may be (one device is one board), name matches first. */
  boards: ConnectedBoard[];
}

/** A board that a connected USB device may be. */
export interface ConnectedBoard {
  board: string;
  /** The engine's level for this board; weak ones aren't listed by name. */
  level: MatchLevel;
  /** The configurations whose USB filter matched ({} for most boards). */
  variants: Variant[];
}

export type Theme = "system" | "light" | "dark";

/** User preferences (File > Settings), defaults filled in. */
export interface Preferences {
  /** Where new projects go (Arduino's "sketchbook location"). */
  projectsDir: string;
  editorFontSize: number;
  /** Interface scale in percent; null for automatic. */
  uiScale: number | null;
  theme: Theme;
  /** Whether Verify runs lint for warnings. */
  lintOnVerify: boolean;
  /** Whether the editor checks the code while typing (Verible). */
  liveChecking: boolean;
  /** Whether hovering over a name shows info (when liveChecking). */
  hoverInfo: boolean;
  /** When the hidden output comes back by itself. */
  showOutput: ShowOutput;
  /** Whether a saved project's changes are saved by themselves. */
  autoSave: boolean;
}

/**
 * When the hidden output comes back by itself: when a command starts (and
 * on errors), only when one fails, or never (only by hand).
 */
export type ShowOutput = "onCommand" | "onError" | "never";

export interface ExampleList {
  examples: Example[];
  /** Examples left out because Logix IDE doesn't support them yet. */
  hidden: number;
}

/** One use of a name; the line and column start at 1, in characters. */
export interface NameUse {
  file: string;
  line: number;
  column: number;
}

/** Where a name is declared (`findDefinition`). */
export interface Definition extends NameUse {
  /** The declaration as the code has it, such as "reg [3:0] count = 4'd0". */
  declaration: string | null;
  /** Its comment, after it or right above it. */
  comment: string | null;
}

/** A name and every place it's used (`findNameUses`). */
export interface NameUses {
  name: string;
  /** The module it's in; null for a module's own name. */
  module: string | null;
  uses: NameUse[];
  /** How many comments mention it: a rename leaves them. */
  comments: number;
  /** Why the new name can't be used, for people. */
  problem: string | null;
  /** With a new name: Project Settings' clocks after the rename, in the order asked. */
  nets: string[];
}

// The pin file's form (PinForm.svelte): what Logix Engine's list_ports,
// get_board_pins and edit_constraint_file give, as they give it.

/** A port of the design's top module. */
export interface DesignPort {
  name: string;
  direction: "input" | "output" | "inout";
  /** Such as "[7:0]"; none for one bit. */
  range?: string;
  /** Its bits as the pin file names them, by index. */
  bits: string[];
  /** It clocks the design. */
  clock: boolean;
}

export type PinSetting =
  | "io_standard"
  | "pull"
  | "drive_ma"
  | "clock_mhz"
  | "global_clock"
  | "bank_voltage";

/** One place of a connector: a pin, or what it's wired to (GND). */
export interface PinCell {
  text: string;
  pin?: string;
}

/** Pins that belong together, such as the LEDs or a PMOD. */
export interface PinGroup {
  title: string;
  layout: "list" | "grid" | "flow";
  pins: { pin: string; text: string }[];
  /** A connector's rows; null for a gap. */
  grid?: (PinCell | null)[][];
  /** What to do before using it. */
  note?: string;
}

/** One of the FPGA's pins, as the board uses it. */
export interface PinInfo {
  pin: string;
  /** What it's wired to, the main one first. */
  places: string[];
  io_standard?: string;
  clock_mhz?: number;
  warning?: string;
  clock_pin?: boolean;
}

export interface PinChoice {
  value: string;
  text: string;
}

/** A setting with a few values, such as the slew rate. The form shows what
 *  the engine lists, so a new one needs no change here. */
export interface PinOption {
  name: string;
  text: string;
  /** What it does, in a sentence. */
  about: string;
  values: PinChoice[];
  default?: string;
}

/** The board's pins and what its pin file can say about a port. */
export interface BoardPins {
  groups: PinGroup[];
  pins: PinInfo[];
  settings: {
    settings: PinSetting[];
    io_standards: (PinChoice & { plain: boolean; only?: "input" | "output"; drive_ma: number[] })[];
    pulls: PinChoice[];
    default_pull?: string;
    default_drive_ma?: number;
    global_clocks: PinChoice[];
    bank_voltages: PinChoice[];
    /** A port's other settings, and the whole design's. Engines before
     *  2026-12-27 have none. */
    options?: PinOption[];
    file_options?: PinOption[];
  };
}

/** A port, or a bus's bit, as the pin file has it. */
export interface PinEntry {
  port: string;
  in_design?: boolean;
  line: number;
  pin?: string;
  io_standard?: string;
  pull?: string;
  drive_ma?: number;
  clock_mhz?: number;
  global_clock?: string;
  bank_voltage?: string;
  /** Its other settings, by name. */
  options?: Record<string, string>;
  /** Its settings in words, such as "3.3 V, pull-up". */
  settings_text: string;
  /** The settings to offer for it. */
  offers: (PinSetting | string)[];
  /** What the file says about it that the form doesn't show, as written. */
  unread?: string[];
  problems?: { level: "error" | "warning" | "info"; text: string }[];
}

/** The pin file's text and what it says. */
export interface PinFile {
  text: string;
  changed: boolean;
  entries: PinEntry[];
  /** The design's bits without a pin. */
  missing: string[];
  /** The whole design's settings, by name. */
  file_options?: Record<string, string>;
  /** The lines the form doesn't edit. */
  other_lines: { line: number; text: string }[];
}

/** The edits that set or take out a value. */
export type PinValueOp = "set_io_standard" | "set_pull" | "set_global_clock" | "set_bank_voltage";

/** One edit of the pin file (edit_constraint_file's operations). */
export type PinOperation =
  | { op: "set_pin"; port: string; pin?: string }
  | {
      op: PinValueOp;
      port: string;
      value?: string;
    }
  | { op: "set_option"; port: string; name: string; value?: string }
  | { op: "set_file_option"; name: string; value?: string }
  | { op: "set_drive"; port: string; ma?: number }
  | { op: "set_clock"; port: string; mhz?: number };

/** What the menu items can act on now (`MenuState` in `menu.rs`). */
export interface MenuState {
  /** A project is open (not the start screen). */
  project: boolean;
  /** The open tab can be formatted (Auto Format): Verilog. */
  formattable: boolean;
  /** The open tab has line comments (Verilog or a pin file): Comment/Uncomment. */
  comment: boolean;
  /** Go to Definition can answer (a Verilog tab). */
  definition: boolean;
  /** There's an earlier place in the code (Go Back). */
  back: boolean;
  /** Go Back was used, and there's a place to return to (Go Forward). */
  forward: boolean;
  /** The open tab has names Rename can change (Verilog, but the Wizards file, or a pin file). */
  rename: boolean;
  /** The project has testbenches (Run Tests). */
  testbenches: boolean;
  /** There's a testbench to simulate (Simulate). */
  simulate: boolean;
  /** The open tab is a testbench (Run Test, Simulate Test). */
  testbenchOpen: boolean;
  /** The open tab is a design file that declares a module (Show Module Diagram). */
  moduleOpen: boolean;
  /** One Tools submenu per dimension of the board's variants. */
  variantMenus: VariantMenu[];
  /** Project > Add Wizard Module: one submenu per group of the board's Wizards. */
  wizardMenus: WizardMenu[];
}

/** A Project > Add Wizard Module submenu; its items send "wizard:<id>". */
export interface WizardMenu {
  label: string;
  items: { id: string; label: string; enabled: boolean }[];
}

/** A group of Wizards (Logix Engine's get_wizards), such as Clocks. */
export interface WizardGroup {
  id: string;
  name: string;
  description: string;
}

/** One of a Wizard's parameters: a field of its dialog. */
export interface WizardParameter {
  id: string;
  label: string;
  type: "number" | "net" | "choice" | "text" | "boolean";
  default: unknown;
  unit?: string;
  help?: string;
  min?: number;
  max?: number;
  choices?: { value: string; label: string; help?: string }[];
  /**
   * The group of fields it's in, by its name for people (such as
   * "Handshake"): the dialog shows it above the group's first field. A
   * group's fields come one after the other, after those with none.
   */
  group?: string;
  /**
   * When it's in the form: each key names a choice parameter before it,
   * with the values it's shown for. Hidden otherwise, and its value isn't
   * sent (the engine would ignore it).
   */
  shown_when?: Record<string, string[]>;
  /**
   * A number's mode (a choice of fixed, optional or required, such as the
   * FIFO's Width as a module parameter): the ID of the number right after
   * it. The dialog shows it as a menu in that number's row.
   */
  mode_for?: string;
  /**
   * A number's unit by other values (such as a count in bytes when another
   * value makes each item 8 bits): the first entry whose values all hold
   * gives the unit, otherwise unit does. A hidden or empty field holds for
   * none.
   */
  unit_when?: { when: Record<string, (string | number)[]>; unit: string }[];
  /**
   * A number that must be a power of 2, such as a FIFO's depth: the
   * dialog's arrows go to the next power of 2, stopping at min and max.
   */
  power_of_2?: boolean;
  /**
   * A number's usual values, offered in a menu next to its field (any
   * value can still be typed), such as a UART's baud rates or the board's
   * clocks, each with what to show next to it (such as "1 MHz" or "clk").
   */
  suggestions?: { value: number; label?: string }[];
  /**
   * False for a number whose steps of 1 mean nothing (a frequency, a
   * time): no arrows, and Up and Down don't change it. True when left out.
   */
  arrows?: boolean;
}

/** One Wizard for the board, available or not (with the reason). */
export interface WizardInfo {
  id: string;
  name: string;
  description: string;
  group: string;
  /** Goes up when a parameter is renamed or changes meaning. */
  version: number;
  available: boolean;
  reason?: string;
  parameters: WizardParameter[];
}

/**
 * A Wizard's code in a text (Logix Engine's find_wizard_code fields, as
 * edit_wizards_file and update_wizard_code give them): its lines and the
 * values it was made with.
 */
export interface WizardCode {
  wizard: string;
  name: string;
  version: number;
  parameters: Record<string, unknown>;
  /** Its begin and end marker lines, counted from 1. */
  first_line: number;
  last_line: number;
  /** The begin line's indentation, for the lines that replace it. */
  indent: string;
  /** Its code was changed by hand since the Wizard wrote it. */
  edited: boolean;
  /** Why it can't be opened (broken markers or values). */
  problem?: string;
  /** Its code without its marks and values. */
  module_text: string;
}

export interface WizardList {
  groups: WizardGroup[];
  wizards: WizardInfo[];
}

/** run_wizard's answer: the text, and for a module its file and instantiation. */
export interface WizardOutput {
  text: string;
  file?: string;
  instantiation?: string;
  /** The values it gives the module's parameters: examples for those without a default. */
  instantiation_parameters?: Record<string, string>;
  results: { id: string; label: string; value: unknown; unit?: string; emphasize?: boolean }[];
  /** Other values for a parameter to pick from, such as exact frequencies near one the PLL can't make. */
  better_values?: { parameter: string; label: string; values: unknown[]; unit?: string }[];
  /**
   * How the module's signals follow each other: a row per signal, a value
   * per clock cycle ("0", "1", a mark such as "#1", or "" where it doesn't
   * matter), as many in each row. Only from Wizards that give it.
   */
  timing?: { group?: string; signal: string; values: string[] }[];
  warnings: string[];
  /**
   * The module name the Wizard suggests for these values, such as
   * clock_divider_1khz (the plain name for a generic module).
   */
  module_name?: string;
  /** The code without its marks and values, which the dialog shows. */
  module_text: string;
  /** The module's ports, for the dialog's symbol. */
  ports: ModulePort[];
}

/** One port of a Wizard's module, as Logix Engine reads it from the code. */
export interface ModulePort {
  name: string;
  direction: "input" | "output" | "inout";
  /** In bits; 0 when its range isn't plain numbers. */
  width: number;
  /** Its range as written, such as "[7:0]"; none for one bit. */
  range?: string;
  /** The comment after it. */
  comment?: string;
  /** The group of ports it's in, such as "SD card"; none before the first. */
  group?: string;
}

/** The name of a project's Wizards file: every Wizard module, as marked blocks. */
export const WIZARDS_FILE = "wizards.sv";

/** One module of the Wizards file (Logix Engine's edit_wizards_file). */
export interface WizardModule {
  /** Its place in the file, from 0; every edit can change it. */
  index: number;
  /** False when it's off: kept in the file, not built. */
  on: boolean;
  module_name: string;
  code: WizardCode;
  /** Its Wizard's group; empty when the Wizard isn't known. */
  group: string;
  /** Its values, for people. */
  values: { id: string; label: string; text: string }[];
  summary: string;
  ports: ModulePort[];
}

/** The Wizards file after an edit: its new text and modules. */
export interface WizardsFile {
  text: string;
  modules: WizardModule[];
  /** Modules turned off because another of their name was turned on. */
  turned_off?: number[];
}

/** One Wizard block of a text, made again with its Wizard now (Logix Engine's update_wizard_code). */
export interface BlockUpdate {
  /** Its place among the text's Wizard blocks, from 0. */
  index: number;
  code: WizardCode;
  current_version?: number;
  parameters?: Record<string, unknown>;
  /** True when its Wizard now makes other code from its values. */
  outdated: boolean;
  /** True when the answer's text has it made again. */
  updated: boolean;
  warnings?: string[];
  /** Why it can't be made again. */
  problem?: string;
}

/** update_wizard_code's answer: the text (the chosen blocks made again) and every block. */
export interface WizardCodeUpdate {
  text: string;
  blocks: BlockUpdate[];
}

/** A Tools submenu for one dimension; its items send "variant:<dim>:<value>". */
export interface VariantMenu {
  id: string;
  label: string;
  values: { id: string; label: string; checked: boolean; enabled: boolean }[];
}

/** Ids of native menu items the UI handles (see `menu.rs`). */
/** The screens with a help button (src-tauri/src/help.rs, `Screen`). */
export type HelpScreen =
  | "main-window"
  | "debug-nets"
  | "serial-monitor"
  | "board-explorer"
  | "code-wizards"
  | "constraint-file"
  | "project-settings"
  | "examples"
  | "devices"
  | "settings"
  | "system-info"
  | "board-utilization"
  | "upload"
  | "simulate";

export type MenuId =
  | "new"
  | "close-project"
  | "open"
  | "save"
  | "save-as"
  | "new-file"
  | "examples"
  | "verify"
  | "upload"
  | "debug"
  | "run-tests"
  | "simulate"
  | "auto-format"
  | "toggle-output"
  | "show-folder"
  | "copy-path"
  | "stop"
  | "show-diagram"
  | "build-report"
  | "project-settings"
  | "devices"
  | "serial-monitor"
  | "board-explorer"
  | "settings"
  | "go-to-definition"
  | "go-back"
  | "go-forward"
  | "rename"
  | "go-to-file"
  | "find"
  | "replace"
  | "find-in-files"
  | "replace-in-files"
  | "toggle-comment"
  | "undo"
  | "redo"
  | "select-all"
  | "text-select-all"
  | "text-copy"
  | "text-paste"
  | "clear-output"
  | "run-this-test"
  | "show-module-diagram"
  | "simulate-this-test"
  | "system-info"
  | "check-for-updates"
  // Not a menu item: the recent projects list changed (Clear Menu).
  | "recents-changed"
  // Tools > <dimension> > <value>: the board's variant.
  | `variant:${string}`
  // Project > Add Wizard Module > <group> > <Wizard>: its dialog.
  | `wizard:${string}`;

export const backend = {
  appInfo: (): Promise<AppInfo> => invoke<AppInfo>("app_info"),

  /**
   * Help > System Info: the report for bug reports: Logix IDE's facts, the
   * developer settings, and the version tree with the engine's own under
   * it (`system_info.rs`); `text` is what Copy gives.
   */
  systemInfo: (): Promise<SystemInfo> => invoke<SystemInfo>("system_info"),

  /**
   * Help > Check for Updates: reads Logix IDE's remote config now, switches
   * to a new Logix Engine release if it names one, and has the engine check
   * its own packages, then looks for a newer Logix IDE. Progress goes to the
   * console (`tool-output`); `onProgress` gets what downloads meanwhile,
   * with its percentage (`progress` events), for the status bar.
   */
  checkForUpdates: (onProgress: (event: TaskEvent) => void): Promise<UpdatesFound> => {
    const channel = new Channel<TaskEvent>();
    channel.onmessage = onProgress;
    return invoke<UpdatesFound>("check_for_updates", { onProgress: channel });
  },

  /**
   * The newer-version banner: a newer Logix IDE on this build's channel,
   * or null (none, or the banner was dismissed in the last week). Looks at
   * most once a day; never fails.
   */
  newerIdeNotice: (): Promise<NewerIde | null> => invoke<NewerIde | null>("newer_ide_notice"),

  /** The banner's x: it stays away for a week. */
  dismissNewerIde: (): Promise<void> => invoke<void>("dismiss_newer_ide"),

  /** The banner's Download: the newer release's page, in the browser. */
  openNewerIdePage: (): Promise<void> => invoke<void>("open_newer_ide_page"),

  /** A screen's help button: its section of the docs, in the browser. */
  openHelp: (screen: HelpScreen): Promise<void> => invoke<void>("open_help", { screen }),

  /** Puts text on the clipboard. */
  copyText: (text: string): Promise<void> => invoke<void>("copy_text", { text }),

  /** The clipboard's text; empty when it holds none. */
  pasteText: (): Promise<string> => invoke<string>("paste_text"),

  /**
   * Makes sure Logix Engine and its packages (the FPGA tools) are
   * downloaded and starts it. Resolves when ready, rejects with a
   * `UserError` on failure. Safe to call again to retry.
   */
  setup: (onEvent: (event: SetupEvent) => void): Promise<void> => {
    const channel = new Channel<SetupEvent>();
    channel.onmessage = onEvent;
    return invoke<void>("setup", { onEvent: channel });
  },

  /** All boards, sorted by description. Needs the FPGA tools ready. */
  getBoards: (): Promise<Board[]> => invoke<Board[]>("get_boards"),

  /** Which files are sources, includes and pin files (never fails). */
  fileFormats: (): Promise<FileFormats> => invoke<FileFormats>("file_formats"),

  /**
   * Every FPGA Logix Engine supports, by family in the engine's order, each
   * family's FPGAs by part number (the Board Explorer). Needs the FPGA
   * tools ready.
   */
  getFpgaFamilies: (): Promise<FpgaFamily[]> => invoke<FpgaFamily[]>("get_fpga_families"),

  /**
   * The examples Logix IDE supports, sorted by board and name, and the number
   * hidden. Needs the FPGA tools ready.
   */
  getExamples: (): Promise<ExampleList> =>
    invoke<ExampleList>("get_examples"),

  /**
   * A board's Bare Minimum (Examples): its pins and a design that does
   * nothing yet, as a new, unsaved project.
   */
  openBareMinimum: (board: string): Promise<ProjectDoc> =>
    invoke<ProjectDoc>("open_bare_minimum", { board }),

  /** Opens an example as a new, unsaved project set to its board. */
  openExample: (board: string, name: string): Promise<ProjectDoc> =>
    invoke<ProjectDoc>("open_example", { board, name }),

  /**
   * Builds, uploads, tests, simulates or draws (diagram) the given (possibly
   * unsaved) files. `testbench` picks one testbench for "test" (all if
   * null) and "simulate", or the module the Diagram window opens on for "diagram" (main if null). `key` identifies the project; `sourceDir` is the folder
   * whose other files are copied along; `projectDir` is the saved
   * project's folder (null for a project never saved). `device` is the
   * device Upload uses (a `UsbDevice` id the user chose), or null to let
   * Upload use the only one that fits. `debugPort` is, for Debug, the serial
   * port to start a debugger uplink on pins on ("" for none yet; null for
   * the board's UART): the user may pick another in the Debugger window.
   * `wizardParameters` is for a Code Wizard's module drawn on its own: the
   * example values of its parameters without a default. The tools' output and the engine's
   * phases go to `onEvent`. Resolves with the outcome
   * (including failures); rejects only if the engine couldn't run.
   */
  runTask: (
    task: Task,
    testbench: string | null,
    key: string,
    sourceDir: string | null,
    projectDir: string | null,
    files: ProjectFile[],
    board: string,
    variant: Variant,
    settings: BuildSettings,
    device: string | null,
    onEvent: (event: TaskEvent) => void,
    driver: UploadDriver = NO_DRIVER,
    debugPort: string | null = null,
    wizardParameters: Record<string, string> | null = null,
  ): Promise<TaskOutcome> => {
    const channel = new Channel<TaskEvent>();
    channel.onmessage = onEvent;
    return invoke<TaskOutcome>("run_task", {
      task,
      testbench,
      key,
      sourceDir,
      projectDir,
      files,
      board,
      variant,
      settings,
      device,
      debugPort,
      installDriver: driver.install,
      allowSameIds: driver.allowSameIds,
      wizardParameters,
      onEvent: channel,
    });
  },

  /** Reopens the project last opened or saved. Null if there isn't one. */
  openLastProject: (): Promise<ProjectDoc | null> =>
    invoke<ProjectDoc | null>("open_last_project"),

  /**
   * Formats a Verilog/SystemVerilog file's text with Logix Engine's
   * `format` (Verible), without touching the project folder. Verible's
   * output comes through `onToolOutput`.
   */
  formatFile: (
    name: string,
    text: string,
    settings: BuildSettings,
  ): Promise<FormatResult> =>
    invoke<FormatResult>("format_file", { name, text, settings }),

  /**
   * File > New Project: an unsaved project for `board`
   * (or else the last chosen board) with the board's pins and an empty
   * design (its Bare Minimum), so it builds right away.
   */
  newProject: (board: string | null): Promise<ProjectDoc> =>
    invoke<ProjectDoc>("new_project", { board }),

  /** The board for new projects: the last one chosen, or the default. */
  lastBoard: (): Promise<string> => invoke<string>("last_board"),

  /** The recent project folders, newest first (the start screen). */
  recentProjects: (): Promise<string[]> => invoke<string[]>("recent_projects"),

  /** The recent project folders made for `board`, newest first. */

  /** The variant of the last chosen board ({} for its default). */
  lastVariant: (): Promise<Variant> => invoke<Variant>("last_variant"),

  /**
   * Remembers the board and variant the user chose, for new projects and
   * "Recently used". Resolves with the recent boards, newest first.
   */
  setLastBoard: (board: string, variant: Variant): Promise<string[]> =>
    invoke<string[]>("set_last_board", { board, variant }),

  /** The boards chosen most recently, newest first ("Recently used"). */
  recentBoards: (): Promise<string[]> => invoke<string[]>("recent_boards"),

  /** Forgets the last project, so the next start shows the start screen. */
  closeProject: (): Promise<void> => invoke<void>("close_project"),

  /** Asks for a project folder and loads it. Null if cancelled. */
  openProjectDialog: (): Promise<ProjectDoc | null> =>
    invoke<ProjectDoc | null>("open_project_dialog"),

  /**
   * Saves the project in its folder. `removed` lists files deleted or
   * renamed since the last save.
   */
  saveProject: (
    dir: string,
    files: ProjectFile[],
    removed: string[],
    board: string | null,
    variant: Variant,
    serialBaud: number | null,
    build: BuildSettings,
  ): Promise<void> =>
    invoke<void>("save_project", { dir, files, removed, board, variant, serialBaud, build }),

  /**
   * Asks for a name and location, then creates the project there (copying
   * the other contents of `sourceDir` except `removed`). Null if cancelled.
   */
  saveProjectAsDialog: (
    /** The project's own folder (null for a project never saved). */
    projectDir: string | null,
    /** The folder whose other files are copied (the project's, or an example's). */
    sourceDir: string | null,
    suggestedName: string,
    files: ProjectFile[],
    removed: string[],
    board: string | null,
    variant: Variant,
    serialBaud: number | null,
    build: BuildSettings,
  ): Promise<ProjectDoc | null> =>
    invoke<ProjectDoc | null>("save_project_as_dialog", {
      projectDir,
      sourceDir,
      suggestedName,
      files,
      removed,
      board,
      variant,
      serialBaud,
      build,
    }),

  /** Opens the project in `dir` (File > Open Recent). */
  openProjectAt: (dir: string): Promise<ProjectDoc> =>
    invoke<ProjectDoc>("open_project_at", { dir }),

  /** Opens the project folder in Finder. */
  showProjectFolder: (dir: string): Promise<void> =>
    invoke<void>("show_project_folder", { dir }),

  /**
   * Puts the project folder's path on the clipboard, quoted for the shell
   * when it needs it (to paste after `cd`). Returns the text copied.
   */
  copyProjectPath: (dir: string): Promise<string> =>
    invoke<string>("copy_project_path", { dir }),

  /** The current preferences. */
  getPreferences: (): Promise<Preferences> =>
    invoke<Preferences>("get_preferences"),

  /**
   * Saves the preferences (the backend applies the interface scale and the
   * window theme) and returns them as stored.
   */
  setPreferences: (preferences: Preferences): Promise<Preferences> =>
    invoke<Preferences>("set_preferences", { preferences }),

  /** Asks for a folder. Null if cancelled. */
  chooseFolderDialog: (start: string | null): Promise<string | null> =>
    invoke<string | null>("choose_folder_dialog", { start }),

  /** Starts the Verilog language server (live errors), if not running. */
  lspStart: (): Promise<void> => invoke<void>("lsp_start"),

  /** Stops the language server (live checking turned off). */
  lspStop: (): Promise<void> => invoke<void>("lsp_stop"),

  /** Sends one LSP message (JSON text) to the language server. */
  lspSend: (message: string): Promise<void> =>
    invoke<void>("lsp_send", { message }),

  /**
   * The connected devices' serial ports, the selected board's UART first
   * (Logix Engine finds it from the board's data). `polled`: asked for every
   * few seconds, so only newly connected devices are opened.
   */
  serialPorts: (
    folder: string | null,
    saved: boolean,
    board: string | null,
    polled: boolean,
  ): Promise<SerialChoice[]> =>
    invoke<SerialChoice[]>("serial_ports", { folder, saved, board, polled }),
  /**
   * Opens the Serial Monitor's port (closing one already open); what arrives
   * comes through `onSerial`. `device` lets Logix Engine pause it during
   * Upload and reopen it after an unplug.
   */
  serialOpen: (port: string, baud: number, device: string | null): Promise<string> =>
    invoke<string>("serial_open", { port, baud, device }),
  /** Sends bytes as they are (for text: UTF-8, with its line ending). */
  serialWrite: (bytes: Uint8Array): Promise<void> => invoke<void>("serial_write", { bytes: [...bytes] }),
  serialClose: (): Promise<void> => invoke<void>("serial_close"),
  onSerial: (handler: (event: SerialEvent) => void): Promise<UnlistenFn> =>
    listen<SerialEvent>("serial", (e) => handler(e.payload)),

  /** Messages (JSON text) from the language server. */
  onLspMessage: (handler: (message: string) => void): Promise<UnlistenFn> =>
    listen<string>("lsp-message", (e) => handler(e.payload)),

  /**
   * The waveform window's page saved its view (the signals shown, their
   * formats, the zoom): the project (its build key), the view file's name
   * (`main_tb.view`) and its text, a project file taken in as an edit.
   */
  onWaveView: (
    handler: (view: { key: string; name: string; text: string }) => void,
  ): Promise<UnlistenFn> =>
    listen<{ key: string; name: string; text: string }>("wave-view", (e) => handler(e.payload)),

  /**
   * A signal's name or a failure clicked in the waveform window: the
   * project (its build key) and the file and line to show. The backend
   * sends only the project's files.
   */
  onWaveOpenSource: (
    handler: (at: { key: string; file: string; line: number }) => void,
  ): Promise<UnlistenFn> =>
    listen<{ key: string; file: string; line: number }>("wave-open-source", (e) =>
      handler(e.payload),
    ),

  /** Tools > Add AI Agent Guide: writes AGENTS.md and CLAUDE.md unless they exist; the files written. */

  /** Watches the open project's folder for changes other programs make (null: stops). */
  watchProject: (dir: string | null): Promise<void> => invoke("watch_project", { dir }),
  /** Files that changed in the watched project folder (names only; read them with readProjectChanges). */
  onProjectFilesChanged: (
    handler: (change: { dir: string; names: string[] }) => void,
  ): Promise<UnlistenFn> =>
    listen<{ dir: string; names: string[] }>("project-files-changed", (e) => handler(e.payload)),
  /** The files `names` of the project in `dir` as they are on disk now. */
  readProjectChanges: (dir: string, names: string[]): Promise<ProjectChanges> =>
    invoke<ProjectChanges>("read_project_changes", { dir, names }),

  /**
   * A block clicked in a Diagram window: the project (its build key) and
   * the file and line to show. The backend sends only the project's files.
   */
  onDiagramOpenSource: (
    handler: (at: { key: string; file: string; line: number }) => void,
  ): Promise<UnlistenFn> =>
    listen<{ key: string; file: string; line: number }>("diagram-open-source", (e) =>
      handler(e.payload),
    ),

  /**
   * A Diagram window asks for the diagram of another module in its place
   * (the project's build key and the module), or, with no module, to stop
   * preparing it. `diagramEnded` answers.
   */
  onDiagramRequest: (
    handler: (at: { key: string; module: string | null }) => void,
  ): Promise<UnlistenFn> =>
    listen<{ key: string; module: string | null }>("diagram-request", (e) => handler(e.payload)),

  /** The diagram a Diagram window asked for ended, with the problem if it couldn't be drawn. */
  diagramEnded: (key: string, problem: string | null): Promise<void> =>
    invoke("diagram_ended", { key, problem }),

  /** The language server stopped. */
  onLspClosed: (handler: () => void): Promise<UnlistenFn> =>
    listen("lsp-closed", () => handler()),

  /**
   * An update (Check for Updates, or the daily check before a task) brought
   * new examples, a new logix-catalog or a new Logix Engine: fetch the board
   * and example lists again (getBoards, getExamples).
   */
  onListsChanged: (handler: () => void): Promise<UnlistenFn> =>
    listen("lists-changed", () => handler()),

  /**
   * The connected USB devices, matched to the catalog's boards and those of
   * the boards folder in `folder` (the project's folder, `copySource`;
   * null for none). `saved`: whether the project is saved, which decides
   * how messages name the file (its full path, or `boards folder`).
   */
  scanDevices: (folder: string | null, saved: boolean, board: string | null): Promise<Devices> =>
    invoke<Devices>("scan_devices", { folder, saved, board }),

  /**
   * Installs the WinUSB driver a device's board needs (Windows), after the
   * user agreed; Windows asks for permission for Logix Engine. With
   * `allowSameIds`, also while other devices with the same USB IDs are
   * connected (they get it too).
   */
  installDeviceDriver: (
    folder: string | null,
    saved: boolean,
    device: string,
    allowSameIds: boolean,
    board: string | null,
    onEvent: (event: TaskEvent) => void,
  ): Promise<DriverInstalled> => {
    const channel = new Channel<TaskEvent>();
    channel.onmessage = onEvent;
    return invoke<DriverInstalled>("install_device_driver", { folder, saved, device, allowSameIds, board, onEvent: channel });
  },

  /**
   * Removes the WinUSB driver Logix Engine installed for a device's board
   * (Windows), so Windows restores its original driver, for every device with the
   * same USB IDs. Resolves with what was done, for people (Logix Engine's
   * `summary`).
   */
  uninstallDeviceDriver: (
    folder: string | null,
    saved: boolean,
    device: string,
    board: string | null,
    onEvent: (event: TaskEvent) => void,
  ): Promise<string[]> => {
    const channel = new Channel<TaskEvent>();
    channel.onmessage = onEvent;
    return invoke<string[]>("uninstall_device_driver", { folder, saved, device, board, onEvent: channel });
  },

  /**
   * The connected USB devices that fit boards (the catalog's and those of
   * the boards folder in `folder`), with their boards (silent).
   */
  connectedDevices: (folder: string | null, saved: boolean): Promise<ConnectedDevice[]> =>
    invoke<ConnectedDevice[]>("connected_devices", { folder, saved }),

  /**
   * The project's own boards, as Logix Engine reads them from the
   * boards folder in `folder` (the file on disk, edited outside
   * Logix IDE; none without it), or the problems it found in it, the file
   * named as the user knows it: its full path when the project is `saved`,
   * `boards folder` when it isn't.
   */
  /** The board FPGA's package pins, for the debugger's TX and RX pin menus. */
  fpgaPins: (fpgaId: string): Promise<FpgaPin[]> => invoke<FpgaPin[]>("fpga_pins", { fpgaId }),
  compareBoards: (
    from: string,
    to: string,
    folder: string | null,
    saved: boolean,
  ): Promise<BoardComparison> =>
    invoke<BoardComparison>("compare_boards", { from, to, folder, saved }),

  /** The Wizards for the board and variant (Project > Add Wizard Module). */
  getWizards: (
    board: string,
    variant: Variant,
    folder: string | null,
    saved: boolean,
  ): Promise<WizardList> => invoke<WizardList>("get_wizards", { board, variant, folder, saved }),

  /** Runs a Wizard with its dialog's values; a refused value rejects with the engine's message. */
  runWizard: (
    wizard: string,
    board: string,
    variant: Variant,
    folder: string | null,
    saved: boolean,
    parameters: Record<string, unknown>,
  ): Promise<WizardOutput> =>
    invoke<WizardOutput>("run_wizard", { wizard, board, variant, folder, saved, parameters }),


  /**
   * Lists or edits the Wizards file's modules (Logix Engine's
   * edit_wizards_file): list, add (block), replace (index, block), set_on
   * (index, on), duplicate or delete (index). Returns the new text; nothing
   * is written.
   */
  editWizardsFile: (
    text: string,
    operation: "list" | "add" | "replace" | "set_on" | "duplicate" | "delete",
    options: { index?: number; on?: boolean; block?: string } = {},
  ): Promise<WizardsFile> =>
    invoke<WizardsFile>("edit_wizards_file", {
      text,
      operation,
      index: options.index ?? null,
      on: options.on ?? null,
      block: options.block ?? null,
    }),

  /**
   * Which Wizard blocks of a text their Wizards now make differently for
   * the board, and the text with the blocks in `update` (their indexes)
   * made again (Logix Engine's update_wizard_code). Nothing is written.
   */
  updateWizardCode: (
    text: string,
    board: string,
    variant: Variant,
    folder: string | null,
    saved: boolean,
    update: number[] = [],
  ): Promise<WizardCodeUpdate> =>
    invoke<WizardCodeUpdate>("update_wizard_code", { text, board, variant, folder, saved, update }),

  projectBoards: (folder: string | null, saved: boolean): Promise<ProjectBoards> =>
    invoke<ProjectBoards>("project_boards", { folder, saved }),

  /**
   * A value that changes whenever the boards folder in `folder` is
   * added, changed or removed on disk (null without it), polled to notice
   * edits made outside Logix IDE.
   */
  customBoardsStamp: (folder: string | null): Promise<string | null> =>
    invoke<string | null>("custom_boards_stamp", { folder }),

  /** Stops the running build, upload, test or simulation. */
  cancelTask: (): Promise<boolean> => invoke<boolean>("cancel_task"),

  /** The project's debug.toml (its text in memory, or null for none), as far as the net picker needs it. */
  debugConfig: (text: string | null): Promise<DebugConfig> => invoke<DebugConfig>("debug_config", { text }),

  /** The project's debug.toml with the net picker's choice written in, keeping the rest of it, minus what Logix Engine would refuse and the net lists in `dropLists` (a new file from null or from text that isn't valid TOML). */
  updateDebugConfig: (
    text: string | null,
    settings: DebugSettings,
    watch: string[],
    drive: string[],
    testPoints: TestPoint[],
    dropLists: NetList[] = [],
  ): Promise<string> =>
    invoke<string>("update_debug_config", { text, settings, watch, drive, testPoints, dropLists }),

  /** The project's debug.toml with the Debugger window's layout written in (row order, read rate, chart span), or null when nothing changes. */
  updateDebugLayout: (text: string, layout: DebugLayout): Promise<string | null> =>
    invoke<string | null>("update_debug_layout", { text, layout }),

  /** What's wrong with the net picker's choice against the design (Logix Engine's check_debug_file), from the current files. */
  checkDebugChoice: (
    key: string,
    sourceDir: string | null,
    projectDir: string | null,
    files: ProjectFile[],
    board: string,
    variant: Variant,
    build: BuildSettings,
    text: string | null,
    settings: DebugSettings,
    watch: string[],
    drive: string[],
    testPoints: TestPoint[],
    dropLists: NetList[] = [],
  ): Promise<DebugProblem[]> =>
    invoke<DebugProblem[]>("check_debug_choice", {
      key,
      sourceDir,
      projectDir,
      files,
      board,
      variant,
      build,
      text,
      settings,
      watch,
      drive,
      testPoints,
      dropLists,
    }),

  /** The design's nets and the board's pins, for the net picker (Logix Engine's list_nets), from the current files. */
  listDebugNets: (
    key: string,
    sourceDir: string | null,
    projectDir: string | null,
    files: ProjectFile[],
    board: string,
    variant: Variant,
    build: BuildSettings,
  ): Promise<DebugNets> =>
    invoke<DebugNets>("list_debug_nets", { key, sourceDir, projectDir, files, board, variant, build }),

  /** Ends the debug session (Stop) and closes its window. True if one was open. */
  stopDebug: (): Promise<boolean> => invoke<boolean>("stop_debug"),

  /** Brings the project's Debugger window (`key`: the project's) to the front, if open. */
  focusDebugWindow: (key: string): Promise<void> => invoke<void>("focus_debug_window", { key }),

  /** The Debugger window was closed, which ended its session. */
  onDebugEnded: (handler: () => void): Promise<UnlistenFn> => listen("debug-ended", () => handler()),

  /** The Debugger window's "Choose nets…": the project's key. */
  onDebugChooseNets: (handler: (key: string) => void): Promise<UnlistenFn> =>
    listen<string>("debug-choose-nets", (e) => handler(e.payload)),

  /** The Debugger window's layout changed (rows dragged, read rate, chart span), for debug.toml. */
  onDebugLayout: (handler: (event: { key: string; layout: DebugLayout }) => void): Promise<UnlistenFn> =>
    listen<{ key: string; layout: DebugLayout }>("debug-layout", (e) => handler(e.payload)),

  /** The Debugger window's Port menu chose another serial port (`key`: the project's). */
  onDebugPort: (handler: (event: { key: string; port: string }) => void): Promise<UnlistenFn> =>
    listen<{ key: string; port: string }>("debug-port", (e) => handler(e.payload)),

  /** A menu of the native menu bar opened (`menu_open.rs`). */
  onMenuOpened: (handler: () => void): Promise<UnlistenFn> =>
    listen("menu-opened", () => handler()),

  /** Help > Show Log Folder or a Help web page couldn't be opened: a
   * message with the path or address (`open_failed` in `menu.rs`). */
  onOpenFailed: (handler: (message: string) => void): Promise<UnlistenFn> =>
    listen<string>("open-failed", (e) => handler(e.payload)),

  /** File > Open Recent: the folder of the project to open. */
  onOpenRecent: (handler: (dir: string) => void): Promise<UnlistenFn> =>
    listen<string>("open-recent", (e) => handler(e.payload)),

  /** Checks a new file name. Returns a message if it can't be used. */
  checkFileName: (name: string, existing: string[]): Promise<string | null> =>
    invoke<string | null>("check_file_name", { name, existing }),

  /**
   * Asks to confirm an action. True if confirmed. A warning (something
   * destructive) unless `kind` is "info" (an offer, e.g. to save first).
   */
  askConfirm: (
    title: string,
    message: string,
    okLabel: string,
    kind: "warning" | "info" = "warning",
  ): Promise<boolean> =>
    invoke<boolean>("ask_confirm", { title, message, okLabel, kind }),

  /** Asks what to do with unsaved changes. */
  askSaveChanges: (name: string): Promise<SaveChoice> =>
    invoke<SaveChoice>("ask_save_changes", { name }),

  /** Updates the window title and the unsaved-changes flag. */
  setDocumentState: (name: string, dirty: boolean): Promise<void> =>
    invoke<void>("set_document_state", { name, dirty }),

  /** Closes the window (after unsaved changes were handled). */
  closeWindow: (): Promise<void> => invoke<void>("close_window"),

  /** Appends lines the output pane showed to the Logix IDE log file. */
  logOutput: (lines: string[]): Promise<void> =>
    invoke<void>("log_output", { lines }),

  /**
   * Shows the right-click menu of the output pane, the Serial Monitor or
   * Wizard code (`textMenu.ts`) at the mouse: Copy (greyed out unless
   * `copy`), Paste (greyed out when `paste` is false, absent when null),
   * Select All and, with `clear`, Clear Output. All come back as `menu`
   * events.
   */
  showTextMenu: (copy: boolean, clear: boolean, paste: boolean | null): Promise<void> =>
    invoke<void>("show_text_menu", { copy, clear, paste }),

  /**
   * Shows the editor's right-click menu; with a module, it offers Show
   * Diagram of that module, and with a name, Rename of it.
   */
  showEditorMenu: (module: string | null, name: string | null): Promise<void> =>
    invoke<void>("show_editor_menu", { module, name }),

  /**
   * Where the name at a place is declared, in the project's files (Logix
   * Engine's find_definition). Fails, with the reason, when they don't
   * declare it.
   */
  findDefinition: (files: { name: string; text: string }[], at: NameUse): Promise<Definition> =>
    invoke<Definition>("find_definition", { files, at }),

  /**
   * Every use of the name at a place, or of a port of `main`, in the project's files, and why
   * `newName` can't take its place, if it can't (Logix Engine's
   * find_name_uses). With a new name, `nets` are what `clocks` (Project
   * Settings') become, in their order. Fails, with the reason, for a name that can't be
   * renamed. Nothing is changed.
   */
  findNameUses: (
    files: { name: string; text: string }[],
    at: NameUse | { port: string },
    newName: string | null,
    clocks: string[],
    pinExtension: string | null,
  ): Promise<NameUses> =>
    invoke<NameUses>("find_name_uses", { files, at, newName, clocks, pinExtension }),

  /** The ports of the design's top module, from the current files (Logix Engine's list_ports). */
  listDesignPorts: (
    key: string,
    sourceDir: string | null,
    projectDir: string | null,
    files: ProjectFile[],
    board: string,
    variant: Variant,
    build: BuildSettings,
  ): Promise<DesignPort[]> =>
    invoke<DesignPort[]>("list_design_ports", { key, sourceDir, projectDir, files, board, variant, build }),

  /** The board's pins, named and grouped (Logix Engine's get_board_pins). */
  boardPins: (
    board: string,
    variant: Variant,
    folder: string | null,
    saved: boolean,
  ): Promise<BoardPins> => invoke<BoardPins>("board_pins", { board, variant, folder, saved }),

  /**
   * Reads the pin file's text, or edits it when there are operations (Logix
   * Engine's edit_constraint_file). It writes no files.
   */
  editPinFile: (
    board: string,
    variant: Variant,
    folder: string | null,
    saved: boolean,
    text: string,
    ports: DesignPort[] | null,
    operations: PinOperation[] = [],
  ): Promise<PinFile> =>
    invoke<PinFile>("edit_pin_file", { board, variant, folder, saved, text, ports, operations }),

  /**
   * What the menu items can act on now; the others are greyed out, in the
   * menu bar and the editor's right-click menu.
   */
  setMenuState: (menu: MenuState): Promise<void> =>
    invoke<void>("set_menu_state", { menu }),

  /** Native menu items (New, Open, Save, Save As). */
  onMenu: (handler: (id: MenuId) => void): Promise<UnlistenFn> =>
    listen<MenuId>("menu", (e) => handler(e.payload)),

  /**
   * Tool output that isn't part of a task or setup (which report their
   * own lines): Auto Format's.
   */
  onToolOutput: (handler: (event: TaskEvent) => void): Promise<UnlistenFn> =>
    listen<TaskEvent>("tool-output", (e) => handler(e.payload)),

  /** The user tried to close the window while there are unsaved changes. */
  onCloseRequested: (handler: () => void): Promise<UnlistenFn> =>
    listen("close-requested", () => handler()),
};
