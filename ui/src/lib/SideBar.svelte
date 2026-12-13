<!--
  The side bar (Milestone 8, as Arduino IDE 2.x has): an icon strip on the
  window's left, so features aren't buried in the menus. A panel icon opens
  its panel beside the strip, a second click closes it, and the panel's right
  edge can be dragged to resize it (its width is remembered). The window
  icons (Debugger, Waveforms, Diagram) open no panel: they bring the
  project's window of that kind forward, or make it (App.svelte's
  `openWindow`). Wizards and Search are faded placeholders until they're
  built. Every action here is also in the menus.
-->
<script lang="ts">
  import Icon, { type IconName } from "./Icon.svelte";
  import { arrowNav } from "./arrowNav";
  import { aiHintLines, resourceRows } from "./explorer";
  import type { ExampleEntry } from "./examples";
  import type { Board, WindowKind } from "./backend";

  export type PanelName = "examples" | "boards" | "tests" | "wizards" | "search";

  let {
    board,
    variantLabel,
    examples,
    examplesNote,
    testbenches,
    hasProject,
    canRun,
    onOpenExample,
    onAllExamples,
    onOpenExplorer,
    onRunTest,
    onSimulate,
    onWindow,
  }: {
    /** The selected board (the project's, or the start screen's), if any. */
    board: Board | null;
    /** The selected variant's summary, empty without one. */
    variantLabel: string;
    /** The selected board's examples, Bare Minimum first. */
    examples: ExampleEntry[];
    /** Shown instead of the examples while they can't be listed (loading). */
    examplesNote: string | null;
    /** The project's testbenches. */
    testbenches: string[];
    hasProject: boolean;
    /** Whether a task can start now (Run and Simulate). */
    canRun: boolean;
    onOpenExample: (ex: ExampleEntry) => void;
    onAllExamples: () => void;
    onOpenExplorer: () => void;
    onRunTest: (testbench: string) => void;
    onSimulate: (testbench: string) => void;
    onWindow: (kind: WindowKind) => void;
  } = $props();

  const PANEL_KEY = "logix-ide.sideBar.panel";
  const WIDTH_KEY = "logix-ide.sideBar.width";
  const MIN_WIDTH = 180;
  const MAX_WIDTH = 600;

  function savedPanel(): PanelName | null {
    try {
      const v = localStorage.getItem(PANEL_KEY);
      return v === "examples" || v === "boards" || v === "tests" || v === "wizards" || v === "search"
        ? v
        : null;
    } catch {
      return null;
    }
  }
  function savedWidth(): number {
    try {
      const v = Number(localStorage.getItem(WIDTH_KEY));
      return v >= MIN_WIDTH && v <= MAX_WIDTH ? v : 260;
    } catch {
      return 260;
    }
  }

  let panel = $state<PanelName | null>(savedPanel());
  let width = $state(savedWidth());
  let dragging = $state(false);

  $effect(() => {
    try {
      if (panel) localStorage.setItem(PANEL_KEY, panel);
      else localStorage.removeItem(PANEL_KEY);
    } catch {
      // No storage: the panel just isn't remembered.
    }
  });

  function toggle(name: PanelName) {
    panel = panel === name ? null : name;
  }

  function startDrag(e: PointerEvent) {
    const startX = e.clientX;
    const startWidth = width;
    dragging = true;
    const move = (ev: PointerEvent) => {
      width = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, startWidth + ev.clientX - startX));
    };
    const up = () => {
      dragging = false;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      try {
        localStorage.setItem(WIDTH_KEY, String(width));
      } catch {
        // Not remembered.
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  type PanelItem = { kind: "panel"; name: PanelName; icon: IconName; title: string; soon?: boolean };
  type WindowItem = { kind: "window"; name: WindowKind; icon: IconName; title: string };

  const top: PanelItem[] = [
    { kind: "panel", name: "examples", icon: "example", title: "Examples: the selected board's examples" },
    { kind: "panel", name: "boards", icon: "board", title: "Boards: the selected board's facts, and the Board Explorer" },
    { kind: "panel", name: "tests", icon: "test", title: "Tests: the project's testbenches, to run or simulate" },
    { kind: "panel", name: "wizards", icon: "wizard", title: "Wizards: coming in Milestone 8", soon: true },
    { kind: "panel", name: "search", icon: "search", title: "Search: coming in Milestone 8", soon: true },
  ];
  const windows: WindowItem[] = [
    { kind: "window", name: "debugger", icon: "debug", title: "Debugger: show the Debugger window, or run Debug" },
    { kind: "window", name: "waveforms", icon: "simulate", title: "Waveforms: show the Waveforms window, or run Simulate" },
    { kind: "window", name: "diagram", icon: "diagram", title: "Diagram: show the Diagram window, or run Show Diagram" },
  ];

  const resources = $derived(board ? resourceRows(board) : []);
  const hints = $derived(board ? aiHintLines(board) : []);
</script>

<div class="side-bar" class:dragging>
  <nav class="strip" aria-label="Side bar">
    {#each top as item (item.name)}
      <button
        class="strip-button"
        class:soon={item.soon}
        class:active={panel === item.name}
        title={item.title}
        aria-label={item.title}
        aria-pressed={panel === item.name}
        data-panel={item.name}
        onclick={() => toggle(item.name)}><Icon name={item.icon} size={20} /></button
      >
    {/each}
    <div class="sep"></div>
    {#each windows as item (item.name)}
      <button
        class="strip-button"
        title={item.title}
        aria-label={item.title}
        data-window={item.name}
        disabled={!hasProject}
        onclick={() => onWindow(item.name)}><Icon name={item.icon} size={20} /></button
      >
    {/each}
  </nav>

  {#if panel}
    <aside class="panel" style:width="{width}px" data-open-panel={panel}>
      {#if panel === "examples"}
        <h2>Examples</h2>
        {#if examplesNote}
          <p class="note">{examplesNote}</p>
        {:else if !board}
          <p class="note">Select a board to see its examples.</p>
        {:else}
          <p class="sub">{board.description}</p>
          <ul class="list" use:arrowNav={{ items: "button.item" }}>
            {#each examples as ex (ex.name)}
              <li>
                <button class="item" title={ex.summary} onclick={() => onOpenExample(ex)}>
                  <span class="name">{ex.name}</span>
                  {#if ex.summary}<span class="summary">{ex.summary}</span>{/if}
                </button>
              </li>
            {/each}
          </ul>
        {/if}
        <button class="link" onclick={onAllExamples}>All boards' examples…</button>
      {:else if panel === "boards"}
        <h2>Boards</h2>
        {#if !board}
          <p class="note">No board is selected. Choose one in the toolbar.</p>
        {:else}
          <p class="sub">
            {board.description}{#if board.custom}&nbsp;(custom){/if}
          </p>
          <table class="facts">
            <tbody>
              <tr><th>ID</th><td><code>{board.id}</code></td></tr>
              {#if board.fpga}<tr><th>FPGA</th><td>{board.fpga.label}</td></tr>{/if}
              {#if board.familyLabel}<tr><th>Family</th><td>{board.familyLabel}</td></tr>{/if}
              {#if variantLabel}<tr><th>Variant</th><td>{variantLabel}</td></tr>{/if}
            </tbody>
          </table>
          {#if resources.length > 0}
            <h3>Resources</h3>
            <table class="resources">
              <tbody>
                {#each resources as r (r.name)}
                  <tr title={r.notes}>
                    <td><code>{r.name}</code></td>
                    <td>{r.type}</td>
                    <td class="pins">{r.pins}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          {/if}
          {#if hints.length > 0}
            <h3>AI hints</h3>
            <ul class="hints">
              {#each hints as h, i (i)}<li>{h}</li>{/each}
            </ul>
          {/if}
        {/if}
        <button class="link" onclick={onOpenExplorer}>Open the Board Explorer…</button>
      {:else if panel === "tests"}
        <h2>Tests</h2>
        {#if !hasProject}
          <p class="note">Open a project to see its testbenches.</p>
        {:else if testbenches.length === 0}
          <p class="note">
            This project has no testbenches. Testbench file names end with _tb.v or _tb.sv.
          </p>
        {:else}
          <ul class="list tests">
            {#each testbenches as tb (tb)}
              <li class="test">
                <span class="name" title={tb}>{tb}</span>
                <button
                  class="small"
                  title="Run this testbench"
                  disabled={!canRun}
                  onclick={() => onRunTest(tb)}><Icon name="test" size={14} /> Run</button
                >
                <button
                  class="small"
                  title="Simulate this testbench and show its waveforms"
                  disabled={!canRun}
                  onclick={() => onSimulate(tb)}><Icon name="simulate" size={14} /> Simulate</button
                >
              </li>
            {/each}
          </ul>
        {/if}
      {:else}
        <h2>{panel === "wizards" ? "Wizards" : "Search"}</h2>
        <p class="note soon-note">
          {panel === "wizards"
            ? "Wizards, ready-made modules you add to your project, are coming in Milestone 8."
            : "Search across the project's files is coming in Milestone 8."}
        </p>
      {/if}
    </aside>
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="resize" title="Drag to resize the panel" onpointerdown={startDrag}></div>
  {/if}
</div>

<style>
  .side-bar {
    display: flex;
    flex: none;
    min-height: 0;
  }
  .side-bar.dragging {
    cursor: col-resize;
    user-select: none;
  }
  .strip {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    padding: 6px 0;
    width: 40px;
    background: var(--tabs-bg);
    border-right: 1px solid var(--border);
  }
  .strip-button {
    width: 32px;
    height: 32px;
    display: grid;
    place-items: center;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--muted);
    cursor: pointer;
    padding: 0;
  }
  .strip-button:hover:not(:disabled) {
    color: var(--fg);
    background: var(--group-bg);
  }
  .strip-button.active {
    color: var(--accent);
    background: var(--bg);
    box-shadow: inset 2px 0 0 var(--accent);
  }
  .strip-button.soon {
    opacity: 0.45;
  }
  .strip-button:disabled {
    opacity: 0.35;
    cursor: default;
  }
  .sep {
    width: 22px;
    height: 1px;
    margin: 6px 0;
    background: var(--border);
  }
  .panel {
    flex: none;
    overflow: auto;
    padding: 10px 12px;
    background: var(--bg);
    font-size: 13px;
  }
  .resize {
    flex: none;
    width: 4px;
    cursor: col-resize;
    background: var(--border);
  }
  .side-bar.dragging .resize {
    background: var(--accent);
  }
  h2 {
    margin: 0 0 6px;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--muted);
  }
  h3 {
    margin: 12px 0 4px;
    font-size: 12px;
    font-weight: 600;
  }
  .sub {
    margin: 0 0 8px;
    font-weight: 600;
  }
  .note {
    color: var(--muted);
    margin: 4px 0 10px;
  }
  .soon-note {
    font-style: italic;
  }
  .list {
    list-style: none;
    margin: 0 0 8px;
    padding: 0;
  }
  .item {
    display: block;
    width: 100%;
    text-align: left;
    border: none;
    background: transparent;
    color: inherit;
    padding: 5px 6px;
    border-radius: 4px;
    cursor: pointer;
    font: inherit;
  }
  .item:hover,
  .item:focus-visible {
    background: var(--tabs-bg);
  }
  .item .name {
    display: block;
    font-weight: 500;
  }
  .item .summary {
    display: block;
    color: var(--muted);
    font-size: 12px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .test {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 3px 0;
  }
  .test .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .small {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    font-size: 12px;
    padding: 2px 6px;
  }
  .link {
    border: none;
    background: none;
    color: var(--accent);
    padding: 4px 0;
    cursor: pointer;
    font: inherit;
  }
  .link:hover {
    text-decoration: underline;
  }
  table {
    border-collapse: collapse;
    width: 100%;
  }
  th,
  td {
    text-align: left;
    vertical-align: top;
    padding: 2px 6px 2px 0;
  }
  th {
    color: var(--muted);
    font-weight: normal;
    white-space: nowrap;
  }
  .resources td {
    border-top: 1px solid var(--border);
  }
  .pins {
    color: var(--muted);
    word-break: break-word;
  }
  .hints {
    margin: 0;
    padding-left: 16px;
    color: var(--muted);
  }
</style>
