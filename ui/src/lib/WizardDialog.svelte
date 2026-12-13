<!--
  Tools > Wizards > <group> > <Wizard>: a form from the Wizard's
  parameters (Logix Engine's get_wizards), its results and the text it
  makes (run_wizard), run again as the values change. Logix Engine only
  returns text: this dialog copies it, or adds the module's file to the
  project. Laid out like Settings (PreferencesDialog.svelte).
-->
<script lang="ts">
  import { toUserError, type WizardInfo, type WizardOutput, type WizardParameter } from "./backend";

  let {
    wizard,
    boardName,
    onRun,
    onCopy,
    onAddFile,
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
    onClose: () => void;
  } = $props();

  /** Each parameter's value, as its field holds it. */
  // svelte-ignore state_referenced_locally
  let values = $state<Record<string, unknown>>(
    Object.fromEntries(wizard.parameters.map((p) => [p.id, p.default])),
  );

  let output = $state<WizardOutput | null>(null);
  let error = $state<string | null>(null);
  /** What the last button did, e.g. "Copied." (cleared by the next change). */
  let status = $state<string | null>(null);

  /** The values to send: numbers as numbers, an empty number left out. */
  function parameters(): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const p of wizard.parameters) {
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
  $effect(() => {
    const sent = parameters();
    const run = ++runs;
    status = null;
    const timer = setTimeout(() => {
      onRun(sent).then(
        (o) => {
          if (run !== runs) return;
          output = o;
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

  function choiceHelp(p: WizardParameter): string | undefined {
    return p.choices?.find((c) => c.value === values[p.id])?.help;
  }

  function formatValue(v: unknown): string {
    return typeof v === "number" ? String(Number(v.toFixed(6))) : String(v);
  }

  async function copy(text: string, what: string) {
    await onCopy(text);
    status = `${what} copied.`;
  }

  async function addFile() {
    if (!output?.file) return;
    const problem = await onAddFile(output.file, output.text);
    status = problem ?? `Added ${output.file} to the project.`;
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
    {#if !wizard.available && wizard.reason}
      <p class="error" role="alert">{wizard.reason}</p>
    {/if}

    <div class="body">
      <div class="rows">
        {#each wizard.parameters as p (p.id)}
          {#if p.type === "boolean"}
            <span></span>
            <div class="control">
              <label class="check" title={p.help}>
                <input type="checkbox" bind:checked={values[p.id] as boolean} />
                {p.label}
              </label>
            </div>
          {:else}
            <label for="wizard-{p.id}" title={p.help}>{p.label}:</label>
            <div class="control">
              {#if p.type === "choice"}
                <select id="wizard-{p.id}" bind:value={values[p.id]} title={choiceHelp(p)}>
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
                />
              {:else}
                <input
                  id="wizard-{p.id}"
                  class:net={p.type === "net"}
                  bind:value={values[p.id]}
                  spellcheck="false"
                  autocomplete="off"
                />
              {/if}
              {#if p.unit}<span class="muted">{p.unit}</span>{/if}
            </div>
            {#if p.type === "choice" && choiceHelp(p)}
              <span></span>
              <div class="hint">{choiceHelp(p)}</div>
            {/if}
          {/if}
        {/each}
      </div>

      {#if output && output.results.length > 0}
        <!-- One line; a result the Wizard emphasizes (such as a frequency
             other than the one asked for) stands out. -->
        <p class="results" aria-label="Results">
          {#each output.results as r, i (r.id)}
            {#if i > 0}<span class="sep" aria-hidden="true">·</span>{/if}
            <span class="result" class:emphasize={r.emphasize}
              >{r.label}: <span class="value">{formatValue(r.value)}{r.unit ? ` ${r.unit}` : ""}</span></span
            >
          {/each}
        </p>
      {/if}
      {#if error}
        <p class="error" role="alert">{error}</p>
      {/if}
      {#each output?.warnings ?? [] as w, i (i)}
        <p class="warning">{w}</p>
      {/each}
      {#if output}
        <pre class="text" aria-label="Generated code">{output.text}</pre>
      {/if}
    </div>

    <footer>
      <span class="status" role="status">{status ?? ""}</span>
      <button class="secondary" onclick={onClose}>Close</button>
      <button class="secondary" disabled={!output} onclick={() => output && copy(output.text, "Code")}
        >Copy</button
      >
      {#if output?.file}
        <button class="secondary" onclick={addFile}>Add {output.file} to project</button>
      {/if}
      {#if output?.instantiation}
        <button class="primary" onclick={() => output?.instantiation && copy(output.instantiation, "Instantiation")}
          >Copy instantiation</button
        >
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
    padding: 14px 20px;
  }
  .rows > label {
    font-size: 13px;
  }
  .results {
    margin: 0;
    padding: 0 20px 14px;
    font-size: 13px;
  }
  .sep {
    margin: 0 8px;
    color: var(--muted);
  }
  .result.emphasize {
    color: var(--warning-mark);
    font-weight: 600;
  }
  .value {
    font-size: 13px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .control {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 13px;
  }
  .hint {
    margin-top: -6px;
    font-size: 12px;
    color: var(--muted);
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
  .error,
  .warning {
    margin: 0 20px 8px;
    font-size: 13px;
    color: var(--error-mark);
  }
  .warning {
    color: var(--warning-mark);
  }
  .text {
    margin: 0 20px;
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
