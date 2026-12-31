<script lang="ts">
  import { focusOnMount } from "./lib/focus";
  import { arrowNav } from "./lib/arrowNav";
  import { onMount, tick, untrack, setContext } from "svelte";
  import {
    backend,
    toUserError,
    withReason,
    type AppInfo,
    type Board,
    type ConnectedDevice,
    type Definition,
    type Example,
    type Devices,
    type UsbDevice,
    type TaskOutcome,
    type TaskEvent,
    type Location,
    type UploadDriver,
    type Driver,
    NO_DRIVER,
    type Diagnostic,
    type Preferences,
    type MenuId,
    type MenuState,
    type NameUses,
    type ProjectBoards,
    type ProjectDoc,
    type Task,
    type SetupEvent,
    type SetupStage,
    type Variant,
    type WizardInfo,
    type WizardList,
    type WizardCode,
    type WizardModule,
    type BlockUpdate,
    WIZARDS_FILE,
    type BuildReport,
    type ProjectFile,
    type NewerIde,
    type DebugConfig,
    type DebugSettings,
    type DebugLayout,
    type ClockCandidate,
    type DebugProblem,
    type DebugUart,
    type FpgaPin,
    type DebugNet,
    type BoardPin,
    type NetList,
    type TestPoint,
    type UartPort,
  } from "./lib/backend";
  import { EditorView } from "@codemirror/view";
  import { redo as cmRedo, selectAll as cmSelectAll, undo as cmUndo } from "@codemirror/commands";
  import Editor from "./lib/Editor.svelte";
  import RenameBox from "./lib/RenameBox.svelte";
  import * as renames from "./lib/rename";
  import type { Renamed } from "./lib/rename";
  import FindPane, { type Replaced, type Scope } from "./lib/FindPane.svelte";
  import type { FileMatches, Match } from "./lib/find";
  import { startLanguageServer } from "./lib/lsp";
  import type { NameInCode } from "./lib/hover";
  import {
    afterCommand,
    afterEdit,
    allProblems,
    problemCount,
    tabMarks,
    type LiveProblems,
  } from "./lib/problems";
  import type { LSPClient } from "@codemirror/lsp-client";
  import ExamplesDialog from "./lib/ExamplesDialog.svelte";
  import BoardPicker from "./lib/BoardPicker.svelte";
  import { boardChangeNote, boardsProblemLines, customOutputLine, type NotePoint } from "./lib/boards";
  import VariantPanel from "./lib/VariantPanel.svelte";
  import {
    choose as chooseVariant,
    isConnected as variantConnected,
    menus as variantMenus,
    parseMenuId,
    summary as variantSummary,
    toStore,
    usesBootloader,
  } from "./lib/variants";
  import DevicesDialog from "./lib/DevicesDialog.svelte";
  import BoardExplorer from "./lib/BoardExplorer.svelte";
  import type { Ref as ExplorerRef } from "./lib/explorer";
  import SystemInfoDialog from "./lib/SystemInfoDialog.svelte";
  import BuildReportDialog from "./lib/BuildReport.svelte";
  import { outputReport } from "./lib/buildReport";
  import ProjectSettings from "./lib/ProjectSettings.svelte";
  import { DEFAULT_INDENTATION, DEFAULT_LINE_LENGTH, type LastClocks } from "./lib/projectSettings";
  import DevicePicker from "./lib/DevicePicker.svelte";
  import TestbenchPicker from "./lib/TestbenchPicker.svelte";
  import NetPicker from "./lib/NetPicker.svelte";
  import type { Choice } from "./lib/ComboField.svelte";
  import {
    loadSimulated,
    saveSimulated,
    simulateChoice,
    simulateTitle,
    type SimulateChoice,
  } from "./lib/simulateChoice";
  import PreferencesDialog from "./lib/PreferencesDialog.svelte";
  import WizardDialog from "./lib/WizardDialog.svelte";
  import HelpButton from "./lib/HelpButton.svelte";
  import PinForm from "./lib/PinForm.svelte";
  import WizardsPage from "./lib/WizardsPage.svelte";
  import WizardMenu from "./lib/WizardMenu.svelte";
  import ConfirmDialog from "./lib/ConfirmDialog.svelte";
  import {
    type ConfirmContent,
    CONFIRM_SAME_IDS,
    confirmContent,
    type DriverWork,
    driverWorkEnd,
    needsDeviceChoice,
    needsDriver,
    UNDO_WHERE,
  } from "./lib/devices";
  import Icon from "./lib/Icon.svelte";
  import { pinComment, setFileFormats } from "./lib/formats";
  import {
    addFile,
    buildKey,
    copySource,
    deleteFile,
    fileRole,
    roleTooltip,
    filesForSave,
    changedFiles,
    applyDiskChanges,
    isHidden,
    DEBUG_FILE,
    findFile,
    tabFiles,
    moduleAt,
    fromDoc,
    isHdlSource,
    isTestbench,
    isDirty,
    isFileDirty,
    MAIN_FILE,
    mainFile,
    BOARDS_FOLDER_NAME,
    markSaved,
    renameFile,
    testbenchOf,
    starterText,
    testbenches,
    type WorkingProject,
  } from "./lib/workingProject";
  import { moduleAlone } from "./lib/wizardNames";
  import { Redraws } from "./lib/redraw";
  import { addLink, addOutputLinks, addPageLink, parseAnsi, type OutputLink, type Segment } from "./lib/ansi";
  import { BARE_MINIMUM, examplesSummary, type ExampleEntry } from "./lib/examples";
  import SerialMonitor from "./lib/SerialMonitor.svelte";
  import FileList from "./lib/FileList.svelte";
  import { closePopups, onClosePopups } from "./lib/popups";
  import { copyMenuText, pasteMenuText, selectFocusedText, selectMenuText, textMenu } from "./lib/textMenu";
  import { canStep, edited, fileRenamed, moved, NO_PLACES, step, type Place } from "./lib/places";
  import { loadHistory, renamed, saveHistory, shortcutLabel, visit } from "./lib/fileList";
  import {
    NOT_COMPRESSED,
    byFile,
    debugUartNotice,
    firstLocated,
    location,
    outcomeText,
    runningText,
    testbenchLines,
  } from "./lib/tasks";
  import {
    clampConsoleHeight,
    DEFAULT_CONSOLE_HEIGHT,
    dragHidesConsole,
    outputComesBack,
  } from "./lib/layout";

  const MAX_CONSOLE_LINES = 5000;
  const DIVIDER_HEIGHT = 6;
  const CONSOLE_HEIGHT_KEY = "logix.consoleHeight";

  // Editor/console split. The console height is remembered between runs.
  let splitEl = $state<HTMLElement | null>(null);
  let consoleHeight = $state(loadConsoleHeight());
  let dragging = $state(false);
  /** Dragged near the bottom: the output hides on release (like Hide). */
  let collapsing = $state(false);
  /** The height before the drag, kept for Show after a collapse. */
  let heightBeforeDrag = 0;

  function loadConsoleHeight(): number {
    try {
      const saved = Number(localStorage.getItem(CONSOLE_HEIGHT_KEY));
      return saved > 0 ? saved : DEFAULT_CONSOLE_HEIGHT;
    } catch {
      return DEFAULT_CONSOLE_HEIGHT;
    }
  }

  function saveConsoleHeight() {
    try {
      localStorage.setItem(CONSOLE_HEIGHT_KEY, String(consoleHeight));
    } catch {
      // Not critical; the default is used next time.
    }
  }

  function fitConsoleHeight(requested: number) {
    if (!splitEl) return;
    consoleHeight = clampConsoleHeight(
      requested,
      splitEl.clientHeight,
      DIVIDER_HEIGHT,
    );
  }

  function onDividerDown(e: PointerEvent) {
    dragging = true;
    // From the hidden state the drag starts collapsed.
    collapsing = !consoleVisible;
    heightBeforeDrag = consoleHeight;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    e.preventDefault();
  }

  function onDividerMove(e: PointerEvent) {
    if (!dragging || !splitEl) return;
    const bottom = splitEl.getBoundingClientRect().bottom;
    const requested = bottom - e.clientY - DIVIDER_HEIGHT / 2;
    collapsing = dragHidesConsole(requested);
    if (!collapsing) {
      // Dragged up from the hidden state: the output comes back.
      if (!consoleVisible) setConsoleVisible(true);
      fitConsoleHeight(requested);
    }
  }

  function onDividerUp() {
    if (!dragging) return;
    dragging = false;
    if (collapsing) {
      collapsing = false;
      // Show brings it back at the height it had before this drag.
      consoleHeight = heightBeforeDrag;
      setConsoleVisible(false);
    }
    saveConsoleHeight();
  }

  // ---- Showing and hiding the output (console) ----

  const CONSOLE_VISIBLE_KEY = "logix.consoleVisible";
  let consoleVisible = $state(loadConsoleVisible());

  function loadConsoleVisible(): boolean {
    try {
      return localStorage.getItem(CONSOLE_VISIBLE_KEY) !== "false";
    } catch {
      return true;
    }
  }

  async function setConsoleVisible(visible: boolean) {
    if (visible === consoleVisible) return;
    consoleVisible = visible;
    try {
      localStorage.setItem(CONSOLE_VISIBLE_KEY, String(visible));
    } catch {
      // Not critical; the default is used next time.
    }
    if (visible) {
      // Show the newest output.
      await tick();
      consoleEl?.scrollTo({ top: consoleEl.scrollHeight });
    }
  }

  /**
   * Shows the hidden output by itself when a command starts or something
   * fails, as the "Show the output" setting says. Its tab comes to the
   * front too, in place of the Serial Monitor (which stays open), so what
   * the command writes is in view (the user's request, 2026-12-07).
   */
  function showOutput(reason: "command" | "error") {
    bottomTab = "output";
    if (outputComesBack(prefs?.showOutput ?? "onCommand", reason)) {
      setConsoleVisible(true);
    }
  }

  // Keep the split valid when the window (or banner) changes size.
  $effect(() => {
    if (!splitEl) return;
    const el = splitEl;
    const observer = new ResizeObserver(() => {
      if (consoleVisible) fitConsoleHeight(consoleHeight);
    });
    observer.observe(el);
    return () => observer.disconnect();
  });

  let info = $state<AppInfo | null>(null);
  /** Console lines, already split into colored segments. */
  let consoleLines = $state<Segment[][]>([]);
  let consoleEl = $state<HTMLElement | null>(null);

  let stage = $state<SetupStage | null>(null);
  let setupError = $state<string | null>(null);
  /**
   * A download's progress (Logix Engine itself, or the engine's packages):
   * the current phase and its percentage, 0-60 downloading and 60-100
   * unpacking (the org's rule).
   */
  let downloadStep = $state<{ message: string; percent: number | null } | null>(
    null,
  );

  const ready = $derived(stage === "ready");
  /** Logix IDE or the FPGA tools are downloading (a first start, or a large
   * update): the board and example lists come after, so the start screen's
   * three buttons wait meanwhile (startWhenReady). Not while setup only
   * checks, so they don't wait at every start. */
  const downloading = $derived(
    !setupError && (stage === "downloadingEngine" || stage === "downloadingEnginePackages"),
  );
  const downloadFraction = $derived(
    downloadStep?.percent != null ? downloadStep.percent / 100 : null,
  );

  /** Output lines not yet sent to the log file (sent in batches). */
  let unlogged: string[] = [];

  function sendToLogFile(lines: string[]) {
    if (unlogged.length === 0) {
      setTimeout(() => {
        const batch = unlogged;
        unlogged = [];
        backend.logOutput(batch).catch(() => {
          // Not essential.
        });
      }, 250);
    }
    unlogged.push(...lines);
  }

  /** Tool lines printed over (progress), replaced in the console. */
  const redraws = new Redraws();

  function log(...lines: string[]) {
    const final = redraws.end();
    sendToLogFile([...final, ...lines]);
    return show(lines, false);
  }

  /** Set once startup has printed its "Ready.". */
  let startedUp = false;

  /**
   * Lines from a background check, not from a command the user ran (such
   * as boards folder changing on disk). The user waits for "Ready."
   * before going on, so when nothing runs it comes again after them: it's
   * always the last line while Logix IDE is idle. Not while Upload waits
   * for the user's answer (a driver or udev rule, or a device): Upload
   * isn't over, and its answer ends the output with "Ready.".
   */
  function notice(...lines: string[]) {
    log(...lines);
    if (startedUp && !running && !activity && !uploadAsking && !devicePicker && !testbenchPicker) log("Ready.");
  }

  /**
   * A tool's line, which may replace its redraw line (progress), with the
   * place it names (Logix Engine's `location`), which becomes a link.
   */
  function logToolLine(line: string, tool: string, redraw: boolean, location?: Location) {
    const { replace, final } = redraws.toolLine(line, tool, redraw);
    if (final.length) sendToLogFile(final);
    return show([line], replace, location);
  }

  /** A line of Logix IDE's own with links to its windows. */
  function logLinks(line: string, links: OutputLink[]) {
    sendToLogFile([...redraws.end(), line]);
    return show([line], false, undefined, undefined, links);
  }

  /** A console line from a task or Auto Format (`TaskEvent` "line"). */
  function logLineEvent(event: Extract<TaskEvent, { kind: "line" }>) {
    if (event.tool) logToolLine(event.line, event.tool, !!event.redraw, event.location);
    else log(event.line);
  }

  /** Clears the console. */
  function clearConsole() {
    const final = redraws.end();
    if (final.length) sendToLogFile(final);
    shownQueue = [];
    consoleLines = [];
  }

  /**
   * Lines waiting to be shown, each with whether it replaces the line
   * before it (a redraw). They're shown together a few times a second, not
   * one by one: a tool that printed thousands of lines a second (an
   * unplugged board's programmer) froze the window, Stop included (the
   * user's report, 2026-11-14).
   */
  let shownQueue: { line: string; replace: boolean; location?: Location; page?: string; links?: OutputLink[] }[] = [];
  let shownFlush: Promise<void> | null = null;

  function show(
    lines: string[],
    replaceLast: boolean,
    location?: Location,
    page?: string,
    links?: OutputLink[],
  ): Promise<void> {
    lines.forEach((line, i) => shownQueue.push({ line, replace: replaceLast && i === 0, location, page, links }));
    shownFlush ??= new Promise((resolve) => setTimeout(resolve, 30)).then(flushShown);
    return shownFlush;
  }

  async function flushShown() {
    const queue = shownQueue;
    shownQueue = [];
    shownFlush = null;
    const el = consoleEl;
    const atBottom =
      !el || el.scrollHeight - el.scrollTop - el.clientHeight < 20;
    // Only the lines that will stay are parsed.
    const next: ({ line: string; location?: Location; page?: string; links?: OutputLink[] } | Segment[])[] = consoleLines.slice();
    for (const { line, replace, location, page, links } of queue) {
      if (replace) next.pop();
      next.push({ line, location, page, links });
      if (next.length > 2 * MAX_CONSOLE_LINES) next.splice(0, next.length - MAX_CONSOLE_LINES);
    }
    consoleLines = next
      .slice(-MAX_CONSOLE_LINES)
      .map((l) =>
        Array.isArray(l)
          ? l
          : addOutputLinks(addPageLink(addLink(parseAnsi(l.line), l.location), l.page), l.links),
      );
    if (atBottom) {
      await tick();
      el?.scrollTo({ top: el.scrollHeight });
    }
  }

  /**
   * The developer settings in effect (Logix IDE's and the engine's, such as
   * LOGIX_DEV_ENGINE_FOLDER), shown as one banner for the whole session so
   * they're never forgotten; System Info has the details.
   */
  let developerSettings = $state<string[]>([]);

  function onSetupEvent(event: SetupEvent) {
    switch (event.kind) {
      case "stage":
        stage = event.stage;
        // Each stage's progress starts afresh.
        downloadStep = null;
        break;
      case "progress":
        downloadStep = { message: event.message, percent: event.percent };
        break;
      case "log":
        log(event.line);
        break;
      case "developerSettings":
        developerSettings = event.names;
        break;
    }
  }

  async function runSetup() {
    setupError = null;
    stage = "checking";
    try {
      await backend.setup(onSetupEvent);
      // The "ready" event comes through another channel and may arrive
      // after this returns; don't wait for it.
      stage = "ready";
      // Boards and examples first, so "Ready." comes last. They're read
      // only now: Logix Engine gets its packages (the FPGA tools) before
      // it lists them.
      await loadCatalog();
      if (examplesLine) log(examplesLine);
      startLsp();
      log("Ready.");
      startedUp = true;
      checkNewerIde();
    } catch (e) {
      const err = toUserError(e);
      setupError = err.message;
      log(`Error: ${err.details}`);
      showOutput("error");
    } finally {
      systemInfoRefresh++;
    }
  }

  // ---- Boards and examples ----

  /** Logix Engine's catalog boards. */
  let catalogBoards = $state<Board[]>([]);
  /** The boards chosen most recently, newest first ("Recently used"). */
  let recentBoards = $state<string[]>([]);

  /** Remembers the board the user chose, for new projects and "Recently used". */
  function rememberBoard(id: string, variant: Variant) {
    backend
      .setLastBoard(id, variant)
      .then((recent) => (recentBoards = recent))
      .catch(() => {});
  }
  /**
   * With the project's boards folder: every board, as the engine
   * merges them (the file's marked `custom`, one with a catalog board's ID
   * replacing it). Empty without the file or with problems in it.
   */
  let projectBoards = $state<Board[]>([]);
  /** The boards to offer. */
  const boards = $derived(projectBoards.length > 0 ? projectBoards : catalogBoards);
  let examples = $state<Example[]>([]);
  let examplesOpen = $state(false);

  /** The board and example lists are loaded (`loadCatalog`). */
  /** The boards and examples load, started once setup is done; awaited by
   * setup so its lines come in order. */
  let catalogLoading: Promise<void> | null = null;

  /** The example count line, printed once setup is done. */
  let examplesLine = "";
  /** Whether the example list has loaded (it may be empty). Until then the
   * start screen's Examples… stays enabled: it greys out only when loading
   * found none, so it doesn't flicker grey at every start. */
  let examplesLoaded = $state(false);
  /** Examples… was chosen before the list loaded: open it when it does. */
  let openExamplesWhenLoaded = false;

  function loadCatalog(): Promise<void> {
    catalogLoading ??= (async () => {
      try {
        const [boardList, exampleList] = await Promise.all([
          backend.getBoards(),
          backend.getExamples(),
        ]);
        catalogBoards = boardList;
        // Logix Engine's file formats, now that it has answered.
        setFileFormats(await backend.fileFormats());
        recentBoards = await backend.recentBoards();
        examples = exampleList.examples;
        // Printed when setup is done (runSetup), not here: the list may
        // load while the FPGA tools still download.
        examplesLine = examplesSummary(exampleList.examples.length, exampleList.hidden);
        examplesLoaded = true;
        if (openExamplesWhenLoaded) {
          openExamplesWhenLoaded = false;
          if (status?.text === LOADING_EXAMPLES) status = null;
          showExamples();
        }
      } catch (e) {
        catalogLoading = null;
        showFileError(e);
      }
    })();
    return catalogLoading;
  }

  /** An update changed the board or example lists: load them again, so
   * new examples and boards show without a restart. */
  function onListsChanged() {
    if (!catalogLoading) return; // Not loaded yet: the first load gets the new ones.
    catalogLoading = null;
    loadCatalog();
  }

  // ---- Connected devices (the board list's device groups) ----

  /** The connected USB devices that fit boards, polled while idle. */
  let connectedDevices = $state<ConnectedDevice[]>([]);
  /** Every board a connected device may be (a board may fit several). */
  const connected = $derived(connectedDevices.flatMap((d) => d.boards));
  let scanning = false;

  async function refreshConnected() {
    // Not while a task runs: Upload uses the USB device.
    if (scanning || !ready || isBusy) return;
    scanning = true;
    try {
      const found = await backend.connectedDevices(boardsFolder, boardsSaved);
      if (JSON.stringify(found) !== JSON.stringify(connectedDevices)) connectedDevices = found;
    } catch {
      // Keep the last result; Tools > Connected Devices shows errors.
    } finally {
      scanning = false;
    }
  }

  // ---- A newer Logix IDE (newer.rs) ----

  /** A newer Logix IDE, shown in a banner under the toolbar until dismissed. */
  let newerIde = $state<NewerIde | null>(null);
  let newerAskedAt = 0;
  /**
   * Asks whether a newer Logix IDE is out: at startup and, in a long
   * session, when the window gets the focus, at most hourly (the backend
   * itself looks at most once a day).
   */
  function checkNewerIde() {
    newerAskedAt = Date.now();
    backend
      .newerIdeNotice()
      .then((n) => (newerIde = n))
      .catch(() => {});
  }
  $effect(() => {
    if (!ready) return;
    const onFocus = () => {
      if (Date.now() - newerAskedAt > 3600_000) checkNewerIde();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  });
  /** What the banner and Check for Updates' output say. */
  function newerIdeText(n: NewerIde): string {
    return n.wrongDate
      ? `Something is wrong with this version's date. We recommend Logix IDE ${n.version}.`
      : `Logix IDE ${n.version} is available (you have ${n.current}).`;
  }
  function downloadNewerIde() {
    backend.openNewerIdePage().catch((e) => commandFailed(e));
  }
  function dismissNewerIde() {
    newerIde = null;
    backend.dismissNewerIde().catch(() => {});
  }

  // As in Arduino IDE 2: notice boards being plugged in and out, also while
  // another window is in front, since the label is in view then too. Not
  // while this window is out of sight (minimized, or fully covered), but at
  // once when it's back.
  $effect(() => {
    if (!ready) return;
    untrack(refreshConnected);
    const timer = setInterval(() => {
      if (!document.hidden) refreshConnected();
    }, 3000);
    const onVisible = () => {
      if (!document.hidden) refreshConnected();
    };
    window.addEventListener("focus", refreshConnected);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refreshConnected);
      document.removeEventListener("visibilitychange", onVisible);
    };
  });

  /** Whether the toolbar's board is connected the way its variant programs it. */
  function isConnected(board: string | null | undefined): boolean {
    if (board == null) return false;
    const info = boards.find((b) => b.id === board) ?? null;
    return variantConnected(info, board, currentVariant, connected);
  }

  /**
   * A board chosen in the toolbar while its project options are offered:
   * applied only on Change the Board (opening an example or project brings
   * its own board; Cancel keeps the old one), so the "Save changes?"
   * question is only about files. The toolbar keeps showing the current
   * board until then (the user's decision, 2026-11-07).
   */
  let pendingBoard = $state<string | null>(null);
  /**
   * What moving the project to `pendingBoard` means (the project options'
   * note): Logix Engine compares the boards, the IDE words it.
   */
  let changeNote = $state<NotePoint[]>([]);
  $effect(() => {
    const from = currentBoard;
    const to = pendingBoard;
    changeNote = [];
    if (!project || !from || !to || from === to) return;
    const pinFile = projectPinFile(project);
    backend
      .compareBoards(from, to, boardsFolder, boardsSaved)
      .then((c) => {
        if (pendingBoard === to) changeNote = boardChangeNote(c, pinFile);
      })
      .catch(() => {
        // Not essential: the options still work without the note.
      });
  });

  /**
   * Toolbar board change. As in the Arduino IDE, it never changes the
   * files by itself; the board's project options are offered, with
   * changing the board of the current project selected by default.
   */
  function setBoard(id: string) {
    if (!id) return;
    // One of the project's own boards: its project options (the change
    // note), without examples or new projects (they don't have its
    // definition), and not remembered as a board for new projects.
    if (project && projectBoards.some((b) => b.custom && b.id === id)) {
      pendingBoard = id;
      examplesOpen = true;
      return;
    }
    // Another board starts with its default variant.
    const variant = id === currentBoard ? currentVariant : {};
    rememberBoard(id, variant);
    // No project (the start screen): it's the board for the next one, and
    // its project options offer a new project on it, as in the editor (the
    // user's request, 2026-11-15).
    if (!project) {
      homeBoard = id;
      homeVariant = variant;
      if (examples.length > 0) {
        pendingBoard = id;
        examplesOpen = true;
      }
      return;
    }
    if (examples.length === 0) {
      applyBoard(project, id);
      return;
    }
    pendingBoard = id;
    examplesOpen = true;
  }

  /** Sets the project's board; another board starts with its default variant. */
  function applyBoard(p: WorkingProject, id: string) {
    if (p.board !== id) p.variant = {};
    p.board = id;
  }

  /**
   * Chooses a value of one of the board's dimensions (the toolbar's
   * variant panel, or Tools > <dimension>). If it doesn't go with the
   * other current values, they change too, and the status says so.
   */
  function setVariant(dim: string, value: string) {
    const info = currentBoardInfo;
    if (!info) return;
    const { variant, changed } = chooseVariant(info, currentVariant, dim, value);
    if (project) project.variant = variant;
    else homeVariant = variant;
    rememberBoard(info.id, variant);
    const now = variantSummary(info, variant);
    status = {
      text: changed.length
        ? `${info.description}: ${now} (${changed.join(", ")} changed with it).`
        : `${info.description}: ${now}.`,
      kind: "info",
    };
  }

  /**
   * Closes the examples dialog; after a board change, `changeBoard` applies
   * the new board to the current project (Change the Board), and otherwise
   * the board stays as it was (Cancel, Esc, ✕).
   */
  function closeExamples(changeBoard: boolean) {
    if (changeBoard && pendingBoard && project) applyBoard(project, pendingBoard);
    pendingBoard = null;
    examplesOpen = false;
  }

  /** The project's pin file for its board's kind, else any pin file (for notes). */
  function projectPinFile(p: WorkingProject): string | null {
    const main = mainFile(p);
    const ext = currentBoardInfo?.pinExtension ?? null;
    const roles = p.files.map((f) => ({ name: f.name, role: fileRole(f.name, main, ext) }));
    return (
      roles.find((f) => f.role === "pins")?.name ??
      roles.find((f) => f.role === "otherPins")?.name ??
      null
    );
  }

  function boardName(id: string | null): string {
    return boards.find((b) => b.id === id)?.description ?? id ?? "none";
  }

  const LOADING_EXAMPLES = "Loading the examples…";

  function showExamples() {
    if (!examplesLoaded) {
      // The list is still loading (it comes with the board catalog, once
      // setup is done): open it as soon as it's there.
      openExamplesWhenLoaded = true;
      status = { text: LOADING_EXAMPLES, kind: "info" };
      return;
    }
    if (examples.length === 0) {
      fileError = "The examples are available once the FPGA tools are ready.";
      return;
    }
    examplesOpen = true;
  }

  function openExample(ex: ExampleEntry) {
    pendingBoard = null;
    examplesOpen = false;
    exclusive(async () => {
      if (!(await confirmLeave())) return;
      try {
        const doc = await during(`Opening example ${ex.name}…`, () =>
          ex.bare
            ? backend.openBareMinimum(ex.board)
            : backend.openExample(ex.board, ex.name),
        );
        loadDoc(doc);
        finish(
          ex.bare
            ? `Opened ${BARE_MINIMUM} for ${boardName(ex.board)}.`
            : `Opened example ${ex.board}/${ex.name}.`,
        );
      } catch (e) {
        commandFailed(e);
      }
    });
  }

  // ---- Verify (build) and upload ----

  let running = $state<Task | null>(null);
  /** The module whose diagram is being prepared, or was last. */
  let diagramModule = $state("main");
  /** The running task's current phase, e.g. "Writing flash" at 42%. */
  let taskStep = $state<{ message: string; percent: number | null } | null>(
    null,
  );
  /** The open project's last build's report (Verify, Upload or Board Utilization…). */
  let buildReport = $state<{ report: BuildReport; title: string } | null>(null);
  let buildReportOpen = $state(false);
  /** Project > Project Settings…. */
  let projectSettingsOpen = $state(false);
  /** The clocks of the project's last build, for Project Settings: kept when a later build fails. */
  let lastClocks = $state<LastClocks | null>(null);

  /** An output line's link, or a command: shows Board Utilization or Project Settings. */
  function openFromOutput(what: OutputLink["opens"]) {
    if (!project || !makeRoom()) return;
    if (what === "settings") projectSettingsOpen = true;
    // The report of a build before the last one is gone: build it again.
    else if (buildReport) buildReportOpen = true;
    else runTask("report");
  }
  /** The status bar's text; `report` when it's a build's result with a report. */
  let status = $state.raw<{
    text: string;
    kind: "info" | "ok" | "error";
    /** The rename it reports, which its Undo takes back. */
    renamed?: Renamed;
  } | null>(null);
  /**
   * A file operation in progress (e.g. "Opening example blinky…"), shown in
   * the status bar with the busy indicator.
   */
  let activity = $state<string | null>(null);
  /** Auto Format is running. */
  let formatting = $state(false);

  /** Shows `label` as the current activity while `work` runs. */
  async function during<T>(label: string, work: () => Promise<T>): Promise<T> {
    activity = label;
    try {
      return await work();
    } finally {
      activity = null;
    }
  }

  /** Whether Logix IDE is doing something (the status bar shows a spinner). */
  const isBusy = $derived(
    activity !== null ||
      running !== null ||
      formatting ||
      (stage !== null && stage !== "ready" && !setupError),
  );

  /** Setup is under way (shown in the status bar, with its progress). */
  const settingUp = $derived(
    stage !== null && stage !== "ready" && !setupError,
  );

  /** Setup's progress detail: what it downloads, and its %. */
  const setupDetail = $derived.by(() => {
    if (!settingUp) return "";
    if (downloadStep?.message)
      return (
        downloadStep.message +
        (downloadStep.percent != null ? ` ${downloadStep.percent}%` : "")
      );
    return "";
  });

  /** The status bar text: what's running, else the last result or Ready. */
  const statusText = $derived.by(() => {
    if (activity) return activity;
    if (waitNote && downloading) return waitNote;
    if (stage && stage !== "ready" && !setupError && !running)
      return stageText[stage];
    // A diagram's status is its phase, with its module's name (the user's
    // request, 2026-12-21): "(large)" when the engine says so.
    if (running === "diagram" && status)
      return `Preparing the diagram of ${diagramModule}${taskStep?.message.includes("(large)") ? " (large)" : ""}…`;
    if (status) return status.text;
    return ready ? "Ready." : "";
  });

  /**
   * Clear (status bar, and the output's menu): empties the output and the
   * status, which is the output's last result. The files' problem marks
   * stay: they go when the file is edited or a command runs again.
   */
  /** The Serial Monitor, once shown, for Clear. */
  let serialMonitor = $state<{ clear: () => void } | undefined>();

  /** Clear (the status bar's, and Edit's): empties the tab shown, the output
   * (and the status), the Serial Monitor or Find's fields. */
  function clearOutput() {
    if (bottomTab === "serial" && serialMonitor) {
      serialMonitor.clear();
      return;
    }
    if (bottomTab === "find" && findPane) {
      findPane.clear();
      return;
    }
    clearConsole();
    status = null;
  }

  /** Each file's tab mark: its worst problem, live or from a command. */
  let fileProblems = $state(new Map<string, "error" | "warning">());
  /** Each file's problems in words, for its tab's tooltip. */
  let problemWords = $state(new Map<string, string>());

  // The problems marked in the editor and on the tabs (see problems.ts):
  // from the last commands, until the file is edited or a later command
  // reads it again, and from the checks that run while typing.
  let commandProblems: Diagnostic[] = [];
  let liveProblems: LiveProblems = new Map();

  function showProblems() {
    const all = allProblems(commandProblems, liveProblems);
    editor?.setDiagnostics(byFile(all));
    fileProblems = tabMarks(all);
    problemWords = new Map([...fileProblems.keys()].map((f) => [f, problemCount(all, f)]));
  }

  /**
   * A command's result: replaces the problems of the files it read
   * (`checked`, Logix Engine's `checked_files`).
   */
  function showCommandProblems(found: Diagnostic[], checked: string[]) {
    commandProblems = afterCommand(commandProblems, found, checked);
    showProblems();
  }

  /** A live check's result for one file (null file: ignored). */
  function showLiveProblems(file: string | null, found: Diagnostic[]) {
    if (!file) return;
    const before = liveProblems.get(file) ?? [];
    if (before.length === 0 && found.length === 0) return;
    liveProblems = new Map(liveProblems);
    if (found.length > 0) liveProblems.set(file, found.map((d) => ({ ...d, file })));
    else liveProblems.delete(file);
    showProblems();
  }

  /** Forgets a file's problems (renamed or deleted). */
  function forgetProblems(file: string) {
    commandProblems = afterEdit(commandProblems, file);
    showLiveProblems(file, []);
    showProblems();
  }

  /** Clears all problems (another project, or none). */
  function clearProblems() {
    commandProblems = [];
    liveProblems = new Map();
    fileProblems = new Map();
    problemWords = new Map();
  }

  /** The live checker stopped: its problems are no longer current. */
  function clearVerilogLiveProblems() {
    if (liveProblems.size === 0) return;
    liveProblems = new Map();
    showProblems();
  }

  // ---- Auto Format (Tools menu, Cmd+T, as in the Arduino IDE) ----


  /**
   * Ends a command's output: its result (the status bar's text, green
   * after success, red after an error), then "Ready.".
   */
  function logDone() {
    if (status) {
      const color =
        status.kind === "ok" ? "\x1b[32m" : status.kind === "error" ? "\x1b[31m" : "";
      log(color ? `${color}${status.text}\x1b[0m` : status.text);
    }
    log("Ready.");
  }

  /** Ends a file command (New, Open, Save, ...) that succeeded: `text` in
   * the status bar and the output, green, then "Ready.". */
  function finish(text: string) {
    status = { text, kind: "ok" };
    logDone();
  }

  /** Ends a file command that failed: the error (banner, and in red in
   * the output with its details), then "Ready.". */
  // For the help buttons (lib/HelpButton.svelte).
  setContext("commandFailed", commandFailed);
  function commandFailed(e: unknown) {
    const err = toUserError(e);
    // The banner says it in red, with the reason; the status line repeats
    // the message without a second red line.
    fileError = withReason(err);
    status = { text: err.message, kind: "info" };
    log(`\x1b[31mError: ${err.details}\x1b[0m`);
    log("Ready.");
  }

  /**
   * Help > Check for Updates: Logix Engine and its packages (logix-core,
   * logix-catalog), with the progress in the output and what changed
   * at the end. Logix IDE also checks on its own every 24 hours, before an
   * operation; this checks now.
   */
  /**
   * What Check for Updates downloads now, and its percentage, for the
   * status bar (as setup's: the user's report, 2026-11-22).
   */
  let updateStep = $state<{ message: string; percent: number | null } | null>(null);

  async function checkForUpdates() {
    if (!ready) {
      fileError = "The FPGA tools aren't ready yet.";
      return;
    }
    showOutput("command");
    log("Checking for updates…");
    try {
      const { changes, newer } = await during("Checking for updates…", () =>
        backend.checkForUpdates((e) => {
          if (e.kind === "progress") updateStep = { message: e.message, percent: e.percent ?? null };
        }),
      );
      if (newer) {
        // Said first, then its page, both green, so they read as one
        // message, and in the banner too, which is hard to miss (the
        // user's requests, 2026-12-23 and 2026-12-24).
        newerIde = newer;
        log(...changes);
        const text = newerIdeText(newer);
        status = { text, kind: "ok" };
        log(`\x1b[32m${text}\x1b[0m`);
        const page = `\x1b[32mDownload it from ${newer.url}\x1b[0m`;
        sendToLogFile([page]);
        show([page], false, undefined, newer.url);
        log("Ready.");
        return;
      }
      // The last line is the status, which finish() writes too (in green):
      // the others go to the output here, so none shows twice.
      log(...changes.slice(0, -1));
      finish(changes[changes.length - 1] ?? "Everything is up to date.");
    } catch (e) {
      commandFailed(e);
    } finally {
      updateStep = null;
      systemInfoRefresh++;
    }
  }

  /** Formats a Verilog file: the open one (menu bar, editor), or a tab's. */
  async function autoFormat(file: string = activeFile) {
    if (!project || formatting) return;
    const p = project;
    const f = findFile(p, file);
    if (!f) return;
    if (!isHdlSource(file)) {
      status = {
        text: "Auto Format works on Verilog and SystemVerilog files (.v .sv .vh .svh).",
        kind: "error",
      };
      return;
    }
    if (!ready) {
      fileError = "The FPGA tools aren't ready yet.";
      return;
    }
    const before = f.text;
    formatting = true;
    status = { text: "Formatting…", kind: "info" };
    log(`Formatting ${file}…`);
    try {
      const result = await backend.formatFile(file, before, $state.snapshot(p.build));
      if (project !== p) return; // Another project was opened meanwhile.
      // Old markers in this file no longer match its lines: it's the file
      // Logix Engine checked.
      const checked = result.checkedFiles;
      if (!result.ok || result.text === null) {
        showOutput("error");
        showCommandProblems(result.diagnostics, checked);
        const first = firstLocated(result.diagnostics);
        const why = first ?? result.diagnostics[0];
        status = {
          text: why
            ? `Auto Format failed: ${location(why) ? `${location(why)}: ` : ""}${why.message}`
            : "Auto Format failed. See the output below.",
          kind: "error",
        };
        if (first?.file && first.line) revealLine(first.file, first.line);
      } else if (f.text !== before) {
        status = {
          text: "The file changed while formatting. Try Auto Format again.",
          kind: "error",
        };
      } else if (result.text === before) {
        showCommandProblems([], checked);
        status = { text: "No changes necessary for Auto Format.", kind: "ok" };
      } else {
        editor?.replaceText(file, result.text);
        showCommandProblems([], checked);
        status = { text: "Auto Format finished.", kind: "ok" };
      }
    } catch (e) {
      const err = toUserError(e);
      status = { text: err.message, kind: "error" };
      log(`Error: ${err.details}`);
    } finally {
      formatting = false;
      if (project === p) logDone();
    }
  }

  const VERB: Record<Task, string> = {
    build: "Building",
    upload: "Uploading",
    test: "Testing",
    simulate: "Simulating",
    diagram: "Preparing the diagram of",
    report: "Building the report of",
    debug: "Debugging",
  };

  // ---- Live errors while typing (Verible's language server) ----

  let lsp = $state<LSPClient | null>(null);
  let lspStarting = false;
  /** Whether live checking is on (Settings) and the FPGA tools are ready. */
  const lspWanted = () => ready && prefs?.liveChecking !== false;

  async function startLsp() {
    if (lsp || lspStarting || !lspWanted()) return;
    lspStarting = true;
    try {
      lsp = await startLanguageServer((uri, found) =>
        showLiveProblems(editor?.fileForUri(uri) ?? null, found),
      );
    } catch (e) {
      // Not essential: Verify still finds errors.
      notice(`Verible live error checking is off: ${toUserError(e).details}`);
    } finally {
      lspStarting = false;
    }
    // Turned off in Settings while it was starting.
    if (!lspWanted()) stopLsp();
  }

  async function stopLsp() {
    const old = lsp;
    lsp = null;
    clearVerilogLiveProblems();
    old?.disconnect();
    try {
      await backend.lspStop();
    } catch {
      // Already stopped.
    }
  }

  function onLspClosed() {
    const old = lsp;
    lsp = null;
    clearVerilogLiveProblems();
    old?.disconnect();
    // Stopped on purpose (Settings), or never wanted: nothing to do.
    if (!old || !lspWanted()) return;
    // It stopped by itself, or for the engine's check for updates (which
    // may switch logix-core, where it runs from): nothing for the user to
    // do, so the IDE log only.
    sendToLogFile(["The Verible live error checker stopped; restarting it."]);
    setTimeout(startLsp, 2000);
  }

  // ---- Settings (Cmd+,) ----

  let prefs = $state<Preferences | null>(null);
  let settingsOpen = $state(false);

  // Whether the OS is in dark mode (for the "System" theme).
  const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");
  let systemDark = $state(darkQuery.matches);
  $effect(() => {
    const onChange = () => (systemDark = darkQuery.matches);
    darkQuery.addEventListener("change", onChange);
    return () => darkQuery.removeEventListener("change", onChange);
  });

  const dark = $derived(
    prefs?.theme === "dark" || (prefs?.theme !== "light" && systemDark),
  );

  /** Applies the preferences the UI handles (the backend does the rest). */
  function applyPrefs(p: Preferences) {
    const root = document.documentElement;
    root.dataset.theme = p.theme;
    root.style.setProperty("--editor-font-size", `${p.editorFontSize}px`);
    // Live checking on or off (it starts once the FPGA tools are ready).
    if (p.liveChecking) startLsp();
    else if (lsp) stopLsp();
  }

  // Start the live checker once it's wanted: the tools just became ready,
  // or it was turned on in Settings. (Only those trigger this; restarts
  // after a crash go through `onLspClosed`, with a delay.)
  $effect(() => {
    if (lspWanted()) untrack(startLsp);
  });

  async function loadPrefs() {
    try {
      prefs = await backend.getPreferences();
      applyPrefs(prefs);
    } catch (e) {
      log(`Couldn't read the settings: ${toUserError(e).details}`);
    }
  }

  async function savePrefs(p: Preferences): Promise<string | null> {
    try {
      prefs = await backend.setPreferences(p);
      applyPrefs(prefs);
      return null;
    } catch (e) {
      return toUserError(e).message;
    }
  }

  // ---- Connected devices (Tools > Connected Devices) ----

  let devicesOpen = $state(false);
  /** The Board Explorer, open at an item (null: closed). */
  let explorer = $state<{ initial: ExplorerRef | null } | null>(null);
  /** Opens the Board Explorer at the toolbar's board, if any. */
  function openExplorer() {
    explorer = { initial: currentBoard ? { kind: "board", id: currentBoard } : null };
  }
  /** Help > System Info…, while it's open. */
  let systemInfoOpen = $state(false);
  // Raised whenever there is reason to believe System Info's content may
  // have changed (the user's rule), so the open dialog reads it again.
  // Today: setup, Check for Updates or a task ended (the engine or its
  // packages may have switched). Anything new that can change it raises it.
  let systemInfoRefresh = $state(0);
  let devices = $state<Devices | null>(null);
  let devicesError = $state<string | null>(null);
  let devicesBusy = $state(false);

  async function refreshDevices() {
    devicesBusy = true;
    try {
      devices = await backend.scanDevices(boardsFolder, boardsSaved, namingBoard());
      devicesError = null;
    } catch (e) {
      devicesError = toUserError(e).message;
    } finally {
      devicesBusy = false;
    }
  }

  function showDevices() {
    devicesOpen = true;
    refreshDevices();
  }

  function closeDevices() {
    devicesOpen = false;
    if (!devicesBusy) driverWork = null;
  }

  /**
   * Tools > Connected Devices > Install Driver… (Windows): WinUSB for a
   * device's board, after the user agrees; asks again when other devices
   * with the same USB IDs are connected (they'd get it too).
   */
  /**
   * A driver install or removal in Tools > Connected Devices, shown at the
   * dialog's bottom while it runs (the user's request, 2026-11-14: it can
   * take a minute, with nothing showing): what it does, the engine's phase,
   * its output, then how it ended. Kept until the next one or the dialog
   * closes.
   */
  let driverWork = $state<DriverWork | null>(null);

  /**
   * The question shown in Logix IDE's own dialog (`ConfirmDialog`), while one
   * is open, with what to do with the answer.
   */
  let question = $state<{ content: ConfirmContent; answer: (yes: boolean) => void } | null>(null);

  /** Asks in Logix IDE's own dialog; true if the user agrees. */
  function confirmInApp(content: ConfirmContent): Promise<boolean> {
    return new Promise((resolve) => {
      question = {
        content,
        answer: (yes) => {
          question = null;
          resolve(yes);
        },
      };
    });
  }

  /** Starts showing a driver change, and returns where its events go. */
  function startDriverWork(title: string): (event: TaskEvent) => void {
    const work: DriverWork = { title, step: null, lines: [], result: null, started: Date.now() };
    driverWork = work;
    return (event) => {
      if (driverWork === null) return;
      if (event.kind === "line") {
        const text = parseAnsi(event.line).map((s) => s.text).join("");
        driverWork.lines = [...driverWork.lines, text].slice(-500);
      } else if (event.kind === "progress") driverWork.step = event.message;
    };
  }

  /**
   * A driver change the user cancelled at its question: shown like any
   * other, so the panel's status and log are always about the last thing
   * the user did there (the user's report, 2026-11-16: they still showed an
   * earlier change).
   */
  function cancelDriverWork(title: string, text: string) {
    // Red, as the change didn't happen (the user's request, 2026-11-17).
    driverWork = { title, step: null, lines: [text], result: { text, kind: "error", cancelled: true }, started: Date.now() };
    status = { text, kind: "error" };
  }

  /** `message`: the result, one sentence per item (one log line each; joined in the status line). */
  function endDriverWork(message: string | string[], kind: "ok" | "error", details = "") {
    const lines = typeof message === "string" ? [message] : message;
    const text = lines.join(" ");
    if (driverWork) {
      driverWork.result = { text, kind };
      // The log ends the way the status line does, not with the engine's
      // last progress line (such as "Waiting for permission"), then the
      // error's details when they add something: such as the commands to
      // run in a terminal when Linux can't ask for the password.
      const extra = details.trim() && !details.startsWith(text) ? details.trim().split("\n") : [];
      driverWork.lines = [
        ...driverWork.lines,
        ...driverWorkEnd(lines, kind, Date.now() - driverWork.started),
        ...extra,
      ];
    }
    status = { text, kind };
  }

  /** The board devices are named by: the project's (Logix Engine's `board`). */
  function namingBoard(): string | null {
    return project?.board ?? null;
  }

  /**
   * Tools > Connected Devices > Install Driver… (Windows: WinUSB) or Add
   * udev Rule… (Linux) for a device's board, after the user agrees; asks
   * again when other devices with the same USB IDs are connected (on
   * Windows they'd get it too). The question, status, cancel and result
   * texts are Logix Engine's (`driver.add`, `summary`): Logix IDE only says
   * where to undo it.
   */
  async function installDeviceDriver(id: string, driver: Driver) {
    const ask = driver.add;
    if (!ask) return;
    if (!(await confirmInApp(confirmContent(ask, UNDO_WHERE)))) {
      cancelDriverWork(ask.busy, ask.cancelled);
      return;
    }
    devicesBusy = true;
    try {
      let onEvent = startDriverWork(ask.busy);
      let result = await backend.installDeviceDriver(boardsFolder, boardsSaved, id, false, namingBoard(), onEvent);
      if (result.sameIds !== null) {
        const same = result.sameIds;
        if (!(await confirmInApp(confirmContent(same)))) {
          cancelDriverWork(ask.busy, same.cancelled);
          return;
        }
        onEvent = startDriverWork(ask.busy);
        result = await backend.installDeviceDriver(boardsFolder, boardsSaved, id, true, namingBoard(), onEvent);
      }
      endDriverWork(result.summary, "ok");
    } catch (e) {
      const err = toUserError(e);
      endDriverWork(err.message, "error", err.details);
    } finally {
      devicesBusy = false;
    }
    await refreshDevices();
  }

  /** Tools > Connected Devices > Remove Driver… (Windows) or Remove udev Rule… (Linux), with Logix Engine's texts (`driver.remove`). */
  async function removeDeviceDriver(id: string, driver: Driver) {
    const ask = driver.remove;
    if (!ask) return;
    if (!(await confirmInApp(confirmContent(ask)))) {
      cancelDriverWork(ask.busy, ask.cancelled);
      return;
    }
    devicesBusy = true;
    try {
      const onEvent = startDriverWork(ask.busy);
      const summary = await backend.uninstallDeviceDriver(boardsFolder, boardsSaved, id, namingBoard(), onEvent);
      endDriverWork(summary, "ok");
    } catch (e) {
      const err = toUserError(e);
      endDriverWork(err.message, "error", err.details);
    } finally {
      devicesBusy = false;
    }
    await refreshDevices();
  }

  /**
   * Upload stopped because the board needs WinUSB (Windows) or a udev rule
   * (Linux) first: asks the user, then runs Upload again, adding it first.
   */
  /** Set while Upload waits for the answer to its driver or udev rule
   * offer, from the moment it stops until the answer is taken. */
  let uploadAsking = false;

  async function offerUploadDriver(outcome: TaskOutcome, task: Task) {
    try {
      await askUploadDriver(outcome, task);
    } finally {
      uploadAsking = false;
    }
  }

  /** `task` is Upload or Debug, which programs the board the same way. */
  async function askUploadDriver(outcome: TaskOutcome, task: Task) {
    const d = outcome.driverDevice;
    if (!d) return;
    // A No ends Upload's output, which waited for the answer: Logix
    // Engine's cancel line and that nothing was uploaded, in red as Upload
    // didn't happen, then "Ready." (the user's requests, 2026-11-16 and
    // 2026-11-17).
    const declined = (text: string) => {
      status = { text, kind: "error" };
      logDone();
    };
    if (outcome.action === CONFIRM_SAME_IDS && outcome.sameIds) {
      const same = outcome.sameIds;
      if (await confirmInApp(confirmContent(same)))
        runTask(task, null, d.id, { install: true, allowSameIds: true });
      else declined(`${same.cancelled} Unplug the other devices, then choose ${VERB_NOUN[task]} again.`);
      return;
    }
    const ask = d.driver.add;
    if (!ask) return;
    if (await confirmInApp(confirmContent(ask, UNDO_WHERE)))
      runTask(task, null, d.id, { install: true, allowSameIds: false });
    else declined(`${ask.cancelled} Nothing was uploaded: choose ${VERB_NOUN[task]} again when you're ready.`);
  }

  /** The task's name in messages that ask to choose it again. */
  const VERB_NOUN: Partial<Record<Task, string>> = { upload: "Upload", debug: "Debug" };

  /** Upload's (or Debug's) device picker, while several devices fit the board. */
  let devicePicker = $state<{ board: string; devices: UsbDevice[]; task: Task } | null>(null);

  function chooseUploadDevice(id: string) {
    const task = devicePicker?.task ?? "upload";
    devicePicker = null;
    runTask(task, null, id);
  }

  // ---- Debug (Logix Engine's in-design debugger, docs/debugger.md) ----

  /** Whether a debug session is open (its panel in the Debugger window). */
  let debugging = $state(false);
  /** The net picker, while Debug asks which nets to watch and drive. */
  let netPicker = $state<{
    nets: DebugNet[];
    config: DebugConfig;
    uarts: DebugUart[];
    clockCandidates: ClockCandidate[];
    defaultBaud: number;
    suggestedBauds: number[];
    pins: Choice[];
    boardPins: BoardPin[];
    notice: string | null;
    /** The project, board and debug.toml the choice is checked against. */
    check: { p: WorkingProject; board: string; variant: Variant };
  } | null>(null);
  /**
   * The serial port Debug starts a debugger uplink on pins on (a USB serial
   * adapter); null for the board's UART. The user picks it in the Debugger
   * window's Port menu (Logix Engine's panel), which tells us; Debug starts
   * on the one last used for the project, else null, and Logix Engine's
   * open_debug guesses (a USB serial port that isn't a board's), or opens
   * the session with no port for the window to ask. Not in debug.toml: a
   * port is the computer's, not the project's.
   */
  let debugPort: string | null = null;
  /** The port last used for each project's debugger (by build key), this run. */
  const debugPorts = new Map<string, string>();

  /**
   * Debug: the net picker first, every time (from Logix Engine's list_nets,
   * with debug.toml's clock and nets ticked; the user's request, 2026-11-28,
   * so changing the nets is in plain sight), then a debug build of the
   * chosen nets, Upload and the debug panel. The choice goes into
   * debug.toml, a project file held in memory like the sources (saved with
   * the project), so an unsaved project can debug too.
   */
  async function startDebug() {
    if (!project || running) return;
    if (!ready) {
      fileError = "The FPGA tools aren't ready yet.";
      return;
    }
    if (!project.board) {
      fileError = "Select a board first (in the toolbar).";
      return;
    }
    const p = project;
    try {
      const config = await backend.debugConfig(findFile(p, DEBUG_FILE)?.text ?? null);
      await pickNets(p, config);
    } catch (e) {
      const err = toUserError(e);
      status = { text: err.message, kind: "error" };
    }
  }

  /**
   * Debug's net picker, with debug.toml's clock and nets ticked; its choice
   * rewrites only those (names, formats and comments stay), then Debug runs.
   */
  async function pickNets(p: WorkingProject, config: DebugConfig, notice: string | null = null) {
    if (!p.board) return;
    const board = p.board;
    const boardInfo = boards.find((b) => b.id === board) ?? null;
    const variant = boardInfo ? toStore(boardInfo, p.variant) : p.variant;
    // With a notice, the status bar keeps the error it's about.
    if (!notice) status = { text: "Reading the design's nets…", kind: "info" };
    const {
      nets,
      board_pins: listed,
      clock_candidates: clockCandidates,
      uarts,
      default_baud: defaultBaud,
      suggested_bauds: suggestedBauds,
    } = await backend.listDebugNets(
      buildKey(p),
      copySource(p),
      p.dir,
      filesForSave(p),
      board,
      variant,
      p.build,
    );
    if (project !== p) return;
    if (!notice) status = { text: "Choose the nets to debug.", kind: "info" };
    // The pin menus name no `unclassified` resource (such as the iCESugar
    // v1.5's "other"): it isn't a real resource, only the board's leftover
    // wired pins (the user's request, 2026-12-07).
    const leftover = new Set(
      Object.entries(boardInfo?.resources ?? {})
        .filter(([, r]) => r.type === "unclassified")
        .map(([name]) => name),
    );
    const boardPins = listed.map((b) => ({
      ...b,
      on: b.on.filter((o) => !leftover.has(o.split(/[[.]/)[0])),
    }));
    const pins = await debugPins(boardInfo, boardPins);
    if (project !== p) return;
    netPicker = {
      nets,
      config,
      uarts,
      clockCandidates,
      defaultBaud,
      suggestedBauds,
      pins,
      boardPins,
      notice,
      check: { p, board, variant },
    };
  }

  /**
   * What's wrong with the net picker's choice (Logix Engine's
   * check_debug_file on the debug.toml it would write, against the design),
   * each problem at its place in the picker.
   */
  function checkDebugChoice(
    settings: DebugSettings,
    watch: string[],
    drive: string[],
    testPoints: TestPoint[],
    dropLists: NetList[],
  ): Promise<DebugProblem[]> {
    if (!netPicker) return Promise.resolve([]);
    const { p, board, variant } = netPicker.check;
    return backend.checkDebugChoice(
      buildKey(p),
      copySource(p),
      p.dir,
      filesForSave(p),
      board,
      variant,
      p.build,
      findFile(p, DEBUG_FILE)?.text ?? null,
      settings,
      watch,
      drive,
      testPoints,
      dropLists,
    );
  }

  /**
   * The FPGA's pins, for the debugger's TX and RX pin menus (Logix Engine's
   * get_fpga_pins), each labeled with the board's resources on it, such as
   * "uart.tx, pmod1[2]" (list_nets' board_pins). Empty when the engine can't
   * list them: the fields then take any text.
   */
  async function debugPins(board: Board | null, boardPins: BoardPin[]): Promise<Choice[]> {
    if (!board?.fpga) return [];
    let pins: FpgaPin[];
    try {
      pins = await backend.fpgaPins(board.fpga.id);
    } catch {
      return [];
    }
    const on = new Map(boardPins.map((b) => [b.pin, b.on.join(", ")]));
    return pins.map((p) => ({ value: p.pin, label: on.get(p.pin) ?? "" }));
  }

  /**
   * Debug stopped because the design uses the debugger's UART (Logix
   * Engine's choose_debug_uart): its settings open again, saying so and
   * naming the ports, to choose another UART (the user's request,
   * 2026-12-04). The error stays in the output and the status bar.
   */
  async function askDebugUart(p: WorkingProject, ports: UartPort[]) {
    try {
      const config = await backend.debugConfig(findFile(p, DEBUG_FILE)?.text ?? null);
      if (project === p) await pickNets(p, config, debugUartNotice(ports));
    } catch (e) {
      status = { text: toUserError(e).message, kind: "error" };
    }
  }

  async function chooseNets(
    settings: DebugSettings,
    watch: string[],
    drive: string[],
    testPoints: TestPoint[],
    dropLists: NetList[],
  ) {
    netPicker = null;
    const p = project;
    if (!p) return;
    debugPort = settings.tx ? (debugPorts.get(buildKey(p)) ?? null) : null;
    try {
      const old = findFile(p, DEBUG_FILE);
      const text = await backend.updateDebugConfig(
        old?.text ?? null,
        settings,
        watch,
        drive,
        testPoints,
        dropLists,
      );
      if (project !== p) return;
      // An edit like any other, saved with the project (auto save, or Save Project).
      if (old) old.text = text;
      else addFile(p, DEBUG_FILE, text);
      runTask("debug");
    } catch (e) {
      const err = toUserError(e);
      status = { text: err.message, kind: "error" };
    }
  }

  /** Stop while debugging: ends the session and closes its window. */
  async function stopDebug() {
    debugging = false;
    if (await backend.stopDebug()) {
      status = { text: "Stopped debugging. The board runs the debug design on its own.", kind: "info" };
    }
  }

  /** The Debugger window's "Choose nets…": Debug again, so its net picker, here. */
  function onDebugChooseNets(key: string) {
    if (project && buildKey(project) === key) startDebug();
  }

  /**
   * The Debugger window's layout (rows dragged, read rate, chart span):
   * written into debug.toml as an edit, saved with the project. It takes
   * effect at the next Debug, whose build reads the file.
   */
  async function onDebugLayout(event: { key: string; layout: DebugLayout }) {
    const p = project;
    if (!p || buildKey(p) !== event.key) return;
    const f = findFile(p, DEBUG_FILE);
    if (!f) return;
    try {
      const text = await backend.updateDebugLayout(f.text, event.layout);
      if (text != null && project === p) f.text = text;
    } catch (e) {
      status = { text: toUserError(e).message, kind: "error" };
    }
  }

  /** The Debugger window's Port menu chose another port: Debug starts there next time. */
  function onDebugPort(event: { key: string; port: string }) {
    if (event.port) debugPorts.set(event.key, event.port);
  }

  /** The Debugger window was closed, which ended its session. */
  function onDebugEnded() {
    if (!debugging) return;
    debugging = false;
    status = { text: "Stopped debugging (the Debugger window was closed).", kind: "info" };
  }

  /**
   * Draws the design and shows it in the project's Diagram window (opened
   * by the backend, a window of its own), on `module` (main if null).
   */
  function showDiagram(module: string | null) {
    runTask("diagram", module === "main" ? null : module);
  }

  /**
   * Diagram on the Code Wizards page: the module alone, on or off, used in
   * the design or not, and whatever the other files have. A parameter with
   * no default (Required param) takes the Wizard's example value, the one
   * in its instantiation (the user's decisions, 2026-12-29).
   */
  async function showWizardDiagram(module: WizardModule) {
    const p = project;
    const text = wizardsText;
    const board = currentBoard;
    if (!p || !text || !board || running) return;
    let parameters: Record<string, string> = {};
    try {
      const { wizard, parameters: values } = module.code;
      const output = await backend.runWizard(wizard, board, currentVariant, boardsFolder, boardsSaved, values);
      parameters = output.instantiation_parameters ?? {};
    } catch {
      // Such as a Wizard this board can't use: the module may need no values.
    }
    if (project !== p || text !== wizardsText) return;
    await runTask("diagram", module.module_name, null, NO_DRIVER, { text: moduleAlone(text, module), parameters });
  }

  /** Show Module Diagram's module: in the open tab, a design file, the one at
   * `offset` (the cursor's when null). Right-click moves the cursor to the
   * click first, so the menu bar and the editor's menu agree. */
  function cursorModule(offset: number | null): string | null {
    const file = project ? findFile(project, activeFile) : null;
    const at = offset ?? editor?.cursorOffset() ?? 0;
    return file && isHdlSource(file.name) && !isTestbench(file.name)
      ? moduleAt(file.text, at)
      : null;
  }

  /** The editor's right-click menu, with Show Module Diagram of the module at the cursor. */
  /** The toolbar's Wizards menu is open (the Wizards page's own menu, under the button). */
  let wizardsMenuOpen = $state(false);
  /** The Wizards of the board are still being listed. */
  let wizardsLoading = $state(false);

  function openEditorMenu() {
    backend.showEditorMenu(cursorModule(null), editor?.nameAtCursor()?.name ?? null);
  }

  /** A block clicked in the Diagram window: its source in the editor. */
  function onDiagramOpenSource(at: { key: string; file: string; line: number }) {
    if (!project || buildKey(project) !== at.key) return;
    jumpTo(at.file, at.line);
  }

  /**
   * The Diagram window asks for the diagram of a module deeper than it
   * shows, or of the one it came from, in its place (the user's request,
   * 2026-12-21); a null module stops preparing it.
   */
  async function onDiagramRequest(at: { key: string; module: string | null }) {
    if (at.module === null) {
      if (running === "diagram") await stopTask();
      return;
    }
    let problem: string | null = null;
    if (!project || buildKey(project) !== at.key) problem = "Its project isn't the open one.";
    else if (running) problem = "Logix IDE is busy: try again when it's done.";
    else {
      status = null;
      await runTask("diagram", at.module === "main" ? null : at.module);
      // Any result with a new page is shown already: the window ignores this.
      const failed = status as { text: string; kind: string } | null;
      if (failed?.kind === "error") problem = `${failed.text} See Logix IDE's output.`;
      else if (!failed) problem = fileError;
    }
    await backend.diagramEnded(at.key, problem);
  }

  /**
   * The testbench simulated last in this run's project (`key`, its build
   * key), and for a saved project in the web view's storage: Simulate runs
   * it again when nothing else picks one (simulateChoice.ts).
   */
  let simulatedLast = $state<{ key: string; testbench: string } | null>(null);
  /** What Simulate does now, for the toolbar, the menus and runTask. */
  function simulationChoice(p: WorkingProject): SimulateChoice {
    const key = buildKey(p);
    const last =
      simulatedLast?.key === key ? simulatedLast.testbench : p.dir ? loadSimulated(p.dir) : null;
    return simulateChoice(
      p.files.map((f) => f.name),
      activeFile,
      last,
    );
  }
  /** Several testbenches and none picked: Simulate asks which one. */
  let testbenchPicker = $state<string[] | null>(null);

  /**
   * Runs a build, upload, test or simulation. `testbench` picks a single
   * testbench for "test" and "simulate". `device` is the device Upload
   * uses, once the user chose one (null: the only one that fits). `alone` is
   * for the diagram of a Wizards file's module: that module's text alone, and
   * its example values.
   */
  async function runTask(
    task: Task,
    testbench: string | null = null,
    device: string | null = null,
    driver: UploadDriver = NO_DRIVER,
    alone: { text: string; parameters: Record<string, string> } | null = null,
  ) {
    if (!project || running) return;
    if (!ready) {
      fileError = "The FPGA tools aren't ready yet.";
      return;
    }
    if (!project.board) {
      fileError = "Select a board first (in the toolbar).";
      return;
    }
    const p = project;
    const board = project.board;
    /** Upload stopped to ask for the board's driver or udev rule. */
    let askingDriver = false;
    /** The design was built with disable_xilinx_compression. */
    let notCompressed = false;
    /** Debug programs the board as Upload does (device, driver). */
    const programs = task === "upload" || task === "debug";
    // Upload and Debug end the open debug session (the backend closes it).
    if (programs) debugging = false;
    const boardInfo = boards.find((b) => b.id === board) ?? null;
    const variant = boardInfo ? toStore(boardInfo, p.variant) : p.variant;
    if (task === "test" && testbenches(p).length === 0) {
      fileError =
        "This project has no testbenches. Testbench file names end with _tb.v or _tb.sv.";
      return;
    }
    if (task === "simulate") {
      if (!testbench) {
        const choice = simulationChoice(p);
        if (choice.kind === "none") {
          fileError =
            "This project has no testbenches. Testbench file names end with _tb.v or _tb.sv.";
          return;
        }
        if (choice.kind === "ask") {
          testbenchPicker = choice.testbenches;
          return;
        }
        testbench = choice.testbench;
      }
      simulatedLast = { key: buildKey(p), testbench };
      if (p.dir) saveSimulated(p.dir, testbench);
    }
    fileError = null;
    // The module to draw: runTask's testbench, for a diagram.
    if (task === "diagram") diagramModule = testbench ?? "main";
    running = task;
    taskStep = null;
    status = { text: runningText(task), kind: "info" };
    clearConsole();
    showOutput("command");
    const which = testbench ? ` (${testbench})` : "";
    const summary = boardInfo ? variantSummary(boardInfo, variant) : "";
    log(
      `${VERB[task]} ${p.name}${which} for ${boardName(board)}${summary ? ` (${summary})` : ""}…`,
    );
    const custom = boardInfo ? customOutputLine(boardInfo) : null;
    if (custom) log(custom);
    try {
      const outcome = await backend.runTask(
        task,
        testbench,
        buildKey(p),
        copySource(p),
        p.dir,
        filesForSave(p).map((f) => (alone && f.name === WIZARDS_FILE ? { ...f, text: alone.text } : f)),
        board,
        variant,
        p.build,
        programs ? device : null,
        (event) => {
          if (event.kind === "line") logLineEvent(event);
          else if (event.kind === "status")
            status = { text: event.text ?? runningText(task), kind: "info" };
          else taskStep = { message: event.message, percent: event.percent };
        },
        programs ? driver : NO_DRIVER,
        task === "debug" ? debugPort : null,
        alone?.parameters ?? null,
      );
      taskStep = null;
      if (project !== p) return; // Another project was opened meanwhile.
      if (task === "test") log("", ...testbenchLines(outcome));
      // The report is always the last build's: a failed or stopped build
      // has none, so the previous one's goes (Upload's report is its
      // build's, even when programming fails).
      if (task === "build" || programs || task === "report") {
        buildReport = null;
        buildReportOpen = false;
      }
      if (outcome.report) {
        // Only the project's checks failed (its clocks, or its warnings,
        // treated as errors): the design built, so its report shows.
        const checksFailed = outcome.action === "fix_clocks" || outcome.action === "fix_warnings";
        if ((outcome.ok || checksFailed) && outcome.report.lines.length) {
          log("", ...outputReport(outcome.report));
          logLinks("Only the main resources are shown here. Full report: Board Utilization", [
            { text: "Board Utilization", opens: "report" },
          ]);
          if (checksFailed)
            logLinks("To change the checks: Project Settings", [{ text: "Project Settings", opens: "settings" }]);
        }
        // Not a debug build's, whose clocks the debugger slows down.
        if (task !== "debug") lastClocks = { board, clocks: outcome.report.clocks };
        const when = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        const boardName = boards.find((b) => b.id === board)?.description ?? board;
        buildReport = { report: outcome.report, title: `${p.name} · ${boardName} · ${when}` };
        if (task === "report" && (outcome.ok || checksFailed)) buildReportOpen = true;
      }
      if (programs && needsDriver(outcome)) {
        // Not a failure: Upload goes on once the user agrees to the driver
        // or udev rule (asked once this run is over, so Upload can run
        // again). The answer ends the output (offerUploadDriver), so no
        // "Ready." before it.
        // What it needs, in Logix Engine's words ("a udev rule", "the
        // WinUSB driver").
        const needs = outcome.driverDevice?.driver.label || "a driver";
        status = { text: `The board needs ${needs} first.`, kind: "info" };
        askingDriver = true;
        uploadAsking = true;
        setTimeout(() => offerUploadDriver(outcome, task), 0);
        return;
      }
      if (programs && needsDeviceChoice(outcome)) {
        // Not a failure: Upload goes on once the user picks a device.
        devicePicker = { board, devices: outcome.devices, task };
        status = { text: "Choose the device to upload to.", kind: "info" };
        return;
      }
      notCompressed =
        !!outcome.report && !!boardInfo?.fpga?.compressed && p.build.disableXilinxCompression;
      if (task === "debug") debugging = outcome.ok && !!outcome.debugSession;
      showCommandProblems(outcome.diagnostics, outcome.checkedFiles);
      if (!outcome.ok && !outcome.cancelled) showOutput("error");
      status = {
        text: outcomeText(task, outcome),
        kind: outcome.ok ? "ok" : outcome.cancelled ? "info" : "error",
      };
      if (task === "debug" && outcome.action === "choose_debug_uart")
        setTimeout(() => askDebugUart(p, outcome.uartPorts ?? []), 0);
      const first =
        outcome.ok || outcome.cancelled || outcome.action === "fix_clocks"
          ? null
          : firstLocated(outcome.diagnostics);
      if (first?.file && first.line && findFile(p, first.file)) {
        activeFile = first.file;
        revealLine(first.file, first.line);
      }
    } catch (e) {
      const err = toUserError(e);
      status = { text: err.message, kind: "error" };
      log(`Error: ${err.details}`);
      showOutput("error");
    } finally {
      running = null;
      systemInfoRefresh++;
      taskStep = null;
      if (project === p) {
        // Last, or a long upload's lines would scroll it away.
        if (notCompressed) log("", `\x1b[33m${NOT_COMPRESSED}\x1b[0m`);
        if (askingDriver && status) log(status.text);
        else logDone();
      }
    }
  }

  // ---- Project and editor ----

  let editor = $state<Editor | null>(null);
  let project = $state<WorkingProject | null>(null);
  let activeFile = $state(MAIN_FILE);
  /** For Go Back and Go Forward (`go`). */
  let places = $state.raw(NO_PLACES);
  /** The code is moving the cursor: where it ends is recorded, not the way. */
  let going = false;
  /** Short error from a file operation, shown in a dismissible banner. */
  let fileError = $state<string | null>(null);
  /** Set while a file operation (with its dialogs) is in progress. */
  let busy = false;

  const dirty = $derived(project !== null && isDirty(project));

  /**
   * The folder whose boards folder holds the project's own boards:
   * the project's (or, for a new project, the example it starts from).
   * The file is edited outside Logix IDE; its path goes with every engine call
   * that deals with boards, and Logix Engine reads it from disk.
   */
  const boardsFolder = $derived(project ? copySource(project) : null);
  /** Whether the project is saved: its boards folder then reads as its full path. */
  const boardsSaved = $derived(!!project?.dir);
  /** boards folder as last seen on disk: its folder and stamp (null without the file). */
  let boardsSeen = $state<{ folder: string | null; stamp: string | null } | null>(null);
  /** The problems Logix Engine found in boards folder (null if none). */
  let boardsProblem = $state<ProjectBoards["problem"]>(null);

  /** Notices boards folder being added, changed or removed on disk. */
  async function checkCustomBoards() {
    const folder = boardsFolder;
    let stamp: string | null;
    try {
      stamp = await backend.customBoardsStamp(folder);
    } catch {
      return;
    }
    if (folder !== boardsFolder) return;
    const seen = untrack(() => boardsSeen);
    if (seen && seen.folder === folder && seen.stamp === stamp) return;
    boardsSeen = { folder, stamp };
  }

  // Edited outside Logix IDE: check the file every second while the window
  // has the focus, and when it gets it back (as for connected devices).
  $effect(() => {
    void boardsFolder; // At once for another project.
    if (!ready) return;
    untrack(checkCustomBoards);
    const timer = setInterval(() => {
      if (document.hasFocus()) checkCustomBoards();
    }, 1000);
    window.addEventListener("focus", checkCustomBoards);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", checkCustomBoards);
    };
  });

  // The project's own boards, as Logix Engine reads them, for the board
  // list. A file with problems lists them in the console (at line and
  // column, once per change) and gets a line in the board list; its boards
  // are left out until it's fixed.
  $effect(() => {
    const seen = boardsSeen;
    if (!ready || !seen) return;
    if (seen.stamp === null) {
      projectBoards = [];
      boardsProblem = null;
      return;
    }
    backend
      .projectBoards(seen.folder, boardsSaved)
      .then((found) => {
        if (boardsSeen !== seen) return;
        const before = untrack(() => boardsProblem);
        projectBoards = found.boards;
        boardsProblem = found.problem;
        if (found.problem && JSON.stringify(found.problem) !== JSON.stringify(before)) {
          notice(
            `The ${BOARDS_FOLDER_NAME} has problems; its boards are left out until they're fixed:`,
            ...boardsProblemLines(found.problem),
          );
        } else if (!found.problem && before) {
          notice(`The ${BOARDS_FOLDER_NAME} has no problems now.`);
        }
      })
      .catch((e) => {
        if (boardsSeen !== seen) return;
        projectBoards = [];
        notice(`Couldn't read the boards in the ${BOARDS_FOLDER_NAME}: ${toUserError(e).message}`);
      });
  });
  /**
   * No project open (first start, or after Close Project): the editor area
   * shows the start screen. The toolbar still has a board, `homeBoard`
   * (the last one chosen), which New Project and the examples use.
   */
  const welcome = $derived(project === null);
  let homeBoard = $state<string | null>(null);
  /** The variant of `homeBoard` ({} for its default). */
  let homeVariant = $state<Variant>({});
  /** The board in the toolbar: the project's, or else `homeBoard`. */
  const currentBoard = $derived(project ? project.board : homeBoard);

  // ---- Serial Monitor (the bottom pane's second tab) ----

  /** The bottom pane's tab: the output, the Serial Monitor or Find. */
  let bottomTab = $state<"output" | "serial" | "find">("output");
  /** Whether the Serial Monitor was ever shown: it stays open from then on. */
  let serialStarted = $state(false);
  /** The speed with no project (a project saves its own). */
  let homeBaud = $state(115200);
  const serialBaud = $derived(project ? (project.serialBaud ?? 115200) : homeBaud);
  function setSerialBaud(baud: number) {
    // Like the variant: saved with the project, not a change to the design.
    if (project) project.serialBaud = baud === 115200 ? null : baud;
    else homeBaud = baud;
  }
  function showSerialMonitor() {
    if (!consoleVisible) setConsoleVisible(true);
    bottomTab = "serial";
    serialStarted = true;
  }

  // ---- Find (the bottom pane's third tab, while it's open) ----

  let findOpen = $state(false);
  let findPane = $state<ReturnType<typeof FindPane>>();
  let findScope = $state<Scope>("file");
  /** What the bottom pane showed before Find, to go back to. */
  let beforeFind: { tab: "output" | "serial"; hidden: boolean } = { tab: "output", hidden: false };

  function showFindTab() {
    if (bottomTab !== "find" || !consoleVisible)
      beforeFind = { tab: bottomTab === "find" ? beforeFind.tab : bottomTab, hidden: !consoleVisible };
    if (!consoleVisible) setConsoleVisible(true);
    findOpen = true;
    bottomTab = "find";
  }

  /** Edit > Find and Replace (this file), Find in Files and Replace in Files
   *  (the project): for the text selected in the editor, if any. Each shows or
   *  hides the Replace row; null leaves it as it is. */
  async function find(scope: Scope, replace: boolean | null = false) {
    if (!project) return;
    // The Wizards page hides the editor, and with it any selection.
    const selected =
      activeFile === WIZARDS_FILE || pinFormShown ? null : (editor?.selectedText() ?? null);
    // Its matches are in the text.
    if (pinFormShown && scope === "file") pinView = "text";
    findScope = scope;
    showFindTab();
    await tick();
    findPane?.open(selected, replace);
  }

  async function closeFind() {
    findOpen = false;
    findPane?.closed();
    if (bottomTab === "find") {
      bottomTab = beforeFind.tab;
      if (beforeFind.hidden) setConsoleVisible(false);
    }
    // After the Serial Monitor, which takes the focus a tick after it's shown:
    // what's typed next is for the code, not for the board.
    await tick();
    await tick();
    editor?.focus();
  }

  const mac = navigator.platform.startsWith("Mac");

  /**
   * Find's keys: ⌘F (Ctrl+F) for this file, with Shift for the project, and F3
   * or ⌘G for the next match, with Shift for the previous one. ⌘F is Edit >
   * Find's shortcut too: on macOS the page gets the key first, elsewhere the
   * menu, which sends it on (onMenu). Always handled here, so the web view's
   * own search never opens.
   */
  function onFindKey(e: KeyboardEvent) {
    if (e.defaultPrevented || e.isComposing || e.altKey) return;
    const key = e.key.toLowerCase();
    const command = mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
    if (key === "f" && command) {
      e.preventDefault();
      closePopups();
      if (project && makeRoom()) find(e.shiftKey ? "project" : "file");
    } else if (key === "f3" || (key === "g" && command)) {
      e.preventDefault();
      closePopups();
      if (!project || !makeRoom()) return;
      if (findOpen && bottomTab === "find" && consoleVisible) findPane?.step(e.shiftKey ? -1 : 1);
      else find(findOpen ? findScope : "file", null);
    } else if (
      // From the code too, as its search bar did; a project's list stays.
      key === "escape" && findOpen && findScope === "file" &&
      bottomTab === "find" && consoleVisible && editor?.hasFocus()
    ) {
      e.preventDefault();
      closeFind();
    }
  }

  // It searches a project: closing it closes the search.
  $effect(() => {
    if (project === null) {
      findOpen = false;
      if (untrack(() => bottomTab) === "find") bottomTab = "output";
    }
  });

  /** Shows a match in its file; one in the Wizards file, its module. */
  async function showMatch(match: Match, focus: boolean) {
    if (!project || !findFile(project, match.file)) return;
    activeFile = match.file;
    if (match.file === pinFile && pinView === "form") {
      pinView = "text";
      await tick();
    }
    going = true;
    editor?.revealMatch(match, focus && match.file !== WIZARDS_FILE);
    going = false;
    places = moved(places, { file: match.file, line: match.line, column: match.column, match: true });
    if (match.file === WIZARDS_FILE) await showWizardsLine(match.line, false);
  }

  function replaceFound(found: FileMatches[], text: (match: Match) => string): Replaced[] {
    const replaced: Replaced[] = [];
    for (const { file, matches } of found) {
      const result = editor?.replaceMatches(file, matches, text);
      if (!result) continue;
      onEdit(file, result.after);
      replaced.push({ file, ...result });
    }
    return replaced;
  }

  // ---- Rename (F2): a name everywhere it's used ----

  /** The box at the name: the uses found, or why it can't be renamed. */
  let renaming = $state.raw<{
    /** The box's title when it only says a reason; Rename's without it. */
    title?: string;
    at:
      | { file: string; line: number; column: number; engineColumn: number }
      // A port in the pin file's form, asked for on this row of it.
      | { port: string; row: string };
    found: NameUses | null;
    reason: string;
    problem: string | null;
  } | null>(null);
  /** The renames made in this project, for Undo and Redo. */
  let pastRenames = $state.raw<Renamed[]>([]);
  let changingRename = false;
  /** Each question to the engine, so a late answer doesn't replace a newer one's. */
  let renameAsked = 0;

  function askUses(at: NonNullable<typeof renaming>["at"], newName: string | null) {
    return backend.findNameUses(
      project!.files.map(({ name, text }) => ({ name, text })),
      "port" in at ? { port: at.port } : { file: at.file, line: at.line, column: at.engineColumn },
      newName,
      settingsClocks(),
      pinExtension,
    );
  }

  /** The clocks Project Settings knows: those with targets, and the last build's. */
  function settingsClocks(): string[] {
    const built = lastClocks?.clocks.map((c) => c.name) ?? [];
    return [...new Set([...Object.keys(project!.build.clocks), ...built])];
  }

  async function renameName() {
    if (!project || !menuState.rename) return;
    if (pinFormShown) return renamePort(pinForm?.chosenPort() ?? null);
    const name = editor?.nameAtCursor();
    if (!name) {
      // In a box at the cursor: the status bar is easy to miss.
      const cursor = editor?.cursorPlace();
      if (!cursor) return;
      renameAsked++;
      editor?.showCursor();
      renaming = {
        at: { file: activeFile, ...cursor, engineColumn: 0 },
        found: null,
        reason: "Click the name you want to rename in the code, then choose Rename again.",
        problem: null,
      };
      return;
    }
    const at = {
      file: activeFile,
      line: name.line,
      column: name.column,
      engineColumn: renames.columnOf(name.lineText, name.column),
    };
    const asked = ++renameAsked;
    let found: NameUses | null = null;
    let reason = "";
    try {
      found = await askUses(at, null);
    } catch (e) {
      reason = toUserError(e).message;
    }
    if (asked !== renameAsked || !project || activeFile !== at.file) return;
    editor?.showCursor();
    renaming = { at, found, reason, problem: null };
    if (found) showNewName(found.name);
  }

  function definitionOf(p: WorkingProject, file: string, name: NameInCode): Promise<Definition> {
    return definitionIn(
      p.files.map(({ name, text }) => ({ name, text })),
      file,
      name,
    );
  }

  function definitionIn(files: { name: string; text: string }[], file: string, name: NameInCode): Promise<Definition> {
    const column = renames.columnOf(name.lineText, name.column);
    return backend.findDefinition(files, { file, line: name.line, column });
  }

  /** The same over the code a Code Wizard makes, which isn't the project's. */
  async function declarationIn(files: { name: string; text: string }[], file: string, name: NameInCode) {
    return prefs?.liveChecking && prefs.hoverInfo ? definitionIn(files, file, name) : null;
  }

  function showDefinition(found: Definition) {
    const line = project && findFile(project, found.file)?.text.split("\n")[found.line - 1];
    jumpTo(found.file, found.line, renames.offsetIn(line ?? "", found.column));
  }

  /** What the editor shows over a name (Settings > Show info when hovering). */
  async function declarationOf(file: string, name: NameInCode): Promise<Definition | null> {
    if (!project || !prefs?.liveChecking || !prefs.hoverInfo) return null;
    return definitionOf(project, file, name);
  }

  /** Go to Definition: the declaration of the name at the cursor, in any of
   *  the project's files as they are now, or a box there that says why not. */
  async function goToDefinition() {
    if (!project || !menuState.definition) return;
    const p = project;
    const file = activeFile;
    const name = editor?.nameAtCursor();
    const at = name ?? editor?.cursorPlace();
    if (!at) return;
    const asked = ++renameAsked;
    let reason = "Click a name in the code, then choose Go to Definition again.";
    if (name) {
      try {
        const found = await definitionOf(p, file, name);
        if (asked !== renameAsked || project !== p || activeFile !== file) return;
        showDefinition(found);
        return;
      } catch (e) {
        reason = toUserError(e).message;
      }
    }
    if (asked !== renameAsked || project !== p || activeFile !== file) return;
    editor?.showCursor();
    renaming = {
      title: "Go to Definition",
      at: { file, line: at.line, column: at.column, engineColumn: 0 },
      found: null,
      reason,
      problem: null,
    };
  }

  /** Rename of a port in the pin file's form: its right-click menu, or F2
   *  on the row last clicked (null when none was). */
  async function renamePort(at: { port: string; row: string } | null) {
    if (!project) return;
    const asked = ++renameAsked;
    let found: NameUses | null = null;
    let reason = "Click the port you want to rename, then choose Rename again.";
    if (at) {
      try {
        found = await askUses(at, null);
      } catch (e) {
        reason = toUserError(e).message;
      }
    }
    if (asked !== renameAsked || !project || !pinFormShown) return;
    const row = at ?? pinForm?.firstPort();
    if (row) renaming = { at: row, found, reason, problem: null };
  }

  /** The new name at its places in the shown file. */
  function showNewName(newName: string) {
    if (!project || !renaming?.found) return;
    const { found, at } = renaming;
    if ("port" in at) return;
    const places = renames.matchesOf(project.files, found.name, found.uses);
    editor?.setRename(places?.get(at.file) ?? [], newName || found.name);
  }

  async function checkNewName(newName: string) {
    if (!renaming?.found) return;
    showNewName(newName);
    const asked = ++renameAsked;
    let problem: string | null;
    try {
      problem = (await askUses(renaming.at, newName)).problem ?? null;
    } catch (e) {
      problem = toUserError(e).message;
    }
    if (asked === renameAsked && renaming) renaming = { ...renaming, problem };
  }

  /** Back to the code, or to the form in its place. */
  function focusShown() {
    if (pinFormShown) pinForm?.focus();
    else editor?.focus();
  }

  function closeRename(refocus: boolean) {
    renameAsked++;
    renaming = null;
    editor?.setRename(null);
    if (refocus) focusShown();
  }

  async function applyRename(newName: string) {
    if (!project || !renaming?.found) return;
    const { at } = renaming;
    const name = renaming.found.name;
    if (newName === name) return closeRename(true);
    // Asked again, on the files as they are now.
    const asked = ++renameAsked;
    const clocks = settingsClocks();
    let found: NameUses;
    try {
      found = await askUses(at, newName);
    } catch (e) {
      if (asked === renameAsked && renaming)
        renaming = { ...renaming, problem: toUserError(e).message };
      return;
    }
    if (asked !== renameAsked || !renaming || !project) return;
    const matches = renames.matchesOf(project.files, name, found.uses);
    if (found.problem || found.name !== name || !matches) {
      const problem = found.problem ?? "The files changed. Close this and try again.";
      renaming = { ...renaming, problem };
      return;
    }
    const done: Renamed = {
      name,
      newName,
      files: [...matches].map(([file, places]) => {
        const before = findFile(project!, file)!.text;
        return { file, before, after: renames.replaceIn(before, places, newName) };
      }),
      clocks: clocks
        .map((before, i) => ({ before, after: found.nets[i] ?? before }))
        .filter((c) => c.after !== c.before),
    };
    closeRename(false);
    if ("port" in at) pinForm?.portRenamed(name, newName);
    changingRename = true;
    const tabs = new Set(tabFiles(project.files).map((f) => f.name));
    for (const { file, after } of done.files) {
      // The cursor stays at the name; the others (debug.toml, a waveform
      // view) aren't in the editor.
      if (tabs.has(file)) editor?.replaceMatches(file, matches.get(file)!, () => newName);
      onEdit(file, after);
    }
    changingRename = false;
    renameClocks(done, "after");
    pastRenames = [...pastRenames, done];
    if (!isBusy)
      status = {
        text: `Renamed ${name} to ${newName}: ${renames.placesText(found.uses)}.`,
        kind: "ok",
        renamed: done,
      };
    focusShown();
  }

  /** Project Settings' clocks follow a rename: their targets, and the last
   *  build's, which the window lists. */
  function renameClocks(r: Renamed, to: "before" | "after") {
    if (!project) return;
    const now = (clock: string) => renames.renameClock(clock, r, to);
    const targets = Object.entries(project.build.clocks);
    if (targets.some(([clock]) => now(clock) !== clock)) {
      project.build.clocks = Object.fromEntries(targets.map(([clock, t]) => [now(clock), t]));
    }
    if (lastClocks) {
      lastClocks = { ...lastClocks, clocks: lastClocks.clocks.map((c) => ({ ...c, name: now(c.name) })) };
    }
  }

  /** Takes a rename back, or makes it again, in all its files. */
  function setRenamed(r: Renamed, to: "before" | "after") {
    if (!project) return;
    changingRename = true;
    const tabs = new Set(tabFiles(project.files).map((f) => f.name));
    for (const f of r.files) {
      if (findFile(project, f.file)?.text === f[to]) continue;
      if (tabs.has(f.file)) editor?.replaceText(f.file, f[to]);
      onEdit(f.file, f[to]);
    }
    changingRename = false;
    renameClocks(r, to);
    if (isBusy) return;
    status =
      to === "before"
        ? { text: `Undid the rename of ${r.name} to ${r.newName}.`, kind: "ok" }
        : { text: `Renamed ${r.name} to ${r.newName} again.`, kind: "ok", renamed: r };
  }

  /** The status line's Undo: while the files are as its rename left them. */
  const undoRename = $derived(
    project && !isBusy && status?.renamed && renames.filesAre(project.files, status.renamed, "after")
      ? status.renamed
      : null,
  );

  $effect(() => {
    void project;
    pastRenames = [];
  });
  // Another file shown, or another project: the box is at a name no more.
  $effect(() => {
    void activeFile;
    void project;
    untrack(() => {
      if (renaming) closeRename(false);
    });
  });

  function undoReplaced(replaced: Replaced[]) {
    for (const { file, before } of replaced) {
      editor?.replaceText(file, before);
      onEdit(file, before);
    }
  }

  /** The toolbar board's catalog entry (null if the engine doesn't list it). */
  const currentBoardInfo = $derived(boards.find((b) => b.id === currentBoard) ?? null);
  /** The toolbar board's variant, as stored ({} for its default). */
  const currentVariant = $derived<Variant>(project ? project.variant : homeVariant);
  /** The current board's pin file extension, e.g. "pcf" (null if unknown). */
  const pinExtension = $derived(
    boards.find((b) => b.id === currentBoard)?.pinExtension ?? null,
  );
  /** The start screen's recent projects (folders). */
  let recents = $state<string[]>([]);
  /** Whether Verify and Upload can be started now. */
  const canRun = $derived(
    ready && project !== null && running === null && activity === null,
  );
  /**
   * The toolbar's task buttons: off as canRun says, except during a
   * download, when they look as usual and wait (toolbarWait): the menus
   * stay greyed out, but nothing on the main screen does (the user's
   * decision, 2026-12-17).
   */
  const toolbarOn = $derived(
    downloading ? project !== null && running === null && activity === null : canRun,
  );
  /** A toolbar button's hover text: its own, or during a download, that it waits. */
  function toolbarTitle(title: string): string {
    return downloading ? `${title.split(":")[0]}: a${WAIT_HINT.slice(1)}` : title;
  }
  /**
   * A toolbar button or the board picker clicked during a download: starts
   * nothing and says why in the status line; else does its action.
   */
  function toolbarWait(action: () => unknown) {
    if (!downloading) {
      action();
      return;
    }
    // For a moment, in place of the download's line, which then shows again.
    waitNote = WAIT_HINT;
    clearTimeout(waitNoteTimer);
    waitNoteTimer = setTimeout(() => (waitNote = null), 3000);
  }
  /** The status line's text for a moment after such a click (toolbarWait). */
  let waitNote = $state<string | null>(null);
  let waitNoteTimer: ReturnType<typeof setTimeout> | undefined;

  /**
   * What the menus can act on now: Auto Format only in Verilog tabs (pin
   * files have no formatter), Comment/Uncomment in Verilog and pin files
   * (each with its line comment), Run Tests with testbenches, Simulate
   * with one to run.
   */
  /**
   * The Wizards for the project's board and variant (Project > Add Wizard Module),
   * asked again when they change or the project's own boards do. Empty
   * until Logix Engine answers, and without a project.
   */
  let wizards = $state<WizardList>({ groups: [], wizards: [] });
  /** The Wizard whose dialog is open. */
  let wizardOpen = $state<WizardInfo | null>(null);
  /** With the Wizards page's Edit: the Wizard's code it replaces, and its file. */
  let wizardEditing = $state<{ file: string; code: WizardCode } | null>(null);
  /** Counts the Wizard dialog's openings, so choosing one again starts it afresh. */
  let wizardOpened = $state(0);
  /** Opens a Wizard's dialog, afresh, with the code it edits (or none). */
  function openWizard(wizard: WizardInfo, editing: { file: string; code: WizardCode } | null) {
    wizardEditing = editing;
    wizardOpen = wizard;
    wizardOpened++;
  }
  /**
   * The Wizards file's modules other than the one being edited, for the
   * Wizard dialog's warning that Add or Update turns off a module of the
   * same name. Listed again when the dialog opens or the file changes.
   */
  let wizardOthers = $state<{ name: string; on: boolean }[]>([]);
  /** Whether the module being edited is on: Update keeps it on or off. */
  let wizardEditedOn = $state(true);
  $effect(() => {
    const text = wizardOpen ? wizardsText : null;
    const editingLine = wizardEditing?.code.first_line;
    if (text === null) {
      wizardOthers = [];
      return;
    }
    let current = true;
    backend
      .editWizardsFile(text, "list")
      .then((list) => {
        if (!current) return;
        wizardOthers = list.modules
          .filter((m) => m.code.first_line !== editingLine)
          .map((m) => ({ name: m.module_name, on: m.on }));
        wizardEditedOn = list.modules.find((m) => m.code.first_line === editingLine)?.on ?? true;
      })
      .catch(() => {
        // The Wizards page shows the file's problem; the dialog just doesn't warn.
        if (current) wizardOthers = [];
      });
    return () => {
      current = false;
    };
  });
  /** Closes the Wizard dialog (also when another project opens or this one closes). */
  function closeWizard() {
    wizardOpen = null;
    wizardEditing = null;
  }
  /** Simulate's choice now (null without a project). */
  const simulation = $derived(project ? simulationChoice(project) : null);
  // ---- The pin file's two views, one at a time (the user's choice,
  // 2026-12-25): a form (lib/PinForm.svelte) and its text. The text is the
  // only copy, in the editor even while the form shows: Logix Engine makes
  // the form's edits in it, so Undo, saving and builds work the same.

  /** The pin file builds use: the first of the board's kind (null if none). */
  const pinFile = $derived(
    project && pinExtension
      ? (project.files.find(
          (f) => fileRole(f.name, mainFile(project!), pinExtension) === "pins",
        )?.name ?? null)
      : null,
  );
  const PIN_VIEW_KEY = "logix-ide-pin-view";
  /** The view the pin file's tab shows. The user's choice is kept; showing a
   *  line of the text (a problem, a match) isn't one. */
  let pinView = $state<"form" | "text">(savedPinView());
  function savedPinView(): "form" | "text" {
    try {
      return localStorage.getItem(PIN_VIEW_KEY) === "text" ? "text" : "form";
    } catch {
      return "form";
    }
  }
  async function choosePinView(view: "form" | "text") {
    pinView = view;
    try {
      localStorage.setItem(PIN_VIEW_KEY, view);
    } catch {
      // Not kept, then.
    }
    await tick();
    if (view === "text") editor?.focus();
  }
  let pinForm = $state<ReturnType<typeof PinForm>>();
  /** Right-click menu on a port of the form. */
  let portMenu = $state<{ port: string; row: string; x: number; y: number } | null>(null);
  $effect(() => onClosePopups(() => (portMenu = null)));
  /** How the pins are, from the form. */
  let pinSummary = $state({ text: "", ok: true });
  /** The pin file's tab is shown, and can be a form. */
  const pinTab = $derived(ready && project !== null && activeFile === pinFile && !!currentBoard);
  const pinFormShown = $derived(pinTab && pinView === "form" && !welcome);
  const pinText = $derived(project && pinFile ? (findFile(project, pinFile)?.text ?? "") : "");
  /** What the design's ports depend on: its files and its macros. */
  const pinDesign = $derived(
    pinFormShown && project
      ? JSON.stringify([
          project.files
            .filter((f) => isHdlSource(f.name) && !isTestbench(f.name))
            .map((f) => [f.name, f.text]),
          project.build,
        ])
      : "",
  );
  /** The board, its variant and the project's own boards. */
  const pinBoard = $derived(
    JSON.stringify([currentBoard, currentVariant, boardsFolder, boardsSeen?.stamp ?? null]),
  );

  /** Puts Logix Engine's new text in the pin file, as one edit. */
  function setPinText(text: string) {
    if (!pinFile) return;
    editor?.replaceText(pinFile, text);
    onEdit(pinFile, text);
  }

  /** The keys of Undo and Redo while the pin file's form or the Code Wizards
   *  page hides the editor. */
  function onUndoKey(e: KeyboardEvent) {
    if (!(pinFormShown || (project && activeFile === WIZARDS_FILE)) || e.defaultPrevented || e.altKey) return;
    if (!(mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey)) return;
    const key = e.key.toLowerCase();
    if (key !== "z" && !(key === "y" && !mac)) return;
    // A text field has an Undo of its own.
    const at = document.activeElement;
    if (at instanceof HTMLInputElement || at instanceof HTMLTextAreaElement) return;
    e.preventDefault();
    undoShown(key === "z" && !e.shiftKey);
  }

  /** Undoes or redoes in the file shown, also behind its form or page. */
  function undoShown(back: boolean) {
    // A rename that isn't in the pin file (a port with no pin) is undone too.
    if (back && pinFormShown && undoRename && !undoRename.files.some((f) => f.file === pinFile)) {
      setRenamed(undoRename, "before");
    } else if (!editor?.undoEdit(back)) {
      status = { text: back ? "Nothing to undo." : "Nothing to redo.", kind: "info" };
    }
  }

  // ---- The menus ----

  const menuState = $derived<MenuState>({
    project: project !== null,
    formattable: project !== null && isHdlSource(activeFile),
    comment:
      project !== null &&
      !pinFormShown &&
      (isHdlSource(activeFile) || pinComment(activeFile) !== null),
    definition: project !== null && activeFile !== WIZARDS_FILE && isHdlSource(activeFile),
    back: project !== null && canStep(places, -1),
    forward: project !== null && canStep(places, 1),
    rename:
      project !== null &&
      activeFile !== WIZARDS_FILE &&
      (isHdlSource(activeFile) || pinComment(activeFile) !== null),
    testbenches: project !== null && testbenches(project).length > 0,
    simulate: project !== null && testbenches(project).length > 0,
    testbenchOpen: project !== null && isTestbench(activeFile),
    moduleOpen: cursorModule(0) !== null,
    variantMenus: variantMenus(currentBoardInfo, currentVariant),
    wizardMenus: project ? wizardMenus(wizards) : [],
  });

  // Asks for the Wizards again for another board, variant or boards file.
  $effect(() => {
    const board = currentBoard;
    const variant = currentVariant;
    const folder = boardsFolder;
    const saved = boardsSaved;
    void boardsSeen?.stamp; // The project's own boards changed.
    if (!ready || !project || !board) {
      wizards = { groups: [], wizards: [] };
      wizardsLoading = false;
      return;
    }
    let current = true;
    wizardsLoading = true;
    backend
      .getWizards(board, variant, folder, saved)
      .then((found) => {
        if (current) wizards = found;
      })
      .catch((e) => {
        if (!current) return;
        wizards = { groups: [], wizards: [] };
        notice(`Couldn't list the Code Wizards: ${toUserError(e).message}`);
      })
      .finally(() => {
        if (current) wizardsLoading = false;
      });
    return () => {
      current = false;
    };
  });

  /** Project > Add Wizard Module's submenus: one per group, in the engine's order. Items
   * drop a trailing " Wizard" from the name ("PLL", not "PLL Wizard"): the
   * menu above them already says Wizards. */
  function wizardMenus(list: WizardList) {
    return list.groups
      .map((g) => ({
        label: g.name,
        items: list.wizards
          .filter((w) => w.group === g.id)
          .map((w) => ({ id: w.id, label: w.name.replace(/ Wizard$/, ""), enabled: w.available })),
      }))
      .filter((g) => g.items.length > 0);
  }

  /**
   * The Wizard dialog's Update (from the Wizards page's Edit): the Wizard's
   * new code in place of its old block in the Wizards file. Asks first when the old code was changed by hand.
   * Resolves with the Wizard dialog's status line.
   */
  async function replaceWizardCode(text: string): Promise<{ text: string; error?: boolean } | null> {
    const editing = wizardEditing;
    const file = editing && project ? findFile(project, editing.file) : null;
    if (!editing || !file || file.name !== WIZARDS_FILE) {
      return { text: `${WIZARDS_FILE} is no longer in the project.`, error: true };
    }
    const { code } = editing;
    if (code.edited) {
      const ok = await backend.askConfirm(
        "Update code changed by hand?",
        `The ${code.name}'s code in ${file.name} was changed since the Wizard made it. Update drops those changes.`,
        "Update",
      );
      if (!ok) return { text: "Not updated." };
    }
    return replaceInWizardsFile(file.text, code, text);
  }

  // ---- The Wizards file, wizards.sv: every Wizard module of the project,
  // as marked blocks, in one SystemVerilog file that builds as it is. Its
  // tab shows the Wizards page (lib/WizardsPage.svelte), never its text
  // (the user's decision, 2026-12-14: an external viewer shows the raw
  // file). Logix Engine's edit_wizards_file makes every change; Logix
  // IDE only writes the text it gives back, as one edit.

  /** The Wizards file's text, or null without one. */
  const wizardsText = $derived(project ? (findFile(project, WIZARDS_FILE)?.text ?? null) : null);

  /** Puts Logix Engine's new text in the Wizards file, as one edit. */
  function setWizardsText(text: string) {
    editor?.replaceText(WIZARDS_FILE, text);
    onEdit(WIZARDS_FILE, text);
  }

  /** The Wizards page's pointer to the module just added or updated (its place in the file). */
  let wizardsChanged = $state<{ index: number; seq: number; line: number | null } | null>(null);
  function pointToWizardsModule(index: number, line: number | null = null) {
    wizardsChanged = { index, seq: (wizardsChanged?.seq ?? 0) + 1, line };
  }

  /**
   * Points to the module at a line of the Wizards file: a match of Find in
   * Project, or, with `view`, the target of Go to source or of a link in the
   * output, whose code opens at that line (the user's decision, 2026-12-27).
   */
  async function showWizardsLine(line: number, view: boolean) {
    const text = wizardsText;
    if (text === null) return;
    try {
      const { modules } = await backend.editWizardsFile(text, "list");
      // Changed or left meanwhile.
      if (text !== wizardsText || activeFile !== WIZARDS_FILE) return;
      const m = modules.find((m) => m.code.first_line <= line && line <= m.code.last_line);
      if (m) pointToWizardsModule(m.index, view ? line : null);
    } catch {
      // The page says itself what's wrong with the file.
    }
  }

  /** The status line's end for modules an edit turned off: the others of a name. */
  function turnedOffNote(file: { modules: WizardModule[]; turned_off?: number[] }): string {
    const off = (file.turned_off ?? []).map((i) => file.modules[i]).filter(Boolean);
    if (off.length === 0) return "";
    const name = off[0].module_name;
    return off.length === 1
      ? ` The other module named ${name} is off now.`
      : ` The ${off.length} other modules named ${name} are off now.`;
  }

  /**
   * The Wizard dialog's "Add to wizards.sv": the module at the end of the
   * Wizards file (made when the project has none), on, and the other
   * modules of its name off; then the Wizards page, and the dialog closes.
   * Resolves with the dialog's status line when it fails, null when done.
   */
  async function addToWizardsFile(block: string): Promise<{ text: string; error?: boolean } | null> {
    if (!project) return { text: "No project is open.", error: true };
    const file = findFile(project, WIZARDS_FILE);
    let result;
    try {
      result = await backend.editWizardsFile(file?.text ?? "", "add", { block });
    } catch (e) {
      return { text: toUserError(e).message, error: true };
    }
    if (file) {
      setWizardsText(result.text);
    } else {
      addFile(project, WIZARDS_FILE, result.text);
      editor?.add(WIZARDS_FILE, result.text);
    }
    const added = result.modules[result.modules.length - 1];
    if (added) pointToWizardsModule(added.index);
    selectFile(WIZARDS_FILE);
    closeWizard();
    status = {
      text: `Added ${added?.module_name ?? "the module"} to ${WIZARDS_FILE}.${turnedOffNote(result)}`,
      kind: "ok",
    };
    return null;
  }

  /**
   * Update in the Wizards file: the module whose code the dialog edits
   * (found again by its begin line) by the Wizard's new code, on or off as
   * it was.
   */
  async function replaceInWizardsFile(
    text: string,
    code: WizardCode,
    block: string,
  ): Promise<{ text: string; error?: boolean } | null> {
    try {
      const list = await backend.editWizardsFile(text, "list");
      const module = list.modules.find((m) => m.code.first_line === code.first_line);
      if (!module) {
        return {
          text: `${WIZARDS_FILE} changed. Close the Wizard and choose Edit again.`,
          error: true,
        };
      }
      const result = await backend.editWizardsFile(text, "replace", {
        index: module.index,
        block,
      });
      setWizardsText(result.text);
      const after = result.modules[module.index];
      pointToWizardsModule(module.index);
      // Done: the dialog closes, as after Add (the user's request,
      // 2026-12-15), and the status line says what was updated.
      closeWizard();
      status = {
        text: `Updated ${after?.module_name ?? module.module_name} in ${WIZARDS_FILE}.${turnedOffNote(result)}`,
        kind: "ok",
      };
      return null;
    } catch (e) {
      return { text: toUserError(e).message, error: true };
    }
  }

  /** The Wizards page's switch, Duplicate and Delete. */
  async function editWizardsModule(
    operation: "set_on" | "duplicate" | "delete",
    module: WizardModule,
    on?: boolean,
  ) {
    const text = wizardsText;
    if (text === null) return;
    try {
      const result = await backend.editWizardsFile(text, operation, { index: module.index, on });
      setWizardsText(result.text);
      const name = module.module_name;
      status = {
        text:
          operation === "delete"
            ? `Deleted ${name} from ${WIZARDS_FILE}.`
            : operation === "duplicate"
              ? `Added a copy of ${name}, off: change it with Edit, then turn it on to try it.`
              : on
                ? `${name} is on.${turnedOffNote(result)}`
                : `${name} is off: it stays in ${WIZARDS_FILE} and isn't built.`,
        kind: "ok",
      };
    } catch (e) {
      status = { text: toUserError(e).message, kind: "error" };
    }
  }

  /** The Wizards page's Edit: the module's Wizard, with its values. */
  function openWizardsModule(module: WizardModule) {
    const wizard = wizards.wizards.find((w) => w.id === module.code.wizard);
    if (wizard) openWizard(wizard, { file: WIZARDS_FILE, code: module.code });
  }

  /** A Wizards file module's instantiation, from its Wizard (the Wizards page's View). */
  /** The Wizards page's check: every block made again with its Wizard now, the text unchanged. */
  async function checkWizardsUpdates(text: string): Promise<BlockUpdate[]> {
    const board = currentBoard;
    if (!board) return [];
    const result = await backend.updateWizardCode(text, board, currentVariant, boardsFolder, boardsSaved);
    return result.blocks;
  }

  /** The Wizards page's Update and Update all: the blocks made again with their Wizards now. */
  async function updateWizardsModules(blocks: number[], names: string[]) {
    const text = wizardsText;
    const board = currentBoard;
    if (text === null || !board || blocks.length === 0) return;
    try {
      const result = await backend.updateWizardCode(
        text,
        board,
        currentVariant,
        boardsFolder,
        boardsSaved,
        blocks,
      );
      const done = result.blocks.filter((b) => b.updated);
      const failed = result.blocks.find((b) => blocks.includes(b.index) && !b.updated && b.problem);
      if (done.length) {
        setWizardsText(result.text);
        pointToWizardsModule(done[0].index);
      }
      const warning = done.flatMap((b) => b.warnings ?? [])[0];
      status = failed
        ? { text: failed.problem ?? "", kind: "error" }
        : {
            text:
              (done.length === 1
                ? `Updated ${names[0]} with its Wizard's current code.`
                : `Updated ${done.length} modules with their Wizards' current code.`) +
              (warning ? ` ${warning}` : ""),
            kind: "ok",
          };
    } catch (e) {
      status = { text: toUserError(e).message, kind: "error" };
    }
  }

  async function wizardsInstantiation(module: WizardModule): Promise<string> {
    const board = currentBoard;
    if (!board) throw new Error("Choose a board to see the instantiation.");
    const output = await backend.runWizard(
      module.code.wizard,
      board,
      currentVariant,
      boardsFolder,
      boardsSaved,
      module.code.parameters,
    );
    if (!output.instantiation) throw new Error(`The ${module.code.name} gives no instantiation.`);
    return output.instantiation;
  }

  $effect(() => {
    backend.setMenuState(menuState);
  });

  $effect(() => {
    // An empty name: no project, the title is just "Logix IDE".
    if (project) backend.setDocumentState(project.name, dirty && showDirty);
    else backend.setDocumentState("", false);
  });

  /** Reloads the start screen's recent projects. */
  function loadRecents() {
    backend
      .recentProjects()
      .then((r) => (recents = r))
      .catch(() => {});
  }

  $effect(() => {
    if (project === null) loadRecents();
  });

  function showFileError(e: unknown) {
    const err = toUserError(e);
    fileError = withReason(err);
    log(`Error: ${err.details}`);
  }

  /**
   * Shows `doc` as the open project. The output is cleared, since the last
   * project's lines and file links don't belong to this one (as each
   * Arduino sketch has its own window; the IDE log keeps them), except at
   * startup (`keepOutput`), where it holds Logix IDE's own first lines.
   */
  function loadDoc(doc: ProjectDoc, keepOutput = false) {
    if (!keepOutput) clearConsole();
    project = fromDoc(doc);
    closeWizard();
    buildReport = null;
    buildReportOpen = false;
    projectSettingsOpen = false;
    lastClocks = null;
    const main = mainFile(project);
    activeFile = main;
    clearProblems();
    fileError = null;
    cancelNaming();
    editor?.reset(tabFiles(doc.files), main);
    places = moved(NO_PLACES, { file: main, line: 1, column: 0 });
    editor?.focus();
  }

  function onEdit(file: string, text: string) {
    // Undo and Redo in one file of a rename go for all its files.
    const follow =
      project && !changingRename ? renames.followUndo(project.files, pastRenames, file, text) : null;
    const f = project && findFile(project, file);
    if (f) f.text = text;
    // After the editor's own update, which this runs in.
    if (follow) queueMicrotask(() => setRenamed(follow.renamed, follow.to));
    // Auto save waits until typing stops.
    scheduleAutoSave();
    // Editing a file clears what the last command found in it.
    const after = afterEdit(commandProblems, file);
    if (after !== commandProblems) {
      commandProblems = after;
      showProblems();
    }
  }

  function selectFile(name: string) {
    activeFile = name;
    editor?.show(name);
    places = moved(places, { file: name, ...(editor?.cursorPlace() ?? { line: 1, column: 0 }) });
    editor?.focus();
  }

  // ---- Go Back and Go Forward: the places in the code (lib/places.ts) ----

  function onMove(file: string, lineOf: ((line: number) => number) | null) {
    if (lineOf) places = edited(places, file, lineOf);
    const cursor = editor?.cursorPlace();
    if (!going && file === activeFile && cursor) places = moved(places, { file, ...cursor });
  }

  function go(by: -1 | 1) {
    const next = step(places, by);
    if (next === places || !project) return;
    const { file, line, column }: Place = next.list[next.at];
    cancelNaming();
    // The pin file's form and the Code Wizards page show as they are.
    const page = file === WIZARDS_FILE || (file === pinFile && pinView === "form");
    going = true;
    activeFile = file;
    if (page) editor?.show(file);
    else editor?.reveal(file, line, column);
    going = false;
    places = next;
  }

  // ---- Many files: the tab bar scrolls by itself, and the All files list
  // (▾, only when the tabs don't fit, so a small project looks as before)
  // and Go to File (⌘P / Ctrl+P) list every file, the recent ones first
  // (the user's decisions, 2026-11-20; lib/fileList.ts). Before, the tabs
  // widened the whole window, which then scrolled sideways.

  let tabStrip = $state<HTMLElement>();
  let tabsOverflow = $state(false);
  let allFilesButton = $state<HTMLElement>();
  /** The list, when open: under the ▾ (`right`) or centered (Go to File). */
  let fileList = $state<{ top: number; right: number | null } | null>(null);

  function checkTabsOverflow() {
    if (tabStrip) tabsOverflow = tabStrip.scrollWidth > tabStrip.clientWidth + 1;
  }
  $effect(() => {
    const strip = tabStrip;
    if (!strip) return;
    const observer = new ResizeObserver(checkTabsOverflow);
    observer.observe(strip);
    return () => observer.disconnect();
  });
  // Tabs come and go with the project's files and the name box.
  $effect(() => {
    void project?.files.length;
    void naming;
    tick().then(checkTabsOverflow);
  });
  // The shown file's tab scrolls into view.
  $effect(() => {
    void activeFile;
    void tabsOverflow;
    tick().then(() =>
      tabStrip
        ?.querySelector(".tab.active")
        ?.scrollIntoView({ block: "nearest", inline: "nearest" }),
    );
  });

  /** A mouse wheel's up and down scroll the tabs sideways. */
  function onTabsWheel(e: WheelEvent) {
    if (!tabStrip || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    e.preventDefault();
    tabStrip.scrollLeft += e.deltaY;
  }

  function toggleAllFiles() {
    if (fileList) {
      fileList = null;
      return;
    }
    const r = allFilesButton?.getBoundingClientRect();
    if (r) fileList = { top: r.bottom + 2, right: window.innerWidth - r.right };
  }

  function goToFile() {
    if (!project || welcome) return;
    const r = tabStrip?.getBoundingClientRect();
    fileList = { top: (r?.top ?? 80) + 4, right: null };
  }

  function pickFromList(file: string) {
    fileList = null;
    selectFile(file);
  }

  // Each project's history of shown files, newest first, kept per user
  // (fileList.ts). A project not saved yet keeps it in memory, and takes it
  // along when first saved.
  let fileHistory = $state<string[]>([]);
  let historyDir: string | null = null;
  let historyProject: unknown = null;
  $effect(() => {
    const dir = project?.dir ?? null;
    const file = activeFile;
    untrack(() => {
      if (project !== historyProject || dir !== historyDir) {
        // The same project saved for the first time keeps its history;
        // another project gets its own.
        const firstSave = project === historyProject && historyDir === null;
        if (!firstSave) fileHistory = dir ? loadHistory(dir) : [];
        historyProject = project;
        historyDir = dir;
      }
      if (project && findFile(project, file)) {
        fileHistory = visit(fileHistory, file);
        if (dir) saveHistory(dir, fileHistory);
      }
    });
  });

  // ---- New file / rename: an inline name box in the tab bar ----

  type Naming = { mode: "new" } | { mode: "rename"; file: string };
  let naming = $state<Naming | null>(null);
  let nameInput = $state("");
  let nameError = $state<string | null>(null);

  function startNewFile() {
    if (!project) return;
    naming = { mode: "new" };
    nameInput = "";
    nameError = null;
  }

  function startRename(file: string) {
    if (!project || file === mainFile(project)) return;
    naming = { mode: "rename", file };
    nameInput = file;
    nameError = null;
  }

  function cancelNaming() {
    naming = null;
    nameError = null;
  }

  /** The name field's error, focusable so its text can be selected and copied. */
  let nameErrorEl = $state<HTMLElement | null>(null);

  /**
   * Leaving the name field or its error cancels the naming, except when
   * focus moves between them: clicking the error to select and copy it
   * kept cancelling, which removed it (the user's report, 2026-11-07).
   */
  function onNamingBlur(e: FocusEvent) {
    const to = e.relatedTarget as Node | null;
    if (to && (to === nameErrorEl || (to as HTMLElement).classList?.contains("tab-input"))) return;
    cancelNaming();
  }

  async function commitNaming() {
    const current = naming;
    if (!project || !current) return;
    const name = nameInput.trim();
    if (current.mode === "rename" && name === current.file) {
      cancelNaming();
      return;
    }
    const others = project.files
      .map((f) => f.name)
      .filter((n) => current.mode !== "rename" || n !== current.file);
    const problem = await backend.checkFileName(name, others);
    if (problem) {
      nameError = problem;
      return;
    }
    if (current.mode === "new") {
      const text = starterText(name);
      addFile(project, name, text);
      editor?.add(name, text);
      cancelNaming();
      selectFile(name);
    } else {
      // A design file's testbench may follow (adder.v, adder_tb.v): asked,
      // since some name testbenches otherwise (the user's decision,
      // 2026-11-20). Module names inside the files never change.
      const [tbFrom, tbTo] = [testbenchOf(current.file), testbenchOf(name)];
      const askTb =
        tbFrom !== null && tbTo !== null && !!findFile(project, tbFrom) && !findFile(project, tbTo);
      cancelNaming();
      const both =
        askTb &&
        (await confirmInApp({
          title: "Rename its testbench too?",
          lead: `${tbFrom} tests ${current.file}. Rename it to ${tbTo} as well?`,
          steps: [],
          note: "Module names inside the files don't change.",
          okLabel: "Rename Both",
          cancelLabel: "Just This File",
        }));
      if (!project) return;
      renameOne(current.file, name);
      if (both && tbFrom && tbTo) renameOne(tbFrom, tbTo);
      editor?.focus();
    }
  }

  /** Renames a project file in the project, the editor and what refers to it. */
  function renameOne(from: string, to: string) {
    if (!project) return;
    renameFile(project, from, to);
    fileHistory = renamed(fileHistory, from, to);
    places = fileRenamed(places, from, to);
    editor?.rename(from, to);
    forgetProblems(from);
    if (activeFile === from) activeFile = to;
  }

  function onNameKey(e: KeyboardEvent) {
    if (e.key === "Enter") {
      e.preventDefault();
      commitNaming();
    } else if (e.key === "Escape") {
      cancelNaming();
      editor?.focus();
    }
  }

  async function askDeleteFile(file: string) {
    if (!project || file === mainFile(project)) return;
    const ok = await backend.askConfirm(
      `Delete "${file}"?`,
      "The file is removed from the project folder when you save.",
      "Delete",
    );
    if (!ok || !project) return;
    deleteFile(project, file);
    fileHistory = renamed(fileHistory, file, null);
    places = fileRenamed(places, file, null);
    editor?.remove(file);
    forgetProblems(file);
    if (activeFile === file) selectFile(mainFile(project));
  }

  // Right-click menu on a tab.
  let tabMenu = $state<{ file: string; x: number; y: number } | null>(null);
  $effect(() => onClosePopups(() => (tabMenu = null)));

  function openTabMenu(e: MouseEvent, file: string) {
    e.preventDefault();
    tabMenu = { file, x: e.clientX, y: e.clientY };
  }

  /** A design file's module, for its tab's Show Module Diagram:
   * the first one it declares. */
  function tabModule(file: string): string | null {
    const f = project ? findFile(project, file) : null;
    return f ? moduleAt(f.text, 0) : null;
  }

  function fromTabMenu(action: (file: string) => void) {
    const file = tabMenu?.file;
    tabMenu = null;
    if (file) action(file);
  }

  // ---- Project file operations ----

  /** Handles unsaved changes before they'd be lost. False to stay put. */
  async function confirmLeave(): Promise<boolean> {
    if (!project || !dirty) return true;
    // With auto save, a saved project's changes are saved, not asked about.
    // When that save fails, such as when the project's folder was deleted,
    // ask, so the project can still be left: Save is then Save As, into
    // another folder (the user's report, 2026-11-24: Close and Open
    // stopped at the failed save every time).
    let saveFailed = false;
    if (autoSaveOn && project.dir) {
      if (await save()) return true;
      saveFailed = true;
    }
    const choice = await backend.askSaveChanges(project.name);
    if (choice === "cancel") return false;
    if (choice === "save") return saveFailed ? saveAs() : save();
    return true;
  }

  /** File > New Project: the board's pins and an empty
   * design (its Bare Minimum). */
  async function newProject() {
    const board = currentBoard;
    if (!(await confirmLeave())) return;
    try {
      loadDoc(await during("Creating a new project…", () => backend.newProject(board)));
      // It starts with the board's default variant (the user's decision,
      // 2026-11-14), as the backend gives it.
      finish("New project.");
    } catch (e) {
      commandFailed(e);
    }
  }

  /** File > Close Project: back to the start screen (asks to save first). */
  async function closeProject() {
    if (!project || !(await confirmLeave())) return;
    if (project.board) {
      homeBoard = project.board;
      homeVariant = project.variant;
    }
    project = null;
    closeWizard();
    buildReport = null;
    buildReportOpen = false;
    projectSettingsOpen = false;
    lastClocks = null;
    clearConsole();
    clearProblems();
    fileError = null;
    cancelNaming();
    await backend.closeProject();
    finish("Closed the project.");
  }

  /** File > Open Recent. */
  function openRecent(dir: string) {
    closePopups();
    if (!makeRoom()) return;
    exclusive(async () => {
      if (!(await confirmLeave())) return;
      try {
        const doc = await during("Opening the project…", () =>
          backend.openProjectAt(dir),
        );
        loadDoc(doc);
        finish(`Opened ${doc.dir}.`);
      } catch (e) {
        commandFailed(e);
      }
    });
  }

  /** A folder or a web page the Help menu couldn't open: its path or
   * address is in the output, to open another way. */
  function onOpenFailed(message: string) {
    showOutput("error");
    notice(`\x1b[31m${message}\x1b[0m`);
  }

  /**
   * Project > Show Project Folder (in Finder), or Copy Project Folder Path.
   * A project never saved has no folder: a dialog offers Save As… (a status
   * line alone was easy to miss), then shows or copies the new folder.
   */
  async function showProjectFolder(copyPath = false) {
    if (!project) return;
    if (!project.dir) {
      const save = await backend.askConfirm(
        "This project hasn't been saved yet",
        "Save it to give it a folder on this computer.",
        "Save As…",
        "info",
      );
      if (!save || !(await saveAs()) || !project?.dir) return;
    }
    try {
      if (copyPath) {
        const copied = await backend.copyProjectPath(project.dir);
        status = { text: `Copied the project folder's path: ${copied}`, kind: "ok" };
      } else await backend.showProjectFolder(project.dir);
    } catch (e) {
      showFileError(e);
    }
  }

  /** Stops the running build, upload, test or simulation. */
  async function stopTask() {
    if (!running) {
      if (debugging) await stopDebug();
      return;
    }
    status = { text: "Stopping…", kind: "info" };
    await backend.cancelTask();
  }

  /**
   * The waveform window saved its view (`main_tb.view`): a project file
   * like the sources (the user's decision, 2026-11-16, for GTKWave's
   * layouts), so a new or changed one is an edit, saved with the project
   * (by auto save, or Save Project). Not a tab: only the project in memory
   * changes.
   */
  function onWaveView(view: { key: string; name: string; text: string }) {
    const p = project;
    if (!p || buildKey(p) !== view.key) return;
    const f = findFile(p, view.name);
    if (f?.text === view.text) return;
    if (f) f.text = view.text;
    else addFile(p, view.name, view.text);
  }

  /** Shows a file at a 1-based line, and a column from 0 (from a link in the
   * output, Go to source in a Diagram or Waveforms window, or Go to
   * Definition). */
  function jumpTo(file: string, line: number, column = 0) {
    if (!project || !findFile(project, file)) return;
    activeFile = file;
    if (file === WIZARDS_FILE) {
      places = moved(places, { file, line, column }, true);
      void showWizardsLine(line, true);
    } else revealLine(file, line, column);
  }

  /** Shows a line in the editor; the pin file's, in its text. */
  function revealLine(file: string, line: number, column = 0) {
    const hidden = file === pinFile && pinView === "form";
    if (hidden) pinView = "text";
    going = true;
    editor?.reveal(file, line, column);
    going = false;
    places = moved(places, { file, line, column }, true);
    // Again once the text is on the screen: scrolling and the keyboard
    // focus need it there.
    if (hidden) tick().then(() => editor?.reveal(file, line, column));
  }

  async function openProject() {
    if (!(await confirmLeave())) return;
    try {
      const doc = await backend.openProjectDialog();
      if (doc) {
        loadDoc(doc);
        finish(`Opened ${doc.dir}.`);
      }
    } catch (e) {
      commandFailed(e);
    }
  }

  /**
   * Saves the project into its folder: the files changed since the last
   * save, the deletions and the project file. `quiet` (auto save): no
   * status line, and a failure is shown once, not again until a save
   * works.
   */
  async function save(quiet = false): Promise<boolean> {
    if (!project) return false;
    if (!project.dir) return quiet ? false : saveAs();
    // One save at a time: this one follows the one running.
    if (saving) return saving.then(() => save(quiet));
    const p = project;
    const dir = project.dir;
    const files = changedFiles(p);
    const removed = [...p.removed];
    const board = p.board;
    const variant = { ...p.variant };
    const build = p.build;
    const write = () => backend.saveProject(dir, files, removed, board, variant, p.serialBaud, build);
    let done: () => void = () => {};
    saving = new Promise((resolve) => (done = resolve));
    try {
      await (quiet ? write() : during("Saving…", write));
      markSaved(p, dir, p.name, files, board, build, removed);
      fileError = null;
      autoSaveFailed = false;
      if (!quiet) finish(`Saved ${dir}.`);
      return true;
    } catch (e) {
      if (!quiet || !autoSaveFailed) commandFailed(e);
      if (quiet) autoSaveFailed = true;
      return false;
    } finally {
      saving = null;
      done();
    }
  }

  // ---- Auto save (the user's decision, 2026-11-20; spec/design/
  // ai-side-by-side.md): a saved project's changes are saved a second
  // after they stop, and at once when the window loses focus (the user
  // switches to an AI agent or another editor), as in Arduino IDE 2. A
  // Settings switch, on by default. A project not saved yet waits for its
  // first Save.

  let saving: Promise<void> | null = null;
  let autoSaveFailed = $state(false);
  let autoSaveTimer: ReturnType<typeof setTimeout> | null = null;
  const AUTO_SAVE_DELAY_MS = 1000;
  const autoSaveOn = $derived(prefs?.autoSave ?? true);
  /**
   * Whether the "●" marks show (on tabs and in the title). With auto save
   * they'd flash for a second at every keystroke, so a saved project shows
   * them only when an auto save failed (the user's request, 2026-11-20).
   */
  const showDirty = $derived(!(autoSaveOn && project?.dir) || autoSaveFailed);

  function scheduleAutoSave(delay = AUTO_SAVE_DELAY_MS) {
    if (autoSaveTimer) clearTimeout(autoSaveTimer);
    autoSaveTimer = null;
    if (!autoSaveOn || !project?.dir || !isDirty(project)) return;
    autoSaveTimer = setTimeout(() => {
      autoSaveTimer = null;
      if (autoSaveOn && project?.dir && isDirty(project)) void save(true);
    }, delay);
  }

  // Every change (an edit, a new, renamed or deleted file, another board)
  // makes the project dirty: save it a second after the last one.
  $effect(() => {
    if (project && dirty) untrack(() => scheduleAutoSave());
  });

  // ---- Changes other programs make in the project folder (an AI agent,
  // another editor; the user's decision, 2026-11-20; spec/design/
  // ai-side-by-side.md): watched while a saved project is open, and taken
  // without asking: changed files reload in place (Undo goes back past the
  // reload), new files become tabs, deleted ones go, and a board chosen in
  // logix-ide.toml is followed (applyDiskChanges in workingProject.ts).

  $effect(() => {
    const dir = project?.dir ?? null;
    untrack(() => {
      backend.watchProject(dir).catch((e) => log(`Can't watch the project folder: ${toUserError(e).message}`));
    });
  });

  async function onProjectFilesChanged(change: { dir: string; names: string[] }) {
    const p = project;
    if (!p || p.dir !== change.dir) return;
    let disk;
    try {
      disk = await backend.readProjectChanges(change.dir, change.names);
    } catch {
      return; // Read again at the next change.
    }
    if (project !== p || p.dir !== change.dir) return;
    const result = applyDiskChanges(p, disk.files);
    for (const r of result.reloaded) {
      if (!isHidden(r.name)) editor?.replaceText(r.name, r.text);
      forgetProblems(r.name);
    }
    for (const a of result.added) {
      if (!isHidden(a.name)) editor?.add(a.name, a.text);
    }
    for (const name of result.removed) {
      if (!isHidden(name)) editor?.remove(name);
      forgetProblems(name);
      fileHistory = renamed(fileHistory, name, null);
      places = fileRenamed(places, name, null);
      if (activeFile === name) selectFile(mainFile(p));
    }
    if (disk.settings) {
      // As if chosen in the menus, but not a change to save.
      p.board = disk.settings.board;
      p.savedBoard = disk.settings.board;
      p.variant = { ...disk.settings.variant };
      p.serialBaud = disk.settings.serialBaud;
      p.build = disk.settings.build;
      p.savedBuild = disk.settings.build;
    }
    const replaced = result.reloaded.find((r) => r.hadEdits);
    if (replaced) {
      const undo = shortcutLabel().startsWith("⌘") ? "⌘Z" : "Ctrl+Z";
      finish(`${replaced.name} was changed on disk; ${undo} brings back your edits.`);
    }
  }

  $effect(() => {
    const onBlur = () => scheduleAutoSave(0);
    window.addEventListener("blur", onBlur);
    return () => window.removeEventListener("blur", onBlur);
  });

  async function saveAs(): Promise<boolean> {
    if (!project) return false;
    const p = project;
    const files = filesForSave(p);
    const board = p.board;
    const variant = { ...p.variant };
    const build = p.build;
    const suggested = p.dir ? `${p.name} copy` : p.name;
    try {
      const doc = await backend.saveProjectAsDialog(
        p.dir,
        copySource(p),
        suggested,
        files,
        [...p.removed],
        board,
        variant,
        p.serialBaud,
        build,
      );
      if (!doc || !doc.dir) return false;
      // Keep the editor (and its undo history) as is.
      markSaved(p, doc.dir, doc.name, files, board, build);
      fileError = null;
      finish(`Saved ${doc.dir}.`);
      return true;
    } catch (e) {
      commandFailed(e);
      return false;
    }
  }

  /** Runs one file operation at a time, ignoring repeats while busy. */
  /**
   * The start screen's buttons while the download runs: they look and
   * respond as usual, but a click starts nothing and highlights the line
   * that says the FPGA tools are on their way (the user's decision,
   * 2026-12-12: nothing greyed out, and all three wait for the download).
   */
  let readyNudge = $state(false);
  let readyNudgeTimer: ReturnType<typeof setTimeout> | undefined;
  const WAIT_HINT = "Available once the FPGA tools are ready.";
  function startWhenReady(action: () => unknown) {
    if (!downloading) {
      action();
      return;
    }
    // Off, then on again, so a second click restarts the highlight.
    readyNudge = false;
    clearTimeout(readyNudgeTimer);
    requestAnimationFrame(() => {
      readyNudge = true;
      readyNudgeTimer = setTimeout(() => (readyNudge = false), 1200);
    });
  }

  async function exclusive(action: () => Promise<unknown>) {
    if (busy) return;
    busy = true;
    try {
      await action();
    } finally {
      busy = false;
    }
  }

  // ---- One dialog at a time ----

  /** The menu commands that open a dialog (or may, to ask something),
   *  another project, or a field or list in the window. */
  const OPENING: ReadonlySet<MenuId> = new Set<MenuId>([
    "new",
    "open",
    "close-project",
    "examples",
    "new-file",
    "rename",
    "go-to-file",
    "replace",
    "find-in-files",
    "replace-in-files",
    "settings",
    "upload",
    "debug",
    "simulate",
    "simulate-this-test",
    "build-report",
    "project-settings",
    "devices",
    "board-explorer",
    "system-info",
  ]);

  /**
   * Makes room for what a menu command opens (the user's decision,
   * 2026-12-20: Connected Devices stayed open over an example opened from
   * the menu). A dialog that only shows or offers something closes, as on a
   * click outside it. False, closing nothing, while one the user fills in
   * is open (Settings, Project Settings, a Wizard, the net picker), a question waits for its
   * answer, or a driver change runs in Connected Devices: the command then
   * does nothing.
   */
  function makeRoom(): boolean {
    const driverRuns = driverWork !== null && driverWork.result === null;
    if (settingsOpen || projectSettingsOpen || wizardOpen || netPicker || question || driverRuns) return false;
    if (devicesOpen) closeDevices();
    if (examplesOpen) closeExamples(false);
    explorer = null;
    systemInfoOpen = false;
    buildReportOpen = false;
    testbenchPicker = null;
    devicePicker = null;
    return true;
  }

  function onMenu(id: MenuId) {
    // A command closes an open list or menu, which would cover what it
    // opens: opening the menu bar closed it already (onMenuOpened), but not
    // a shortcut. Not Select All, which may be for a list's search field,
    // nor Undo and Redo, nor recents-changed, no command.
    if (!["select-all", "undo", "redo"].includes(id) && id !== "recents-changed") closePopups();
    if ((OPENING.has(id) || id.startsWith("wizard:")) && !makeRoom()) return;
    const variantChoice = parseMenuId(id);
    if (variantChoice) {
      setVariant(variantChoice.dim, variantChoice.value);
      return;
    }
    if (id.startsWith("wizard:")) {
      const wizard = wizards.wizards.find((w) => `wizard:${w.id}` === id);
      if (wizard && project) openWizard(wizard, null);
      return;
    }
    // Builds run alongside file operations (e.g. saving while building).
    const tasks: Partial<Record<MenuId, Task>> = {
      verify: "build",
      upload: "upload",
      "run-tests": "test",
      simulate: "simulate",
      "show-diagram": "diagram",
      // Builds first, so the report is of the files as they are now.
      "build-report": "report",
    };
    const task = tasks[id];
    if (task) {
      runTask(task);
      return;
    }
    if (id === "auto-format") {
      autoFormat();
      return;
    }
    if (id === "debug") {
      startDebug();
      return;
    }
    if (id === "toggle-output") {
      setConsoleVisible(!consoleVisible);
      return;
    }
    if (id === "stop") {
      stopTask();
      return;
    }
    if (id === "show-folder") {
      showProjectFolder();
      return;
    }
    if (id === "copy-path") {
      showProjectFolder(true);
      return;
    }
    if (id === "serial-monitor") {
      showSerialMonitor();
      return;
    }
    if (id === "project-settings") {
      if (project) projectSettingsOpen = true;
      return;
    }
    if (id === "devices") {
      showDevices();
      return;
    }
    if (id === "board-explorer") {
      openExplorer();
      return;
    }
    if (id === "system-info") {
      systemInfoOpen = true;
      return;
    }
    if (id === "check-for-updates") {
      checkForUpdates();
      return;
    }
    if (id === "settings") {
      if (prefs) settingsOpen = true;
      return;
    }
    if (id === "go-to-definition") {
      goToDefinition();
      return;
    }
    if (id === "go-back" || id === "go-forward") {
      go(id === "go-back" ? -1 : 1);
      return;
    }
    if (id === "rename") {
      renameName();
      return;
    }
    if (id === "go-to-file") {
      goToFile();
      return;
    }
    if (id === "find") {
      // As the key: Wizard code in a dialog has a search of its own.
      (document.activeElement ?? document.body).dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "f",
          metaKey: mac,
          ctrlKey: !mac,
          bubbles: true,
          cancelable: true,
        }),
      );
      return;
    }
    if (id === "replace") {
      find("file", true);
      return;
    }
    if (id === "find-in-files" || id === "replace-in-files") {
      find("project", id === "replace-in-files");
      return;
    }
    if (id === "toggle-comment") {
      editor?.toggleComment();
      return;
    }
    if (id === "undo" || id === "redo") {
      undoRedo(id);
      return;
    }
    if (id === "select-all") {
      selectAll();
      return;
    }
    if (id === "text-select-all") {
      selectMenuText();
      return;
    }
    if (id === "text-copy") {
      copyMenuText().catch((e) => log(toUserError(e).details));
      return;
    }
    if (id === "text-paste") {
      pasteMenuText().catch((e) => log(toUserError(e).details));
      return;
    }
    if (id === "clear-output") {
      clearOutput();
      return;
    }
    // Show Module Diagram (the menu bar or the editor's right-click menu): the
    // module at the cursor in the open tab.
    if (id === "show-module-diagram") {
      const module = cursorModule(null);
      if (project && module) showDiagram(module);
      return;
    }
    // Run Test and Simulate Test (the menu bar or the editor's right-click
    // menu): the open testbench, as on its tab.
    if (id === "run-this-test" || id === "simulate-this-test") {
      if (project && isTestbench(activeFile)) {
        runTask(id === "run-this-test" ? "test" : "simulate", activeFile);
      }
      return;
    }
    if (id === "recents-changed") {
      loadRecents();
      return;
    }
    const actions: Record<
      Exclude<
        MenuId,
        | "verify"
        | "upload"
        | "debug"
        | "run-tests"
        | "simulate"
        | "auto-format"
        | "toggle-output"
        | "stop"
        | "show-folder"
        | "copy-path"
        | "build-report"
        | "project-settings"
        | "show-diagram"
        | "devices"
        | "serial-monitor"
        | "board-explorer"
        | "system-info"
        | "check-for-updates"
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
        | "recents-changed"
        | "run-this-test"
        | "simulate-this-test"
        | "show-module-diagram"
      >,
      () => Promise<unknown>
    > = {
      new: newProject,
      "close-project": closeProject,
      open: openProject,
      save,
      "save-as": saveAs,
      "new-file": async () => startNewFile(),
      examples: async () => showExamples(),
    };
    // The task ids were handled above.
    exclusive(actions[id as keyof typeof actions]);
  }

  // ---- Undo and Redo ----

  /**
   * Edit > Undo and Redo, as their keys do in what has the focus: a text
   * field, the Serial Monitor's message bar, or else the file shown. Nothing
   * behind an open dialog.
   */
  function undoRedo(id: "undo" | "redo") {
    const focused = document.activeElement;
    if (focused instanceof HTMLInputElement || focused instanceof HTMLTextAreaElement) {
      document.execCommand(id);
      return;
    }
    if (!project || document.querySelector('[aria-modal="true"], dialog[open]')) return;
    // findFromDOM also looks inside, and with no focus that's the whole page.
    const box = focused?.closest<HTMLElement>(".cm-editor");
    const view = box ? EditorView.findFromDOM(box) : null;
    if (view) (id === "undo" ? cmUndo : cmRedo)(view);
    else undoShown(id === "undo");
  }

  // ---- Select All ----

  /**
   * Edit > Select All (Cmd+A): all of what has the focus, not the whole
   * window: the output pane, the Serial Monitor or Wizard code
   * (textMenu.ts), a text field, or else the editor.
   */
  function selectAll() {
    if (selectFocusedText()) return;
    const focused = document.activeElement;
    if (focused instanceof HTMLInputElement || focused instanceof HTMLTextAreaElement) {
      focused.select();
      return;
    }
    // The code editor, or the Serial Monitor's message bar.
    const view = focused instanceof HTMLElement ? EditorView.findFromDOM(focused) : null;
    if (view) cmSelectAll(view);
    else editor?.selectAll();
  }

  function onCloseRequested() {
    exclusive(async () => {
      if (await confirmLeave()) await backend.closeWindow();
    });
  }

  $effect(() => {
    const unlisten = [
      backend.onToolOutput((event) => {
        if (event.kind === "line") logLineEvent(event);
      }),
      backend.onLspClosed(onLspClosed),
      backend.onListsChanged(onListsChanged),
      backend.onWaveView(onWaveView),
      backend.onDebugEnded(onDebugEnded),
      backend.onDebugChooseNets(onDebugChooseNets),
      backend.onDebugLayout(onDebugLayout),
      backend.onDebugPort(onDebugPort),
      backend.onWaveOpenSource(onDiagramOpenSource),
      backend.onProjectFilesChanged(onProjectFilesChanged),
      backend.onDiagramOpenSource(onDiagramOpenSource),
      backend.onDiagramRequest(onDiagramRequest),
      backend.onOpenRecent(openRecent),
      backend.onOpenFailed(onOpenFailed),
      backend.onMenuOpened(closePopups),
      backend.onMenu(onMenu),
      backend.onCloseRequested(onCloseRequested),
    ];
    return () => unlisten.forEach((p) => p.then((stop) => stop()));
  });

  /** Starts with the last project, or the start screen if there's none. */
  async function openStartupProject() {
    try {
      const doc = await backend.openLastProject();
      if (doc) {
        loadDoc(doc, true);
        log(`Opened ${doc.dir}`);
        return;
      }
    } catch (e) {
      // E.g. the folder was moved or deleted; start fresh instead.
      log(`${toUserError(e).details} Showing the start screen.`);
    }
    // No project: the start screen.
  }

  onMount(async () => {
    await loadPrefs();
    // Which files are sources and pin files, before the project's tabs
    // show: the backend's built-in copy until Logix Engine answers.
    setFileFormats(await backend.fileFormats());
    try {
      homeBoard = await backend.lastBoard();
      homeVariant = await backend.lastVariant();
    } catch {
      // The board picker then starts empty.
    }
    await openStartupProject();
    try {
      info = await backend.appInfo();
      log(`${info.name} ${info.version} (${info.platform})`);
    } catch (e) {
      log(`Backend error: ${e}`);
      return;
    }
    if (!info.platformSupported) {
      setupError = "This platform is not supported yet.";
      return;
    }
    runSetup();
  });

  const stageText: Record<SetupStage, string> = {
    checking: "Checking FPGA tools…",
    downloadingEngine: "Downloading Logix Engine…",
    downloadingEnginePackages:
      "Downloading FPGA tools. The first run can take a few minutes…",
    ready: "",
  };
</script>

<!-- The tab menu closes on any click, and on Escape wherever the focus is
     (something may take it from the menu right after it opens). -->
<svelte:window
  onclick={() => (tabMenu = portMenu = null)}
  onkeydown={(e) => (onFindKey(e), onUndoKey(e))}
  onkeydowncapture={(e) => {
    if ((tabMenu || portMenu) && e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      tabMenu = portMenu = null;
    }
  }}
/>

{#if settingsOpen && prefs}
  <PreferencesDialog
    initial={prefs}
    onSave={savePrefs}
    onBrowse={(current) => backend.chooseFolderDialog(current)}
    onClose={() => (settingsOpen = false)}
  />
{/if}

{#if wizardOpen && currentBoard}
  {@const board = currentBoard}
  {@const variant = currentVariant}
  {#key wizardOpened}
  <WizardDialog
    wizard={wizards.wizards.find((w) => w.id === wizardOpen!.id) ?? wizardOpen}
    groups={wizards.groups}
    onRun={(parameters) =>
      backend.runWizard(wizardOpen!.id, board, variant, boardsFolder, boardsSaved, parameters)}
    onAdd={addToWizardsFile}
    editing={wizardEditing?.code ?? null}
    others={wizardOthers}
    editedOn={wizardEditedOn}
    onReplace={replaceWizardCode}
    onHover={declarationIn}
    onClose={closeWizard}
  />
  {/key}
{/if}

{#if devicesOpen}
  <DevicesDialog
    {devices}
    error={devicesError}
    busy={devicesBusy}
    board={currentBoard}
    {boardName}
    onRefresh={() => {
      // Refresh starts over: the panel's status and log are always about
      // the last thing the user did there (the user's request, 2026-11-16).
      driverWork = null;
      refreshDevices();
    }}
    {driverWork}
    onInstallDriver={installDeviceDriver}
    onRemoveDriver={removeDeviceDriver}
    onPick={(id) => {
      devicesOpen = false;
      setBoard(id);
    }}
    onClose={closeDevices}
  />
{/if}

{#if question}
  <ConfirmDialog content={question.content} onAnswer={question.answer} />
{/if}

{#if explorer}
  <BoardExplorer
    {boards}
    {examples}
    initial={explorer.initial}
    selected={currentBoard}
    onPickBoard={(id) => {
      explorer = null;
      setBoard(id);
    }}
    onOpenExample={(ex) => {
      explorer = null;
      openExample(ex);
    }}
    onClose={() => (explorer = null)}
  />
{/if}

{#if systemInfoOpen}
  <SystemInfoDialog refresh={systemInfoRefresh} onClose={() => (systemInfoOpen = false)} />
{/if}
{#if buildReportOpen && buildReport}
  <BuildReportDialog
    report={buildReport.report}
    title={buildReport.title}
    onClockTargets={() => {
      buildReportOpen = false;
      projectSettingsOpen = true;
    }}
    onClose={() => (buildReportOpen = false)}
  />
{/if}

{#if projectSettingsOpen && project}
  <ProjectSettings
    settings={project.build}
    last={lastClocks?.board === project.board ? lastClocks : null}
    dspDefault={currentBoardInfo?.fpga?.dspDefault ?? null}
    onSave={(build) => {
      // An edit like any other: auto save, or Save, writes logix-ide.toml.
      if (project) project.build = build;
    }}
    onClose={() => (projectSettingsOpen = false)}
  />
{/if}

{#if testbenchPicker}
  <TestbenchPicker
    testbenches={testbenchPicker}
    onChoose={(name) => {
      testbenchPicker = null;
      runTask("simulate", name);
    }}
    onClose={() => (testbenchPicker = null)}
  />
{/if}

{#if netPicker}
  <NetPicker
    nets={netPicker.nets}
    config={netPicker.config}
    uarts={netPicker.uarts}
    clockCandidates={netPicker.clockCandidates}
    defaultBaud={netPicker.defaultBaud}
    suggestedBauds={netPicker.suggestedBauds}
    check={checkDebugChoice}
    pins={netPicker.pins}
    boardPins={netPicker.boardPins}
    notice={netPicker.notice}
    onChoose={chooseNets}
    onClose={() => {
      netPicker = null;
      status = { text: "Debug was cancelled: no nets were chosen.", kind: "info" };
      logDone();
      // From the Debugger window's Choose nets…: back to it.
      if (project) backend.focusDebugWindow(buildKey(project)).catch(() => {});
    }}
  />
{/if}

{#if devicePicker}
  <DevicePicker
    boardName={boardName(devicePicker.board)}
    devices={devicePicker.devices}
    onChoose={chooseUploadDevice}
    onClose={() => (devicePicker = null)}
  />
{/if}


{#if examplesOpen}
  <ExamplesDialog
    {boards}
    {examples}
    initialBoard={pendingBoard ?? currentBoard}
    onlyBoard={pendingBoard}
    currentProject={pendingBoard && project
      ? { name: project.name, board: currentBoardInfo, pinFile: projectPinFile(project) }
      : null}
    {changeNote}
    onChangeBoard={() => closeExamples(true)}
    onOpen={openExample}
    onClose={() => closeExamples(false)}
  />
{/if}

{#if portMenu}
  {@const { port, row, x, y } = portMenu}
  <div
    class="context-menu"
    role="menu"
    tabindex="-1"
    use:arrowNav={{ items: "[role=menuitem]", whileOpen: true }}
    style:left="{x}px"
    style:top="{y}px"
  >
    <button
      role="menuitem"
      onclick={() => {
        const at = { port, row };
        portMenu = null;
        renamePort(at);
      }}>Rename {port}…</button
    >
  </div>
{/if}

{#if tabMenu}
  <div
    class="context-menu"
    role="menu"
    tabindex="-1"
    use:arrowNav={{ items: "[role=menuitem]", whileOpen: true }}
    onpointermove={(e) => {
      const item = (e.target as Element).closest<HTMLElement>("[role=menuitem]:not(:disabled)");
      if (item && document.activeElement !== item) item.focus();
    }}
    style:left="{tabMenu.x}px"
    style:top="{tabMenu.y}px"
  >
    <button
      role="menuitem"
      disabled={!project || tabMenu.file === mainFile(project)}
      onclick={() => fromTabMenu(startRename)}>Rename…</button
    >
    <button
      role="menuitem"
      disabled={!project || tabMenu.file === mainFile(project)}
      onclick={() => fromTabMenu(askDeleteFile)}>Delete…</button
    >
    <!-- The file commands, for this file (see CLAUDE.md, Commands and
         menus). -->
    {#if isHdlSource(tabMenu.file)}
      <hr />
      <button
        role="menuitem"
        disabled={!ready || formatting}
        onclick={() => fromTabMenu((f) => autoFormat(f))}>Auto Format</button
      >
      {#if isTestbench(tabMenu.file)}
        <button
          role="menuitem"
          disabled={!canRun}
          onclick={() => fromTabMenu((f) => runTask("test", f))}
          >Run Test</button
        >
        <button
          role="menuitem"
          disabled={!canRun}
          onclick={() => fromTabMenu((f) => runTask("simulate", f))}
          >Simulate Test</button
        >
      {:else if tabModule(tabMenu.file)}
        <button
          role="menuitem"
          disabled={!canRun}
          onclick={() => fromTabMenu((f) => showDiagram(tabModule(f)))}
          >Show Module Diagram</button
        >
      {/if}
    {/if}
  </div>
{/if}

<div class="layout">
  <header class="toolbar">
    <button
      title={toolbarTitle("Verify: build the design")}
      class:busy={running === "build"}
      disabled={!toolbarOn}
      onclick={() => toolbarWait(() => runTask("build"))}><Icon name="verify" /></button
    >
    <button
      title={toolbarTitle("Upload: build the design and program the board")}
      class:busy={running === "upload"}
      disabled={!toolbarOn}
      onclick={() => toolbarWait(() => runTask("upload"))}><Icon name="upload" /></button
    >
    <button
      title={toolbarTitle(
        debugging
          ? "Debug: build, program the board and debug again (a session is open)"
          : "Debug: build with the debugger, program the board and watch and drive nets",
      )}
      class:busy={running === "debug"}
      class:on={debugging && running !== "debug"}
      disabled={!toolbarOn}
      onclick={() => toolbarWait(() => startDebug())}><Icon name="debug" /></button
    >
    <span class="toolbar-gap"></span>
    <!-- Add Wizard Module, where everyone sees it (the user's request,
         2026-12-18): the same groups as the Project menu's. -->
    <span class="toolbar-menu-wrap">
      <button
        title={toolbarTitle("Add a Wizard module: a PLL, a UART, a FIFO and more")}
        aria-label="Add a Wizard module"
        aria-expanded={wizardsMenuOpen}
        disabled={!toolbarOn}
        onclick={() => toolbarWait(() => (wizardsMenuOpen = !wizardsMenuOpen))}
        ><Icon name="wizard" /></button
      >
      {#if wizardsMenuOpen && project}
        <WizardMenu
          {wizards}
          loading={wizardsLoading}
          extra={findFile(project, WIZARDS_FILE)
            ? { label: "Show wizards.sv", onclick: () => selectFile(WIZARDS_FILE) }
            : null}
          onAdd={(w) => openWizard(w, null)}
          onClose={() => (wizardsMenuOpen = false)}
        />
      {/if}
    </span>
    <button
      title={toolbarTitle("Run tests: run all the testbenches")}
      class:busy={running === "test"}
      disabled={!toolbarOn || !menuState.testbenches}
      onclick={() => toolbarWait(() => runTask("test"))}><Icon name="test" /></button
    >
    <button
      title={toolbarTitle(simulateTitle(simulation ?? { kind: "none" }))}
      class:busy={running === "simulate"}
      disabled={!toolbarOn || !menuState.simulate}
      onclick={() => toolbarWait(() => runTask("simulate"))}><Icon name="simulate" /></button
    >
    <button
      class="secondary"
      title={running || !debugging
        ? "Stop: stop the running build, upload, test or simulation"
        : "Stop: stop debugging"}
      disabled={!running && !debugging}
      onclick={stopTask}><Icon name="stop" size={14} /></button
    >
    <BoardPicker
      {boards}
      recent={recentBoards}
      value={currentBoard}
      disabled={!downloading && boards.length === 0}
      waitHint={downloading ? WAIT_HINT : null}
      onWait={() => toolbarWait(() => {})}
      problemNote={boardsProblem
        ? `This project's ${BOARDS_FOLDER_NAME} has problems (see the output). Its boards are left out until they're fixed.`
        : null}
      placeholder={boards.length ? "Select board…" : "Loading boards…"}
      onPick={setBoard}
    />
    {#if currentBoardInfo}
      <button
        class="board-explorer"
        title="The board in the Board Explorer: its FPGA, resources, examples, and the boards with the same FPGA"
        aria-label="Show the board in the Board Explorer"
        onclick={openExplorer}>ⓘ</button
      >
    {/if}
    {#if currentBoardInfo && currentBoardInfo.dimensions.length > 0}
      <VariantPanel
        board={currentBoardInfo}
        variant={currentVariant}
        disabled={running !== null}
        onChoose={setVariant}
      />
    {/if}
    {#if ready && currentBoard}
      <!-- What Upload can find, not whether a cable is in: a board
           programmed through its own bootloader is gone while its design
           runs, though its serial port may be there. -->
      {@const detected = isConnected(currentBoard)}
      <button
        class="board-link"
        class:connected={detected}
        title={`${detected
          ? `Upload can find a device that may be the ${boardName(currentBoard)}.`
          : `Upload can't find the ${boardName(currentBoard)}: no matching USB device.${
              usesBootloader(currentBoardInfo, currentVariant)
                ? " If it's running its design, put it in its bootloader to upload."
                : ""
            }`} Click to see the connected devices.`}
        onclick={showDevices}
        >{detected ? "Detected" : "Not detected"}</button
      >
    {/if}
    <span class="toolbar-help"><HelpButton screen="main-window" /></span>
  </header>

  {#if developerSettings.length > 0}
    <div class="banner dev-engine" role="status" title={developerSettings.join("\n")}>
      <span>Using a developer configuration. See Help &gt; System Info for details.</span>
    </div>
  {/if}

  {#if newerIde}
    <div class="banner newer" role="status">
      <span>{newerIdeText(newerIde)}</span>
      <button class="download" onclick={downloadNewerIde} title={newerIde.url}>Download…</button>
      <button class="close" aria-label="Hide for a week" title="Hide for a week" onclick={dismissNewerIde}
        ><Icon name="close" /></button
      >
    </div>
  {/if}

  {#if fileError}
    <div class="banner error" role="alert">
      <span>{fileError}</span>
      <button class="close" aria-label="Close" title="Close" onclick={() => (fileError = null)}
        ><Icon name="close" /></button
      >
    </div>
  {/if}

  {#if setupError}
    <div class="banner error" role="alert">
      <span>{setupError}</span>
      {#if info?.platformSupported}
        <button title="Try again to get the FPGA tools ready" onclick={runSetup}>Retry</button>
      {/if}
    </div>
  {/if}

  <div class="split" class:dragging bind:this={splitEl}>
    <main class="editor">
      {#if welcome}
        <div class="welcome" aria-label="Start">
          <h2>Welcome to Logix IDE</h2>
          <p class="motto">FPGA design, made easy</p>
          {#if setupError}
            <p>
              Logix IDE needs its FPGA tools to work. See the message above, and
              try again.
            </p>
          {:else if !ready}
            <p class="getting-ready" class:nudge={readyNudge}>
              Getting the FPGA tools ready… The first start takes several
              minutes.
            </p>
          {/if}
          <div class="start-actions">
            <button
              title={downloading ? WAIT_HINT : undefined}
              onclick={() => startWhenReady(() => exclusive(newProject))}
            >
              <span class="start-icon"><Icon name="new" size={36} /></span>
              <span class="start-title">New Project</span>
              <span class="start-hint">An empty design for your board</span>
            </button>
            <button
              title={downloading ? WAIT_HINT : undefined}
              onclick={() => startWhenReady(() => exclusive(openProject))}
            >
              <span class="start-icon"><Icon name="open" size={36} /></span>
              <span class="start-title">Open Project…</span>
              <span class="start-hint">A project folder on this computer</span>
            </button>
            <button
              disabled={!downloading && examplesLoaded && examples.length === 0}
              title={downloading ? WAIT_HINT : undefined}
              onclick={() => startWhenReady(showExamples)}
            >
              <span class="start-icon"><Icon name="example" size={36} /></span>
              <span class="start-title">Examples…</span>
              <span class="start-hint">Blinky and more, ready to build</span>
            </button>
          </div>
          {#if recents.length > 0}
            <div class="recents">
              <h3>Recent projects</h3>
              <ul>
                {#each recents.slice(0, 5) as dir (dir)}
                  {@const name = dir.split(/[\\/]/).pop() ?? dir}
                  <li>
                    <button
                      class="recent"
                      title={downloading ? `${dir}\n${WAIT_HINT}` : dir}
                      onclick={() => startWhenReady(() => openRecent(dir))}
                    >
                      <Icon name="folder" size={16} />
                      <span class="recent-name">{name}</span>
                      <span class="recent-path">{dir.slice(0, -name.length - 1)}</span>
                    </button>
                  </li>
                {/each}
              </ul>
            </div>
          {/if}
        </div>
      {/if}
      <div class="tabs" style:display={welcome ? "none" : null}>
        {#if project}
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div class="tab-strip" bind:this={tabStrip} onwheel={onTabsWheel}>
          {#each tabFiles(project.files) as f (f.name)}
            {#if naming?.mode === "rename" && naming.file === f.name}
              <input
                class="tab-input"
                bind:value={nameInput}
                onkeydown={onNameKey}
                onblur={onNamingBlur}
                spellcheck="false"
                autocomplete="off"
                use:focusOnMount
              />
            {:else}
              <button
                class="tab"
                class:active={f.name === activeFile}
                class:has-error={fileProblems.get(f.name) === "error"}
                class:has-warning={fileProblems.get(f.name) === "warning"}
                title={[
                  problemWords.get(f.name),
                  roleTooltip(fileRole(f.name, mainFile(project), pinExtension), pinExtension),
                ]
                  .filter(Boolean)
                  .join("\n")}
                onclick={() => selectFile(f.name)}
                ondblclick={() => startRename(f.name)}
                oncontextmenu={(e) => openTabMenu(e, f.name)}
              >
                {#if fileRole(f.name, mainFile(project), pinExtension) === "testbench"}<span
                    class="tab-icon"><Icon name="test" size={12} /></span
                  >{:else if fileRole(f.name, mainFile(project), pinExtension) === "pins"}<span
                    class="tab-icon"><Icon name="chip" size={12} /></span
                  >{/if}{f.name}{#if fileProblems.get(f.name) === "error"}<span
                    class="problem-icon error"><Icon name="error" size={12} /></span
                  >{:else if fileProblems.get(f.name) === "warning"}<span
                    class="problem-icon warning"><Icon name="warning" size={12} /></span
                  >{/if}{#if showDirty && isFileDirty(project, f)}<span
                    class="dot"
                    title="Unsaved changes">●</span
                  >{/if}
              </button>
            {/if}
          {/each}
          {#if naming?.mode === "new"}
            <input
              class="tab-input"
              placeholder="name.v"
              bind:value={nameInput}
              onkeydown={onNameKey}
              onblur={onNamingBlur}
              spellcheck="false"
              autocomplete="off"
              use:focusOnMount
            />
          {/if}
          </div>
          <button class="tab-add" title="New file" onclick={startNewFile}
            >+</button
          >
          <!-- Only once there's a place to go to, so a new project's tab bar
               stays as simple as it was. -->
          {#if menuState.back || menuState.forward}
            <div class="tab-go">
              {#each [{ by: -1, name: "back" }, { by: 1, name: "forward" }] as const as g (g.name)}
                <button
                  title={g.by < 0 ? "Go Back" : "Go Forward"}
                  aria-label={g.by < 0 ? "Go Back" : "Go Forward"}
                  disabled={!menuState[g.name]}
                  onmousedown={(e) => e.preventDefault()}
                  onclick={() => go(g.by)}><Icon name={g.name} size={14} /></button
                >
              {/each}
            </div>
          {/if}
          {#if tabsOverflow}
            <button
              class="tab-all"
              bind:this={allFilesButton}
              title="All files ({shortcutLabel()})"
              aria-label="All files"
              aria-expanded={fileList !== null}
              onmousedown={(e) => e.preventDefault()}
              onclick={toggleAllFiles}>▾</button
            >
          {/if}
        {/if}
      </div>
      {#if project && fileList}
        <FileList
          files={tabFiles(project.files).map((f) => f.name)}
          history={fileHistory}
          current={activeFile}
          main={mainFile(project)}
          {pinExtension}
          top={fileList.top}
          right={fileList.right}
          onPick={pickFromList}
          onClose={() => (fileList = null)}
        />
      {/if}
      {#if nameError}
        <!-- Focusable, so selecting it to copy doesn't end the naming. -->
        <div
          class="name-error"
          role="alert"
          tabindex="-1"
          bind:this={nameErrorEl}
          onblur={onNamingBlur}
        >
          {nameError}
        </div>
      {/if}
      {#if pinTab && !welcome}
        <div class="pin-bar">
          <div class="views" role="group" aria-label="Show the pin file as">
            {#each [["form", "Form"], ["text", "Text"]] as const as [view, label]}
              <button
                aria-pressed={pinView === view}
                title={view === "form"
                  ? "Choose the pins in a form"
                  : "Edit the file's text"}
                onclick={() => choosePinView(view)}>{label}</button
              >
            {/each}
          </div>
          <span class="about"
            ><b>{currentBoardInfo?.description ?? currentBoard}</b>{#if currentBoardInfo?.fpga}{" · "}{currentBoardInfo.fpga
                .label}{/if}</span
          >
          {#if pinFormShown}
            <span class="summary" class:bad={!pinSummary.ok} role="status">{pinSummary.text}</span>
          {/if}
          <span class="pin-help"><HelpButton screen="constraint-file" /></span>
        </div>
      {/if}
      <div
        class="code"
        style:display={welcome ||
        pinFormShown ||
        (activeFile === WIZARDS_FILE && wizardsText !== null)
          ? "none"
          : null}
      >
        <Editor
          bind:this={editor}
          onChange={onEdit}
          {onMove}
          onContextMenu={openEditorMenu}
          onHover={declarationOf}
          onGoTo={showDefinition}
          {dark}
          {lsp}
          projectDir={project?.dir ?? null}
          indentation={project?.build.indentation ?? DEFAULT_INDENTATION}
          lineLength={project?.build.lineLength ?? DEFAULT_LINE_LENGTH}
        />
      </div>
      {#if renaming}
        {@const at = renaming.at}
        <RenameBox
          title={renaming.title}
          found={renaming.found}
          reason={renaming.reason}
          problem={renaming.problem}
          place={() =>
            ("port" in at ? pinForm?.placeOf(at.row) : editor?.placeInWindow(at.line, at.column)) ?? null}
          onType={checkNewName}
          onRename={applyRename}
          onClose={closeRename}
        />
      {/if}
      {#if pinFormShown && project && currentBoard}
        {@const p = project}
        {@const board = currentBoard}
        <div class="wizards-page">
          <!-- Each reads the project as it is when it's called. -->
          <PinForm
            bind:this={pinForm}
            text={pinText}
            project={buildKey(p)}
            design={pinDesign}
            board={pinBoard}
            readPorts={() =>
              backend.listDesignPorts(
                buildKey(p),
                copySource(p),
                p.dir,
                filesForSave(p),
                board,
                currentBoardInfo ? toStore(currentBoardInfo, p.variant) : p.variant,
                p.build,
              )}
            readPins={() => backend.boardPins(board, currentVariant, boardsFolder, boardsSaved)}
            editFile={(text, ports, operations) =>
              backend.editPinFile(board, currentVariant, boardsFolder, boardsSaved, text, ports, operations)}
            onText={setPinText}
            onSummary={(s) => (pinSummary = s)}
            onPortMenu={(e, at) => {
              e.preventDefault();
              tabMenu = null;
              portMenu = { ...at, x: e.clientX, y: e.clientY };
            }}
            onStatus={(text, kind) => (status = { text, kind })}
            onShowLine={(line) => pinFile && revealLine(pinFile, line)}
          />
        </div>
      {/if}
      {#if !welcome && activeFile === WIZARDS_FILE && wizardsText !== null}
        <div class="wizards-page">
            <WizardsPage
              text={wizardsText}
              {wizards}
              boardName={currentBoard ? boardName(currentBoard) : ""}
              onEdit={editWizardsModule}
              onOpen={openWizardsModule}
              onAdd={(w) => openWizard(w, null)}
              instantiationOf={wizardsInstantiation}
              onDiagram={showWizardDiagram}
              onHover={declarationIn}
              busy={running !== null || !ready}
              checkUpdates={checkWizardsUpdates}
              onUpdate={updateWizardsModules}
              changed={wizardsChanged}
              onLineShown={() => {
                if (wizardsChanged) wizardsChanged = { ...wizardsChanged, line: null };
              }}
            />
          </div>
      {/if}
    </main>

    <!-- Shown with the output hidden too, so it can be dragged back up. -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="divider"
      style:height="{DIVIDER_HEIGHT}px"
      title={consoleVisible
        ? "Drag to resize; drag to the bottom to hide the output"
        : "Drag up to show the output"}
      onpointerdown={onDividerDown}
      onpointermove={onDividerMove}
      onpointerup={onDividerUp}
      onpointercancel={onDividerUp}
    ></div>

    <section
      class="console-area"
      style:height={consoleVisible && !collapsing ? `${consoleHeight}px` : undefined}
    >
      {#if consoleVisible}
      <div class="pane-tabs" role="tablist" aria-label="Bottom pane">
        <button
          role="tab"
          aria-selected={bottomTab === "output"}
          class:current={bottomTab === "output"}
          onclick={() => (bottomTab = "output")}>Output</button
        >
        <button
          role="tab"
          aria-selected={bottomTab === "serial"}
          class:current={bottomTab === "serial"}
          title="Serial Monitor (Tools > Serial Monitor)"
          onclick={showSerialMonitor}>Serial Monitor</button
        >
        {#if findOpen}
          <span class="closable" class:current={bottomTab === "find"}>
            <button
              role="tab"
              aria-selected={bottomTab === "find"}
              title="Find in this file or in the project"
              onclick={showFindTab}>Find</button
            >
            <button class="close" aria-label="Close Find" title="Close" onclick={closeFind}
              ><Icon name="close" size={10} /></button
            >
          </span>
        {/if}
      </div>
      {/if}
      {#if serialStarted}
        <!-- Kept open while the output is shown, so nothing is missed. -->
        <div
          class="serial-pane"
          style:display={consoleVisible && !collapsing && bottomTab === "serial" ? null : "none"}
        >
          <SerialMonitor
            bind:this={serialMonitor}
            board={currentBoard}
            {boardsFolder}
            {boardsSaved}
            baud={serialBaud}
            onBaud={setSerialBaud}
            active={consoleVisible && bottomTab === "serial"}
            busy={isBusy}
          />
        </div>
      {/if}
      {#if project}
        <!-- Kept while closed too: the text to find is there the next time. -->
        <div
          class="serial-pane"
          style:display={consoleVisible && !collapsing && bottomTab === "find" ? null : "none"}
        >
          <FindPane
            bind:this={findPane}
            bind:scope={findScope}
            shownFile={activeFile}
            selection={() => editor?.selectionPlace() ?? null}
            onFound={(found, searching) => editor?.setMatches(found, searching)}
            files={tabFiles(project.files)}
            fixedFile={WIZARDS_FILE}
            active={findOpen && consoleVisible && bottomTab === "find"}
            onShow={showMatch}
            onReplace={replaceFound}
            onUndo={undoReplaced}
            onStatus={(text) => {
              // Not over a running command's own.
              if (!isBusy) status = { text, kind: "ok" };
            }}
            onClose={closeFind}
          />
        </div>
      {/if}
      {#if consoleVisible}
      <!-- Focusable, so Select All and Copy can act on the output (and the
           keyboard can scroll it). -->
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <div
        class="console"
        style:display={collapsing || bottomTab !== "output" ? "none" : null}
        bind:this={consoleEl}
        tabindex="0"
        role="log"
        aria-label="Output"
        use:textMenu={{ clear: true }}
      >
        {#each consoleLines as line, i (i)}
          <div class="line">
            {#each line as seg, j (j)}{#if seg.link && project && findFile(project, seg.link.file)}<a
                  class="file-link"
                  href="#{seg.link.file}:{seg.link.line}"
                  style={seg.style || undefined}
                  title="Go to {seg.link.file} line {seg.link.line}"
                  onclick={(e) => {
                    // A link (not a button), so its text can be selected and
                    // copied with the rest of the output.
                    e.preventDefault();
                    jumpTo(seg.link!.file, seg.link!.line);
                  }}>{seg.text}</a
                >{:else if seg.newerPage}<a
                  class="file-link"
                  href="#newer"
                  style={seg.style || undefined}
                  title="Open the download page"
                  onclick={(e) => {
                    e.preventDefault();
                    downloadNewerIde();
                  }}>{seg.text}</a
                >{:else if seg.opens && project}<a
                  class="file-link"
                  href="#{seg.opens}"
                  style={seg.style || undefined}
                  title="Open {seg.text}"
                  onclick={(e) => {
                    e.preventDefault();
                    openFromOutput(seg.opens!);
                  }}>{seg.text}</a
                >{:else if seg.style}<span style={seg.style}
                  >{seg.text}</span
                >{:else}{seg.text}{/if}{/each}
          </div>
        {/each}
      </div>
      {/if}
      <!-- The status line: at the bottom of the window, below the output. -->
      <div
        class="status-bar"
        class:ok={!isBusy && !activity && status?.kind === "ok"}
        class:error={!isBusy && status?.kind === "error"}
      >
        <!-- The message with its color, apart from the buttons, which act on
             the pane and aren't part of an error (the user's report,
             2026-12-22). -->
        <div class="status-message">
          {#if isBusy}
            <span class="spinner" aria-label="Busy"></span>
          {/if}
          <span class="status-text" role="status">{statusText}</span>
          <!-- Its phase, beside the status, except for a diagram, whose status
               says it already. -->
          {#if running === "diagram" && !activity}
            <!-- Moving until a module is drawn, so a large one doesn't look
                 stuck at 0% (the user's request, 2026-12-22). The
                 percentage always shows, from 0%, though it isn't linear in
                 time: a module counts when it's drawn; next to the bar, as
                 every other's (the user's requests, 2026-12-23). -->
            <span class="setup-detail">{taskStep?.percent ?? 0}%</span>
            <progress value={taskStep?.percent ? taskStep.percent / 100 : undefined} max="1"></progress>
          {:else if running && taskStep && !activity}
            <span class="setup-detail"
              >{taskStep.message}{taskStep.percent != null
                ? ` ${taskStep.percent}%`
                : ""}</span
            >
            {#if taskStep.percent != null}
              <progress value={taskStep.percent / 100} max="1"></progress>
            {/if}
          {:else if updateStep && activity}
            <!-- Check for Updates: what downloads, as setup shows it. -->
            <span class="setup-detail"
              >{updateStep.message}{updateStep.percent != null
                ? ` ${updateStep.percent}%`
                : ""}</span
            >
            <progress
              value={updateStep.percent != null ? updateStep.percent / 100 : undefined}
              max="1"
            ></progress>
          {:else if settingUp && !activity && !running}
            {#if setupDetail}
              <span class="setup-detail">{setupDetail}</span>
            {/if}
            <progress value={downloadFraction ?? undefined} max="1"></progress>
          {/if}
          {#if undoRename}
            <button
              title="Undo the rename, in every file"
              onclick={() => setRenamed(undoRename!, "before")}>Undo</button
            >
          {/if}
          {#if !isBusy && status?.kind === "error"}
            <button class="dismiss" aria-label="Dismiss" title="Dismiss" onclick={() => (status = null)}>×</button>
          {/if}
        </div>
        {#if consoleVisible}
          <button
            title={bottomTab === "serial"
              ? "Clear the Serial Monitor"
              : bottomTab === "find"
                ? "Clear the search"
                : "Clear the output and the status"}
            onclick={clearOutput}
            >Clear</button
          >
        {/if}
        <button
          title="{consoleVisible ? 'Hide' : 'Show'} the output"
          onclick={() => setConsoleVisible(!consoleVisible)}
          >{consoleVisible ? "Hide ▾" : "Show ▴"}</button
        >
      </div>
    </section>
  </div>
</div>

<style>
  .layout {
    display: flex;
    flex-direction: column;
    height: 100%;
  }
  .split {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  .split.dragging {
    cursor: row-resize;
    user-select: none;
  }
  .divider {
    flex: none;
    cursor: row-resize;
    background: var(--border);
  }
  .divider:hover,
  .split.dragging .divider {
    background: var(--accent);
  }
  .toolbar {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 12px;
    background: var(--toolbar-bg);
    color: var(--toolbar-fg);
  }
  /* Near the smallest window, so its right end stays in the window. */
  @media (max-width: 760px) {
    .toolbar {
      gap: 5px;
    }
  }
  .toolbar-help {
    margin-left: auto;
  }
  .toolbar-help :global(.help) {
    width: 24px;
    height: 24px;
    margin: 0;
    font-size: 14px;
    color: var(--toolbar-fg);
    border-color: color-mix(in srgb, var(--toolbar-fg) 60%, transparent);
  }
  .toolbar button {
    display: grid;
    flex: none;
    place-items: center;
    padding: 0;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    border: none;
    background: var(--accent-strong);
    color: var(--toolbar-fg);
    font-size: 16px;
  }
  /* Whether the selected board is plugged in: a dot and a word. A button
     (it opens Connected Devices), so it must override `.toolbar button`,
     the round icon buttons: hence `.toolbar .board-link`. */
  /* The ⓘ next to the board: the Board Explorer at the board. */
  .toolbar .board-explorer {
    width: auto;
    height: auto;
    margin-left: -4px;
    padding: 2px 3px 2px 6px;
    font-size: 16px;
    line-height: 1;
    color: rgba(255, 255, 255, 0.75);
    border: none;
    border-radius: 4px;
    background: transparent;
    cursor: pointer;
  }
  .toolbar .board-explorer:hover {
    background: rgba(255, 255, 255, 0.12);
  }
  .toolbar .board-link {
    display: flex;
    align-items: center;
    gap: 6px;
    width: auto;
    height: auto;
    margin-left: 0;
    padding: 2px 6px 2px 3px;
    font-size: 12px;
    font-family: inherit;
    line-height: inherit;
    color: rgba(255, 255, 255, 0.65);
    white-space: nowrap;
    border: none;
    border-radius: 4px;
    background: transparent;
    cursor: pointer;
  }
  .toolbar .board-link:hover {
    background: rgba(255, 255, 255, 0.12);
  }
  .board-link::before {
    content: "";
    width: 8px;
    height: 8px;
    border-radius: 50%;
    border: 1.5px solid rgba(255, 255, 255, 0.65);
  }
  .toolbar .board-link.connected {
    color: #ffffff;
  }
  .board-link.connected::before {
    border-color: #7ee08a;
    background: #7ee08a;
  }
  .banner {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 12px;
    background: var(--banner-bg);
    border-bottom: 1px solid var(--border);
  }
  .banner span {
    flex: 1;
  }
  .banner.dev-engine {
    background: var(--warning-mark);
    color: #1f2328;
    overflow-wrap: anywhere;
  }
  .banner.error {
    background: var(--banner-error-bg);
    color: var(--banner-error-fg);
    border-bottom-color: transparent;
  }
  .banner.newer {
    padding: 10px 12px;
    background: var(--banner-newer-bg);
    color: var(--banner-newer-fg);
    border-bottom-color: var(--banner-newer-border);
  }
  .banner.newer span {
    font-weight: 600;
  }
  .banner.newer button.download {
    background: var(--banner-newer-fg);
    border-color: var(--banner-newer-fg);
    color: #ffffff;
    font-weight: 600;
  }
  .banner.newer button,
  .banner.error button {
    padding: 4px 14px;
    border: 1px solid currentColor;
    border-radius: 4px;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  .banner button.close {
    display: flex;
    flex: none;
    margin-left: 12px;
    padding: 4px;
    border-color: transparent;
  }
  .banner button.close:hover {
    background: color-mix(in srgb, currentColor 15%, transparent);
  }
  .editor {
    flex: 1;
    min-height: 0;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .tabs {
    display: flex;
    min-width: 0;
    border-bottom: 1px solid var(--border);
    background: var(--tabs-bg);
  }
  /* The tabs scroll by themselves when they don't fit (wheel, trackpad);
     the + and ▾ stay at its right end. As wide as its tabs otherwise, so a
     small project's + sits right after them, as before. */
  .tab-strip {
    display: flex;
    flex: 0 1 auto;
    min-width: 0;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .tab-strip::-webkit-scrollbar {
    display: none;
  }
  .tab-go {
    display: flex;
    flex: none;
    align-items: center;
    margin-left: auto;
    padding: 0 6px;
  }
  .tab-go button {
    display: flex;
    padding: 4px;
    border: none;
    border-radius: 5px;
    background: transparent;
    color: var(--muted);
    cursor: pointer;
  }
  .tab-go button:hover:not(:disabled) {
    background: var(--border);
    color: var(--fg);
  }
  .tab-go button:disabled {
    opacity: 0.35;
    cursor: default;
  }
  .tab-go + .tab-all {
    margin-left: 0;
  }
  .tab-all {
    margin-left: auto;
    padding: 4px 12px;
    border: none;
    border-left: 1px solid var(--border);
    background: transparent;
    color: var(--muted);
    font-size: 13px;
    cursor: pointer;
  }
  .tab-all:hover,
  .tab-all[aria-expanded="true"] {
    color: var(--fg);
  }
  .tab {
    flex: none;
    padding: 6px 14px;
    border: none;
    border-right: 1px solid var(--border);
    background: transparent;
    color: var(--muted);
    font: inherit;
    font-size: 13px;
    cursor: pointer;
    white-space: nowrap;
  }
  /* A testbench's flask (as Run Tests) or a pin file's pin, in the text color. */
  .tab-icon {
    display: inline-flex;
    vertical-align: -1px;
    margin-right: 5px;
    opacity: 0.8;
  }
  /* The shown file's tab never scrolls out of view: scrolling the tabs
     leaves it at the bar's left or right edge, so you always see which
     file you're editing (the user's report, 2026-11-20). */
  .tab-strip .tab.active {
    position: sticky;
    left: 0;
    right: 0;
    z-index: 1;
    /* Its left edge over other tabs when it sticks at the right (a shadow,
       not a border, so it doesn't double the next tab's border). */
    box-shadow: -1px 0 0 var(--border);
  }
  .tab.active {
    background: var(--bg);
    color: var(--fg);
    margin-bottom: -1px;
    border-top: 2px solid var(--accent);
    padding-top: 4px;
  }
  .tab-input {
    width: 140px;
    margin: 3px 6px;
    padding: 2px 6px;
    font: inherit;
    font-size: 13px;
    border: 1px solid var(--accent);
    border-radius: 3px;
    background: var(--bg);
    color: var(--fg);
  }
  .tab-add {
    padding: 4px 12px;
    border: none;
    background: transparent;
    color: var(--muted);
    font-size: 16px;
    cursor: pointer;
  }
  .tab-add:hover,
  .tab:hover {
    color: var(--fg);
  }
  .name-error {
    outline: none;
    user-select: text;
    padding: 4px 12px;
    font-size: 12px;
    color: var(--banner-error-fg);
    background: var(--banner-error-bg);
  }
  .context-menu {
    position: fixed;
    z-index: 10;
    display: flex;
    flex-direction: column;
    min-width: 140px;
    padding: 4px 0;
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: 6px;
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.2);
  }
  .context-menu button {
    padding: 5px 14px;
    border: none;
    background: transparent;
    color: var(--fg);
    font: inherit;
    font-size: 13px;
    text-align: left;
    cursor: pointer;
  }
  /* One highlight, as in a native menu: the focused item, which the mouse
     moves too (macOS's web view doesn't show :focus-visible for a menu
     opened by a right-click, found by the user, 2026-11-18). */
  .context-menu button:hover:not(:disabled),
  .context-menu button:focus:not(:disabled) {
    background: var(--accent);
    color: #fff;
    outline: none;
  }
  .context-menu hr {
    margin: 4px 0;
    border: none;
    border-top: 1px solid var(--border);
  }
  /* The toolbar's Wizards menu opens under its button. */
  .toolbar-menu-wrap {
    position: relative;
    display: inline-flex;
  }
  /* Just below the toolbar, not over its bottom edge (the user's request,
     2026-12-18): the toolbar's padding (8px) and a small gap. */
  .toolbar-menu-wrap :global(.add-menu) {
    top: calc(100% + 14px);
  }
  .toolbar-gap {
    width: 8px;
  }
  /* Same as the main actions, set slightly apart. */
  .toolbar button.secondary {
    margin-left: 4px;
  }
  .file-link {
    color: inherit;
    text-decoration: underline;
    cursor: pointer;
  }
  .file-link:hover {
    color: var(--accent);
  }
  .context-menu button:disabled {
    color: var(--muted);
    cursor: default;
  }
  .dot {
    margin-left: 6px;
    color: var(--accent);
  }
  .code {
    flex: 1;
    min-height: 0;
  }
  .pin-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 24px;
    padding: 12px 14px;
    border-bottom: 1px solid var(--border);
    background: var(--bg);
    font-size: 13px;
  }
  .pin-bar button {
    padding: 3px 14px;
    border: 1px solid var(--border);
    background: var(--bg);
    color: var(--fg);
    font: inherit;
    cursor: pointer;
  }
  .pin-bar .about {
    color: var(--muted);
  }
  .pin-bar .about b {
    color: var(--fg);
    font-weight: 600;
  }
  .pin-bar .pin-help {
    margin-left: auto;
  }
  .pin-bar .summary {
    color: var(--ansi-2);
  }
  .pin-bar .summary.bad {
    color: var(--error-mark);
  }
  .pin-bar .views {
    display: flex;
  }
  .pin-bar .views button:first-child {
    border-radius: 6px 0 0 6px;
  }
  .pin-bar .views button:last-child {
    border-left: 0;
    border-radius: 0 6px 6px 0;
  }
  .pin-bar .views button[aria-pressed="true"] {
    border-color: var(--accent);
    background: var(--accent);
    color: #fff;
  }
  .wizards-page {
    flex: 1;
    min-height: 0;
  }
  .welcome {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    /* Top-aligned, so the space above the title equals the space between
       it and the cards (--welcome-gap) at any window height. */
    --welcome-gap: 56px;
    justify-content: flex-start;
    padding: var(--welcome-gap) 24px 24px;
    text-align: center;
    overflow: auto;
  }
  .welcome h2 {
    margin: 0 0 6px;
    font-size: 26px;
    font-weight: 600;
    letter-spacing: -0.01em;
  }
  .welcome .motto {
    margin: 0;
    color: var(--muted);
    font-size: 15px;
  }
  .welcome p {
    max-width: 460px;
    margin: 16px 0 0;
    line-height: 1.5;
  }
  /* A click on a start button during the download: the line saying why
     nothing opened lights up for a moment. */
  .getting-ready {
    border-radius: 6px;
    padding: 2px 8px;
    transition: background-color 0.3s, color 0.3s;
  }
  .getting-ready.nudge {
    background: color-mix(in srgb, var(--accent) 22%, transparent);
  }
  .start-actions {
    display: flex;
    gap: 12px;
    margin-top: var(--welcome-gap);
  }
  .start-actions button {
    width: 156px;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    padding: 12px 14px 14px;
    font: inherit;
    text-align: left;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--bg);
    color: var(--fg);
    cursor: pointer;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05);
    transition:
      border-color 0.12s,
      box-shadow 0.12s,
      transform 0.12s;
  }
  .start-actions button:hover:not(:disabled) {
    border-color: var(--accent);
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.1);
    transform: translateY(-1px);
  }
  .start-actions button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .start-actions button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  /* Large enough to read at a glance (the user's request, 2026-11-21: they
     were 26 px). */
  .start-icon {
    display: flex;
    margin-bottom: 8px;
    color: var(--accent);
  }
  .start-title {
    font-size: 14px;
    font-weight: 600;
  }
  .start-hint {
    font-size: 12px;
    line-height: 1.4;
    color: var(--muted);
  }
  .recents {
    margin-top: 40px;
    width: 492px;
    max-width: 100%;
    text-align: left;
  }
  .recents h3 {
    margin: 0 0 8px;
    font-size: 12px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted);
  }
  .recents ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .recent {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 8px;
    border: none;
    border-radius: 6px;
    background: none;
    color: var(--accent);
    cursor: pointer;
    font: inherit;
    text-align: left;
  }
  .recent:hover {
    background: var(--tabs-bg);
  }
  .recent-name {
    font-weight: 600;
    color: var(--fg);
  }
  .recent-path {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--muted);
    font-size: 12px;
  }

  .console-area {
    flex: none;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .pane-tabs {
    display: flex;
    background: var(--tabs-bg);
    border-bottom: 1px solid var(--border);
  }
  .pane-tabs button {
    border: 0;
    border-bottom: 2px solid transparent;
    background: none;
    padding: 4px 12px;
    font: inherit;
    font-size: 12px;
    color: var(--muted);
    cursor: pointer;
  }
  .pane-tabs button.current {
    color: var(--fg);
    border-bottom-color: var(--accent);
  }
  /* A tab with a close button, underlined as one. */
  .pane-tabs .closable {
    display: flex;
    border-bottom: 2px solid transparent;
  }
  .pane-tabs .closable.current {
    border-bottom-color: var(--accent);
  }
  .pane-tabs .closable button {
    border-bottom: 0;
  }
  .pane-tabs .closable.current button {
    color: var(--fg);
  }
  .pane-tabs .closable .close {
    display: inline-flex;
    align-items: center;
    padding: 0 8px 0 0;
    margin-left: -4px;
    opacity: 0.7;
  }
  .pane-tabs .closable .close:hover {
    opacity: 1;
  }
  .serial-pane {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  .status-bar {
    display: flex;
    align-items: center;
    gap: 8px;
    padding-right: 12px;
    background: var(--tabs-bg);
    border-top: 1px solid var(--border);
    font-size: 12px;
  }
  .status-message {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 12px;
  }
  .status-bar.ok .status-message {
    background: var(--status-ok-bg);
    color: var(--status-ok-fg);
  }
  .status-bar.error .status-message {
    background: var(--banner-error-bg);
    color: var(--banner-error-fg);
  }
  /* Busy indicator, as in Arduino's progress notifications. */
  .spinner {
    flex: none;
    width: 11px;
    height: 11px;
    border: 2px solid currentColor;
    border-right-color: transparent;
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
    opacity: 0.8;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  .status-text {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .setup-detail {
    flex: none;
  }
  .status-bar progress {
    flex: none;
    width: 160px;
  }
  .status-bar button {
    padding: 1px 10px;
    border: 1px solid currentColor;
    border-radius: 3px;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
    opacity: 0.8;
  }
  .status-bar .dismiss {
    flex: none;
    margin: -4px 0;
    padding: 0 6px;
    border: 0;
    font-size: 16px;
    line-height: 1;
  }
  .toolbar button:disabled {
    opacity: 0.45;
  }
  .toolbar button:not(:disabled) {
    cursor: pointer;
  }
  .toolbar button.busy {
    opacity: 1;
    box-shadow: 0 0 0 2px var(--toolbar-fg);
  }
  /* Debug while its session is open (the Debugger window shows it). */
  .toolbar button.on {
    box-shadow: 0 0 0 2px var(--toolbar-fg) inset;
  }
  /* A problem in the file: a red circle or yellow triangle with "!" after
     its name (not a colored line, which read like the selected tab's). */
  .problem-icon {
    display: inline-flex;
    vertical-align: -1px;
    margin-left: 5px;
  }
  .problem-icon.error {
    color: var(--error-mark);
  }
  .problem-icon.warning {
    color: var(--warning-mark);
  }
  .console:focus {
    outline: none;
  }
  .console {
    flex: 1;
    min-height: 0;
    box-sizing: border-box;
    overflow: auto;
    padding: 8px 12px;
    background: var(--console-bg);
    color: var(--console-fg);
    font-family: ui-monospace, Menlo, Consolas, monospace;
    font-size: 12px;
  }
  .line {
    white-space: pre-wrap;
  }
</style>
