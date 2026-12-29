<!-- Debug: choose the nets to watch and drive, at every Debug, with the
     file's choice ticked (the user's request, 2026-11-28, so changing the
     nets is in plain sight; Enter in the filter box debugs as they are). The
     nets are Logix Engine's list_nets; the choice is saved in debug.toml
     (Logix Engine's edit_debug_file, through debug_file.rs), which keeps
     whatever else the file says. What Debug offers (the clocks, the
     board's UARTs, the baud rates) comes from list_nets, and what's wrong
     with the choice from check_debug_file against the design, each
     problem shown at its place (Engine first: the picker only checks that
     a field reads, such as a number). A design may
     have hundreds of nets (the user's requests, 2026-11-28): the Chosen
     section lists the current choice, whatever the filter; below it, the
     design's hierarchy as a tree (instances closed at first, with counts),
     and a filter box that keeps only the branches with matches, opened.
     Three sections that fold (the user's request, 2026-12-04): Debugger
     settings (the debugger's clock, any 1-bit net with its frequency, such
     as a PLL's output, and its uplink's pins, a board UART resource or
     pins the user gives (with a USB serial adapter, whose port the
     Debugger window's Port menu picks), and its baud rate), Chosen Nets and
     All Nets. A Test point column (the user's request, 2026-12-05) wires a
     net to free FPGA pins in the debug build, for an
     oscilloscope or a logic analyzer: ticking it takes the first free pins,
     and the net's row in Chosen Nets has a menu per bit to change them
     (Logix Engine's list_nets `board_pins`). A debug.toml that's broken
     (the user's request, 2026-12-05: recovered here, never handed to Logix
     Engine) shows on top: a Problems list of what the engine would refuse
     (nets the design no longer has, unknown settings, and since 2026-12-07
     lines that aren't valid TOML, which the engine's check_debug_file takes
     out, keeping the lines that read), each with Drop; and, when nothing
     in the file reads (or from an older engine, which kept no line of a
     file that isn't TOML), its TOML error with Start over (or Cancel, to
     fix it in another editor);
     Debug waits until they're dealt with, then writes a clean file. -->
<script lang="ts">
  import CloseButton from "./CloseButton.svelte";
  import Icon from "./Icon.svelte";
  import HelpButton from "./HelpButton.svelte";
  import { onClosePopups } from "./popups";
  import { arrowNav } from "./arrowNav";
  import ComboField, { type Choice } from "./ComboField.svelte";
  import type {
    BoardPin,
    ClockCandidate,
    DebugConfig,
    DebugNet,
    DebugProblem,
    DebugSettings,
    DebugUart,
    NetList,
    TestPoint,
  } from "./backend";

  let {
    nets,
    config,
    uarts,
    clockCandidates = [],
    defaultBaud = 115200,
    suggestedBauds = [],
    pins = [],
    boardPins = [],
    notice = null,
    check = null,
    onChoose,
    onClose,
  }: {
    /** The design's nets, sorted by path. */
    nets: DebugNet[];
    /** What the project's debug.toml already says. */
    config: DebugConfig;
    /** The board's UARTs for the debugger, with their pins (Logix Engine's list_nets `uarts`). */
    uarts: DebugUart[];
    /** The nets the debugger's clock can be, the default first (list_nets `clock_candidates`). */
    clockCandidates?: ClockCandidate[];
    /** The baud rate when none is given, and the ones to offer (list_nets `default_baud`, `suggested_bauds`). */
    defaultBaud?: number;
    suggestedBauds?: number[];
    /** The FPGA's pins, for the TX and RX pins' menus (Logix Engine's
     *  get_fpga_pins, each with the board's resources on it); empty
     *  without them, and the fields take any text. */
    pins?: Choice[];
    /** The board's pins (Logix Engine's list_nets `board_pins`), header and
     *  PMOD pins first, for the test points' pin menus. */
    boardPins?: BoardPin[];
    /** Why Debug asks again, shown in the settings, which open for it (such
     *  as a design that uses the debugger's UART). */
    notice?: string | null;
    /** What's wrong with a choice against the design (Logix Engine's
     *  check_debug_file on the file Debug would write), each problem at its
     *  place; none to skip the check. A check that fails (such as a design
     *  that doesn't build) blocks nothing: the build says why. */
    check?:
      | ((
          settings: DebugSettings,
          watch: string[],
          drive: string[],
          testPoints: TestPoint[],
          dropLists: NetList[],
        ) => Promise<DebugProblem[]>)
      | null;
    /** The choice: the settings and nets for debug.toml, and the file's net
     *  lists to leave out (dropped in Problems). */
    onChoose: (
      settings: DebugSettings,
      watch: string[],
      drive: string[],
      testPoints: TestPoint[],
      dropLists: NetList[],
    ) => void;
    onClose: () => void;
  } = $props();

  /** The label after a net's name: input, output or inout for a port of
   *  the top module; none for internal nets, the most of them, so the list
   *  doesn't repeat "internal" on every row. */
  function portLabel(n: DebugNet): string {
    return n.kind === "internal" ? "" : n.kind;
  }

  // The initial choice comes from the props, once (the dialog edits it).
  // svelte-ignore state_referenced_locally
  let clock = $state(config.clock || (clockCandidates[0]?.clock ?? ""));
  // svelte-ignore state_referenced_locally
  let mhz = $state(config.clockMhz == null ? "" : String(config.clockMhz));
  /** The uplink: a board UART resource by name, or PINS for TX and RX pins. */
  const PINS = "";
  // svelte-ignore state_referenced_locally
  let uart = $state(config.tx || config.rx ? PINS : (config.uart ?? uarts[0]?.resource ?? PINS));
  const uartNames = $derived(uarts.map((u) => u.resource));
  /** The UARTs to offer: the board's, and debug.toml's if the board has no such UART. */
  const uartChoices = $derived(config.uart && !uartNames.includes(config.uart) ? [...uartNames, config.uart] : uartNames);
  /** The chosen board UART's pins, shown grayed: the board fixes them. */
  const boardUart = $derived(uarts.find((u) => u.resource === uart) ?? null);
  /** The chosen clock, and the board's clock on its pin (Logix Engine's
   *  list_nets gives a board clock's MHz). */
  const clockNet = $derived(clockCandidates.find((c) => c.clock === clock) ?? null);
  /** The board clock's frequency: the field's placeholder, which a typed
   *  frequency overrides (the user's request, 2026-12-04). */
  const boardMhz = $derived(clockNet?.clock_mhz ?? null);
  // svelte-ignore state_referenced_locally
  let tx = $state(config.tx ?? "");
  // svelte-ignore state_referenced_locally
  let rx = $state(config.rx ?? "");
  // svelte-ignore state_referenced_locally
  let baud = $state(config.baud == null ? "" : String(config.baud));
  /** The frequency for debug.toml: none when it's empty (on a board clock,
   *  Logix Engine then takes the board's). */
  const mhzValue = $derived(mhz.trim() === "" ? null : Number(mhz));
  const baudValue = $derived(baud.trim() === "" ? null : Number(baud));
  /** The baud rates to suggest (Logix Engine's); any other can be typed
   *  (the user's request, 2026-12-04). */
  const BAUDS: Choice[] = $derived(suggestedBauds.map((b) => ({ value: String(b), label: "" })));
  /** Whether each field reads as a value at all: the picker checks only
   *  that (Logix Engine's edit_debug_file refuses such values), and leaves
   *  the rest to check_debug_file. */
  const mhzBad = $derived(mhzValue !== null && !(mhzValue > 0 && mhzValue <= 1000));
  const baudBad = $derived(baudValue !== null && !(Number.isInteger(baudValue) && baudValue > 0));
  /** What's missing in the TX and RX pins, or "". */
  const pinsMissing = $derived.by(() => {
    if (uart !== PINS) return "";
    const missing = [!tx.trim() && "TX", !rx.trim() && "RX"].filter(Boolean);
    if (missing.length) return `Enter the ${missing.join(" and ")} pin${missing.length > 1 ? "s" : ""}.`;
    // One pin can't be both (the user's request, 2026-12-07).
    return tx.trim() === rx.trim() ? "TX and RX can't be the same pin." : "";
  });

  /** check_debug_file's problems with the choice, from its last check. */
  let found = $state<DebugProblem[]>([]);
  const at = (place: string) => found.filter((p) => p.place === place);
  /** The design's ports on the debugger's UART pins, shown at once (the
   *  user's rule, 2026-12-07: the debugger's UART pins must be free of the
   *  design and of test points), each with its role, TX or RX. */
  const designOnUart = $derived.by(() => {
    if (pinsMissing) return [];
    const txPin = boardUart ? boardUart.tx : uart === PINS ? tx.trim() : undefined;
    return at("uplink")
      .filter((p) => p.code === "uart_in_use" && p.pin)
      .map((p) => ({ role: p.pin === txPin ? "TX" : "RX", pin: p.pin as string, port: p.port ?? "" }));
  });
  /** The TX and RX pins that aren't the FPGA's (check_debug_file). */
  const offBoard = $derived(
    pinsMissing ? [] : at("uplink").filter((p) => p.code === "uart_pin_not_on_board" && p.pin).map((p) => p.pin as string),
  );
  /** What's missing or wrong in each field, shown next to it (the user's
   *  request, 2026-12-04); empty when it's fine. */
  const problems = $derived.by(() => {
    const first = (place: string, say: Record<string, string> = {}) => {
      const p =
        place === "baud"
          ? at("uplink").find((q) => q.code.startsWith("baud_"))
          : at(place)[0];
      return p ? (say[p.code] ?? p.message) : "";
    };
    // The baud rate's problems are the uplink's in debug.toml, shown at
    // its own field.
    const uplink = at("uplink").filter((p) => !p.code.startsWith("baud_"));
    return {
      clock: !clock
        ? "Choose a clock."
        : first("clock", { clock_missing: "Choose a clock.", clock_not_in_design: "Not in the design: choose another clock." }),
      mhz: mhz.trim() !== "" && mhzBad
        ? mhzValue !== null && mhzValue > 1000
          ? "Must be 1000 MHz or less."
          : "Must be a number above 0."
        : first("clock_mhz", { clock_mhz_missing: "Required", clock_mhz_invalid: "Must be a number above 0." }),
      uart:
        pinsMissing ||
        (designOnUart.length
          ? `The design uses ${designOnUart.map((d) => `${d.role} pin ${d.pin} (${d.port})`).join(" and ")}: choose another UART, or take ${designOnUart.length > 1 ? "them" : "it"} out of the design.`
          : uplink[0]
            ? uplink[0].code === "uart_not_on_board"
              ? "Not on this board: choose another UART."
              : uplink[0].message
            : ""),
      baud: baudBad
        ? "Must be a whole number above 0."
        : first("baud", { baud_invalid: "Must be a whole number above 0." }),
    };
  });
  /** Whether a setting is missing or wrong: Debug waits for it. */
  const settingsProblem = $derived(Object.values(problems).some((p) => p));
  /** The settings in one line, shown when their section is folded. */
  const settingsSummary = $derived(
    [
      clock ? `clock ${clock}${(mhzValue ?? boardMhz) ? ` (${mhzValue ?? boardMhz} MHz)` : ""}` : "no clock",
      uart === PINS ? `TX ${tx || "?"}, RX ${rx || "?"}` : uart,
      `${baudValue ?? defaultBaud} baud`,
    ].join(" · "),
  );
  /** Which sections are open: the settings when they need something. */
  // svelte-ignore state_referenced_locally
  let open = $state({ settings: !!notice || !config.exists || !config.clock || settingsProblem, chosen: true, all: true });
  // svelte-ignore state_referenced_locally
  let watch = $state(new Set(config.watch));
  // svelte-ignore state_referenced_locally
  let drive = $state(new Set(config.drive));
  /** The test points: each net's pins, most significant bit first ("" for
   *  a bit without one yet). */
  // svelte-ignore state_referenced_locally
  let testPoints = $state(new Map(config.testPoints.map((t) => [t.net, fitPins(t)])));
  /** The test points whose net's width changed since debug.toml was
   *  written: their pins no longer fit, so they start over, empty. */
  // svelte-ignore state_referenced_locally
  const widthChanged = new Set(config.testPoints.filter((t) => fitPins(t) !== t.pins).map((t) => t.net));
  function fitPins(t: TestPoint): string[] {
    const n = nets.find((x) => x.path === t.net);
    return n && t.pins.length !== n.width ? Array(n.width).fill("") : t.pins;
  }

  /** The debugger's own TX and RX pins: a test point can't take them. */
  const uplinkPins = $derived(
    new Set((boardUart ? [boardUart.tx, boardUart.rx] : uart === PINS ? [tx.trim(), rx.trim()] : []).filter((p) => !!p)),
  );
  /** The pins a test point may take (the user's rule, 2026-12-05: any
   *  free FPGA pin): without a port of the design, and not the debugger's.
   *  list_nets gives them header and PMOD pins first, then those no board
   *  resource names, then the others (an LED's, a button's). */
  const freePins = $derived(boardPins.filter((b) => !b.port && !uplinkPins.has(b.pin)));
  /** A test point's pin menu, as the TX and RX pins' (the user's request,
   *  2026-12-07): each free pin, in list_nets' order, with where it is and
   *  anything else on it, such as "pmod1[3], led" or "IOT_1_A", and the
   *  test point that already has it. */
  function testPinChoices(net: string): Choice[] {
    return freePins.map((b) => {
      const at = b.header ? `${b.header}[${b.position ?? "?"}]` : undefined;
      const other = takenBy(b.pin, net);
      return {
        value: b.pin,
        label: [
          ...(at ? [at] : []),
          ...b.on.filter((o) => o !== at),
          ...(b.function ? [b.function] : []),
          ...(other ? [`in ${other}`] : []),
        ].join(", "),
      };
    });
  }
  /** Why a net can't be a test point, or "" when it can. */
  function whyNoTestPoint(n: DebugNet): string {
    if (!n.can_watch) return n.why_not ?? "";
    if (boardPins.length === 0) return "Logix Engine gave no board pins: update it for test points.";
    if (!freePins.some((b) => !takenBy(b.pin, n.path))) return "The FPGA has no free pins left.";
    return "";
  }
  /** The test point (other than `net`'s) that already has `pin`, if any. */
  function takenBy(pin: string, net: string): string | undefined {
    for (const [other, ps] of testPoints) if (other !== net && ps.includes(pin)) return other;
    return undefined;
  }
  /** Each test point's pins when it was last unticked, so ticking it again
   *  in the same session brings them back (the user's request, 2026-12-05:
   *  a stray click mustn't lose them). */
  const untickedPins = new Map<string, string[]>();
  /** Ticks or unticks a test point. Ticked, its bits have the pins it had
   *  when it was unticked, else none (the user's rule, 2026-12-05: never
   *  filled in for them), and its pins' popover opens. */
  function toggleTestPoint(n: DebugNet) {
    const next = new Map(testPoints);
    const pins = next.get(n.path);
    if (pins) {
      untickedPins.set(n.path, pins);
      next.delete(n.path);
      if (pinsOpen === n.path) pinsOpen = null;
    } else {
      next.set(n.path, untickedPins.get(n.path) ?? Array(n.width).fill(""));
      pinsOpen = n.path;
      keep(n.path);
    }
    testPoints = next;
  }
  /** The net whose pins' popover is open, if any (Chosen Nets' pin
   *  button opens it: one row per bit would take too much room). */
  let pinsOpen = $state<string | null>(null);
  /** A test point's pins, for its button: the chosen ones, most
   *  significant bit first. */
  function pinsSummary(n: DebugNet): string {
    const ps = (testPoints.get(n.path) ?? []).filter((p) => p);
    if (!ps.length) return n.width > 1 ? "Choose pins" : "Choose a pin";
    return ps.join(" ");
  }
  /** Each bit's index and its pin, for the button's hover text (the net's
   *  name is in its row). */
  function pinsTitle(n: DebugNet): string {
    const ps = testPoints.get(n.path) ?? [];
    return ps
      .map((p, bit) => `${n.width > 1 ? `[${n.width - 1 - bit}]:` : ""}${p ? ` pin ${p}` : ""}`.trim())
      .join("\n");
  }
  /** Whether a test point has a pin problem, to mark its button. */
  function pinsBad(n: DebugNet): boolean {
    const ps = testPoints.get(n.path) ?? [];
    return !ps.some((p) => p) || ps.some((p) => p && pinProblem(p, n.path));
  }
  /** Whether a test point's pin can't be used, as check_debug_file says:
   *  the debugger's, another test point's or another bit's of the same
   *  one, a port of the design, or not on the board. */
  function pinProblem(p: string, net: string): boolean {
    return pinProblems.some((q) => q.pin === p && (q.net === net || q.code === "test_point_pin_taken"));
  }
  /** Closes the pins' popover on a click outside it and its button. It
   *  listens to mousedown as well as pointerdown: after a pin is chosen in
   *  a select's native menu, macOS's web view sends the next click's
   *  mousedown but not its pointerdown, which took a second click. It
   *  looks at the event's path, not its target's ancestors: a pick in a pin
   *  field's menu removes the menu before this runs, so the target is
   *  detached by then. */
  function closePinsOutside(e: Event) {
    if (pinsOpen === null) return;
    const inside = e
      .composedPath()
      .some((n) => n instanceof Element && n.matches(".tp-pop, .tp-button"));
    if (!inside) pinsOpen = null;
  }
  $effect(() => onClosePopups(() => (pinsOpen = null)));
  function setTestPin(net: string, bit: number, pin: string) {
    const next = new Map(testPoints);
    const pins = [...(next.get(net) ?? [])];
    pins[bit] = pin;
    next.set(net, pins);
    testPoints = next;
  }

  /** What a debug file may do with each net comes from list_nets
   *  (`can_watch`, `can_drive`, `why_not`): Logix Engine knows, and refuses
   *  the rest at build time (its `docs/debugger.md`). Every net is listed,
   *  and what it can't do is grayed out, with why as its hover text. */

  function toggle(set: Set<string>, path: string): Set<string> {
    const next = new Set(set);
    if (next.has(path)) next.delete(path);
    else next.add(path);
    return next;
  }

  /** The filter box's text: every word must be in the net's path. */
  let filter = $state("");
  const words = $derived(filter.toLowerCase().split(/\s+/).filter(Boolean));
  const filtering = $derived(words.length > 0);

  function isChosen(n: DebugNet): boolean {
    return (
      (n.can_watch && (watch.has(n.path) || testPoints.has(n.path))) || (n.can_drive && drive.has(n.path))
    );
  }

  function hasWords(path: string): boolean {
    const p = path.toLowerCase();
    return words.every((w) => p.includes(w));
  }

  /** The nets the clock leaves: the clock isn't offered as a net. */
  const offered = $derived(nets.filter((n) => n.path !== clockNet?.net));
  // Counted from the nets offered, so a stale name in debug.toml (a net
  // the design no longer has) isn't counted.
  const watched = $derived(offered.filter((n) => n.can_watch && watch.has(n.path)).length);
  const driven = $derived(offered.filter((n) => n.can_drive && drive.has(n.path)).length);
  const tested = $derived(offered.filter((n) => n.can_watch && testPoints.has(n.path)));
  const chosen = $derived(watch.size + drive.size + testPoints.size > 0);
  /** check_debug_file's problems with the test points' pins. */
  const pinProblems = $derived(at("test_point").filter((p) => p.code.startsWith("test_point_")));
  /** What's wrong with the chosen nets (their test points' pins, how
   *  many bits are watched), shown under Chosen Nets; empty when they're
   *  fine. */
  const testPointProblem = $derived.by(() => {
    for (const n of tested) {
      const ps = testPoints.get(n.path) ?? [];
      // A bit may stay off the pins (an empty menu), but not every bit.
      if (!ps.some((p) => p))
        return widthChanged.has(n.path)
          ? `${n.path} has another width now: choose its test point's pins again.`
          : n.width > 1
          ? `Choose a pin for at least one bit of ${n.path}'s test point.`
          : `Choose a pin for ${n.path}'s test point.`;
    }
    return pinProblems[0]?.message ?? found.find((p) => p.code === "too_many_bits")?.message ?? "";
  });
  /** The nets chosen at some point since the picker opened: Chosen Nets
   *  keeps listing them, unticked, until it closes, so unticking a box
   *  doesn't make its row vanish (the user's request, 2026-12-05). */
  // svelte-ignore state_referenced_locally
  let kept = $state(new Set([...config.watch, ...config.drive, ...config.testPoints.map((t) => t.net)]));
  function keep(path: string) {
    if (!kept.has(path)) kept = new Set([...kept, path]);
  }
  /** The Chosen section: the current choice, and the nets unticked since
   *  the picker opened, flat, whatever the filter. */
  const chosenNets = $derived(offered.filter((n) => isChosen(n) || kept.has(n.path)));
  const matchCount = $derived(filtering ? offered.filter((n) => hasWords(n.path)).length : offered.length);

  /** The design's hierarchy, from the nets' paths (the user's request,
   *  2026-11-28, to make a large design easy to explore): a branch per
   *  instance, its nets first, then its instances. Instances of a generate
   *  array (`bram_array[0]`, `bram_array[1]`, ...) are one branch,
   *  `bram_array[0..31]`, with one child per index. The top module isn't a
   *  branch of its own: its nets and instances are the tree's first level,
   *  so a design with everything in its top module is a plain list. */
  type Branch = { key: string; label: string; prefix: string; nets: DebugNet[]; kids: Branch[]; all: DebugNet[] };

  function newBranch(key: string, label: string, prefix: string): Branch {
    return { key, label, prefix, nets: [], kids: [], all: [] };
  }

  const tree = $derived.by(() => {
    const root = newBranch("", "", "");
    const byKey = new Map<string, Branch>([["", root]]);
    for (const n of offered) {
      const segs = n.path.split(".");
      let at = root;
      at.all.push(n);
      for (let i = 0; i < segs.length - 1; i++) {
        const prefix = segs.slice(0, i + 1).join(".");
        let next = byKey.get(prefix);
        if (!next) {
          next = newBranch(prefix, segs[i], prefix);
          byKey.set(prefix, next);
          at.kids.push(next);
        }
        next.all.push(n);
        at = next;
      }
      at.nets.push(n);
    }
    // The top module: the one branch every path starts with.
    let top = root;
    if (root.nets.length === 0 && root.kids.length === 1) top = root.kids[0];
    groupArrays(top);
    return top;
  });

  /** Groups each branch's `name[i]` instances into one `name[a..b]` branch. */
  function groupArrays(b: Branch) {
    const index = /^(.+)\[(\d+)\]$/;
    const groups = new Map<string, Branch[]>();
    for (const k of b.kids) {
      const m = index.exec(k.label);
      if (m) groups.set(m[1], [...(groups.get(m[1]) ?? []), k]);
    }
    const kids: Branch[] = [];
    for (const k of b.kids) {
      const m = index.exec(k.label);
      const group = m ? groups.get(m[1]) : undefined;
      if (!m || !group || group.length < 2) {
        kids.push(k);
        continue;
      }
      if (group[0] !== k) continue;
      const num = (x: Branch) => Number(index.exec(x.label)![2]);
      group.sort((x, y) => num(x) - num(y));
      const prefix = `${b.prefix ? b.prefix + "." : ""}${m[1]}`;
      const g = newBranch(`${prefix}[]`, `${m[1]}[${num(group[0])}..${num(group[group.length - 1])}]`, prefix);
      g.kids = group.map((x) => ({ ...x, label: `[${num(x)}]` }));
      g.all = group.flatMap((x) => x.all);
      kids.push(g);
    }
    b.kids = kids;
    for (const k of b.kids) groupArrays(k);
  }

  /** The branches the user opened (all closed at first). */
  let opened = $state(new Set<string>());
  /** While filtering, branches open by themselves where they hold matches;
   *  what the user opens or closes then lasts until the filter changes,
   *  and their own open branches come back when it's cleared. */
  let filterToggles = $state({ text: "", open: new Map<string, boolean>() });

  type Row =
    | { net: DebugNet; depth: number }
    | { branch: Branch; depth: number; open: boolean; count: string };

  function plural(n: number, one: string): string {
    return `${n} ${one}${n === 1 ? "" : one === "match" ? "es" : "s"}`;
  }

  const rows = $derived.by(() => {
    const toggles = filtering && filterToggles.text === filter ? filterToggles.open : new Map<string, boolean>();
    const out: Row[] = [];
    const walk = (b: Branch, depth: number) => {
      for (const n of b.nets) if (!filtering || hasWords(n.path)) out.push({ net: n, depth });
      for (const k of b.kids) {
        const hits = filtering ? k.all.filter((n) => hasWords(n.path)).length : k.all.length;
        if (hits === 0) continue;
        // A branch whose own path has every word holds nothing but
        // matches: it stays closed, with its count, rather than opening.
        const byName = filtering && hasWords(k.prefix);
        const open = filtering ? (toggles.get(k.key) ?? !byName) : opened.has(k.key);
        const picked = k.all.filter(isChosen).length;
        const count =
          filtering && !byName
            ? plural(hits, "match")
            : plural(k.all.length, "net") + (picked ? ` · ${picked} chosen` : "");
        out.push({ branch: k, depth, open, count });
        if (open) walk(k, depth + 1);
      }
    };
    walk(tree, 0);
    return out;
  });

  function toggleBranch(key: string, open: boolean) {
    if (filtering) {
      const map = new Map(filterToggles.text === filter ? filterToggles.open : []);
      map.set(key, !open);
      filterToggles = { text: filter, open: map };
    } else {
      opened = toggle(opened, key);
    }
  }

  function leaf(path: string): string {
    return path.split(".").pop() ?? path;
  }

  /** debug.toml's error when it isn't valid TOML, until Start over (or
   *  Cancel, to fix it in another editor). */
  // svelte-ignore state_referenced_locally
  let brokenToml = $state(config.error);

  /** What in debug.toml Logix Engine would refuse, each with how to drop
   *  it: what its edit_debug_file took out of the file (listed from the
   *  file as it was when the picker opened), and the nets check_debug_file
   *  finds wrong (nets the design no longer has, or can't watch or drive). */
  type Issue = { key: string; text: string; drop: () => void };
  /** The net lists dropped in Problems, which Debug leaves out. */
  let dropLists = $state<NetList[]>([]);
  /** The problems dropped so far, by key. */
  let dropped = $state(new Set<string>());
  const SECTION: Record<string, string> = { watch: "[[watch]]", drive: "[[drive]]", test_point: "[[test_point]]" };
  /** The problems the settings and Chosen Nets show, not Problems. */
  const SHOWN_THERE = new Set(["clock", "clock_mhz", "uplink"]);
  const allIssues: Issue[] = $derived.by(() => {
    const out: Issue[] = [];
    for (const p of found) {
      if (SHOWN_THERE.has(p.place) || p.code === "no_nets" || p.code === "too_many_bits") continue;
      if (p.place === "test_point" && p.code.startsWith("test_point_")) continue;
      const section = SECTION[p.place];
      const net = p.net ?? "";
      const list = config.netLists.find(
        (l) => l.section === p.place && l.nets.includes(net) && !single(p.place).has(net),
      );
      if (list)
        out.push({
          key: `${list.section}:${list.nets.join(",")}`,
          text: `${section} ${list.nets.join(", ")}: ${p.message}`,
          drop: () => (dropLists = [...dropLists, list]),
        });
      else if (section && net)
        out.push({ key: `${p.place}:${net}`, text: `${section} ${net}: ${p.message}`, drop: () => removeNet(p.place, net) });
      else out.push({ key: `${p.place}:${p.code}:${p.message}`, text: `debug.toml: ${p.message}`, drop: () => {} });
    }
    for (const u of config.unusable)
      out.push({ key: `unusable:${u}`, text: `debug.toml has ${u}: Logix Engine refuses it.`, drop: () => {} });
    // One line per entry.
    return out.filter((i, n) => out.findIndex((j) => j.key === i.key) === n);
  });
  /** The section's nets chosen one by one (not in a list). */
  function single(section: string): Set<string> {
    return section === "drive" ? drive : section === "watch" ? watch : new Set(testPoints.keys());
  }
  function removeNet(section: string, path: string) {
    if (section === "watch") watch = without(watch, path);
    else if (section === "drive") drive = without(drive, path);
    else {
      const next = new Map(testPoints);
      next.delete(path);
      testPoints = next;
    }
  }
  const issues = $derived(allIssues.filter((i) => !dropped.has(i.key)));
  function dropIssue(i: Issue) {
    i.drop();
    dropped = new Set([...dropped, i.key]);
  }
  function dropAll() {
    for (const i of issues) dropIssue(i);
  }
  function without(set: Set<string>, path: string): Set<string> {
    const next = new Set(set);
    next.delete(path);
    return next;
  }

  /** The choice for debug.toml: the settings and nets as they are, nets
   *  the design doesn't have included, so check_debug_file says so. */
  function choice(): [DebugSettings, string[], string[], TestPoint[], NetList[]] {
    const pins = uart === PINS;
    return [
      {
        clock,
        clockMhz: mhzBad || Number.isNaN(mhzValue) ? null : mhzValue,
        uart: pins ? null : uart,
        tx: pins ? tx.trim() : null,
        rx: pins ? rx.trim() : null,
        baud: baudBad ? null : baudValue,
      },
      [...watch],
      [...drive],
      [...testPoints].map(([net, pins]) => ({ net, pins })),
      [...dropLists],
    ];
  }

  /** Whether a check of the current choice is due or running: Debug waits
   *  for it, then debugs if nothing's wrong. */
  let checking = $state(false);
  let chooseWhenChecked = $state(false);
  /** The choice to check next, and whether a check is running: one at a
   *  time (they share the design's scratch folder), the last choice last. */
  let toCheck: { c: ReturnType<typeof choice>; v: number } | null = null;
  let running = false;
  /** The choice's version: a check of an older one doesn't end the wait. */
  let version = 0;
  $effect(() => {
    const c = choice();
    if (!check) return;
    const v = ++version;
    checking = true;
    // A short wait, so typing a pin checks once.
    const timer = setTimeout(() => {
      toCheck = { c, v };
      void runChecks();
    }, 300);
    return () => clearTimeout(timer);
  });
  /** Whether the settings' section was opened for a problem the engine found. */
  let openedForProblem = false;
  async function runChecks() {
    if (running || !check) return;
    running = true;
    let last = 0;
    while (toCheck) {
      const { c, v } = toCheck;
      toCheck = null;
      last = v;
      let result: DebugProblem[] = [];
      try {
        result = await check(...c);
      } catch {
        // Blocks nothing: the debug build says what's wrong.
      }
      if (!toCheck) found = result;
    }
    running = false;
    if (last !== version) return;
    checking = false;
    // The settings open by themselves for the first problem found there.
    if (!openedForProblem && settingsProblem) {
      openedForProblem = true;
      open.settings = true;
    }
    if (chooseWhenChecked) {
      chooseWhenChecked = false;
      if (ready) choose();
    }
  }

  function choose() {
    if (checking) {
      chooseWhenChecked = true;
      return;
    }
    const keep = (s: Set<string>, can: (n: DebugNet) => boolean) =>
      nets.filter((n) => s.has(n.path) && can(n)).map((n) => n.path);
    const [settings] = choice();
    onChoose(
      settings,
      keep(watch, (n) => n.can_watch),
      keep(drive, (n) => n.can_drive),
      tested.map((n) => ({ net: n.path, pins: testPoints.get(n.path) ?? [] })),
      dropLists,
    );
  }

  const ready = $derived(
    chosen && !settingsProblem && !testPointProblem && !brokenToml && issues.length === 0,
  );

  function onKey(e: KeyboardEvent) {
    // Enter in the filter box debugs with the choice as it is, so a repeat
    // Debug is one key (elsewhere Enter keeps its usual meaning).
    if (e.key === "Enter" && e.target === filterBox) {
      e.preventDefault();
      if (ready || checking) choose();
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      // Escape closes the pins' popover first, then clears the filter,
      // then closes.
      if (pinsOpen !== null) {
        const net = pinsOpen;
        pinsOpen = null;
        document.querySelector<HTMLElement>(`button.tp-button[data-net="${CSS.escape(net)}"]`)?.focus();
      } else if (filter) filter = "";
      else onClose();
    }
  }

  /** The filter box takes the focus when the picker opens. */
  let filterBox: HTMLInputElement | null = null;
  function focusOnOpen(el: HTMLInputElement) {
    filterBox = el;
    // Without scrolling to it: the picker opens at its top, so problems
    // and Debugger settings above the filter box are in view (the user's
    // report, 2026-12-07).
    el.focus({ preventScroll: true });
  }
</script>

<svelte:window onkeydown={onKey} onpointerdown={closePinsOutside} onmousedown={closePinsOutside} />

<!-- A click outside the dialog does nothing: only Cancel, ✕ or Escape
     closes it, so a stray click doesn't lose the choice (the user's
     request, 2026-12-05). -->
<div class="overlay">
  <div class="dialog" role="dialog" aria-modal="true" aria-label="Choose the Nets to Debug" tabindex="-1">
    <header>
      <h2>Debug which nets?</h2>
      <span class="spacer"></span>
      <HelpButton screen="debug-nets" />
      <CloseButton title="Cancel" onclick={onClose} />
    </header>
    <div class="body">
      <p class="muted">
        Watch shows a net's value in the Debugger window; Drive lets you set
        it from there; Test point wires it to free FPGA pins, best on a header or PMOD, for
        an oscilloscope or a logic analyzer. Debug saves your choice in the project's debug.toml
        and shows it here each time, to keep or change.
      </p>
      {#if nets.length === 0}
        <p>The design has no named nets to debug.</p>
      {:else}
        {#snippet fold(key: "settings" | "chosen" | "all", title: string, note: string, bad = false)}
          <h3>
            <button class="twist fold" aria-expanded={open[key]} onclick={() => (open[key] = !open[key])}>
              <span class="arrow" aria-hidden="true">{open[key] ? "▾" : "▸"}</span>{title}
            </button>
            {#if note}<span class="count-n" class:problem={bad}>{note}</span>{/if}
          </h3>
        {/snippet}
        {#if brokenToml}
          <div class="notice broken" role="alert">
            <p>{brokenToml}</p>
            <p>
              Start over: Debug then writes a new debug.toml from the choice below. Or Cancel,
              and fix it in another editor.
            </p>
            <div class="actions">
              <button title="Ignore what debug.toml has now and choose the nets again" onclick={() => (brokenToml = null)}>Start over</button>
            </div>
          </div>
        {/if}
        {#if issues.length}
          <section class="issues" aria-label="Problems in debug.toml">
            <h3>
              <span class="problem">Problems in debug.toml</span>
              <span class="spacer"></span>
              {#if issues.length > 1}<button title="Leave all of these out of debug.toml" onclick={dropAll}>Drop all</button>{/if}
            </h3>
            <p class="muted">Logix Engine would refuse these. Drop them, then Debug writes debug.toml without them.</p>
            <ul>
              {#each issues as i (i.key)}
                <li>
                  <span class="problem">{i.text}</span>
                  <button aria-label={`Drop ${i.text}`} title="Leave this out of debug.toml" onclick={() => dropIssue(i)}>Drop</button>
                </li>
              {/each}
            </ul>
          </section>
        {/if}
        <section class="settings-section" aria-label="Debugger settings">
          {@render fold(
            "settings",
            "Debugger settings",
            open.settings ? "" : settingsProblem ? `${settingsSummary} · needs a fix` : settingsSummary,
            !open.settings && settingsProblem,
          )}
          {#if open.settings}
            {#if notice}<p class="notice" role="alert">{notice}</p>{/if}
            <div class="settings">
              <label for="dbg-clock">Clock</label>
              <div class="field">
                <select
                  id="dbg-clock"
                  class:invalid={!!problems.clock}
                  aria-invalid={!!problems.clock}
                  aria-describedby="dbg-clock-err"
                  bind:value={clock}
                  onchange={() => (mhz = "")}
                >
                  {#if clock && !clockNet}
                    <option value={clock}>{clock} (not in the design)</option>
                  {/if}
                  {#each clockCandidates as c (c.net)}
                    <option value={c.clock}>{c.clock}</option>
                  {/each}
                </select>
                {@render err("dbg-clock-err", problems.clock)}
              </div>
              <label for="dbg-mhz">Frequency</label>
              <div class="field">
                <input
                  id="dbg-mhz"
                  class="num"
                  class:invalid={!!problems.mhz}
                  aria-invalid={!!problems.mhz}
                  aria-describedby="dbg-mhz-err"
                  inputmode="decimal"
                  bind:value={mhz}
                  placeholder={boardMhz === null ? "" : String(boardMhz)}
                  title={boardMhz === null
                    ? "The clock's frequency in MHz"
                    : `The board's clock runs at ${boardMhz} MHz: type another frequency only if the design changes it`}
                />
                MHz
                {@render err("dbg-mhz-err", problems.mhz)}
              </div>
              <label for="dbg-uart">UART pins</label>
              <div class="field">
                <select
                  id="dbg-uart"
                  class:invalid={uart !== PINS && !!problems.uart}
                  aria-invalid={uart !== PINS && !!problems.uart}
                  aria-describedby="dbg-uart-err"
                  bind:value={uart}
                >
                  {#each uartChoices as u (u)}
                    <option value={u}>Resource: {u}{uartNames.includes(u) ? "" : " (not on this board)"}</option>
                  {/each}
                  <option value={PINS}>User specified</option>
                </select>
                {#if boardUart}
                  {@const usedTx = designOnUart.some((d) => d.role === "TX")}
                  {@const usedRx = designOnUart.some((d) => d.role === "RX")}
                  TX <input class="pin" class:invalid={usedTx} aria-invalid={usedTx} aria-describedby="dbg-uart-err" aria-label="Board TX pin" value={boardUart.tx ?? "?"} disabled />
                  RX <input class="pin" class:invalid={usedRx} aria-invalid={usedRx} aria-describedby="dbg-uart-err" aria-label="Board RX pin" value={boardUart.rx ?? "?"} disabled />
                  {@render err("dbg-uart-err", problems.uart)}
                {:else if uart !== PINS}
                  {@render err("dbg-uart-err", problems.uart)}
                {:else}
                  {@const badTx = !!problems.uart && (!tx.trim() || offBoard.includes(tx.trim()) || tx.trim() === rx.trim() || designOnUart.some((d) => d.role === "TX"))}
                  {@const badRx = !!problems.uart && (!rx.trim() || offBoard.includes(rx.trim()) || tx.trim() === rx.trim() || designOnUart.some((d) => d.role === "RX"))}
                  TX <ComboField
                    id="dbg-tx"
                    label="TX pin"
                    placeholder="pin"
                    bind:value={tx}
                    choices={pins}
                    invalid={badTx}
                    describedby="dbg-uart-err"
                  />
                  RX <ComboField
                    id="dbg-rx"
                    label="RX pin"
                    placeholder="pin"
                    bind:value={rx}
                    choices={pins}
                    invalid={badRx}
                    describedby="dbg-uart-err"
                  />
                  {@render err("dbg-uart-err", problems.uart)}
                {/if}
              </div>
              <label for="dbg-baud">Baud rate</label>
              <div class="field">
                <ComboField
                  id="dbg-baud"
                  label="Baud rate"
                  placeholder="115200"
                  width="80px"
                  bind:value={baud}
                  choices={BAUDS}
                  invalid={!!problems.baud}
                  describedby="dbg-baud-err"
                />
                {@render err("dbg-baud-err", problems.baud)}
              </div>
            </div>
          {/if}
        </section>
        {#snippet err(id: string, problem: string)}
          {#if problem}<span class="field-problem" {id}>{problem}</span>{/if}
        {/snippet}
        {#snippet port(n: DebugNet)}
          {#if portLabel(n)}<span class="kind">{portLabel(n)}</span>{/if}
        {/snippet}
        {#snippet boxes(n: DebugNet, inChosen = false)}
          <td>{n.width}</td>
          <!-- Drive, Watch, then Test point (the user's order, 2026-12-05).
               The title is on the cell: a disabled checkbox shows none. -->
          <td title={n.can_drive ? undefined : n.why_not}>
            <input
              type="checkbox"
              aria-label={`Drive ${n.path}`}
              disabled={!n.can_drive}
              checked={n.can_drive && drive.has(n.path)}
              onchange={() => {
                drive = toggle(drive, n.path);
                keep(n.path);
              }}
            />
          </td>
          <td title={n.can_watch ? undefined : n.why_not}>
            <input
              type="checkbox"
              aria-label={`Watch ${n.path}`}
              disabled={!n.can_watch}
              checked={n.can_watch && watch.has(n.path)}
              onchange={() => {
                watch = toggle(watch, n.path);
                keep(n.path);
              }}
            />
          </td>
          {@const why = whyNoTestPoint(n)}
          {@const on = n.can_watch && testPoints.has(n.path)}
          <td class="tp-cell" title={on || !why ? undefined : why}>
            <input
              type="checkbox"
              aria-label={`Test point ${n.path}`}
              disabled={!on && !!why}
              checked={on}
              onchange={() => toggleTestPoint(n)}
            />
            {#if on && inChosen}
              <button
                type="button"
                class="tp-button"
                class:invalid={pinsBad(n)}
                data-net={n.path}
                aria-label={`Test point ${n.path} pins`}
                aria-expanded={pinsOpen === n.path}
                title={pinsTitle(n)}
                onclick={() => (pinsOpen = pinsOpen === n.path ? null : n.path)}>{pinsSummary(n)}</button
              >
              {#if pinsOpen === n.path}{@render testPins(n)}{/if}
            {/if}
          </td>
        {/snippet}
        {#snippet testPins(n: DebugNet)}
          {@const ps = testPoints.get(n.path) ?? []}
          {@const none = !ps.some((p) => p)}
          <!-- The pins' popover: one line per bit, most significant first,
               titled with the bit; a bit may stay empty (no pin) while
               another has a pin. -->
          <div class="tp-pop" role="group" aria-label={`Test point ${n.path} pin choice`}>
            {#each ps as p, bit (bit)}
              {@const b = n.width - 1 - bit}
              {@const bad = p ? pinProblem(p, n.path) : none}
              <!-- A div, not a label: only the pin field itself opens its menu, not
                   a click anywhere on the row (the user's request, 2026-12-08). -->
              <div class="tp-pin">
                <span class="tp-label">{n.width > 1 ? `[${b}]` : "Pin"}</span>
                <!-- The same field as the debugger's TX and RX pins, menu and
                     all: the popover doesn't clip, so the menu scrolls with the
                     picker as theirs do (the user's requests, 2026-12-07 and
                     2026-12-08). -->
                <ComboField
                  id={`tp-${n.path}-${b}`.replace(/[^\w-]/g, "_")}
                  label={`Test point ${n.path} bit ${b} pin`}
                  placeholder="pin"
                  bind:value={() => p, (v) => setTestPin(n.path, bit, v.trim())}
                  choices={testPinChoices(n.path)}
                  invalid={bad}
                />
                <!-- Clears the bit's pin: the menu's empty choice is a blank
                     line, easy to miss (the user's choice, 2026-12-05). Kept
                     in place, hidden, on a bit without one, so the menus
                     line up. -->
                <button
                  type="button"
                  class="tp-clear"
                  class:hidden={!p}
                  aria-label={`Remove the pin of ${n.path}[${b}]`}
                  title="No pin on this bit"
                  tabindex={p ? 0 : -1}
                  onclick={(e) => {
                    e.preventDefault();
                    setTestPin(n.path, bit, "");
                  }}><Icon name="close" size={10} /></button
                >
              </div>
            {/each}
          </div>
        {/snippet}
        <div use:arrowNav={{ items: "td input:not([role='combobox']), td button.twist" }}>
          <!-- The current choice, always in sight, whatever the filter. -->
          <section aria-label="Chosen nets">
            {@render fold("chosen", "Chosen Nets", open.chosen ? "" : plural(chosenNets.filter(isChosen).length, "net"))}
            {#if !open.chosen}
              <!-- Folded. -->
            {:else if chosenNets.length === 0}
              <p class="muted none">No nets chosen yet.</p>
            {:else}
              <table>
                <thead>
                  <tr><th>Net</th><th>Bits</th><th>Drive</th><th>Watch</th><th>Test point</th></tr>
                </thead>
                <tbody>
                  {#each chosenNets as n (n.path)}
                    <tr>
                      <td class="name">{n.path}{@render port(n)}</td>
                      {@render boxes(n, true)}
                    </tr>
                  {/each}
                </tbody>
              </table>
              {#if testPointProblem}<p class="field-problem tp-problem" role="alert">{testPointProblem}</p>{/if}
            {/if}
          </section>
          <section aria-label="All nets">
            {@render fold("all", "All Nets", open.all ? "" : plural(offered.length, "net"))}
            {#if open.all}
            <div class="find">
              <input
                type="search"
                class="filter"
                aria-label="Filter nets"
                placeholder="Filter nets"
                bind:value={filter}
                use:focusOnOpen
              />
            </div>
            <table>
              <thead>
                <tr><th>Net</th><th>Bits</th><th>Drive</th><th>Watch</th><th>Test point</th></tr>
              </thead>
              <tbody>
                {#each rows as r ("net" in r ? r.net.path : r.branch.key)}
                  {#if "net" in r}
                    <tr class:chosen={isChosen(r.net)}>
                      <td class="name" style:padding-left={`${6 + 18 * r.depth + 16}px`} title={r.net.path}>
                        {leaf(r.net.path)}{@render port(r.net)}
                      </td>
                      {@render boxes(r.net)}
                    </tr>
                  {:else}
                    <tr class="branch">
                      <td colspan="5" style:padding-left={`${6 + 18 * r.depth}px`}>
                        <button
                          class="twist"
                          aria-expanded={r.open}
                          title={r.branch.prefix}
                          onclick={() => toggleBranch(r.branch.key, r.open)}
                        >
                          <span class="arrow" aria-hidden="true">{r.open ? "▾" : "▸"}</span>{r.branch.label}
                        </button>
                        {#if !r.open}<span class="count-n">{r.count}</span>{/if}
                      </td>
                    </tr>
                  {/if}
                {/each}
              </tbody>
            </table>
            {#if rows.length === 0}
              <p class="muted none">No nets match.</p>
            {/if}
            {/if}
          </section>
        </div>
      {/if}
    </div>
    <footer>
      <span class="count" aria-live="polite">
        {watched} watched, {driven} driven{tested.length ? `, ${plural(tested.length, "test point")}` : ""} · {filtering ? `${matchCount} of ${offered.length} nets match` : plural(offered.length, "net")}
      </span>
      <span class="spacer"></span>
      <button onclick={onClose}>Cancel</button>
      <button class="primary" disabled={!ready} onclick={choose}>Debug</button>
    </footer>
  </div>
</div>

<style>
  .overlay {
    position: fixed;
    inset: 0;
    z-index: 20;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    background: rgba(0, 0, 0, 0.35);
  }
  .dialog {
    display: flex;
    flex-direction: column;
    width: min(680px, 100%);
    height: min(720px, 100%);
    background: var(--bg);
    color: var(--fg);
    border: 1px solid var(--border);
    border-radius: 8px;
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.3);
    overflow: hidden;
  }
  header,
  footer {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 16px;
  }
  header {
    border-bottom: 1px solid var(--border);
  }
  footer {
    border-top: 1px solid var(--border);
  }
  .count {
    color: var(--muted);
    font-size: 12px;
  }
  h2 {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
  }
  .spacer {
    flex: 1;
  }
  button {
    padding: 3px 12px;
    font: inherit;
    font-size: 13px;
    border: 1px solid var(--border);
    border-radius: 4px;
    background: var(--bg);
    color: var(--fg);
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .primary {
    font-weight: 600;
  }
  /* Blue once there's something to debug, as other dialogs' main buttons. */
  .primary:not(:disabled) {
    background: var(--accent);
    border-color: var(--accent);
    color: #fff;
  }
  .body {
    flex: 1;
    overflow: auto;
    padding: 4px 16px 14px;
    font-size: 13px;
  }
  .settings-section {
    margin-bottom: 16px;
    padding-bottom: 10px;
    border-bottom: 2px solid var(--border);
  }
  .settings {
    display: grid;
    grid-template-columns: max-content 1fr;
    align-items: center;
    gap: 8px 12px;
    margin: 6px 0 4px 16px;
  }
  .field {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .field input {
    padding: 3px 6px;
    font: inherit;
    border: 1px solid var(--border);
    border-radius: 4px;
    background: var(--bg);
    color: var(--fg);
  }
  .num {
    width: 80px;
  }
  .pin {
    width: 56px;
  }
  /* Values the board fixes: shown, grayed, not to be changed. */
  .field input:disabled {
    opacity: 1;
    color: var(--muted);
    background: var(--soft, color-mix(in srgb, var(--fg) 6%, transparent));
  }
  .problem,
  .field-problem {
    color: var(--error, #c0392b);
  }
  .field-problem {
    font-size: 12px;
  }
  .field input.invalid,
  .field select.invalid {
    border-color: var(--error, #c0392b);
  }
  .notice {
    margin: 6px 0 8px 16px;
    padding: 6px 10px;
    border-left: 3px solid var(--error, #c0392b);
    color: var(--error, #c0392b);
  }
  .notice.broken p {
    margin: 0 0 6px;
  }
  .actions {
    display: flex;
    gap: 8px;
  }
  .issues {
    margin: 6px 0 10px;
    padding: 6px 10px;
    border-left: 3px solid var(--error, #c0392b);
  }
  .issues h3 {
    display: flex;
    align-items: center;
    margin: 0;
  }
  .issues p {
    margin: 4px 0;
  }
  .issues ul {
    margin: 4px 0 0;
    padding: 0;
    list-style: none;
  }
  .issues li {
    display: flex;
    align-items: baseline;
    gap: 8px;
    justify-content: space-between;
    padding: 2px 0;
  }
  .fold {
    font-size: 15px;
    font-weight: 600;
    font-family: inherit;
    color: var(--muted);
  }
  .find {
    position: sticky;
    top: -4px;
    z-index: 1;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 6px 0;
    background: var(--bg);
  }
  .filter {
    flex: 1;
    padding: 4px 8px;
    font: inherit;
    border: 1px solid var(--border);
    border-radius: 4px;
    background: var(--bg);
    color: var(--fg);
  }
  table {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
  }
  /* Bits, Drive, Watch and Test point: the same widths in both tables. */
  th:nth-child(n + 2),
  td:nth-child(n + 2) {
    width: 56px;
  }
  th:nth-child(5),
  td:nth-child(5) {
    width: 132px;
  }
  /* A test point's pin button, after its checkbox in Chosen Nets, and
     its popover of pin menus, one per bit. */
  td.tp-cell {
    position: relative;
    white-space: nowrap;
  }
  .tp-button {
    max-width: calc(100% - 22px);
    overflow: hidden;
    text-overflow: ellipsis;
    vertical-align: middle;
    padding: 0 6px;
    font: inherit;
    font-size: 12px;
    font-family: var(--mono, monospace);
  }
  .tp-button.invalid {
    border-color: var(--error, #c0392b);
  }
  .tp-pop {
    position: absolute;
    right: 0;
    top: 100%;
    z-index: 3;
    width: 160px;
    padding: 6px 2px 6px 6px;
    white-space: normal;
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: 6px;
    box-shadow: 0 4px 16px rgb(0 0 0 / 20%);
  }
  .tp-pin {
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 2px 0;
  }
  .tp-pin .tp-label {
    flex: 0 0 26px;
    color: var(--muted);
    font-size: 12px;
    overflow-wrap: anywhere;
  }
  /* Fills the space after the menu, its ✕ centered there (the user's
     request, 2026-12-05). */
  .tp-clear {
    flex: 1 1 auto;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0 1px;
    border: none;
    background: none;
    color: var(--muted);
    font-size: 12px;
    cursor: pointer;
  }
  .tp-clear:hover {
    color: var(--fg);
  }
  .tp-clear.hidden {
    visibility: hidden;
  }
  .tp-problem {
    display: block;
    margin: 6px;
  }
  .name {
    overflow-wrap: anywhere;
  }
  th {
    text-align: left;
    font-weight: 600;
    color: var(--muted);
    font-size: 12px;
  }
  th,
  td {
    padding: 5px 6px;
    border-bottom: 1px solid var(--border);
  }
  .name {
    font-family: var(--mono, monospace);
  }
  tr.chosen td {
    background: color-mix(in srgb, var(--accent) 14%, transparent);
  }
  tr.chosen .name {
    font-weight: 600;
  }
  h3 {
    margin: 6px 0 4px;
    font-size: 15px;
    font-weight: 600;
    color: var(--muted);
  }
  /* A line and space between the choice and the list with its filter. */
  section + section {
    margin-top: 16px;
    padding-top: 10px;
    border-top: 2px solid var(--border);
  }
  .twist {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 0;
    border: none;
    background: none;
    font-family: var(--mono, monospace);
  }
  .arrow {
    display: inline-block;
    width: 20px;
    font-size: 20px;
    line-height: 1;
    color: var(--muted);
  }
  .none {
    margin: 10px 6px;
  }
  .kind {
    margin-left: 8px;
    color: var(--muted);
    font-size: 12px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    font-weight: normal;
  }
  .count-n {
    margin-left: 8px;
    color: var(--muted);
    font-size: 11px;
  }
  .muted {
    color: var(--muted);
    font-size: 12px;
  }
  input:disabled {
    opacity: 0.35;
  }
</style>
