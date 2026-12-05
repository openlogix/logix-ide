<!-- Debug: choose the nets to watch and drive, at every Debug, with the
     file's choice ticked (the user's request, 2026-11-28, so changing the
     nets is in plain sight; Enter in the filter box debugs as they are). The
     nets are Logix Engine's list_nets; the choice is saved in debug.toml
     (debug_file.rs), which keeps whatever else the file says. A design may
     have hundreds of nets (the user's requests, 2026-11-28): the Chosen
     section lists the current choice, whatever the filter; below it, the
     design's hierarchy as a tree (instances closed at first, with counts),
     and a filter box that keeps only the branches with matches, opened.
     Three sections that fold (the user's request, 2026-12-04): Debugger
     settings (the debugger's clock, any 1-bit net with its frequency, such
     as a PLL's output, and its uplink, a board UART or TX and RX pins with a
     USB serial adapter's port, and its baud rate), Chosen Nets and All
     Nets. -->
<script lang="ts">
  import { arrowNav } from "./arrowNav";
  import type { BoardUart, DebugConfig, DebugNet, DebugSettings, SerialChoice } from "./backend";

  let {
    nets,
    config,
    uarts,
    notice = null,
    loadPorts,
    onChoose,
    onClose,
  }: {
    /** The design's nets, sorted by path. */
    nets: DebugNet[];
    /** What the project's debug.toml already says. */
    config: DebugConfig;
    /** The board's UART resources, with their pins (Logix Engine's catalog). */
    uarts: BoardUart[];
    /** Why Debug asks again, shown in the settings, which open for it (such
     *  as a design that uses the debugger's UART). */
    notice?: string | null;
    /** The computer's serial ports, for an uplink on pins. */
    loadPorts: () => Promise<SerialChoice[]>;
    /** The choice: the settings and nets for debug.toml, and the serial
     *  port of an uplink on pins (null on a board UART), which isn't. */
    onChoose: (settings: DebugSettings, watch: string[], drive: string[], port: string | null) => void;
    onClose: () => void;
  } = $props();

  /** The clocks to offer: every 1-bit net (a PLL's output is an internal
   *  net), the top module's inputs first, those named like a clock first. */
  const clocks = $derived(
    nets
      .filter((n) => n.width === 1)
      .map((n, i) => ({ n, i }))
      .sort(
        (a, b) =>
          Number(b.n.kind === "input") - Number(a.n.kind === "input") ||
          Number(isClockName(b.n)) - Number(isClockName(a.n)) ||
          a.i - b.i,
      )
      .map(({ n }) => n),
  );

  function isClockName(n: DebugNet): boolean {
    return /(^|[._])(clk|clock)/i.test(n.path.split(".").pop() ?? "");
  }

  /** The label after a net's name: input, output or inout for a port of
   *  the top module; none for internal nets, the most of them, so the list
   *  doesn't repeat "internal" on every row. */
  function portLabel(n: DebugNet): string {
    return n.kind === "internal" ? "" : n.kind;
  }

  /** Debug files name the clock by its port name in the top module. */
  function portName(path: string): string {
    return path.split(".").slice(1).join(".");
  }

  /** How debug.toml names a clock: an input of the top module by its port
   *  name (a pin), any other net by its path from the top module. */
  function clockName(n: DebugNet): string {
    return n.kind === "input" ? portName(n.path) : n.path;
  }

  // The initial choice comes from the props, once (the dialog edits it).
  // svelte-ignore state_referenced_locally
  let clock = $state(config.clock || (clocks[0] ? clockName(clocks[0]) : ""));
  /** A clock named by its path (with a dot) is an internal net: Logix
   *  Engine needs its frequency (Logix Engine's `docs/debugger.md`). */
  const internalClock = $derived(clock.includes("."));
  // svelte-ignore state_referenced_locally
  let mhz = $state(config.clockMhz == null ? "" : String(config.clockMhz));
  /** The uplink: a board UART resource by name, or PINS for TX and RX pins. */
  const PINS = "";
  // svelte-ignore state_referenced_locally
  let uart = $state(config.tx || config.rx ? PINS : (config.uart ?? uarts[0]?.name ?? PINS));
  const uartNames = $derived(uarts.map((u) => u.name));
  /** The UARTs to offer: the board's, and debug.toml's if the board has no such UART. */
  const uartChoices = $derived(config.uart && !uartNames.includes(config.uart) ? [...uartNames, config.uart] : uartNames);
  /** The chosen board UART's pins, shown grayed: the board fixes them. */
  const boardUart = $derived(uarts.find((u) => u.name === uart) ?? null);
  /** The chosen clock net, and the board's clock on its pin (Logix Engine's
   *  list_nets gives a port's pin and, on a board clock, its MHz). */
  const clockNet = $derived(clocks.find((n) => clockName(n) === clock) ?? null);
  /** The board clock's frequency, shown grayed: the board fixes it. */
  const boardMhz = $derived(clockNet?.clock_mhz ?? null);
  // svelte-ignore state_referenced_locally
  let tx = $state(config.tx ?? "");
  // svelte-ignore state_referenced_locally
  let rx = $state(config.rx ?? "");
  // svelte-ignore state_referenced_locally
  let baud = $state(config.baud == null ? "" : String(config.baud));
  /** The serial port of an uplink on pins (a USB serial adapter). */
  let serialPort = $state("");
  let ports = $state<SerialChoice[] | null>(null);
  let portsError = $state("");

  async function refreshPorts() {
    portsError = "";
    try {
      ports = (await loadPorts()).filter((c) => c.port);
      if (!ports.some((c) => c.port === serialPort)) serialPort = ports.find((c) => !c.boardUart)?.port ?? ports[0]?.port ?? "";
    } catch (e) {
      ports = [];
      portsError = e instanceof Error ? e.message : String(e);
    }
  }

  $effect(() => {
    if (uart === PINS && ports === null) refreshPorts();
  });

  /** The frequency for debug.toml: none on a board clock (Logix Engine
   *  takes the board's). */
  const mhzValue = $derived(boardMhz !== null || mhz.trim() === "" ? null : Number(mhz));
  const baudValue = $derived(baud.trim() === "" ? null : Number(baud));
  /** What's missing or wrong in the settings, for people; empty when they're complete. */
  const settingsProblem = $derived.by(() => {
    if (!clock) return "Choose the debugger's clock.";
    if (mhzValue !== null && !(mhzValue > 0)) return "The clock's frequency must be a number of MHz above 0.";
    if (internalClock && mhzValue === null) return "An internal clock needs its frequency in MHz.";
    if (uart === PINS) {
      if (!tx.trim() || !rx.trim()) return "Give the FPGA's TX and RX pins.";
      if (!serialPort) return "Choose the serial port of the USB serial adapter.";
    }
    if (baudValue !== null && !(Number.isInteger(baudValue) && baudValue > 0)) return "The baud rate must be a whole number above 0.";
    return "";
  });
  /** The settings in one line, shown when their section is folded. */
  const settingsSummary = $derived(
    [
      clock ? `clock ${clock}${(mhzValue ?? boardMhz) ? ` (${mhzValue ?? boardMhz} MHz)` : ""}` : "no clock",
      uart === PINS ? `TX ${tx || "?"}, RX ${rx || "?"}${serialPort ? ` on ${serialPort}` : ""}` : uart,
      `${baudValue ?? 115200} baud`,
    ].join(" · "),
  );
  /** Which sections are open: the settings when they need something. */
  // svelte-ignore state_referenced_locally
  let open = $state({ settings: !!notice || !config.exists || !config.clock, chosen: true, all: true });
  // svelte-ignore state_referenced_locally
  let watch = $state(new Set(config.watch));
  // svelte-ignore state_referenced_locally
  let drive = $state(new Set(config.drive));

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
    return (n.can_watch && watch.has(n.path)) || (n.can_drive && drive.has(n.path));
  }

  function hasWords(path: string): boolean {
    const p = path.toLowerCase();
    return words.every((w) => p.includes(w));
  }

  /** The nets the clock leaves: the clock isn't offered as a net. */
  const offered = $derived(nets.filter((n) => clockName(n) !== clock));
  // Counted from the nets offered, so a stale name in debug.toml (a net
  // the design no longer has) isn't counted.
  const watched = $derived(offered.filter((n) => n.can_watch && watch.has(n.path)).length);
  const driven = $derived(offered.filter((n) => n.can_drive && drive.has(n.path)).length);
  const chosen = $derived(watch.size + drive.size > 0);
  /** The Chosen section: the current choice, flat, whatever the filter. */
  const chosenNets = $derived(offered.filter(isChosen));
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

  function choose() {
    const keep = (s: Set<string>, can: (n: DebugNet) => boolean) =>
      nets.filter((n) => s.has(n.path) && can(n)).map((n) => n.path);
    const pins = uart === PINS;
    onChoose(
      {
        clock,
        clockMhz: mhzValue,
        uart: pins ? null : uart,
        tx: pins ? tx.trim() : null,
        rx: pins ? rx.trim() : null,
        baud: baudValue,
      },
      keep(watch, (n) => n.can_watch),
      keep(drive, (n) => n.can_drive),
      pins ? serialPort : null,
    );
  }

  const ready = $derived(chosen && !settingsProblem);

  function onKey(e: KeyboardEvent) {
    // Enter in the filter box debugs with the choice as it is, so a repeat
    // Debug is one key (elsewhere Enter keeps its usual meaning).
    if (e.key === "Enter" && e.target === filterBox) {
      e.preventDefault();
      if (ready) choose();
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      // Escape clears the filter first, then closes.
      if (filter) filter = "";
      else onClose();
    }
  }

  /** The filter box takes the focus when the picker opens. */
  let filterBox: HTMLInputElement | null = null;
  function focusOnOpen(el: HTMLInputElement) {
    filterBox = el;
    el.focus();
  }
</script>

<svelte:window onkeydown={onKey} />

<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="overlay" onclick={onClose}>
  <div
    class="dialog"
    role="dialog"
    aria-modal="true"
    aria-label="Choose the Nets to Debug"
    tabindex="-1"
    onclick={(e) => e.stopPropagation()}
  >
    <header>
      <h2>Debug which nets?</h2>
      <span class="spacer"></span>
      <button class="close" title="Cancel" onclick={onClose}>✕</button>
    </header>
    <div class="body">
      <p class="muted">
        Watch shows a net's value in the Debugger window; Drive lets you set
        it from there. Debug saves your choice in the project's debug.toml
        and shows it here each time, to keep or change.
      </p>
      {#if nets.length === 0}
        <p>The design has no named nets to debug.</p>
      {:else}
        {#snippet fold(key: "settings" | "chosen" | "all", title: string, note: string)}
          <h3>
            <button class="twist fold" aria-expanded={open[key]} onclick={() => (open[key] = !open[key])}>
              <span class="arrow" aria-hidden="true">{open[key] ? "▾" : "▸"}</span>{title}
            </button>
            {#if note}<span class="count-n">{note}</span>{/if}
          </h3>
        {/snippet}
        <section class="settings-section" aria-label="Debugger settings">
          {@render fold("settings", "Debugger settings", open.settings ? "" : settingsSummary)}
          {#if open.settings}
            {#if notice}<p class="notice" role="alert">{notice}</p>{/if}
            <div class="settings">
              <label for="dbg-clock">Clock</label>
              <div class="field">
                <select id="dbg-clock" bind:value={clock}>
                  {#if clock && !clocks.some((n) => clockName(n) === clock)}
                    <option value={clock}>{clock} (not in the design)</option>
                  {/if}
                  {#each clocks as n (n.path)}
                    <option value={clockName(n)}>{clockName(n)}{n.kind === "input" ? "" : " (internal)"}</option>
                  {/each}
                </select>
              </div>
              <label for="dbg-mhz">Frequency</label>
              <div class="field">
                {#if boardMhz !== null}
                  <input id="dbg-mhz" class="num" value={boardMhz} disabled />
                  MHz
                  {#if clockNet?.pin}
                    <span class="fixed">pin <input class="pin" aria-label="Clock pin" value={clockNet.pin} disabled /></span>
                  {/if}
                  <span class="hint">The board's clock.</span>
                {:else}
                  <input
                    id="dbg-mhz"
                    class="num"
                    inputmode="decimal"
                    bind:value={mhz}
                    placeholder={internalClock ? "required" : "the board's"}
                  />
                  MHz
                  {#if clockNet?.pin}
                    <span class="fixed">pin <input class="pin" aria-label="Clock pin" value={clockNet.pin} disabled /></span>
                  {/if}
                  <span class="hint">
                    {internalClock ? "An internal clock, such as a PLL's output, needs it." : "Needed when the clock pin isn't the board's clock."}
                  </span>
                {/if}
              </div>
              <label for="dbg-uart">UART</label>
              <div class="field">
                <select id="dbg-uart" bind:value={uart}>
                  {#each uartChoices as u (u)}
                    <option value={u}>{u}{uartNames.includes(u) ? " (the board's)" : " (not on this board)"}</option>
                  {/each}
                  <option value={PINS}>TX and RX pins (a USB serial adapter)</option>
                </select>
              </div>
              {#if boardUart}
                <span class="label">Pins</span>
                <div class="field">
                  TX <input class="pin" aria-label="Board TX pin" value={boardUart.tx ?? "?"} disabled />
                  RX <input class="pin" aria-label="Board RX pin" value={boardUart.rx ?? "?"} disabled />
                  <span class="hint">The board's UART.</span>
                </div>
              {/if}
              {#if uart === PINS}
                <label for="dbg-tx">Pins</label>
                <div class="field">
                  TX <input id="dbg-tx" class="pin" aria-label="TX pin" bind:value={tx} placeholder="pin" />
                  RX <input id="dbg-rx" class="pin" aria-label="RX pin" bind:value={rx} placeholder="pin" />
                  <span class="hint">The FPGA's pins: TX goes to the adapter's RX.</span>
                </div>
                <label for="dbg-port">Serial port</label>
                <div class="field">
                  <select id="dbg-port" bind:value={serialPort} disabled={!ports || ports.length === 0}>
                    {#if ports === null}
                      <option value="">Looking…</option>
                    {:else if ports.length === 0}
                      <option value="">No serial ports found</option>
                    {/if}
                    {#each ports ?? [] as c (c.port)}
                      <option value={c.port}>{c.port} · {c.description || c.label}</option>
                    {/each}
                  </select>
                  <button class="small" title="Look for serial ports again" onclick={refreshPorts}>Refresh</button>
                  <span class="hint">{portsError || "Not saved in debug.toml: it's this computer's."}</span>
                </div>
              {/if}
              <label for="dbg-baud">Baud rate</label>
              <div class="field">
                <input id="dbg-baud" class="num" inputmode="numeric" bind:value={baud} placeholder="115200" />
              </div>
            </div>
          {/if}
        </section>
        {#snippet port(n: DebugNet)}
          {#if portLabel(n)}<span class="kind">{portLabel(n)}</span>{/if}
        {/snippet}
        {#snippet boxes(n: DebugNet)}
          <td>{n.width}</td>
          <!-- The title is on the cell: a disabled checkbox shows none. -->
          <td title={n.can_watch ? undefined : n.why_not}>
            <input
              type="checkbox"
              aria-label={`Watch ${n.path}`}
              disabled={!n.can_watch}
              checked={n.can_watch && watch.has(n.path)}
              onchange={() => (watch = toggle(watch, n.path))}
            />
          </td>
          <td title={n.can_drive ? undefined : n.why_not}>
            <input
              type="checkbox"
              aria-label={`Drive ${n.path}`}
              disabled={!n.can_drive}
              checked={n.can_drive && drive.has(n.path)}
              onchange={() => (drive = toggle(drive, n.path))}
            />
          </td>
        {/snippet}
        <div use:arrowNav={{ items: "td input, td button.twist" }}>
          <!-- The current choice, always in sight, whatever the filter. -->
          <section aria-label="Chosen nets">
            {@render fold("chosen", "Chosen Nets", open.chosen ? "" : plural(chosenNets.length, "net"))}
            {#if !open.chosen}
              <!-- Folded. -->
            {:else if chosenNets.length === 0}
              <p class="muted none">No nets chosen yet.</p>
            {:else}
              <table>
                <thead>
                  <tr><th>Net</th><th>Bits</th><th>Watch</th><th>Drive</th></tr>
                </thead>
                <tbody>
                  {#each chosenNets as n (n.path)}
                    <tr>
                      <td class="name">{n.path}{@render port(n)}</td>
                      {@render boxes(n)}
                    </tr>
                  {/each}
                </tbody>
              </table>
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
                <tr><th>Net</th><th>Bits</th><th>Watch</th><th>Drive</th></tr>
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
                      <td colspan="4" style:padding-left={`${6 + 18 * r.depth}px`}>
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
        {#if settingsProblem}
          <span class="problem">{settingsProblem}</span>
        {:else}
          {watched} watched, {driven} driven · {filtering ? `${matchCount} of ${offered.length} nets match` : plural(offered.length, "net")}
        {/if}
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
  .close {
    border: none;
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
  .fixed {
    margin-left: 6px;
  }
  .hint {
    color: var(--muted);
    font-size: 12px;
  }
  .small {
    padding: 1px 8px;
    font-size: 12px;
  }
  .problem {
    color: var(--error, #c0392b);
  }
  .notice {
    margin: 6px 0 8px 16px;
    padding: 6px 10px;
    border-left: 3px solid var(--error, #c0392b);
    color: var(--error, #c0392b);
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
  /* Bits, Watch and Drive: the same widths in both tables. */
  th:nth-child(n + 2),
  td:nth-child(n + 2) {
    width: 56px;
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
