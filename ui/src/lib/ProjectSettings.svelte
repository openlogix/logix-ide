<!--
  Project > Project Settings…: the project's build settings, kept in its
  logix-ide.toml (`projectSettings.ts`, `build_settings.rs`). The clock check
  and each clock's target speed and margin, the build's options, and the
  Verilog macros. Logix Engine does the check and knows most clocks' speeds
  (its docs/tool-api.md, "Check the clocks"). Changes apply on OK.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import type { BuildSettings } from "./backend";
  import {
    clockRows,
    editedSettings,
    choicesWith,
    DEFAULT_INDENTATION,
    DEFAULT_LINE_LENGTH,
    marginChoices,
    mhzNumber,
    moved,
    rowProblem,
    settingsProblem,
    sortedMacros,
    withMargin,
    type LastClocks,
  } from "./projectSettings";

  let {
    settings,
    last,
    dspDefault,
    compressed,
    onSave,
    onClose,
  }: {
    settings: BuildSettings;
    /** The clocks of the project's last build; null before the first. */
    last: LastClocks | null;
    /** Whether builds use the FPGA's DSP blocks by default; null when it has none to use. */
    dspDefault: boolean | null;
    /** Whether builds compress the FPGA's files, so there's something to turn off. */
    compressed: boolean;
    onSave: (settings: BuildSettings) => void;
    onClose: () => void;
  } = $props();

  // The window edits copies: Cancel leaves the project as it was.
  const start = untrack(() => settings);
  let check = $state(start.checkClocks);
  let rows = $state(untrack(() => clockRows(start, last)));
  let dsp = $state(untrack(() => start.dsp ?? dspDefault));
  let warningsAsErrors = $state(start.warningsAsErrors);
  let verboseSynthesis = $state(start.verboseSynthesis);
  let verbosePnr = $state(start.verbosePnr);
  let disableCompression = $state(start.disableCompression);
  let indentation = $state(start.indentation ?? DEFAULT_INDENTATION);
  let lineLength = $state(start.lineLength ?? DEFAULT_LINE_LENGTH);
  const indentations = choicesWith([2, 4, 8], untrack(() => indentation));
  const lineLengths = choicesWith([80, 100, 120, 140, 160], untrack(() => lineLength));
  let macros = $state(start.macros.map((m) => ({ ...m })));
  let error = $state<string | null>(start.problem);
  let macroList = $state<HTMLElement | null>(null);
  let addButton = $state<HTMLButtonElement | null>(null);

  /** Puts the cursor in a macro's name or value, once it's drawn. */
  function focusMacro(i: number, field: "name" | "value") {
    setTimeout(
      () => macroList?.querySelectorAll<HTMLInputElement>(`input.macro-${field}`)[i]?.focus(),
      0,
    );
  }

  function addMacro() {
    macros.push({ name: "", value: "" });
    focusMacro(macros.length - 1, "name");
  }

  /** Enter in a macro's name goes to its value; in its value, the macro is done. */
  function onMacroKey(e: KeyboardEvent, i: number, field: "name" | "value") {
    if (e.key !== "Enter" || e.isComposing) return;
    // Or the button that gets the focus would take this Enter as a click.
    e.preventDefault();
    if (field === "name") focusMacro(i, "value");
    else addButton?.focus();
  }

  /** The macro being dragged: where it is now, and the order it started from. */
  let drag = $state<{ at: number; before: typeof macros } | null>(null);

  function dragStart(e: PointerEvent, i: number) {
    if (e.button !== 0) return;
    drag = { at: i, before: [...macros] };
    // The rows show the macros by place, so this handle stays where it is and
    // keeps getting the pointer while the macros move.
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  /** The dragged macro takes the place of the row the pointer is over, at once. */
  function dragMove(e: PointerEvent) {
    if (!drag || !macroList) return;
    const places = [...macroList.querySelectorAll<HTMLElement>(".macro")];
    const below = places.findIndex((row) => e.clientY < row.getBoundingClientRect().bottom);
    const to = below < 0 ? places.length - 1 : below;
    if (to === drag.at) return;
    macros = moved(macros, drag.at, to);
    drag.at = to;
    places[to].scrollIntoView({ block: "nearest" });
  }

  /** The arrow keys move the macro whose handle has the focus. */
  function onHandleKey(e: KeyboardEvent, i: number) {
    const to = i + (e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0);
    if (to === i) return;
    e.preventDefault();
    if (to < 0 || to >= macros.length) return;
    macros = moved(macros, i, to);
    macroList?.querySelectorAll<HTMLElement>("button.handle")[to]?.focus();
  }

  function ok() {
    error = settingsProblem(rows, macros);
    if (error) return;
    // Without DSP blocks to use there's no switch, and what's kept stays.
    const dspChoice = dspDefault === null ? start.dsp : dsp;
    const switches = { warningsAsErrors, verboseSynthesis, verbosePnr, disableCompression };
    onSave(editedSettings(check, rows, dspChoice, dspDefault, switches, { indentation, lineLength }, macros));
    onClose();
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      if (drag) {
        macros = drag.before;
        drag = null;
      } else onClose();
    }
    // Enter never closes the window: only a click on OK does.
  }
</script>

<svelte:window onkeydown={onKey} />

<!-- A click outside doesn't close the window: it would lose the changes. -->
<div class="overlay">
  <div
    class="dialog"
    role="dialog"
    aria-modal="true"
    aria-label="Project Settings"
    tabindex="-1"
  >
    <header>
      <h2>Project Settings</h2>
      <button class="close" title="Close" onclick={onClose}>✕</button>
    </header>

    <div class="body">
      <section>
        <h3>Clocks</h3>
        <label class="check">
          <input type="checkbox" bind:checked={check} />
          Check clock speeds
        </label>
        <p class="hint">
          The build fails when a clock can't run at its target speed with the margin added.
        </p>
        <!-- Without a build there's no telling which clocks the design has: the
             targets the project keeps stay as they are, out of sight. -->
        {#if last && rows.length > 0}
          {@const removable = rows.some((r) => !r.clock)}
          <table aria-label="Clocks">
            <thead>
              <tr>
                <th>Clock</th>
                <th>Target speed</th>
                <th>Margin</th>
                <th class="num">With margin</th>
                <th class="num">Last build</th>
                {#if removable}<th></th>{/if}
              </tr>
            </thead>
            <tbody>
              {#each rows as row, i (row.name)}
                {@const required = withMargin(row)}
                {@const problem = rowProblem(row)}
                {@const known = row.clock?.knownMhz ?? null}
                <!-- Red also with the check off, so people see what they'd miss. -->
                {@const tooSlow = problem === "Too slow"}
                {@const noSpeed = check && problem === "Speed required"}
                <tr>
                  <td class="name">{row.name}</td>
                  <td class="speed">
                    <input
                      class="mhz"
                      class:missing={noSpeed}
                      inputmode="decimal"
                      spellcheck="false"
                      autocomplete="off"
                      aria-label="Target speed of {row.name} in MHz"
                      placeholder={known !== null ? mhzNumber(known) : noSpeed ? "Required" : ""}
                      bind:value={row.mhz}
                    /> MHz
                  </td>
                  <td>
                    {#if required !== null}
                      <select aria-label="Margin of {row.name}" bind:value={row.margin}>
                        {#each marginChoices(row.margin) as m (m)}
                          <option value={m}>{m}%</option>
                        {/each}
                      </select>
                    {/if}
                  </td>
                  <td class="num">{required === null ? "" : `${required.toFixed(1)} MHz`}</td>
                  {#if row.clock}
                    <td
                      class="num"
                      class:bad={tooSlow}
                      title={tooSlow ? "Slower than the target speed with the margin" : undefined}
                      >{row.clock.maxMhz.toFixed(1)} MHz</td
                    >
                  {:else}
                    <td class="num {check ? 'bad' : 'muted'}">Not in the design</td>
                  {/if}
                  {#if removable}
                    <td class="remove">
                      {#if !row.clock}
                        <button
                          class="link"
                          aria-label="Remove {row.name}"
                          onclick={() => rows.splice(i, 1)}>Remove</button
                        >
                      {/if}
                    </td>
                  {/if}
                </tr>
              {/each}
            </tbody>
          </table>
        {/if}
        {#if !last}
          <p class="hint">Build the project to see its clocks.</p>
        {:else if last.clocks.length === 0}
          <p class="hint">The design's last build has no clock to report.</p>
        {/if}
      </section>

      <section>
        <h3>Build</h3>
        <label class="check">
          <input type="checkbox" bind:checked={warningsAsErrors} />
          Treat warnings as errors
        </label>
        <p class="hint">The build fails when the design has a warning.</p>
        {#if dspDefault !== null}
          <label class="check">
            <input type="checkbox" bind:checked={dsp} />
            Use DSP blocks for multiplication
          </label>
          <p class="hint">
            DSP blocks are the FPGA's built-in multipliers. Without them, multiplications use logic
            cells.
          </p>
        {/if}
        <label class="check">
          <input type="checkbox" bind:checked={verboseSynthesis} />
          Verbose synthesis
        </label>
        <p class="hint">
          Shows everything the synthesis tool prints. The project is built each time, even with no
          changes.
        </p>
        <label class="check">
          <input type="checkbox" bind:checked={verbosePnr} />
          Verbose place and route
        </label>
        <p class="hint">
          Shows everything the place and route tool prints. The project is built each time, even
          with no changes.
        </p>
        {#if compressed}
          <label class="check">
            <input type="checkbox" bind:checked={disableCompression} />
            Disable compression
          </label>
          <p class="hint">
            Only for a board that doesn't start after an upload. Uploads take longer. If it helps,
            please report it to Open Logix (Help &gt; Report a Problem).
          </p>
        {/if}
      </section>

      <section>
        <h3>Auto Format</h3>
        <div class="style">
          <label>
            Indentation
            <select bind:value={indentation}>
              {#each indentations as n (n)}<option value={n}>{n} {n === 1 ? "space" : "spaces"}</option>{/each}
            </select>
          </label>
          <label>
            Line length
            <select bind:value={lineLength}>
              {#each lineLengths as n (n)}<option value={n}>{n} characters</option>{/each}
            </select>
          </label>
        </div>
        <p class="hint">
          The editor indents by the same number of spaces, and shows the line length as a thin
          vertical line. Auto Format wraps longer lines where it can.
        </p>
      </section>

      <section>
        <h3>Macros</h3>
        <p class="hint">
          Defined in every Verilog file, as with `define: in builds, tests, simulations and diagrams.
        </p>
        <div class="macros" bind:this={macroList}>
          {#each macros as m, i (i)}
            <div class="macro" class:dragged={drag?.at === i}>
              {#if macros.length > 1}
                <button
                  class="handle"
                  title="Drag to change the order"
                  aria-label="Move macro {m.name}"
                  onpointerdown={(e) => dragStart(e, i)}
                  onpointermove={dragMove}
                  onpointerup={() => (drag = null)}
                  onlostpointercapture={() => (drag = null)}
                  onkeydown={(e) => onHandleKey(e, i)}
                  ><svg viewBox="0 0 10 16" width="10" height="16" aria-hidden="true"
                    ><g fill="currentColor"
                      ><circle cx="3" cy="3" r="1.3" /><circle cx="7" cy="3" r="1.3" /><circle
                        cx="3"
                        cy="8"
                        r="1.3"
                      /><circle cx="7" cy="8" r="1.3" /><circle cx="3" cy="13" r="1.3" /><circle
                        cx="7"
                        cy="13"
                        r="1.3"
                      /></g
                    ></svg
                  ></button
                >
              {/if}
              <input
                class="macro-name"
                placeholder="MACRO_NAME"
                spellcheck="false"
                autocomplete="off"
                autocapitalize="off"
                aria-label="Macro name"
                bind:value={m.name}
                onkeydown={(e) => onMacroKey(e, i, "name")}
              />
              <span class="equals">=</span>
              <input
                class="macro-value"
                placeholder="Value (may be empty)"
                spellcheck="false"
                autocomplete="off"
                autocapitalize="off"
                aria-label="Macro value"
                bind:value={m.value}
                onkeydown={(e) => onMacroKey(e, i, "value")}
              />
              <button class="link" aria-label="Remove macro {m.name}" onclick={() => macros.splice(i, 1)}
                >Remove</button
              >
            </div>
          {/each}
          <button class="link add" bind:this={addButton} onclick={addMacro}>+ Add a macro</button>
          {#if macros.length > 1}
            <button class="link sort" onclick={() => (macros = sortedMacros(macros))}>Sort by name</button>
          {/if}
        </div>
      </section>
    </div>

    {#if error}
      <p class="error" role="alert">{error}</p>
    {/if}

    <footer>
      <button class="secondary" onclick={onClose}>Cancel</button>
      <button class="primary" onclick={ok}>OK</button>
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
    width: min(820px, 100%);
    max-height: min(680px, 100%);
    background: var(--bg);
    color: var(--fg);
    border: 1px solid var(--border);
    border-radius: 8px;
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.3);
  }
  header {
    display: flex;
    align-items: center;
    padding: 14px 20px 6px;
  }
  h2 {
    flex: 1;
    margin: 0;
    font-size: 16px;
    font-weight: 600;
  }
  h3 {
    margin: 0 0 8px;
    font-size: 13px;
    font-weight: 600;
  }
  .close {
    border: none;
    background: none;
    color: var(--muted);
    font-size: 15px;
    cursor: pointer;
  }
  .body {
    overflow: auto;
    padding: 8px 20px;
    font-size: 13px;
  }
  section {
    padding-bottom: 16px;
  }
  section + section {
    padding-top: 14px;
    border-top: 1px solid var(--border);
  }
  .check {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .style {
    display: flex;
    gap: 24px;
  }
  .style label {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  /* Each explanation reads as its own checkbox's: under its text, and
     farther from the next one. */
  .check + .hint {
    margin: 2px 0 12px 22px;
  }
  .hint {
    margin: 6px 0;
    color: var(--muted);
    font-size: 12px;
  }
  table {
    width: 100%;
    margin-top: 10px;
    border-collapse: collapse;
    font-size: 13px;
  }
  th,
  td {
    padding: 5px 8px;
    border-bottom: 1px solid var(--border);
    text-align: left;
    white-space: nowrap;
  }
  tbody tr:last-child td {
    border-bottom: none;
  }
  th {
    background: var(--group-bg);
    color: var(--group-fg);
    font-weight: 600;
  }
  .num {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .name {
    max-width: 180px;
    overflow: hidden;
    text-overflow: ellipsis;
    font-family: ui-monospace, Menlo, Consolas, monospace;
    font-size: 12px;
    font-weight: 600;
  }
  .muted {
    color: var(--muted);
  }
  .bad {
    color: var(--error-mark);
  }
  input:not([type="checkbox"]),
  select {
    padding: 4px 8px;
    font: inherit;
    font-size: 13px;
    border: 1px solid var(--border);
    border-radius: 4px;
    background: var(--bg);
    color: var(--fg);
  }
  input:focus,
  select:focus {
    outline: 2px solid var(--accent);
    outline-offset: -1px;
  }
  .mhz {
    width: 80px;
    text-align: right;
  }
  input.missing {
    border-color: var(--error-mark);
  }
  input.missing::placeholder {
    color: var(--error-mark);
    opacity: 1;
  }
  .macro {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 6px;
  }
  .macro.dragged {
    border-radius: 4px;
    background: var(--group-bg);
  }
  button.handle {
    display: flex;
    padding: 4px 2px;
    border: none;
    background: none;
    color: var(--muted);
    cursor: grab;
    /* A finger or pen drags it too, in place of scrolling. */
    touch-action: none;
  }
  .dragged button.handle {
    cursor: grabbing;
  }
  .macro input {
    font-family: ui-monospace, Menlo, Consolas, monospace;
    font-size: 12px;
  }
  .macro-name {
    width: 200px;
  }
  .macro-value {
    flex: 1;
    min-width: 0;
    margin-right: 16px;
  }
  .equals {
    color: var(--muted);
  }
  .macro button.link {
    margin-left: 8px;
  }
  button.add {
    margin-top: 8px;
  }
  button.sort {
    margin-left: 20px;
  }
  button.link {
    padding: 0;
    border: none;
    background: none;
    font: inherit;
    font-size: 13px;
    color: var(--accent);
    cursor: pointer;
  }
  button.link:hover {
    text-decoration: underline;
  }
  .remove {
    text-align: right;
  }
  .error {
    margin: 0 20px;
    font-size: 13px;
    color: var(--error-mark);
  }
  footer {
    display: flex;
    justify-content: flex-end;
    gap: 10px;
    padding: 12px 20px 18px;
    border-top: 1px solid var(--border);
  }
  button.secondary,
  button.primary {
    min-width: 84px;
    padding: 6px 16px;
    font: inherit;
    font-size: 13px;
    font-weight: 600;
    letter-spacing: 0.02em;
    border-radius: 4px;
    cursor: pointer;
  }
  button.secondary {
    border: 1px solid var(--accent);
    background: transparent;
    color: var(--accent);
  }
  button.primary {
    border: 1px solid var(--accent);
    background: var(--accent);
    color: #ffffff;
  }
</style>
