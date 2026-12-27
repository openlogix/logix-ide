<!-- A screen's help button: opens its section of the documentation in the
     browser (src-tauri/src/help.rs has the addresses). -->
<script lang="ts">
  import { getContext } from "svelte";
  import { backend, type HelpScreen } from "./backend";

  let { screen }: { screen: HelpScreen } = $props();
  const failed = getContext<(e: unknown) => void>("commandFailed");

  const NAMES: Record<HelpScreen, string> = {
    "main-window": "this window",
    "debug-nets": "Debug",
    "serial-monitor": "the Serial Monitor",
    "board-explorer": "the Board Explorer",
    "code-wizards": "Code Wizards",
    "constraint-file": "this form",
    "project-settings": "Project Settings",
    examples: "the examples",
    devices: "connected devices",
    settings: "Settings",
    "system-info": "System Info",
    "board-utilization": "Board Utilization",
    upload: "Upload",
    simulate: "Simulate",
  };
</script>

<button
  class="help"
  aria-label="Help"
  title={`Help about ${NAMES[screen]}, in the documentation`}
  onclick={() => backend.openHelp(screen).catch(failed)}>?</button
>

<style>
  .help {
    flex: none;
    width: 20px;
    height: 20px;
    margin: 0 6px 0 8px;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: 50%;
    background: none;
    color: var(--muted);
    font: 600 12px/1 system-ui, sans-serif;
    cursor: pointer;
  }
  .help:hover {
    border-color: var(--accent);
    color: var(--accent);
  }
</style>
