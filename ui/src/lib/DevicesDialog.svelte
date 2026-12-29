<!--
  Tools > Connected Devices: the USB devices connected, the likely FPGA
  boards first (Logix Engine's `rank`, `orderedDevices`), each a collapsible group (open when it
  may be a board), with the boards it may be as bullet lists in two
  collapsible groups: Matching boards (its most likely boards, open) and Other
  possible boards (weaker ones, closed). Board names select the board. A
  device that can't be opened yet (no driver) is listed with the others,
  with a note on which board it may be. On Windows, a device whose board
  needs a driver says which one it has, with Install Driver… (WinUSB) or
  Remove Driver…; on Linux, a board says whether it can be opened, with Add
  udev Rule… or, when Logix IDE added its rule, Remove udev Rule…; while one runs, the bottom shows a status line (green or
  red when it ends) and its log, collapsed by default (the user's requests,
  2026-11-14), above the Close button.
-->
<script lang="ts">
  import CloseButton from "./CloseButton.svelte";
  import HelpButton from "./HelpButton.svelte";
  import { backend, type Devices } from "./backend";
  import { SvelteSet } from "svelte/reactivity";
  import { arrowNav } from "./arrowNav";
  import { type Driver, type UnreachableDevice, type UsbDevice } from "./backend";
  import {
    usbValues,
    deviceBoardGroups,
    lockedTag,
    devicesReport,
    orderedDevices,
    unreachableNote,
    type DriverWork,
  } from "./devices";

  let {
    devices,
    error,
    busy,
    driverWork,
    board,
    boardName,
    onRefresh,
    onInstallDriver,
    onRemoveDriver,
    onPick,
    onClose,
  }: {
    /** The board selected in the toolbar, if any. */
    board: string | null;
    /** A board's name for people, from its id. */
    boardName: (id: string) => string;
    /** Null until the first scan finishes. */
    devices: Devices | null;
    /** Why scanning failed, if it did. */
    error: string | null;
    busy: boolean;
    /** A driver install or removal running or just ended, if any. */
    driverWork: DriverWork | null;
    onRefresh: () => void;
    /**
     * Install Driver… (Windows: WinUSB) or Add udev Rule… (Linux) for the
     * device's board, with Logix Engine's question (`driver.add`).
     */
    onInstallDriver: (id: string, driver: Driver) => void;
    /** Remove Driver… (Windows: Windows' own driver back) or Remove udev Rule… (Linux). */
    onRemoveDriver: (id: string, driver: Driver) => void;
    /** A board name was clicked: select that board. */
    onPick: (board: string) => void;
    onClose: () => void;
  } = $props();

  /**
   * The groups the user opened or closed, as "<device id>", "<device
   * id>:matches", "<device id>:others" or "<device id>:usb": each is the
   * opposite of its default.
   */
  const toggled = new SvelteSet<string>();
  function toggle(key: string) {
    if (toggled.has(key)) toggled.delete(key);
    else toggled.add(key);
  }
  /** Whether a group is open: its default, unless the user toggled it. */
  const isOpen = (key: string, byDefault: boolean) => byDefault !== toggled.has(key);

  /** The groups of a device: the boards are sorted by name among others. */
  function groupsOf(d: UsbDevice) {
    const { matches, others } = deviceBoardGroups(d);
    return {
      matches,
      others: [...others].sort((a, b) => boardName(a).localeCompare(boardName(b))),
    };
  }

  /** Whether the driver change's log is shown: collapsed by default. */
  let logOpen = $state(false);

  /** The log: kept scrolled to its last line. */
  let outputEl = $state<HTMLPreElement | null>(null);
  $effect(() => {
    void driverWork?.lines.length;
    void logOpen;
    if (outputEl) outputEl.scrollTop = outputEl.scrollHeight;
  });

  /** Copy: the whole dialog as text, for a problem report. */
  let copied = $state<string | null>(null);
  async function copy() {
    if (!devices) return;
    try {
      await backend.copyText(devicesReport(devices, board, boardName, driverWork));
      copied = "Copied.";
    } catch (e) {
      copied = `Couldn't copy: ${(e as { message?: string }).message ?? String(e)}`;
    }
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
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
    aria-label="Connected Devices"
    tabindex="-1"
    onclick={(e) => e.stopPropagation()}
  >
    <header>
      <h2>Connected Devices</h2>
      <span class="spacer"></span>
      <button title="Look for connected devices again" onclick={onRefresh} disabled={busy}
        >{busy ? "Scanning…" : "Refresh"}</button
      >
      <HelpButton screen="devices" />
      <CloseButton onclick={onClose} />
    </header>

    <div class="body">
      {#if error}
        <p class="error">{error}</p>
      {:else if !devices}
        <p class="muted">Scanning…</p>
      {:else}
        {@const listed = orderedDevices(devices)}
        <h3>USB devices</h3>
        {#if listed.length === 0}
          <p class="muted">
            None. Check that the board is plugged in and powered, and try
            another cable (some USB cables only charge and don't carry data).
          </p>
        {:else}
          <ul class="devices" use:arrowNav={{ items: "button" }}>
            {#each listed as item (item.device.id)}
              {#if item.kind === "usb"}
                {@render usbDevice(item.device)}
              {:else}
                {@render lockedDevice(item.device)}
              {/if}
            {/each}
          </ul>
        {/if}

        <p class="muted hint">
          Upload finds the board by its USB ids and name, and asks which one
          when several fit. If your board is listed but Upload can't find it,
          check that the board selected in the toolbar matches it.
        </p>
      {/if}
    </div>

    {#if driverWork}
      <section class="work" aria-live="polite">
        {#if driverWork.lines.length > 0}
          <button class="toggle log-toggle" aria-expanded={logOpen} onclick={() => (logOpen = !logOpen)}
            >{@render chevron(logOpen)}{logOpen ? "Hide log" : "Show log"}<span class="count">{driverWork.lines.length}</span></button
          >
          {#if logOpen}
            <pre class="work-output" bind:this={outputEl}>{driverWork.lines.join("\n")}</pre>
          {/if}
        {/if}
        <div
          class="work-status"
          class:ok={driverWork.result?.kind === "ok"}
          class:error={driverWork.result?.kind === "error"}
        >
          {#if !driverWork.result}<span class="spinner" aria-label="Busy"></span>{/if}
          <span>{driverWork.result?.text ?? driverWork.title}</span>
          {#if !driverWork.result && driverWork.step}<span class="step">{driverWork.step}</span>{/if}
        </div>
      </section>
    {/if}

    <footer class="actions">
      <span class="muted copy-note">{copied ?? ""}</span>
      <span class="spacer"></span>
      <button disabled={!devices} title="Copy this list as text, for a problem report" onclick={copy}>Copy</button>
      <button onclick={onClose}>Close</button>
    </footer>
  </div>
</div>

{#snippet usbDevice(d: UsbDevice)}
  {@const g = groupsOf(d)}
  {@const fits = g.matches.length + g.others.length > 0}
  {@const open = isOpen(d.id, fits)}
  <li class="device">
    <button class="toggle device-toggle" aria-expanded={open} onclick={() => toggle(d.id)}
      >{@render chevron(open)}<span class="name">{d.label}</span></button
    >
    {#if d.driver}
      {@render driverLine(d.id, d.driver)}
    {/if}
    {#if open}
      <div class="groups">
        {#if !fits}
          <p class="muted">Not a board Logix IDE knows.</p>
        {/if}
        <!-- Its USB values, first, a collapsible group closed by default,
             like the board groups (the user's requests, 2026-12-05): a table in the
             standard USB terms, the device's strings quoted, selectable. -->
        <button class="toggle" aria-expanded={isOpen(`${d.id}:usb`, false)} onclick={() => toggle(`${d.id}:usb`)}
          >{@render chevron(isOpen(`${d.id}:usb`, false))}USB values</button
        >
        {#if isOpen(`${d.id}:usb`, false)}
          <table class="usb-values" aria-label="USB values">
            <tbody>
              {#each usbValues(d) as [name, lines], i (i)}
                <tr><th scope="row">{name}</th><td>{#each lines as line, j (j)}<div>{line}</div>{/each}</td></tr>
              {/each}
            </tbody>
          </table>
        {/if}
        {#each [{ key: "matches", label: "Matching boards", list: g.matches, byDefault: true }, { key: "others", label: "Other possible boards", list: g.others, byDefault: false }] as group (group.key)}
          {#if group.list.length > 0}
            {@render boardGroup(d.id, group.key, group.label, group.list, group.byDefault)}
          {/if}
        {/each}
      </div>
    {/if}
  </li>
{/snippet}

<!-- A device that can't be opened yet: its names are unknown until it has
     its driver, so the note says which board it may be. -->
{#snippet lockedDevice(u: UnreachableDevice)}
  {@const ids = u.boards.map((b) => b.board)}
  {@const open = isOpen(u.id, true)}
  <li class="device">
    <button class="toggle device-toggle" aria-expanded={open} onclick={() => toggle(u.id)}
      >{@render chevron(open)}<span class="name">{u.label}</span>{" "}<span class="muted">· {lockedTag(u)}</span></button
    >
    {#if u.driver}
      {@render driverLine(u.id, u.driver)}
    {/if}
    {#if open}
      <div class="groups">
        <p class="note">{unreachableNote(u, board, boardName)}</p>
        {#if ids.length > 0}
          {@render boardGroup(u.id, "others", "Boards with these USB IDs", [...ids].sort((a, b) => boardName(a).localeCompare(boardName(b))), false)}
        {/if}
      </div>
    {/if}
  </li>
{/snippet}

{#snippet boardGroup(id: string, key: string, label: string, list: string[], byDefault: boolean)}
  {@const groupOpen = isOpen(`${id}:${key}`, byDefault)}
  <button class="toggle" aria-expanded={groupOpen} onclick={() => toggle(`${id}:${key}`)}
    >{@render chevron(groupOpen)}{label}<span class="count">{list.length}</span></button
  >
  {#if groupOpen}
    <ul class="boards">
      {#each list as b (b)}
        <li>
          <button class="board-pick" title="Select the {boardName(b)}" onclick={() => onPick(b)}
            >{boardName(b)}</button
          >{#if b === board}{" "}<span class="muted">(selected)</span>{/if}
        </li>
      {/each}
    </ul>
  {/if}
{/snippet}

<!-- Logix Engine's state text and, when they apply (its can_add,
     can_remove), its Add or Remove, labeled with its question's button
     ("Add udev Rule", "Install Driver"). -->
{#snippet driverLine(id: string, driver: Driver)}
  <div class="driver">
    <span class="muted">{driver.state}</span>
    {#if driver.canAdd && driver.add}
      <button disabled={busy} title="Explains it first, and asks before changing this computer" onclick={() => onInstallDriver(id, driver)}>{driver.add.confirm}…</button>
    {:else if driver.canRemove && driver.remove}
      <button disabled={busy} title="Explains it first, and asks before changing this computer" onclick={() => onRemoveDriver(id, driver)}>{driver.remove.confirm}…</button>
    {/if}
  </div>
{/snippet}

{#snippet chevron(open: boolean)}<svg
    class="chevron"
    class:open
    viewBox="0 0 12 12"
    width="12"
    height="12"
    aria-hidden="true"
    ><path
      d="M4 2.5 L8 6 L4 9.5"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
    /></svg
  >{/snippet}

<style>
  /* A collapsible group's heading: an arrow and its title. */
  .toggle {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    padding: 3px 0;
    border: none;
    background: none;
    color: inherit;
    font: inherit;
    font-size: 13px;
    text-align: left;
    cursor: pointer;
  }
  .usb-values {
    margin: 0 0 4px 18px;
    border-collapse: collapse;
    font-size: 13px;
  }
  .usb-values th,
  .usb-values td {
    padding: 0 0 1px;
    text-align: left;
    vertical-align: top;
  }
  .usb-values th {
    padding-right: 14px;
    font-weight: normal;
    color: var(--muted);
    white-space: nowrap;
  }
  .usb-values td {
    overflow-wrap: anywhere;
  }
  .device-toggle .name {
    font-weight: 600;
  }
  .chevron {
    flex: none;
    transition: transform 0.1s;
  }
  .chevron.open {
    transform: rotate(90deg);
  }
  .count {
    margin-left: 6px;
    color: var(--muted);
    font-size: 12px;
  }
  .groups {
    padding-left: 18px;
  }
  .groups p {
    margin: 2px 0;
  }
  ul.boards {
    margin: 0 0 4px;
    padding-left: 36px;
    list-style: disc;
  }
  ul.boards li {
    display: list-item;
    padding: 1px 0;
    border: none;
  }
  /* A board name that selects the board: a link, inline in the line. */
  .board-pick {
    padding: 0;
    border: none;
    background: none;
    color: var(--accent);
    font: inherit;
    text-decoration: underline;
    cursor: pointer;
  }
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
    width: min(620px, 100%);
    max-height: min(560px, 100%);
    background: var(--bg);
    color: var(--fg);
    border: 1px solid var(--border);
    border-radius: 8px;
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.3);
    overflow: hidden;
  }
  header {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 16px;
    border-bottom: 1px solid var(--border);
  }
  h2 {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
  }
  .spacer {
    flex: 1;
  }
  header button {
    padding: 3px 12px;
    font: inherit;
    font-size: 13px;
    border: 1px solid var(--border);
    border-radius: 4px;
    background: var(--bg);
    color: var(--fg);
    cursor: pointer;
  }
  header button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  /* Any part can be selected and copied, such as a serial number (the
     user's request, 2026-11-14). */
  .body {
    overflow: auto;
    padding: 4px 16px 14px;
    user-select: text;
  }
  h3 {
    margin: 14px 0 6px;
    font-size: 13px;
    font-weight: 600;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 6px 0;
    border-bottom: 1px solid var(--border);
    font-size: 13px;
  }
  .muted {
    color: var(--muted);
    font-size: 12px;
  }
  .hint {
    margin-top: 14px;
  }
  /* A device's driver (Windows): its state, then its button. */
  /* The driver's or rule's state, then its button on a line of its own,
     on every platform and for every device (the user's request,
     2026-11-17: as the long Windows text happened to wrap). */
  .driver {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
    padding-left: 18px;
  }
  .driver button {
    padding: 1px 10px;
    font: inherit;
    font-size: 12px;
    border: 1px solid var(--border);
    border-radius: 4px;
    background: var(--bg);
    color: var(--fg);
    cursor: pointer;
  }
  .driver button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .error {
    color: var(--error-mark);
  }
  .note {
    font-size: 13px;
  }
  /* A driver change: its log (collapsed by default), then its status line, just above Close. */
  .work {
    flex: none;
    padding: 6px 16px 10px;
    border-top: 1px solid var(--border);
  }
  .work-status {
    margin-top: 6px;
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    padding: 6px 10px;
    border-radius: 6px;
    background: var(--tabs-bg);
    font-size: 13px;
  }
  .work-status .step {
    opacity: 0.75;
    font-size: 12px;
  }
  /* How it ended: green, or red, as the status bar. */
  .work-status.ok {
    background: var(--status-ok-bg);
    color: var(--status-ok-fg);
  }
  .work-status.error {
    background: var(--banner-error-bg);
    color: var(--banner-error-fg);
  }
  .log-toggle {
    width: auto;
    color: var(--muted);
    font-size: 12px;
  }
  /* The bottom bar: Close. */
  .actions {
    display: flex;
    align-items: center;
    padding: 10px 16px;
    border-top: 1px solid var(--border);
  }
  .actions {
    gap: 8px;
  }
  .copy-note {
    font-size: 12px;
  }
  .actions button {
    padding: 4px 16px;
    font: inherit;
    font-size: 13px;
    border: 1px solid var(--border);
    border-radius: 4px;
    background: var(--bg);
    color: var(--fg);
    cursor: pointer;
  }
  .work-output {
    margin: 4px 0 0;
    max-height: 140px;
    overflow: auto;
    padding: 6px 8px;
    border: 1px solid var(--border);
    border-radius: 4px;
    font-family: ui-monospace, Menlo, Consolas, monospace;
    font-size: 11px;
    white-space: pre-wrap;
    user-select: text;
  }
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
</style>
