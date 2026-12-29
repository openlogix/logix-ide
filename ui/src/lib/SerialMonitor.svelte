<!--
  The Serial Monitor (Tools > Serial Monitor, the bottom pane's second tab),
  as Arduino IDE's. Logix Engine does the work (its serial tools): it finds
  the board's serial port from the board's data, keeps the session, pauses
  it while Upload writes the board and reopens it after an unplug. This
  only opens the port, shows what arrives and sends what the user types.
-->
<script lang="ts">
  import HelpButton from "./HelpButton.svelte";
  import { onDestroy, onMount, tick, untrack } from "svelte";
  import { backend, type SerialChoice, type SerialEvent } from "./backend";
  import {
    controlByte,
    hexBytes,
    hexDigits,
    hexLines,
    hexText,
    LineHistory,
    parseHex,
    sendPaced,
    serialLines,
    splitPaste,
    textParts,
    type HexLine,
    type SerialLine,
  } from "./serial";
  import { findPort, portToOpen, savedPort, savePort } from "./serialPort";
  import { PlotPoints, type PlotPoint } from "./plot";
  import SerialPlot from "./SerialPlot.svelte";
  import MessageBar from "./MessageBar.svelte";
  import { textMenu } from "./textMenu";

  interface Props {
    /** The toolbar's board: its UART is the port opened by itself. */
    board: string | null;
    /** The project's boards folder, for its own boards' data. */
    boardsFolder: string | null;
    boardsSaved: boolean;
    /** The project's speed (bits per second). */
    baud: number;
    /** The user chose another speed: saved with the project. */
    onBaud: (baud: number) => void;
    /** Whether the tab is shown: the port opens the first time it is. */
    active: boolean;
    /** A task runs, such as Upload, which uses the USB device: the ports
     * aren't listed meanwhile. */
    busy: boolean;
  }
  let { board, boardsFolder, boardsSaved, baud, onBaud, active, busy }: Props = $props();

  const BAUDS = [9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600];
  const ENDINGS = [
    { value: "\n", label: "Newline" },
    { value: "\r\n", label: "CR + LF" },
    { value: "\r", label: "CR" },
    { value: "", label: "Nothing" },
  ];

  // Per-user conveniences, kept across runs.
  function stored(key: string, fallback: string): string {
    try {
      return localStorage.getItem(key) ?? fallback;
    } catch {
      return fallback;
    }
  }
  function store(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Not kept: fine.
    }
  }
  let ending = $state(stored("logix.serial.ending", "\n"));
  /** Each key goes to the board as it's pressed, as in a terminal: Line
   * buffer off, the default. Kept under its own key, so the default
   * reaches everyone (the old key, logix.serial.liveKeys, saved it). */
  let noLineBuffer = $state(stored("logix.serial.lineBuffer", "false") !== "true");
  /** The output shows bytes in hex, and the message bar takes them (the
   * user's choice of the preview, 2026-12-26). Both views are kept as things
   * arrive, so switching shows the same data the other way. */
  type View = "text" | "hex" | "plot";
  let view = $state<View>((["hex", "plot"] as const).find((v) => v === stored("logix.serial.view", "text")) ?? "text");
  const hexView = $derived(view === "hex");
  /** The numbers the board sends, as curves (SerialPlot, the user's choice
   * of the preview, 2026-12-27). Nothing is typed in it. */
  const plotView = $derived(view === "plot");
  /** Bytes in hex are typed a line at a time only. */
  const liveKeys = $derived(noLineBuffer && view === "text");
  let timestamps = $state(stored("logix.serial.timestamps", "false") === "true");
  /** Shows what's sent in the output too, for a design that doesn't echo
   * it back. Off by default: the serial example echoes. */
  let localEcho = $state(stored("logix.serial.localEcho", "false") === "true");
  $effect(() => store("logix.serial.ending", ending));
  $effect(() => store("logix.serial.lineBuffer", String(!noLineBuffer)));
  $effect(() => store("logix.serial.view", view));
  $effect(() => store("logix.serial.timestamps", String(timestamps)));
  $effect(() => store("logix.serial.localEcho", String(localEcho)));
  /** The port the user chose for a board, such as an external USB to
   * serial adapter wired to it: opened by itself next time, when it's
   * there. Per user (a port's name is this computer's), by board ID. */
  const chosenKey = (b: string | null) => `logix.serial.port.${b ?? ""}`;

  let choices = $state<SerialChoice[]>([]);
  /** The port open (or being opened) now. */
  let chosen = $state<SerialChoice | null>(null);
  /** The board `chosen` is for: another board has a port of its own. */
  let chosenFor: string | null = null;
  function setChosen(c: SerialChoice | null, forBoard: string | null) {
    chosen = c;
    chosenFor = forBoard;
  }
  /** The port to open again: `chosen`, if it's the board's. */
  const again = () => (chosenFor === board ? (chosen ?? undefined) : undefined);
  let open = $state(false);
  let connecting = $state(false);
  /** A line for the user above the output, such as why nothing is open. */
  let note = $state<{ text: string; warn: boolean } | null>(null);
  let lines = $state<SerialLine[]>([]);
  /** The Hex view's lines. */
  let hexed = $state.raw<HexLine[]>([]);
  /** The Plot view's points, kept in every view, and those it shows: taken
   * once a frame at most, since a fast board sends far more often. */
  const plotted = new PlotPoints();
  let plotPoints = $state.raw<PlotPoint[]>([]);
  const PLOT_COUNTS = [100, 300, 1000, 3000];
  let plotCount = $state(
    PLOT_COUNTS.find((n) => String(n) === stored("logix.serial.plotLines", "")) ?? 300,
  );
  $effect(() => store("logix.serial.plotLines", String(plotCount)));
  /** Pause: the points at that moment, still, while more arrive. */
  let plotPaused = $state.raw<PlotPoint[] | null>(null);
  let plotFrame = 0;
  function drawPlot() {
    if (plotFrame || !plotView || plotPaused) return;
    plotFrame = requestAnimationFrame(() => {
      plotFrame = 0;
      plotPoints = plotted.points.slice(-plotCount);
    });
  }
  // The view, the lines to show or Pause changed.
  $effect(() => {
    void [view, plotCount, plotPaused];
    untrack(drawPlot);
  });
  onDestroy(() => cancelAnimationFrame(plotFrame));
  let input = $state("");
  /** What's typed in the Hex view's message bar, its bytes, and the lines
   * sent from it. */
  let hexInput = $state("");
  const typed = $derived(parseHex(hexInput));
  const hexHistory = new LineHistory();
  /** The lines sent from the message bar, for Up and Down (the user's
   * request, 2026-12-07). */
  const history = new LineHistory();
  let outEl: HTMLDivElement | undefined = $state();
  /** The message bar. */
  let bar: MessageBar | undefined = $state();
  /** Without Line buffer: a hidden text area takes the keys typed in the output
   * (as terminals in a web page do), so pasting and accented letters work. */
  let keysEl: HTMLTextAreaElement | undefined = $state();
  /** Whether it has the focus: the output then shows a cursor. */
  let typing = $state(false);
  let composing = false;
  /** What the user closed: nothing reopens it by itself until they connect. */
  let userClosed = $state(false);
  /** The port is closed but Logix Engine's session waits to reopen it: the
   * board is being programmed or is away. */
  let held = $state(false);
  /** The port to open isn't there and no session waits for it (a session
   * needs an open port to start): looked for every second (look), so a
   * board that's away, such as in its bootloader, needs no click when it's
   * back (a contributor's report, 2026-12-21). */
  let away = $state(false);
  /** The port `away` is for; null for any port the board can have. */
  let awayPort: SerialChoice | null = null;
  /** No port is known to be the board's: the user chooses. Looked for every
   * second as well, so the menu has the ports there now, and the board's own
   * port opens if it comes. */
  let asking = $state(false);
  /** Tries left to open a port that just came back: Linux may take a
   * moment to give access to it. */
  let awayTries = 0;
  const waiting = $derived(!open && (held || away));
  /** The chosen port among those there now; none: the menu says so. */
  const listed = $derived(chosen ? findPort(choices, chosen) : undefined);
  /** The board and speed the last try to open a port was for: tried once
   * each, so a board whose port can't be chosen by itself isn't tried again
   * and again (only connecting or a choice tries again). */
  let triedFor: string | null = null;
  /** When the board last sent something (performance.now()): pasted lines
   * wait for its reply to each one to end (sendPaced). */
  let lastRx = 0;
  /** Pasted lines being sent: which one, of how many. */
  let pacing = $state<{ n: number; count: number } | null>(null);
  /** Stop, Disconnect: the pasted lines not sent yet are dropped. */
  let stopPacing = false;

  /** Whether the output follows new text: true while it's scrolled to its
   * end; scrolled up to read, it stays put (the user's report, 2026-11-20).
   * Set only by scrolling (onOutScroll), not measured when text arrives:
   * the output getting shorter, such as when Line buffer adds the message
   * bar, isn't the user scrolling up (the user's report, 2026-12-07). */
  let following = true;
  function onOutScroll() {
    if (outEl) following = outEl.scrollHeight - outEl.scrollTop - outEl.clientHeight < 8;
  }
  function toEnd() {
    if (following && outEl) outEl.scrollTop = outEl.scrollHeight;
  }
  // A new size (the message bar shown or hidden, the pane or window
  // resized) keeps the end in view while following.
  $effect(() => {
    if (!outEl) return;
    const seen = new ResizeObserver(toEnd);
    seen.observe(outEl);
    return () => seen.disconnect();
  });
  /** Text from the board, or sent (Local echo), and its bytes. */
  function addText(text: string, kind: "rx" | "tx", bytes: number[]) {
    // Every line keeps its time; Timestamps only shows or hides them.
    const now = new Date();
    lines = serialLines(lines, text, now);
    hexed = hexLines(hexed, kind, bytes, now);
    // Only what the board sends, never Local echo.
    if (kind === "rx") {
      plotted.add(text);
      drawPlot();
    }
    queueMicrotask(toEnd);
  }
  function addNote(text: string) {
    const now = new Date();
    lines = serialLines(lines, null, now, text);
    hexed = hexLines(hexed, "note", text, now);
    queueMicrotask(toEnd);
  }

  /** Empties the monitor: the status bar's Clear, while this tab is shown. */
  export function clear() {
    lines = [];
    hexed = [];
    plotted.clear();
    plotPoints = [];
    plotPaused = null;
  }

  /**
   * A port's hover text, a line each: what it is (Logix Engine's
   * description, such as "The Alhambra II's serial port" or "The Alhambra
   * II's programming port"), its name, its device and its USB interface.
   */
  function portTip(c: SerialChoice): string {
    return [
      c.description || `A serial port of ${c.who}`,
      c.port,
      `Device: ${c.label}`,
      c.interface != null ? `USB interface ${c.interface}` : null,
    ]
      .filter(Boolean)
      .join("\n");
  }

  function label(c: SerialChoice): string {
    const where = c.interface != null ? `, interface ${c.interface}` : "";
    return `${c.port} (${c.who}${where})`;
  }

  /** Waits for a port to be there (look); null: any the board can have. */
  function waitFor(port: SerialChoice | null) {
    if (!away) awayTries = 5;
    away = true;
    awayPort = port;
  }
  /** Updates the menu's ports, only when they changed, so an open menu isn't
   * drawn again. */
  function setChoices(found: SerialChoice[]) {
    if (JSON.stringify(found) !== JSON.stringify(choices)) choices = found;
  }

  /** Whether the port waited for is there now: opens it. */
  let looking = false;
  async function look() {
    if (looking || connecting) return;
    looking = true;
    try {
      const found = await backend.serialPorts(boardsFolder, boardsSaved, board, true);
      if (!(away || asking) || connecting) return;
      setChoices(found);
      const wanted = away ? awayPort : null;
      const back = portToOpen(found, wanted);
      // It's there; or ports came, or the last one went: another message.
      if (back) {
        waitFor(wanted);
        await connect(back);
      } else if (!wanted && away === (found.length > 0)) await connect();
    } catch {
      // Looked for again in a second.
    } finally {
      looking = false;
    }
  }
  $effect(() => {
    if (!(away || asking) || !active) return;
    const timer = setInterval(look, 1000);
    return () => clearInterval(timer);
  });
  // Otherwise too, while a port is open or closed, the menu has the ports
  // there now, so another can always be chosen (the user's report,
  // 2026-12-22), also while another window is in front.
  async function refresh() {
    if (looking || connecting || busy || document.hidden) return;
    looking = true;
    try {
      const found = await backend.serialPorts(boardsFolder, boardsSaved, board, true);
      if (!connecting) setChoices(found);
    } catch {
      // Kept as they were.
    } finally {
      looking = false;
    }
  }
  $effect(() => {
    if (away || asking || !active) return;
    const timer = setInterval(refresh, 3000);
    return () => clearInterval(timer);
  });

  /** What to do once the port being opened is: another board, speed or port
   * came meanwhile. */
  let next: (() => void) | null = null;
  async function connect(choice?: SerialChoice) {
    if (connecting) {
      next = () => connect(choice);
      return;
    }
    connecting = true;
    userClosed = false;
    held = false;
    asking = false;
    let pick: SerialChoice | undefined;
    const forBoard = board;
    try {
      setChoices(await backend.serialPorts(boardsFolder, boardsSaved, forBoard, false));
      const saved = savedPort(stored(chosenKey(forBoard), ""));
      const wanted = choice ?? saved;
      pick = portToOpen(choices, wanted);
      if (!pick && wanted) {
        // Never another port in its place: it may be another board's. Nor
        // does an earlier board's session wait for its port.
        await backend.serialClose();
        open = false;
        setChosen(wanted, forBoard);
        waitFor(wanted);
        note = { text: awayText(wanted), warn: true };
        return;
      }
      if (!pick) {
        await backend.serialClose();
        setChosen(null, forBoard);
        open = false;
        away = false;
        if (choices.length) asking = true;
        else waitFor(null);
        note = choices.length
          ? { text: "Choose the board's serial port.", warn: false }
          : { text: "No serial port found. Waiting for one to appear.", warn: true };
        return;
      }
      await backend.serialOpen(pick.port, baud, pick.device);
      setChosen(pick, forBoard);
      // Kept as its name only, by Logix IDE 2026.12.21 and earlier: from now
      // on by its device.
      if (saved && !saved.usb && pick.port === saved.port) store(chosenKey(forBoard), savePort(pick));
      open = true;
      away = false;
      note = null;
      plotted.restart();
      addNote(`Opened ${label(pick)} at ${baud} baud.`);
    } catch (e) {
      open = false;
      let text = String((e as { message?: string })?.message ?? e);
      if (pick) setChosen(pick, forBoard);
      if (awayTries-- <= 0) {
        away = false;
      }
      note = { text, warn: true };
    } finally {
      connecting = false;
      const then = next;
      next = null;
      then?.();
      if (wantFocus && !then) {
        wantFocus = false;
        await tick();
        if (active) focusTyping();
      }
    }
  }

  /** Waiting for a port that isn't there. */
  function awayText(c: SerialChoice): string {
    const other = choices.length ? " Or choose another port." : "";
    return `Waiting for the board: its serial port, ${c.port}, isn't there. It opens when the board is back.${other}`;
  }

  async function disconnect() {
    stopPacing = true;
    userClosed = true;
    open = false;
    held = false;
    away = false;
    asking = false;
    try {
      await backend.serialClose();
    } catch {
      // Closed anyway.
    }
    if (chosen) addNote(`Closed ${chosen.port}.`);
    note = { text: "Disconnected. Click Disconnected to connect again.", warn: false };
  }

  /** Sends `text`; with Local echo, shows `echo` (what was sent, unless
   * said otherwise) in the output, in order with what arrives. */
  async function send(text: string, echo = text) {
    if (!open || text === "") return;
    await write(utf8(text), echo);
  }
  const utf8 = (text: string) => new TextEncoder().encode(text);
  /** Sends `bytes`, shown as `echo` in the text. Whether they were sent. */
  async function write(bytes: Uint8Array, echo: string): Promise<boolean> {
    if (localEcho) addText(echo, "tx", [...bytes]);
    try {
      await backend.serialWrite(bytes);
      return true;
    } catch (e) {
      note = { text: String((e as { message?: string })?.message ?? e), warn: true };
      return false;
    }
  }
  /** The Hex view's line: its bytes alone, with no ending. */
  function sendHex() {
    if (!open || typed.error || !typed.bytes.length) return;
    const bytes = new Uint8Array(typed.bytes);
    hexHistory.add(hexInput);
    hexInput = "";
    write(bytes, new TextDecoder().decode(bytes));
  }
  function sendLine() {
    history.add(input);
    const text = input + ending;
    input = "";
    send(text);
  }
  /**
   * Pasted lines, a line at a time (sendPaced): each waits for the board's
   * reply to the one before, so a design with a small receive queue, such as
   * the Forth example, loses nothing. Each line ends as Enter does
   * (enterText), so they're never run together. False when stopped.
   */
  async function sendLines(list: string[]): Promise<boolean> {
    if (!open || !list.length) return true;
    stopPacing = false;
    let failed = false;
    pacing = { n: 0, count: list.length };
    try {
      return await sendPaced(list, enterText(), {
        write: async (text) => {
          if (!(await write(utf8(text), text))) failed = true;
        },
        lastRx: () => lastRx,
        now: () => performance.now(),
        sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
        stopped: () => stopPacing || failed || !open,
        progress: (n, count) => (pacing = { n, count }),
      });
    } finally {
      pacing = null;
      await tick();
      if (active) focusTyping();
    }
  }
  /** Text with line breaks pasted in the message bar: its lines go at once,
   * paced; what follows the last break stays in the bar. */
  function pasteLines(list: string[]) {
    for (const l of list) history.add(l);
    sendLines(list);
  }

  // Without Line buffer. What Enter sends: the chosen ending, or a carriage
  // return with Nothing, since Enter must send something.
  const enterText = () => ending || "\r";
  /** Ctrl keys and Escape: their byte, to the board at once. With Line
   * buffer, they go in the line instead (MessageBar). */
  function sendControl(e: KeyboardEvent): boolean {
    const selected = !(window.getSelection()?.isCollapsed ?? true);
    const byte = e.isComposing ? null : controlByte(e, selected, navigator.platform);
    if (!byte) return false;
    e.preventDefault();
    send(byte);
    return true;
  }
  /** Ctrl keys, Escape, Enter and Backspace, from the hidden text area or the output. */
  function liveKey(e: KeyboardEvent): boolean {
    if (sendControl(e)) return true;
    if (e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return false;
    if (e.key === "Enter") {
      e.preventDefault();
      send(enterText());
      return true;
    }
    if (e.key === "Backspace") {
      // A backspace (Ctrl+H, 0x08); Local echo erases a character.
      e.preventDefault();
      send("\b", "\b \b");
      return true;
    }
    return false;
  }
  /** Typed text, from the hidden text area: sent as it comes. */
  function liveInput() {
    if (!keysEl || composing) return;
    const text = keysEl.value;
    keysEl.value = "";
    sendText(text);
  }
  /** Without Line buffer, what the output's Paste does (textMenu): none
   * with it (undefined), greyed out while nothing can be sent (null). */
  function outPaste() {
    if (!liveKeys) return undefined;
    return open && !pacing ? sendText : null;
  }
  /** Lines a line at a time (sendLines), each break as Enter. */
  async function sendText(text: string) {
    focusKeys();
    const { lines: list, rest } = splitPaste(text);
    if (list.length && !(await sendLines(list))) return;
    if (rest) send(rest);
  }
  function focusKeys() {
    if (liveKeys && open) keysEl?.focus({ preventScroll: true });
  }
  /** A click in the output types there; a drag selects text to copy. */
  function onOutClick(e: MouseEvent) {
    // A triple click selects the line, also on a control character's box,
    // which would only select itself (the user's report, 2026-12-21).
    const line = e.detail >= 3 && (e.target as Element).closest(".control")?.closest(".line");
    if (line) window.getSelection()?.selectAllChildren(line);
    if (window.getSelection()?.isCollapsed ?? true) focusKeys();
  }
  /** Keys pressed while the output has the focus (after selecting text):
   * on to the hidden text area, which gets the key's text. */
  function onOutKey(e: KeyboardEvent) {
    if (!liveKeys || !open || liveKey(e)) return;
    const paste = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "v";
    if (paste || (e.key.length === 1 && !e.metaKey && !e.ctrlKey)) focusKeys();
  }
  /** Where the cursor shows: the open line from the board, at its column. */
  function caretAt(l: SerialLine, i: number): boolean {
    return typing && i === lines.length - 1 && l.kind === "rx" && !l.done;
  }
  /** The line's text before the cursor and after it: the cursor is a
   * blinking bar between characters (the user's request, 2026-12-05). */
  function caretParts(l: SerialLine): [string, string] {
    const chars = [...l.text];
    return [chars.slice(0, l.column).join(""), chars.slice(l.column).join("")];
  }

  /** Where the user types: the message bar (Line buffer), or the output.
   * Focused when the tab is shown, so typing needs no click first (the
   * user's request, 2026-12-06). */
  function focusTyping() {
    if (!open) return;
    if (liveKeys) keysEl?.focus({ preventScroll: true });
    else bar?.focus();
  }
  /** Line buffer turned on or off: typing goes on in the new place. */
  async function setLineBuffer(on: boolean) {
    noLineBuffer = !on;
    await tick();
    focusTyping();
  }
  /** Text, Hex or Plot: at the end again if it was, and typing goes on. */
  async function setView(to: View) {
    const end = following;
    view = to;
    await tick();
    following = end;
    toEnd();
    focusTyping();
  }
  /** The tab was shown while the port wasn't open yet (its field is then
   * disabled): focused once the port opens, by the connect it starts. */
  let wantFocus = false;
  $effect(() => {
    if (!active) {
      wantFocus = false;
      return;
    }
    untrack(() => {
      if (open) tick().then(() => active && focusTyping());
      else wantFocus = true;
    });
  });

  function onEvent(ev: SerialEvent) {
    if (ev.kind === "read") {
      // The bytes may be the start of a character, with no text yet.
      if (ev.hex) {
        lastRx = performance.now();
        addText(ev.text, "rx", hexBytes(ev.hex));
      }
      for (const m of ev.events) addNote(m);
      // Closed or opened again, such as after Upload.
      if (ev.events.length || !ev.open) plotted.restart();
      open = ev.open;
      held = !ev.open;
      away = false;
      asking = false;
      if (chosen && ev.port && ev.port !== chosen.port) {
        // The same port, back under another name.
        const [was, now] = [chosen.port, ev.port];
        chosen = { ...chosen, port: now };
        choices = choices.filter((c) => c.port !== now).map((c) => (c.port === was ? { ...c, port: now } : c));
      }
      if (ev.open) note = null;
      else if (ev.events.length) note = { text: ev.events[ev.events.length - 1], warn: true };
    } else {
      // The session ended (such as the engine restarting for an update):
      // open it again, unless the user closed it.
      open = false;
      held = false;
      addNote(ev.message);
      if (!userClosed) setTimeout(() => active && !open && connect(again()), 2000);
    }
  }

  let unlisten: (() => void) | null = null;
  onMount(() => {
    backend.onSerial(onEvent).then((u) => (unlisten = u));
  });
  onDestroy(() => {
    unlisten?.();
    backend.serialClose().catch(() => {});
  });

  // Opens when the tab is first shown, and again for another board or
  // speed: once each (triedFor).
  $effect(() => {
    const key = `${board}|${baud}`;
    if (!active || key === triedFor) return;
    if (userClosed) {
      // Another board: the port that was open isn't its own.
      if (untrack(() => chosen) && chosenFor !== board) chosen = null;
      return;
    }
    triedFor = key;
    away = false;
    asking = false;
    untrack(() => {
      if (connecting) next = () => connect(again());
      else connect(again());
    });
  });

  function choose(e: Event) {
    const port = (e.target as HTMLSelectElement).value;
    const c = choices.find((x) => x.port === port);
    if (!c) return;
    // The board's own UART needs no memory: it's opened by itself anyway.
    store(chosenKey(board), c.boardUart ? "" : savePort(c));
    connect(c);
  }
</script>

<!-- Control characters in a small box each (textParts). No line breaks
     inside: the output keeps white space. -->
{#snippet shown(text: string)}{#each textParts(text) as p, i (i)}{#if p.title}<span class="control" title={p.title} data-copy={p.copy}>{p.text}</span>{:else}{p.text}{/if}{/each}{/snippet}

<div class="monitor">
  <div class="bar">
    <!-- Always a menu, so another port can be chosen at any time, also with
         one port or while the chosen one is away (the user's report,
         2026-12-22). Just the port names; the device and interface on hover. -->
    <span class="port">
      <select
        aria-label="Serial port"
        title={chosen ? portTip(chosen) : choices.length ? "Choose the board's serial port" : "No serial port found"}
        value={listed?.port ?? ""}
        onchange={choose}
      >
        {#if !listed}
          <option value="" disabled
            >{chosen ? (open ? chosen.port : `${chosen.port} (not there)`) : choices.length ? "Choose a port…" : "No port"}</option
          >
        {/if}
        {#each choices.filter((c) => !c.other) as c (c.port)}
          <option value={c.port} title={portTip(c)}>{c.port}</option>
        {/each}
        {#if choices.some((c) => c.other)}
          <!-- Ports Logix Engine tied to no device: still the user's to choose. -->
          <optgroup label="Other serial ports">
            {#each choices.filter((c) => c.other) as c (c.port)}
              <option value={c.port} title={portTip(c)}>{c.port}</option>
            {/each}
          </optgroup>
        {/if}
      </select>
    </span>
    <!-- The speed next to the port: the two say what is open. -->
    <label class="field"
      >Baud
      <select
        aria-label="Baud rate"
        value={String(baud)}
        onchange={(e) => onBaud(Number((e.target as HTMLSelectElement).value))}
      >
        {#each BAUDS as b (b)}<option value={String(b)}>{b}</option>{/each}
      </select>
    </label>
    <!-- One switch for the connection: it says the state, in words and
         with its dot, and a click changes it (the user's requests,
         2026-11-25, in place of a Connect/Disconnect button and a dot).
         Waiting: the port opens by itself; a click gives up. Connecting
         again would end the session that waits (found 2026-12-21). -->
    <button
      class="state"
      class:on={open}
      class:waiting
      role="switch"
      aria-checked={open || waiting}
      aria-label="Connection"
      disabled={connecting}
      title={open
        ? "Connected: click to disconnect, so other programs can open the port"
        : waiting
          ? "Waiting for the board: the port opens when it's ready. Click to stop waiting"
          : "Disconnected: click to connect"}
      onclick={() => (open || waiting ? disconnect() : connect(again()))}
      ><span class="dot"></span>{connecting ? "Connecting…" : open ? "Connected" : waiting ? "Waiting…" : "Disconnected"}</button
    >
    <span class="spacer"></span>
    <!-- How things show, then how they're sent (the user's order, 2026-12-26). -->
    <span class="views" role="group" aria-label="Show what arrives as">
      <button aria-pressed={view === "text"} title="Show what the board sends as text" onclick={() => setView("text")}
        >Text</button
      ><button
        aria-pressed={hexView}
        title="Show every byte the board sends as two hex digits, with its text beside it, and send bytes typed in hex"
        onclick={() => setView("hex")}>Hex</button
      ><button
        aria-pressed={plotView}
        title="Draw the numbers in the lines the board sends, such as target:200 value:143, as curves"
        onclick={() => setView("plot")}>Plot</button
      >
    </span>
    {#if plotView}
      <label class="field" title="How many points the plot shows: one for each line the board sends"
        >Show
        <select aria-label="Points to show" bind:value={plotCount}>
          {#each PLOT_COUNTS as n (n)}<option value={n}>{n} points</option>{/each}
        </select>
      </label>
      <button
        class="pause"
        title={plotPaused ? "Go on with the newest points" : "Hold the plot still; what the board sends meanwhile is kept"}
        onclick={() => (plotPaused = plotPaused ? null : plotted.points.slice())}>{plotPaused ? "Continue" : "Pause"}</button
      >
    {/if}
    <!-- In Plot, only what it uses: nothing is sent from it. -->
    <label class="check" class:hidden={plotView} title="Also show what you send in the output, for a design that doesn't echo it back"
      ><input type="checkbox" bind:checked={localEcho} /> Local echo</label
    >
    <label class="check" class:hidden={plotView}><input type="checkbox" bind:checked={timestamps} /> Timestamps</label>
    <!-- Not for bytes in hex, which are typed in the bar and sent alone:
         hidden, and the others move to the right edge (the user's
         requests, 2026-12-26). -->
    <!-- Line buffer, on by default; off, each key goes as it's pressed (the
         user's request, 2026-12-07; it was "Send each key", the other way
         round, and its saved choice is kept as it was). -->
    <label
      class="check"
      class:hidden={view !== "text"}
      title="Type a line in the bar below and send it with Enter. Off: type in the output, and each key goes to the board as you press it, as in a terminal"
      ><input type="checkbox" checked={!liveKeys} onchange={(e) => setLineBuffer(e.currentTarget.checked)} /> Line buffer</label
    >
    <label class="field" class:hidden={view !== "text"}
      >Enter sends
      <select aria-label="Line ending" bind:value={ending}>
        {#each ENDINGS as e (e.label)}<option value={e.value}>{e.label}</option>{/each}
      </select>
    </label>
    <HelpButton screen="serial-monitor" />
  </div>
  {#if note}
    <div class="note" class:warn={note.warn} role="status">{note.text}</div>
  {/if}
  {#if pacing}
    <div class="note pacing" role="status">
      Sending line {pacing.n} of {pacing.count}…
      <button title="Stop sending: the lines not sent yet are dropped" onclick={() => (stopPacing = true)}>Stop</button>
    </div>
  {/if}
  <div class="out-area">
    {#if plotView}
      <SerialPlot
        points={plotPaused ? plotPaused.slice(-plotCount) : plotPoints}
        count={plotCount}
        paused={plotPaused !== null}
      />
    {:else}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
    <div
      class="out"
      class:live={liveKeys && open}
      bind:this={outEl}
      use:textMenu={{ clear: true, paste: outPaste }}
      onscroll={onOutScroll}
      role="log"
      aria-label="Serial Monitor output"
      tabindex="0"
      onclick={onOutClick}
      onkeydown={onOutKey}
    >
      {#if hexView}
        {#each hexed as l (l.id)}
          <div class="line" class:system={l.kind === "note"} class:hex={l.kind !== "note"} class:sent={l.kind === "tx"}>
            {#if timestamps}<span class="time">{`${l.time}  `}</span>{/if}{#if l.kind === "note"}{l.note}{:else}{`${hexDigits(l.bytes)}      `}{#each hexText(l.bytes) as p, i (i)}{#if p.dots}<span class="dots">{p.text}</span>{:else}{p.text}{/if}{/each}{/if}
          </div>
        {/each}
      {:else}
      {#each lines as l, i (i)}
        <div class="line" class:system={l.kind === "note"}>
          {#if timestamps && l.time}<span class="time">{`${l.time}  `}</span>{/if}{#if caretAt(l, i)}{@const [before, after] = caretParts(
              l,
            )}{@render shown(before)}<span class="caret"></span>{@render shown(after)}{:else}{@render shown(l.text)}{/if}
        </div>
      {/each}
      {#if typing && !(lines.length && lines[lines.length - 1].kind === "rx" && !lines[lines.length - 1].done)}
        <div class="line"><span class="caret"></span></div>
      {/if}
      {/if}
    </div>
    {/if}
    {#if liveKeys}
      <!-- Takes the keys typed in the output (without Line buffer). -->
      <textarea
        class="keys"
        aria-label="Keys to send"
        bind:this={keysEl}
        use:textMenu={{ text: () => outEl, paste: outPaste }}
        disabled={!open || pacing != null}
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        onkeydown={liveKey}
        oninput={liveInput}
        oncompositionstart={() => (composing = true)}
        oncompositionend={() => {
          composing = false;
          liveInput();
        }}
        onfocus={() => (typing = true)}
        onblur={() => (typing = false)}
      ></textarea>
    {/if}
  </div>
  <!-- Without Line buffer, no bar: keys are typed in the output (the
       user's request, 2026-12-05). -->
  {#if hexView}
    <div class="send">
      <MessageBar
        hex
        invalid={typed.error !== null}
        bind:this={bar}
        bind:value={hexInput}
        disabled={!open || pacing != null}
        onSend={sendHex}
        onHistory={(up) => (up ? hexHistory.up(hexInput) : hexHistory.down())}
        onLines={() => {}}
      />
      <button title="Send these bytes to the board" onclick={sendHex} disabled={!open || pacing != null || typed.error !== null || hexInput.trim() === ""}>Send</button>
      {#if typed.error}<div class="hex-error" role="alert">{typed.error}</div>{/if}
    </div>
  {:else if !plotView && !liveKeys}
    <div class="send">
      <MessageBar
        bind:this={bar}
        bind:value={input}
        disabled={!open || pacing != null}
        onSend={sendLine}
        onHistory={(up) => (up ? history.up(input) : history.down())}
        onLines={pasteLines}
      />
      <button title="Send this line to the board" onclick={sendLine} disabled={!open || pacing != null}>Send</button>
    </div>
  {/if}
</div>

<style>
  .monitor {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    background: var(--console-bg);
    color: var(--console-fg);
  }
  .bar,
  .send {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 4px 10px;
    font-size: 12px;
    background: var(--bg);
    color: var(--fg);
    border-bottom: 1px solid var(--border);
  }
  .send {
    border-top: 1px solid var(--border);
    border-bottom: 0;
  }
  .spacer {
    flex: 1;
  }
  .port {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-weight: 600;
  }
  .state {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    justify-content: center;
    /* As wide as its longest state, so the bar doesn't move. */
    min-width: 9.5em;
    color: var(--muted);
  }
  .state.on {
    color: var(--status-ok-fg);
  }
  .state.waiting {
    color: var(--fg);
  }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: currentColor;
  }
  .field,
  .check {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: var(--muted);
  }
  .hidden {
    display: none;
  }
  select,
  button {
    font: inherit;
  }
  /* As the constraint file's Form and Text. */
  .views {
    display: inline-flex;
  }
  .views button {
    padding: 2px 10px;
    border: 1px solid var(--border);
    background: var(--bg);
    color: var(--fg);
    cursor: pointer;
  }
  .views button:first-child {
    border-radius: 6px 0 0 6px;
  }
  .views button + button {
    border-left: 0;
  }
  .views button:last-child {
    border-radius: 0 6px 6px 0;
  }
  .views button[aria-pressed="true"] {
    border-color: var(--accent);
    background: var(--accent);
    color: #fff;
  }
  /* As wide as its longer word, so the bar doesn't move. */
  .pause {
    min-width: 6.5em;
  }
  .hex-error {
    flex-basis: 100%;
    color: var(--error-mark);
  }
  .note {
    font-size: 12px;
    padding: 3px 10px;
    background: var(--banner-bg);
    color: var(--fg);
  }
  .note.pacing {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .note.warn {
    background: var(--warning-mark);
    color: #1f2328;
  }
  .out-area {
    flex: 1;
    min-height: 0;
    display: flex;
    position: relative;
  }
  .out {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 6px 12px;
    font-family: ui-monospace, Menlo, Consolas, monospace;
    font-size: 12px;
    outline: none;
  }
  /* The message bar's too. */
  .monitor :global(.control) {
    /* One character: selected whole or not at all, never the ^ or the D
       alone (the user's request, 2026-12-21). */
    -webkit-user-select: all;
    user-select: all;
    color: var(--serial-control);
    border: 1px solid;
    border-radius: 3px;
    padding: 0 2px;
    margin: 0 1px;
    font-size: 11px;
  }
  .out.live {
    cursor: text;
  }
  /* Out of sight, but focusable: it takes the keys (without Line buffer). */
  .keys {
    position: absolute;
    left: 0;
    bottom: 0;
    width: 1px;
    height: 1px;
    padding: 0;
    border: 0;
    opacity: 0;
    resize: none;
    pointer-events: none;
  }
  /* A bar between characters, taking no room, blinking. */
  .caret {
    display: inline-block;
    width: 0;
    height: 1.15em;
    vertical-align: text-bottom;
    border-left: 2px solid var(--console-fg);
    margin-right: -2px;
    animation: blink 1s steps(1) infinite;
  }
  @keyframes blink {
    50% {
      border-left-color: transparent;
    }
  }
  .line {
    white-space: pre-wrap;
    word-break: break-word;
    min-height: 1.2em;
  }
  .line.hex {
    white-space: pre;
  }
  .line.sent {
    color: var(--ansi-5);
  }
  .dots {
    color: var(--muted);
  }
  .line.system,
  .time {
    color: var(--muted);
    font-style: italic;
  }
  .time {
    font-style: normal;
  }
</style>
