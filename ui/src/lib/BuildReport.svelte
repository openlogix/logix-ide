<!--
  Project > Board Utilization…: the last build's resources and clocks, as Logix
  Engine's `build` gives them (its recipe "Show problems in the editor",
  docs/tool-api.md). Each resource by the toolchain's own name, which
  people search for and quote, with the engine's short description; the
  used ones by default, since most are unused, especially on Xilinx FPGAs.
-->
<script lang="ts">
  import CloseButton from "./CloseButton.svelte";
  import HelpButton from "./HelpButton.svelte";
  import { backend, type BuildReport } from "./backend";
  import {
    clockCheckText,
    isTooSlow,
    mhzText,
    percentText,
    reportRows,
    reportText,
    resultText,
    unusedCount,
  } from "./buildReport";

  let {
    report,
    title,
    onClockTargets,
    onClose,
  }: {
    report: BuildReport;
    /** What was built, e.g. "blinky · iCESugar v1.5 · 10:42". */
    title: string;
    /** Opens Project Settings, where the clocks' targets are. */
    onClockTargets: () => void;
    onClose: () => void;
  } = $props();

  let filter = $state("");
  /** Show also unused resources too: off each time the window opens. */
  let showUnused = $state(false);
  let copied = $state(false);
  let error = $state<string | null>(null);

  const rows = $derived(reportRows(report, showUnused, filter));
  const unused = $derived(unusedCount(report));
  const checked = $derived(report.clockCheck === "passed" || report.clockCheck === "failed");

  async function copy() {
    try {
      await backend.copyText(reportText(`Board Utilization: ${title}`, rows, report));
      copied = true;
    } catch (e) {
      error = (e as { message?: string }).message ?? String(e);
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
    aria-label="Board Utilization"
    tabindex="-1"
    onclick={(e) => e.stopPropagation()}
  >
    <header>
      <h2>Board Utilization</h2>
      <span class="muted title">{title}</span>
      <span class="spacer"></span>
      <HelpButton screen="board-utilization" />
      <CloseButton onclick={onClose} />
    </header>
    <div class="tools">
      <label>
        <input type="checkbox" bind:checked={showUnused} />
        Show also unused resources ({unused})
      </label>
      <span class="spacer"></span>
      <input
        class="filter"
        type="search"
        placeholder="Filter"
        aria-label="Filter resources"
        bind:value={filter}
      />
    </div>
    <div class="body">
      <table class="resources" aria-label="Resources">
        <thead>
          <tr>
            <th>Resource</th>
            <th class="num">Used</th>
            <th class="num">Available</th>
            <th class="num">%</th>
            <th>Description</th>
          </tr>
        </thead>
        <tbody>
          {#each rows as r (r.name)}
            <tr>
              <td class="name">{r.name}</td>
              <td class="num">{r.used === 0 ? "" : r.used.toLocaleString()}</td>
              <td class="num">{r.available.toLocaleString()}</td>
              <td class="num" class:invalid={r.percent === null}
                title={r.percent === null ? "The tools reported numbers that don't fit" : undefined}
                >{percentText(r)}</td
              >
              <td class="description">{r.description ?? ""}</td>
            </tr>
          {:else}
            <tr><td colspan="5" class="muted">No resources match.</td></tr>
          {/each}
        </tbody>
      </table>
      {#if report.clocks.length > 0}
        <p class="clock-check">
          <span>{clockCheckText(report)}</span>
          <button class="link" title="Open Project Settings, where each clock's target speed is set" onclick={onClockTargets}>Set clock targets</button>
        </p>
        <table class="clocks" aria-label="Clocks">
          <thead>
            <tr>
              <th>Clock</th>
              <th class="num">Target speed</th>
              <th class="num">Margin</th>
              <th class="num">With margin</th>
              <th class="num">Max speed</th>
              {#if checked}<th>Result</th>{/if}
            </tr>
          </thead>
          <tbody>
            {#each report.clocks as c (c.net)}
              <tr>
                <td class="name">{c.name}</td>
                <td class="num">{c.targetMhz === null ? "" : mhzText(c.targetMhz)}</td>
                <td class="num">{c.targetMhz === null ? "" : `${c.marginPercent}%`}</td>
                <td class="num">{c.requiredMhz === null ? "" : mhzText(c.requiredMhz)}</td>
                <td
                  class="num"
                  class:bad={isTooSlow(c)}
                  title={isTooSlow(c) ? "Slower than the target speed with the margin" : undefined}
                  >{mhzText(c.maxMhz)}</td
                >
                {#if checked}<td class:bad={c.result !== "ok"}>{resultText(c)}</td>{/if}
              </tr>
            {/each}
            {#if checked}
              {#each report.unusedClocks as name (name)}
                <tr>
                  <td class="name">{name}</td>
                  <td colspan="4"></td>
                  <td class="bad">Not in the design</td>
                </tr>
              {/each}
            {/if}
          </tbody>
        </table>
      {/if}
    </div>
    <footer>
      <span class="muted">{error ?? (copied ? "Copied." : "")}</span>
      <span class="spacer"></span>
      <button class="primary" title="Copy this report as text" onclick={copy}>Copy</button>
      <button onclick={onClose}>Close</button>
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
    max-height: min(640px, 100%);
    background: var(--bg);
    color: var(--fg);
    border: 1px solid var(--border);
    border-radius: 8px;
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.3);
    overflow: hidden;
  }
  header,
  footer,
  .tools {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 16px;
  }
  header {
    border-bottom: 1px solid var(--border);
  }
  .tools {
    padding-bottom: 4px;
    font-size: 13px;
  }
  footer {
    border-top: 1px solid var(--border);
  }
  h2 {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
  }
  .title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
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
  .primary {
    background: var(--accent, #00796b);
    border-color: var(--accent, #00796b);
    color: #fff;
  }
  .filter {
    width: 180px;
    padding: 3px 8px;
    font: inherit;
    font-size: 13px;
    border: 1px solid var(--border);
    border-radius: 4px;
    background: var(--bg);
    color: var(--fg);
  }
  .body {
    overflow: auto;
    padding: 4px 16px 12px;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
    user-select: text;
  }
  .clock-check {
    display: flex;
    gap: 16px;
    margin: 16px 0 8px;
    font-size: 13px;
  }
  button.link {
    padding: 0;
    border: none;
    background: none;
    color: var(--accent);
  }
  button.link:hover {
    text-decoration: underline;
  }
  .bad {
    color: var(--error-mark);
  }
  /* The resource and its numbers as wide as their contents, side by side
     so they're easy to match (the user's request, 2026-11-16); the
     description takes the rest. */
  .resources td:not(.description),
  .resources th:not(:last-child) {
    width: 1%;
    padding-right: 16px;
  }
  th,
  td {
    padding: 4px 8px;
    border-bottom: 1px solid var(--border);
    text-align: left;
    vertical-align: top;
  }
  th {
    position: sticky;
    top: 0;
    background: var(--group-bg);
    color: var(--group-fg);
    font-weight: 600;
  }
  .num {
    text-align: right;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .name {
    font-family: ui-monospace, Menlo, Consolas, monospace;
    font-size: 12px;
    white-space: nowrap;
  }
  .name {
    font-weight: 600;
  }
  .invalid {
    color: var(--muted);
    font-style: italic;
  }
  .muted {
    color: var(--muted);
    font-size: 12px;
  }
</style>
