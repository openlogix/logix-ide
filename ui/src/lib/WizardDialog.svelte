<!--
  Tools > Wizards > <group> > <Wizard>: a form from the Wizard's
  parameters (Logix Engine's get_wizards), its results and the text it
  makes (run_wizard), run again as the values change. Logix Engine only
  returns text: this dialog copies it, or adds the module's file to the
  project. Laid out like Settings (PreferencesDialog.svelte).
  With Edit Wizard Code it starts from the values the code in a file was
  made with, and Replace puts the new code in its place.
-->
<script lang="ts">
  import {
    toUserError,
    type WizardCode,
    type WizardInfo,
    type WizardOutput,
    type WizardParameter,
  } from "./backend";

  let {
    wizard,
    boardName,
    onRun,
    onCopy,
    onAddFile,
    projectFiles,
    onOverwriteFile,
    fileWithModule,
    editing = null,
    onReplace,
    onClose,
  }: {
    wizard: WizardInfo;
    /** The board it's for, as the toolbar names it. */
    boardName: string;
    /** Runs the Wizard; rejects with the engine's message for a refused value. */
    onRun: (parameters: Record<string, unknown>) => Promise<WizardOutput>;
    onCopy: (text: string) => Promise<void>;
    /** Adds the file to the project; resolves with an error message, or null. */
    onAddFile: (name: string, text: string) => Promise<string | null>;
    /** The project's file names: Add is greyed out for one already there. */
    projectFiles: string[];
    /**
     * Replaces a file already in the project with the Wizard's code, after
     * asking; resolves with the status line to show.
     */
    onOverwriteFile: (name: string, text: string) => Promise<Status>;
    /**
     * The project file that already has a module of this name (other than
     * the one being added or edited), or null: a warning, since two
     * modules of one name don't build.
     */
    fileWithModule: (name: string) => string | null;
    /** Edit Wizard Code: the code it replaces, with the values it was made with. */
    editing?: WizardCode | null;
    /**
     * Replaces that code; resolves with the status line to show: what it
     * replaced (the file and lines), or why it didn't (`error` for a
     * problem, shown in red).
     */
    onReplace?: (text: string) => Promise<Status>;
    onClose: () => void;
  } = $props();

  /**
   * Each parameter's value, as its field holds it: the code's values when
   * editing (those the Wizard still has), its defaults for the rest.
   */
  // svelte-ignore state_referenced_locally
  let values = $state<Record<string, unknown>>(
    Object.fromEntries(
      wizard.parameters.map((p) => [
        p.id,
        editing && p.id in editing.parameters ? editing.parameters[p.id] : p.default,
      ]),
    ),
  );
  /** The code was made by another version of the Wizard: its values may not fit. */
  // svelte-ignore state_referenced_locally
  const otherVersion = editing !== null && editing.version !== wizard.version;

  let output = $state<WizardOutput | null>(null);
  let error = $state<string | null>(null);
  /**
   * The last answer that worked: while a value is refused, its code keeps
   * the code pane's size (hidden), so the dialog's layout doesn't move.
   */
  let shown = $state<WizardOutput | null>(null);
  /** The status line: what the last action did, red for a problem (cleared by the next change). */
  type Status = { text: string; error?: boolean };
  let status = $state<Status | null>(null);
  /** The Wizard's file is in the project already (names compared without case). */
  const fileExists = $derived(
    !!output?.file && projectFiles.some((f) => f.toLowerCase() === output!.file!.toLowerCase()),
  );

  /**
   * The Wizard's module, when it makes a file (named after its module), and
   * another project file with a module of that name.
   */
  const moduleName = $derived(output?.file?.replace(/\.[^.]*$/, "") ?? null);
  const moduleClash = $derived(
    moduleName && output?.file ? fileWithModuleExcept(moduleName, output.file) : null,
  );
  function fileWithModuleExcept(name: string, file: string): string | null {
    const found = fileWithModule(name);
    return found && found.toLowerCase() !== file.toLowerCase() ? found : null;
  }

  /**
   * Whether a field is in the form now (its shown_when). A hidden field
   * keeps its value, so it's back as it was when it shows again.
   */
  function isShown(p: WizardParameter): boolean {
    return Object.entries(p.shown_when ?? {}).every(([id, allowed]) =>
      allowed.includes(values[id] as string),
    );
  }

  /**
   * The values to send: numbers as numbers, an empty number and a hidden
   * field left out.
   */
  function parameters(): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const p of wizard.parameters) {
      if (!isShown(p)) continue;
      const v = values[p.id];
      if (p.type === "number") {
        if (v === "" || v === null || v === undefined) continue;
        out[p.id] = Number(v);
      } else {
        out[p.id] = v;
      }
    }
    return out;
  }

  // Runs the Wizard a moment after the last change, so typing a frequency
  // doesn't run it for every digit; an older answer never replaces a newer.
  let runs = 0;
  // A board or variant changed while open gives another onRun: run again.
  $effect(() => {
    const sent = parameters();
    const runWizard = onRun;
    const run = ++runs;
    status = null;
    const timer = setTimeout(() => {
      runWizard(sent).then(
        (o) => {
          if (run !== runs) return;
          output = o;
          shown = o;
          error = null;
        },
        (e) => {
          if (run !== runs) return;
          output = null;
          error = toUserError(e).message;
        },
      );
    }, 200);
    return () => clearTimeout(timer);
  });

  /**
   * A field's hover text, on its name and its box: the field's help and,
   * for a choice, the chosen option's ("label: help"), so every part of
   * the field says what it is.
   */
  function hoverText(p: WizardParameter): string | undefined {
    const c = p.choices?.find((c) => c.value === values[p.id]);
    const parts = [p.help, c?.help && `${c.label}: ${c.help}`].filter(Boolean);
    return parts.length ? parts.join("\n\n") : undefined;
  }

  function formatValue(v: unknown): string {
    return typeof v === "number" ? String(Number(v.toFixed(6))) : String(v);
  }

  async function copy(text: string, what: string) {
    await onCopy(text);
    status = { text: `${what} copied.` };
  }

  async function replace() {
    if (!output || !onReplace) return;
    status = await onReplace(output.text);
  }

  async function overwriteFile() {
    if (!output?.file) return;
    status = await onOverwriteFile(output.file, output.text);
  }

  async function addFile() {
    if (!output?.file) return;
    const problem = await onAddFile(output.file, output.text);
    status = problem
      ? { text: problem, error: true }
      : { text: `Added ${output.file} to the project.` };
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
    aria-label={wizard.name}
    tabindex="-1"
    onclick={(e) => e.stopPropagation()}
  >
    <header>
      <h2>{wizard.name}</h2>
      <button class="close" title="Close" onclick={onClose}>✕</button>
    </header>
    <p class="about">{wizard.description} For the {boardName}.</p>
    {#if editing}
      <p class="about editing">
        Editing the code at line {editing.first_line}. Replace puts the new code in its place.
      </p>
      {#if otherVersion}
        <p class="warning">
          This code was made by another version of the {wizard.name}: check the values before replacing it.
        </p>
      {/if}
      {#if editing.edited}
        <p class="warning">This code was changed by hand. Replace drops those changes.</p>
      {/if}
    {/if}
    {#if !wizard.available && wizard.reason}
      <p class="error" role="alert">{wizard.reason}</p>
    {/if}

    <div class="body">
      <div class="rows">
        {#each wizard.parameters.filter(isShown) as p (p.id)}
          {#if p.type === "boolean"}
            <span></span>
            <div class="control">
              <label class="check" title={hoverText(p)}>
                <input type="checkbox" bind:checked={values[p.id] as boolean} />
                {p.label}
              </label>
            </div>
          {:else}
            <label for="wizard-{p.id}" title={hoverText(p)}>{p.label}:</label>
            <div class="control">
              {#if p.type === "choice"}
                <select id="wizard-{p.id}" bind:value={values[p.id]} title={hoverText(p)}>
                  {#each p.choices ?? [] as c (c.value)}
                    <option value={c.value}>{c.label}</option>
                  {/each}
                </select>
              {:else if p.type === "number"}
                <input
                  id="wizard-{p.id}"
                  class="number"
                  type="number"
                  step="any"
                  min={p.min}
                  max={p.max}
                  bind:value={values[p.id]}
                  title={hoverText(p)}
                />
              {:else}
                <input
                  id="wizard-{p.id}"
                  class:net={p.type === "net"}
                  bind:value={values[p.id]}
                  spellcheck="false"
                  autocomplete="off"
                  title={hoverText(p)}
                />
              {/if}
              {#if p.unit}<span class="muted">{p.unit}</span>{/if}
            </div>
          {/if}
        {/each}
        {#if error}
          <!-- A refused value: its reason in the results' place, so the
               layout stays as it was. -->
          <span class="label">Results:</span>
          <div class="results error-text" role="alert">{error}</div>
        {:else if (output ?? shown)?.results.length}
          <!-- One line, aligned with the parameters; a result the Wizard
               emphasizes (such as a frequency other than the one asked
               for) stands out: its number and unit, not its label. -->
          <span class="label">Results:</span>
          <div class="results" aria-label="Results">
            {#each (output ?? shown)!.results as r, i (r.id)}{#if i > 0}{", "}{/if}<span class="result"
                >{r.label}: <span class="value" class:emphasize={r.emphasize}
                  ><strong>{formatValue(r.value)}</strong>{r.unit ? ` ${r.unit}` : ""}</span
                ></span
              >{/each}
          </div>
        {/if}
      </div>
      {#if moduleClash}
        <p class="warning">
          {moduleClash} already has a module named {moduleName}: change the name here, or the build fails with two of them.
        </p>
      {/if}
      {#each output?.warnings ?? [] as w, i (i)}
        <p class="warning">{w}</p>
      {/each}
      <!-- Empty while a value is refused, at the last code's size. -->
      <pre class="text" aria-label="Generated code">{#if output}{output.text}{:else if shown}<span
            class="hidden"
            aria-hidden="true">{shown.text}</span
          >{/if}</pre>
    </div>

    <footer>
      <span class="status" class:status-error={status?.error} role="status"
        >{status?.text ?? ""}</span
      >
      <button class="secondary" onclick={onClose}>Close</button>
      <button class="secondary" disabled={!output} onclick={() => output && copy(output.text, "Code")}
        >Copy</button
      >
      {#if output?.file && !editing}
        {#if fileExists}
          <button
            class="primary"
            title={`Replace ${output.file} in the project with this code. Edit > Undo brings the old back.`}
            onclick={overwriteFile}>Replace {output.file}</button
          >
        {:else}
          <button class="primary" onclick={addFile}>Add {output.file} to project</button>
        {/if}
      {/if}
      {#if editing}
        <button class="primary" disabled={!output} onclick={replace}>Replace</button>
      {/if}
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
    width: min(720px, 100%);
    max-height: 100%;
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
  .close {
    border: none;
    background: none;
    color: var(--muted);
    font-size: 15px;
    cursor: pointer;
  }
  .about {
    margin: 0 20px;
    font-size: 13px;
    color: var(--muted);
  }
  .body {
    min-height: 0;
    overflow: auto;
  }
  .rows {
    display: grid;
    grid-template-columns: max-content 1fr;
    align-items: center;
    gap: 10px 16px;
    /* Space between the description and the first field. */
    padding: 28px 20px 14px;
  }
  .rows > label {
    font-size: 13px;
  }
  .label,
  .results {
    font-size: 13px;
    /* Space between what you ask for and what you get. */
    margin-top: 28px;
  }
  .result strong {
    font-weight: 600;
  }
  .value.emphasize {
    color: var(--warning-mark);
  }
  .control {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 13px;
  }
  input,
  select {
    padding: 5px 8px;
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
  .number {
    width: 96px;
  }
  .net {
    width: 160px;
    font-family: ui-monospace, Menlo, Consolas, monospace;
  }
  .check {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .muted {
    color: var(--muted);
  }
  .about.editing {
    margin-top: 6px;
  }
  .error,
  .warning {
    margin: 0 20px 8px;
    font-size: 13px;
    color: var(--error-mark);
  }
  .warning {
    color: var(--warning-mark);
  }
  .error-text {
    color: var(--error-mark);
    /* A Wizard's message may have line breaks. */
    white-space: pre-line;
  }
  .hidden {
    visibility: hidden;
  }
  .text {
    margin: 0 20px;
    min-height: 8em;
    /* Its full height: the dialog's body is the one thing that scrolls. */
    overflow-x: auto;
    padding: 10px 12px;
    font-family: ui-monospace, Menlo, Consolas, monospace;
    font-size: 12px;
    border: 1px solid var(--border);
    border-radius: 4px;
    user-select: text;
  }
  footer {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 10px;
    padding: 12px 20px 18px;
  }
  .status {
    flex: 1;
    font-size: 13px;
    color: var(--muted);
  }
  .status-error {
    color: var(--error-mark);
  }
  /* Arduino-style buttons: outlined secondary, teal primary. */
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
  button:disabled {
    opacity: 0.6;
    cursor: default;
  }
</style>
