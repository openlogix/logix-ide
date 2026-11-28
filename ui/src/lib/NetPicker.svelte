<!-- Debug: choose the nets to watch and drive, at every Debug, with the
     file's choice ticked (the user's request, 2026-11-28, so changing the
     nets is in plain sight; Enter in the filter box debugs as they are). The nets are Logix Engine's
     list_nets; the choice is saved in debug.toml (debug_file.rs), which
     keeps whatever else the file says. A design may have hundreds of nets
     (the user's request, 2026-11-28, with Alhambra II's test-area example):
     a filter box finds them, "Chosen only" lists just the chosen ones,
     chosen rows are highlighted, and the footer counts them. -->
<script lang="ts">
  import { arrowNav } from "./arrowNav";
  import type { DebugConfig, DebugNet } from "./backend";

  let {
    nets,
    config,
    onChoose,
    onClose,
  }: {
    /** The design's nets, sorted by path. */
    nets: DebugNet[];
    /** What the project's debug.toml already says. */
    config: DebugConfig;
    onChoose: (clock: string, watch: string[], drive: string[]) => void;
    onClose: () => void;
  } = $props();

  /** The clocks to offer: 1-bit inputs, those named like a clock first. */
  const clocks = $derived(
    nets
      .filter((n) => n.kind === "input" && n.width === 1)
      .sort((a, b) => Number(isClockName(b)) - Number(isClockName(a))),
  );

  function isClockName(n: DebugNet): boolean {
    return /(^|[._])(clk|clock)/i.test(n.path.split(".").pop() ?? "");
  }

  /** Debug files name the clock by its port name in the top module. */
  function portName(path: string): string {
    return path.split(".").slice(1).join(".");
  }

  // The initial choice comes from the props, once (the dialog edits it).
  // svelte-ignore state_referenced_locally
  let clock = $state(config.clock || (clocks[0] ? portName(clocks[0].path) : ""));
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
  /** List only the nets that are watched or driven: on when the picker
   *  opens with nets already chosen, so the current choice is in sight
   *  (the user's request, 2026-11-28). */
  // svelte-ignore state_referenced_locally
  let chosenOnly = $state(config.watch.length + config.drive.length > 0);

  function isChosen(n: DebugNet): boolean {
    return (n.can_watch && watch.has(n.path)) || (n.can_drive && drive.has(n.path));
  }

  function matches(n: DebugNet, words: string[]): boolean {
    const path = n.path.toLowerCase();
    return words.every((w) => path.includes(w));
  }

  /** The nets the clock leaves: the clock isn't offered as a net. */
  const offered = $derived(nets.filter((n) => portName(n.path) !== clock));
  const shown = $derived.by(() => {
    const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
    return offered.filter((n) => (!chosenOnly || isChosen(n)) && matches(n, words));
  });
  // Counted from the nets offered, so a stale name in debug.toml (a net
  // the design no longer has) isn't counted.
  const watched = $derived(offered.filter((n) => n.can_watch && watch.has(n.path)).length);
  const driven = $derived(offered.filter((n) => n.can_drive && drive.has(n.path)).length);
  const chosen = $derived(watch.size + drive.size > 0);

  function choose() {
    const keep = (s: Set<string>, can: (n: DebugNet) => boolean) =>
      nets.filter((n) => s.has(n.path) && can(n)).map((n) => n.path);
    onChoose(
      clock,
      keep(watch, (n) => n.can_watch),
      keep(drive, (n) => n.can_drive),
    );
  }

  function onKey(e: KeyboardEvent) {
    // Enter in the filter box debugs with the choice as it is, so a repeat
    // Debug is one key (elsewhere Enter keeps its usual meaning).
    if (e.key === "Enter" && e.target === filterBox) {
      e.preventDefault();
      if (chosen && clock) choose();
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
        <label class="clock">
          Clock
          <select bind:value={clock}>
            {#each clocks as n (n.path)}
              <option value={portName(n.path)}>{portName(n.path)}</option>
            {/each}
          </select>
        </label>
        <div class="find">
          <input
            type="search"
            class="filter"
            aria-label="Filter nets"
            placeholder="Filter nets"
            bind:value={filter}
            use:focusOnOpen
          />
          <label><input type="checkbox" bind:checked={chosenOnly} /> Chosen only</label>
        </div>
        <table use:arrowNav={{ items: "td input" }}>
          <thead>
            <tr><th>Net</th><th>Bits</th><th>Watch</th><th>Drive</th></tr>
          </thead>
          <tbody>
            {#each shown as n (n.path)}
              <tr class:chosen={isChosen(n)}>
                <td class="name">{n.path}<span class="kind">{n.kind}</span></td>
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
              </tr>
            {/each}
          </tbody>
        </table>
        {#if shown.length === 0}
          <p class="muted none">
            {chosenOnly ? (filter ? "No chosen nets match." : "No nets chosen yet.") : "No nets match."}
          </p>
        {/if}
      {/if}
    </div>
    <footer>
      <span class="count" aria-live="polite">
        {watched} watched, {driven} driven · {shown.length} of {offered.length} nets shown
      </span>
      <span class="spacer"></span>
      <button onclick={onClose}>Cancel</button>
      <button class="primary" disabled={!chosen || !clock} onclick={choose}>Debug</button>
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
  .close {
    border: none;
  }
  .body {
    flex: 1;
    overflow: auto;
    padding: 4px 16px 14px;
    font-size: 13px;
  }
  .clock {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 6px 0 10px;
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
  .find label {
    display: flex;
    align-items: center;
    gap: 4px;
    white-space: nowrap;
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
  .none {
    margin: 10px 6px;
  }
  .kind {
    margin-left: 8px;
    color: var(--muted);
    font-family: inherit;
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
