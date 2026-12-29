<!--
  The pin file as a form: a row for each signal of the design's top module,
  with its pin on the board, its attributes and what's wrong with them. It's
  one of the two views of the pin file's tab (App.svelte's Form | Text; the
  user's choice, 2026-12-25: one at a time). The text is the only copy:
  Logix Engine reads it (edit_constraint_file) each time it changes, and
  makes every edit in it, touching only what it's about, so comments and
  whatever the form doesn't show stay. The ports come from the design
  (list_ports) and the pins, named as on the board, from the board
  (get_board_pins).
-->
<script module lang="ts">
  import type { BoardPins, DesignPort } from "./backend";
  // What the form last read, kept for the next time its tab is shown, so it
  // opens at once: the design's ports and the board's pins, each with what
  // it was read for.
  let lastPorts: { project: string; design: string; ports: DesignPort[] } | null = null;
  let lastPins: { board: string; pins: BoardPins } | null = null;
</script>

<script lang="ts">
  import { onDestroy, tick, untrack } from "svelte";
  import { toUserError, type PinEntry, type PinFile, type PinOperation, type PinOption, type PinSetting, type PinValueOp } from "./backend";
  import {
    busSummary,
    findPins,
    firstPin,
    pinLabel,
    pinTitle,
    portRows,
    strangers,
    summary,
    usedPins,
    type BitRow,
  } from "./pinForm";
  import { onClosePopups } from "./popups";

  let {
    text,
    project,
    design,
    board,
    readPorts,
    readPins,
    editFile,
    onText,
    onStatus,
    onSummary,
    onPortMenu,
    onShowLine,
  }: {
    /** The pin file's text, as the editor has it now. */
    text: string;
    /** The project (its key): another one's ports are never shown. */
    project: string;
    /** Changes when the design's ports may: its files' texts and macros. */
    design: string;
    /** The board and its variant. */
    board: string;
    readPorts: () => Promise<DesignPort[]>;
    readPins: () => Promise<BoardPins>;
    /** Reads a text, or edits it (Logix Engine's edit_constraint_file). */
    editFile: (text: string, ports: DesignPort[] | null, operations: PinOperation[]) => Promise<PinFile>;
    /** Puts the new text in the editor, as one edit. */
    onText: (text: string) => void;
    onStatus: (text: string, kind: "ok" | "error") => void;
    /** How the pins are, for the bar above the form. */
    onSummary: (summary: { text: string; ok: boolean }) => void;
    /** A right-click on a port of the design: its name, and the row's. */
    onPortMenu: (e: MouseEvent, at: { port: string; row: string }) => void;
    /** Shows a line in the text. */
    onShowLine: (line: number) => void;
  } = $props();

  let ports = $state.raw<DesignPort[] | null>(untrack(() => (lastPorts?.project === project ? lastPorts.ports : null)));
  let pins = $state.raw<BoardPins | null>(untrack(() => (lastPins?.board === board ? lastPins.pins : null)));
  let file = $state.raw<PinFile | null>(null);
  /** Why the ports are old or unknown, or the board's pins or the file can't be read. */
  let portsError = $state<string | null>(null);
  let pinsError = $state<string | null>(null);
  let error = $state<string | null>(null);
  let readingPorts = $state(false);
  let gone = false;
  onDestroy(() => (gone = true));

  // The board's pins, again when the board changes.
  $effect(() => {
    const wanted = board;
    pinsError = null;
    if (lastPins?.board === wanted) {
      pins = lastPins.pins;
      return;
    }
    pins = null;
    readPins()
      .then((p) => {
        lastPins = { board: wanted, pins: p };
        if (wanted === board && !gone) pins = p;
      })
      .catch((e) => {
        if (wanted === board && !gone) pinsError = toUserError(e).message;
      });
  });

  // The design's ports, again when the design changes. While it has an
  // error, the last ones stay.
  $effect(() => {
    const [p, d] = [project, `${board}\n${design}`];
    if (lastPorts?.project !== p) ports = null;
    if (lastPorts?.project === p && lastPorts.design === d) {
      ports = lastPorts.ports;
      portsError = null;
      return;
    }
    let old = false;
    // A moment later, so a run of changes is one reading.
    const timer = setTimeout(() => {
      readingPorts = true;
      readPorts()
        .then((found) => {
          if (old) return;
          lastPorts = { project: p, design: d, ports: found };
          ports = found;
          portsError = null;
        })
        .catch((e) => {
          if (!old) portsError = toUserError(e).message;
        })
        .finally(() => {
          if (!old) readingPorts = false;
        });
    }, 150);
    return () => {
      old = true;
      clearTimeout(timer);
    };
  });

  // What the text says, again when it, the ports or the board change. An
  // older answer never replaces a newer one.
  let reads = 0;
  $effect(() => {
    const [t, known] = [text, ports];
    void board;
    const run = ++reads;
    editFile(t, known, [])
      .then((f) => {
        if (run !== reads || gone) return;
        file = f;
        error = null;
      })
      .catch((e) => {
        if (run === reads && !gone) error = toUserError(e).message;
      });
  });

  const rows = $derived(portRows(ports, file));
  const extra = $derived(strangers(ports, file));
  $effect(() => {
    const said = summary(rows, ports !== null);
    onSummary({
      text: !ports && readingPorts ? "Reading the design's ports…" : file ? said.text : "",
      ok: said.ok,
    });
  });

  // The names and pins get the width of the longest one, in every row, so
  // short ones leave no wide fields (the user's request, 2026-12-26).
  const longest = (texts: string[]) => Math.max(0, ...texts.map((t) => t.length));
  const nameChars = $derived(
    longest([
      "Port of main",
      ...rows.flatMap((p) => [p.name + (p.bus ? p.range : ""), ...p.bits.map((b) => (p.bus ? `   ${b.bit}` : b.bit))]),
      ...extra.map((e) => e.port),
    ]),
  );
  const pinChars = $derived(
    longest([
      "Choose a pin…",
      ...rows.flatMap((p) => p.bits.flatMap((b) => (b.entry?.pin ? [pinLabel(pins, b.entry.pin) + b.entry.pin] : []))),
      ...rows.filter((p) => p.bus && folded.has(p.name)).map((p) => busSummary(p, pins).place),
    ]),
  );

  /** Makes one edit in the text as it is now; edits wait for each other. */
  let last: Promise<void> = Promise.resolve();
  function edit(operation: PinOperation, done: string) {
    last = last.then(async () => {
      if (gone) return;
      try {
        const run = ++reads;
        const f = await editFile(text, ports, [operation]);
        if (run === reads) file = f;
        if (!f.changed) return;
        onText(f.text);
        onStatus(done, "ok");
        await tick();
      } catch (e) {
        onStatus(toUserError(e).message, "error");
      }
    });
    return last;
  }

  // ---- Folded buses ----

  let folded = $state<Set<string>>(new Set());
  function fold(name: string) {
    close(false);
    const next = new Set(folded);
    if (!next.delete(name)) next.add(name);
    folded = next;
  }

  // ---- Rename (App.svelte's, with its box at the port's name) ----

  /** The row clicked or focused last: what Edit > Rename (F2) is for. */
  let chosen: { port: string; row: string } | null = null;
  const isPort = (name: string) => rows.some((r) => r.name === name);

  export function chosenPort(): { port: string; row: string } | null {
    return chosen && isPort(chosen.port) ? chosen : null;
  }
  export function firstPort(): { port: string; row: string } | null {
    return rows.length ? { port: rows[0].name, row: rows[0].name } : null;
  }
  /** Where a row's name is in the window; null when it's out of view. */
  export function placeOf(row: string): { left: number; top: number; bottom: number } | null {
    const at = page?.querySelector(`[data-name="${CSS.escape(row)}"]`)?.getBoundingClientRect();
    const area = page?.getBoundingClientRect();
    if (!at || !area || at.bottom < area.top || at.top > area.bottom) return null;
    return { left: at.left, top: at.top, bottom: at.bottom };
  }
  export function focus() {
    page?.focus({ preventScroll: true });
  }
  /** Shows the new name at once: the design is read again a moment later. */
  export function portRenamed(name: string, newName: string) {
    ports =
      ports?.map((p) =>
        p.name === name
          ? { ...p, name: newName, bits: p.bits.map((b) => newName + b.slice(name.length)) }
          : p,
      ) ?? null;
    if (folded.has(name)) folded = new Set([...folded].map((n) => (n === name ? newName : n)));
    if (chosen?.port === name) chosen = { port: newName, row: newName + chosen.row.slice(name.length) };
  }
  function choose(port: string, row: string) {
    chosen = { port, row };
  }
  function menuOf(e: MouseEvent, port: string, row: string) {
    close(false);
    choose(port, row);
    // macOS selects the word under a right-click.
    getSelection()?.removeAllRanges();
    onPortMenu(e, { port, row });
  }

  // ---- The two boxes: a pin's list, and the attributes ----

  let open = $state<{ what: "pin" | "attributes"; port: string } | null>(null);
  let page = $state<HTMLDivElement | null>(null);
  let box = $state<HTMLDivElement | null>(null);
  let search = $state("");
  const current = $derived(open ? (file?.entries.find((e) => e.port === open!.port) ?? null) : null);
  const used = $derived(usedPins(file, open?.port ?? ""));
  const found = $derived(pins ? findPins(pins.groups, search) : []);
  const infoOf = $derived(new Map(pins?.pins.map((p) => [p.pin, p])));
  $effect(() => onClosePopups(() => close(false)));

  function opener(o: { what: string; port: string }): HTMLElement | null {
    return page?.querySelector(`[data-${o.what}="${CSS.escape(o.port)}"]`) ?? null;
  }

  async function show(what: "pin" | "attributes", port: string) {
    if (open?.what === what && open.port === port) return close(false);
    search = "";
    open = { what, port };
    await tick();
    place();
    box?.querySelector<HTMLElement>("input, select")?.focus({ preventScroll: true });
    box?.querySelector(".current")?.scrollIntoView({ block: "nearest" });
  }

  /** Closes the box; the focus goes back to what opened it. */
  function close(refocus = true) {
    const was = open;
    open = null;
    if (refocus && was) opener(was)?.focus({ preventScroll: true });
  }

  /** Puts the box under its button, or over it where there's more room,
   *  always inside the window. */
  function place() {
    const at = open && opener(open)?.getBoundingClientRect();
    if (!box || !at) return;
    box.style.maxHeight = "";
    const [below, above] = [window.innerHeight - at.bottom - 12, at.top - 12];
    const height = Math.min(box.offsetHeight, 440);
    const down = height <= below || below >= above;
    box.style.maxHeight = `${Math.min(440, down ? below : above)}px`;
    box.style.top = down ? `${at.bottom + 4}px` : "";
    box.style.bottom = down ? "" : `${window.innerHeight - at.top + 4}px`;
    box.style.left = `${Math.max(8, Math.min(at.left, window.innerWidth - box.offsetWidth - 8))}px`;
  }

  /** The box goes along with its row, until the row is out of sight. */
  function onScroll() {
    const at = open && opener(open)?.getBoundingClientRect();
    const area = page?.getBoundingClientRect();
    if (!at || !area) return;
    if (at.bottom < area.top || at.top > area.bottom) close(false);
    else place();
  }

  function onPointerDown(e: PointerEvent) {
    if (!open || !(e.target instanceof Element)) return;
    if (box?.contains(e.target) || opener(open)?.contains(e.target)) return;
    close(false);
  }

  function onBoxKey(e: KeyboardEvent) {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    close();
  }

  function pick(pin: string | null) {
    const port = open?.port;
    close();
    if (!port) return;
    if (pin === null) return edit({ op: "set_pin", port }, `${port} has no pin now.`);
    const standard = pins?.settings.io_standards.find((s) => s.value === infoOf.get(pin)?.io_standard);
    const at = standard ? (standard.plain ? ` at ${standard.text}` : ` using ${standard.text}`) : "";
    const label = pinLabel(pins, pin);
    edit(
      { op: "set_pin", port, pin },
      `${port} is now on ${label.startsWith("Pin ") ? label.toLowerCase() : `${label} (pin ${pin})`}${at}.`,
    );
  }

  function onSearchKey(e: KeyboardEvent) {
    if (e.key !== "Enter" || !search.trim()) return;
    e.preventDefault();
    const pin = firstPin(found, search);
    if (pin) pick(pin);
  }

  // ---- Attributes ----

  const offers = (s: PinSetting | string) => !!current?.offers.includes(s);
  const openDirection = $derived(ports?.find((p) => p.bits.includes(open?.port ?? ""))?.direction);
  /** What the board uses on the pin. */
  const boardStandard = $derived(current?.pin ? infoOf.get(current.pin)?.io_standard : undefined);
  /** `apart`: shown after the others, under a title. */
  type Option = { value: string; text: string; apart?: boolean };
  /** The choices, with the file's own value when it's none of them. */
  function options(first: string | null, list: Option[], now: string | undefined): Option[] {
    const out = first === null && now !== undefined ? [...list] : [{ value: "", text: first ?? "Not set" }, ...list];
    if (now !== undefined && !out.some((o) => o.value === now)) out.push({ value: now, text: now });
    return out;
  }
  const standards = $derived(
    options(
      null,
      (pins?.settings.io_standards ?? [])
        .filter((s) => !s.only || !openDirection || openDirection === "inout" || openDirection === s.only || s.value === current?.io_standard)
        .map((s) => ({
          value: s.value,
          text: s.text + (s.value === boardStandard ? " (as on the board)" : ""),
          apart: !s.plain && s.value !== boardStandard,
        })),
      current?.io_standard,
    ),
  );
  const pulls = $derived.by(() => {
    const [unset, list] = [pins?.settings.default_pull, pins?.settings.pulls ?? []];
    const first = unset === "none" && !list.some((p) => p.value === "none") ? "None" : `Not set${unset ? ` (${unset})` : ""}`;
    return options(first, list, current?.pull);
  });
  const drives = $derived.by(() => {
    const unset = pins?.settings.default_drive_ma;
    const all = pins?.settings.io_standards ?? [];
    const own = all.find((s) => s.value === current?.io_standard) ?? all[0];
    return options(
      `Not set${unset ? ` (${unset} mA)` : ""}`,
      (own?.drive_ma ?? []).map((ma) => ({ value: String(ma), text: `${ma} mA` })),
      current?.drive_ma === undefined ? undefined : String(current.drive_ma),
    );
  });
  const boardVoltage = $derived(
    pins?.settings.io_standards.find((s) => s.plain && s.value === boardStandard)?.text.replace(" V", ""),
  );
  const supplies = $derived(
    options(
      "Not set",
      (pins?.settings.bank_voltages ?? []).map((v) => ({
        value: v.value,
        text: v.text + (v.value === boardVoltage ? " (as on the board)" : ""),
      })),
      current?.bank_voltage,
    ),
  );
  const globals = $derived(options("Not set", pins?.settings.global_clocks ?? [], current?.global_clock));
  /** The open port's settings with a few values each. */
  const portOptions = $derived((pins?.settings.options ?? []).filter((o) => offers(o.name)));
  /** An option's choices: what leaving it unset means, then its values. */
  function optionChoices(o: PinOption, now: string | undefined): Option[] {
    const unset = o.values.find((v) => v.value === o.default)?.text.toLowerCase();
    return options(`Not set${unset ? ` (${unset})` : ""}`, o.values, now);
  }
  let more = $state(false);
  /** The settings few signals need, under More settings. */
  const rare = ["global_clock", "bank_voltage"] as const;
  let clockError = $state(false);

  function set(op: PinValueOp, value: string) {
    const port = open?.port;
    if (port) edit({ op, port, value: value || undefined }, `Changed ${port}'s attributes.`);
  }
  function setOption(name: string, value: string) {
    const port = open?.port;
    if (port) edit({ op: "set_option", port, name, value: value || undefined }, `Changed ${port}'s attributes.`);
  }
  function setFileOption(o: PinOption, value: string) {
    edit({ op: "set_file_option", name: o.name, value: value || undefined }, `Changed the FPGA's startup settings.`);
  }
  function setDrive(value: string) {
    const port = open?.port;
    if (port) edit({ op: "set_drive", port, ma: value ? Number(value) : undefined }, `Changed ${port}'s attributes.`);
  }
  function setClock(value: string) {
    const port = open?.port;
    const mhz = Number(value.trim().replace(",", "."));
    clockError = value.trim() !== "" && !(mhz > 0 && mhz <= 1000);
    if (!port || clockError) return;
    edit({ op: "set_clock", port, mhz: value.trim() ? mhz : undefined }, `Changed ${port}'s attributes.`);
  }

  const problems = (e: PinEntry | null) => e?.problems ?? [];
</script>

<svelte:window onresize={() => close(false)} />
<svelte:document onpointerdown={onPointerDown} />

{#snippet bitRow(row: BitRow, port: string, direction: string, inBus: boolean)}
  {@const e = row.entry}
  {@const extraWords = e?.unread?.length ?? 0}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="row"
    class:sub={inBus}
    data-row={row.bit}
    onpointerdown={() => choose(port, row.bit)}
    onfocusin={() => choose(port, row.bit)}
    oncontextmenu={(e) => menuOf(e, port, row.bit)}
  >
    <code class="name" data-name={row.bit} title="Right-click to rename">{row.bit}</code>
    <span class="direction">{direction}</span>
    <button
      class="pick"
      class:none={!e?.pin}
      data-pin={row.bit}
      aria-label="Pin of {row.bit}"
      aria-haspopup="dialog"
      aria-expanded={open?.what === "pin" && open.port === row.bit}
      title={e?.pin ? pinTitle(infoOf.get(e.pin), e.pin) : undefined}
      onclick={() => show("pin", row.bit)}
    >
      <span>{e?.pin ? pinLabel(pins, e.pin) : "Choose a pin…"}</span>
      {#if e?.pin}<b>{e.pin}</b>{/if}
      <i>▾</i>
    </button>
    {#if e && (e.offers.length || extraWords)}
      <button
        class="attributes"
        class:set={e.settings_text || extraWords}
        data-attributes={row.bit}
        aria-label="Attributes of {row.bit}"
        aria-haspopup="dialog"
        aria-expanded={open?.what === "attributes" && open.port === row.bit}
        onclick={() => show("attributes", row.bit)}
        >{#if e.settings_text}{e.settings_text}{:else if !extraWords}<em>Add…</em>{/if}{#if extraWords}<small
            >{e.settings_text ? " " : ""}+{extraWords} more in the text</small
          >{/if}</button
      >
    {:else}
      <span></span>
    {/if}
    <span class="notes"
      >{#each problems(e) as p}<span class={p.level}>{p.text}</span>{" "}{/each}</span
    >
  </div>
{/snippet}

{#snippet choice(label: string, value: string, list: Option[], onset: (value: string) => void, about?: string)}
  {@const apart = list.filter((o) => o.apart)}
  <label title={about}>
    <span>{label}</span>
    <select {value} onchange={(e) => onset(e.currentTarget.value)}>
      {#each list.filter((o) => !o.apart) as o (o.value)}<option value={o.value}>{o.text}</option>{/each}
      {#if apart.length}
        <optgroup label="Other standards">
          {#each apart as o (o.value)}<option value={o.value}>{o.text}</option>{/each}
        </optgroup>
      {/if}
    </select>
  </label>
{/snippet}

<div class="page" bind:this={page} aria-label="Pin form" role="region" tabindex="-1" onscroll={onScroll} style:--name-chars={nameChars} style:--pin-chars={pinChars}>
  {#if pinsError}<p class="message error" role="alert">{pinsError}</p>{/if}
  {#if error}<p class="message error" role="alert">{error}</p>{/if}
  {#if portsError}
    <p class="message warning" role="alert">
      {ports
        ? "The design has an error, so the form shows its last ports."
        : "The design has an error, so the form shows only the ports in the file."}
      <span class="muted">{portsError}</span>
    </p>
  {/if}
  <div class="row head">
    <span class="name">Port of main</span>
    <span></span>
    <span>Pin</span>
    <span class="pad">Attributes</span>
  </div>
  {#each rows as port (port.name)}
    {#if port.bus}
      {@const shown = !folded.has(port.name)}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        class="row"
        onpointerdown={() => choose(port.name, port.name)}
        onfocusin={() => choose(port.name, port.name)}
        oncontextmenu={(e) => menuOf(e, port.name, port.name)}
      >
        <button
          class="fold"
          data-name={port.name}
          title="Right-click to rename"
          aria-expanded={shown}
          aria-label="{port.name}, {port.bits.length} bits"
          onclick={() => fold(port.name)}><i>▶</i><code>{port.name}{port.range}</code></button
        >
        {#if shown}
          <span></span><span></span><span></span><span class="notes"></span>
        {:else}
          {@const bus = busSummary(port, pins)}
          <span class="direction">{port.direction}</span>
          <span class="muted pad">{bus.place}</span>
          <span class="muted pad small">{bus.settings}</span>
          <span class="notes"
            >{#each bus.notes as n}<span class={n.level}>{n.text}</span>{" "}{/each}</span
          >
        {/if}
      </div>
      {#if shown}
        {#each port.bits as b (b.bit)}{@render bitRow(b, port.name, port.direction, true)}{/each}
      {/if}
    {:else}
      {@render bitRow(port.bits[0], port.name, port.direction, false)}
    {/if}
  {/each}

  {#if extra.length}
    <section>
      <h3>In the file, but not a port of main</h3>
      {#each extra as e (e.port)}
        <div class="row" data-row={e.port}>
          <code class="name">{e.port}</code>
          <span></span>
          <span class="muted pad">{e.pin ? `${pinLabel(pins, e.pin)} (${e.pin})` : ""}</span>
          <span></span>
          <button
            class="link"
            title="Remove the lines of {e.port} from this file"
            onclick={() => edit({ op: "set_pin", port: e.port }, `Removed ${e.port} from the file.`)}
            >Remove from the file</button
          >
        </div>
      {/each}
    </section>
  {/if}
  {#if file && pins?.settings.file_options?.length}
    <section class="startup">
      <details open={Object.keys(file.file_options ?? {}).length > 0}>
        <summary title="How the FPGA loads your design and starts. Few designs need to change these.">FPGA startup</summary>
        {#each pins.settings.file_options as o (o.name)}
          {@const now = file.file_options?.[o.name]}
          {@render choice(o.text, now ?? "", optionChoices(o, now), (v) => setFileOption(o, v), o.about)}
        {/each}
      </details>
    </section>
  {/if}
  {#if file?.other_lines.length}
    <section>
      <h3 title="These lines are visible to the build. Click one to edit it in the text.">Additional settings</h3>
      {#each file.other_lines as l}
        <button class="line" title="Show line {l.line} in the text" onclick={() => onShowLine(l.line)}
          ><span>{l.line}</span><code>{l.text}</code></button
        >
      {/each}
    </section>
  {/if}
</div>

{#if open}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="box"
    class:narrow={open.what === "attributes"}
    role="dialog"
    aria-label={open.what === "pin" ? `Choose a pin for ${open.port}` : `Attributes of ${open.port}`}
    tabindex="-1"
    bind:this={box}
    onkeydown={onBoxKey}
  >
    {#if open.what === "pin"}
      <div class="search">
        <input
          placeholder="Find: led, pmod 1, pin number…"
          aria-label="Find a pin"
          spellcheck="false"
          autocomplete="off"
          bind:value={search}
          onkeydown={onSearchKey}
        />
        {#if current?.pin}<button class="no-pin" title="Leave this port without a pin" onclick={() => pick(null)}>No pin</button>{/if}
      </div>
      <div class="list">
        {#each found as g (g.title)}
          <h4>{g.title}</h4>
          {#if g.note}<p class="group-note">{g.note}</p>{/if}
          {#if g.layout === "list"}
            {#each g.pins as p}
              <button
                class="entry"
                class:current={p.pin === current?.pin}
                title={pinTitle(infoOf.get(p.pin), p.pin, used.get(p.pin))}
                onclick={() => pick(p.pin)}
                ><span>{p.text}</span>{#if used.has(p.pin)}<em>used by {used.get(p.pin)}</em>{/if}<b
                  >{p.pin}</b
                ></button
              >
            {/each}
          {:else if g.grid?.length}
            <div class="connector" style:grid-template-columns="repeat({Math.max(...g.grid.map((r) => r.length))}, minmax(40px, 1fr))">
              {#each g.grid as cells, r}
                {#each cells as c, i}
                  <!-- Each in its place, so a short row or a gap leaves its room. -->
                  {#if c?.pin}
                    {@const pin = c.pin}
                    <button
                      class="cell"
                      class:current={pin === current?.pin}
                      class:used={used.has(pin)}
                      style:grid-area="{r + 1} / {i + 1}"
                      title={pinTitle(infoOf.get(pin), pin, used.get(pin))}
                      aria-label="{g.title}, pin {c.text}{used.has(pin) ? `, used by ${used.get(pin)}` : ''}"
                      onclick={() => pick(pin)}>pin {c.text}<small>{used.get(pin) ?? pin}</small></button
                    >
                  {:else if c}
                    <span class="cell wired" style:grid-area="{r + 1} / {i + 1}">{c.text}</span>
                  {/if}
                {/each}
              {/each}
            </div>
          {:else}
            <div class="flow">
              {#each g.pins as p}
                <button
                  class="cell"
                  class:current={p.pin === current?.pin}
                  class:used={used.has(p.pin)}
                  title={pinTitle(infoOf.get(p.pin), p.pin, used.get(p.pin))}
                  onclick={() => pick(p.pin)}
                  >{p.text}{#if p.text !== p.pin}<small>{p.pin}</small>{/if}</button
                >
              {/each}
            </div>
          {/if}
        {:else}
          <p class="nothing">{pins ? "No pin matches." : (pinsError ?? "Reading the board's pins…")}</p>
        {/each}
      </div>
    {:else if current}
      <div class="settings">
        <h4><code>{open.port}</code></h4>
        {#if offers("clock_mhz")}
          <label>
            <span>Clock</span>
            <span class="mhz"
              ><input
                aria-label="Clock speed in MHz"
                placeholder="Not a clock"
                inputmode="decimal"
                value={current.clock_mhz ?? ""}
                onchange={(e) => setClock(e.currentTarget.value)}
              /> MHz</span
            >
          </label>
          {#if clockError}<p class="error">Give a speed in MHz up to 1000, such as 12.</p>{/if}
        {/if}
        {#if offers("io_standard")}
          {@render choice("Voltage", current.io_standard ?? "", standards, (v) => set("set_io_standard", v))}
        {/if}
        {#if offers("pull")}
          {@render choice("Pull resistor", current.pull ?? "", pulls, (v) => set("set_pull", v))}
        {/if}
        {#if offers("drive_ma")}
          {@render choice("Drive strength", String(current.drive_ma ?? ""), drives, setDrive)}
        {/if}
        {#if current.io_standard === "LVDS"}
          <p>LVDS carries one signal on two pins. You choose one, and the FPGA tools use its partner.</p>
        {/if}
        {#each problems(current).filter((p) => p.level !== "info") as p}<p class={p.level}>{p.text}</p>{/each}
        {#if portOptions.length || rare.some(offers)}
          <details
            open={more || rare.some((s) => !!current[s]) || Object.keys(current.options ?? {}).length > 0}
            ontoggle={(e) => ((more = e.currentTarget.open), place())}
          >
            <summary>More settings</summary>
            {#each portOptions as o (o.name)}
              {@const now = current.options?.[o.name]}
              {@render choice(o.text, now ?? "", optionChoices(o, now), (v) => setOption(o.name, v), o.about)}
            {/each}
            {#if offers("global_clock")}
              {@render choice("Global clock line", current.global_clock ?? "", globals, (v) => set("set_global_clock", v))}
            {/if}
            {#if offers("bank_voltage")}
              {@render choice("Group supply", current.bank_voltage ?? "", supplies, (v) => set("set_bank_voltage", v))}
            {/if}
          </details>
        {/if}
        {#if current.unread?.length}
          <p>Also in the text, kept as written: <code>{current.unread.join(" ")}</code></p>
        {/if}
      </div>
    {/if}
  </div>
{/if}

<style>
  .page {
    height: 100%;
    overflow: auto;
    padding: 0 0 16px;
    box-sizing: border-box;
    background: var(--bg);
    color: var(--fg);
    font-size: 13px;
    container-type: inline-size;
    outline: none;
  }
  button,
  input,
  select {
    font: inherit;
    color: inherit;
  }
  button {
    cursor: pointer;
  }
  code {
    font-family: ui-monospace, Menlo, Consolas, monospace;
    font-size: 13px;
  }
  .muted {
    color: var(--muted);
  }
  .small {
    font-size: 12.5px;
  }
  .pad {
    padding-left: 9px;
  }
  .message {
    margin: 0;
    padding: 8px 14px;
    border-bottom: 1px solid var(--border);
    white-space: pre-line;
  }
  .message .muted {
    display: block;
    margin-top: 2px;
    font-size: 12px;
  }
  .row {
    display: grid;
    /* 8px a letter of the names, and what's around them. */
    --name: calc(var(--name-chars) * 8px + 26px);
    --pin: calc(var(--pin-chars) * 1ch + 52px);
    grid-template-columns: minmax(96px, var(--name)) 54px minmax(150px, var(--pin)) 160px minmax(0, 1fr);
    gap: 10px;
    align-items: center;
    min-height: 36px;
    padding: 3px 14px;
    box-sizing: border-box;
  }
  .row:not(.head):hover {
    background: var(--console-bg);
  }
  .row .name {
    padding-left: 18px;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .row.sub .name {
    padding-left: 36px;
  }
  .head {
    position: sticky;
    top: 0;
    z-index: 1;
    min-height: 32px;
    padding-top: 16px;
    padding-bottom: 8px;
    background: var(--bg);
    border-bottom: 1px solid var(--border);
    color: var(--muted);
    font-size: 12px;
  }
  .head + * {
    margin-top: 10px;
  }
  .direction {
    color: var(--muted);
    font-size: 12px;
  }
  .fold {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    padding: 0;
    border: 0;
    background: none;
    text-align: left;
  }
  .fold i {
    width: 14px;
    color: var(--muted);
    font-size: 11px;
    font-style: normal;
    text-align: center;
    transition: transform 0.12s;
  }
  .fold[aria-expanded="true"] i {
    transform: rotate(90deg);
  }
  .pick {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    height: 30px;
    padding: 0 9px;
    border: 1px solid var(--border);
    border-radius: 5px;
    background: var(--bg);
    text-align: left;
    overflow: hidden;
  }
  .pick span {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .pick b,
  .entry b {
    color: var(--muted);
    font: 12px ui-monospace, Menlo, Consolas, monospace;
  }
  .pick i {
    font-style: normal;
  }
  .pick:hover,
  .pick[aria-expanded="true"] {
    border-color: var(--accent);
    box-shadow: 0 0 0 1px var(--accent);
  }
  .pick.none {
    border-color: var(--error-mark);
    color: var(--error-mark);
  }
  .attributes {
    width: 100%;
    min-height: 30px;
    padding: 2px 8px;
    border: 1px solid transparent;
    border-radius: 5px;
    background: none;
    font-size: 12.5px;
    line-height: 1.2;
    text-align: left;
  }
  .attributes.set {
    border-color: var(--border);
    background: var(--tabs-bg);
  }
  .attributes:hover,
  .attributes[aria-expanded="true"] {
    border-color: var(--accent);
    background: var(--bg);
  }
  .attributes em {
    color: var(--muted);
  }
  /* Nothing set: the cell is empty until the row is pointed at. */
  .row:not(:hover) .attributes:not(:focus-visible, [aria-expanded="true"]) em {
    opacity: 0;
  }
  .attributes small {
    color: var(--muted);
  }
  .notes {
    color: var(--muted);
    font-size: 12.5px;
    line-height: 1.35;
  }
  .error {
    color: var(--error-mark);
  }
  .warning {
    color: var(--ansi-3);
  }
  section {
    margin-top: 20px;
    border-top: 1px solid var(--border);
  }
  section h3 {
    margin: 18px 14px 4px;
    color: var(--muted);
    font-size: 12.5px;
    font-weight: 600;
  }
  .link {
    justify-self: start;
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent);
    text-decoration: underline;
  }
  .line {
    display: flex;
    gap: 12px;
    width: 100%;
    padding: 4px 14px 4px 32px;
    border: 0;
    background: none;
    text-align: left;
  }
  .line span {
    min-width: 24px;
    color: var(--muted);
  }
  .line:hover {
    background: var(--console-bg);
  }
  /* The notes go under the pin in a narrow pane. */
  @container (max-width: 900px) {
    .row {
      grid-template-columns: minmax(96px, var(--name)) 48px minmax(150px, var(--pin)) minmax(110px, 160px);
    }
    .row .notes {
      grid-column: 3 / -1;
      padding-bottom: 3px;
    }
    .row .notes:not(:has(span)) {
      display: none;
    }
    .row .link {
      grid-column: 3 / -1;
    }
  }

  .box {
    position: fixed;
    z-index: 15;
    display: flex;
    flex-direction: column;
    width: 440px;
    max-width: calc(100vw - 16px);
    max-height: 440px;
    box-sizing: border-box;
    border: 1px solid var(--accent);
    border-radius: 8px;
    background: var(--bg);
    color: var(--fg);
    box-shadow: 0 8px 28px rgba(0, 0, 0, 0.27);
    font-size: 13px;
    outline: none;
  }
  .box.narrow {
    width: 360px;
    overflow: auto;
  }
  .search {
    display: flex;
    gap: 8px;
    padding: 9px;
    border-bottom: 1px solid var(--border);
  }
  .box input,
  .box select,
  .startup select {
    flex: 1;
    width: 100%;
    min-width: 0;
    height: 29px;
    padding: 0 8px;
    box-sizing: border-box;
    border: 1px solid var(--border);
    border-radius: 5px;
    background: var(--bg);
  }
  .box input:focus,
  .box select:focus,
  .startup select:focus {
    outline: 2px solid var(--accent);
    outline-offset: -1px;
  }
  .no-pin {
    border: 1px solid var(--border);
    border-radius: 5px;
    background: var(--bg);
    padding: 0 12px;
  }
  .list {
    overflow: auto;
    padding: 2px 0 8px;
  }
  .list h4 {
    margin: 9px 12px 3px;
    color: var(--muted);
    font-size: 12px;
    font-weight: 600;
  }
  .group-note {
    margin: 0 12px 4px;
    color: var(--ansi-3);
    font-size: 12px;
    line-height: 1.35;
  }
  .nothing {
    margin: 10px 12px 4px;
    color: var(--muted);
  }
  .entry {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 4px 12px;
    border: 0;
    background: none;
    text-align: left;
  }
  .entry span {
    flex: 1;
  }
  .entry em {
    color: var(--ansi-3);
    font-size: 12px;
    font-style: normal;
  }
  .entry b {
    min-width: 26px;
    text-align: right;
  }
  .entry.current {
    font-weight: 600;
    background: color-mix(in srgb, var(--accent) 10%, transparent);
  }
  .entry:hover,
  .entry:focus-visible,
  button.cell:hover,
  button.cell:focus-visible {
    background: color-mix(in srgb, var(--accent) 20%, transparent);
    outline: none;
  }
  .connector {
    display: grid;
    gap: 4px;
    margin: 2px 12px 4px;
    padding: 6px;
    border-radius: 6px;
    background: var(--tabs-bg);
    overflow-x: auto;
  }
  .flow {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(46px, 1fr));
    gap: 4px;
    margin: 2px 12px 4px;
  }
  .cell {
    min-height: 30px;
    padding: 2px;
    border: 1px solid var(--border);
    border-radius: 4px;
    background: var(--bg);
    font-size: 11.5px;
    line-height: 1.2;
    text-align: center;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .cell small {
    display: block;
    color: var(--muted);
    font-size: 10.5px;
  }
  .cell.wired {
    display: grid;
    place-items: center;
    border-style: dashed;
    background: none;
    color: var(--muted);
  }
  .cell.used {
    background: color-mix(in srgb, var(--warning-mark) 20%, var(--bg));
  }
  .cell.current,
  .cell.current small {
    background: var(--accent);
    color: #fff;
  }
  .settings {
    padding: 11px 12px;
  }
  .settings h4 {
    margin: 0 0 8px;
  }
  .settings label,
  .startup label {
    display: grid;
    grid-template-columns: 112px 1fr;
    gap: 8px;
    align-items: center;
    margin: 7px 0;
  }
  .settings p {
    margin: 8px 0 0;
    font-size: 12.5px;
    line-height: 1.4;
  }
  .settings p:not(.error, .warning) {
    color: var(--muted);
  }
  .startup details {
    max-width: 460px;
    margin: 14px 14px 0;
  }
  .startup label {
    grid-template-columns: 1fr 150px;
  }
  .settings summary,
  .startup summary {
    margin-top: 9px;
    color: var(--accent);
    cursor: pointer;
  }
  .mhz {
    display: flex;
    align-items: center;
    gap: 7px;
  }
</style>
